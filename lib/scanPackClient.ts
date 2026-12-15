// Scanner-Datenpaket im Browser: einmal laden (mit Fortschritt), danach aus
// dem Gerätespeicher (Cache Storage – bleibt über App-Updates erhalten, die
// Version steht im Pfad). Dazu das Bildmodell (MobileNet V2, TensorFlow.js),
// das aus dem Kamerabild einen Merkmalsvektor rechnet – genau wie das
// Bauskript für die Kartenbilder (scripts/scan-pack/).
import type { Quad } from "@/lib/cardQuad";
import { makePack, parsePart, searchArts, type ArtHit, type Pack, type PackMeta } from "@/lib/scanPack";
import { warpToCanvas } from "@/lib/scanRead";

/** Größe der Vorlagen im Paket (Scryfall „small“): das Kamerabild wird genauso klein gerechnet */
export const PACK_IMG_W = 146;
export const PACK_IMG_H = 204;

/**
 * Karte aus dem Kamerabild für die Bilderkennung: entzerren und auf die Größe der
 * Vorlagen verkleinern (glättet Rauschen und Unschärfe wie bei den Vorlagen –
 * deutlich bessere Treffer bei wenig Licht). Auch vom Messstand benutzt.
 */
export function cardForImage(source: CanvasImageSource, w: number, h: number, quad: Quad): HTMLCanvasElement {
  const big = warpToCanvas(source, w, h, quad, { x: 0, y: 0, w: 1, h: 1 }, 420, () => {});
  const small = document.createElement("canvas");
  small.width = PACK_IMG_W;
  small.height = PACK_IMG_H;
  const ctx = small.getContext("2d")!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(big, 0, 0, PACK_IMG_W, PACK_IMG_H);
  return small;
}

export const PACK_VERSION = "v1";
const BASE = `/scan-data/${PACK_VERSION}`;
const MODEL_URL = "/ml/mobilenet_v2_1.0_224/model.json";
const CACHE_NAME = `mtg-data-scanpack-${PACK_VERSION}`;
const FEATURE_NODE = "module_apply_default/MobilenetV2/Conv_1/Relu6";
/** Grundmenge und Nachtrag (neue Sets) im selben Format */
const PARTS = ["base", "delta"] as const;

type Proj = { inDim: number; regions: number; c: number; dims: number; mu1: Float32Array; P1: Float32Array; mu2: Float32Array; P2: Float32Array };
type Tf = typeof import("@tensorflow/tfjs-core");
type Model = import("@tensorflow/tfjs-converter").GraphModel;

let pack: Pack | null = null;
type T = import("@tensorflow/tfjs-core").Tensor;
let engine: { tf: Tf; model: Model; proj: Proj; t: { mu1: T; P1: T; mu2: T; P2: T } } | null = null;
let loading: Promise<boolean> | null = null;

export const packIfReady = () => pack;
export const imageReady = () => !!(pack && engine);

/** Datei holen: erst Gerätespeicher, sonst Netz (mit Fortschritt) und merken */
async function fetchCached(url: string, onBytes: (n: number) => void, optional = false): Promise<Response | null> {
  const cache = await caches.open(CACHE_NAME).catch(() => null);
  const hit = await cache?.match(url);
  if (hit) {
    onBytes(Number(hit.headers.get("content-length") ?? 0));
    return hit;
  }
  const res = await fetch(url);
  if (!res.ok) {
    if (optional && res.status === 404) return null;
    throw new Error(`${url}: ${res.status}`);
  }
  const reader = res.body?.getReader();
  if (!reader) return res;
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.length;
    onBytes(value.length);
  }
  const body = new Uint8Array(size);
  let off = 0;
  for (const c of chunks) {
    body.set(c, off);
    off += c.length;
  }
  const copy = new Response(body, { headers: { "content-type": res.headers.get("content-type") ?? "application/octet-stream", "content-length": String(size) } });
  await cache?.put(url, copy.clone()).catch(() => {});
  return copy;
}

/** gzip-Datei entpacken (falls der Browser das nicht schon beim Laden getan hat) */
async function gunzip(res: Response): Promise<ArrayBuffer | null> {
  const buf = await res.arrayBuffer();
  const u8 = new Uint8Array(buf, 0, 2);
  if (u8[0] !== 0x1f || u8[1] !== 0x8b) return buf;
  if (typeof DecompressionStream === "undefined") return null;
  return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
}

/** Liegt das Paket schon im Gerätespeicher? (dann ohne Rückfrage laden) */
export async function packCached(): Promise<boolean> {
  try {
    const cache = await caches.open(CACHE_NAME);
    return !!(await cache.match(`${BASE}/base/arts.bin`)) && !!(await cache.match(MODEL_URL));
  } catch {
    return false;
  }
}

type SizeInfo = { bytes: number; mb: number; /** Stand des Nachtrags (neue Sets), fehlt ohne Nachtrag */ delta?: string | null };

/** Paketbeschreibung: vom Netz (aktueller Nachtrag), sonst die gemerkte (offline) */
async function sizeInfo(): Promise<SizeInfo | null> {
  const url = `${BASE}/size.json`;
  try {
    const res = await fetch(url, { cache: "no-store" });
    if (res.ok) {
      const info = (await res.json()) as SizeInfo;
      await caches
        .open(CACHE_NAME)
        .then((c) => c.put(url, new Response(JSON.stringify(info), { headers: { "content-type": "application/json" } })))
        .catch(() => {});
      return info;
    }
  } catch {
    // offline → gemerkte Beschreibung
  }
  try {
    const hit = await (await caches.open(CACHE_NAME)).match(url);
    return hit ? ((await hit.json()) as SizeInfo) : null;
  } catch {
    return null;
  }
}

/** Ungefähre Größe des Downloads (MB) */
export async function packSizeMb(): Promise<number | null> {
  return (await sizeInfo())?.mb ?? null;
}

function parseProj(buf: ArrayBuffer, meta: { inDim: number; regions: number; c: number; dims: number }): Proj {
  const f = new Float32Array(buf);
  const { inDim, regions, c, dims } = meta;
  let o = 0;
  const take = (n: number) => f.subarray(o, (o += n));
  const mu1 = take(inDim);
  const P1 = take(inDim * c);
  const mu2 = take(regions * c);
  const P2 = take(regions * c * dims);
  if (o !== f.length) throw new Error("proj.bin passt nicht");
  return { ...meta, mu1, P1, mu2, P2 };
}

/**
 * Paket + Modell laden. `onProgress(0…1)` beim ersten Mal (Download);
 * danach kommt alles aus dem Gerätespeicher. Fehler → false (Scanner läuft ohne).
 */
export function loadScanPack(onProgress?: (p: number) => void): Promise<boolean> {
  if (pack && engine) return Promise.resolve(true);
  loading ??= (async () => {
    try {
      const sizes = await sizeInfo();
      if (!sizes) throw new Error("size.json");
      let got = 0;
      const tick = (n: number) => {
        got += n;
        onProgress?.(Math.min(1, got / Math.max(1, sizes.bytes)));
      };
      const parts = [];
      for (const name of PARTS) {
        // Nachtrag nur, wenn es einen gibt; sein Stand im Pfad, damit ein neuer nicht aus dem Speicher kommt
        if (name === "delta" && !sizes.delta) continue;
        const v = name === "delta" ? `?v=${sizes.delta}` : "";
        const metaRes = await fetchCached(`${BASE}/${name}/meta.json${v}`, tick, name !== "base");
        if (!metaRes) continue;
        const meta = (await metaRes.json()) as PackMeta;
        const [arts, prints, list] = await Promise.all([
          fetchCached(`${BASE}/${name}/arts.bin${v}`, tick).then((r) => r!.arrayBuffer()),
          fetchCached(`${BASE}/${name}/prints.bin${v}`, tick).then((r) => r!.arrayBuffer()),
          // Ecken-Vorlagen für „The List“ – kamen später dazu, fehlen evtl.; ohne sie lädt der Scanner Bilder
          fetchCached(`${BASE}/${name}/list.bin.gz${v}`, tick, true)
            .then((r) => (r ? gunzip(r) : null))
            .catch(() => null),
        ]);
        parts.push(parsePart(meta, arts, prints, list));
      }
      const projMeta = (await (await fetchCached(`${BASE}/proj.json`, tick))!.json()) as { inDim: number; regions: number; c: number; dims: number };
      const proj = parseProj(await (await fetchCached(`${BASE}/proj.bin`, tick))!.arrayBuffer(), projMeta);
      // Modell: Dateien über denselben Speicher, damit es offline bleibt
      const [tf, conv] = await Promise.all([import("@tensorflow/tfjs-core"), import("@tensorflow/tfjs-converter")]);
      await import("@tensorflow/tfjs-backend-webgl");
      const ok = await tf.setBackend("webgl").catch(() => false);
      if (!ok) {
        await import("@tensorflow/tfjs-backend-cpu");
        await tf.setBackend("cpu");
      }
      await tf.ready();
      const modelJson = (await (await fetchCached(MODEL_URL, tick))!.json()) as {
        modelTopology: unknown;
        weightsManifest: Array<{ paths: string[]; weights: unknown[] }>;
      };
      const dir = MODEL_URL.slice(0, MODEL_URL.lastIndexOf("/") + 1);
      const weightBufs = await Promise.all(
        modelJson.weightsManifest.flatMap((g) => g.paths).map((p) => fetchCached(dir + p, tick).then((r) => r!.arrayBuffer())),
      );
      const total = weightBufs.reduce((s, b) => s + b.byteLength, 0);
      const weightData = new Uint8Array(total);
      let off = 0;
      for (const b of weightBufs) {
        weightData.set(new Uint8Array(b), off);
        off += b.byteLength;
      }
      const model = await conv.loadGraphModel(
        tf.io.fromMemory({
          modelTopology: modelJson.modelTopology as never,
          weightSpecs: modelJson.weightsManifest.flatMap((g) => g.weights) as never,
          weightData: weightData.buffer,
        }),
      );
      // ältere Nachträge aus dem Gerätespeicher entfernen
      void caches
        .open(CACHE_NAME)
        .then(async (c) => {
          for (const req of await c.keys()) if (req.url.includes("/delta/") && !req.url.includes(`v=${sizes.delta}`)) await c.delete(req);
        })
        .catch(() => {});
      pack = makePack(parts);
      engine = {
        tf,
        model,
        proj,
        t: {
          mu1: tf.tensor1d(proj.mu1),
          P1: tf.tensor2d(proj.P1, [proj.inDim, proj.c]),
          mu2: tf.tensor1d(proj.mu2),
          P2: tf.tensor2d(proj.P2, [proj.regions * proj.c, proj.dims]),
        },
      };
      // einmal warmlaufen lassen (Shader übersetzen), damit der erste Scan nicht wartet
      const warm = document.createElement("canvas");
      warm.width = 63;
      warm.height = 88;
      await embedCard(warm);
      onProgress?.(1);
      return true;
    } catch {
      loading = null;
      return false;
    }
  })();
  return loading;
}

/**
 * Merkmalsvektor einer entzerrten Karte (Canvas, Hochformat) – dieselben
 * Schritte wie beim Bauen des Pakets: 224×224, Helligkeit/Kontrast
 * angleichen, MobileNet bis zur letzten Faltung, 3×3 Bereiche mitteln,
 * Projektion (Kanäle, dann gelernte Weißung).
 */
export async function embedCard(canvas: HTMLCanvasElement): Promise<Float32Array | null> {
  if (!engine) return null;
  const { tf, model, proj, t } = engine;
  const out = tf.tidy(() => {
    const img = tf.div(tf.cast(tf.browser.fromPixels(canvas), "float32"), 255);
    let x = tf.image.resizeBilinear(img as import("@tensorflow/tfjs-core").Tensor3D, [224, 224]) as T;
    const { mean, variance } = tf.moments(x, [0, 1, 2], true);
    x = tf.clipByValue(tf.add(tf.mul(tf.div(tf.sub(x, mean), tf.add(tf.sqrt(variance), 0.02)), 0.22), 0.5), 0, 1);
    const fm = model.execute(tf.expandDims(x, 0), FEATURE_NODE) as import("@tensorflow/tfjs-core").Tensor4D;
    let r = tf.reshape(tf.avgPool(fm, 3, 2, "valid"), [1, -1]);
    r = tf.div(r, tf.norm(r, 2, 1, true));
    let y = tf.matMul(tf.sub(tf.reshape(r, [proj.regions, proj.inDim]), t.mu1), t.P1);
    y = tf.reshape(y, [1, -1]);
    y = tf.div(y, tf.norm(y, 2, 1, true));
    let z = tf.matMul(tf.sub(y, t.mu2), t.P2);
    z = tf.div(z, tf.norm(z, 2, 1, true));
    return tf.reshape(z, [-1]);
  });
  const data = (await out.data()) as Float32Array;
  out.dispose();
  return data;
}

/** Karte im Bild: ähnlichste Karten aus dem Paket (null ohne Paket) */
export async function recognizeImage(canvas: HTMLCanvasElement, k = 20): Promise<ArtHit[] | null> {
  if (!pack) return null;
  const q = await embedCard(canvas);
  return q ? searchArts(pack, q, k) : null;
}

// Scanner-Datenpaket (rein, getestet): vorberechnete Merkmale aller Artworks
// (Bilderkennung) und Fingerabdrücke aller Drucke (Druckwahl ohne Bilder zu
// laden). Erzeugt von scripts/scan-pack/build.mjs, ausgeliefert unter
// /scan-data/<version>/. Ein Paket besteht aus der Grundmenge und optional
// einem Nachtrag (neue Sets) im selben Format.
//
// Dateien:
// - meta.json  { version, dims, names[], artName[], arts, prints }
// - arts.bin   Int8 arts×dims (Merkmale je Artwork, L2-normiert, je Zeile skaliert),
//              danach Float32 arts (Skalen)
// - prints.bin 16 Byte Scryfall-ID je Druck, danach Uint32 Artwork-Index je
//              Druck, danach 24 Byte Fingerabdruck (192 Bit) je Druck
import type { CardHash } from "@/lib/imageHash";

export type PackMeta = { version: string; dims: number; arts: number; prints: number; names: string[]; artName: number[] };

export type PackPart = {
  dims: number;
  arts: number;
  vecs: Int8Array;
  scales: Float32Array;
  artName: Uint32Array;
  names: string[];
  printIds: string[];
  printArt: Uint32Array;
  hashes: Uint8Array; // 24 Byte je Druck
  /** Ecken-Vorlagen (The List und Originale): ID → Byte-Versatz in stripData */
  strips?: Map<string, number>;
  stripData?: Uint8Array;
};

export type Pack = {
  parts: PackPart[];
  /** Scryfall-ID → [Teil, Druck-Index] */
  byId: Map<string, [number, number]>;
};

/** Werte je Ecken-Vorlage = STRIP_W × STRIP_H aus lib/listIcon.ts (Test prüft das; kein Import wegen Ringbezug) */
export const STRIP_N = 20 * 40;
const STRIP_BYTES = 4 + STRIP_N;

/** Ecken-Vorlage (mittelwertfrei, Länge 1) → Skala + Int8 (für das Bauskript; rein) */
export function quantizeStrip(v: Float32Array): Uint8Array {
  let max = 0;
  for (let i = 0; i < v.length; i++) max = Math.max(max, Math.abs(v[i]));
  const scale = max / 127 || 1;
  const out = new Uint8Array(4 + v.length);
  new DataView(out.buffer).setFloat32(0, scale, true);
  for (let i = 0; i < v.length; i++) out[4 + i] = Math.round(v[i] / scale) & 0xff;
  return out;
}

/** list.bin lesen (rein) */
export function parseStrips(buf: ArrayBuffer): { strips: Map<string, number>; stripData: Uint8Array } {
  const n = new DataView(buf).getUint32(0, true);
  if (buf.byteLength !== 4 + n * (16 + STRIP_BYTES)) throw new Error("list.bin passt nicht");
  const u8 = new Uint8Array(buf);
  const strips = new Map<string, number>();
  for (let i = 0; i < n; i++) strips.set(uuidFromBytes(u8, 4 + i * 16), i * STRIP_BYTES);
  return { strips, stripData: new Uint8Array(buf, 4 + n * 16) };
}

/** Ecken-Vorlage eines Drucks aus dem Paket (wie listIcon.readStrip), sonst null */
export function packStrip(pack: Pack | null, id: string): Float32Array | null {
  for (const p of pack?.parts ?? []) {
    const off = p.strips?.get(id);
    if (off === undefined || !p.stripData) continue;
    const d = p.stripData;
    const scale = new DataView(d.buffer, d.byteOffset + off, 4).getFloat32(0, true);
    const out = new Float32Array(STRIP_N);
    for (let i = 0; i < STRIP_N; i++) out[i] = ((d[off + 4 + i] << 24) >> 24) * scale;
    return out;
  }
  return null;
}

const hex = (b: number) => b.toString(16).padStart(2, "0");

export function uuidFromBytes(u8: Uint8Array, off: number): string {
  let s = "";
  for (let i = 0; i < 16; i++) {
    s += hex(u8[off + i]);
    if (i === 3 || i === 5 || i === 7 || i === 9) s += "-";
  }
  return s;
}

export function uuidToBytes(id: string, out: Uint8Array, off: number) {
  const h = id.replace(/-/g, "");
  for (let i = 0; i < 16; i++) out[off + i] = parseInt(h.slice(i * 2, i * 2 + 2), 16);
}

/** Paket-Teil aus den drei Dateien (rein) */
export function parsePart(meta: PackMeta, arts: ArrayBuffer, prints: ArrayBuffer, list: ArrayBuffer | null = null): PackPart {
  const { dims, arts: n, prints: m } = meta;
  if (arts.byteLength !== n * dims + n * 4) throw new Error("arts.bin passt nicht zu meta.json");
  if (prints.byteLength !== m * (16 + 4 + 24)) throw new Error("prints.bin passt nicht zu meta.json");
  const p8 = new Uint8Array(prints);
  const printIds = new Array<string>(m);
  for (let i = 0; i < m; i++) printIds[i] = uuidFromBytes(p8, i * 16);
  return {
    dims,
    arts: n,
    vecs: new Int8Array(arts, 0, n * dims),
    scales: new Float32Array(arts.slice(n * dims)),
    artName: Uint32Array.from(meta.artName),
    names: meta.names,
    printIds,
    printArt: new Uint32Array(prints.slice(m * 16, m * 20)),
    hashes: new Uint8Array(prints, m * 20, m * 24),
    ...(list ? parseStrips(list) : {}),
  };
}

export function makePack(parts: PackPart[]): Pack {
  const byId = new Map<string, [number, number]>();
  parts.forEach((p, k) => p.printIds.forEach((id, i) => byId.set(id, [k, i])));
  return { parts, byId };
}

/** Fingerabdruck eines Drucks aus dem Paket (Bits wie imageHash.cardHash) */
export function packHash(pack: Pack, id: string): CardHash | null {
  const at = pack.byId.get(id);
  if (!at) return null;
  const bytes = pack.parts[at[0]].hashes.subarray(at[1] * 24, at[1] * 24 + 24);
  const out = new Uint8Array(192);
  for (let i = 0; i < 192; i++) out[i] = (bytes[i >> 3] >> (7 - (i & 7))) & 1;
  return out;
}

/** Bits (0/1) → 24 Byte (für das Bauskript) */
export function hashBytes(bits: ArrayLike<number>): Uint8Array {
  const out = new Uint8Array(Math.ceil(bits.length / 8));
  for (let i = 0; i < bits.length; i++) if (bits[i]) out[i >> 3] |= 1 << (7 - (i & 7));
  return out;
}

export type ArtHit = { name: string; score: number };

/**
 * Ähnlichste Karten zum Merkmalsvektor (L2-normiert, Länge dims): je Name der
 * beste Treffer, absteigend nach Ähnlichkeit (−1…1).
 */
export function searchArts(pack: Pack, q: Float32Array, k = 20): ArtHit[] {
  const best = new Map<string, number>();
  // Schwelle für die Kandidatenliste: hält die Map klein
  const top: number[] = [];
  let floor = -Infinity;
  for (const p of pack.parts) {
    const { dims, vecs, scales } = p;
    for (let a = 0; a < p.arts; a++) {
      let dot = 0;
      const off = a * dims;
      for (let d = 0; d < dims; d++) dot += vecs[off + d] * q[d];
      const s = dot * scales[a];
      if (s <= floor) continue;
      const name = p.names[p.artName[a]];
      const prev = best.get(name);
      if (prev === undefined || s > prev) best.set(name, s);
      top.push(s);
      if (top.length > k * 8) {
        top.sort((x, y) => y - x);
        top.length = k * 4;
        floor = top[top.length - 1];
      }
    }
  }
  return Array.from(best, ([name, score]) => ({ name, score }))
    .sort((a, b) => b.score - a.score)
    .slice(0, k);
}

/** Vorsprung des besten Treffers vor dem zweiten (anderer Name) */
export function lead(hits: ArtHit[]): number {
  return hits.length > 1 ? hits[0].score - hits[1].score : hits.length ? hits[0].score : 0;
}

/** Schwellen der Bilderkennung (Messstand scripts/scan-pack/README.md) */
export const IMAGE_LEAD_SURE = 0.12; // Vorsprung, ab dem das Bild allein entscheidet
export const IMAGE_LEAD_TWICE = 0.06; // Vorsprung, wenn zwei Bilder nacheinander dieselbe Karte zeigen
export const IMAGE_TEXT_TOP = 10; // so viele Bildtreffer dürfen mit dem gelesenen Text bestätigt werden

export type ImageChoice = { name: string; by: "text" | "bild" | "zweimal" };

/**
 * Karte aus Bildtreffern bestimmen (rein). `matchesText(name)`: passt der
 * gelesene (Teil-)Text zu diesem Namen? `previous`: bester Bildtreffer des
 * letzten Bildes (Automatik).
 * - Bild und Text stimmen überein (Treffer unter den ersten zehn) → diese Karte
 * - Bild allein mit großem Vorsprung → bester Treffer
 * - mittlerer Vorsprung und dasselbe Ergebnis wie beim letzten Bild → bester Treffer
 */
export function imageChoice(hits: ArtHit[] | null, matchesText: (name: string) => boolean, previous: string | null = null): ImageChoice | null {
  if (!hits?.length) return null;
  const agreed = hits.slice(0, IMAGE_TEXT_TOP).find((h) => matchesText(h.name));
  if (agreed) return { name: agreed.name, by: "text" };
  const l = lead(hits);
  if (l >= IMAGE_LEAD_SURE) return { name: hits[0].name, by: "bild" };
  if (l >= IMAGE_LEAD_TWICE && previous === hits[0].name) return { name: hits[0].name, by: "zweimal" };
  return null;
}

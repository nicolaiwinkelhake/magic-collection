// Nachtrag zum Scanner-Datenpaket: alle Drucke, die neu bei Scryfall sind (neue Sets),
// als Teil „delta“ im selben Format wie die Grundmenge – mit derselben Projektion.
// Läuft monatlich als GitHub Action (.github/workflows/scan-pack.yml), geht auch lokal:
//   npm i --no-save @tensorflow/tfjs-node@4.22.0 playwright esbuild && npx playwright install chromium
//   node scripts/scan-pack/update.mjs
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { computeHashes } from "./hashes.mjs";
import { project, readProj, spatialFeatures } from "./features.mjs";

const here = path.dirname(new URL(import.meta.url).pathname);
const repo = path.resolve(here, "../..");
const VERSION = "v1";
const PACK = path.join(repo, "public/scan-data", VERSION);
const UA = { "User-Agent": "MagicCollectionScanPack/1.0", Accept: "application/json" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJson(url) {
  for (let a = 0; a < 6; a++) {
    const res = await fetch(url, { headers: UA }).catch(() => null);
    if (res?.status === 404) return {};
    if (res?.ok) return res.json();
    await sleep(1500 * (a + 1));
  }
  throw new Error(`Scryfall: ${url}`);
}

/** Alle Papier-Drucke (wie der Katalog: Scryfall „default cards“) */
async function listPrints() {
  const sets = (await getJson("https://api.scryfall.com/sets")).data.filter((s) => !s.digital && s.card_count > 0);
  const cards = [];
  for (const s of sets) {
    let url = `https://api.scryfall.com/cards/search?${new URLSearchParams({ q: `e:${s.code} game:paper`, unique: "prints", include_extras: "true", include_variations: "true", order: "set" })}`;
    while (url) {
      const d = await getJson(url);
      await sleep(110);
      for (const c of d.data ?? []) {
        const face = c.card_faces?.[0];
        const iu = c.image_uris ?? face?.image_uris;
        if (!iu?.normal) continue;
        cards.push({ id: c.id, ill: c.illustration_id ?? face?.illustration_id ?? c.id, name: c.name, normal: iu.normal, small: iu.small });
      }
      url = d.has_more ? d.next_page : null;
    }
  }
  return cards;
}

function readIds(file) {
  if (!fs.existsSync(file)) return new Set();
  const meta = JSON.parse(fs.readFileSync(file.replace(/prints\.bin$/, "meta.json"), "utf8"));
  const buf = fs.readFileSync(file);
  const ids = new Set();
  for (let i = 0; i < meta.prints; i++) {
    const h = buf.subarray(i * 16, i * 16 + 16).toString("hex");
    ids.add(`${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`);
  }
  return ids;
}

async function download(cards, dir, field) {
  let next = 0;
  async function worker() {
    while (next < cards.length) {
      const c = cards[next++];
      const file = path.join(dir, `${c.id}.jpg`);
      for (let a = 0; a < 4 && !fs.existsSync(file); a++) {
        const res = await fetch(c[field], { headers: { "User-Agent": UA["User-Agent"] } }).catch(() => null);
        if (res?.ok) fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
        else await sleep(1000 * (a + 1));
      }
    }
  }
  await Promise.all(Array.from({ length: 8 }, worker));
}

const base = readIds(path.join(PACK, "base/prints.bin"));
const all = await listPrints();
const fresh = all.filter((c) => !base.has(c.id));
console.log(`Drucke: ${all.length}, in der Grundmenge: ${base.size}, neu: ${fresh.length}`);
const deltaDir = path.join(PACK, "delta");
if (!fresh.length) {
  fs.rmSync(deltaDir, { recursive: true, force: true });
} else {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "scan-pack-"));
  // Fingerabdrücke aus den großen Bildern (wie die App sie bisher selbst berechnet hat),
  // Merkmale aus den kleinen (sind ähnlich unscharf wie ein Kamerabild – bessere Treffer)
  const big = path.join(tmp, "normal");
  const small = path.join(tmp, "small");
  fs.mkdirSync(big);
  fs.mkdirSync(small);
  await download(fresh, big, "normal");
  await download(fresh, small, "small");
  const have = fresh.filter((c) => fs.existsSync(path.join(big, `${c.id}.jpg`)) && fs.existsSync(path.join(small, `${c.id}.jpg`)));
  const hashes = await computeHashes(have.map((c) => c.id), big);
  const prints = have.filter((c) => hashes[c.id]);
  // ein Artwork je Illustration (das erste Bild davon)
  const arts = [];
  const artOf = new Map();
  for (const c of prints) if (!artOf.has(c.ill)) artOf.set(c.ill, arts.push(c) - 1);
  const feats = await spatialFeatures(arts.map((c) => path.join(small, `${c.id}.jpg`)), (d, n) => d % 640 === 0 && console.log(`Merkmale ${d}/${n}`));
  const proj = readProj(PACK);
  const { vecs, scales } = project(feats, proj);
  const names = [...new Set(arts.map((c) => c.name))].sort();
  const nidx = new Map(names.map((n, i) => [n, i]));
  fs.mkdirSync(deltaDir, { recursive: true });
  const meta = { version: VERSION, dims: proj.dims, arts: arts.length, prints: prints.length, names, artName: arts.map((c) => nidx.get(c.name)) };
  fs.writeFileSync(path.join(deltaDir, "meta.json"), JSON.stringify(meta));
  fs.writeFileSync(path.join(deltaDir, "arts.bin"), Buffer.concat([Buffer.from(vecs.buffer), Buffer.from(scales.buffer)]));
  const idBytes = Buffer.concat(prints.map((c) => Buffer.from(c.id.replace(/-/g, ""), "hex")));
  const artIdx = Buffer.from(new Uint32Array(prints.map((c) => artOf.get(c.ill))).buffer);
  const hashBytes = Buffer.concat(prints.map((c) => Buffer.from(hashes[c.id], "hex")));
  fs.writeFileSync(path.join(deltaDir, "prints.bin"), Buffer.concat([idBytes, artIdx, hashBytes]));
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`Nachtrag: ${arts.length} Artworks, ${prints.length} Drucke`);
}
// Downloadgröße für die Anzeige in der App
const files = [];
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : files.push(path.join(d, e.name))));
walk(PACK);
walk(path.join(repo, "public/ml/mobilenet_v2_1.0_224"));
const bytes = files.filter((f) => !f.endsWith("size.json")).reduce((s, f) => s + fs.statSync(f).size, 0);
// Stand des Nachtrags: die App lädt ihn neu, sobald sich dieser Wert ändert
const deltaPrints = path.join(deltaDir, "prints.bin");
const delta = fs.existsSync(deltaPrints) ? crypto.createHash("sha1").update(fs.readFileSync(deltaPrints)).digest("hex").slice(0, 12) : null;
fs.writeFileSync(path.join(PACK, "size.json"), JSON.stringify({ bytes, mb: Math.round(bytes / 1e6), delta }));
console.log(`Paket: ${Math.round(bytes / 1e6)} MB`);

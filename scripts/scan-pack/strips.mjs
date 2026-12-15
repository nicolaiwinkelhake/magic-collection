// Ecken-Vorlagen für „The List“: alle The-List-Drucke und ihre Originale (gleicher Set-Code
// und gleiche Nummer, z. B. „MKM-94“ → MKM 94). Die App vergleicht damit die linke untere
// Ecke des Kamerabilds, ohne Bilder nachzuladen (lib/listIcon.ts, lib/scanPack.ts).
// Als Skript: node strips.mjs <cards.json> <bild-ordner (normal)> <out list.bin.gz>
//   cards.json: [{ id, name, set, n }]
import fs from "node:fs";
import zlib from "node:zlib";
import { inBrowser } from "./hashes.mjs";

// wie normNumber in lib/printChoice.ts
const norm = (n) => String(n ?? "").replace(/^0+/, "").replace(/\D+$/, "").toLowerCase();

/** IDs der The-List-Drucke und ihrer Originale */
export function listIds(cards) {
  const byCode = new Map();
  for (const c of cards) {
    const k = `${c.set}|${norm(c.n)}`;
    byCode.set(k, [...(byCode.get(k) ?? []), c.id]);
  }
  const out = new Set();
  for (const c of cards) {
    if (c.set !== "plst") continue;
    out.add(c.id);
    const m = String(c.n).match(/^([a-z0-9]+)-0*(\w+)$/i);
    if (m) for (const id of byCode.get(`${m[1].toLowerCase()}|${norm(m[2])}`) ?? []) out.add(id);
  }
  return [...out];
}

/** ids → { id: hex (4 Byte Skala + 800 Byte Int8) | null } */
export function computeStrips(ids, imgDir, onProgress) {
  return inBrowser("strip-entry.ts", "stripMany", ids, imgDir, onProgress);
}

/** list.bin.gz (gzip, die App entpackt): Uint32 Anzahl, je Vorlage 16 Byte ID, dann je Vorlage 4 + 800 Byte (Skala, Werte) */
export function writeStrips(file, strips) {
  const ids = Object.keys(strips).filter((id) => strips[id]).sort();
  const head = Buffer.from(new Uint32Array([ids.length]).buffer);
  const idBytes = Buffer.concat(ids.map((id) => Buffer.from(id.replace(/-/g, ""), "hex")));
  const data = Buffer.concat(ids.map((id) => Buffer.from(strips[id], "hex")));
  fs.writeFileSync(file, zlib.gzipSync(Buffer.concat([head, idBytes, data]), { level: 9 }));
  return ids.length;
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const [, , cardsFile, imgDir, outFile] = process.argv;
  const ids = listIds(JSON.parse(fs.readFileSync(cardsFile, "utf8")));
  console.error("Vorlagen", ids.length);
  const strips = await computeStrips(ids, imgDir, (d, n) => d % 2000 < 200 && console.error(d, n));
  console.error("fertig", writeStrips(outFile, strips), "geschrieben");
}

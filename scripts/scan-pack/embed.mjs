// Räumliche Merkmale für viele Bilder (Grundmenge, Trainings-/Testbilder):
// node embed.mjs <liste.json: [{id, path}]> <out-prefix> → <prefix>.sp.f32 (n × 11520) + <prefix>.ids.json
import fs from "node:fs";
import { spatialFeatures } from "./features.mjs";

const [, , listFile, prefix] = process.argv;
const list = JSON.parse(fs.readFileSync(listFile, "utf8"));
fs.rmSync(`${prefix}.sp.f32`, { force: true });
// in Blöcken schreiben (die Grundmenge ist größer als 2 GB)
for (let i = 0; i < list.length; i += 3200) {
  const part = list.slice(i, i + 3200);
  const feats = await spatialFeatures(part.map((x) => x.path));
  for (const f of feats) fs.appendFileSync(`${prefix}.sp.f32`, Buffer.from(f.buffer, f.byteOffset, f.byteLength));
  console.error(Math.min(i + 3200, list.length), list.length);
}
fs.writeFileSync(`${prefix}.ids.json`, JSON.stringify(list.map((x) => x.id)));

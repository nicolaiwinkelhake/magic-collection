// Bilderkennung im Browser messen – mit genau dem App-Code (lib/scanPackClient.ts) und dem
// Paket aus public/: node scripts/scan-pack/bench.mjs <karten.json [{id,name}]> <bild-ordner> [bedingungen]
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const here = path.dirname(new URL(import.meta.url).pathname);
const repo = path.resolve(here, "../..");
const req = createRequire(path.join(repo, "package.json"));
const { chromium } = req("playwright");
const { build } = req("esbuild");
const [, , cardsFile, imgDir, conds = "typisch,schwer,dunkel,fern"] = process.argv;
const CONDITIONS = {
  typisch: { scale: [0.82, 1.02], offset: 0.05, rot: 3, blur: [0.4, 1.2], brightness: [0.8, 1.1], noise: 14, glare: 0.1, squash: 0.96 },
  schwer: { scale: [0.7, 1.05], offset: 0.09, rot: 7, blur: [1.0, 2.2], brightness: [0.55, 1.2], noise: 26, glare: 0.4, squash: 0.92 },
  fern: { scale: [0.5, 0.62], offset: 0.12, rot: 4, blur: [0.5, 1.2], brightness: [0.8, 1.1], noise: 14, glare: 0.1, squash: 0.96 },
  dunkel: { scale: [0.82, 1.02], offset: 0.05, rot: 3, blur: [0.8, 1.6], brightness: [0.3, 0.45], noise: 30, glare: 0, squash: 0.96 },
};
const bundle = await build({ entryPoints: [path.join(repo, "scripts/scan-bench/harness.ts")], bundle: true, write: false, format: "esm", platform: "browser", alias: { "@": repo }, logLevel: "error" });
const js = bundle.outputFiles[0].text;
const server = http.createServer((rq, res) => {
  const url = decodeURIComponent(new URL(rq.url, "http://x").pathname);
  if (url === "/") return res.writeHead(200, { "content-type": "text/html" }).end('<script type="module" src="/harness.js"></script>');
  if (url === "/harness.js") return res.writeHead(200, { "content-type": "text/javascript" }).end(js);
  const file = url.startsWith("/img/") ? path.join(imgDir, path.basename(url)) : path.join(repo, "public", url);
  fs.readFile(file, (err, buf) => (err ? res.writeHead(404).end() : res.writeHead(200).end(buf)));
});
await new Promise((r) => server.listen(0, r));
const cards = JSON.parse(fs.readFileSync(cardsFile, "utf8"));
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const page = await browser.newPage();
page.on("pageerror", (e) => console.error("PAGE", e.message));
await page.goto(`http://localhost:${server.address().port}/`);
await page.waitForFunction(() => window.bench);
const t0 = Date.now();
if (!(await page.evaluate(() => window.bench.imageInit()))) throw new Error("Paket nicht geladen");
console.log(`Paket geladen in ${((Date.now() - t0) / 1000).toFixed(1)} s, Backend: ${await page.evaluate(() => window.tfBackend ?? "?")}`);
const rows = [];
for (const cn of conds.split(",")) {
  for (let i = 0; i < cards.length; i++) {
    const c = cards[i];
    const r = await page.evaluate(([u, cd, s]) => window.bench.imageMatch(u, cd, s), [`/img/${c.id}.jpg`, CONDITIONS[cn], i * 7919 + 13]);
    if (!r?.hits) continue;
    const lead = r.hits.length > 1 ? r.hits[0].score - r.hits[1].score : 1;
    rows.push({ cond: cn, ok: r.hits[0].name === c.name, top5: r.hits.some((h) => h.name === c.name), lead, ms: r.ms });
  }
  const R = rows.filter((r) => r.cond === cn);
  const ms = R.map((r) => r.ms).sort((a, b) => a - b);
  console.log(`${cn}: n=${R.length} Platz 1 ${((100 * R.filter((r) => r.ok).length) / R.length).toFixed(1)} %, unter 5 ${((100 * R.filter((r) => r.top5).length) / R.length).toFixed(1)} %, Zeit Median ${ms[ms.length >> 1]?.toFixed(0)} ms`);
}
for (const t of [0.06, 0.08, 0.1, 0.12, 0.15]) {
  const sel = rows.filter((r) => r.lead >= t);
  console.log(`Vorsprung ≥ ${t}: allein entschieden ${((100 * sel.length) / rows.length).toFixed(1)} %, davon falsch ${sel.filter((r) => !r.ok).length}`);
}
await browser.close();
server.close();

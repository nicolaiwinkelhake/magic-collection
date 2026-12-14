// Künstliche Kamerabilder → entzerrte Karten: node queries.mjs <cards-sample.json> <normal-ordner> <out-ordner> <bedingungen>
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
const repo = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
const req = createRequire(repo + "/package.json");
const { chromium } = req("playwright");
const { build } = req("esbuild");
const [, , sampleFile, imgDir, outDir, conds = "typisch"] = process.argv;
const CONDITIONS = {
  typisch: { scale: [0.82, 1.02], offset: 0.05, rot: 3, blur: [0.4, 1.2], brightness: [0.8, 1.1], noise: 14, glare: 0.1, squash: 0.96 },
  schwer: { scale: [0.7, 1.05], offset: 0.09, rot: 7, blur: [1.0, 2.2], brightness: [0.55, 1.2], noise: 26, glare: 0.4, squash: 0.92 },
  fern: { scale: [0.5, 0.62], offset: 0.12, rot: 4, blur: [0.5, 1.2], brightness: [0.8, 1.1], noise: 14, glare: 0.1, squash: 0.96 },
  dunkel: { scale: [0.82, 1.02], offset: 0.05, rot: 3, blur: [0.8, 1.6], brightness: [0.3, 0.45], noise: 30, glare: 0, squash: 0.96 },
};
const bundle = await build({ entryPoints: [repo + "/scripts/scan-bench/harness.ts"], bundle: true, write: false, format: "esm", platform: "browser", alias: { "@": repo }, logLevel: "error" });
const js = bundle.outputFiles[0].text;
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (url === "/") return res.writeHead(200, { "content-type": "text/html" }).end('<script type="module" src="/harness.js"></script>');
  if (url === "/harness.js") return res.writeHead(200, { "content-type": "text/javascript" }).end(js);
  fs.readFile(path.join(imgDir, path.basename(url)), (err, buf) => (err ? res.writeHead(404).end() : res.writeHead(200, { "content-type": "image/jpeg" }).end(buf)));
});
await new Promise((r) => server.listen(0, r));
const sample = JSON.parse(fs.readFileSync(sampleFile, "utf8"));
const browser = await chromium.launch();
const page = await browser.newPage();
page.on("pageerror", (e) => console.error("PAGE", e.message));
await page.goto(`http://localhost:${server.address().port}/`);
await page.waitForFunction(() => window.bench);
const out = [];
for (const cn of conds.split(",")) {
  fs.mkdirSync(path.join(outDir, cn), { recursive: true });
  for (let i = 0; i < sample.length; i++) {
    const c = sample[i];
    const d = await page.evaluate(([u, cd, s]) => window.bench.cardImage(u, cd, s, 0), [`/${c.id}.jpg`, CONDITIONS[cn], i * 7919 + 13]);
    if (!d) continue;
    const p = path.join(outDir, cn, `${c.id}.jpg`);
    fs.writeFileSync(p, Buffer.from(d.split(",")[1], "base64"));
    out.push({ id: c.id, cond: cn, path: p });
  }
  console.error(cn, out.length);
}
fs.writeFileSync(path.join(outDir, "queries.json"), JSON.stringify(out));
await browser.close();
server.close();

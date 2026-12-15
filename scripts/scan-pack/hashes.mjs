// Fingerabdrücke der Drucke mit genau dem Code der App (lib/printHashClient.ts, im Browser).
// Als Skript: node hashes.mjs <cards.json> <bild-ordner> <out.json>
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const here = path.dirname(new URL(import.meta.url).pathname);
const repo = path.resolve(here, "../..");
const req = createRequire(path.join(repo, "package.json"));

/** ids → { id: hex (24 Byte) | null }, Bilder unter imgDir/<id>.jpg */
export function computeHashes(ids, imgDir, onProgress = () => {}) {
  return inBrowser("hash-entry.ts", "hashMany", ids, imgDir, onProgress);
}

/**
 * App-Code im Browser auf die Kartenbilder anwenden: `entry` setzt window[fn](ids) → Werte
 * (Bilder unter imgDir/<id>.jpg, im Browser unter /<id>.jpg).
 */
export async function inBrowser(entry, fn, ids, imgDir, onProgress = () => {}) {
  const { chromium } = req("playwright");
  const { build } = req("esbuild");
  const bundle = await build({ entryPoints: [path.join(here, entry)], bundle: true, write: false, format: "esm", platform: "browser", alias: { "@": repo }, logLevel: "error" });
  const js = bundle.outputFiles[0].text;
  const server = http.createServer((rq, res) => {
    const url = decodeURIComponent(new URL(rq.url, "http://x").pathname);
    if (url === "/") return res.writeHead(200, { "content-type": "text/html" }).end('<script type="module" src="/h.js"></script>');
    if (url === "/h.js") return res.writeHead(200, { "content-type": "text/javascript" }).end(js);
    fs.readFile(path.join(imgDir, path.basename(url)), (err, buf) => (err ? res.writeHead(404).end() : res.writeHead(200, { "content-type": "image/jpeg" }).end(buf)));
  });
  await new Promise((r) => server.listen(0, r));
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    page.on("pageerror", (e) => console.error("Seite:", e.message));
    await page.goto(`http://localhost:${server.address().port}/`);
    await page.waitForFunction((f) => window[f], fn);
    const out = {};
    for (let i = 0; i < ids.length; i += 200) {
      const part = ids.slice(i, i + 200);
      const hs = await page.evaluate(([f, x]) => window[f](x), [fn, part]);
      part.forEach((id, k) => (out[id] = hs[k]));
      onProgress(Math.min(i + 200, ids.length), ids.length);
    }
    return out;
  } finally {
    await browser.close();
    server.close();
  }
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const [, , cardsFile, imgDir, outFile] = process.argv;
  const ids = JSON.parse(fs.readFileSync(cardsFile, "utf8")).map((c) => c.id);
  const out = await computeHashes(ids, imgDir, (d, n) => d % 10000 < 200 && console.error(d, n));
  fs.writeFileSync(outFile, JSON.stringify(out));
  console.error("fertig", Object.keys(out).length, Object.values(out).filter((x) => !x).length, "ohne");
}

// Merkmale wie in der App (lib/scanPackClient.ts, embedCard) – mit TensorFlow.js für Node.
// Gemeinsam genutzt vom Bauen der Grundmenge (embed.mjs) und vom Nachtrag (update.mjs).
// Braucht: npm i --no-save @tensorflow/tfjs-node@4.22.0
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const repo = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
const tf = createRequire(path.join(repo, "package.json"))("@tensorflow/tfjs-node");
export const MODEL_DIR = path.join(repo, "public/ml/mobilenet_v2_1.0_224");
export const FEATURE_NODE = "module_apply_default/MobilenetV2/Conv_1/Relu6";
export { tf };

let model = null;
export async function loadModel() {
  model ??= await tf.loadGraphModel("file://" + path.join(MODEL_DIR, "model.json"));
  return model;
}

/** Bilddateien → räumliche Merkmale (3×3 Bereiche × 1280, L2-normiert) als Float32Array je Bild */
export async function spatialFeatures(files, onBatch = () => {}) {
  const m = await loadModel();
  const out = [];
  for (let i = 0; i < files.length; i += 32) {
    const batch = files.slice(i, i + 32);
    const t = tf.tidy(() => {
      const xs = batch.map((f) => {
        let img;
        try {
          img = tf.node.decodeImage(fs.readFileSync(f), 3);
        } catch {
          img = tf.zeros([88, 63, 3]);
        }
        let x = tf.image.resizeBilinear(img.toFloat().div(255), [224, 224]);
        // Helligkeit/Kontrast angleichen (wie in der App)
        const { mean, variance } = tf.moments(x, [0, 1, 2], true);
        return x.sub(mean).div(variance.sqrt().add(0.02)).mul(0.22).add(0.5).clipByValue(0, 1);
      });
      const fm = m.execute(tf.stack(xs), FEATURE_NODE);
      const r = tf.avgPool(fm, 3, 2, "valid").reshape([batch.length, -1]);
      return r.div(r.norm(2, 1, true));
    });
    const data = await t.data();
    t.dispose();
    for (let k = 0; k < batch.length; k++) out.push(data.slice(k * 11520, (k + 1) * 11520));
    onBatch(Math.min(i + 32, files.length), files.length);
  }
  return out;
}

/** proj.json + proj.bin lesen */
export function readProj(dir) {
  const meta = JSON.parse(fs.readFileSync(path.join(dir, "proj.json"), "utf8"));
  const buf = fs.readFileSync(path.join(dir, "proj.bin"));
  const f = new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
  let o = 0;
  const take = (n) => f.subarray(o, (o += n));
  const { inDim, regions, c, dims } = meta;
  return { ...meta, mu1: take(inDim), P1: take(inDim * c), mu2: take(regions * c), P2: take(regions * c * dims) };
}

/** Räumliche Merkmale → Paketvektoren (int8 + Skala), wie embedCard in der App */
export function project(features, proj) {
  const { inDim, regions, c, dims } = proj;
  const P1 = tf.tensor2d(proj.P1, [inDim, c]);
  const P2 = tf.tensor2d(proj.P2, [regions * c, dims]);
  const mu1 = tf.tensor1d(proj.mu1);
  const mu2 = tf.tensor1d(proj.mu2);
  const vecs = new Int8Array(features.length * dims);
  const scales = new Float32Array(features.length);
  features.forEach((feat, k) => {
    const z = tf.tidy(() => {
      let y = tf.tensor2d(feat, [regions, inDim]).sub(mu1).matMul(P1).reshape([1, -1]);
      y = y.div(y.norm(2, 1, true));
      const zz = y.sub(mu2).matMul(P2);
      return zz.div(zz.norm(2, 1, true)).reshape([-1]);
    });
    const v = z.dataSync();
    z.dispose();
    let mx = 0;
    for (const x of v) mx = Math.max(mx, Math.abs(x));
    const s = mx / 127 || 1;
    for (let d = 0; d < dims; d++) vecs[k * dims + d] = Math.round(v[d] / s);
    scales[k] = s;
  });
  [P1, P2, mu1, mu2].forEach((t) => t.dispose());
  return { vecs, scales };
}

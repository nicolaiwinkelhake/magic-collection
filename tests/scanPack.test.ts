import { describe, expect, it } from "vitest";
import { STRIP_H, STRIP_W } from "@/lib/listIcon";
import { STRIP_N, hashBytes, imageChoice, lead, makePack, packHash, packStrip, parsePart, quantizeStrip, searchArts, uuidFromBytes, uuidToBytes, type PackMeta } from "@/lib/scanPack";

const ID1 = "0000579f-7b35-4ed3-b44c-db2a538066fe";
const ID2 = "ffa6ba0c-8f3a-4b1f-9c3b-8b0f5e3d2a11";

function build(vectors: number[][], names: string[], artName: number[], prints: Array<{ id: string; art: number; bits: number[] }>) {
  const dims = vectors[0].length;
  const meta: PackMeta = { version: "t", dims, arts: vectors.length, prints: prints.length, names, artName };
  const arts = new ArrayBuffer(vectors.length * dims + vectors.length * 4);
  const i8 = new Int8Array(arts, 0, vectors.length * dims);
  const sc = new Float32Array(vectors.length);
  vectors.forEach((v, a) => {
    const m = Math.max(...v.map(Math.abs)) || 1;
    v.forEach((x, d) => (i8[a * dims + d] = Math.round((x / m) * 127)));
    sc[a] = m / 127;
  });
  new Uint8Array(arts).set(new Uint8Array(sc.buffer), vectors.length * dims);
  const m = prints.length;
  const pb = new Uint8Array(m * 44);
  prints.forEach((p, i) => {
    uuidToBytes(p.id, pb, i * 16);
    new DataView(pb.buffer).setUint32(m * 16 + i * 4, p.art, true);
    pb.set(hashBytes(p.bits), m * 20 + i * 24);
  });
  return parsePart(meta, arts, pb.buffer);
}

const bits = (on: number) => Array.from({ length: 192 }, (_, i) => (i % on === 0 ? 1 : 0));

describe("Scanner-Datenpaket", () => {
  it("IDs hin und zurück", () => {
    const b = new Uint8Array(16);
    uuidToBytes(ID1, b, 0);
    expect(uuidFromBytes(b, 0)).toBe(ID1);
  });
  it("liest Teile und liefert Fingerabdrücke je Druck", () => {
    const part = build([[1, 0, 0, 0], [0, 1, 0, 0]], ["Sol Ring", "Opt"], [0, 1], [
      { id: ID1, art: 0, bits: bits(3) },
      { id: ID2, art: 1, bits: bits(5) },
    ]);
    const pack = makePack([part]);
    expect(Array.from(packHash(pack, ID2)!)).toEqual(bits(5));
    expect(packHash(pack, "nicht-da")).toBeNull();
  });
  it("prüft die Dateigrößen", () => {
    const meta: PackMeta = { version: "t", dims: 4, arts: 2, prints: 1, names: [], artName: [] };
    expect(() => parsePart(meta, new ArrayBuffer(3), new ArrayBuffer(44))).toThrow();
  });
  it("sucht die ähnlichsten Karten, je Name einmal, über alle Teile", () => {
    const a = build([[1, 0, 0, 0], [0.9, 0.1, 0, 0], [0, 0, 1, 0]], ["Sol Ring", "Opt"], [0, 0, 1], [{ id: ID1, art: 0, bits: bits(3) }]);
    const b = build([[0.7, 0.7, 0, 0]], ["Arcane Signet"], [0], [{ id: ID2, art: 0, bits: bits(4) }]);
    const hits = searchArts(makePack([a, b]), Float32Array.from([1, 0, 0, 0]), 5);
    expect(hits.map((h) => h.name)).toEqual(["Sol Ring", "Arcane Signet", "Opt"]);
    expect(hits[0].score).toBeCloseTo(1, 1);
    expect(lead(hits)).toBeCloseTo(1 - 0.707, 1);
  });
});

describe("Ecken-Vorlagen „The List“ im Paket", () => {
  const strip = (k: number) => {
    const v = Float32Array.from({ length: STRIP_N }, (_, i) => Math.sin(i * k) - Math.sin(i * k) / 2);
    const n = Math.hypot(...v);
    return v.map((x) => x / n);
  };
  const listBin = (items: Array<[string, Float32Array]>) => {
    const out = new Uint8Array(4 + items.length * (16 + 4 + STRIP_N));
    new DataView(out.buffer).setUint32(0, items.length, true);
    items.forEach(([id, v], i) => {
      uuidToBytes(id, out, 4 + i * 16);
      out.set(quantizeStrip(v), 4 + items.length * 16 + i * (4 + STRIP_N));
    });
    return out.buffer;
  };
  it("passt zur Größe der Vorlagen in lib/listIcon.ts", () => expect(STRIP_N).toBe(STRIP_W * STRIP_H));
  it("liefert die Vorlage eines Drucks fast unverändert zurück", () => {
    const meta: PackMeta = { version: "t", dims: 4, arts: 0, prints: 0, names: [], artName: [] };
    const a = strip(0.3);
    const b = strip(1.7);
    const pack = makePack([parsePart(meta, new ArrayBuffer(0), new ArrayBuffer(0), listBin([[ID1, a], [ID2, b]]))]);
    const got = packStrip(pack, ID2)!;
    let dot = 0;
    for (let i = 0; i < STRIP_N; i++) dot += got[i] * b[i];
    expect(dot).toBeGreaterThan(0.999);
    expect(packStrip(pack, "nicht-da")).toBeNull();
    expect(packStrip(null, ID1)).toBeNull();
  });
  it("ohne list.bin keine Vorlagen", () => {
    expect(packStrip(makePack([build([[1, 0, 0, 0]], ["Opt"], [0], [{ id: ID1, art: 0, bits: bits(3) }])]), ID1)).toBeNull();
  });
  it("prüft die Größe von list.bin", () => {
    const meta: PackMeta = { version: "t", dims: 4, arts: 0, prints: 0, names: [], artName: [] };
    const bad = new Uint8Array(30);
    new DataView(bad.buffer).setUint32(0, 2, true);
    expect(() => parsePart(meta, new ArrayBuffer(0), new ArrayBuffer(0), bad.buffer)).toThrow();
  });
});

describe("Karte aus Bildtreffern wählen", () => {
  const hits = (lead: number) => [
    { name: "Sol Ring", score: 0.8 },
    { name: "Opt", score: 0.8 - lead },
    { name: "Dire Moon", score: 0.5 },
  ];
  const none = () => false;
  it("Bild und Text stimmen überein (auch nicht an erster Stelle)", () => {
    expect(imageChoice(hits(0.01), (n) => n === "Dire Moon")).toEqual({ name: "Dire Moon", by: "text" });
  });
  it("großer Vorsprung: Bild allein", () => {
    expect(imageChoice(hits(0.2), none)).toEqual({ name: "Sol Ring", by: "bild" });
  });
  it("mittlerer Vorsprung nur, wenn das letzte Bild dasselbe zeigte", () => {
    expect(imageChoice(hits(0.08), none)).toBeNull();
    expect(imageChoice(hits(0.08), none, "Sol Ring")).toEqual({ name: "Sol Ring", by: "zweimal" });
    expect(imageChoice(hits(0.08), none, "Opt")).toBeNull();
  });
  it("kleiner Vorsprung oder keine Treffer → nichts", () => {
    expect(imageChoice(hits(0.01), none, "Sol Ring")).toBeNull();
    expect(imageChoice([], none)).toBeNull();
    expect(imageChoice(null, none)).toBeNull();
  });
});

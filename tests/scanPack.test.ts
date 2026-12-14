import { describe, expect, it } from "vitest";
import { hashBytes, imageChoice, lead, makePack, packHash, parsePart, searchArts, uuidFromBytes, uuidToBytes, type PackMeta } from "@/lib/scanPack";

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

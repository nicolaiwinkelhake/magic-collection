import { describe, expect, it } from "vitest";
import { choosePrint, fallbackPrint, narrowPrints, normNumber } from "@/lib/printChoice";

const bits = (fill: number, flip = 0) => {
  const a = new Uint8Array(192).fill(fill);
  for (let i = 0; i < flip; i++) a[i] = 1 - fill;
  return a;
};
const prints = [
  { id: "a", set: "c21", collectorNumber: "263", hash: bits(0, 30) },
  { id: "b", set: "c20", collectorNumber: "252", hash: bits(0, 40) },
  { id: "c", set: "c19", collectorNumber: "221", hash: bits(1) },
  { id: "d", set: "cmr", collectorNumber: "472", hash: bits(0, 90) },
];

describe("Druck bestimmen", () => {
  it("Nummer allein grenzt auf einen Druck ein", () => {
    expect(choosePrint(prints, null, { number: "0252" })).toEqual({ best: prints[1], by: "nummer" });
  });
  it("Set allein grenzt ein", () => {
    expect(choosePrint(prints, null, { set: "C19" })?.best.id).toBe("c");
  });
  it("Nummer und Set zusammen", () => {
    expect(choosePrint(prints, null, { set: "c21", number: "263" })?.by).toBe("nummer+set");
  });
  it("nicht passende Angaben werden ignoriert, dann entscheidet das Bild", () => {
    const cam = bits(0, 28);
    expect(choosePrint(prints, cam, { number: "999" })).toEqual({ best: prints[0], by: "bild" });
  });
  it("Bild nur, wenn eindeutig", () => {
    expect(choosePrint(prints, bits(0, 35), null)).toBeNull(); // a (5) und b (5) gleich nah
  });
  it("Hilfsfunktionen", () => {
    expect(normNumber("007a")).toBe("7");
    expect(narrowPrints(prints, { set: "xxx" }).list).toHaveLength(4);
  });
});

// Echte Korrekturen aus dem Scanner (Druck stand falsch, von Hand korrigiert)
describe("Ersatzwahl ohne eindeutige Infozeile", () => {
  type P = { id: string; set: string; collectorNumber: string; setType: string; releasedAt: string };
  const p = (s: string): P[] =>
    s.split(" ").map((x) => {
      const [set, collectorNumber, setType, releasedAt] = x.split(":");
      return { id: `${set}-${collectorNumber}`, set, collectorNumber, setType, releasedAt };
    });
  const cases: Array<[string, string | null, string, string]> = [
    ["Pyrohemia", "8", "plc:119:expansion:2007-02-02 cmd:132:commander:2011-06-17 cma:86:commander:2017-06-09 plst:PLC-119:masters:2024-08-02", "plc"],
    ["Exquisite Blood", "235", "avr:102:expansion:2012-05-04 jmp:231:draft_innovation:2020-07-17 lcc:195:commander:2023-11-17 sld:1798:box:2024-08-27", "jmp"],
    ["Ohran Viper", null, "csp:115:expansion:2006-07-21 ddm:57:duel_deck:2014-03-14 c15:194:commander:2015-11-13", "csp"],
    ["Vines of Vastwood", "1", "zen:193:expansion:2009-10-02 mm2:168:masters:2015-05-22 plst:ZEN-193:masters:2024-08-02", "zen"],
    ["Surrakar Spellblade", "3", "roe:90:expansion:2010-04-23 mm2:60:masters:2015-05-22", "roe"],
    ["Mutagenic Growth", "5", "nph:116:expansion:2011-05-13 mm2:149:masters:2015-05-22", "nph"],
    ["Become Immense", "150", "ktk:130:expansion:2014-09-26 uma:157:masters:2018-12-07 tsr:358:masters:2021-03-19", "ktk"],
    ["Sunder Shaman", "0", "rna:210:expansion:2019-01-25 rvr:230:masters:2024-01-12", "rna"],
    ["Neheb", "10", "war:140:expansion:2019-05-03 pwar:140s:promo:2019-05-03 dmc:125:commander:2022-09-09", "war"],
    ["Groundswell", "22", "wwk:104:expansion:2010-02-05 ddp:15:duel_deck:2015-08-28 j22:669:draft_innovation:2022-12-02 j25:667:draft_innovation:2024-11-15", "j22"],
  ];
  for (const [name, number, list, want] of cases)
    it(`${name}: ${want}`, () => expect(fallbackPrint(p(list), { number })?.set).toBe(want));

  it("ohne Erweiterungsdruck und ohne Nummernhinweis: keine Wahl", () => {
    expect(fallbackPrint(p("c20:210:commander:2020-04-17 ddj:12:duel_deck:2012-09-07"), { number: null })).toBeNull();
  });
  it("mit Kamerabild nur unter ähnlich aussehenden Drucken (Fallen Angel: A25 statt Legends)", () => {
    const cam = bits(0, 30);
    const list = p("leg:97:expansion:1994-06-01 7ed:134:core:2001-04-11 a25:91:masters:2018-03-16 plst:A25-91:masters:2019-11-07 cma:60:commander:2017-06-09").map(
      (x, i) => ({ ...x, hash: bits(0, [120, 110, 32, 30, 53][i]) }),
    );
    expect(fallbackPrint(list, null, cam)?.set).toBe("a25");
    // ohne Kamerabild wie bisher der Erstdruck
    expect(fallbackPrint(list, null)?.set).toBe("leg");
    // gleiches Artwork im regulären Set → weiterhin der Erstdruck
    const same = list.map((x) => (x.set === "leg" ? { ...x, hash: bits(0, 36) } : x));
    expect(fallbackPrint(same, null, cam)?.set).toBe("leg");
  });
  it("Kamerabild unbrauchbar (alles weit weg): wie ohne Bild", () => {
    const list = p("leg:97:expansion:1994-06-01 a25:91:masters:2018-03-16").map((x) => ({ ...x, hash: bits(1) }));
    expect(fallbackPrint(list, null, bits(0))?.set).toBe("leg");
  });
  it("ein einziger Druck: keine Ersatzwahl nötig", () => {
    expect(fallbackPrint(p("roe:90:expansion:2010-04-23"), null)).toBeNull();
  });
});

import { listPair } from "@/lib/printChoice";

describe("The-List-Druck zur erkannten Karte", () => {
  const p = (id: string, set: string, collectorNumber: string) => ({ id, set, collectorNumber });
  it("gleicher Aufdruck wie der erkannte Druck", () => {
    const prints = [p("cmm", "cmm", "33"), p("l1", "plst", "CMM-33"), p("l2", "plst", "C17-40"), p("c17", "c17", "40")];
    expect(listPair(prints, { id: "cmm", set: "cmm", collectorNumber: "33" })).toEqual({ list: prints[1], orig: prints[0] });
    expect(listPair(prints, { id: "c17", set: "c17", collectorNumber: "040" })).toEqual({ list: prints[2], orig: prints[3] });
  });
  it("anderer Druck vermutet: der einzige The-List-Druck samt Original", () => {
    const prints = [p("avr", "avr", "12"), p("a25", "a25", "7"), p("l", "plst", "A25-7")];
    expect(listPair(prints, { id: "avr", set: "avr", collectorNumber: "12" })).toEqual({ list: prints[2], orig: prints[1] });
  });
  it("mehrere The-List-Drucke, keiner passt → nichts; ohne The List → nichts", () => {
    const prints = [p("x", "m19", "1"), p("l1", "plst", "A25-7"), p("l2", "plst", "C17-40")];
    expect(listPair(prints, { id: "x", set: "m19", collectorNumber: "1" })).toBeNull();
    expect(listPair([p("x", "m19", "1")], { id: "x" })).toBeNull();
  });
});

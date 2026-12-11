import { describe, expect, it } from "vitest";
import { comboCuts, comboFits } from "@/lib/comboPlan";
import { toComboDetail } from "@/lib/commanderSpellbook";
import { buildGuidePrompt } from "@/lib/comboGuide";
import type { DoctorDeckCard } from "@/lib/deckDoctor";

const card = (name: string, extra: Partial<DoctorDeckCard> = {}): DoctorDeckCard =>
  ({ id: `id-${name}`, name, type_line: "Creature — Elf", cmc: 2, is_commander: false, image_url: null, oracle_text: null, mana_cost: null, produced_mana: null, ...extra }) as DoctorDeckCard;

describe("comboFits", () => {
  const decks = [
    { id: "a", name: "Elfen", identity: ["G"], cards: [card("Umbral Mantle"), card("Priest of Titania")] },
    { id: "b", name: "Golgari", identity: ["B", "G"], cards: [card("Priest of Titania")] },
    { id: "c", name: "Mono-Rot", identity: ["R"], cards: [card("Umbral Mantle")] },
    { id: "d", name: "Simic", identity: ["G", "U"], cards: [] },
  ];
  it("trennt vollständige Decks und sortiert Kandidaten nach vorhandenen Karten", () => {
    const r = comboFits(decks, ["Umbral Mantle", "Priest of Titania"], ["G"]);
    expect(r.complete.map((f) => f.deckId)).toEqual(["a"]);
    expect(r.candidates.map((f) => f.deckId)).toEqual(["b", "d"]);
    expect(r.candidates[0].missing).toEqual(["Umbral Mantle"]);
  });
  it("farblose Combos passen überall", () => {
    expect(comboFits(decks, ["X"], []).candidates).toHaveLength(4);
  });
});

describe("comboCuts", () => {
  const deck = [
    card("Commander", { is_commander: true }),
    card("Forest", { type_line: "Basic Land — Forest" }),
    card("Lieblingskarte", { keep: true }),
    card("Umbral Mantle"),
    card("Llanowar Elves"),
    card("Random Dork"),
    card("Big Dumb Thing", { cmc: 7 }),
  ];
  const edh = [{ name: "Llanowar Elves", inclusion: 0.8, synergy: 0.2, lift: 1, list: "creatures" }] as never;
  it("streicht die schwächsten Karten, nie Länder, Commander, behaltene oder Combo-Teile", () => {
    const cuts = comboCuts(deck, edh, new Map(), ["Umbral Mantle"], 2);
    expect(cuts.map((c) => c.name)).toEqual(["Big Dumb Thing", "Random Dork"]);
    expect(cuts[0].id).toBe("id-Big Dumb Thing");
  });
  it("liefert höchstens so viele wie verlangt", () => {
    expect(comboCuts(deck, edh, new Map(), [], 0)).toEqual([]);
    expect(comboCuts(deck, edh, new Map(), [], 10).map((c) => c.name)).not.toContain("Forest");
  });
});

describe("toComboDetail / buildGuidePrompt", () => {
  const detail = toComboDetail({
    id: "690-3966",
    uses: [
      { card: { name: "Sanguine Bond", typeLine: "Enchantment", imageUriFrontNormal: "https://cards.scryfall.io/x.webp" }, zoneLocations: ["B"] },
      { card: { name: "Exquisite Blood", typeLine: "Enchantment" }, zoneLocations: ["B"] },
    ],
    produces: [{ feature: { name: "Infinite lifeloss" } }],
    description: "Gain life.\nSanguine Bond triggers.\n",
    identity: "B",
    notablePrerequisites: "You have a way to gain life.",
  });
  it("wandelt die Spellbook-Variante um", () => {
    expect(detail.steps).toEqual(["Gain life.", "Sanguine Bond triggers."]);
    expect(detail.identity).toEqual(["B"]);
    expect(detail.cards[1].image).toBeNull();
  });
  it("Prompt enthält Kartentext, Zonen und Schritte", () => {
    const p = buildGuidePrompt(detail, new Map([["Sanguine Bond", "Whenever you gain life, target opponent loses that much life."]]));
    expect(p).toContain("Sanguine Bond (Enchantment; zu Beginn: Spielfeld)");
    expect(p).toContain("target opponent loses");
    expect(p).toContain("2. Sanguine Bond triggers.");
    expect(p).toContain("Besondere Voraussetzungen: You have a way to gain life.");
  });
});

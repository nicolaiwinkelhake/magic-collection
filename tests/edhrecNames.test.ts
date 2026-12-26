import { describe, expect, it } from "vitest";
import { alignNames } from "@/lib/edhrecNames";
import { loadSalt } from "@/lib/edhrecSalt";
import { deckSynergy } from "@/lib/deckSynergy";
import { deckHealth, planSwaps, type DoctorDeckCard } from "@/lib/deckDoctor";
import type { CardRole } from "@/lib/cardRoles";
import type { EdhrecCard } from "@/lib/edhrec";

const FULL = "Kessig Naturalist // Lord of the Ulvenwald";
const e = (name: string, inclusion: number, synergy: number): EdhrecCard => ({ name, inclusion, synergy, lift: 1, list: "creatures" });
const names = (cards: Array<{ name: string }>) => cards.map((c) => c.name);

describe("EDHREC-Namen abgleichen", () => {
  it("nimmt den vollen Namen, exakte Treffer und Rang der Quellen zuerst", () => {
    const edh = [{ name: "Kessig Naturalist" }, { name: "Fire // Ice" }, { name: "Sol Ring" }, { name: "Unbekannt" }];
    expect(names(alignNames(edh, [FULL, "Fire // Ice"], ["Sol Ring // Sol Ring"]))).toEqual([FULL, "Fire // Ice", "Sol Ring", "Unbekannt"]);
    expect(names(alignNames([{ name: "A" }], ["A"], ["A // B"]))).toEqual(["A"]);
    expect(names(alignNames([{ name: "A" }], [], ["A // B"]))).toEqual(["A // B"]);
  });

  it("Deck-Check wirft eine oft gespielte doppelseitige Karte nicht raus", () => {
    const deck: DoctorDeckCard[] = [{ name: FULL, type_line: "Creature — Human Werewolf // Creature — Werewolf", cmc: 2, is_commander: false }];
    const roles = new Map<string, CardRole[]>([[FULL, ["ramp"]], ["Bejeweled Warg", ["ramp"]]]);
    const edhrec = alignNames([e("Kessig Naturalist", 0.91, 0.87), e("Bejeweled Warg", 0.23, 0.22)], names(deck));
    const plan = planSwaps({
      deck, identity: ["R", "G"], commanderNames: [], edhrec, roles,
      info: new Map([["Bejeweled Warg", { typeLine: "Creature — Wolf", cmc: 3, eur: 1, image: null, identity: ["G"] }]]),
      availability: new Map([["Bejeweled Warg", { free: 1, owned: 1, friends: [] }]]),
      health: deckHealth(deck, roles),
    });
    expect(plan.swaps).toEqual([]);
    expect(names(plan.adds)).toEqual(["Bejeweled Warg"]);
    expect(deckSynergy(deck, edhrec, []).listed).toBe(1);
  });

  it("findet Salt über die Vorderseite", async () => {
    const db = { from: () => ({ select: () => ({ in: async (_: string, asked: string[]) => ({ data: [{ name: "Kessig Naturalist", salt: 0.3 }].filter((r) => asked.includes(r.name)) }) }) }) };
    expect(Array.from(await loadSalt(db as never, [FULL, "X"]))).toEqual([[FULL, 0.3]]);
  });
});

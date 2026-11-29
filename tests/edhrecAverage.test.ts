import { describe, expect, it } from "vitest";
import { averageDeckText, parseAverageDeck } from "@/lib/edhrecAverage";

describe("EDHREC-Durchschnitts-Deck", () => {
  const raw = {
    deck: {
      commander: ["Atraxa, Praetors' Voice"],
      cards: {
        Land: [["Command Tower", 1]],
        "Basic Land": [["Forest", 3], ["Island", 2]],
        Creature: [["Birds of Paradise", 1], ["Atraxa, Praetors' Voice", 1]],
        Kaputt: "x",
      },
    },
    container: { json_dict: { card: { num_decks: 10309 } } },
  };
  it("Abschnitte nach Typ sortiert, Commander nicht doppelt, Mengen gezählt", () => {
    const d = parseAverageDeck(raw, "atraxa-praetors-voice", "")!;
    expect(d.sections.map((s) => s.type)).toEqual(["Creature", "Land", "Basic Land"]);
    expect(d.sections[0].cards).toEqual([{ name: "Birds of Paradise", qty: 1 }]);
    expect(d.sections[2].label).toBe("Standardländer");
    expect(d.total).toBe(1 + 1 + 1 + 5);
    expect(d.numDecks).toBe(10309);
    expect(averageDeckText(d).split("\n")).toEqual([
      "1 Atraxa, Praetors' Voice",
      "1 Birds of Paradise",
      "1 Command Tower",
      "3 Forest",
      "2 Island",
    ]);
  });
  it("ohne Deckdaten: null", () => {
    expect(parseAverageDeck({}, "x", "")).toBeNull();
    expect(parseAverageDeck(null, "x", "")).toBeNull();
  });
});

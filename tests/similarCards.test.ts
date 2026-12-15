import { describe, expect, it } from "vitest";
import { cardFunctions, mainType, ownAvailability, reasonText, removalTargets, similarCards, similarForWishes, type SimilarInput } from "@/lib/similarCards";

const card = (name: string, type_line: string, cmc: number, color_identity: string[], oracle_text: string): SimilarInput => ({
  name,
  type_line,
  cmc,
  color_identity,
  oracle_text,
});

const counterspell = card("Counterspell", "Instant", 2, ["U"], "Counter target spell.");
const negate = card("Negate", "Instant", 2, ["U"], "Counter target noncreature spell.");
const cancel = card("Cancel", "Instant", 3, ["U"], "Counter target spell.");
const dissolve = card("Absorb", "Instant", 3, ["W", "U"], "Counter target spell. You gain 3 life.");
const swords = card("Swords to Plowshares", "Instant", 1, ["W"], "Exile target creature. Its controller gains life equal to its power.");
const path = card("Path to Exile", "Instant", 1, ["W"], "Exile target creature. Its controller may search their library for a basic land card, put that card onto the battlefield tapped, then shuffle.");
const disenchant = card("Disenchant", "Instant", 2, ["W"], "Destroy target artifact or enchantment.");
const wrath = card("Wrath of God", "Sorcery", 4, ["W"], "Destroy all creatures. They can't be regenerated.");
const doomBlade = card("Doom Blade", "Instant", 2, ["B"], "Destroy target nonblack creature.");
const rampant = card("Rampant Growth", "Sorcery", 2, ["G"], "Search your library for a basic land card, put that card onto the battlefield tapped, then shuffle.");
const cultivate = card("Cultivate", "Sorcery", 3, ["G"], "Search your library for up to two basic land cards, reveal those cards, put one onto the battlefield tapped and the other into your hand, then shuffle.");
const solRing = card("Sol Ring", "Artifact", 1, [], "{T}: Add {C}{C}.");
const arcane = card("Arcane Signet", "Artifact", 2, [], "{T}: Add one mana of any color in your commander's color identity.");
const demonic = card("Demonic Tutor", "Sorcery", 2, ["B"], "Search your library for a card, put that card into your hand, then shuffle.");
const bear = card("Grizzly Bears", "Creature — Bear", 2, ["G"], "");
const commandTower = card("Command Tower", "Land", 0, [], "{T}: Add one mana of any color in your commander's color identity.");
const exotic = card("Exotic Orchard", "Land", 0, [], "{T}: Add one mana of any color that a land an opponent controls could produce.");
const divination = card("Divination", "Sorcery", 3, ["U"], "Draw two cards.");

describe("cardFunctions", () => {
  it("erkennt typische Funktionen aus dem Oracle-Text", () => {
    expect(cardFunctions(counterspell)).toEqual(["counter"]);
    expect(cardFunctions(swords)).toEqual(["removal"]);
    expect(cardFunctions(wrath)).toEqual(["wipe"]);
    expect(cardFunctions(rampant)).toEqual(["ramp"]);
    expect(cardFunctions(solRing)).toEqual(["ramp"]);
    expect(cardFunctions(arcane)).toEqual(["ramp"]);
    expect(cardFunctions(demonic)).toEqual(["tutor"]);
    expect(cardFunctions(divination)).toEqual(["draw"]);
    expect(cardFunctions(bear)).toEqual([]);
  });

  it("Land-Suche ist Ramp, kein Tutor", () => {
    expect(cardFunctions(cultivate)).toEqual(["ramp"]);
  });

  it("Länder: nur Fixing, nicht jedes Land ist Ramp", () => {
    expect(cardFunctions(commandTower)).toEqual(["fixing"]);
    expect(cardFunctions(card("Forest", "Basic Land — Forest", 0, ["G"], "({T}: Add {G}.)"))).toEqual([]);
  });

  it("ignoriert Erinnerungstext und Ersatzeffekte", () => {
    expect(cardFunctions(card("Unearth", "Sorcery", 1, ["B"], "Return target creature card with mana value 3 or less from your graveyard to the battlefield.\nCycling {2} ({2}, Discard this card: Draw a card.)"))).toEqual(["recursion"]);
    expect(cardFunctions(card("Laboratory Maniac", "Creature — Human Wizard", 3, ["U"], "If you would draw a card while your library has no cards in it, you win the game instead."))).toEqual([]);
  });

  it("erkennt Blinken und Kopieren (Blinken ist kein Removal)", () => {
    expect(cardFunctions(card("Cloudshift", "Instant", 1, ["W"], "Exile target creature you control, then return that card to the battlefield under your control."))).toEqual(["flicker"]);
    expect(cardFunctions(card("Clone", "Creature — Shapeshifter", 4, ["U"], "You may have Clone enter as a copy of any creature on the battlefield."))).toEqual(["copy"]);
    expect(cardFunctions(card("Twinflame", "Sorcery", 2, ["R"], "Strive — This spell costs {2}{R} more to cast for each target beyond the first.\nChoose any number of target creatures you control. For each of them, create a token that's a copy of that creature, except it has haste. Exile them at the beginning of the next end step."))).toEqual(["copy"]);
  });

  it("übernimmt Scryfall-Rollen aus dem Cache", () => {
    expect(cardFunctions(bear, ["draw"])).toEqual(["draw"]);
  });
});

describe("removalTargets", () => {
  it("unterscheidet Kreaturen- und Artefakt-Removal", () => {
    expect(Array.from(removalTargets(swords))).toEqual(["creature"]);
    expect(Array.from(removalTargets(disenchant)).sort()).toEqual(["artifact"]);
  });
});

describe("mainType / reasonText", () => {
  it("nimmt den Haupttyp der Vorderseite", () => {
    expect(mainType("Artifact Creature — Golem")).toBe("Kreatur");
    expect(mainType("Instant // Land")).toBe("Spontanzauber");
  });
  it("formuliert Klartext", () => {
    expect(reasonText(["counter"], { cmc: 2, type_line: "Instant" })).toBe("Auch ein Counterspell für 2 Mana");
    expect(reasonText(["removal", "draw"], { cmc: 3, type_line: "Sorcery" })).toBe("Auch Removal und Kartenvorteil für 3 Mana");
    expect(reasonText(["fixing"], { cmc: 0, type_line: "Land" })).toBe("Auch ein Land für mehrere Farben");
  });
});

describe("similarCards", () => {
  it("schlägt Counterspells für einen Counterspell vor, bester zuerst", () => {
    const hits = similarCards(counterspell, [cancel, negate, swords, divination]);
    expect(hits.map((h) => h.card.name)).toEqual(["Negate", "Cancel"]);
    expect(hits[0].reason).toBe("Auch ein Counterspell für 2 Mana");
    expect(hits[0].details).toContain("Spontanzauber wie gewünscht");
    expect(hits[1].details).toContain("1 Mana teurer");
  });

  it("Farbidentität: der Ersatz muss in dieselben Decks passen", () => {
    expect(similarCards(counterspell, [dissolve])).toEqual([]);
    // umgekehrt passt ein mono-blauer Counter in ein W/U-Deck
    expect(similarCards(dissolve, [counterspell]).map((h) => h.card.name)).toEqual(["Counterspell"]);
  });

  it("farblose Karten passen überall", () => {
    const hits = similarCards(rampant, [solRing, arcane]);
    expect(hits.map((h) => h.card.name)).toContain("Arcane Signet");
    expect(hits.find((h) => h.card.name === "Arcane Signet")!.details).toContain("farblos – passt in jedes Deck");
  });

  it("Kreaturen-Removal bevorzugt Kreaturen-Removal", () => {
    const hits = similarCards(swords, [disenchant, path]);
    expect(hits[0].card.name).toBe("Path to Exile");
  });

  it("nicht die Karte selbst, keine Länder für Zauber", () => {
    expect(similarCards(counterspell, [counterspell])).toEqual([]);
    expect(similarCards(arcane, [commandTower])).toEqual([]);
    expect(similarCards(commandTower, [exotic]).map((h) => h.card.name)).toEqual(["Exotic Orchard"]);
  });

  it("zu teure Karten fallen raus", () => {
    const big = card("Dismiss", "Instant", 6, ["U"], "Counter target spell. Draw a card.");
    expect(similarCards(counterspell, [big])).toEqual([]);
  });

  it("Karten in Decks rutschen nach hinten", () => {
    const a = card("Mana Leak", "Instant", 2, ["U"], "Counter target spell unless its controller pays {3}.");
    const b = card("Remove Soul", "Instant", 2, ["U"], "Counter target creature spell.");
    const free = similarCards(counterspell, [a, b]);
    expect(free[0].card.name).toBe("Mana Leak");
    const busy = similarCards(counterspell, [a, b], { busy: (c) => c.name === "Mana Leak" });
    expect(busy[0].card.name).toBe("Remove Soul");
  });

  it("Wünsche ohne erkennbare Funktion bekommen keine Vorschläge", () => {
    expect(similarCards(bear, [card("Bear Cub", "Creature — Bear", 2, ["G"], "")])).toEqual([]);
  });
});

describe("similarForWishes", () => {
  it("liefert dieselben Treffer wie similarCards, je Wunsch", () => {
    const coll = [cancel, negate, swords, path, disenchant, doomBlade, solRing, arcane, divination, wrath];
    const res = similarForWishes([counterspell, swords, rampant, bear], coll);
    expect(res.get("Counterspell")!.map((h) => h.card.name)).toEqual(similarCards(counterspell, coll).map((h) => h.card.name));
    expect(res.get("Swords to Plowshares")!.map((h) => h.card.name)).toEqual(["Path to Exile", "Disenchant"]);
    expect(res.has("Grizzly Bears")).toBe(false);
  });
});

describe("ownAvailability", () => {
  it("sagt im Klartext, ob die Karte frei ist", () => {
    expect(ownAvailability(1, [])).toEqual({ text: "Frei in deiner Sammlung", free: true });
    expect(ownAvailability(3, []).text).toBe("3× frei in deiner Sammlung");
    expect(ownAvailability(1, [{ deckName: "Atraxa", count: 1 }])).toEqual({ text: "Liegt in Deck Atraxa", free: false });
    expect(ownAvailability(1, [{ deckName: "Atraxa", count: 1, side: true }]).text).toBe("Liegt in Side Deck Atraxa");
    expect(ownAvailability(2, [{ deckName: "Atraxa", count: 1 }])).toEqual({ text: "1 von 2 frei · Rest in Deck Atraxa", free: true });
    expect(ownAvailability(2, [{ deckName: "A", count: 1 }, { deckName: "B", count: 1 }]).text).toBe("Liegt in 2 Decks");
  });
});

import { describe, expect, it } from "vitest";
import {
  byPlacement,
  elapsedMin,
  formatDuration,
  newRoundDraft,
  placementLabel,
  setPlacement,
  standings,
  type EventRound,
} from "@/lib/eventRounds";

const pl = (user_id: string, placement: number | null, deck_id: string | null = null, deck_name: string | null = null) => ({
  user_id, placement, deck_id, deck_name, commander_name: null, commander_image_url: null,
});
const round = (id: string, started_at: string, players: EventRound["players"]): EventRound => ({
  id, started_at, duration_min: 60, note: null, created_by: "a", players,
});

describe("Runden", () => {
  it("Dauer und Platz", () => {
    expect(formatDuration(45)).toBe("45 Min");
    expect(formatDuration(60)).toBe("1 Std");
    expect(formatDuration(80)).toBe("1 Std 20 Min");
    expect(formatDuration(null)).toBe("–");
    expect(placementLabel(1)).toBe("🥇 1.");
    expect(placementLabel(4)).toBe("4.");
    expect(elapsedMin("2026-12-19T08:00:00Z", new Date("2026-12-19T08:42:20Z"))).toBe(42);
  });

  it("sortiert nach Platz, ohne Platz hinten", () => {
    expect(byPlacement([pl("a", null), pl("b", 2), pl("c", 1), pl("d", null)]).map((p) => p.user_id)).toEqual(["c", "b", "a", "d"]);
  });

  it("neue Runde: Spieler und Decks der letzten Runde", () => {
    const decks = [{ id: "d-a", user_id: "a", name: "A", commander_name: "X", commander_image_url: null }];
    expect(newRoundDraft(["a", "b", "c"], [], decks)).toEqual([
      { user_id: "a", deck_id: "d-a", deck_name: "", placement: null },
      { user_id: "b", deck_id: null, deck_name: "", placement: null },
      { user_id: "c", deck_id: null, deck_name: "", placement: null },
    ]);
    const rounds = [
      round("r1", "2026-12-19T08:00:00Z", [pl("a", 1, "d-a2"), pl("b", 2, null, "Leihdeck"), pl("c", 3)]),
      round("r2", "2026-12-19T09:30:00Z", [pl("a", 2, "d-a"), pl("b", 1, null, "Leihdeck")]),
    ];
    expect(newRoundDraft(["a", "b", "c"], rounds, decks)).toEqual([
      { user_id: "a", deck_id: "d-a", deck_name: "", placement: null },
      { user_id: "b", deck_id: null, deck_name: "Leihdeck", placement: null },
    ]);
  });

  it("Platz antippen setzt bzw. nimmt ihn weg", () => {
    const d = [{ user_id: "a", deck_id: null, deck_name: "", placement: null }];
    const one = setPlacement(d, "a", 1);
    expect(one[0].placement).toBe(1);
    expect(setPlacement(one, "a", 1)[0].placement).toBeNull();
  });

  it("Tabelle: Siege, dann Ø-Platz", () => {
    const s = standings([
      round("r1", "1", [pl("a", 1), pl("b", 2), pl("c", 3)]),
      round("r2", "2", [pl("a", 3), pl("b", 1), pl("c", null)]),
      round("r3", "3", [pl("b", 1), pl("a", 2)]),
    ]);
    expect(s.map((x) => `${x.user_id}:${x.wins}/${x.played}/${x.avg}`)).toEqual(["b:2/3/1.3", "a:1/3/2", "c:0/2/3"]);
  });
});

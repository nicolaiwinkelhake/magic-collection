"use client";

import { useEffect, useState } from "react";
import type { DeckUse } from "@/lib/deckUsage";
import { cardKey } from "@/lib/wishlistMatch";

/** Ein Vorschlag aus der eigenen Sammlung (Antwort von /api/wishlist/similar) */
export type SimilarHit = {
  name: string;
  name_de: string | null;
  image_url: string | null;
  mana_cost: string | null;
  /** „Auch ein Counterspell für 2 Mana“ */
  reason: string;
  /** „Spontanzauber wie gewünscht“, „1 Mana günstiger“ … */
  details: string[];
  /** Exemplare in der Sammlung (alle Drucke) */
  quantity: number;
  forTrade: boolean;
  uses: DeckUse[];
};

type Similar = Record<string, SimilarHit[]>;

// Einmal je Seitenaufruf laden, von allen Wunsch-Zeilen gemeinsam genutzt.
let cache: Promise<Similar> | null = null;

function load(): Promise<Similar> {
  cache ??= fetch("/api/wishlist/similar")
    .then((r) => (r.ok ? r.json() : { similar: {} }))
    .then((j: { similar?: Similar }) => j.similar ?? {})
    .catch(() => {
      cache = null; // beim nächsten Mal erneut versuchen
      return {};
    });
  return cache;
}

/** Nach Änderungen an Wunschliste/Sammlung neu laden */
export function resetSimilarCards() {
  cache = null;
}

/** Alle Vorschläge, nach Wunsch (cardKey). null = lädt noch. */
export function useSimilarCards(): Similar | null {
  const [data, setData] = useState<Similar | null>(null);
  useEffect(() => {
    let alive = true;
    void load().then((d) => alive && setData(d));
    return () => {
      alive = false;
    };
  }, []);
  return data;
}

/** Vorschläge zu einem Wunsch (Name, egal welcher Druck). */
export function similarFor(all: Similar | null, wishName: string): SimilarHit[] {
  return all?.[cardKey(wishName)] ?? [];
}

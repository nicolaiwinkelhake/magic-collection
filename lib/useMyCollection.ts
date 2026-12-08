"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { selectAll } from "@/lib/supabase/selectAll";
import { buildOwnIndex, type OwnIndex, type OwnRow } from "@/lib/ownedMatch";
import { fromUsageRows, loadDeckUsageRows, usesByName, type DeckUse } from "@/lib/deckUsage";

export type MyDecks = {
  cards: Array<{ deck_id: string; name: string; side?: boolean | null }>;
  decks: Array<{ id: string; name: string; is_test?: boolean | null }>;
  /** Deck-Belegung nach Kartenname (cardKey), inkl. Side Decks und Testdecks */
  byName: Record<string, DeckUse[]>;
};

/**
 * Eigene Sammlung + Decks einmal laden (per RLS nur die eigenen), um bei
 * Karten von Freunden zu zeigen: "Hast du schon" / "In deinen Decks".
 */
export function useMyCollection(): { own: OwnIndex | null; myDecks: MyDecks | null } {
  const supabase = useMemo(() => createClient(), []);
  const [own, setOwn] = useState<OwnIndex | null>(null);
  const [myDecks, setMyDecks] = useState<MyDecks | null>(null);
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) return;
      const uid = auth.user.id;
      const [rows, usage] = await Promise.all([
        selectAll<OwnRow>(() => supabase.from("cards").select("name, scryfall_id, quantity").eq("user_id", uid).order("id")).catch(() => null),
        // Decks, Side Decks und Testdecks (Migration 060)
        loadDeckUsageRows(supabase, uid),
      ]);
      if (cancelled) return;
      if (rows) setOwn(buildOwnIndex(rows));
      const u = fromUsageRows(usage);
      setMyDecks({ cards: u.deckCards, decks: u.decks, byName: usesByName(usage) });
    })();
    return () => {
      cancelled = true;
    };
  }, [supabase]);
  return { own, myDecks };
}

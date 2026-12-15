"use client";

// Platz unter jeder Wunsch-Zeile im Reiter „Meine Wünsche“ (Trades):
// „Ähnliche Karten in deiner Sammlung (N)“ – was du schon hast und den Wunsch
// ersetzen könnte (Trade-Umbau, Schritt 4). Ohne Treffer bleibt der Platz leer.
import type { WishRow } from "@/lib/wishOffers";
import { SimilarCards } from "@/components/SimilarCards";

export function TradeWishExtra({ wish }: { wish: WishRow }) {
  return <SimilarCards wishName={wish.name} />;
}

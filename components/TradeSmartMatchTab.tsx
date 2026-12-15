"use client";

// Reiter „Smart Match“ (Trades): ausgeglichener Tauschvorschlag je Freund,
// Tauschkarten zuerst. Platzhalter – der Inhalt folgt (Trade-Umbau, Schritt 3).
import type { Basket } from "@/lib/tradeBasket";

export type SmartMatchProps = {
  currentUserId: string;
  friends: Array<{ id: string; name: string }>;
  /** Neuen Trade mit einem Freund öffnen, optional vorbefüllt (Karten, die man bekommt) */
  onOpenTrade: (partner: { id: string; name: string }, receive?: Basket) => void;
};

export function TradeSmartMatchTab(_props: SmartMatchProps) {
  return (
    <div className="surface p-6 text-center space-y-2">
      <p className="text-3xl" aria-hidden>
        ✨
      </p>
      <p className="font-semibold">Smart Match – kommt bald</p>
      <p className="text-sm text-zinc-400">Hier schlagen wir dir je Freund einen ausgeglichenen Tausch vor – Tauschkarten zuerst.</p>
    </div>
  );
}

"use client";

// Commander-Legalität eines Decks: Abzeichen im Deck-Kopf + Übersicht im
// Reiter Check (Regeln & Power-Level). Die Bannliste kommt von Scryfall (über /api/legality/banned).
import { useEffect, useMemo, useState } from "react";
import { checkCommanderLegality, type LegalityCard, type LegalityResult } from "@/lib/commanderLegality";

let bannedCache: Promise<Set<string> | null> | null = null;
function loadBanned(): Promise<Set<string> | null> {
  bannedCache ??= fetch("/api/legality/banned")
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => (d?.names ? new Set<string>(d.names) : null))
    .catch(() => null);
  return bannedCache;
}

export function useCommanderLegality(cards: LegalityCard[]): { result: LegalityResult; bannedLoaded: boolean } {
  const [banned, setBanned] = useState<Set<string> | null>(null);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let off = false;
    loadBanned().then((b) => {
      if (off) return;
      setBanned(b);
      setLoaded(true);
    });
    return () => { off = true; };
  }, []);
  const result = useMemo(() => checkCommanderLegality(cards, banned), [cards, banned]);
  return { result, bannedLoaded: loaded && banned != null };
}

export function LegalityBadge({ result, onClick }: { result: LegalityResult; onClick: () => void }) {
  const problems = result.checks.filter((c) => !c.ok).length;
  return (
    <button
      type="button"
      onClick={onClick}
      className={`hit relative inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
        result.legal ? "bg-emerald-500/15 text-emerald-300" : "bg-rose-500/15 text-rose-300"
      }`}
      title="Commander-Legalität – Details im Reiter Check"
    >
      {result.legal ? "✓ Commander-legal" : `✗ Nicht legal${problems > 1 ? ` (${problems})` : ""}`}
    </button>
  );
}

export function LegalityPanel({ result, bannedLoaded }: { result: LegalityResult; bannedLoaded: boolean }) {
  return (
    <div id="legalitaet" className="surface p-4 space-y-3 scroll-mt-28">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-medium text-lg">⚖️ Commander-Legalität</h2>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${result.legal ? "bg-emerald-500/15 text-emerald-300" : "bg-rose-500/15 text-rose-300"}`}>
          {result.legal ? "Legal" : "Nicht legal"}
        </span>
      </div>
      <ul className="space-y-2">
        {result.checks.map((c) => (
          <li key={c.key} className={`rounded-xl px-3 py-2 text-sm ${c.ok ? "bg-white/[0.04]" : "bg-rose-500/10 border border-rose-400/25"}`}>
            <p className="flex items-start gap-2">
              <span aria-hidden className={c.ok ? "text-emerald-400" : "text-rose-400"}>{c.ok ? "✓" : "✗"}</span>
              <span className="min-w-0">
                <b className="font-medium">{c.label}</b>
                <span className="text-zinc-400"> – {c.detail}</span>
              </span>
            </p>
            {!c.ok && c.cards && c.cards.length > 0 && (
              <p className="mt-1 pl-5 text-xs text-rose-200 break-words">{c.cards.join(" · ")}</p>
            )}
          </li>
        ))}
        {!bannedLoaded && (
          <li className="rounded-xl px-3 py-2 text-sm bg-white/[0.04] text-zinc-500">Bannliste wird geladen … (ohne sie ist die Prüfung unvollständig)</li>
        )}
      </ul>
    </div>
  );
}

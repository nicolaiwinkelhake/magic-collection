"use client";

import Image from "next/image";
import { ManaCost } from "@/components/ui/Mana";
import { ownAvailability } from "@/lib/similarCards";
import { similarFor, useSimilarCards, type SimilarHit } from "@/lib/useSimilarCards";

// Aufklappbare Zeile „Ähnliche Karten in deiner Sammlung (N)“ zu einem Wunsch:
// Karten, die den Wunsch im Deck ersetzen könnten (gleiche Funktion, passende
// Farben, ähnlicher Manawert – Logik in lib/similarCards.ts). Ohne Treffer
// wird nichts angezeigt. Lädt die Vorschläge einmal je Seite (geteilter Cache).
//
// Verwendung: <SimilarCards wishName={wunsch.name} />
export function SimilarCards({ wishName, defaultOpen = false, className = "" }: { wishName: string; defaultOpen?: boolean; className?: string }) {
  const all = useSimilarCards();
  const hits = similarFor(all, wishName);
  if (!hits.length) return null;
  return (
    <details open={defaultOpen} className={`group w-full min-w-0 rounded-xl border border-sky-400/20 bg-sky-500/[0.07] ${className}`}>
      <summary className="flex min-h-[44px] cursor-pointer list-none items-center gap-2 px-3 py-2 text-sm text-sky-100 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">Ähnliche Karten in deiner Sammlung ({hits.length})</span>
        <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 transition group-open:rotate-180" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <path d="M6 9l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </summary>
      <ul className="divide-y divide-white/5 border-t border-white/5">
        {hits.map((h) => (
          <SimilarRow key={h.name} hit={h} />
        ))}
      </ul>
    </details>
  );
}

function SimilarRow({ hit }: { hit: SimilarHit }) {
  const av = ownAvailability(hit.quantity, hit.uses);
  return (
    <li className="flex items-start gap-3 px-3 py-2 text-left">
      <span className="relative mt-0.5 h-14 w-10 shrink-0 overflow-hidden rounded-[4px] bg-zinc-800">
        {hit.image_url && <Image src={hit.image_url} alt="" width={40} height={56} className="h-full w-full object-cover" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate text-sm font-medium text-zinc-100">{hit.name}</span>
          <ManaCost cost={hit.mana_cost} size="xs" />
        </span>
        <span className="block text-sm text-sky-200">{hit.reason}</span>
        {hit.details.length > 0 && <span className="block text-xs text-zinc-400">{hit.details.join(" · ")}</span>}
        <span className={`block text-xs ${av.free ? "text-emerald-300" : "text-amber-300"}`}>
          {av.text}
          {hit.forTrade ? " · von dir zum Tausch markiert" : ""}
        </span>
      </span>
    </li>
  );
}

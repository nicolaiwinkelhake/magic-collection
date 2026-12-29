"use client";

// Legalität eines Decks im gewählten Format: Abzeichen im Deck-Kopf + Übersicht im
// Reiter Check. Commander braucht nur die Bannliste (/api/legality/banned), andere
// Formate den Status jeder Karte (/api/legality/cards).
import { useEffect, useMemo, useState } from "react";
import { checkDeckLegality, type CardPool, type LegalityCard, type LegalityResult } from "@/lib/commanderLegality";
import { deckFormat, type DeckFormat, type DeckFormatKey } from "@/lib/deckFormats";

let bannedCache: Promise<CardPool | null> | null = null;
function loadBanned(): Promise<CardPool | null> {
  bannedCache ??= fetch("/api/legality/banned")
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => (d?.names ? new Map((d.names as string[]).map((n) => [n, "banned"])) : null))
    .catch(() => null);
  return bannedCache;
}

export type DeckLegalityCard = LegalityCard & { scryfall_id: string };

// Status je Format und Karte für die Sitzung merken: Nach jeder Änderung am Deck
// werden nur neue Karten abgefragt. Commander getrennt (Pauper Commander prüft sie anders).
const statusCache = new Map<string, string>();
const statusKey = (format: DeckFormatKey, c: DeckLegalityCard) => `${format}|${c.is_commander ? "cmd" : ""}|${c.scryfall_id}`;

async function loadPool(cards: DeckLegalityCard[], format: DeckFormatKey): Promise<CardPool | null> {
  const todo = cards.filter((c) => !statusCache.has(statusKey(format, c)));
  if (todo.length) {
    const data = await fetch("/api/legality/cards", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        format,
        ids: Array.from(new Set(todo.map((c) => c.scryfall_id))),
        commanderIds: todo.filter((c) => c.is_commander).map((c) => c.scryfall_id),
      }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
    if (!data?.status) return null;
    for (const c of todo) if (data.status[c.scryfall_id]) statusCache.set(statusKey(format, c), data.status[c.scryfall_id]);
  }
  return new Map(
    cards.flatMap((c) => {
      const status = statusCache.get(statusKey(format, c));
      return status ? [[c.name, status] as const] : [];
    }),
  );
}

export type DeckLegality = { result: LegalityResult; format: DeckFormat; pool: "loading" | "ready" | "failed" };

export function useDeckLegality(cards: DeckLegalityCard[], side: DeckLegalityCard[], formatKey: string | null | undefined): DeckLegality {
  const format = deckFormat(formatKey);
  const [state, setState] = useState<{ pool: CardPool | null; status: DeckLegality["pool"] }>({ pool: null, status: "loading" });
  useEffect(() => {
    let off = false;
    setState({ pool: null, status: "loading" });
    (format.key === "commander" ? loadBanned() : loadPool(format.commander ? cards : [...cards, ...side], format.key)).then((pool) => {
      if (!off) setState({ pool, status: pool ? "ready" : "failed" });
    });
    return () => { off = true; };
  }, [cards, side, format]);
  const result = useMemo(() => checkDeckLegality(cards, state.pool, format.key, side), [cards, side, state.pool, format.key]);
  return { result, format, pool: state.status };
}

/** Kurztext + Farbe; ohne geladenen Kartenpool nie „legal“ behaupten. */
export function legalityLabel({ result, pool }: DeckLegality): { text: string; cls: string } {
  if (!result.legal) return { text: "Nicht legal", cls: "bg-rose-500/15 text-rose-300" };
  if (pool === "loading") return { text: "Wird geprüft …", cls: "bg-white/10 text-zinc-300" };
  if (pool === "failed") return { text: "Bannliste ungeprüft", cls: "bg-amber-500/15 text-amber-300" };
  return { text: "Legal", cls: "bg-emerald-500/15 text-emerald-300" };
}

export function LegalityBadge({ legality, onClick }: { legality: DeckLegality; onClick: () => void }) {
  const problems = legality.result.checks.filter((c) => !c.ok).length;
  const { text, cls } = legalityLabel(legality);
  return (
    <button
      type="button"
      onClick={onClick}
      className={`hit relative inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${cls}`}
      title={`${legality.format.label}-Legalität – Details im Reiter Check`}
    >
      {!legality.result.legal
        ? `✗ ${legality.format.label}: nicht legal${problems > 1 ? ` (${problems})` : ""}`
        : legality.pool === "ready"
          ? `✓ ${legality.format.label}-legal`
          : `${legality.format.label}: ${text}`}
    </button>
  );
}

export function LegalityPanel({ legality }: { legality: DeckLegality }) {
  const { result, format, pool } = legality;
  const { text, cls } = legalityLabel(legality);
  return (
    <div id="legalitaet" className="surface p-4 space-y-3 scroll-mt-28">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-medium text-lg">⚖️ {format.label}-Legalität</h2>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${cls}`}>{text}</span>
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
        {pool !== "ready" && (
          <li className="rounded-xl px-3 py-2 text-sm bg-white/[0.04] text-zinc-500">
            {pool === "loading"
              ? "Bannliste wird geladen … (ohne sie ist die Prüfung unvollständig)"
              : "Bannliste nicht erreichbar – die Prüfung ist unvollständig. Bitte später neu laden."}
          </li>
        )}
      </ul>
    </div>
  );
}

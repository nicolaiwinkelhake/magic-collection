"use client";

import { useState } from "react";
import { ManaPip } from "@/components/ui/Mana";
import { GROUP_LABEL, type GroupKey } from "@/lib/collectionGroups";

const COLOR_OPTIONS = [
  { code: "W", label: "Weiß" },
  { code: "U", label: "Blau" },
  { code: "B", label: "Schwarz" },
  { code: "R", label: "Rot" },
  { code: "G", label: "Grün" },
  { code: "C", label: "Farblos" },
];

const RARITIES = [
  { value: "common", label: "Common" },
  { value: "uncommon", label: "Uncommon" },
  { value: "rare", label: "Rare" },
  { value: "mythic", label: "Mythic" },
];

export type SortKey = "name" | "cmc" | "price" | "set" | "color" | "popular";

export type FilterState = {
  search: string;
  /** auch Typzeile und Regeltext durchsuchen (z. B. "flying", "draw a card") */
  inText?: boolean;
  colors: string[];
  rarity: string;
  type: string;
  set: string;
  sort: SortKey;
  group: GroupKey;
  /** nur zum Tauschen freigegebene Karten (Migration 052) */
  forTrade?: boolean;
};

// Suchleiste mit Lupe, darunter eine wischbare Chip-Leiste (Farben als
// Mana-Pips, Seltenheit, Sortierung). Set- und Typfilter liegen hinter
// "Filter", damit die Leiste auf dem Handy kompakt bleibt.
export function Filters({
  state,
  onChange,
  sets,
  setLabels,
  popularSort = false,
  tradeFilter = false,
}: {
  /** Chip „⇄ Tausch“ (nur Sammlung / geteilte Sammlungen) */
  tradeFilter?: boolean;
  state: FilterState;
  onChange: (next: FilterState) => void;
  sets: string[];
  /** Set-Namen für die Auswahl (Kürzel → Name), z. B. im Katalog */
  setLabels?: Record<string, string>;
  /** zusätzliche Sortierung „Beliebt“ (EDHREC), z. B. im Katalog */
  popularSort?: boolean;
}) {
  const [moreOpen, setMoreOpen] = useState(false);

  function toggleColor(code: string) {
    // Farblos (C) schließt Farben aus – und umgekehrt
    const colors = state.colors.includes(code)
      ? state.colors.filter((c) => c !== code)
      : code === "C"
        ? ["C"]
        : [...state.colors.filter((c) => c !== "C"), code];
    onChange({ ...state, colors });
  }

  const extraActive = (state.set ? 1 : 0) + (state.type ? 1 : 0);
  const anyActive = state.search || state.colors.length || state.rarity || extraActive;

  const chip = (active: boolean) =>
    `shrink-0 inline-flex items-center gap-1.5 rounded-full border px-3 h-8 text-xs font-medium transition ${
      active
        ? "bg-indigo-500/20 border-indigo-400/60 text-white"
        : "bg-white/5 border-white/10 text-zinc-300 hover:border-white/20"
    }`;

  return (
    <div className="space-y-3">
      <div className="relative">
        <svg
          viewBox="0 0 24 24"
          className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-zinc-500"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          aria-hidden
        >
          <circle cx="11" cy="11" r="7" />
          <path d="M20 20l-3.5-3.5" />
        </svg>
        <input
          type="search"
          placeholder={state.inText ? "Name oder Kartentext, z. B. flying" : "Karte suchen (deutsch oder englisch)"}
          aria-label={state.inText ? "Name oder Kartentext suchen" : "Kartenname suchen"}
          value={state.search}
          onChange={(e) => onChange({ ...state, search: e.target.value })}
          className="w-full h-11 rounded-xl bg-white/5 border border-white/10 pl-10 pr-[5.5rem] outline-none placeholder:text-zinc-500 focus:border-indigo-400/70 focus:bg-white/[0.07] transition"
        />
        <button
          type="button"
          onClick={() => onChange({ ...state, inText: !state.inText })}
          aria-pressed={!!state.inText}
          title="Auch im Kartentext (Typ und Regeltext, englisch) suchen"
          className={`absolute right-1.5 top-1/2 -translate-y-1/2 h-8 rounded-lg px-2.5 text-xs font-medium border transition ${
            state.inText ? "bg-indigo-500/30 border-indigo-400/60 text-indigo-100" : "bg-white/5 border-white/10 text-zinc-400"
          }`}
        >
          Im Text
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="shrink-0 flex items-center gap-1 rounded-full bg-white/5 border border-white/10 p-1" role="group" aria-label="Farben">
          {COLOR_OPTIONS.map((c) => {
            const on = state.colors.includes(c.code);
            return (
              <button
                key={c.code}
                type="button"
                onClick={() => toggleColor(c.code)}
                aria-pressed={on}
                aria-label={c.label}
                title={c.label}
                className={`rounded-full p-0.5 transition ${on ? "ring-2 ring-white scale-110" : "opacity-50 hover:opacity-90"}`}
              >
                <ManaPip symbol={c.code} size="lg" title={c.label} />
              </button>
            );
          })}
        </div>

        {tradeFilter && (
          <button
            type="button"
            onClick={() => onChange({ ...state, forTrade: !state.forTrade })}
            aria-pressed={!!state.forTrade}
            className={chip(!!state.forTrade)}
            title="Nur Karten, die zum Tauschen freigegeben sind"
          >
            ⇄ Tausch
          </button>
        )}

        {RARITIES.map((r) => (
          <button
            key={r.value}
            type="button"
            onClick={() => onChange({ ...state, rarity: state.rarity === r.value ? "" : r.value })}
            aria-pressed={state.rarity === r.value}
            className={chip(state.rarity === r.value)}
          >
            {r.label}
          </button>
        ))}

        <button type="button" onClick={() => setMoreOpen((v) => !v)} aria-expanded={moreOpen} className={chip(extraActive > 0)}>
          Filter{extraActive > 0 && <span className="rounded-full bg-indigo-400 text-[10px] text-zinc-950 px-1.5">{extraActive}</span>}
        </button>

        <label className="shrink-0 relative">
          <span className="sr-only">Sortierung</span>
          <select
            value={state.sort}
            onChange={(e) => onChange({ ...state, sort: e.target.value as SortKey })}
            className="appearance-none h-8 rounded-full bg-white/5 border border-white/10 pl-3 pr-7 text-xs font-medium text-zinc-300 outline-none"
          >
            {popularSort && <option value="popular">Sortieren: Beliebt</option>}
            <option value="color">Sortieren: Farbe</option>
            <option value="name">Sortieren: Name</option>
            <option value="cmc">Sortieren: Manawert</option>
            <option value="price">Sortieren: Preis</option>
            <option value="set">Sortieren: Set</option>
          </select>
          <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] text-zinc-500">▼</span>
        </label>

        <label className="shrink-0 relative">
          <span className="sr-only">Gruppieren</span>
          <select
            value={state.group}
            onChange={(e) => onChange({ ...state, group: e.target.value as GroupKey })}
            className={`appearance-none h-8 rounded-full border pl-3 pr-7 text-xs font-medium outline-none ${
              state.group !== "none" ? "bg-indigo-500/20 border-indigo-400/60 text-white" : "bg-white/5 border-white/10 text-zinc-300"
            }`}
          >
            {(Object.keys(GROUP_LABEL) as GroupKey[]).map((k) => (
              <option key={k} value={k}>
                {k === "none" ? "Gruppieren: aus" : `Gruppieren: ${GROUP_LABEL[k]}`}
              </option>
            ))}
          </select>
          <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] text-zinc-500">▼</span>
        </label>

        {anyActive ? (
          <button
            type="button"
            onClick={() => onChange({ ...state, search: "", colors: [], rarity: "", set: "", type: "" })}
            className="shrink-0 h-8 px-2 text-xs text-zinc-400 hover:text-white"
          >
            Zurücksetzen
          </button>
        ) : null}
      </div>

      {moreOpen && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 rounded-xl bg-white/5 border border-white/10 p-3">
          <label className="text-xs text-zinc-400 space-y-1">
            <span>Set</span>
            <select
              value={state.set}
              onChange={(e) => onChange({ ...state, set: e.target.value })}
              className="w-full h-10 rounded-lg bg-zinc-900 border border-white/10 px-3 text-sm text-zinc-100 outline-none"
            >
              <option value="">Alle Sets</option>
              {sets.map((s) => (
                <option key={s} value={s}>
                  {setLabels?.[s] ? `${setLabels[s]} (${s.toUpperCase()})` : s.toUpperCase()}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs text-zinc-400 space-y-1">
            <span>Typ</span>
            <input
              placeholder="z. B. Creature"
              value={state.type}
              onChange={(e) => onChange({ ...state, type: e.target.value })}
              className="w-full h-10 rounded-lg bg-zinc-900 border border-white/10 px-3 text-sm text-zinc-100 outline-none placeholder:text-zinc-600"
            />
          </label>
        </div>
      )}
    </div>
  );
}

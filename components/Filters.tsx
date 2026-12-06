"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ManaPip } from "@/components/ui/Mana";
import { GROUP_LABEL, type GroupKey } from "@/lib/collectionGroups";
import {
  PRICE_OPTIONS,
  SORT_LABEL,
  TYPE_OPTIONS,
  activeFilterCount,
  defaultDesc,
  isDesc,
  resetFilters,
  type ColorMode,
  type FilterState,
  type SortKey,
} from "@/lib/cardFilters";

export type { FilterState, SortKey } from "@/lib/cardFilters";

const COLOR_OPTIONS = [
  { code: "W", label: "Weiß" },
  { code: "U", label: "Blau" },
  { code: "B", label: "Schwarz" },
  { code: "R", label: "Rot" },
  { code: "G", label: "Grün" },
  { code: "C", label: "Farblos" },
];

const COLOR_MODES: Array<{ key: ColorMode; label: string }> = [
  { key: "exact", label: "Genau diese" },
  { key: "contains", label: "Enthält" },
  { key: "identity", label: "Farbidentität" },
];

const RARITIES = [
  { value: "common", label: "Common" },
  { value: "uncommon", label: "Uncommon" },
  { value: "rare", label: "Rare" },
  { value: "mythic", label: "Mythic" },
];

const CMC_OPTIONS = [0, 1, 2, 3, 4, 5, 6];

const toggle = <T,>(list: T[] | undefined, v: T): T[] => {
  const l = list ?? [];
  return l.includes(v) ? l.filter((x) => x !== v) : [...l, v];
};

const chipCls = (active: boolean) =>
  `shrink-0 inline-flex items-center gap-1.5 rounded-full border px-3 h-8 text-xs font-medium transition ${
    active ? "bg-indigo-500/20 border-indigo-400/60 text-white" : "bg-white/5 border-white/10 text-zinc-300 hover:border-white/20"
  }`;

// Kompakte Filterleiste: Suche + Knopf „Filter“ (mit Anzahl aktiver Filter),
// darunter eine wischbare Zeile mit Farben, Schnell-Chips und den aktiven
// Filtern (✕ entfernt). Alles Weitere liegt im Filter-Blatt, das von unten
// aufgeht. Gleich für Sammlung, Geteilt, Katalog und Trade-Browser.
export function Filters({
  state,
  onChange,
  sets,
  setLabels,
  popularSort = false,
  tradeFilter = false,
  dupesFilter = false,
  decks,
  count,
  groupable = true,
  newestHint = "zuletzt hinzugefügte zuerst",
  countLine = true,
  extraChips,
}: {
  state: FilterState;
  onChange: (next: FilterState) => void;
  sets: string[];
  /** Set-Namen für die Auswahl (Kürzel → Name), z. B. im Katalog */
  setLabels?: Record<string, string>;
  /** zusätzliche Sortierung „Beliebt“ (EDHREC), z. B. im Katalog */
  popularSort?: boolean;
  /** Chip „⇄ Tausch“ (nur Sammlung / geteilte Sammlungen) */
  tradeFilter?: boolean;
  /** Chip „×2+ Doppelt“ (Karten, die man mehrfach hat) */
  dupesFilter?: boolean;
  /** eigene Decks → Abschnitt „Deck“ im Filter-Blatt */
  decks?: Array<{ id: string; name: string }>;
  /** Treffer / gesamt – für „37 von 1.284“ und „37 Karten anzeigen“ */
  count?: { shown: number; total?: number };
  /** Abschnitt „Gruppieren“ anbieten */
  groupable?: boolean;
  /** Erklärung zu „Neueste“ (Katalog: Erscheinungsdatum) */
  newestHint?: string;
  /** „37 von 1.284“ über der Liste zeigen (Katalog: steht schon im Kopf) */
  countLine?: boolean;
  /** zusätzliche Schnell-Chips der Seite (z. B. Wunschliste: „Freund hat sie“) */
  extraChips?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const active = activeFilterCount(state);
  const set = (patch: Partial<FilterState>) => onChange({ ...state, ...patch });
  const desc = isDesc(state);

  function toggleColor(code: string) {
    // Farblos (C) schließt Farben aus – und umgekehrt
    const colors = state.colors.includes(code)
      ? state.colors.filter((c) => c !== code)
      : code === "C"
        ? ["C"]
        : [...state.colors.filter((c) => c !== "C"), code];
    set({ colors });
  }

  const pips = (big = false) => (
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
            className={`rounded-full p-0.5 transition ${on ? "ring-2 ring-white scale-110" : "opacity-50 hover:opacity-90"} ${big ? "mx-0.5" : ""}`}
          >
            <ManaPip symbol={c.code} size="lg" title={c.label} />
          </button>
        );
      })}
    </div>
  );

  // Aktive Filter aus dem Blatt als Chips (✕ entfernt sie)
  const deckName = state.deck === "none" ? "In keinem Deck" : decks?.find((d) => d.id === state.deck)?.name;
  const activeChips: Array<{ key: string; label: string; clear: () => void }> = [];
  if (state.inText) activeChips.push({ key: "text", label: "Im Kartentext", clear: () => set({ inText: false }) });
  if (state.colors.length && (state.colorMode ?? "exact") !== "exact")
    activeChips.push({ key: "mode", label: COLOR_MODES.find((m) => m.key === state.colorMode)!.label, clear: () => set({ colorMode: "exact" }) });
  for (const t of state.types ?? [])
    activeChips.push({ key: `t-${t}`, label: TYPE_OPTIONS.find((o) => o.key === t)?.label ?? t, clear: () => set({ types: toggle(state.types, t) }) });
  if (state.cmc?.length)
    activeChips.push({ key: "cmc", label: `MW ${[...state.cmc].sort().map((n) => (n === 6 ? "6+" : n)).join(", ")}`, clear: () => set({ cmc: [] }) });
  if (state.prices?.length)
    activeChips.push({
      key: "price",
      label: PRICE_OPTIONS.filter((p) => state.prices!.includes(p.key)).map((p) => p.label).join(", "),
      clear: () => set({ prices: [] }),
    });
  if (state.rarities?.length)
    activeChips.push({
      key: "rar",
      label: RARITIES.filter((r) => state.rarities!.includes(r.value)).map((r) => r.label).join(", "),
      clear: () => set({ rarities: [] }),
    });
  if (state.deck && deckName) activeChips.push({ key: "deck", label: state.deck === "none" ? deckName : `Deck: ${deckName}`, clear: () => set({ deck: "" }) });
  if (state.set) activeChips.push({ key: "set", label: `Set: ${state.set.toUpperCase()}`, clear: () => set({ set: "" }) });

  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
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
            placeholder={state.inText ? "Name oder Kartentext …" : "Karte suchen …"}
            aria-label={state.inText ? "Name oder Kartentext suchen" : "Kartenname suchen (deutsch oder englisch)"}
            value={state.search}
            onChange={(e) => set({ search: e.target.value })}
            className="w-full h-11 rounded-xl bg-white/5 border border-white/10 pl-10 pr-3 outline-none placeholder:text-zinc-500 focus:border-indigo-400/70 focus:bg-white/[0.07] transition"
          />
        </div>
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-haspopup="dialog"
          className={`shrink-0 h-11 rounded-xl border px-3 inline-flex items-center gap-1.5 text-sm font-semibold transition ${
            active ? "bg-indigo-500/20 border-indigo-400/60 text-white" : "bg-white/5 border-white/10 text-zinc-200"
          }`}
        >
          <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
            <path d="M4 6h16M7 12h10M10 18h4" />
          </svg>
          Filter
          {active > 0 && <span className="rounded-full bg-indigo-400 text-[11px] font-bold text-zinc-950 px-1.5 leading-[18px]">{active}</span>}
        </button>
      </div>

      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
        {pips()}
        {extraChips}
        {activeChips.map((c) => (
          <button key={c.key} type="button" onClick={c.clear} aria-label={`${c.label} entfernen`} className={chipCls(true)}>
            {c.label} <span className="text-indigo-300" aria-hidden>✕</span>
          </button>
        ))}
        {tradeFilter && (
          <button type="button" onClick={() => set({ forTrade: !state.forTrade })} aria-pressed={!!state.forTrade} className={chipCls(!!state.forTrade)} title="Nur Karten, die zum Tauschen freigegeben sind">
            ⇄ Tausch
          </button>
        )}
        {dupesFilter && (
          <button type="button" onClick={() => set({ dupes: !state.dupes })} aria-pressed={!!state.dupes} className={chipCls(!!state.dupes)} title="Nur Karten, die du mindestens zweimal hast">
            ×2+ Doppelt
          </button>
        )}
      </div>

      <div className="flex items-center justify-between gap-3 text-xs">
        <span className="min-w-0 truncate text-zinc-500">
          {countLine && count && (count.total != null && count.shown !== count.total ? `${count.shown.toLocaleString("de-DE")} von ${count.total.toLocaleString("de-DE")}` : `${count.shown.toLocaleString("de-DE")} ${count.shown === 1 ? "Eintrag" : "Einträge"}`)}
          {active > 0 && (
            <>
              {countLine && count ? " · " : ""}
              <button type="button" onClick={() => onChange(resetFilters(state))} className="text-indigo-300 hover:underline">
                Zurücksetzen
              </button>
            </>
          )}
        </span>
        <span className="shrink-0 inline-flex items-center gap-1">
          <button type="button" onClick={() => setOpen(true)} className="font-semibold text-indigo-300" aria-label={`Sortierung: ${SORT_LABEL[state.sort]} – ändern`}>
            {SORT_LABEL[state.sort]}
          </button>
          <button
            type="button"
            onClick={() => set({ desc: !desc })}
            aria-label={desc ? "Absteigend – auf aufsteigend umstellen" : "Aufsteigend – auf absteigend umstellen"}
            className="grid place-items-center w-7 h-7 rounded-full bg-white/5 border border-white/10 text-indigo-200 font-semibold"
          >
            {desc ? "↓" : "↑"}
          </button>
        </span>
      </div>

      {open && (
        <FilterSheet
          state={state}
          onChange={onChange}
          onClose={() => setOpen(false)}
          pips={pips(true)}
          sets={sets}
          setLabels={setLabels}
          popularSort={popularSort}
          tradeFilter={tradeFilter}
          dupesFilter={dupesFilter}
          decks={decks}
          count={count}
          groupable={groupable}
          newestHint={newestHint}
        />
      )}
    </div>
  );
}

function FilterSheet({
  state,
  onChange,
  onClose,
  pips,
  sets,
  setLabels,
  popularSort,
  tradeFilter,
  dupesFilter,
  decks,
  count,
  groupable,
  newestHint,
}: {
  state: FilterState;
  onChange: (next: FilterState) => void;
  onClose: () => void;
  pips: React.ReactNode;
  sets: string[];
  setLabels?: Record<string, string>;
  popularSort: boolean;
  tradeFilter: boolean;
  dupesFilter: boolean;
  decks?: Array<{ id: string; name: string }>;
  count?: { shown: number; total?: number };
  groupable: boolean;
  newestHint: string;
}) {
  const set = (patch: Partial<FilterState>) => onChange({ ...state, ...patch });
  const desc = isDesc(state);
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);
  if (!mounted) return null;

  const sorts: SortKey[] = [...(popularSort ? (["popular"] as SortKey[]) : []), "newest", "name", "color", "cmc", "price", "set"];
  const mode = state.colorMode ?? "exact";
  const section = (title: string, body: React.ReactNode, note?: string) => (
    <section className="py-3 border-b border-white/[0.06] last:border-0">
      <h3 className="text-xs text-zinc-400 mb-2">{title}</h3>
      {body}
      {note && <p className="mt-1.5 text-[11px] text-zinc-500">{note}</p>}
    </section>
  );
  const seg = <K extends string>(options: Array<{ key: K; label: string }>, value: K, onPick: (k: K) => void, label: string) => (
    <div className="mt-2 flex rounded-xl bg-white/5 border border-white/10 p-0.5" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.key}
          type="button"
          role="radio"
          aria-checked={value === o.key}
          onClick={() => onPick(o.key)}
          className={`flex-1 min-w-0 truncate rounded-[10px] py-1.5 text-xs transition ${value === o.key ? "bg-indigo-500 text-white font-semibold" : "text-zinc-400"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
  const shown = count?.shown;

  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-black/70" role="dialog" aria-modal="true" aria-label="Filter" onClick={onClose}>
      <div
        className="w-full sm:max-w-lg max-h-[88dvh] flex flex-col rounded-t-[2rem] sm:rounded-3xl bg-zinc-900 border border-white/10 pb-[env(safe-area-inset-bottom)] animate-[sheet_280ms_cubic-bezier(.2,.8,.2,1)] sm:animate-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mt-2.5 h-1.5 w-10 rounded-full bg-white/15 sm:hidden" aria-hidden />
        <div className="flex items-center justify-between px-5 pt-2 pb-3 border-b border-white/[0.06]">
          <h2 className="text-lg font-semibold">Filter</h2>
          <button type="button" onClick={() => onChange(resetFilters(state))} className="text-sm text-indigo-300 disabled:opacity-40" disabled={activeFilterCount(state) === 0}>
            Zurücksetzen
          </button>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain px-5">
          {section(
            "Suche",
            <button type="button" onClick={() => set({ inText: !state.inText })} aria-pressed={!!state.inText} className={chipCls(!!state.inText)}>
              Auch im Kartentext suchen
            </button>,
            "Findet Wörter in Typzeile und Regeltext (englisch), z. B. „flying“ oder „draw a card“",
          )}
          {section(
            "Farben",
            <>
              <div className="flex">{pips}</div>
              {seg(COLOR_MODES, mode, (k) => set({ colorMode: k }), "Farbmodus")}
            </>,
            mode === "identity"
              ? "Farbidentität: passt in ein Commander-Deck mit diesen Farben"
              : mode === "contains"
                ? "Enthält: Karten mit mindestens diesen Farben"
                : "Genau diese: nur Karten mit genau diesen Farben",
          )}
          {(tradeFilter || dupesFilter) &&
            section(
              "Bestand",
              <div className="flex flex-wrap gap-1.5">
                {tradeFilter && (
                  <button type="button" onClick={() => set({ forTrade: !state.forTrade })} aria-pressed={!!state.forTrade} className={chipCls(!!state.forTrade)}>
                    ⇄ Zum Tauschen freigegeben
                  </button>
                )}
                {dupesFilter && (
                  <button type="button" onClick={() => set({ dupes: !state.dupes })} aria-pressed={!!state.dupes} className={chipCls(!!state.dupes)}>
                    ×2+ Doppelt
                  </button>
                )}
              </div>,
            )}
          {section(
            "Typ",
            <div className="flex flex-wrap gap-1.5">
              {TYPE_OPTIONS.map((t) => {
                const on = state.types?.includes(t.key) ?? false;
                return (
                  <button key={t.key} type="button" onClick={() => set({ types: toggle(state.types, t.key) })} aria-pressed={on} className={chipCls(on)}>
                    {t.label}
                  </button>
                );
              })}
            </div>,
            state.types?.includes("legendary") ? "„Legendär“ gilt zusätzlich, z. B. Kreatur + Legendär = legendäre Kreaturen" : undefined,
          )}
          {section(
            "Manawert",
            <div className="flex flex-wrap gap-1.5">
              {CMC_OPTIONS.map((n) => {
                const on = state.cmc?.includes(n) ?? false;
                return (
                  <button key={n} type="button" onClick={() => set({ cmc: toggle(state.cmc, n) })} aria-pressed={on} aria-label={`Manawert ${n === 6 ? "6 und mehr" : n}`} className={`${chipCls(on)} justify-center min-w-[2.5rem]`}>
                    {n === 6 ? "6+" : n}
                  </button>
                );
              })}
            </div>,
          )}
          {section(
            "Preis",
            <div className="flex flex-wrap gap-1.5">
              {PRICE_OPTIONS.map((p) => {
                const on = state.prices?.includes(p.key) ?? false;
                return (
                  <button key={p.key} type="button" onClick={() => set({ prices: toggle(state.prices, p.key) })} aria-pressed={on} className={chipCls(on)}>
                    {p.label}
                  </button>
                );
              })}
            </div>,
            "Mehrere wählbar · bei Foil zählt der Foil-Preis",
          )}
          {decks &&
            section(
              "Deck",
              <label className="relative block">
                <span className="sr-only">Deck</span>
                <select
                  value={state.deck ?? ""}
                  onChange={(e) => set({ deck: e.target.value })}
                  className="w-full h-10 appearance-none rounded-xl bg-white/5 border border-white/10 pl-3 pr-8 text-sm text-zinc-100 outline-none"
                >
                  <option value="">Alle Karten</option>
                  <option value="none">In keinem Deck</option>
                  {decks.map((d) => (
                    <option key={d.id} value={d.id}>
                      In Deck: {d.name}
                    </option>
                  ))}
                </select>
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[10px] text-zinc-500">▼</span>
              </label>,
            )}
          {section(
            "Seltenheit",
            <div className="flex flex-wrap gap-1.5">
              {RARITIES.map((r) => {
                const on = state.rarities?.includes(r.value) ?? false;
                return (
                  <button key={r.value} type="button" onClick={() => set({ rarities: toggle(state.rarities, r.value) })} aria-pressed={on} className={chipCls(on)}>
                    {r.label}
                  </button>
                );
              })}
            </div>,
          )}
          {section(
            "Sortieren",
            <>
              <div className="flex flex-wrap gap-1.5">
                {sorts.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => set({ sort: s, desc: defaultDesc(s) })}
                    aria-pressed={state.sort === s}
                    className={chipCls(state.sort === s)}
                  >
                    {SORT_LABEL[s]}
                  </button>
                ))}
              </div>
              {seg(
                [
                  { key: "desc" as const, label: "↓ Absteigend" },
                  { key: "asc" as const, label: "↑ Aufsteigend" },
                ],
                desc ? "desc" : "asc",
                (k) => set({ desc: k === "desc" }),
                "Reihenfolge",
              )}
            </>,
            state.sort === "newest" ? `Neueste ↓ = ${newestHint}` : state.sort === "name" ? "Name ↑ = A–Z" : undefined,
          )}
          {groupable &&
            section(
              "Gruppieren",
              <div className="flex flex-wrap gap-1.5">
                {(Object.keys(GROUP_LABEL) as GroupKey[]).map((k) => (
                  <button key={k} type="button" onClick={() => set({ group: k })} aria-pressed={state.group === k} className={chipCls(state.group === k)}>
                    {k === "none" ? "Aus" : GROUP_LABEL[k]}
                  </button>
                ))}
              </div>,
            )}
          {section(
            "Set",
            <label className="relative block">
              <span className="sr-only">Set</span>
              <select
                value={state.set}
                onChange={(e) => set({ set: e.target.value })}
                className="w-full h-10 appearance-none rounded-xl bg-white/5 border border-white/10 pl-3 pr-8 text-sm text-zinc-100 outline-none"
              >
                <option value="">Alle Sets</option>
                {sets.map((s) => (
                  <option key={s} value={s}>
                    {setLabels?.[s] ? `${setLabels[s]} (${s.toUpperCase()})` : s.toUpperCase()}
                  </option>
                ))}
              </select>
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[10px] text-zinc-500">▼</span>
            </label>,
          )}
        </div>

        <div className="px-5 pt-3 pb-4 border-t border-white/[0.06]">
          <button type="button" onClick={onClose} className="btn-primary w-full">
            {shown != null ? `${shown.toLocaleString("de-DE")} ${shown === 1 ? "Karte" : "Karten"} anzeigen` : "Fertig"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

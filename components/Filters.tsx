"use client";

import { useMemo, useState } from "react";
import { AdvancedSearch, RARITY_OPTIONS } from "@/components/AdvancedSearch";
import { SavedSearchChips, useSavedSearches } from "@/components/SavedSearches";
import type { SearchScope } from "@/lib/savedSearches";
import { ActiveChips, FilterButton, FilterSection, FilterSheetFrame, Segmented, chipCls } from "@/components/ui/FilterKit";
import { ManaPip } from "@/components/ui/Mana";
import { advancedRuleCount, type AdvField } from "@/lib/advancedFilter";
import { GROUP_LABEL, type GroupKey } from "@/lib/collectionGroups";
import {
  PRICE_OPTIONS,
  SORT_LABEL,
  TYPE_OPTIONS,
  COLOR_MODE_LABEL,
  DEFAULT_COLOR_MODE,
  activeFilterCount,
  colorModeOf,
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

/** Farb-Operatoren wie in MS Dynamics (Reihenfolge = Anzeige) */
const ALL_COLOR_MODES: ColorMode[] = ["contains", "exact", "notequal", "without", "identity"];
const COLOR_MODE_NOTE: Record<ColorMode, string> = {
  contains: "Karten mit mindestens diesen Farben – auch mehrfarbige",
  exact: "Nur Karten mit genau diesen Farben, nicht mehr und nicht weniger",
  notequal: "Alle Karten außer denen mit genau diesen Farben",
  without: "Karten, die keine der gewählten Farben haben",
  identity: "Passt in ein Deck mit diesen Farben (Farbidentität) – farblose inklusive",
};

const RARITIES = RARITY_OPTIONS;

const CMC_OPTIONS = [0, 1, 2, 3, 4, 5, 6];

const toggle = <T,>(list: T[] | undefined, v: T): T[] => {
  const l = list ?? [];
  return l.includes(v) ? l.filter((x) => x !== v) : [...l, v];
};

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
  colorModes = ALL_COLOR_MODES,
  facetCount,
  advanced = false,
  savedScope,
  folders,
  exclude,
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
  /** angebotene Farb-Operatoren (Katalog: nur die, die der Server kann) */
  colorModes?: ColorMode[];
  /** Treffer für einen gedachten Filterzustand – für Zahlen an den Chips */
  facetCount?: (s: FilterState) => number;
  /** Reiter „Erweitert“ (Bedingungen wie in Dynamics) anbieten */
  advanced?: boolean;
  /** gespeicherte Suchen für diesen Bereich anbieten */
  savedScope?: SearchScope;
  /** eigene Ordner → Feld „Ordner“ in der erweiterten Suche */
  folders?: Array<{ id: string; name: string }>;
  /** Felder ausblenden, die es hier nicht gibt (z. B. Deck: Seltenheit) */
  exclude?: AdvField[];
}) {
  const [open, setOpen] = useState(false);
  const saved = useSavedSearches(savedScope);
  const [lastSavedId, setLastSavedId] = useState<string | null>(null);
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
  const curMode = colorModeOf(state);
  if (state.colors.length && curMode !== DEFAULT_COLOR_MODE)
    activeChips.push({ key: "mode", label: `Farbe: ${COLOR_MODE_LABEL[curMode]}`, clear: () => set({ colorMode: DEFAULT_COLOR_MODE }) });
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
  const advCount = advancedRuleCount(state.advanced);
  if (advCount)
    activeChips.push({ key: "adv", label: `Erweitert: ${advCount} ${advCount === 1 ? "Bedingung" : "Bedingungen"}`, clear: () => set({ advanced: undefined }) });

  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-2">
        <SearchField state={state} set={set} className="min-w-0 flex-1" />
        <FilterButton active={active} onClick={() => setOpen(true)} />
      </div>

      {savedScope && <SavedSearchChips api={saved} state={state} onChange={onChange} lastId={lastSavedId} setLastId={setLastSavedId} />}

      <div className="flex flex-wrap items-center gap-2">
        {pips()}
        {extraChips}
        <ActiveChips chips={activeChips} />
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
            className="hit relative grid place-items-center w-7 h-7 rounded-full bg-white/5 border border-white/10 text-indigo-200 font-semibold"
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
          colorModes={colorModes}
          facetCount={facetCount}
          advanced={advanced}
          folders={folders}
          exclude={exclude}
          onSave={savedScope ? () => void saved.save(state).then((id) => id && setLastSavedId(id)) : undefined}
        />
      )}
    </div>
  );
}

/** Suchfeld mit „Im Text“-Umschalter oben über den Karten. */
function SearchField({
  state,
  set,
  className = "",
}: {
  state: FilterState;
  set: (patch: Partial<FilterState>) => void;
  className?: string;
}) {
  return (
    <div className={`relative ${className}`}>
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
        enterKeyHint="search"
        placeholder={state.inText ? "Name oder Kartentext …" : "Karte suchen …"}
        aria-label={state.inText ? "Name oder Kartentext suchen" : "Kartenname suchen (deutsch oder englisch)"}
        value={state.search}
        onChange={(e) => set({ search: e.target.value })}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        }}
        className="w-full h-11 rounded-xl bg-white/5 border border-white/10 pl-10 pr-[5.25rem] outline-none placeholder:text-zinc-500 focus:border-indigo-400/70 focus:bg-white/[0.07] transition [&::-webkit-search-cancel-button]:hidden"
      />
      <button
        type="button"
        onClick={() => set({ inText: !state.inText })}
        aria-pressed={!!state.inText}
        title="Auch in Typzeile und Regeltext (englisch) suchen, z. B. „flying“"
        className={`hit absolute right-1.5 top-1/2 -translate-y-1/2 h-8 px-2.5 rounded-lg text-xs font-medium whitespace-nowrap border transition ${
          state.inText
            ? "bg-indigo-500/25 border-indigo-400/60 text-indigo-100"
            : "bg-white/5 border-white/10 text-zinc-400 hover:text-zinc-200"
        }`}
      >
        {state.inText ? "✓ " : ""}Im Text
      </button>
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
  colorModes,
  facetCount,
  advanced,
  onSave,
  folders,
  exclude = [],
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
  colorModes: ColorMode[];
  facetCount?: (s: FilterState) => number;
  advanced: boolean;
  onSave?: () => void;
  folders?: Array<{ id: string; name: string }>;
  exclude?: AdvField[];
}) {
  const set = (patch: Partial<FilterState>) => onChange({ ...state, ...patch });
  const desc = isDesc(state);
  const sorts: SortKey[] = [...(popularSort ? (["popular"] as SortKey[]) : []), "newest", "name", "color", "cmc", "price", "set"];
  const cur = colorModeOf(state);
  const mode: ColorMode = colorModes.includes(cur) ? cur : colorModes[0];
  const [tab, setTab] = useState<"simple" | "advanced">(
    advanced && ((state.advanced?.all.length ?? 0) + (state.advanced?.any.length ?? 0) > 0) ? "advanced" : "simple",
  );
  // Zahlen an den Chips: wie viele Treffer, wenn man den Chip dazunimmt
  const facets = useMemo(() => {
    if (!facetCount) return null;
    const m = new Map<string, number>();
    const base = { ...state, sort: "name" as SortKey };
    for (const t of TYPE_OPTIONS) if (!state.types?.includes(t.key)) m.set(`t-${t.key}`, facetCount({ ...base, types: toggle(state.types, t.key) }));
    for (const n of CMC_OPTIONS) if (!state.cmc?.includes(n)) m.set(`c-${n}`, facetCount({ ...base, cmc: toggle(state.cmc, n) }));
    for (const p of PRICE_OPTIONS) if (!state.prices?.includes(p.key)) m.set(`p-${p.key}`, facetCount({ ...base, prices: toggle(state.prices, p.key) }));
    for (const r of RARITIES) if (!state.rarities?.includes(r.value)) m.set(`r-${r.value}`, facetCount({ ...base, rarities: toggle(state.rarities, r.value) }));
    return m;
  }, [facetCount, state]);
  const num = (key: string) => {
    const n = facets?.get(key);
    return n == null ? null : <span className={`tabular-nums ${n === 0 ? "text-zinc-600" : "text-zinc-500"}`}>{n.toLocaleString("de-DE")}</span>;
  };
  const section = (title: string, body: React.ReactNode, note?: string) => (
    <FilterSection title={title} note={note}>
      {body}
    </FilterSection>
  );
  const seg = <K extends string>(options: Array<{ key: K; label: string }>, value: K, onPick: (k: K) => void, label: string) => (
    <Segmented options={options} value={value} onPick={onPick} label={label} />
  );
  const shown = count?.shown;

  return (
    <FilterSheetFrame
      onClose={onClose}
      onReset={() => onChange(resetFilters(state))}
      resetDisabled={activeFilterCount(state) === 0}
      doneLabel={shown != null ? `${shown.toLocaleString("de-DE")} ${shown === 1 ? "Karte" : "Karten"} anzeigen` : "Fertig"}
    >
          {(advanced || onSave) && (
            <div className="pt-3 flex items-center gap-2">
              {advanced && (
              <Segmented
                options={[
                  { key: "simple" as const, label: "Einfach" },
                  { key: "advanced" as const, label: `Erweitert${advancedRuleCount(state.advanced) ? ` (${advancedRuleCount(state.advanced)})` : ""}` },
                ]}
                value={tab}
                onPick={setTab}
                label="Filterart"
                className="flex-1 min-w-0"
              />
              )}
              {onSave && (
                <button type="button" onClick={onSave} className={`${chipCls(false)} h-9`} title="Filter und Sortierung unter einem Namen merken">
                  ☆ Speichern
                </button>
              )}
            </div>
          )}
          {tab === "advanced" && advanced ? (
            <AdvancedSearch value={state.advanced} onChange={(a) => set({ advanced: a })} sets={sets} setLabels={setLabels} decks={decks} folders={folders} exclude={exclude} />
          ) : (
          <>
          {section(
            "Farben",
            <>
              <div className="flex">{pips}</div>
              <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Farb-Operator">
                {colorModes.map((k) => (
                  <button key={k} type="button" onClick={() => set({ colorMode: k })} aria-pressed={mode === k} className={chipCls(mode === k)}>
                    {COLOR_MODE_LABEL[k]}
                  </button>
                ))}
              </div>
            </>,
            `${COLOR_MODE_LABEL[mode]}: ${COLOR_MODE_NOTE[mode]}`,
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
                    {t.label} {!on && num(`t-${t.key}`)}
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
                    {n === 6 ? "6+" : n} {!on && num(`c-${n}`)}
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
                    {p.label} {!on && num(`p-${p.key}`)}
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
          {!exclude.includes("rarity") && section(
            "Seltenheit",
            <div className="flex flex-wrap gap-1.5">
              {RARITIES.map((r) => {
                const on = state.rarities?.includes(r.value) ?? false;
                return (
                  <button key={r.value} type="button" onClick={() => set({ rarities: toggle(state.rarities, r.value) })} aria-pressed={on} className={chipCls(on)}>
                    {r.label} {!on && num(`r-${r.value}`)}
                  </button>
                );
              })}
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
          </>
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
    </FilterSheetFrame>
  );
}

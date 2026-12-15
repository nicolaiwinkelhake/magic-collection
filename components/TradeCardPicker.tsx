"use client";

// Karten für einen Trade auswählen – aus der eigenen Sammlung oder der des
// Partners. Nur Karten, die wirklich in der Sammlung liegen. Gesuchte Karten
// (Wunschliste) stehen oben, danach zum Tausch angebotene; Karten, die
// komplett in Decks oder Side Decks stecken, sind ausgeblendet. Suche und
// Filter wie in der Sammlung, dazu der Kurzfilter „★ Wunschliste“.
import { useCallback, useMemo, useState } from "react";
import Image from "next/image";
import { formatEur } from "@/lib/format";
import { availability, isFree, pickOrder } from "@/lib/tradeView";
import { Filters, type FilterState } from "@/components/Filters";
import { DEFAULT_FILTERS, filterAndSortCards, isDesc, setCodes } from "@/lib/cardFilters";
import type { Basket, BasketCard } from "@/lib/tradeBasket";
import { haptic } from "@/lib/haptics";
import { chipCls } from "@/components/ui/FilterKit";

export type PickableCard = BasketCard & {
  scryfall_id: string | null;
  set_code: string | null;
  name_de?: string | null;
  for_trade?: boolean;
  rarity: string | null;
  type_line: string | null;
  colors: string[] | null;
  color_identity?: string[] | null;
  cmc: number | null;
  oracle_text?: string | null;
  created_at?: string | null;
  /** Exemplare in Decks/Side Decks (inkl. Testdecks) */
  inDecks?: number;
};

const PAGE = 80;
export const TONE_CLS = { ok: "text-indigo-300", ask: "text-amber-300", warn: "text-rose-300" } as const;

export function TradeCardPicker({
  title,
  hint,
  cards,
  failed,
  basket,
  owner,
  wanted,
  wantedLabel,
  onAdd,
  onClose,
}: {
  title: string;
  hint: string;
  cards: PickableCard[] | null;
  failed: boolean;
  basket: Basket;
  /** Name des Besitzers, null = eigene Sammlung */
  owner: string | null;
  /** Steht oben: auf der eigenen Wunschliste (Partner-Sammlung) */
  wanted: (c: PickableCard) => boolean;
  wantedLabel: string;
  onAdd: (c: PickableCard) => void;
  onClose: () => void;
}) {
  const [filters, setFilters] = useState<FilterState>({ ...DEFAULT_FILTERS, sort: "name" });
  const [withDecks, setWithDecks] = useState(false);
  const [onlyWished, setOnlyWished] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  const pool = useMemo(() => (cards ? (withDecks ? cards : cards.filter(isFree)) : []), [cards, withDecks]);
  const wishedCount = useMemo(() => pool.filter(wanted).length, [pool, wanted]);
  const base = useMemo(() => (onlyWished ? pool.filter(wanted) : pool), [pool, wanted, onlyWished]);
  const hiddenInDecks = useMemo(() => (cards ? cards.filter((c) => !isFree(c)).length : 0), [cards]);
  const wishedInDecks = useMemo(() => (cards && !withDecks ? cards.filter((c) => !isFree(c) && wanted(c)).length : 0), [cards, wanted, withDecks]);
  // Standard-Sortierung (Name): Wünsche und Tauschangebote oben; eine andere
  // Sortierung im Filter gilt dagegen für die ganze Liste.
  const visible = useMemo(() => {
    const list = filterAndSortCards(base, filters);
    return filters.sort === "name" && !isDesc(filters) ? pickOrder(list, wanted, true, true) : list;
  }, [base, filters, wanted]);
  const facetCount = useCallback((s: FilterState) => filterAndSortCards(base, s).length, [base]);
  const sets = useMemo(() => (cards ? setCodes(cards) : []), [cards]);
  const inTrade = (id: string) => basket.find((b) => b.card.id === id)?.qty ?? 0;
  const total = basket.reduce((n, b) => n + b.qty, 0);

  return (
    <div className="fixed inset-0 z-[80] flex flex-col bg-zinc-950" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
      <div className="flex items-center gap-3 px-4 pt-[max(env(safe-area-inset-top),0.75rem)] pb-3 border-b border-white/[0.06]">
        <button onClick={onClose} aria-label="Zurück zum Trade" className="icon-btn w-9 h-9 shrink-0">
          ←
        </button>
        <div className="min-w-0">
          <h2 className="text-lg font-semibold truncate">{title}</h2>
          <p className="text-xs text-zinc-400">{hint}</p>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
        <Filters
          state={filters}
          onChange={(f) => {
            setFilters(f);
            setLimit(PAGE);
          }}
          sets={sets}
          tradeFilter
          dupesFilter
          groupable={false}
          facetCount={facetCount}
          advanced
          count={cards ? { shown: visible.length, total: pool.length } : undefined}
          extraChips={
            <>
              {owner && (
                <button
                  type="button"
                  onClick={() => {
                    setOnlyWished((v) => !v);
                    setLimit(PAGE);
                  }}
                  aria-pressed={onlyWished}
                  title="Nur Karten, die auf deiner Wunschliste stehen"
                  className={`hit relative max-w-full ${chipCls(onlyWished)}`}
                >
                  <span className="truncate">★ Wunschliste</span> <span className="tabular-nums text-zinc-400">{wishedCount}</span>
                </button>
              )}
              {hiddenInDecks > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setWithDecks((v) => !v);
                    setLimit(PAGE);
                  }}
                  aria-pressed={withDecks}
                  title={withDecks ? undefined : `${hiddenInDecks} ausgeblendet, weil sie in Decks oder Side Decks stecken`}
                  className={`hit relative max-w-full ${chipCls(withDecks)}`}
                >
                  <span className="truncate">Auch aus Decks</span> <span className="tabular-nums text-zinc-400">{hiddenInDecks}</span>
                </button>
              )}
            </>
          }
        />
        {hiddenInDecks > 0 && !withDecks && <p className="text-xs text-zinc-400">{hiddenInDecks} ausgeblendet, weil sie in Decks oder Side Decks stecken</p>}
        {!cards && !failed && <p className="text-sm text-zinc-400">Lade Sammlung …</p>}
        {failed && <p className="text-sm text-amber-300">{owner ? `${owner} teilt die Sammlung nicht mit dir – ohne Freigabe kannst du keine Karten von ${owner} wählen.` : "Deine Sammlung konnte nicht geladen werden."}</p>}
        {cards && visible.length === 0 && (
          <p className="text-sm text-zinc-400">
            {onlyWished && wishedCount === 0
              ? wishedInDecks > 0
                ? `${owner} hat ${wishedInDecks === 1 ? "eine Karte" : `${wishedInDecks} Karten`} von deiner Wunschliste nur in Decks oder Side Decks – „Auch aus Decks“ zeigt sie.`
                : `${owner} hat keine Karte von deiner Wunschliste.`
              : "Keine passende Karte."}
          </p>
        )}
        <ul className={`surface divide-y divide-white/5 overflow-hidden ${visible.length ? "" : "hidden"}`}>
          {visible.slice(0, limit).map((c) => {
            const n = inTrade(c.id);
            const full = n >= c.quantity;
            const price = c.foil ? c.price_eur_foil ?? c.price_eur : c.price_eur ?? c.price_eur_foil;
            const a = availability(c, owner);
            return (
              <li key={c.id}>
                <button
                  type="button"
                  disabled={full}
                  onClick={() => {
                    onAdd(c);
                    haptic("tap");
                  }}
                  aria-label={`${c.name} in den Trade legen${n ? ` (schon ${n} von ${c.quantity})` : ""}`}
                  className="w-full flex items-center gap-3 px-3 py-2 text-left hover:bg-white/5 disabled:opacity-60"
                >
                  <span className="relative shrink-0 w-9 h-[3.2rem] rounded-[4px] overflow-hidden bg-zinc-800">
                    {c.image_url && <Image src={c.image_url} alt="" width={36} height={50} className="w-full h-full object-cover" />}
                    {c.foil && <span className="absolute inset-0 bg-gradient-to-tr from-fuchsia-500/30 via-transparent to-cyan-300/30" aria-hidden />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{c.name}</span>
                    {wanted(c) && <span className="block text-xs text-zinc-200">{wantedLabel}</span>}
                    <span className={`block text-xs ${TONE_CLS[a.tone]}`}>{a.text}</span>
                    <span className="block text-xs text-zinc-400">
                      <span className="tabular-nums text-zinc-200">{price != null ? formatEur(price) : "–"}</span> · <span className="uppercase">{c.set_code}</span>
                      {c.foil && <span className="text-fuchsia-300"> · Foil</span>} · {c.quantity}× vorhanden
                    </span>
                  </span>
                  <span
                    className={`shrink-0 grid place-items-center w-9 h-9 rounded-full text-sm font-semibold ${n ? "bg-indigo-500/25 text-indigo-200" : "bg-indigo-500 text-white"}`}
                    aria-hidden
                  >
                    {full ? "✓" : n ? n : "+"}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        {visible.length > limit && (
          <button onClick={() => setLimit((l) => l + PAGE)} className="btn-secondary w-full">
            Mehr anzeigen ({visible.length - limit})
          </button>
        )}
      </div>

      <div className="border-t border-white/[0.06] px-4 pt-3 pb-[max(env(safe-area-inset-bottom),1rem)]">
        <button onClick={onClose} className="btn-primary w-full">
          Fertig{total ? ` (${total} ${total === 1 ? "Karte" : "Karten"} gewählt)` : ""}
        </button>
      </div>
    </div>
  );
}

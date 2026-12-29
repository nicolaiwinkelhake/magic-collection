"use client";

// Sammlung (eigene oder geteilte des Partners) aus dem Trade-Fenster heraus
// durchstöbern: Suche + Filter wie in der Sammlung, Antippen legt die Karte
// direkt in den Trade, aus dem man kommt.
import { useCardViewer, ZoomButton } from "@/components/ui/useCardViewer";
import { useCallback, useMemo, useState } from "react";
import Image from "next/image";
import { Filters, type FilterState } from "@/components/Filters";
import { DEFAULT_FILTERS, filterAndSortCards, setCodes } from "@/lib/cardFilters";
import { formatEur } from "@/lib/format";
import type { Basket, BasketCard } from "@/lib/tradeBasket";
import { haptic } from "@/lib/haptics";
import { chipCls } from "@/components/ui/FilterKit";
import { wishKey } from "@/lib/useWishlistNames";

export type BrowsableCard = BasketCard & {
  set_code: string | null;
  name_de?: string | null;
  rarity: string | null;
  type_line: string | null;
  colors: string[] | null;
  color_identity?: string[] | null;
  created_at?: string | null;
  cmc: number | null;
  for_trade?: boolean;
  scryfall_id?: string | null;
};

const PAGE = 90;

export function TradeCollectionBrowser({
  title,
  cards,
  failed,
  basket,
  onAdd,
  onClose,
  hint = "Antippen legt die Karte in den Trade",
  backLabel = "Zurück zum Trade",
  target = "in den Trade",
  wishlistNames,
}: {
  /** Untertitel, Rückweg und Ziel – Standard: Trade; auch fürs Side Deck genutzt */
  hint?: string;
  backLabel?: string;
  target?: string;
  title: string;
  cards: BrowsableCard[] | null;
  failed: boolean;
  basket: Basket;
  onAdd: (card: BrowsableCard) => void;
  onClose: () => void;
  /** eigene Wunschliste → Chip „★ Wunschliste“ (nur in fremden Sammlungen) */
  wishlistNames?: Set<string> | null;
}) {
  const [filters, setFilters] = useState<FilterState>({ ...DEFAULT_FILTERS, sort: "name" });
  const [limit, setLimit] = useState(PAGE);
  const [onlyWished, setOnlyWished] = useState(false);
  const zoom = useCardViewer();
  const wished = useMemo(() => (cards && wishlistNames ? cards.filter((c) => wishlistNames.has(wishKey(c.name))) : []), [cards, wishlistNames]);
  const base = onlyWished ? wished : cards;
  const visible = useMemo(() => (base ? filterAndSortCards(base, filters) : []), [base, filters]);
  const facetCount = useCallback((s: FilterState) => (base ? filterAndSortCards(base, s).length : 0), [base]);
  const sets = useMemo(() => (cards ? setCodes(cards) : []), [cards]);
  const inTrade = (id: string) => basket.find((b) => b.card.id === id)?.qty ?? 0;
  const total = basket.reduce((n, b) => n + b.qty, 0);

  return (
    // Klicks nicht an den Hintergrund des Trade-Fensters weiterreichen (der schließt sonst)
    <div className="fixed inset-0 z-[80] flex flex-col bg-zinc-950" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
      <div className="flex items-center gap-3 px-4 pt-[max(env(safe-area-inset-top),0.75rem)] pb-3 border-b border-white/[0.06]">
        <button onClick={onClose} aria-label={backLabel} className="icon-btn w-9 h-9 shrink-0">
          ←
        </button>
        <div className="min-w-0">
          <h2 className="text-lg font-semibold truncate">{title}</h2>
          <p className="text-xs text-zinc-500">{hint}</p>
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
          count={cards ? { shown: visible.length, total: cards.length } : undefined}
          extraChips={
            wishlistNames && wished.length > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setOnlyWished((v) => !v);
                  setLimit(PAGE);
                }}
                aria-pressed={onlyWished}
                title="Nur Karten, die auf deiner Wunschliste stehen"
                className={`hit relative ${chipCls(onlyWished)}`}
              >
                ★ Wunschliste <span className="tabular-nums text-zinc-400">{wished.length}</span>
              </button>
            ) : null
          }
        />
        {!cards && !failed && <p className="text-sm text-zinc-400">Lade Sammlung …</p>}
        {failed && <p className="text-sm text-amber-300">Diese Sammlung ist nicht geteilt – Karten bitte per Name hinzufügen.</p>}
        <ul className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-2 sm:gap-3">
          {visible.slice(0, limit).map((c) => {
            const n = inTrade(c.id);
            const full = n >= c.quantity;
            const price = c.foil ? c.price_eur_foil ?? c.price_eur : c.price_eur ?? c.price_eur_foil;
            return (
              <li key={c.id} className="relative min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    if (full) return;
                    onAdd(c);
                    haptic("tap");
                  }}
                  aria-label={`${c.name} ${target} legen${n ? ` (schon ${n})` : ""}`}
                  className={`relative block w-full text-left rounded-[10px] ${full ? "opacity-60" : ""}`}
                >
                  <span className={`relative block aspect-[244/340] rounded-[4.75%/3.5%] overflow-hidden bg-zinc-900 shadow-md shadow-black/40 ${n ? "ring-2 ring-indigo-400" : ""}`}>
                    {c.image_url && <Image src={c.image_url} alt="" fill sizes="(min-width: 640px) 20vw, 33vw" className="object-cover" />}
                    {c.foil && <span className="absolute inset-0 bg-gradient-to-tr from-fuchsia-500/30 via-transparent to-cyan-300/30" aria-hidden />}
                    {c.for_trade && (
                      <span className="absolute top-1 left-1 grid place-items-center w-5 h-5 rounded-full bg-amber-400 text-[11px] font-bold text-black" title="Zum Tauschen freigegeben">
                        ⇄
                      </span>
                    )}
                    {n > 0 && (
                      <span className="absolute top-1 right-1 rounded-full bg-indigo-500 px-1.5 text-[11px] font-semibold text-white tabular-nums">
                        {n}/{c.quantity}
                      </span>
                    )}
                    {n === 0 && c.quantity > 1 && (
                      <span className="absolute top-1 right-1 rounded-full bg-black/70 px-1.5 text-[11px] text-white tabular-nums">×{c.quantity}</span>
                    )}
                  </span>
                  <span className="flex items-center justify-between gap-1 px-0.5 pt-1.5 text-[11px]">
                    <span className={`tabular-nums font-medium ${price == null ? "text-zinc-500" : "text-emerald-400"}`}>{price != null ? formatEur(price) : "–"}</span>
                    <span className="flex items-center gap-1.5 min-w-0 overflow-hidden text-zinc-500">
                      {c.foil && <span className="shrink-0 text-fuchsia-300">Foil</span>}
                      <span className="uppercase truncate">{c.set_code}</span>
                    </span>
                  </span>
                </button>
                {/* unten links auf dem Bild – oben sitzen Tausch- und Anzahl-Marke */}
                <span className="pointer-events-none absolute inset-x-0 top-0 aspect-[244/340]">
                  <ZoomButton name={c.name} onClick={() => zoom.open(visible.slice(0, limit).map((x) => ({ ...x, key: x.id })), c.id)} className="pointer-events-auto bottom-0 right-0" />
                </span>
              </li>
            );
          })}
        </ul>
        {zoom.viewer}
        {visible.length > limit && (
          <button onClick={() => setLimit((l) => l + PAGE)} className="btn-secondary w-full">
            Mehr anzeigen ({visible.length - limit})
          </button>
        )}
      </div>

      <div className="border-t border-white/[0.06] px-4 pt-3 pb-[max(env(safe-area-inset-bottom),1rem)]">
        <button onClick={onClose} className="btn-primary w-full">
          {backLabel}{total ? ` (${total} ${total === 1 ? "Karte" : "Karten"} gewählt)` : ""}
        </button>
      </div>
    </div>
  );
}

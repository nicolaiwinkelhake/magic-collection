"use client";

// Binder-Ansicht: Karten wie in einem Sammelalbum, 3×3 Fächer je Seite,
// seitenweise wischen. Wunschkarten desselben Ordners erscheinen als leere,
// ausgegraute Fächer („fehlt“) am Ende.
import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import type { Card } from "@/lib/types";
import { formatEur } from "@/lib/format";
import { cardValue } from "@/lib/valuation";

export type MissingSlot = { id: string; name: string; image_url: string | null; price_eur: number | null };

type Slot = { kind: "card"; card: Card } | { kind: "missing"; item: MissingSlot };

export const SLOTS_PER_PAGE = 9;
const NO_MISSING: MissingSlot[] = [];

/** Fächer in Seiten à 9 aufteilen (rein). */
export function binderPages<T>(slots: T[], perPage = SLOTS_PER_PAGE): T[][] {
  const pages: T[][] = [];
  for (let i = 0; i < slots.length; i += perPage) pages.push(slots.slice(i, i + perPage));
  return pages.length ? pages : [[]];
}

export function BinderView({ cards, missing = NO_MISSING, onOpen }: { cards: Card[]; missing?: MissingSlot[]; onOpen: (card: Card) => void }) {
  const slots = useMemo<Slot[]>(
    () => [...cards.map((card) => ({ kind: "card" as const, card })), ...missing.map((item) => ({ kind: "missing" as const, item }))],
    [cards, missing],
  );
  const pages = useMemo(() => binderPages(slots), [slots]);
  const scroller = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState(0);

  // aktuelle Seite aus der Scroll-Position (Wischen)
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const onScroll = () => setPage(Math.round(el.scrollLeft / Math.max(1, el.clientWidth)));
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, []);
  // Filter/Ordner geändert → zurück auf Seite 1
  useEffect(() => {
    scroller.current?.scrollTo({ left: 0 });
    setPage(0);
  }, [slots]);

  const go = (p: number) => {
    const el = scroller.current;
    if (!el) return;
    const target = Math.max(0, Math.min(pages.length - 1, p));
    el.scrollTo({ left: target * el.clientWidth, behavior: "smooth" });
  };

  const current = pages[Math.min(page, pages.length - 1)] ?? [];
  const pageValue = current.reduce((s, x) => s + (x.kind === "card" ? cardValue({ ...x.card, quantity: 1 }) : 0), 0);
  const filled = current.filter((x) => x.kind === "card").length;

  return (
    <section aria-label="Binder" className="space-y-3">
      <div
        ref={scroller}
        className="flex overflow-x-auto snap-x snap-mandatory scroll-smooth [scrollbar-width:none] [&::-webkit-scrollbar]:hidden rounded-3xl"
      >
        {pages.map((p, pi) => (
          <div key={pi} className="w-full shrink-0 snap-center snap-always">
            <div className="mx-auto max-w-md rounded-3xl border border-white/10 bg-gradient-to-b from-zinc-800/80 to-zinc-900 p-2.5 shadow-card">
              <div className="grid grid-cols-3 gap-2">
                {Array.from({ length: SLOTS_PER_PAGE }, (_, i) => {
                  const s = p[i];
                  return (
                    <div key={i} className="relative aspect-[63/88] rounded-lg bg-black/40 ring-1 ring-inset ring-white/10 overflow-hidden">
                      {s?.kind === "card" ? (
                        <button type="button" onClick={() => onOpen(s.card)} className="press absolute inset-0" aria-label={`${s.card.name} ansehen`}>
                          {s.card.image_url ? (
                            <Image src={s.card.image_url} alt="" fill sizes="(max-width: 480px) 33vw, 150px" className="object-cover" />
                          ) : (
                            <span className="absolute inset-0 grid place-items-center p-1 text-center text-[10px] text-zinc-400">{s.card.name}</span>
                          )}
                          {s.card.foil && (
                            <span aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-br from-fuchsia-400/25 via-transparent to-cyan-300/25 mix-blend-screen" />
                          )}
                          {/* Folien-Glanz */}
                          <span aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-tr from-transparent via-white/[0.07] to-transparent" />
                          <span className="absolute bottom-0 inset-x-0 flex items-center justify-between gap-1 bg-black/70 px-1 py-0.5 text-[10px] tabular-nums">
                            <span className="text-emerald-300">{formatEur(cardValue({ ...s.card, quantity: 1 }))}</span>
                            {s.card.foil ? <span className="text-fuchsia-300">✦</span> : s.card.quantity > 1 ? <span className="text-zinc-300">×{s.card.quantity}</span> : null}
                          </span>
                        </button>
                      ) : s?.kind === "missing" ? (
                        <div className="absolute inset-0" title={`${s.item.name} – fehlt (Wunschliste)`}>
                          {s.item.image_url && <Image src={s.item.image_url} alt="" fill sizes="(max-width: 480px) 33vw, 150px" className="object-cover grayscale opacity-30" />}
                          <span className="absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-[11px] font-semibold text-zinc-200 drop-shadow">fehlt</span>
                          <span className="absolute bottom-0 inset-x-0 truncate bg-black/70 px-1 py-0.5 text-[10px] text-zinc-400">
                            {s.item.price_eur != null ? formatEur(s.item.price_eur) : s.item.name}
                          </span>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="mx-auto max-w-md flex items-center justify-between gap-2">
        <button type="button" onClick={() => go(page - 1)} disabled={page <= 0} className="icon-btn w-10 h-10 disabled:opacity-30" aria-label="Vorherige Seite">
          ‹
        </button>
        <div className="min-w-0 text-center">
          <p className="text-sm font-medium tabular-nums">
            Seite {Math.min(page, pages.length - 1) + 1} von {pages.length}
          </p>
          <p className="text-xs text-zinc-400 tabular-nums">
            {formatEur(pageValue)} · {filled} von {SLOTS_PER_PAGE} Fächern
          </p>
        </div>
        <button type="button" onClick={() => go(page + 1)} disabled={page >= pages.length - 1} className="icon-btn w-10 h-10 disabled:opacity-30" aria-label="Nächste Seite">
          ›
        </button>
      </div>
      {pages.length > 1 && pages.length <= 12 && (
        <div className="flex justify-center gap-1.5" aria-hidden>
          {pages.map((_, i) => (
            <span key={i} className={`h-1.5 rounded-full transition-all ${i === page ? "w-4 bg-indigo-300" : "w-1.5 bg-white/25"}`} />
          ))}
        </div>
      )}
    </section>
  );
}

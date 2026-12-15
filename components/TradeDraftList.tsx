"use client";

// Entwürfe je Freund: Karten, die man haben möchte, aber noch nicht als Trade
// abgeschickt hat (im Browser gemerkt – aus „Meine Wünsche“ oder „Geteilt“).
// Ein Tipp öffnet den neuen Trade, vorbefüllt mit diesen Karten.
import { formatEur } from "@/lib/format";
import { basketCount, basketValue, type TradeDrafts } from "@/lib/tradeBasket";

export function TradeDraftList({
  drafts,
  onOpen,
  onDiscard,
}: {
  drafts: TradeDrafts;
  onOpen: (friendId: string) => void;
  onDiscard: (friendId: string) => void;
}) {
  const entries = Object.entries(drafts).sort((a, b) => b[1].updated.localeCompare(a[1].updated));
  if (!entries.length) return null;
  return (
    <section className="space-y-2" aria-labelledby="drafts-title">
      <h2 id="drafts-title" className="font-medium text-zinc-300">
        Entwürfe – noch nicht abgeschickt
      </h2>
      {entries.map(([id, d]) => {
        const n = basketCount(d.basket);
        return (
          <div key={id} className="surface p-2 flex items-center gap-2 ring-1 ring-inset ring-amber-400/30">
            <button type="button" onClick={() => onOpen(id)} className="min-w-0 flex-1 flex items-center gap-3 p-1 text-left">
              <span className="text-xl" aria-hidden>
                🔁
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold truncate">Trade mit {d.name}</span>
                <span className="block text-xs text-zinc-400 truncate">
                  {n} {n === 1 ? "Karte" : "Karten"} · {formatEur(basketValue(d.basket))} · {d.basket.map((b) => b.card.name).join(", ")}
                </span>
              </span>
              <span className="shrink-0 text-sm text-indigo-300">Öffnen ›</span>
            </button>
            <button
              type="button"
              onClick={() => onDiscard(id)}
              aria-label={`Entwurf mit ${d.name} verwerfen`}
              className="shrink-0 w-9 h-9 rounded-full bg-white/5 text-zinc-400 hover:text-white"
            >
              ✕
            </button>
          </div>
        );
      })}
    </section>
  );
}

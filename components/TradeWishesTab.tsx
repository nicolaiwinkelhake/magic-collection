"use client";

// Reiter „Meine Wünsche“: von der eigenen Wunschliste aus tauschen. Zu jedem
// Wunsch, welche Freunde die Karte haben und wie leicht sie zu bekommen ist
// (zum Tausch markiert / frei / in Deck X / im Side Deck). Antippen legt die
// Karte in den Entwurf für diesen Freund; Entwürfe stehen oben und öffnen
// mit einem Tipp den neuen Trade (vorbefüllt).
import { useCardViewer } from "@/components/ui/useCardViewer";
import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { createClient } from "@/lib/supabase/client";
import { selectAll } from "@/lib/supabase/selectAll";
import { formatEur } from "@/lib/format";
import { chipCls } from "@/components/ui/FilterKit";
import { deckUsage, fromUsageRows, loadDeckUsageRows } from "@/lib/deckUsage";
import { visibleRows, wishOffers, type FriendCopy, type OfferStatus, type WishFilter, type WishOffer, type WishRow } from "@/lib/wishOffers";
import type { TradeDrafts } from "@/lib/tradeBasket";
import { TradeDraftList } from "@/components/TradeDraftList";
import { TradeWishExtra } from "@/components/TradeWishExtra";

type Friend = { id: string; name: string };
const PAGE = 30;
const short = (email: string) => email.split("@")[0];

/** Wunschliste + passende Karten aus den freigegebenen Sammlungen der Freunde */
async function loadWishRows(): Promise<{ rows: WishRow[]; sharingIds: string[] }> {
  const sb = createClient();
  const [wishes, sharing] = await Promise.all([
    selectAll<{ name: string; image_url: string | null; price_eur: number | null; scryfall_id: string | null }>(() =>
      sb.from("wishlist").select("name, image_url, price_eur, scryfall_id").order("name").order("id"),
    ),
    sb.rpc("collections_shared_with_me"),
  ]);
  const owners = (sharing.data ?? []) as Array<{ owner_id: string; owner_email: string }>;
  const names = Array.from(new Set(wishes.map((w) => w.name)));
  const chunks: string[][] = [];
  for (let i = 0; i < names.length; i += 100) chunks.push(names.slice(i, i + 100));
  const friends = await Promise.all(
    owners.map(async (o) => {
      const [parts, usage] = await Promise.all([
        Promise.all(chunks.map((chunk) => selectAll<FriendCopy>(() => sb.rpc("shared_collection", { p_owner: o.owner_id }).in("name", chunk).order("id")))),
        loadDeckUsageRows(sb, o.owner_id),
      ]);
      const cards = parts.flat();
      const u = fromUsageRows(usage);
      const uses = deckUsage(u.deckCards, u.decks, cards);
      return { friend: { id: o.owner_id, name: short(o.owner_email) }, copies: cards.map((c) => ({ ...c, uses: uses[c.id] })) };
    }),
  );
  return { rows: wishOffers(wishes, friends), sharingIds: owners.map((o) => o.owner_id) };
}

const TONE: Record<OfferStatus, string> = {
  trade: "text-emerald-300",
  free: "text-zinc-300",
  deck: "text-amber-300",
  side: "text-amber-200/80",
};

export function TradeWishesTab({
  friends,
  drafts,
  onToggle,
  onOpenDraft,
  onDiscardDraft,
}: {
  friends: Friend[];
  drafts: TradeDrafts;
  /** Karte in den Entwurf für diesen Freund legen bzw. wieder herausnehmen */
  onToggle: (offer: WishOffer) => void;
  onOpenDraft: (friendId: string) => void;
  onDiscardDraft: (friendId: string) => void;
}) {
  const [data, setData] = useState<{ rows: WishRow[]; sharingIds: string[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState<WishFilter>({ onlyTrade: false, decks: false, side: false });
  const [limit, setLimit] = useState(PAGE);
  const zoom = useCardViewer();

  useEffect(() => {
    let alive = true;
    loadWishRows()
      .then((d) => alive && setData(d))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, []);

  const rows = useMemo(() => (data ? visibleRows(data.rows, filter) : []), [data, filter]);
  const notSharing = data ? friends.filter((f) => !data.sharingIds.includes(f.id)) : [];
  const inDraft = (o: WishOffer) => !!drafts[o.friend.id]?.basket.some((b) => b.card.id === o.card.id);
  const toggleFilter = (k: keyof WishFilter) => {
    setFilter((f) => ({ ...f, [k]: !f[k] }));
    setLimit(PAGE);
  };

  return (
    <div className="space-y-4">
      <TradeDraftList drafts={drafts} onOpen={onOpenDraft} onDiscard={onDiscardDraft} />

      <div className="flex flex-wrap gap-2" aria-label="Filter">
        <button type="button" aria-pressed={filter.onlyTrade} onClick={() => toggleFilter("onlyTrade")} className={chipCls(filter.onlyTrade)}>
          <span className="truncate">⇄ Nur Tauschkarten</span>
        </button>
        <button type="button" aria-pressed={filter.decks} onClick={() => toggleFilter("decks")} className={chipCls(filter.decks)}>
          <span className="truncate">Auch aus Decks</span>
        </button>
        <button type="button" aria-pressed={filter.side} onClick={() => toggleFilter("side")} className={chipCls(filter.side)}>
          <span className="truncate">Auch aus Side Decks</span>
        </button>
      </div>

      {failed ? (
        <p className="surface p-4 text-sm text-rose-300">Wünsche konnten nicht geladen werden. Bitte später erneut versuchen.</p>
      ) : !data ? (
        <p className="surface p-4 text-sm text-zinc-400">Lade Wunschliste und Sammlungen deiner Freunde …</p>
      ) : data.rows.length === 0 ? (
        <p className="surface p-4 text-sm text-zinc-400">Deine Wunschliste ist leer. Füge Karten hinzu, dann siehst du hier, welche Freunde sie haben.</p>
      ) : rows.length === 0 ? (
        <p className="surface p-4 text-sm text-zinc-400">
          {data.rows.some((r) => r.offers.length)
            ? "Mit diesen Filtern hat kein Freund eine deiner Wunschkarten. Probier „Auch aus Decks“."
            : "Keiner deiner Freunde hat eine Karte deiner Wunschliste in seiner freigegebenen Sammlung."}
        </p>
      ) : (
        <>
          <p className="text-xs text-zinc-400">
            {rows.length} {rows.length === 1 ? "Wunsch" : "Wünsche"} bei Freunden · Antippen legt die Karte in den Entwurf für diesen Freund
          </p>
          <ul className="space-y-2">
            {rows.slice(0, limit).map((r) => (
              <li key={r.key} className="surface p-3 space-y-2">
                <button
                  type="button"
                  onClick={() => zoom.open(rows.slice(0, limit).map((x) => ({ key: x.key, name: x.name, image_url: x.image_url, price_eur: x.price_eur, scryfall_id: x.scryfall_id })), r.key)}
                  aria-label={`${r.name} ansehen`}
                  className="flex w-full items-center gap-3 rounded-lg text-left active:bg-white/5"
                >
                  <span className="relative w-10 h-14 shrink-0 rounded-[4px] overflow-hidden bg-zinc-800" aria-hidden>
                    {r.image_url && <Image src={r.image_url} alt="" width={40} height={56} className="w-full h-full object-cover" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold truncate">{r.name}</span>
                    <span className="block text-xs text-zinc-400">
                      {r.price_eur != null ? `${formatEur(r.price_eur)} · ` : ""}
                      {r.offers.length === 1 ? "1 Freund hat sie" : `${r.offers.length} Freunde haben sie`}
                    </span>
                  </span>
                </button>
                <ul className="space-y-1">
                  {r.offers.map((o) => {
                    const on = inDraft(o);
                    return (
                      <li key={o.friend.id}>
                        <button
                          type="button"
                          aria-pressed={on}
                          onClick={() => onToggle(o)}
                          className={`w-full min-h-11 flex items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition ${
                            on ? "bg-indigo-500/20 ring-1 ring-inset ring-indigo-400/60" : "bg-white/5 hover:bg-white/10"
                          }`}
                        >
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-medium">{o.friend.name}</span>
                            <span className={`block text-xs ${TONE[o.status]}`}>{o.label}</span>
                          </span>
                          <span className={`shrink-0 text-xs ${on ? "text-indigo-200" : "text-zinc-400"}`}>{on ? "✓ im Entwurf" : "+ Entwurf"}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
                <TradeWishExtra wish={r} />
              </li>
            ))}
          </ul>
          {zoom.viewer}
          {rows.length > limit && (
            <button type="button" onClick={() => setLimit((l) => l + PAGE)} className="btn-secondary w-full">
              Weitere {Math.min(PAGE, rows.length - limit)} zeigen
            </button>
          )}
        </>
      )}

      {notSharing.length > 0 && (
        <p className="text-xs text-zinc-500">
          {notSharing.map((f) => f.name).join(", ")} {notSharing.length === 1 ? "teilt seine" : "teilen ihre"} Sammlung nicht mit dir – deren Karten fehlen hier.
        </p>
      )}
    </div>
  );
}

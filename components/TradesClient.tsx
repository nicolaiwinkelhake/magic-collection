"use client";

import { actionSheet, showToast } from "@/lib/dialogs";
import { TRADE_BUCKETS, defaultBucket, groupTrades, type TradeBucket } from "@/lib/tradeGroups";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { formatEur, formatDate } from "@/lib/format";
import { PageHeader } from "@/components/ui/PageHeader";
import { addToBasket, loadDrafts, saveDrafts, setBasketQty, withDraft, type Basket, type TradeDrafts } from "@/lib/tradeBasket";
import type { WishOffer } from "@/lib/wishOffers";
import { TradeWishesTab } from "@/components/TradeWishesTab";
import { TradeSmartMatchTab } from "@/components/TradeSmartMatchTab";
import { confirmDialog } from "@/lib/dialogs";
import { haptic } from "@/lib/haptics";
import { changeLines, tradeStage } from "@/lib/tradeView";
import { TradeView, type TradeRecord } from "@/components/TradeView";
import { competingFor, competingTrades, ownedByPrint, shortage, stockByPrint, stockFor, type MarkTradeRow } from "@/lib/tradeMarks";

type Trade = TradeRecord & {
  resolved_at: string | null;
  proposer_email: string;
  partner_email: string;
  i_am_proposer: boolean;
};

type TradesTab = "wishes" | "match" | "deals";
const TABS: { key: TradesTab; label: string }[] = [
  { key: "wishes", label: "Meine Wünsche" },
  { key: "match", label: "Smart Match" },
  { key: "deals", label: "Verhandlungen" },
];

type TradeAction = "accept" | "complete" | "decline" | "delete";

const short = (email: string) => email.split("@")[0];

export function TradesClient({
  currentUserId,
  trades,
  friends,
  owned,
}: {
  currentUserId: string;
  trades: Trade[];
  friends: Array<{ id: string; email: string }>;
  /** mein Bestand der Drucke, die ich in offenen/vereinbarten Trades geben soll */
  owned: Array<{ scryfall_id: string | null; foil: boolean; quantity: number }>;
}) {
  const router = useRouter();
  const groups = useMemo(() => groupTrades(trades, currentUserId), [trades, currentUserId]);
  const [bucket, setBucket] = useState<TradeBucket>(() => defaultBucket(groups));
  const [tab, setTab] = useState<TradesTab>(() => (groups.me.length ? "deals" : "wishes"));
  // Offene Ansicht: bestehender Trade (id) oder neuer Trade mit einem Freund (ggf. vorbefüllt)
  const [open, setOpen] = useState<{ id: string } | { partner: { id: string; name: string }; receive?: Basket; give?: Basket } | null>(null);
  // Entwürfe je Freund (im Browser gemerkt, gemeinsam mit „Geteilt“)
  const [drafts, setDraftsState] = useState<TradeDrafts>({});
  useEffect(() => setDraftsState(loadDrafts()), []);
  const setDrafts = (next: TradeDrafts) => {
    saveDrafts(next);
    setDraftsState(next);
  };
  const friendList = friends.map((f) => ({ id: f.id, name: short(f.email) }));
  const partnerOf = (t: Trade) => ({
    id: t.proposer_id === currentUserId ? t.partner_id : t.proposer_id,
    name: short(t.proposer_id === currentUserId ? t.partner_email : t.proposer_email),
  });

  // Link aus einer Mitteilung o. Ä.: /trades?open=<id> bzw. /trades?tab=wishes|match|deals
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const id = q.get("open");
    const t = q.get("tab");
    if (t && TABS.some((x) => x.key === t)) setTab(t as TradesTab);
    if (id && trades.some((t) => t.id === id)) {
      setTab("deals");
      setOpen({ id });
    }
  }, [trades]);

  function switchTab(t: TradesTab) {
    setTab(t);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", t);
      url.searchParams.delete("open");
      window.history.replaceState(null, "", url.toString());
    } catch {
      // egal – nur die Adresse
    }
  }

  function toggleOffer(o: WishOffer) {
    const d = drafts[o.friend.id];
    const basket = d?.basket ?? [];
    const has = basket.some((b) => b.card.id === o.card.id);
    const next = has ? setBasketQty(basket, o.card.id, 0) : addToBasket(basket, [o.card]);
    haptic("tap");
    setDrafts(withDraft(drafts, o.friend.id, o.friend.name, next, new Date().toISOString()));
  }

  function openDraft(id: string) {
    const d = drafts[id];
    if (d) setOpen({ partner: { id, name: d.name }, receive: d.basket });
  }

  async function discardDraft(id: string) {
    const d = drafts[id];
    if (!d) return;
    if (!(await confirmDialog({ title: `Entwurf mit ${d.name} verwerfen?`, confirmLabel: "Verwerfen", danger: true }))) return;
    setDrafts(withDraft(drafts, id, d.name, [], new Date().toISOString()));
  }

  async function respond(id: string, action: TradeAction): Promise<boolean> {
    const res = await fetch(`/api/trades/${id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    }).catch(() => null);
    const data = await res?.json().catch(() => null);
    if (!res?.ok) {
      haptic("error");
      showToast(`Fehler: ${data?.error ?? "keine Verbindung"}`);
      return false;
    }
    haptic(action === "accept" || action === "complete" ? "success" : "tap");
    if (action === "delete") {
      showToast("Trade gelöscht");
      setOpen(null);
    } else if (action === "accept") {
      showToast("Vereinbart – nach dem Tausch „Getauscht“ tippen");
      setBucket("agreed");
      setTab("deals");
    } else if (action === "complete") {
      showToast("Getauscht – Karten umgebucht");
      setBucket("done");
    } else if (action === "decline") showToast("Trade beendet");
    router.refresh();
    return true;
  }

  // überbuchte Karte aus einem vereinbarten Trade herausnehmen
  async function releaseItem(tradeId: string, itemId: string, name: string, partnerName: string): Promise<boolean> {
    const ok = await confirmDialog({
      title: `„${name}“ aus diesem Trade nehmen?`,
      message: `Die Karte ist öfter vereinbart, als du sie hast. ${partnerName} sieht die Änderung; der Rest des Trades bleibt vereinbart.`,
      confirmLabel: "Herausnehmen",
      danger: true,
    });
    if (!ok) return false;
    const res = await fetch(`/api/trades/${tradeId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "release_item", itemId }),
    }).catch(() => null);
    const data = await res?.json().catch(() => null);
    if (!res?.ok) {
      haptic("error");
      showToast(`Fehler: ${data?.error ?? "keine Verbindung"}`);
      return false;
    }
    haptic("tap");
    showToast(data?.left === 0 ? "Karte herausgenommen – Trade abgesagt" : "Karte herausgenommen");
    if (data?.left === 0) setOpen(null);
    router.refresh();
    return true;
  }

  async function startNew() {
    if (friendList.length === 1) return setOpen({ partner: friendList[0] });
    const i = await actionSheet({ title: "Trade mit wem?", actions: friendList.map((f) => ({ label: f.name })) });
    if (i !== null && friendList[i]) setOpen({ partner: friendList[i] });
  }

  const current = open && "id" in open ? trades.find((t) => t.id === open.id) ?? null : null;
  // Bestand gegen alle Vereinbarungen: erst wenn mehr vereinbart ist, als ich habe, ist es ein Problem
  const stock = useMemo(
    () => stockByPrint(trades as unknown as MarkTradeRow[], currentUserId, ownedByPrint(owned)),
    [trades, currentUserId, owned],
  );
  // je Trade: wie viele meiner Karten nicht reichen bzw. auch anderswo angefragt sind (Hinweis in der Liste)
  const rivalsOf = (t: Trade) => {
    if (t.status !== "pending" && t.status !== "accepted") return { requested: 0, agreed: 0 };
    const map = competingTrades(trades as unknown as MarkTradeRow[], currentUserId, t.id);
    let requested = 0, agreed = 0;
    for (const i of t.items) {
      if (i.from_user_id !== currentUserId) continue;
      const c = competingFor(map, i);
      if (shortage(stockFor(stock, i), t.status, i.quantity)) agreed++;
      else if (c?.requested.length || c?.ours.some((o) => !o.agreed)) requested++;
    }
    return { requested, agreed };
  };
  // Meine Karten, die auch in anderen offenen/vereinbarten Trades stecken (Hinweis in der Trade-Ansicht)
  const competing = useMemo(
    () => competingTrades(trades as unknown as MarkTradeRow[], currentUserId, current?.id ?? null),
    [trades, currentUserId, current?.id],
  );
  const viewPartner = open ? ("partner" in open ? open.partner : current ? partnerOf(current) : null) : null;

  return (
    <main className="page max-w-3xl">
      <PageHeader title="Trades" subtitle="Karten mit Freunden tauschen" />
      {/* Reiter: Wünsche · Smart Match · Verhandlungen */}
      <div className="grid grid-cols-3 gap-1 rounded-xl bg-white/5 p-1" role="tablist" aria-label="Trades">
        {TABS.map((t) => {
          const on = tab === t.key;
          const due = t.key === "deals" ? groups.me.length : 0;
          return (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => switchTab(t.key)}
              className={`relative min-w-0 min-h-11 rounded-lg px-1 py-1.5 text-sm font-medium leading-tight text-center transition flex items-center justify-center ${
                on ? "bg-indigo-500/25 text-white ring-1 ring-inset ring-indigo-400/50" : "text-zinc-300 hover:bg-white/5"
              }`}
            >
              {/* lange Wörter („Verhandlungen“) trennen statt über den Rand laufen; Zahl als Abzeichen in der Ecke */}
              <span className="min-w-0 max-w-full hyphens-auto break-words">{t.label}</span>
              {due > 0 && (
                <span className="absolute -right-1 -top-1.5 rounded-full bg-rose-500 px-1.5 text-[11px] font-bold leading-4 text-white tabular-nums" aria-label={`${due} warten auf dich`}>
                  {due}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {tab === "wishes" &&
        (friends.length === 0 ? (
          <NoFriends />
        ) : (
          <TradeWishesTab friends={friendList} drafts={drafts} onToggle={toggleOffer} onOpenDraft={openDraft} onDiscardDraft={(id) => void discardDraft(id)} />
        ))}

      {tab === "match" &&
        (friends.length === 0 ? (
          <NoFriends />
        ) : (
          <TradeSmartMatchTab currentUserId={currentUserId} friends={friendList} onOpenTrade={(partner, receive, give) => setOpen({ partner, receive, give })} />
        ))}

      {tab === "deals" && (
        <div className="space-y-4" role="tabpanel">
        {/* Neuer Trade */}
        <div className="surface p-4">
          {friends.length === 0 ? (
            <NoFriendsText />
          ) : (
            <button onClick={() => void startNew()} className="w-full flex items-center gap-3 text-left font-medium">
              <span className="grid place-items-center w-8 h-8 rounded-full bg-gradient-to-br from-indigo-400 to-indigo-600 shadow-glow text-lg leading-none" aria-hidden>
                +
              </span>
              <span className="flex-1">Neuen Trade erstellen</span>
              <span className="text-zinc-500" aria-hidden>
                ›
              </span>
            </button>
          )}
        </div>

        {/* Trades nach Status */}
        <section className="space-y-3" aria-label="Deine Trades">
          {trades.length === 0 ? (
            <p className="text-zinc-400 text-sm">Noch keine Trades.</p>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap" role="tablist" aria-label="Trades nach Status">
                {TRADE_BUCKETS.map((b) => {
                  const n = groups[b.key].length;
                  const on = bucket === b.key;
                  return (
                    <button key={b.key} type="button" role="tab" aria-selected={on} onClick={() => setBucket(b.key)} className={`chip justify-center ${on ? "chip-active" : ""}`}>
                      {b.label}
                      <span className={`tabular-nums ${b.key === "me" && n > 0 ? "rounded-full bg-rose-500 px-1.5 text-[11px] font-bold text-white" : "text-zinc-400"}`}>{n}</span>
                    </button>
                  );
                })}
              </div>
              {groups[bucket].length === 0 ? (
                <p className="surface p-4 text-sm text-zinc-400">{TRADE_BUCKETS.find((b) => b.key === bucket)?.empty}</p>
              ) : (
                <ul className="space-y-2" role="tabpanel">
                  {groups[bucket].map((t) => (
                    <li key={t.id}>
                      <TradeRow trade={t} me={currentUserId} partner={partnerOf(t).name} rivals={rivalsOf(t)} onOpen={() => setOpen({ id: t.id })} />
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </section>
        </div>
      )}

      {open && viewPartner && (open && "partner" in open ? true : !!current) && (
        <TradeView
          key={current ? `${current.id}-${current.rounds ?? 1}-${current.status}` : `new-${viewPartner.id}`}
          currentUserId={currentUserId}
          partner={viewPartner}
          trade={current}
          initialReceive={"partner" in open ? open.receive : undefined}
          initialGive={"partner" in open ? open.give : undefined}
          onClose={() => setOpen(null)}
          onRespond={respond}
          competing={competing}
          stock={stock}
          onRelease={releaseItem}
          onSaved={(msg) => {
            showToast(msg);
            // neuer Trade aus einem Entwurf abgeschickt → Entwurf erledigt (nicht bei Smart Match)
            if ("partner" in open && !open.give && drafts[open.partner.id]) setDrafts(withDraft(drafts, open.partner.id, open.partner.name, [], new Date().toISOString()));
            setOpen(null);
            setTab("deals");
            setBucket("partner");
            router.refresh();
          }}
        />
      )}
    </main>
  );
}

/** Kompakte Zeile: Partner, Stand, Karten und Werte – Tipp öffnet den Trade */
function TradeRow({
  trade,
  me,
  partner,
  rivals,
  onOpen,
}: {
  trade: Trade;
  me: string;
  partner: string;
  rivals: { requested: number; agreed: number };
  onOpen: () => void;
}) {
  const stage = tradeStage(trade, me);
  const get = trade.items.filter((i) => i.from_user_id !== me);
  const give = trade.items.filter((i) => i.from_user_id === me);
  const value = (l: typeof get) => l.reduce((s, i) => s + (i.price ?? 0) * i.quantity, 0);
  const count = (l: typeof get) => l.reduce((n, i) => n + i.quantity, 0);
  const changed = stage === "mine" && changeLines(trade.last_change, me).length > 0;
  const status = {
    new: "",
    mine: changed ? `${partner} hat geändert – du bist dran` : "Du bist dran",
    theirs: `Wartet auf ${partner}`,
    agreed: "Vereinbart – nach dem Tausch „Getauscht“ tippen",
    done: `Getauscht${trade.completed_at ? ` am ${formatDate(trade.completed_at)}` : ""}`,
    ended: trade.status === "declined" ? "Abgelehnt" : "Abgesagt",
  }[stage];
  const tone = stage === "mine" ? "text-amber-300" : stage === "agreed" ? "text-sky-300" : stage === "done" ? "text-emerald-300" : "text-zinc-400";
  const thumbs = trade.items.slice(0, 4);
  return (
    <button onClick={onOpen} className="surface w-full p-3 flex items-center gap-3 text-left hover:bg-white/[0.06]">
      <span className="flex shrink-0 -space-x-4" aria-hidden>
        {thumbs.map((i, idx) => (
          <span key={idx} className="relative w-9 h-[3.2rem] rounded-[4px] overflow-hidden bg-zinc-800 ring-2 ring-zinc-950">
            {i.image_url && <Image src={i.image_url} alt="" width={36} height={50} className="w-full h-full object-cover" />}
          </span>
        ))}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold truncate">{trade.name || `Trade mit ${partner}`}</span>
        <span className={`block text-xs ${tone}`}>{status}</span>
        <span className="block text-xs text-zinc-400">
          bekommst {count(get)} · {formatEur(value(get))} – gibst {count(give)} · {formatEur(value(give))}
        </span>
        {rivals.agreed > 0 && (
          <span className="block text-xs text-rose-300">
            ⚠ {rivals.agreed} {rivals.agreed === 1 ? "Karte" : "Karten"}{" "}
            {trade.status === "accepted" ? "öfter vereinbart, als du sie hast" : "nicht mehr frei – schon anderweitig vereinbart"}
          </span>
        )}
        {rivals.requested > 0 && (
          <span className="block text-xs text-amber-300">
            ⇄ {rivals.requested} {rivals.requested === 1 ? "Karte wurde" : "Karten wurden"} auch von anderen angefragt
          </span>
        )}
      </span>
      <span className="text-zinc-500" aria-hidden>
        ›
      </span>
    </button>
  );
}

function NoFriendsText() {
  return (
    <p className="text-sm text-zinc-400">
      Du brauchst zuerst einen bestätigten Freund.{" "}
      <Link href="/friends" className="text-indigo-400 hover:underline">
        Freund hinzufügen
      </Link>
    </p>
  );
}

function NoFriends() {
  return (
    <div className="surface p-4">
      <NoFriendsText />
    </div>
  );
}

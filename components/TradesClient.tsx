"use client";

import { confirmDialog, showToast } from "@/lib/dialogs";
import { TRADE_BUCKETS, defaultBucket, groupTrades, type TradeBucket } from "@/lib/tradeGroups";
import { useEffect, useMemo, useState } from "react";
import { cardKey } from "@/lib/wishlistMatch";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { formatEur, formatDate } from "@/lib/format";
import Image from "next/image";
import { PageHeader } from "@/components/ui/PageHeader";
import { CardViewer, type ViewerCard } from "@/components/ui/CardViewer";
import { ownedFor, ownedText, type OwnIndex } from "@/lib/ownedMatch";
import { createClient } from "@/lib/supabase/client";
import { loadDeckUsageRows, usesByName, type DeckUse } from "@/lib/deckUsage";
import { DeckChips, DeckMark, usesShort } from "@/components/ui/DeckMark";
import { useMyCollection, type MyDecks } from "@/lib/useMyCollection";
import { basketCount, basketValue, loadDrafts, saveDrafts, withDraft, type TradeDrafts } from "@/lib/tradeBasket";
import { haptic } from "@/lib/haptics";
import { TradeEditor, type EditableTrade } from "@/components/TradeEditor";

type TradeItem = {
  name: string;
  image_url: string | null;
  foil: boolean;
  quantity: number;
  price: number | null;
  from_user_id: string;
  scryfall_id?: string | null;
  id?: string;
};

type TradeAction = "accept" | "complete" | "decline" | "delete";

type Trade = {
  id: string;
  status: "pending" | "accepted" | "completed" | "declined" | "cancelled";
  name?: string | null;
  awaiting_id?: string | null;
  note: string | null;
  created_at: string;
  resolved_at: string | null;
  completed_at?: string | null;
  proposer_id: string;
  partner_id: string;
  proposer_email: string;
  partner_email: string;
  i_am_proposer: boolean;
  items: TradeItem[];
  // Karten, die bei der Annahme abgelehnt wurden (nur Anzeige)
  declined_items?: TradeItem[];
};

const STATUS_LABEL: Record<string, string> = {
  pending: "Offen",
  accepted: "Vereinbart",
  completed: "Durchgeführt",
  declined: "Abgelehnt",
  cancelled: "Zurückgezogen",
};

const STATUS_STYLE: Record<string, string> = {
  pending: "bg-amber-900/40 text-amber-300 border-amber-800",
  accepted: "bg-sky-900/40 text-sky-300 border-sky-800",
  completed: "bg-emerald-900/40 text-emerald-300 border-emerald-800",
  declined: "bg-red-900/40 text-red-300 border-red-800",
  cancelled: "bg-zinc-800 text-zinc-400 border-zinc-700",
};

export function TradesClient({
  currentUserId,
  trades,
  friends,
}: {
  currentUserId: string;
  trades: Trade[];
  friends: Array<{ id: string; email: string }>;
}) {
  const router = useRouter();
  // eigene Sammlung: zeigt bei Karten, die man bekommt, ob man sie schon hat
  const mine = useMyCollection();
  // Deck-Belegung der Partner offener Trades (nur bei geteilter Sammlung
  // sichtbar): zeigt, ob eine Karte, die man bekommt, dort im Deck steckt.
  const [partnerUses, setPartnerUses] = useState<Record<string, Record<string, DeckUse[]>>>({});
  useEffect(() => {
    const active = trades.filter((t) => t.status === "pending" || t.status === "accepted");
    const names = new Map<string, Set<string>>();
    for (const t of active) {
      const other = t.proposer_id === currentUserId ? t.partner_id : t.proposer_id;
      const set = names.get(other) ?? new Set<string>();
      for (const i of t.items) if (i.from_user_id === other) set.add(i.name);
      names.set(other, set);
    }
    if (!names.size) return;
    const sb = createClient();
    let cancelled = false;
    void Promise.all(
      Array.from(names, async ([id, n]) => [id, n.size ? usesByName(await loadDeckUsageRows(sb, id), n) : {}] as const),
    ).then((list) => {
      if (!cancelled) setPartnerUses(Object.fromEntries(list));
    });
    return () => {
      cancelled = true;
    };
  }, [trades, currentUserId]);
  const [message, setMessage] = useState<string | null>(null);
  const groups = useMemo(() => groupTrades(trades, currentUserId), [trades, currentUserId]);
  const [bucket, setBucket] = useState<TradeBucket>(() => defaultBucket(groups));
  // Trade-Editor: neu anlegen ("new") oder bestehenden Trade bearbeiten
  const [editor, setEditor] = useState<"new" | EditableTrade | null>(null);
  const friendList = friends.map((f) => ({ id: f.id, name: f.email.split("@")[0] }));

  async function respond(id: string, action: TradeAction, extra: { itemIds?: string[]; itemId?: string } = {}) {
    const res = await fetch(`/api/trades/${id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...extra }),
    });
    const data = await res.json();
    if (!res.ok) {
      haptic("error");
      setMessage(`Fehler: ${data.error}`);
      return;
    }
    haptic(action === "accept" || action === "complete" ? "success" : "tap");
    if (action === "delete") showToast("Trade gelöscht");
    else if (action === "accept") {
      showToast("Trade angenommen – jetzt unter „Vereinbart“");
      setBucket("agreed");
    } else if (action === "complete") {
      showToast("Trade durchgeführt – Karten umgebucht");
      setBucket("done");
    } else if (action === "decline") showToast("Trade abgesagt");
    router.refresh();
  }

  return (
    <main className="page max-w-3xl">
      <PageHeader title="Trades" subtitle="Karten mit Freunden tauschen" />
      <TradeDraftList />

      {/* Neuer Trade */}
      <div className="surface p-4 space-y-2">
        {friends.length === 0 ? (
          <p className="text-sm text-zinc-400">
            Du brauchst zuerst einen bestätigten Freund.{" "}
            <Link href="/friends" className="text-indigo-400 hover:underline">
              Freund hinzufügen
            </Link>
          </p>
        ) : (
          <button onClick={() => setEditor("new")} className="w-full flex items-center gap-3 text-left font-medium">
            <span className="grid place-items-center w-8 h-8 rounded-full bg-gradient-to-br from-indigo-400 to-indigo-600 shadow-glow text-lg leading-none" aria-hidden>
              +
            </span>
            <span className="flex-1">Neuen Trade erstellen</span>
            <span className="text-zinc-500" aria-hidden>›</span>
          </button>
        )}
        {message && <p className="text-sm text-zinc-300">{message}</p>}
      </div>
      {editor && (
        <TradeEditor
          currentUserId={currentUserId}
          friends={friendList}
          trade={editor === "new" ? undefined : editor}
          onClose={() => setEditor(null)}
          onSaved={(msg) => {
            setEditor(null);
            setMessage(msg);
            setBucket("partner");
            router.refresh();
          }}
        />
      )}

      {/* Trades nach Status */}
      <section className="space-y-3" aria-label="Deine Trades">
        {trades.length === 0 ? (
          <p className="text-zinc-500 text-sm">Noch keine Trades.</p>
        ) : (
          <>
            <div className="-mx-4 px-4 flex gap-2 overflow-x-auto no-scrollbar" role="tablist" aria-label="Trades nach Status">
              {TRADE_BUCKETS.map((b) => {
                const n = groups[b.key].length;
                const on = bucket === b.key;
                return (
                  <button
                    key={b.key}
                    type="button"
                    role="tab"
                    aria-selected={on}
                    onClick={() => setBucket(b.key)}
                    className={`chip ${on ? "chip-active" : ""}`}
                  >
                    {b.label}
                    <span
                      className={`tabular-nums ${
                        b.key === "me" && n > 0 ? "rounded-full bg-rose-500 px-1.5 text-[11px] font-bold text-white" : "text-zinc-500"
                      }`}
                    >
                      {n}
                    </span>
                  </button>
                );
              })}
            </div>
            {groups[bucket].length === 0 ? (
              <p className="surface p-4 text-sm text-zinc-400">{TRADE_BUCKETS.find((b) => b.key === bucket)?.empty}</p>
            ) : (
              <div className="space-y-4" role="tabpanel">
                {groups[bucket].map((trade) => (
                  <TradeCard
                    key={trade.id}
                    trade={trade}
                    currentUserId={currentUserId}
                    onRespond={respond}
                    onEdit={(t) => setEditor(t)}
                    own={mine.own}
                    myDecks={mine.myDecks}
                    partnerUses={partnerUses[trade.proposer_id === currentUserId ? trade.partner_id : trade.proposer_id]}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </section>
    </main>
  );
}

function TradeCard({
  trade,
  currentUserId,
  onRespond,
  onEdit,
  own,
  myDecks,
  partnerUses,
}: {
  trade: Trade;
  currentUserId: string;
  onRespond: (id: string, action: TradeAction, extra?: { itemIds?: string[]; itemId?: string }) => void;
  onEdit: (t: EditableTrade) => void;
  own: OwnIndex | null;
  myDecks: MyDecks | null;
  /** Deck-Belegung des Partners nach cardKey (nur bei geteilter Sammlung) */
  partnerUses?: Record<string, DeckUse[]>;
}) {
  const myItems = trade.items.filter((i) => i.from_user_id === currentUserId);
  const theirItems = trade.items.filter((i) => i.from_user_id !== currentUserId);
  // Offener Trade: Anfragender kann einzelne Karten entfernen, der Partner
  // wählt, welche Karten er annimmt (anfangs alle).
  const pending = trade.status === "pending";
  // Wer zustimmen muss: anfangs der Partner, nach einem Gegenangebot die andere Seite
  const awaiting = trade.awaiting_id ?? trade.partner_id;
  const myTurn = pending && awaiting === currentUserId;
  const canPick = myTurn && trade.items.every((i) => i.id);
  const [picked, setPicked] = useState<Set<string>>(() => new Set(trade.items.map((i) => i.id ?? "")));
  const isPicked = (i: TradeItem) => !canPick || picked.has(i.id ?? "");
  const togglePick = (i: TradeItem) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(i.id!)) n.delete(i.id!);
      else n.add(i.id!);
      return n;
    });
  const pickedCount = trade.items.filter(isPicked).length;
  // Kartendetail: antippen zeigt Bild, Set und Nummer zum Raussuchen
  const [viewing, setViewing] = useState<number | null>(null);
  const ordered = [...myItems, ...theirItems];
  const viewerCards: ViewerCard[] = ordered.map((i, idx) => ({
    key: `${idx}-${i.scryfall_id ?? i.name}`,
    name: i.name,
    image_url: i.image_url,
    foil: i.foil,
    quantity: i.quantity,
    price_eur: i.foil ? null : i.price,
    price_eur_foil: i.foil ? i.price : null,
    scryfall_id: i.scryfall_id ?? null,
  }));
  // In welchen meiner Decks / Side Decks / Testdecks steckt eine Karte? (Name/Vorderseite)
  const myUses = (name: string): DeckUse[] => myDecks?.byName[cardKey(name)] ?? [];
  const theirUses = (name: string): DeckUse[] => partnerUses?.[cardKey(name)] ?? [];
  const declined = trade.declined_items ?? [];
  const myDeclined = declined.filter((i) => i.from_user_id === currentUserId);
  const theirDeclined = declined.filter((i) => i.from_user_id !== currentUserId);
  const declinedRow = (i: TradeItem, idx: number) => (
    <li key={`d${idx}`} className="flex items-center gap-2.5 px-1 py-1 opacity-50" title="Bei der Annahme abgelehnt">
      <span className="relative shrink-0 w-8 h-11 rounded-[3px] overflow-hidden bg-zinc-800 grayscale">
        {i.image_url && <Image src={i.image_url} alt="" width={32} height={44} className="w-full h-full object-cover" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate line-through">
          {i.quantity}× {i.name}
          {i.foil ? " Foil" : ""}
        </span>
        <span className="block text-[11px] text-red-300">abgelehnt</span>
      </span>
      <span className="shrink-0 tabular-nums text-zinc-600 line-through">{formatEur(i.price)}</span>
    </li>
  );
  const itemRow = (i: TradeItem, idx: number) => (
    <li key={idx} className={`flex items-center gap-1 ${isPicked(i) ? "" : "opacity-45"}`}>
      {canPick && (
        <button
          onClick={() => togglePick(i)}
          role="checkbox"
          aria-checked={isPicked(i)}
          aria-label={`${i.name} ${isPicked(i) ? "nicht annehmen" : "annehmen"}`}
          className={`shrink-0 grid place-items-center w-6 h-6 rounded-md border text-sm ${isPicked(i) ? "bg-emerald-500 border-emerald-400 text-white" : "border-white/25"}`}
        >
          {isPicked(i) ? "✓" : ""}
        </button>
      )}
      <button
        onClick={() => setViewing(idx)}
        aria-label={`${i.name} ansehen`}
        className="min-w-0 flex-1 flex items-center gap-2.5 rounded-lg px-1 py-1 text-left hover:bg-white/5 active:bg-white/10"
      >
        <span className="relative shrink-0 w-8 h-11 rounded-[3px] overflow-hidden bg-zinc-800">
          {i.image_url && <Image src={i.image_url} alt="" width={32} height={44} className="w-full h-full object-cover" />}
          {i.foil && <span className="absolute inset-0 bg-gradient-to-tr from-fuchsia-500/30 via-transparent to-cyan-300/30" aria-hidden />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate">
          {i.quantity}× {i.name}
          {i.foil ? <span className="text-fuchsia-300"> Foil</span> : ""}
          {idx >= myItems.length && own && ownedFor(own, i).any > 0 && (
            <span className="ml-1.5 rounded bg-emerald-600/90 px-1 text-[10px] font-semibold text-white align-[1px]" title="Hast du schon">
              ✓ {ownedFor(own, i).any}
            </span>
          )}
          </span>
          {idx < myItems.length && myUses(i.name).length > 0 && (
            <span className="flex items-center gap-1 min-w-0 text-[11px] text-amber-300" title="Diese Karte steckt in deinem Deck – dort fehlt sie nach dem Tausch">
              <DeckMark uses={myUses(i.name)} prefix="Steckt in" />
              <span className="truncate">⚠ in {usesShort(myUses(i.name))}</span>
            </span>
          )}
          {idx >= myItems.length && theirUses(i.name).length > 0 && (
            <span className="flex items-center gap-1 min-w-0 text-[11px] text-rose-300" title="Steckt beim Partner im Deck">
              <DeckMark uses={theirUses(i.name)} prefix="Beim Partner in" friend />
              <span className="truncate">dort in {usesShort(theirUses(i.name))}</span>
            </span>
          )}
        </span>
        <span className={`shrink-0 tabular-nums ${isPicked(i) ? "text-zinc-500" : "text-zinc-600 line-through"}`}>{formatEur(i.price)}</span>
        <span className="shrink-0 text-zinc-600" aria-hidden>›</span>
      </button>
    </li>
  );

  const sum = (items: TradeItem[]) =>
    items.filter(isPicked).reduce((s, i) => s + (i.price ?? 0) * i.quantity, 0);

  const otherEmail = trade.i_am_proposer
    ? trade.partner_email
    : trade.proposer_email;

  // Annehmen darf nur der Partner eines offenen Trades
  const canAccept = myTurn;
  const canCancel = pending && !myTurn;
  const canEdit = trade.status === "pending" || trade.status === "accepted";
  const edit = () =>
    onEdit({
      id: trade.id,
      name: trade.name ?? null,
      note: trade.note,
      status: trade.status,
      otherId: trade.proposer_id === currentUserId ? trade.partner_id : trade.proposer_id,
      otherName: otherEmail.split("@")[0],
      items: trade.items,
      declined: trade.declined_items ?? [],
    });
  // Angenommen = vereinbart; beide können durchführen (Karten umbuchen) oder absagen
  const agreed = trade.status === "accepted";
  const [completing, setCompleting] = useState(false);
  async function complete() {
    const give = myItems.reduce((n, i) => n + i.quantity, 0);
    const get = theirItems.reduce((n, i) => n + i.quantity, 0);
    if (!(await confirmDialog({ title: "Trade jetzt durchführen?", message: `${give} Karte(n) werden aus deiner Sammlung entfernt und ${get} Karte(n) hinzugefügt – bei ${otherEmail.split("@")[0]} umgekehrt.\n\nNur tun, wenn ihr die Karten wirklich getauscht habt.`, confirmLabel: "Durchführen" }))) return;
    setCompleting(true);
    await onRespond(trade.id, "complete");
    setCompleting(false);
  }

  return (
    <div className="surface p-4 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          {trade.name && <p className="font-semibold truncate">{trade.name}</p>}
          <span className="block text-sm text-zinc-400 truncate">
            mit {otherEmail.split("@")[0]} · {formatDate(trade.created_at)}
          </span>
          {pending && (
            <span className={`block text-xs ${myTurn ? "text-amber-300" : "text-zinc-500"}`}>
              {myTurn ? "Du bist dran: annehmen, ablehnen oder ändern" : `Wartet auf ${otherEmail.split("@")[0]}`}
            </span>
          )}
        </div>
        <span
          className={`shrink-0 text-xs rounded-full px-2 py-0.5 border ${STATUS_STYLE[trade.status]}`}
        >
          {STATUS_LABEL[trade.status]}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
        <div className="min-w-0">
          <p className="text-emerald-400 mb-1">
            Du gibst · {formatEur(sum(myItems))}
          </p>
          <ul className="space-y-0.5 text-zinc-300">
            {myItems.map((i, idx) => itemRow(i, idx))}
            {myDeclined.map((i, idx) => declinedRow(i, idx))}
            {myItems.length === 0 && myDeclined.length === 0 && <li className="text-zinc-600">–</li>}
          </ul>
        </div>
        <div className="min-w-0">
          <p className="text-indigo-400 mb-1">
            Du bekommst · {formatEur(sum(theirItems))}
          </p>
          <ul className="space-y-0.5 text-zinc-300">
            {theirItems.map((i, idx) => itemRow(i, myItems.length + idx))}
            {theirDeclined.map((i, idx) => declinedRow(i, myDeclined.length + idx))}
            {theirItems.length === 0 && theirDeclined.length === 0 && <li className="text-zinc-600">–</li>}
          </ul>
        </div>
      </div>

      {trade.note && (
        <p className="text-sm text-zinc-500 italic">„{trade.note}“</p>
      )}

      {(() => {
        const diff = sum(theirItems) - sum(myItems);
        const fair = Math.abs(diff) < 1;
        return (
          <p className="text-xs">
            {fair ? (
              <span className="text-emerald-400">≈ ausgeglichener Tausch</span>
            ) : diff > 0 ? (
              <span className="text-emerald-400">
                +{formatEur(diff)} zu deinen Gunsten
              </span>
            ) : (
              <span className="text-amber-300">
                {formatEur(diff)} zu deinen Ungunsten
              </span>
            )}
          </p>
        );
      })()}

      {agreed && (
        <div className="rounded-xl border border-sky-400/25 bg-sky-500/[0.08] p-3 space-y-2">
          <p className="text-sm text-sky-100">
            Ihr seid euch einig. Die Karten liegen noch in euren Sammlungen – nach dem echten Tausch auf
            „Durchführen“ tippen, dann werden sie umgebucht.
          </p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <button
              onClick={() => void complete()}
              disabled={completing}
              className="bg-emerald-600 hover:bg-emerald-500 transition rounded-md px-3 py-1.5 text-sm font-medium disabled:opacity-40"
            >
              {completing ? "Buche um …" : "✓ Durchführen"}
            </button>
            <button
              onClick={async () => {
                if (await confirmDialog({ title: "Vereinbarten Trade absagen?", message: "Es werden keine Karten bewegt.", confirmLabel: "Absagen", danger: true })) onRespond(trade.id, "decline");
              }}
              className="text-red-400 hover:underline text-sm"
            >
              Absagen
            </button>
          </div>
        </div>
      )}
      {trade.status === "completed" && (
        <p className="text-xs text-emerald-300">
          ✓ Durchgeführt{trade.completed_at ? ` am ${formatDate(trade.completed_at)}` : ""} – die Karten sind in beiden Sammlungen umgebucht.
        </p>
      )}

      {(trade.status === "declined" || trade.status === "cancelled") && (
        <div className="pt-1">
          <button
            onClick={async () => {
              if (await confirmDialog({ title: `Trade${trade.name ? ` „${trade.name}“` : ""} löschen?`, message: "Er verschwindet aus deinem Verlauf.", confirmLabel: "Löschen", danger: true })) onRespond(trade.id, "delete");
            }}
            className="text-red-400 hover:underline text-sm"
          >
            🗑 Trade löschen
          </button>
        </div>
      )}
      {(canAccept || canCancel || canEdit) && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-1">
          {canAccept && (
            <button
              onClick={async () => {
                const partial = canPick && pickedCount < trade.items.length;
                if (partial && !(await confirmDialog({ title: `Nur ${pickedCount} von ${trade.items.length} Karten annehmen?`, message: "Die übrigen fallen aus dem Trade.", confirmLabel: "Annehmen" }))) return;
                onRespond(trade.id, "accept", partial ? { itemIds: trade.items.filter(isPicked).map((i) => i.id!) } : {});
              }}
              disabled={canPick && pickedCount === 0}
              className="bg-emerald-600 hover:bg-emerald-500 transition rounded-md px-3 py-1.5 text-sm font-medium disabled:opacity-40"
            >
              {canPick && pickedCount < trade.items.length ? `Annehmen (${pickedCount} von ${trade.items.length})` : "Annehmen"}
            </button>
          )}
          {pending && <button
            onClick={() => onRespond(trade.id, "decline")}
            className="text-red-400 hover:underline text-sm"
          >
            {canCancel ? "Zurückziehen" : "Ablehnen"}
          </button>}
          {canEdit && (
            <button onClick={edit} className="text-indigo-300 hover:underline text-sm">
              ✏️ Bearbeiten
            </button>
          )}
        </div>
      )}
      {canAccept && (
        <p className="text-xs text-zinc-500">Annehmen heißt: ihr seid euch einig. Umgebucht wird erst mit „Durchführen“ nach dem Tausch.</p>
      )}
      {viewing !== null && viewerCards[viewing] && (
        <CardViewer
          cards={viewerCards}
          index={viewing}
          onIndexChange={setViewing}
          onClose={() => setViewing(null)}
          info={(card) => {
            const idx = viewerCards.indexOf(card);
            const mine = idx >= 0 && idx < myItems.length;
            const have = !mine && own ? ownedFor(own, card) : null;
            const decks = myUses(card.name);
            const partner = !mine ? theirUses(card.name) : [];
            return (
              <>
                <p className={`rounded-xl px-3 py-2 text-sm border ${mine ? "bg-emerald-500/10 border-emerald-400/25 text-emerald-200" : "bg-indigo-500/10 border-indigo-400/25 text-indigo-200"}`}>
                  {mine ? "Du gibst" : `Du bekommst von ${otherEmail.split("@")[0]}`}: {card.quantity}×{card.foil ? " Foil" : ""}
                </p>
                {have && (
                  <p className={`rounded-xl px-3 py-2 text-sm border ${have.any ? "bg-emerald-500/10 border-emerald-400/25 text-emerald-200" : "bg-white/[0.04] border-white/10 text-zinc-400"}`}>
                    {have.any ? "✓ " : ""}{ownedText(have)}
                  </p>
                )}
                {decks.length ? (
                  <div
                    className={`rounded-xl px-3 py-2.5 space-y-1.5 border ${mine ? "bg-amber-500/10 border-amber-400/25" : "bg-indigo-500/10 border-indigo-400/20"}`}
                  >
                    <p className={`text-sm ${mine ? "text-amber-200" : "text-indigo-200"}`}>
                      {mine ? "⚠ Steckt in deinen Decks – dort fehlt sie nach dem Tausch" : "In deinen Decks"}
                    </p>
                    <DeckChips uses={decks} link />
                  </div>
                ) : null}
                {partner.length ? (
                  <div className="rounded-xl bg-rose-500/10 border border-rose-400/20 px-3 py-2.5 space-y-1.5">
                    <p className="text-sm text-rose-200">Bei {otherEmail.split("@")[0]} im Deck verbaut</p>
                    <DeckChips uses={partner} />
                  </div>
                ) : null}
              </>
            );
          }}
        />
      )}
    </div>
  );
}

/**
 * Angefangene Trades: Karten, die in „Geteilt“ für einen Trade angefragt,
 * aber noch nicht abgeschickt wurden (im Browser gemerkt).
 */
function TradeDraftList() {
  const [drafts, setDrafts] = useState<TradeDrafts>({});
  useEffect(() => setDrafts(loadDrafts()), []);
  const entries = Object.entries(drafts).sort((a, b) => b[1].updated.localeCompare(a[1].updated));
  if (!entries.length) return null;

  const discard = async (id: string) => {
    if (!(await confirmDialog({ title: `Angefangenen Trade mit ${drafts[id].name} verwerfen?`, confirmLabel: "Verwerfen", danger: true }))) return;
    const next = withDraft(drafts, id, drafts[id].name, [], new Date().toISOString());
    saveDrafts(next);
    setDrafts(next);
  };

  return (
    <section className="space-y-2" aria-labelledby="drafts-title">
      <h2 id="drafts-title" className="font-medium text-zinc-300">Noch nicht abgeschickt</h2>
      {entries.map(([id, d]) => {
        const n = basketCount(d.basket);
        return (
          <div key={id} className="surface p-3 flex items-center gap-3 ring-1 ring-inset ring-amber-400/30">
            <span className="text-xl" aria-hidden>🔁</span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold truncate">Trade mit {d.name}</p>
              <p className="text-xs text-zinc-400 truncate">
                {n} {n === 1 ? "Karte" : "Karten"} · {formatEur(basketValue(d.basket))} · {d.basket.map((b) => b.card.name).join(", ")}
              </p>
            </div>
            <button onClick={() => discard(id)} aria-label={`Trade mit ${d.name} verwerfen`} className="shrink-0 w-9 h-9 rounded-full bg-white/5 text-zinc-400 hover:text-white">
              ✕
            </button>
            <Link href={`/shared?trade=${encodeURIComponent(id)}`} className="btn-primary shrink-0 h-9 px-3 text-sm">
              Weiter ›
            </Link>
          </div>
        );
      })}
    </section>
  );
}

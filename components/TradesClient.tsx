"use client";

import { actionSheet, showToast } from "@/lib/dialogs";
import { TRADE_BUCKETS, defaultBucket, groupTrades, type TradeBucket } from "@/lib/tradeGroups";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { formatEur, formatDate } from "@/lib/format";
import { PageHeader } from "@/components/ui/PageHeader";
import { basketCount, basketValue, loadDrafts, saveDrafts, withDraft, type TradeDrafts } from "@/lib/tradeBasket";
import { confirmDialog } from "@/lib/dialogs";
import { haptic } from "@/lib/haptics";
import { changeLines, tradeStage } from "@/lib/tradeView";
import { TradeView, type TradeRecord } from "@/components/TradeView";

type Trade = TradeRecord & {
  resolved_at: string | null;
  proposer_email: string;
  partner_email: string;
  i_am_proposer: boolean;
};

type TradeAction = "accept" | "complete" | "decline" | "delete";

const short = (email: string) => email.split("@")[0];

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
  const groups = useMemo(() => groupTrades(trades, currentUserId), [trades, currentUserId]);
  const [bucket, setBucket] = useState<TradeBucket>(() => defaultBucket(groups));
  // Offene Ansicht: bestehender Trade (id) oder neuer Trade mit einem Freund
  const [open, setOpen] = useState<{ id: string } | { partner: { id: string; name: string } } | null>(null);
  const friendList = friends.map((f) => ({ id: f.id, name: short(f.email) }));
  const partnerOf = (t: Trade) => ({
    id: t.proposer_id === currentUserId ? t.partner_id : t.proposer_id,
    name: short(t.proposer_id === currentUserId ? t.partner_email : t.proposer_email),
  });

  // Link aus einer Mitteilung o. Ä.: /trades?open=<id>
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("open");
    if (id && trades.some((t) => t.id === id)) setOpen({ id });
  }, [trades]);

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
    } else if (action === "complete") {
      showToast("Getauscht – Karten umgebucht");
      setBucket("done");
    } else if (action === "decline") showToast("Trade beendet");
    router.refresh();
    return true;
  }

  async function startNew() {
    if (friendList.length === 1) return setOpen({ partner: friendList[0] });
    const i = await actionSheet({ title: "Trade mit wem?", actions: friendList.map((f) => ({ label: f.name })) });
    if (i !== null && friendList[i]) setOpen({ partner: friendList[i] });
  }

  const current = open && "id" in open ? trades.find((t) => t.id === open.id) ?? null : null;
  const viewPartner = open ? ("partner" in open ? open.partner : current ? partnerOf(current) : null) : null;

  return (
    <main className="page max-w-3xl">
      <PageHeader title="Trades" subtitle="Karten mit Freunden tauschen" />
      <TradeDraftList />

      {/* Neuer Trade */}
      <div className="surface p-4">
        {friends.length === 0 ? (
          <p className="text-sm text-zinc-400">
            Du brauchst zuerst einen bestätigten Freund.{" "}
            <Link href="/friends" className="text-indigo-400 hover:underline">
              Freund hinzufügen
            </Link>
          </p>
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
                    <TradeRow trade={t} me={currentUserId} partner={partnerOf(t).name} onOpen={() => setOpen({ id: t.id })} />
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </section>

      {open && viewPartner && (open && "partner" in open ? true : !!current) && (
        <TradeView
          key={current ? `${current.id}-${current.rounds ?? 1}-${current.status}` : `new-${viewPartner.id}`}
          currentUserId={currentUserId}
          partner={viewPartner}
          trade={current}
          onClose={() => setOpen(null)}
          onRespond={respond}
          onSaved={(msg) => {
            showToast(msg);
            setOpen(null);
            setBucket("partner");
            router.refresh();
          }}
        />
      )}
    </main>
  );
}

/** Kompakte Zeile: Partner, Stand, Karten und Werte – Tipp öffnet den Trade */
function TradeRow({ trade, me, partner, onOpen }: { trade: Trade; me: string; partner: string; onOpen: () => void }) {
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
      </span>
      <span className="text-zinc-500" aria-hidden>
        ›
      </span>
    </button>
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
      <h2 id="drafts-title" className="font-medium text-zinc-300">
        Noch nicht abgeschickt
      </h2>
      {entries.map(([id, d]) => {
        const n = basketCount(d.basket);
        return (
          <div key={id} className="surface p-3 flex items-center gap-3 ring-1 ring-inset ring-amber-400/30">
            <span className="text-xl" aria-hidden>
              🔁
            </span>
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

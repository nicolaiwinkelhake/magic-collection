"use client";

import { useEffect, useState, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { formatEur } from "@/lib/format";
import { genitive } from "@/lib/tradeView";
import { useWishlistNames, wishKey } from "@/lib/useWishlistNames";
import { TradeCardPicker, loadTradeCollection, type PickableCard } from "@/components/TradeCardPicker";
import { CardViewer, type ViewerCard } from "@/components/ui/CardViewer";
import {
  addToBasket,
  basketCount,
  basketPayload,
  basketValue,
  setBasketQty,
  type Basket,
  type BasketCard,
} from "@/lib/tradeBasket";
import { haptic } from "@/lib/haptics";

// Trade direkt aus der geteilten Sammlung zusammenstellen: links, was man
// vom Freund bekommt (aus seiner Sammlung ausgewählt), rechts, was man aus
// der eigenen Sammlung dafür gibt – mit Wertbilanz und Notiz. Karten kommen
// wie in „Trades“ über die volle Auswahl (Suche, Filter, Wünsche oben) dazu.

export function TradeComposer({
  partner,
  receive,
  onReceiveChange,
  onClose,
  onSent,
}: {
  partner: { id: string; name: string };
  receive: Basket;
  onReceiveChange: (b: Basket) => void;
  onClose: () => void;
  onSent: () => void;
}) {
  const [give, setGive] = useState<Basket>([]);
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [picker, setPicker] = useState<"give" | "receive" | null>(null);
  const [viewing, setViewing] = useState<number | null>(null);

  // Sammlungen erst laden, wenn man die Auswahl öffnet
  const [mine, setMine] = useState<PickableCard[] | null>(null);
  const [theirs, setTheirs] = useState<PickableCard[] | null>(null);
  const [mineErr, setMineErr] = useState(false);
  const [theirsErr, setTheirsErr] = useState(false);
  const wish = useWishlistNames(picker === "receive" || theirs !== null);
  function openPicker(side: "give" | "receive") {
    setPicker(side);
    if (side === "give" && !mine && !mineErr) loadTradeCollection(null, partner.id).then(setMine).catch(() => setMineErr(true));
    if (side === "receive" && !theirs && !theirsErr) loadTradeCollection(partner.id, partner.id).then(setTheirs).catch(() => setTheirsErr(true));
  }

  // Escape schließt (nicht während des Sendens oder über Auswahl/Ansicht)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !sending && !picker && viewing === null && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sending, picker, viewing, onClose]);

  const both = [...receive, ...give];
  const viewerCards: ViewerCard[] = both.map((b) => ({
    key: b.card.id,
    name: b.card.name,
    image_url: b.card.image_url,
    foil: b.card.foil,
    quantity: b.qty,
    set_code: b.card.set_code,
    price_eur: b.card.price_eur,
    price_eur_foil: b.card.price_eur_foil,
    scryfall_id: (b.card as Partial<PickableCard>).scryfall_id ?? null,
  }));
  const view = (id: string) => setViewing(both.findIndex((b) => b.card.id === id));

  const getValue = basketValue(receive);
  const giveValue = basketValue(give);
  const diff = Math.round((getValue - giveValue) * 100) / 100;

  async function send() {
    setSending(true);
    setError(null);
    const res = await fetch("/api/trades", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        partnerId: partner.id,
        receiveCards: basketPayload(receive),
        giveCards: basketPayload(give),
        note,
      }),
    }).catch(() => null);
    const data = await res?.json().catch(() => null);
    setSending(false);
    if (!res?.ok) {
      haptic("error");
      setError(data?.error ?? "Trade konnte nicht gesendet werden.");
      return;
    }
    haptic("success");
    setSent(true);
    onSent();
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/75" role="dialog" aria-modal="true" aria-label={`Trade mit ${partner.name}`} onClick={() => !sending && onClose()}>
      <div
        className="w-full sm:max-w-2xl max-h-[92dvh] flex flex-col rounded-t-[2rem] sm:rounded-3xl bg-zinc-900 border border-white/10 pb-[env(safe-area-inset-bottom)] animate-[sheet_280ms_cubic-bezier(.2,.8,.2,1)] sm:animate-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 pt-2.5 pb-3 border-b border-white/[0.06]">
          <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-white/15 sm:hidden" aria-hidden />
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-lg font-semibold truncate">Trade mit {partner.name}</h2>
              <p className="text-xs text-zinc-500">Dein Freund bestätigt den Tausch in „Trades“.</p>
            </div>
            <button onClick={onClose} disabled={sending} aria-label="Schließen" className="icon-btn w-9 h-9 shrink-0">
              ✕
            </button>
          </div>
        </div>

        {sent ? (
          <div className="p-6 text-center space-y-4">
            <div className="mx-auto grid place-items-center w-14 h-14 rounded-full bg-emerald-500/20 text-2xl">✓</div>
            <div>
              <p className="text-lg font-semibold">Trade an {partner.name} geschickt</p>
              <p className="text-sm text-zinc-400">Nimmt {partner.name} an, seid ihr euch einig – umgebucht wird nach dem Tausch mit „Durchführen“.</p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2 justify-center">
              <Link href="/trades" className="btn-primary">
                Zu den Trades
              </Link>
              <button onClick={onClose} className="btn-secondary">
                Weiter stöbern
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="overflow-y-auto px-4 py-4 space-y-5">
              {/* Du bekommst */}
              <section className="space-y-2">
                <h3 className="flex items-baseline justify-between text-sm font-semibold">
                  <span className="text-indigo-300">Du bekommst</span>
                  <span className="text-xs font-normal text-zinc-400 tabular-nums">
                    {basketCount(receive)} {basketCount(receive) === 1 ? "Karte" : "Karten"} · {formatEur(getValue)}
                  </span>
                </h3>
                {receive.length > 0 && (
                  <ul className="surface divide-y divide-white/5 overflow-hidden">
                    {receive.map((b) => (
                      <Row key={b.card.id} item={b} onView={() => view(b.card.id)} onQty={(q) => onReceiveChange(setBasketQty(receive, b.card.id, q))} />
                    ))}
                  </ul>
                )}
                <AddButton onClick={() => openPicker("receive")}>+ Aus {genitive(partner.name)} Sammlung</AddButton>
              </section>

              {/* Du gibst */}
              <section className="space-y-2">
                <h3 className="flex items-baseline justify-between text-sm font-semibold">
                  <span className="text-emerald-300">Du gibst dafür</span>
                  <span className="text-xs font-normal text-zinc-400 tabular-nums">
                    {basketCount(give)} {basketCount(give) === 1 ? "Karte" : "Karten"} · {formatEur(giveValue)}
                  </span>
                </h3>
                {give.length > 0 && (
                  <ul className="surface divide-y divide-white/5 overflow-hidden">
                    {give.map((b) => (
                      <Row key={b.card.id} item={b} onView={() => view(b.card.id)} onQty={(q) => setGive((g) => setBasketQty(g, b.card.id, q))} />
                    ))}
                  </ul>
                )}
                <AddButton onClick={() => openPicker("give")}>+ Aus deiner Sammlung</AddButton>
              </section>

              <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Notiz an deinen Freund (optional)" maxLength={500} className="input" />
            </div>

            {/* Bilanz + Senden */}
            <div className="border-t border-white/[0.06] px-4 pt-3 pb-4 space-y-3">
              <div className="flex items-center justify-between text-sm">
                <span className="text-zinc-400">Wertbilanz für dich</span>
                <span className={`font-semibold tabular-nums ${diff > 0 ? "text-emerald-400" : diff < 0 ? "text-amber-300" : "text-zinc-200"}`}>
                  {diff > 0 ? "+" : ""}
                  {formatEur(diff)}
                </span>
              </div>
              {error && <p className="text-sm text-red-400">{error}</p>}
              <button onClick={() => void send()} disabled={sending || (!receive.length && !give.length)} className="btn-primary w-full">
                {sending ? "Sende …" : `Trade an ${partner.name} vorschlagen`}
              </button>
            </div>
          </>
        )}
      </div>

      {picker && (
        <TradeCardPicker
          title={picker === "give" ? "Was gibst du?" : `Aus ${genitive(partner.name)} Sammlung`}
          hint={picker === "give" ? "Nur Karten aus deiner Sammlung" : `Nur Karten, die ${partner.name} wirklich hat – deine Wünsche oben`}
          cards={picker === "give" ? mine : theirs}
          failed={picker === "give" ? mineErr : theirsErr}
          basket={picker === "give" ? give : receive}
          owner={picker === "give" ? null : partner.name}
          wanted={picker === "give" ? noWish : (c) => !!wish?.has(wishKey(c.name))}
          wantedLabel="★ Auf deiner Wunschliste"
          onAdd={(c) => (picker === "give" ? setGive((b) => addToBasket(b, [c])) : onReceiveChange(addToBasket(receive, [c])))}
          onRemove={(c) => {
            const less = (b: Basket) => setBasketQty(b, c.id, (b.find((x) => x.card.id === c.id)?.qty ?? 0) - 1);
            if (picker === "give") setGive(less);
            else onReceiveChange(less(receive));
          }}
          onClose={() => setPicker(null)}
        />
      )}
      {viewing !== null && viewerCards[viewing] && (
        <CardViewer cards={viewerCards} index={viewing} onIndexChange={setViewing} onClose={() => setViewing(null)} />
      )}
    </div>
  );
}

const noWish = () => false;

function AddButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="btn w-full border border-dashed border-white/20 text-zinc-200 font-medium hover:bg-white/5">
      <span className="min-w-0 truncate">{children}</span>
    </button>
  );
}

export function Thumb({ card }: { card: BasketCard }) {
  return (
    <span className="relative shrink-0 w-9 h-[3.2rem] rounded-[4px] overflow-hidden bg-zinc-800">
      {card.image_url && <Image src={card.image_url} alt="" width={36} height={50} className="w-full h-full object-cover" />}
      {card.foil && <span className="absolute inset-0 bg-gradient-to-tr from-fuchsia-500/30 via-transparent to-cyan-300/30" aria-hidden />}
    </span>
  );
}

export function Row({ item, onQty, onView }: { item: Basket[number]; onQty: (q: number) => void; onView?: () => void }) {
  const { card, qty } = item;
  const unit = (card.foil ? card.price_eur_foil ?? card.price_eur : card.price_eur) ?? null;
  return (
    <li className="flex items-center gap-3 pr-3">
      <button type="button" onClick={onView} disabled={!onView} aria-label={`${card.name} ansehen`} className="min-w-0 flex-1 flex items-center gap-3 pl-3 py-2 text-left hover:bg-white/5 disabled:hover:bg-transparent">
        <Thumb card={card} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{card.name}</span>
          <span className="block text-xs text-zinc-500">
            <span className="uppercase">{card.set_code}</span>
            {card.foil && <span className="text-fuchsia-300"> · Foil</span>} · {unit != null ? formatEur(unit) : "–"}
          </span>
        </span>
      </button>
      <span className="flex items-center gap-1 rounded-full bg-black/30 p-1 shrink-0">
        <button onClick={() => onQty(qty - 1)} aria-label={qty === 1 ? `${card.name} entfernen` : `${card.name} weniger`} className="hit relative grid place-items-center w-7 h-7 rounded-full bg-white/10 text-sm">
          {qty === 1 ? "✕" : "−"}
        </button>
        <span className="w-6 text-center text-sm tabular-nums" aria-label="Anzahl">
          {qty}
        </span>
        <button
          onClick={() => onQty(qty + 1)}
          disabled={qty >= card.quantity}
          aria-label={`${card.name} mehr`}
          className="hit relative grid place-items-center w-7 h-7 rounded-full bg-white/10 text-sm disabled:opacity-30"
        >
          +
        </button>
      </span>
    </li>
  );
}

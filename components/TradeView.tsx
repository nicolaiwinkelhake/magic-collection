"use client";

// Ein Trade an einem Ort: anlegen, verhandeln, vereinbaren, durchführen.
// Statusleiste (Entwurf → Verhandlung → Vereinbart → Getauscht), was die
// andere Seite zuletzt geändert hat, Bilanz und beide Kartenlisten. Bis zur
// Vereinbarung können beide Seiten Karten entfernen und hinzufügen – nur aus
// echten Sammlungen; danach muss die andere Seite den neuen Stand annehmen.
import { useCardViewer } from "@/components/ui/useCardViewer";
import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { formatDate, formatEur } from "@/lib/format";
import { confirmDialog } from "@/lib/dialogs";
import { haptic } from "@/lib/haptics";
import { addToBasket, basketPayload, basketValue, setBasketQty, type Basket } from "@/lib/tradeBasket";
import { buildOwnIndex, ownedFor } from "@/lib/ownedMatch";
import { useWishlistNames, wishKey } from "@/lib/useWishlistNames";
import {
  TRADE_STEPS,
  availability,
  balance,
  canEditStage,
  changeLines,
  genitive,
  isFresh,
  removedByOther,
  stepIndex,
  tradeStage,
  type ChangeItem,
  type LastChange,
  type TradeStage,
} from "@/lib/tradeView";
import { TONE_CLS, TradeCardPicker, loadTradeCollection as loadCollection, type PickableCard } from "@/components/TradeCardPicker";
import { CardViewer, type ViewerCard } from "@/components/ui/CardViewer";
import { competingFor, shortage, stockFor, type Competing, type PrintStock } from "@/lib/tradeMarks";

export type TradeItem = {
  id?: string;
  name: string;
  image_url: string | null;
  foil: boolean;
  quantity: number;
  price: number | null;
  from_user_id: string;
  scryfall_id?: string | null;
};

export type TradeRecord = {
  id: string;
  status: "pending" | "accepted" | "completed" | "declined" | "cancelled";
  name?: string | null;
  note: string | null;
  created_at: string;
  completed_at?: string | null;
  proposer_id: string;
  partner_id: string;
  awaiting_id?: string | null;
  items: TradeItem[];
  declined_items?: TradeItem[];
  last_change?: LastChange | null;
  rounds?: number | null;
};

type Action = "accept" | "complete" | "decline" | "delete";

export function TradeView({
  currentUserId,
  partner,
  trade,
  initialReceive,
  initialGive,
  onClose,
  onRespond,
  onSaved,
  competing,
  stock,
  onRelease,
}: {
  /** Bestand vs. alle Vereinbarungen je Druck meiner Karten */
  stock?: Map<string, PrintStock>;
  /** überbuchte eigene Karte aus diesem vereinbarten Trade nehmen */
  onRelease?: (tradeId: string, itemId: string, name: string, partnerName: string) => Promise<boolean>;
  /** Für den Besitzer: andere offene/vereinbarte Trades mit denselben Karten von mir */
  competing?: Map<string, Competing>;
  currentUserId: string;
  partner: { id: string; name: string };
  /** null = neuer Trade */
  trade: TradeRecord | null;
  initialReceive?: Basket;
  /** Vorbefüllung für einen neuen Trade (z. B. aus Smart Match) */
  initialGive?: Basket;
  onClose: () => void;
  onRespond: (id: string, action: Action) => Promise<boolean>;
  onSaved: (msg: string) => void;
}) {
  const me = currentUserId;
  const p = partner.name;
  const stage: TradeStage = tradeStage(trade, me);
  const editable = canEditStage(stage);
  const items = useMemo(() => trade?.items ?? [], [trade]);
  const change = trade?.last_change ?? null;

  // vorgemerkte Änderungen (erst mit „senden“ wirksam)
  const [removed, setRemoved] = useState<Set<string>>(new Set());
  const [give, setGive] = useState<Basket>(initialGive ?? []);
  const [receive, setReceive] = useState<Basket>(initialReceive ?? []);
  const [name, setName] = useState(trade?.name ?? "");
  const [note, setNote] = useState(trade?.note ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [picker, setPicker] = useState<"give" | "receive" | null>(null);
  const [viewing, setViewing] = useState<number | null>(null);
  const zoom = useCardViewer();

  // Sammlungen: für Auswahl, Deck-Warnungen, „Hast du schon“ und Wiederherstellen
  const live = stage !== "done" && stage !== "ended";
  const [mine, setMine] = useState<PickableCard[] | null>(null);
  const [theirs, setTheirs] = useState<PickableCard[] | null>(null);
  const [mineErr, setMineErr] = useState(false);
  const [theirsErr, setTheirsErr] = useState(false);
  useEffect(() => {
    if (!live) return;
    let alive = true;
    loadCollection(null, partner.id).then((c) => alive && setMine(c)).catch(() => alive && setMineErr(true));
    loadCollection(partner.id, partner.id).then((c) => alive && setTheirs(c)).catch(() => alive && setTheirsErr(true));
    return () => {
      alive = false;
    };
  }, [live, partner.id]);
  const wish = useWishlistNames(live);
  const own = useMemo(() => (mine ? buildOwnIndex(mine) : null), [mine]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && !picker && viewing === null && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, picker, viewing, onClose]);

  const entryFor = (i: { scryfall_id?: string | null; foil?: boolean | null; from_user_id: string }) =>
    (i.from_user_id === me ? mine : theirs)?.find((c) => c.scryfall_id === i.scryfall_id && !!c.foil === !!i.foil) ?? null;
  const wished = (n: string) => !!wish?.has(wishKey(n));

  const kept = items.filter((i) => !(i.id && removed.has(i.id)));
  const sum = (mineSide: boolean) =>
    kept.filter((i) => (i.from_user_id === me) === mineSide).reduce((s, i) => s + (i.price ?? 0) * i.quantity, 0) +
    basketValue(mineSide ? give : receive);
  const getSum = sum(false);
  const giveSum = sum(true);
  const bal = balance(getSum, giveSum);

  const cardsChanged = removed.size > 0 || give.length > 0 || receive.length > 0;
  const metaChanged = (name.trim() || "") !== (trade?.name ?? "") || (note.trim() || "") !== (trade?.note ?? "");
  const dirty = stage === "new" ? cardsChanged : cardsChanged || metaChanged;
  const remaining = kept.length + give.length + receive.length;

  // Partner hat zuletzt entfernt → wieder hinzufügen (aus der Sammlung)
  const restore = (r: ChangeItem) => {
    const e = entryFor(r);
    if (!e) return;
    (r.from_user_id === me ? setGive : setReceive)((b) => addToBasket(b, [e]));
  };
  const staged = [
    ...give.map((b) => ({ scryfall_id: (b.card as PickableCard).scryfall_id, foil: b.card.foil, from_user_id: me })),
    ...receive.map((b) => ({ scryfall_id: (b.card as PickableCard).scryfall_id, foil: b.card.foil, from_user_id: partner.id })),
  ];
  const partnerRemoved = editable ? removedByOther(change, me, [...kept, ...staged]) : [];

  async function send() {
    setBusy(true);
    setError(null);
    const payload = { name, note, giveCards: basketPayload(give), receiveCards: basketPayload(receive) };
    const res = await fetch(trade ? `/api/trades/${trade.id}` : "/api/trades", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(trade ? { action: "edit", removeItemIds: Array.from(removed), ...payload } : { partnerId: partner.id, ...payload }),
    }).catch(() => null);
    const data = await res?.json().catch(() => null);
    setBusy(false);
    if (!res?.ok) {
      haptic("error");
      setError(data?.error ?? "Das hat nicht geklappt – bitte erneut versuchen.");
      return;
    }
    haptic("success");
    onSaved(!trade ? `Trade an ${p} gesendet` : data?.changed ? `Gesendet – jetzt ist ${p} dran` : "Gespeichert");
  }

  async function act(action: Action, ask?: { title: string; message?: string; confirmLabel: string; danger?: boolean }) {
    if (!trade) return;
    if (ask && !(await confirmDialog(ask))) return;
    setBusy(true);
    await onRespond(trade.id, action);
    setBusy(false);
  }

  const reset = () => {
    setRemoved(new Set());
    setGive([]);
    setReceive([]);
    setName(trade?.name ?? "");
    setNote(trade?.note ?? "");
  };

  // --- Kopf + Banner
  const title = trade?.name ? trade.name : `Trade mit ${p}`;
  const lines = editable && !dirty ? changeLines(change, me) : [];
  const rounds = trade?.rounds ?? 1;
  const sub = trade
    ? `mit ${p} · seit ${formatDate(trade.created_at)}${rounds > 1 ? ` · ${rounds} Runden` : ""}`
    : `mit ${p} · noch nicht gesendet`;
  const banner: { title: string; text: string; cls: string } = dirty && stage !== "new"
    ? {
        title: "Deine Änderungen – noch nicht gesendet",
        text: cardsChanged ? `Nach dem Senden muss ${p} den neuen Stand annehmen.` : "Name und Notiz ändern nichts an den Karten.",
        cls: "border-indigo-400/40 bg-indigo-500/[0.08]",
      }
    : {
        new: { title: "Entwurf – nur du siehst ihn", text: `Stell zusammen, was du bekommst und was du gibst, und sende den Trade an ${p}.`, cls: "border-white/10 bg-white/[0.04]" },
        mine: {
          title: lines.length ? `${p} hat geändert – du bist dran` : `${p} wartet auf deine Antwort`,
          text: "Vereinbaren, selbst etwas ändern oder ablehnen.",
          cls: "border-amber-400/45 bg-amber-500/[0.08]",
        },
        theirs: { title: `Wartet auf ${p}`, text: `Bis zur Vereinbarung könnt ihr beide ändern. Nach einer Änderung muss ${p} den neuen Stand annehmen.`, cls: "border-indigo-400/40 bg-indigo-500/[0.08]" },
        agreed: {
          title: "Vereinbart",
          text: "Ändern geht nicht mehr. Nach dem echten Tausch auf „Getauscht“ tippen – dann werden die Karten in beiden Sammlungen umgebucht.",
          cls: "border-sky-400/40 bg-sky-500/[0.08]",
        },
        done: { title: "Getauscht", text: `${trade?.completed_at ? `Am ${formatDate(trade.completed_at)} umgebucht` : "Umgebucht"} – die Karten liegen jetzt in der jeweils anderen Sammlung.`, cls: "border-emerald-400/40 bg-emerald-500/[0.08]" },
        ended: { title: trade?.status === "declined" ? "Abgelehnt" : "Abgesagt", text: "Dieser Trade ist beendet. Es wurden keine Karten bewegt.", cls: "border-white/10 bg-white/[0.04]" },
      }[stage];

  // --- Kartenlisten
  const viewerCards: ViewerCard[] = items.map((i, idx) => ({
    key: `${idx}-${i.scryfall_id ?? i.name}`,
    name: i.name,
    image_url: i.image_url,
    foil: i.foil,
    quantity: i.quantity,
    price_eur: i.foil ? null : i.price,
    price_eur_foil: i.foil ? i.price : null,
    scryfall_id: i.scryfall_id ?? null,
  }));
  // neu hinzugefügte Karten (noch nicht gesendet) hinten anhängen
  const newCards = [...receive, ...give];
  for (const b of newCards) {
    viewerCards.push({
      key: `new-${b.card.id}`,
      name: b.card.name,
      image_url: b.card.image_url,
      foil: b.card.foil,
      quantity: b.qty,
      price_eur: b.card.price_eur,
      price_eur_foil: b.card.price_eur_foil,
      scryfall_id: (b.card as PickableCard).scryfall_id ?? null,
    });
  }
  const viewNew = (id: string) => setViewing(items.length + newCards.findIndex((b) => b.card.id === id));

  const side = (mineSide: boolean) => {
    const list = items.filter((i) => (i.from_user_id === me) === mineSide);
    const basket = mineSide ? give : receive;
    const setBasket = mineSide ? setGive : setReceive;
    const declined = (trade?.declined_items ?? []).filter((i) => (i.from_user_id === me) === mineSide);
    const gone = partnerRemoved.filter((r) => (r.from_user_id === me) === mineSide);
    // Entfernte und abgelehnte Karten: eigene Liste für die Großansicht
    const crossedOut = [
      ...gone.map((r, i) => ({ key: `g${i}`, name: r.name, image_url: r.image_url ?? null, foil: !!r.foil })),
      ...declined.map((r, i) => ({ key: `d${i}`, name: r.name, image_url: r.image_url, foil: r.foil })),
    ];
    const count = list.filter((i) => !(i.id && removed.has(i.id))).reduce((n, i) => n + i.quantity, 0) + basket.reduce((n, b) => n + b.qty, 0);
    const why = (n: string) => (!mineSide && wished(n) ? "★ Auf deiner Wunschliste" : null);
    const avail = (i: { scryfall_id?: string | null; foil?: boolean | null; from_user_id: string }) => {
      const e = entryFor(i);
      return e ? availability(e, mineSide ? null : p) : null;
    };
    const have = (i: { name: string; scryfall_id?: string | null }) => (!mineSide && own ? ownedFor(own, i).any : 0);
    // Meine Karte steckt auch in anderen Trades: mehrfach angefragt oder schon vergeben
    const rival = (i: { scryfall_id?: string | null; foil?: boolean | null }) => (mineSide && competing ? competingFor(competing, i) : undefined);
    return (
      <section className="surface p-3 space-y-1" aria-label={mineSide ? "Du gibst" : "Du bekommst"}>
        <h3 className="flex items-baseline justify-between gap-2 px-1 text-sm font-semibold">
          <span className={mineSide ? "text-amber-300" : "text-indigo-300"}>{mineSide ? "Du gibst" : `Du bekommst von ${p}`}</span>
          <span className="shrink-0 text-xs font-normal text-zinc-400 tabular-nums">
            {count} {count === 1 ? "Karte" : "Karten"} · {formatEur(mineSide ? giveSum : getSum)}
          </span>
        </h3>
        <ul className="divide-y divide-white/5">
          {list.map((i) => {
            const off = !!i.id && removed.has(i.id);
            const fresh = isFresh(i, change, me);
            const a = avail(i);
            const h = have(i);
            const w = why(i.name);
            const r = stage !== "done" && stage !== "ended" ? rival(i) : undefined;
            // echter Engpass: mehr vereinbart, als ich habe (bzw. für einen offenen Trade nichts mehr frei)
            const short = mineSide && trade && stock && r ? shortage(stockFor(stock, i), trade.status, i.quantity) : null;
            const canRelease = !!short && trade?.status === "accepted" && !!i.id && !!onRelease;
            return (
              <li key={i.id ?? i.name} className={`flex items-center gap-2 py-1.5 ${off ? "opacity-60" : ""}`}>
                <button
                  type="button"
                  onClick={() => setViewing(items.indexOf(i))}
                  aria-label={`${i.name} ansehen`}
                  className="min-w-0 flex-1 flex items-center gap-3 rounded-lg px-1 py-1 text-left hover:bg-white/5"
                >
                  <Thumb url={i.image_url} foil={i.foil} />
                  <span className="min-w-0 flex-1">
                    <span className={`block text-sm font-medium ${off ? "line-through" : ""}`}>
                      {i.quantity > 1 && `${i.quantity}× `}
                      {i.name}
                      {fresh && !off && <span className="ml-1.5 whitespace-nowrap rounded-full bg-emerald-500/15 px-1.5 text-[11px] font-semibold text-emerald-300">neu</span>}
                    </span>
                    <span className="block text-xs tabular-nums text-zinc-300">
                      {formatEur((i.price ?? 0) * i.quantity)}
                      {i.foil && <span className="text-fuchsia-300"> · Foil</span>}
                    </span>
                    {off ? (
                      <span className="block text-xs text-rose-300">wird entfernt</span>
                    ) : (
                      <>
                        {w && <span className="block text-xs text-zinc-200">{w}</span>}
                        {a && <span className={`block text-xs ${TONE_CLS[a.tone]}`}>{a.text}</span>}
                        {h > 0 && <span className="block text-xs text-emerald-300">Du hast sie schon {h}×</span>}
                        {short && (
                          <span className="block text-xs font-medium text-rose-300">
                            ⚠ Du hast {short.owned}×, vereinbart {short.bound}×
                            {trade?.status === "accepted" ? " – überbucht" : " – nicht mehr frei"}
                          </span>
                        )}
                        {r?.agreed.length ? (
                          <span className={`block text-xs ${short || !stock ? "text-rose-300" : "text-zinc-400"}`}>
                            {short || !stock ? "⚠ " : ""}Auch mit {r.agreed.join(", ")} vereinbart
                          </span>
                        ) : null}
                        {r?.requested.length ? <span className="block text-xs text-amber-300">⇄ Auch angefragt von {r.requested.join(", ")}</span> : null}
                        {r?.ours.map((o) => (
                          <span
                            key={o.label}
                            className={`block text-xs ${o.agreed ? (short || !stock ? "text-rose-300" : "text-zinc-400") : "text-amber-300"}`}
                          >
                            {o.agreed ? (short || !stock ? "⚠ " : "") : "⇄ "}Steckt auch in eurem {o.agreed ? "vereinbarten" : "offenen"} Trade {o.label}
                          </span>
                        ))}
                      </>
                    )}
                  </span>
                </button>
                {canRelease && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      await onRelease!(trade!.id, i.id!, i.name, p);
                      setBusy(false);
                    }}
                    className="shrink-0 rounded-lg bg-rose-500/15 px-2 py-1.5 text-xs font-medium text-rose-200 ring-1 ring-inset ring-rose-400/40 hover:bg-rose-500/25"
                  >
                    Heraus&shy;nehmen
                  </button>
                )}
                {editable && i.id && (
                  <button
                    type="button"
                    onClick={() =>
                      setRemoved((s) => {
                        const n = new Set(s);
                        if (n.has(i.id!)) n.delete(i.id!);
                        else n.add(i.id!);
                        return n;
                      })
                    }
                    aria-label={off ? `${i.name} doch behalten` : `${i.name} entfernen`}
                    className="icon-btn shrink-0"
                  >
                    {off ? "↺" : "✕"}
                  </button>
                )}
              </li>
            );
          })}
          {basket.map((b) => {
            const unit = (b.card.foil ? b.card.price_eur_foil ?? b.card.price_eur : b.card.price_eur ?? b.card.price_eur_foil) ?? 0;
            const a = availability(b.card as PickableCard, mineSide ? null : p);
            const w = why(b.card.name);
            return (
              <li key={b.card.id} className="flex items-start gap-3 px-1 py-2">
                <button type="button" onClick={() => viewNew(b.card.id)} aria-label={`${b.card.name} ansehen`} className="flex shrink-0 rounded-[4px]">
                  <Thumb url={b.card.image_url} foil={b.card.foil} />
                </button>
                <span className="min-w-0 flex-1">
                  <button type="button" onClick={() => viewNew(b.card.id)} className="block text-left text-sm font-medium hover:underline">
                    {b.card.name}
                    <span className="ml-1.5 whitespace-nowrap rounded-full bg-indigo-500/20 px-1.5 text-[11px] font-semibold text-indigo-200">von dir neu</span>
                  </button>
                  {w && <span className="block text-xs text-zinc-200">{w}</span>}
                  <span className={`block text-xs ${TONE_CLS[a.tone]}`}>{a.text}</span>
                  <span className="mt-1 flex items-center justify-between gap-2">
                    <span className="text-xs tabular-nums text-zinc-300">
                      {formatEur(unit * b.qty)}
                      {b.card.foil && <span className="text-fuchsia-300"> · Foil</span>}
                    </span>
                    <span className="flex shrink-0 items-center gap-1 rounded-full bg-black/30 p-1">
                      <button
                        onClick={() => setBasket((x) => setBasketQty(x, b.card.id, b.qty - 1))}
                        aria-label={b.qty === 1 ? `${b.card.name} entfernen` : `${b.card.name} weniger`}
                        className="hit relative grid place-items-center w-8 h-8 rounded-full bg-white/10 text-sm"
                      >
                        {b.qty === 1 ? "✕" : "−"}
                      </button>
                      <span className="w-5 text-center text-sm tabular-nums" aria-label="Anzahl">
                        {b.qty}
                      </span>
                      <button
                        onClick={() => setBasket((x) => setBasketQty(x, b.card.id, b.qty + 1))}
                        disabled={b.qty >= b.card.quantity}
                        aria-label={`${b.card.name} mehr`}
                        className="hit relative grid place-items-center w-8 h-8 rounded-full bg-white/10 text-sm disabled:opacity-30"
                      >
                        +
                      </button>
                    </span>
                  </span>
                </span>
              </li>
            );
          })}
          {gone.map((r, idx) => {
            const can = !!entryFor(r);
            return (
              <li key={`g${idx}`} className="flex items-center gap-2 py-1.5 opacity-75">
                <button type="button" onClick={() => zoom.open(crossedOut, `g${idx}`)} aria-label={`${r.name} ansehen`} className="min-w-0 flex-1 flex items-center gap-3 px-1 py-1 text-left">
                  <Thumb url={r.image_url ?? null} foil={!!r.foil} gray />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm line-through">
                      {(r.quantity ?? 1) > 1 && `${r.quantity}× `}
                      {r.name}
                    </span>
                    <span className="block text-xs text-zinc-400">von {p} entfernt</span>
                  </span>
                </button>
                {can && (
                  <button type="button" onClick={() => restore(r)} aria-label={`${r.name} wieder hinzufügen`} className="icon-btn shrink-0">
                    ↺
                  </button>
                )}
              </li>
            );
          })}
          {declined.map((i, idx) => (
            <li key={`d${idx}`} className="opacity-60">
              <button type="button" onClick={() => zoom.open(crossedOut, `d${idx}`)} aria-label={`${i.name} ansehen`} className="flex w-full items-center gap-3 px-1 py-2 text-left">
              <Thumb url={i.image_url} foil={i.foil} gray />
              <span className="min-w-0 flex-1">
                <span className="block text-sm line-through">
                  {i.quantity > 1 && `${i.quantity}× `}
                  {i.name}
                </span>
                <span className="block text-xs text-zinc-400">bei der Annahme abgelehnt</span>
              </span>
              </button>
            </li>
          ))}
          {list.length === 0 && basket.length === 0 && gone.length === 0 && <li className="px-1 py-2 text-sm text-zinc-400">Noch nichts.</li>}
        </ul>
        {editable && (
          <button
            type="button"
            onClick={() => setPicker(mineSide ? "give" : "receive")}
            className="btn w-full mt-1 border border-dashed border-white/20 text-zinc-200 font-medium hover:bg-white/5"
          >
            {mineSide ? "+ Aus deiner Sammlung" : `+ Aus ${genitive(p)} Sammlung`}
          </button>
        )}
      </section>
    );
  };

  // --- Fußleiste
  type Btn = { label: string; run: () => void; primary?: boolean; disabled?: boolean };
  const sendLabel = stage === "new" ? `An ${p} senden` : !cardsChanged ? "Speichern" : stage === "mine" ? "Gegenangebot senden" : "Änderung senden";
  const buttons: Btn[] =
    stage === "new"
      ? [
          { label: "Abbrechen", run: onClose },
          { label: busy ? "Sende …" : sendLabel, run: () => void send(), primary: true, disabled: busy || remaining === 0 },
        ]
      : dirty && editable
        ? [
            { label: "Verwerfen", run: reset },
            { label: busy ? "Sende …" : sendLabel, run: () => void send(), primary: true, disabled: busy || remaining === 0 },
          ]
        : stage === "mine"
          ? [
              { label: "Ablehnen", run: () => void act("decline", { title: "Trade ablehnen?", message: "Er ist dann beendet, es werden keine Karten bewegt.", confirmLabel: "Ablehnen", danger: true }) },
              { label: "So vereinbaren", run: () => void act("accept"), primary: true, disabled: busy },
            ]
          : stage === "theirs"
            ? [{ label: "Zurückziehen", run: () => void act("decline", { title: "Trade zurückziehen?", message: `${p} sieht ihn dann als zurückgezogen.`, confirmLabel: "Zurückziehen", danger: true }) }]
            : stage === "agreed"
              ? [
                  { label: "Absagen", run: () => void act("decline", { title: "Vereinbarten Trade absagen?", message: "Es werden keine Karten bewegt.", confirmLabel: "Absagen", danger: true }) },
                  {
                    label: busy ? "Buche um …" : "Getauscht ✓",
                    primary: true,
                    disabled: busy,
                    run: () =>
                      void act("complete", {
                        title: "Habt ihr getauscht?",
                        message: `Deine ${items.filter((i) => i.from_user_id === me).reduce((n, i) => n + i.quantity, 0)} Karte(n) gehen aus deiner Sammlung an ${p}, ${items.filter((i) => i.from_user_id !== me).reduce((n, i) => n + i.quantity, 0)} Karte(n) kommen zu dir.\n\nNur tun, wenn ihr die Karten wirklich getauscht habt.`,
                        confirmLabel: "Umbuchen",
                      }),
                  },
                ]
              : stage === "ended"
                ? [{ label: "Trade löschen", run: () => void act("delete", { title: "Trade löschen?", message: "Er verschwindet aus deiner Liste.", confirmLabel: "Löschen", danger: true }) }]
                : [];

  const step = stepIndex(stage);

  return (
    <div className="fixed inset-0 z-[70] flex flex-col bg-zinc-950" role="dialog" aria-modal="true" aria-label={title}>
      <div className="flex items-center gap-3 px-4 pt-[max(env(safe-area-inset-top),0.75rem)] pb-3 border-b border-white/[0.06]">
        <button onClick={onClose} disabled={busy} aria-label="Zurück zu den Trades" className="icon-btn w-9 h-9 shrink-0">
          ←
        </button>
        <div className="min-w-0">
          <h2 className="text-lg font-semibold leading-tight">{title}</h2>
          <p className="text-xs text-zinc-400">{sub}</p>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-2xl px-4 py-4 space-y-4">
          <ol className="flex gap-1" aria-label="Stand des Trades">
            {TRADE_STEPS.map((s, i) => (
              <li key={s} className="flex-1 min-w-0 text-center text-[11px] leading-tight" aria-current={i === step ? "step" : undefined}>
                <span className={`block h-1 rounded-full mb-1.5 ${i <= step ? "bg-indigo-500" : "bg-white/10"}`} aria-hidden />
                <span className={i === step ? "font-semibold text-white" : i < step ? "text-zinc-300" : "text-zinc-400"}>{s}</span>
              </li>
            ))}
          </ol>

          <section className={`rounded-2xl border px-3.5 py-3 space-y-1 ${banner.cls}`} aria-live="polite">
            <p className="text-sm font-semibold">{banner.title}</p>
            {lines.map((l, idx) => (
              <p key={idx} className={`text-sm ${l.kind === "add" ? "text-emerald-300" : "text-rose-300"}`}>
                {l.text}
              </p>
            ))}
            <p className="text-xs text-zinc-300">{banner.text}</p>
            {trade?.note && !editable && <p className="text-xs italic text-zinc-300">„{trade.note}“</p>}
          </section>

          <div className="space-y-1.5">
            <div className="flex justify-between gap-2 text-sm">
              <span>
                Du bekommst <b className="tabular-nums">{formatEur(getSum)}</b>
              </span>
              <span>
                Du gibst <b className="tabular-nums">{formatEur(giveSum)}</b>
              </span>
            </div>
            <div className="flex h-2 overflow-hidden rounded-full bg-white/10" aria-hidden>
              {getSum + giveSum > 0 && (
                <>
                  <span className="bg-indigo-500" style={{ width: `${bal.getPct}%` }} />
                  <span className="flex-1 bg-amber-500" />
                </>
              )}
            </div>
            <p className={`text-xs ${bal.fair ? "text-emerald-300" : bal.diff > 0 ? "text-emerald-300" : "text-amber-300"}`}>
              {bal.fair ? "Ungefähr ausgeglichen" : bal.diff > 0 ? `+${formatEur(bal.diff)} zu deinen Gunsten` : `${formatEur(-bal.diff)} zu ${genitive(p)} Gunsten`}
            </p>
          </div>

          {side(false)}
          {side(true)}

          {editable && (
            <details className="surface px-3 py-2" open={stage === "new" ? undefined : metaChanged || undefined}>
              <summary className="cursor-pointer py-1.5 text-sm text-zinc-300">Name und Notiz</summary>
              <div className="space-y-2 pb-2 pt-1">
                <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="Name, z. B. Spieleabend Freitag" aria-label="Name des Trades" className="input" />
                <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder={`Notiz an ${p}`} aria-label="Notiz" className="input" />
              </div>
            </details>
          )}
          {error && <p className="text-sm text-red-400">{error}</p>}
        </div>
      </div>

      {buttons.length > 0 && (
        <div className="border-t border-white/[0.06] bg-zinc-900 px-4 pt-3 pb-[max(env(safe-area-inset-bottom),1rem)]">
          <div className="mx-auto flex max-w-2xl flex-col gap-2">
            {editable && <p className="text-center text-xs text-zinc-400">Bis zur Vereinbarung können beide ändern.</p>}
            <div className="flex gap-2">
              {buttons.map((b) => (
                <button key={b.label} onClick={b.run} disabled={b.disabled || busy} className={`${b.primary ? "btn-primary" : "btn-secondary"} flex-1 min-w-0 whitespace-normal leading-tight`}>
                  {b.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {picker && (
        <TradeCardPicker
          title={picker === "give" ? "Was gibst du?" : `Aus ${genitive(p)} Sammlung`}
          hint={picker === "give" ? "Nur Karten aus deiner Sammlung" : `Nur Karten, die ${p} wirklich hat – deine Wünsche oben`}
          cards={picker === "give" ? mine : theirs}
          failed={picker === "give" ? mineErr : theirsErr}
          basket={picker === "give" ? give : receive}
          owner={picker === "give" ? null : p}
          wanted={picker === "give" ? noWish : (c) => wished(c.name)}
          wantedLabel="★ Auf deiner Wunschliste"
          onAdd={(c) => (picker === "give" ? setGive : setReceive)((b) => addToBasket(b, [c]))}
          onRemove={(c) => (picker === "give" ? setGive : setReceive)((b) => setBasketQty(b, c.id, (b.find((x) => x.card.id === c.id)?.qty ?? 0) - 1))}
          onClose={() => setPicker(null)}
        />
      )}
      {zoom.viewer}
      {viewing !== null && viewerCards[viewing] && (
        <CardViewer cards={viewerCards} index={viewing} onIndexChange={setViewing} onClose={() => setViewing(null)} />
      )}
    </div>
  );
}

const noWish = () => false;

function Thumb({ url, foil, gray }: { url: string | null; foil: boolean; gray?: boolean }) {
  return (
    <span className={`relative shrink-0 w-9 h-[3.2rem] rounded-[4px] overflow-hidden bg-zinc-800 ${gray ? "grayscale" : ""}`}>
      {url && <Image src={url} alt="" width={36} height={50} className="w-full h-full object-cover" />}
      {foil && <span className="absolute inset-0 bg-gradient-to-tr from-fuchsia-500/30 via-transparent to-cyan-300/30" aria-hidden />}
    </span>
  );
}

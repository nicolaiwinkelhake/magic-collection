"use client";

// Trade anlegen oder bearbeiten (Trades-Seite): Name, Partner, Karten aus der
// eigenen Sammlung bzw. der geteilten Sammlung des Partners – oder per Name.
// Beim Bearbeiten lassen sich vorhandene Karten entfernen und neue hinzufügen;
// danach muss die andere Seite den neuen Stand annehmen (Gegenangebot).
import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { createClient } from "@/lib/supabase/client";
import { selectAll } from "@/lib/supabase/selectAll";
import { formatEur } from "@/lib/format";
import { addToBasket, basketPayload, basketValue, setBasketQty, type Basket, type BasketCard } from "@/lib/tradeBasket";
import { Row, Thumb } from "@/components/TradeComposer";
import { haptic } from "@/lib/haptics";
import { TradeCollectionBrowser, type BrowsableCard } from "@/components/TradeCollectionBrowser";
import { useWishlistNames } from "@/lib/useWishlistNames";

const COLS = "id, name, name_de, image_url, foil, quantity, price_eur, price_eur_foil, set_code, rarity, type_line, colors, color_identity, cmc, for_trade, created_at";

export type EditableTrade = {
  id: string;
  name: string | null;
  note: string | null;
  status: string;
  otherId: string;
  otherName: string;
  items: Array<{ id?: string; name: string; image_url: string | null; foil: boolean; quantity: number; price: number | null; from_user_id: string }>;
  // bei der Annahme abgelehnte Karten (Anzeige, per Tipp wieder in den Trade)
  declined?: Array<{ name: string; image_url: string | null; foil: boolean; quantity: number; price: number | null; from_user_id: string }>;
};

type Pickable = BrowsableCard;

export function TradeEditor({
  currentUserId,
  friends,
  trade,
  onClose,
  onSaved,
}: {
  currentUserId: string;
  /** Anlegen: Auswahl des Partners */
  friends: Array<{ id: string; name: string }>;
  /** Bearbeiten: bestehender Trade */
  trade?: EditableTrade;
  onClose: () => void;
  onSaved: (msg: string) => void;
}) {
  const supabase = useMemo(() => createClient(), []);
  const editing = !!trade;
  const [partnerId, setPartnerId] = useState(trade?.otherId ?? friends[0]?.id ?? "");
  const partnerName = trade?.otherName ?? friends.find((f) => f.id === partnerId)?.name ?? "Freund";
  const [name, setName] = useState(trade?.name ?? "");
  const [note, setNote] = useState(trade?.note ?? "");
  const [removed, setRemoved] = useState<Set<string>>(new Set());
  const [give, setGive] = useState<Basket>([]);
  const [receive, setReceive] = useState<Basket>([]);
  const [giveText, setGiveText] = useState("");
  const [receiveText, setReceiveText] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Sammlung durchstöbern: "mine" | "theirs" | null
  const [browsing, setBrowsing] = useState<"mine" | "theirs" | null>(null);
  // eigene Wunschliste für den Chip „★ Wunschliste“ in der Partner-Sammlung
  const wishlistNames = useWishlistNames(browsing === "theirs");

  // Sammlungen erst bei Bedarf laden
  const [mine, setMine] = useState<Pickable[] | null>(null);
  const [theirs, setTheirs] = useState<{ owner: string; cards: Pickable[] } | null>(null);
  const [mineErr, setMineErr] = useState(false);
  const [theirsErr, setTheirsErr] = useState(false);
  async function loadMine() {
    if (mine || mineErr) return;
    try {
      setMine(await selectAll<Pickable>(() => supabase.from("cards").select(COLS).order("name").order("id")));
    } catch {
      setMineErr(true);
    }
  }
  async function loadTheirs() {
    if (!partnerId || theirs?.owner === partnerId) return;
    try {
      const cards = await selectAll<Pickable>(() => supabase.rpc("shared_collection", { p_owner: partnerId }).order("name").order("id"));
      setTheirs({ owner: partnerId, cards });
      setTheirsErr(false);
    } catch {
      setTheirs({ owner: partnerId, cards: [] });
      setTheirsErr(true);
    }
  }
  // Partner gewechselt (nur beim Anlegen): Auswahl aus seiner Sammlung verwerfen
  useEffect(() => {
    setReceive([]);
    setTheirsErr(false);
  }, [partnerId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !saving && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [saving, onClose]);

  const existing = trade?.items ?? [];
  const keptValue = (mineSide: boolean) =>
    existing
      .filter((i) => (i.from_user_id === currentUserId) === mineSide && !(i.id && removed.has(i.id)))
      .reduce((s, i) => s + (i.price ?? 0) * i.quantity, 0);
  const getValue = keptValue(false) + basketValue(receive);
  const giveValue = keptValue(true) + basketValue(give);
  const diff = Math.round((getValue - giveValue) * 100) / 100;
  const hasAdds = give.length > 0 || receive.length > 0 || giveText.trim() !== "" || receiveText.trim() !== "";
  const cardsChanged = removed.size > 0 || hasAdds;
  const remaining = existing.filter((i) => !(i.id && removed.has(i.id))).length;
  const canSave = editing
    ? (cardsChanged || name !== (trade?.name ?? "") || note !== (trade?.note ?? "")) && (remaining > 0 || hasAdds)
    : !!partnerId && hasAdds;

  async function save() {
    setSaving(true);
    setError(null);
    const payload = {
      name,
      note,
      giveCards: basketPayload(give),
      receiveCards: basketPayload(receive),
      ...(editing ? { giveText, receiveText } : { give: giveText, receive: receiveText }),
    };
    const res = await fetch(editing ? `/api/trades/${trade!.id}` : "/api/trades", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(editing ? { action: "edit", removeItemIds: Array.from(removed), ...payload } : { partnerId, ...payload }),
    }).catch(() => null);
    const data = await res?.json().catch(() => null);
    setSaving(false);
    if (!res?.ok) {
      haptic("error");
      setError(data?.error ?? "Speichern hat nicht geklappt – bitte erneut versuchen.");
      return;
    }
    haptic("success");
    const nf: string[] = data?.notFound ?? [];
    const base = editing
      ? data?.changed
        ? `Trade geändert – ${partnerName} muss den neuen Stand annehmen.`
        : "Trade gespeichert."
      : `Trade an ${partnerName} geschickt.`;
    onSaved(nf.length ? `${base} Nicht gefunden: ${nf.join(", ")}` : base);
  }

  const side = (mineSide: boolean) => {
    const items = existing.filter((i) => (i.from_user_id === currentUserId) === mineSide);
    const declined = (trade?.declined ?? []).filter((i) => (i.from_user_id === currentUserId) === mineSide);
    const text = mineSide ? giveText : receiveText;
    const setText = mineSide ? setGiveText : setReceiveText;
    const lineFor = (i: { name: string; quantity: number; foil: boolean }) => `${i.quantity}x ${i.name}${i.foil ? " *F*" : ""}`;
    const readded = (i: { name: string; quantity: number; foil: boolean }) => text.split("\n").some((l) => l.trim() === lineFor(i));
    const basket = mineSide ? give : receive;
    const setBasket = mineSide ? setGive : setReceive;
    const count = items.filter((i) => !(i.id && removed.has(i.id))).reduce((n, i) => n + i.quantity, 0) + basket.reduce((n, b) => n + b.qty, 0);
    return (
      <section className="space-y-2">
        <h3 className="flex items-baseline justify-between gap-2 text-sm font-semibold">
          <span className={mineSide ? "text-emerald-300" : "text-indigo-300"}>{mineSide ? "Du gibst" : `Du bekommst von ${partnerName}`}</span>
          <span className="shrink-0 text-xs font-normal text-zinc-400 tabular-nums">
            {count} {count === 1 ? "Karte" : "Karten"} · {formatEur(mineSide ? giveValue : getValue)}
          </span>
        </h3>
        {(items.length > 0 || basket.length > 0) && (
          <ul className="surface divide-y divide-white/5 overflow-hidden">
            {items.map((i, idx) => {
              const off = !!i.id && removed.has(i.id);
              return (
                <li key={i.id ?? idx} className={`flex items-center gap-3 px-3 py-2 ${off ? "opacity-45" : ""}`}>
                  <span className="relative shrink-0 w-9 h-[3.2rem] rounded-[4px] overflow-hidden bg-zinc-800">
                    {i.image_url && <Image src={i.image_url} alt="" width={36} height={50} className="w-full h-full object-cover" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={`block truncate text-sm font-medium ${off ? "line-through" : ""}`}>
                      {i.quantity}× {i.name}
                    </span>
                    <span className="block text-xs text-zinc-500">
                      {i.foil && <span className="text-fuchsia-300">Foil · </span>}
                      {i.price != null ? formatEur(i.price) : "–"}
                      {off && <span className="text-red-300"> · wird entfernt</span>}
                    </span>
                  </span>
                  {i.id && (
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
                      aria-label={off ? `${i.name} behalten` : `${i.name} entfernen`}
                      className="hit relative shrink-0 grid place-items-center w-8 h-8 rounded-full bg-white/10 text-sm"
                    >
                      {off ? "↶" : "✕"}
                    </button>
                  )}
                </li>
              );
            })}
            {basket.map((b) => (
              <Row key={b.card.id} item={b} onQty={(q) => setBasket((x) => setBasketQty(x, b.card.id, q))} />
            ))}
          </ul>
        )}
        {declined.length > 0 && (
          <ul className="rounded-2xl border border-red-400/15 bg-red-500/[0.04] divide-y divide-white/5 overflow-hidden">
            {declined.map((i, idx) => {
              const back = readded(i);
              return (
                <li key={`d${idx}`} className="flex items-center gap-3 px-3 py-2">
                  <span className={`relative shrink-0 w-9 h-[3.2rem] rounded-[4px] overflow-hidden bg-zinc-800 ${back ? "" : "grayscale opacity-60"}`}>
                    {i.image_url && <Image src={i.image_url} alt="" width={36} height={50} className="w-full h-full object-cover" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={`block truncate text-sm ${back ? "font-medium" : "text-zinc-400 line-through"}`}>
                      {i.quantity}× {i.name}
                    </span>
                    <span className="block text-xs text-zinc-500">
                      {i.foil && <span className="text-fuchsia-300">Foil · </span>}
                      {i.price != null ? formatEur(i.price) : "–"}
                      {back ? <span className="text-emerald-300"> · kommt wieder rein</span> : <span className="text-red-300"> · abgelehnt</span>}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setText((t) =>
                        back
                          ? t.split("\n").filter((l) => l.trim() !== lineFor(i)).join("\n")
                          : [t.trim(), lineFor(i)].filter(Boolean).join("\n"),
                      )
                    }
                    aria-label={back ? `${i.name} doch nicht wieder anbieten` : `${i.name} wieder in den Trade nehmen`}
                    className="hit relative shrink-0 grid place-items-center w-8 h-8 rounded-full bg-white/10 text-sm"
                  >
                    {back ? "↶" : "+"}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <CardSearch
          placeholder={mineSide ? "Eigene Karte suchen …" : `Karte von ${partnerName} suchen …`}
          cards={mineSide ? mine : theirs?.owner === partnerId ? theirs.cards : null}
          failed={mineSide ? mineErr : theirsErr}
          emptyHint={mineSide ? "Keine passende Karte in deiner Sammlung." : `${partnerName} teilt keine passende Karte mit dir – unten per Name hinzufügen.`}
          onFocus={() => void (mineSide ? loadMine() : loadTheirs())}
          onPick={(c) => setBasket((x) => addToBasket(x, [c]))}
        />
        <button
          type="button"
          onClick={() => {
            void (mineSide ? loadMine() : loadTheirs());
            setBrowsing(mineSide ? "mine" : "theirs");
          }}
          disabled={!mineSide && !partnerId}
          className="btn-secondary w-full h-10 text-sm"
        >
          {mineSide ? "Deine Sammlung durchstöbern" : `Sammlung von ${partnerName} durchstöbern`}
        </button>
        <details className="text-sm">
          <summary className="cursor-pointer text-xs text-zinc-400">Per Name hinzufügen (eine Karte pro Zeile)</summary>
          <textarea
            value={mineSide ? giveText : receiveText}
            onChange={(e) => (mineSide ? setGiveText : setReceiveText)(e.target.value)}
            rows={3}
            placeholder={"1x Sol Ring\nArcane Signet *F*"}
            className="input mt-2 font-mono text-sm"
          />
        </details>
      </section>
    );
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/75" role="dialog" aria-modal="true" aria-label={editing ? "Trade bearbeiten" : "Neuer Trade"} onClick={() => !saving && onClose()}>
      <div
        className="w-full sm:max-w-2xl max-h-[92dvh] flex flex-col rounded-t-[2rem] sm:rounded-3xl bg-zinc-900 border border-white/10 pb-[env(safe-area-inset-bottom)] animate-[sheet_280ms_cubic-bezier(.2,.8,.2,1)] sm:animate-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 pt-2.5 pb-3 border-b border-white/[0.06]">
          <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-white/15 sm:hidden" aria-hidden />
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-lg font-semibold truncate">{editing ? "Trade bearbeiten" : "Neuer Trade"}</h2>
              <p className="text-xs text-zinc-500">
                {editing ? `Kartenänderungen muss ${partnerName} danach neu annehmen.` : "Dein Freund bestätigt den Tausch in „Trades“."}
              </p>
            </div>
            <button onClick={onClose} disabled={saving} aria-label="Schließen" className="icon-btn w-9 h-9 shrink-0">
              ✕
            </button>
          </div>
        </div>

        <div className="overflow-y-auto px-4 py-4 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1 min-w-0">
              <span className="text-xs text-zinc-400">Name (optional)</span>
              <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="z. B. Spieleabend Freitag" className="input" />
            </label>
            {!editing && (
              <label className="space-y-1 min-w-0">
                <span className="text-xs text-zinc-400">Handelspartner</span>
                <select value={partnerId} onChange={(e) => setPartnerId(e.target.value)} className="input">
                  {friends.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          {side(false)}
          {side(true)}
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Notiz (optional)" maxLength={500} className="input" />
        </div>

        <div className="border-t border-white/[0.06] px-4 pt-3 pb-4 space-y-3">
          <div className="flex items-center justify-between text-sm">
            <span className="text-zinc-400">Wertbilanz für dich</span>
            <span className={`font-semibold tabular-nums ${diff > 0 ? "text-emerald-400" : diff < 0 ? "text-amber-300" : "text-zinc-200"}`}>
              {diff > 0 ? "+" : ""}
              {formatEur(diff)}
            </span>
          </div>
          {editing && trade?.status === "accepted" && cardsChanged && (
            <p className="text-xs text-amber-300">Der Trade war schon vereinbart – mit geänderten Karten ist er wieder offen.</p>
          )}
          {error && <p className="text-sm text-red-400">{error}</p>}
          <button onClick={() => void save()} disabled={saving || !canSave} className="btn-primary w-full">
            {saving ? "Speichere …" : editing ? "Änderungen speichern" : `Trade an ${partnerName} vorschlagen`}
          </button>
        </div>
      </div>
      {browsing && (
        <TradeCollectionBrowser
          title={browsing === "mine" ? "Deine Sammlung" : `Sammlung von ${partnerName}`}
          cards={browsing === "mine" ? mine : theirs?.owner === partnerId ? theirs.cards : null}
          failed={browsing === "mine" ? mineErr : theirsErr}
          basket={browsing === "mine" ? give : receive}
          onAdd={(c) => (browsing === "mine" ? setGive : setReceive)((x) => addToBasket(x, [c]))}
          onClose={() => setBrowsing(null)}
          wishlistNames={browsing === "theirs" ? wishlistNames : undefined}
        />
      )}
    </div>
  );
}

function CardSearch({
  placeholder,
  cards,
  failed,
  emptyHint,
  onFocus,
  onPick,
}: {
  placeholder: string;
  cards: Pickable[] | null;
  failed: boolean;
  emptyHint: string;
  onFocus: () => void;
  onPick: (c: Pickable) => void;
}) {
  const [q, setQ] = useState("");
  const results = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!cards || s.length < 2) return [];
    return cards.filter((c) => c.name.toLowerCase().includes(s) || c.name_de?.toLowerCase().includes(s)).slice(0, 8);
  }, [cards, q]);
  return (
    <div className="space-y-2">
      <input
        type="search"
        value={q}
        onFocus={onFocus}
        onChange={(e) => {
          onFocus();
          setQ(e.target.value);
        }}
        placeholder={placeholder}
        aria-label={placeholder}
        className="input"
      />
      {q.trim().length >= 2 && !cards && !failed && <p className="text-sm text-zinc-500">Lade Sammlung …</p>}
      {results.length > 0 && (
        <ul className="rounded-xl border border-white/10 divide-y divide-white/5 overflow-hidden">
          {results.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => {
                  onPick(c);
                  setQ("");
                }}
                className="w-full flex items-center gap-3 px-3 py-2 text-left hover:bg-white/5"
              >
                <Thumb card={c} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{c.name}</span>
                  <span className="block truncate text-xs text-zinc-500">
                    <span className="uppercase">{c.set_code}</span>
                    {c.foil && <span className="text-fuchsia-300"> · Foil</span>} · {c.quantity}× vorhanden
                  </span>
                </span>
                <span className="text-indigo-300 text-lg" aria-hidden>
                  +
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {q.trim().length >= 2 && (cards || failed) && results.length === 0 && <p className="text-sm text-zinc-500">{emptyHint}</p>}
    </div>
  );
}

// Trade-Markierungen (rein, getestet).
// 1) Für die geteilte Sammlung: Habe ich diese Karte bei genau diesem Freund
//    angefragt (Stempel ANGEFRAGT/VEREINBART/ABGELEHNT), ist das Exemplar schon
//    mit jemand anderem vereinbart (VERGEBEN) oder habe ich die Karte bei einem
//    anderen Freund angefragt (Chip „⇄ bei …“)? Angefragt/abgelehnt gilt je
//    Kartenname (Vorderseite) – die Karte will man ja nur einmal; „vergeben“
//    hängt am Druck (scryfall_id + Foil) und an der Menge.
// 2) Für den Besitzer: Steckt eine Karte, die ich geben soll, auch in anderen
//    offenen oder vereinbarten Trades?
import { formatDate } from "@/lib/format";
import { cardKey } from "@/lib/wishlistMatch";

export type MarkTradeItem = { name: string; from_user_id: string; scryfall_id?: string | null; foil?: boolean | null; quantity?: number | null };
export type MarkTradeRow = {
  id: string;
  name?: string | null;
  status: string;
  i_am_proposer: boolean;
  proposer_id: string;
  partner_id: string;
  proposer_email: string;
  partner_email: string;
  created_at: string;
  resolved_at: string | null;
  items: MarkTradeItem[] | null;
};
export type MarkDeclinedItem = { trade_id: string; name: string; from_user_id: string };
/** Aus trade_reserved(p_owner): in vereinbarten Trades gebundene Exemplare; mine = Trade, an dem ich beteiligt bin */
export type Reservation = { scryfall_id: string; foil: boolean; quantity: number; mine: boolean };

export type StampState = "agreed" | "taken" | "requested" | "declined";
export type CardTradeMark = {
  /** Stempel auf dem Bild (null = keiner) */
  stamp: StampState | null;
  /** Trade, auf den sich der Stempel bezieht (nicht bei „vergeben“) */
  tradeId?: string;
  /** Datum: angefragt (created_at) bzw. abgelehnt/vereinbart (resolved_at) */
  at?: string | null;
  /** bei anderen Freunden angefragt oder vereinbart (Namen) */
  elsewhere: string[];
  /** Exemplare, die ich noch anfragen kann (Bestand minus vereinbart) */
  free: number;
};

const short = (email: string | null | undefined) => (email ?? "").split("@")[0] || "Freund";
const otherOf = (t: MarkTradeRow) => (t.i_am_proposer ? { id: t.partner_id, name: short(t.partner_email) } : { id: t.proposer_id, name: short(t.proposer_email) });
const printKey = (scryfallId: string | null | undefined, foil: boolean | null | undefined) => `${scryfallId ?? ""}|${foil ? 1 : 0}`;
const ownerKey = (ownerId: string, name: string) => `${ownerId}|${cardKey(name)}`;
const open = (s: string) => s === "pending" || s === "accepted";

export type TradeMarkIndex = {
  byOwner: Map<string, { state: "agreed" | "requested" | "declined"; tradeId: string; at: string | null }>;
  /** cardKey → Besitzer (id → Name) mit offener Anfrage/Vereinbarung */
  byName: Map<string, Map<string, string>>;
};

/** Index aus meinen Trades (my_trades) und den beim Annehmen abgewählten Karten. */
export function buildTradeMarkIndex(trades: MarkTradeRow[], declinedItems: MarkDeclinedItem[]): TradeMarkIndex {
  const byOwner: TradeMarkIndex["byOwner"] = new Map();
  const byName: TradeMarkIndex["byName"] = new Map();
  // offen oder vereinbart: Karten, die die andere Seite mir geben soll
  for (const t of trades) {
    if (!open(t.status)) continue;
    const o = otherOf(t);
    for (const it of t.items ?? []) {
      if (it.from_user_id !== o.id) continue;
      const k = ownerKey(o.id, it.name);
      const prev = byOwner.get(k);
      const state = t.status === "accepted" ? "agreed" : "requested";
      if (!prev || prev.state === "declined" || (prev.state === "requested" && state === "agreed")) {
        byOwner.set(k, { state, tradeId: t.id, at: state === "agreed" ? t.resolved_at : t.created_at });
      }
      const n = cardKey(it.name);
      if (!byName.has(n)) byName.set(n, new Map());
      byName.get(n)!.set(o.id, o.name);
    }
  }
  // abgelehnt: nur meine Anfragen (wie die Wunschliste); erneut angefragt → nicht mehr abgelehnt
  const mine = new Map(trades.filter((t) => t.i_am_proposer).map((t) => [t.id, t]));
  const addDeclined = (name: string, t: MarkTradeRow) => {
    const k = ownerKey(t.partner_id, name);
    const prev = byOwner.get(k);
    if (prev && prev.state !== "declined") return;
    if (!prev || (t.resolved_at ?? "") > (prev.at ?? "")) byOwner.set(k, { state: "declined", tradeId: t.id, at: t.resolved_at });
  };
  for (const t of mine.values()) {
    if (t.status !== "declined") continue;
    for (const it of t.items ?? []) if (it.from_user_id === t.partner_id) addDeclined(it.name, t);
  }
  for (const d of declinedItems) {
    const t = mine.get(d.trade_id);
    if (t && d.from_user_id === t.partner_id) addDeclined(d.name, t);
  }
  return { byOwner, byName };
}

/** Freie Exemplare je Druck: Bestand minus in vereinbarten Trades gebunden (alle Einträge des Drucks zusammen). */
export function freeByPrint(cards: Array<{ scryfall_id?: string | null; foil: boolean; quantity: number }>, reserved: Reservation[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const c of cards) out.set(printKey(c.scryfall_id, c.foil), (out.get(printKey(c.scryfall_id, c.foil)) ?? 0) + c.quantity);
  for (const r of reserved) {
    const k = printKey(r.scryfall_id, r.foil);
    if (out.has(k)) out.set(k, Math.max(0, out.get(k)! - r.quantity));
  }
  return out;
}

/**
 * Markierung für einen Eintrag einer geteilten Sammlung.
 * `free` = freie Exemplare des Drucks beim Besitzer (aus freeByPrint), `takenByOthers` = ob dabei
 * Vereinbarungen mit anderen Personen (nicht mit mir) mitzählen.
 */
export function markFor(
  index: TradeMarkIndex,
  card: { user_id: string; name: string; scryfall_id?: string | null; foil: boolean; quantity: number },
  free: number | undefined,
  takenByOthers: boolean,
): CardTradeMark {
  const s = index.byOwner.get(ownerKey(card.user_id, card.name));
  const others = index.byName.get(cardKey(card.name));
  const elsewhere = others ? Array.from(others).filter(([id]) => id !== card.user_id).map(([, n]) => n) : [];
  const freeNow = Math.min(card.quantity, free ?? card.quantity);
  let stamp: StampState | null = s?.state ?? null;
  // Vergeben schlägt angefragt/abgelehnt – nur vereinbart (mit mir) bleibt stehen
  if (freeNow <= 0 && takenByOthers && stamp !== "agreed") stamp = "taken";
  return { stamp, tradeId: stamp === "taken" ? undefined : s?.tradeId, at: stamp === "taken" ? undefined : s?.at, elsewhere, free: freeNow };
}

/** Karte gilt als „schon gekümmert“ (Filter „Angefragte ausblenden“). */
export function isHandled(m: CardTradeMark | undefined): boolean {
  return !!m && (m.stamp === "requested" || m.stamp === "agreed" || m.stamp === "taken" || m.elsewhere.length > 0);
}

export const STAMP_LABEL: Record<StampState, string> = {
  requested: "Angefragt",
  agreed: "Vereinbart",
  declined: "Abgelehnt",
  taken: "Vergeben",
};

/** Text für Kartendetail und Listenansicht */
export function markText(m: CardTradeMark, owner: string, fmtDate: (iso: string) => string): string | null {
  const when = m.at ? ` am ${fmtDate(m.at)}` : "";
  const main =
    m.stamp === "requested"
      ? `Angefragt bei ${owner}${m.at ? ` seit ${fmtDate(m.at)}` : ""}`
      : m.stamp === "agreed"
        ? `Mit ${owner} vereinbart${when}`
        : m.stamp === "declined"
          ? `Abgelehnt von ${owner}${when}`
          : m.stamp === "taken"
            ? `Schon mit jemand anderem vereinbart – nicht mehr anfragbar`
            : null;
  const other = m.elsewhere.length ? `Auch angefragt bei ${m.elsewhere.join(", ")}` : null;
  return [main, other].filter(Boolean).join(" · ") || null;
}

/** Für den Besitzer: andere offene/vereinbarte Trades, in denen dieselbe Karte von mir steckt.
 *  Andere Partner stehen mit Namen in requested/agreed; weitere Trades mit demselben
 *  Partner wie der geöffnete Trade in `ours` (Trade-Name oder Datum) – sonst hieße es
 *  „Schon mit Nils vereinbart“, obwohl man gerade mit Nils handelt. */
export type Competing = { requested: string[]; agreed: string[]; ours: { label: string; agreed: boolean }[] };
export function competingTrades(trades: MarkTradeRow[], me: string, currentTradeId: string | null): Map<string, Competing> {
  const out = new Map<string, Competing>();
  const cur = currentTradeId ? trades.find((t) => t.id === currentTradeId) : undefined;
  const curPartner = cur ? otherOf(cur).id : null;
  for (const t of trades) {
    if (t.id === currentTradeId || !open(t.status)) continue;
    const other = otherOf(t);
    const agreed = t.status === "accepted";
    for (const it of t.items ?? []) {
      if (it.from_user_id !== me) continue;
      const k = printKey(it.scryfall_id, it.foil);
      let c = out.get(k);
      if (!c) out.set(k, (c = { requested: [], agreed: [], ours: [] }));
      if (curPartner && other.id === curPartner) {
        const label = t.name?.trim() ? `„${t.name.trim()}“` : `vom ${formatDate(t.created_at)}`;
        if (!c.ours.some((o) => o.label === label)) c.ours.push({ label, agreed });
        continue;
      }
      const list = agreed ? c.agreed : c.requested;
      if (!list.includes(other.name)) list.push(other.name);
    }
  }
  return out;
}
export const competingFor = (map: Map<string, Competing>, i: { scryfall_id?: string | null; foil?: boolean | null }) => map.get(printKey(i.scryfall_id, i.foil));

/** Bestand je Druck (scryfall_id + Foil), z. B. aus meinen Sammlungseinträgen */
export function ownedByPrint(cards: Array<{ scryfall_id?: string | null; foil?: boolean | null; quantity: number }>): Map<string, number> {
  const out = new Map<string, number>();
  for (const c of cards) out.set(printKey(c.scryfall_id, c.foil), (out.get(printKey(c.scryfall_id, c.foil)) ?? 0) + c.quantity);
  return out;
}

/** Bestand und in vereinbarten Trades gebundene Menge eines meiner Drucke */
export type PrintStock = { owned: number; bound: number };
/** Je Druck meiner Karten: wie viele Exemplare alle vereinbarten Trades zusammen binden (gegen den Bestand). */
export function stockByPrint(trades: MarkTradeRow[], me: string, owned: Map<string, number>): Map<string, PrintStock> {
  const out = new Map<string, PrintStock>();
  for (const t of trades) {
    if (!open(t.status)) continue;
    for (const it of t.items ?? []) {
      if (it.from_user_id !== me) continue;
      const k = printKey(it.scryfall_id, it.foil);
      const s = out.get(k) ?? { owned: owned.get(k) ?? 0, bound: 0 };
      if (t.status === "accepted") s.bound += it.quantity ?? 1;
      out.set(k, s);
    }
  }
  return out;
}
export const stockFor = (map: Map<string, PrintStock>, i: { scryfall_id?: string | null; foil?: boolean | null }) => map.get(printKey(i.scryfall_id, i.foil));

/**
 * Echter Engpass einer meiner Karten in einem Trade:
 * - vereinbart: alle Vereinbarungen zusammen brauchen mehr, als ich habe (überbucht)
 * - offen: nach den Vereinbarungen bleibt nicht genug für diesen Trade (kann nicht angenommen werden)
 */
export function shortage(stock: PrintStock | undefined, status: string, quantity: number): { owned: number; bound: number } | null {
  if (!stock) return null;
  if (status === "accepted") return stock.bound > stock.owned ? stock : null;
  if (status === "pending") return stock.owned - stock.bound < quantity ? stock : null;
  return null;
}

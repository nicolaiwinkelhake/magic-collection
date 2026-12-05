// Trade-Status je Wunschkarte (rein, getestet): Habe ich die Karte bei einem
// Freund angefragt (offen) oder hat er sie abgelehnt (ganzer Trade abgelehnt
// oder beim teilweisen Annehmen abgewählt)? Vergleich über den Namen
// (Vorderseite, Groß-/Kleinschreibung egal) – wie die Wunschliste selbst.
import { cardKey } from "@/lib/wishlistMatch";

export type TradeRow = {
  id: string;
  status: string;
  i_am_proposer: boolean;
  partner_id: string;
  partner_email: string;
  resolved_at: string | null;
  created_at: string;
  items: Array<{ name: string; from_user_id: string }> | null;
};
export type DeclinedItem = { trade_id: string; name: string; from_user_id: string };

export type WishTradeStatus = {
  /** offen angefragt bei (Namen) */
  requested: string[];
  /** abgelehnt von (Name + wann), nur wenn nicht erneut offen angefragt */
  declined: Array<{ who: string; at: string | null }>;
};

const short = (email: string) => email.split("@")[0];

export function wishlistTradeStatus(trades: TradeRow[], declinedItems: DeclinedItem[]): Map<string, WishTradeStatus> {
  const out = new Map<string, WishTradeStatus>();
  const get = (name: string) => {
    const k = cardKey(name);
    let s = out.get(k);
    if (!s) out.set(k, (s = { requested: [], declined: [] }));
    return s;
  };
  const mine = trades.filter((t) => t.i_am_proposer);
  const byId = new Map(mine.map((t) => [t.id, t]));
  // offen angefragt (oder angenommen, aber noch nicht durchgeführt)
  for (const t of mine) {
    if (t.status !== "pending" && t.status !== "accepted") continue;
    for (const it of t.items ?? []) {
      if (it.from_user_id !== t.partner_id) continue;
      const s = get(it.name);
      const who = short(t.partner_email);
      if (!s.requested.includes(who)) s.requested.push(who);
    }
  }
  const addDeclined = (name: string, t: TradeRow) => {
    const s = get(name);
    const who = short(t.partner_email);
    // erneut offen bei derselben Person angefragt → nicht mehr als abgelehnt zeigen
    if (s.requested.includes(who)) return;
    const prev = s.declined.find((d) => d.who === who);
    if (!prev) s.declined.push({ who, at: t.resolved_at });
    else if ((t.resolved_at ?? "") > (prev.at ?? "")) prev.at = t.resolved_at;
  };
  // ganz abgelehnte Trades
  for (const t of mine) {
    if (t.status !== "declined") continue;
    for (const it of t.items ?? []) if (it.from_user_id === t.partner_id) addDeclined(it.name, t);
  }
  // beim teilweisen Annehmen abgewählt
  for (const d of declinedItems) {
    const t = byId.get(d.trade_id);
    if (t && d.from_user_id === t.partner_id) addDeclined(d.name, t);
  }
  for (const [k, s] of out) if (!s.requested.length && !s.declined.length) out.delete(k);
  return out;
}

export function statusFor(map: Map<string, WishTradeStatus>, name: string): WishTradeStatus | undefined {
  return map.get(cardKey(name));
}

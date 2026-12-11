// Zähler für die Navigation: Trades, bei denen ich als Nächstes zustimmen
// muss, und offene Freundschaftsanfragen an mich.
export type TradeRow = { status: string; partner_id: string; awaiting_id: string | null };

export function tradesAwaitingMe(rows: TradeRow[], me: string): number {
  return rows.filter((t) => t.status === "pending" && (t.awaiting_id ?? t.partner_id) === me).length;
}

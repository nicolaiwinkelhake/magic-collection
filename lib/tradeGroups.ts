// Trades nach Status gruppieren: Was muss ich tun, worauf warte ich?
export type TradeBucket = "me" | "partner" | "agreed" | "done";
export type GroupableTrade = { status: string; partner_id: string; awaiting_id?: string | null };

export const TRADE_BUCKETS: { key: TradeBucket; label: string; empty: string }[] = [
  { key: "me", label: "Warten auf dich", empty: "Kein Trade wartet auf deine Zustimmung." },
  { key: "partner", label: "Beim Partner", empty: "Kein Trade wartet auf deine Freunde." },
  { key: "agreed", label: "Vereinbart", empty: "Keine vereinbarten Trades – nach dem Tausch dort „Getauscht“ tippen." },
  { key: "done", label: "Erledigt", empty: "Noch keine abgeschlossenen Trades." },
];

export function tradeBucket(t: GroupableTrade, me: string): TradeBucket {
  if (t.status === "pending") return (t.awaiting_id ?? t.partner_id) === me ? "me" : "partner";
  if (t.status === "accepted") return "agreed";
  return "done";
}

export function groupTrades<T extends GroupableTrade>(trades: T[], me: string): Record<TradeBucket, T[]> {
  const out: Record<TradeBucket, T[]> = { me: [], partner: [], agreed: [], done: [] };
  for (const t of trades) out[tradeBucket(t, me)].push(t);
  return out;
}

/** Start-Reiter: zuerst, was ich tun muss, dann Vereinbartes, dann Wartendes. */
export function defaultBucket(groups: Record<TradeBucket, unknown[]>): TradeBucket {
  return (["me", "agreed", "partner"] as const).find((k) => groups[k].length) ?? "done";
}

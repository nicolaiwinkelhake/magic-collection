// Karten per Liste entfernen (rein, getestet): Zeilen wie beim Import
// („2x Sol Ring“, „1 Lightning Bolt (M11) 149“, „Counterspell *F*“) werden
// den Einträgen der Sammlung bzw. Wunschliste zugeordnet. Erst Vorschau,
// dann löschen. Vergleich über den Namen (englisch oder deutsch, Vorderseite).
import { cardKey } from "@/lib/wishlistMatch";
import { basePrice } from "@/lib/valuation";

export type RemoveEntry = { name: string; quantity: number; foil: boolean; set?: string; collectorNumber?: string; line: number };

export type RemovableCard = {
  id: string;
  name: string;
  name_de?: string | null;
  set_code: string | null;
  collector_number: string | null;
  foil: boolean;
  quantity: number;
  price_eur: number | null;
  price_eur_foil: number | null;
};

export type RemovalStep = { id: string; name: string; set: string | null; foil: boolean; remove: number; remaining: number };
/** Je Zeile: alle passenden Versionen mit Vorschlag, wie viele davon gehen */
export type RemovalGroup = { entry: RemoveEntry; candidates: Array<{ card: RemovableCard; take: number }> };

export type RemovalPlan = {
  steps: RemovalStep[];
  groups: RemovalGroup[];
  /** Zeilen ohne passenden Eintrag */
  notFound: RemoveEntry[];
  /** Zeilen, von denen weniger vorhanden war als angegeben */
  short: Array<{ entry: RemoveEntry; found: number }>;
  /** Zeilen mit Set-Angabe, für die es nur andere Versionen gab (die wurden genommen) */
  otherVersion: RemoveEntry[];
};

const matchesName = (c: RemovableCard, key: string) => cardKey(c.name) === key || (!!c.name_de && cardKey(c.name_de) === key);

export function planRemoval(entries: RemoveEntry[], cards: RemovableCard[]): RemovalPlan {
  const left = new Map(cards.map((c) => [c.id, c.quantity]));
  const steps = new Map<string, RemovalStep>();
  const plan: RemovalPlan = { steps: [], groups: [], notFound: [], short: [], otherVersion: [] };

  for (const e of entries) {
    const key = cardKey(e.name);
    let pool = cards.filter((c) => matchesName(c, key) && (left.get(c.id) ?? 0) > 0);
    if (e.foil) pool = pool.filter((c) => c.foil);
    if (!pool.length) {
      plan.notFound.push(e);
      continue;
    }
    if (e.set) {
      const set = e.set.toLowerCase();
      const exact = pool.filter(
        (c) => (c.set_code ?? "").toLowerCase() === set && (!e.collectorNumber || (c.collector_number ?? "").toLowerCase() === e.collectorNumber.toLowerCase()),
      );
      if (exact.length) pool = exact;
      else plan.otherVersion.push(e);
    }
    // Ohne genaue Angabe: zuerst Nicht-Foil, dann die günstigste Version (Wertvolles bleibt)
    pool.sort((a, b) => Number(a.foil) - Number(b.foil) || basePrice(a) - basePrice(b));
    let need = e.quantity;
    const group: RemovalGroup = { entry: e, candidates: pool.map((card) => ({ card, take: 0 })) };
    plan.groups.push(group);
    for (const c of pool) {
      if (need <= 0) break;
      const have = left.get(c.id) ?? 0;
      const take = Math.min(have, need);
      if (take <= 0) continue;
      left.set(c.id, have - take);
      need -= take;
      group.candidates.find((x) => x.card.id === c.id)!.take = take;
      const s = steps.get(c.id) ?? { id: c.id, name: c.name, set: c.set_code, foil: c.foil, remove: 0, remaining: c.quantity };
      s.remove += take;
      s.remaining = c.quantity - s.remove;
      steps.set(c.id, s);
    }
    if (need > 0) plan.short.push({ entry: e, found: e.quantity - need });
  }
  plan.steps = Array.from(steps.values());
  return plan;
}

/** Wunschliste: alle Einträge (jede Version) zu den genannten Karten. */
export function planWishlistRemoval(entries: RemoveEntry[], items: Array<{ id: string; name: string }>): { ids: string[]; names: string[]; notFound: RemoveEntry[] } {
  const ids = new Set<string>();
  const names = new Set<string>();
  const notFound: RemoveEntry[] = [];
  for (const e of entries) {
    const key = cardKey(e.name);
    const hits = items.filter((w) => cardKey(w.name) === key);
    if (!hits.length) notFound.push(e);
    for (const h of hits) {
      ids.add(h.id);
      names.add(h.name);
    }
  }
  return { ids: Array.from(ids), names: Array.from(names), notFound };
}

/** Aus (geänderten) Mengen je Eintrag die Schritte bilden. */
export function stepsFromTakes(cards: RemovableCard[], takes: Record<string, number>): RemovalStep[] {
  return cards
    .filter((c) => (takes[c.id] ?? 0) > 0)
    .map((c) => {
      const remove = Math.min(c.quantity, takes[c.id]);
      return { id: c.id, name: c.name, set: c.set_code, foil: c.foil, remove, remaining: c.quantity - remove };
    });
}

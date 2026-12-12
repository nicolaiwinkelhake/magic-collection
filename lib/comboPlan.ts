// Combo-Detailseite: In welches Deck passt eine Combo, und was fliegt dafür raus?
// Rein (ohne Netz/DB), damit testbar.
import type { CardRole } from "@/lib/cardRoles";
import { isLand } from "@/lib/cardRoles";
import { outReason, weakness, type DoctorDeckCard } from "@/lib/deckDoctor";
import type { EdhrecCard } from "@/lib/edhrec";

export type ComboDeckRef = { id: string; name: string; identity: string[]; cards: DoctorDeckCard[] };

export type ComboFit = {
  deckId: string;
  deckName: string;
  /** Combo-Karten, die schon im Deck sind */
  has: string[];
  /** Combo-Karten, die noch fehlen */
  missing: string[];
};

/**
 * Decks, in die die Combo passt (Farbidentität deckt die Combo ab):
 * vollständige zuerst, dann die mit den meisten Combo-Karten.
 */
export function comboFits(decks: ComboDeckRef[], comboCards: string[], comboIdentity: string[]): { complete: ComboFit[]; candidates: ComboFit[] } {
  const fits = decks
    .filter((d) => comboIdentity.every((c) => d.identity.includes(c)))
    .map((d) => {
      const names = new Set(d.cards.map((c) => c.name));
      return {
        deckId: d.id,
        deckName: d.name,
        has: comboCards.filter((n) => names.has(n)),
        missing: comboCards.filter((n) => !names.has(n)),
      };
    });
  return {
    complete: fits.filter((f) => !f.missing.length),
    candidates: fits.filter((f) => f.missing.length).sort((a, b) => b.has.length - a.has.length || a.deckName.localeCompare(b.deckName)),
  };
}

export type ComboCut = { name: string; id: string | null; image: string | null; typeLine: string | null; reason: string };

/**
 * Streichkandidaten für ein Deck: die entbehrlichsten Karten (laut EDHREC und
 * Rollen) – nie Länder, Commander, "behalten"-Karten oder Teile der Combo.
 */
export function comboCuts(
  deck: DoctorDeckCard[],
  edhrec: EdhrecCard[],
  roles: Map<string, CardRole[]>,
  protect: string[],
  count: number,
): ComboCut[] {
  const keep = new Set(protect);
  const edh = new Map(edhrec.map((e) => [e.name, e]));
  const seen = new Set<string>();
  return deck
    .filter((c) => !c.is_commander && !isLand(c) && !c.keep && !keep.has(c.name))
    .filter((c) => (seen.has(c.name) ? false : (seen.add(c.name), true)))
    .map((c) => ({ c, w: weakness(c, edh.get(c.name), roles.get(c.name)) }))
    .sort((a, b) => b.w - a.w || a.c.name.localeCompare(b.c.name))
    .slice(0, Math.max(0, count))
    .map(({ c }) => ({
      name: c.name,
      id: c.id ?? null,
      image: c.image_url ?? null,
      typeLine: c.type_line,
      reason: outReason(edh.get(c.name), roles.get(c.name), c.cmc ?? 0),
    }));
}

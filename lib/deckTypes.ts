export type Deck = {
  id: string;
  user_id: string;
  name: string;
  /** null = Deck ohne Commander (60-Karten-Formate, Migration 073) */
  commander_name: string | null;
  partner_name?: string | null;
  commander_image_url: string | null;
  color_identity: string[];
  created_at: string;
  /** Testdeck (Migration 060): eigener Menüpunkt, Markierung "Test Deck XY" */
  is_test?: boolean | null;
  /** Format (Migration 072/073), Schlüssel siehe lib/deckFormats.ts */
  format?: string | null;
};

export type DeckCard = {
  id: string;
  deck_id: string;
  user_id: string;
  scryfall_id: string;
  name: string;
  image_url: string | null;
  mana_cost: string | null;
  cmc: number | null;
  type_line: string | null;
  colors: string[] | null;
  color_identity?: string[] | null;
  produced_mana?: string[] | null;
  oracle_text: string | null;
  is_commander: boolean;
  /** genauer Druck (Migration 017) */
  set_code?: string | null;
  collector_number?: string | null;
  foil?: boolean;
  price_eur: number | null;
  price_eur_foil: number | null;
  created_at: string;
};

export type Friendship = {
  id: string;
  user_id: string;
  friend_id: string;
  status: "pending" | "accepted";
  created_at: string;
};

/** Anzeigename in Auswahllisten: Testdecks als "Test Deck XY" kennzeichnen */
export function deckDisplayName(d: { name: string; is_test?: boolean | null }): string {
  return d.is_test ? `Test Deck ${d.name}` : d.name;
}

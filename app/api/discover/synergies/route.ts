import { requireUser, unauthorized } from "@/lib/apiAuth";
import { findCombos, type ComboSearchResult } from "@/lib/commanderSpellbook";
import { getCommander } from "@/lib/edhrec";
import { isLand } from "@/lib/cardRoles";
import { groupSynergies } from "@/lib/synergyGroups";
import { commandersOf, loadCardInfo, loadFriendCards, loadMyCards, loadMyDecks, ownership } from "@/lib/discoverData";

export const maxDuration = 60;

// Synergien in der eigenen Sammlung:
// 1) Combos (Commander Spellbook), die ich komplett besitze – und solche,
//    bei denen genau eine Karte fehlt (hat sie ein Freund? was kostet sie?)
// 2) Ungenutzte Karten mit Potenzial: freie Karten, die laut EDHREC gut in
//    eines meiner Decks passen.
export async function GET() {
  const { supabase, user } = await requireUser();
  if (!user) return unauthorized();
  const [decks, myCards, friends] = await Promise.all([loadMyDecks(supabase, user.id), loadMyCards(supabase, user.id), loadFriendCards(supabase)]);
  const own = ownership(myCards, decks);

  // Commander Spellbook nimmt höchstens 600 Karten: zuerst alles aus den
  // Decks, dann die wertvollsten übrigen Nicht-Länder.
  const deckNames = Array.from(new Set(decks.flatMap((d) => d.cards.map((c) => c.name))));
  const rest = Array.from(
    new Map(
      myCards
        .filter((c) => !isLand(c) && !deckNames.includes(c.name))
        .sort((a, b) => (b.price_eur ?? 0) - (a.price_eur ?? 0))
        .map((c) => [c.name, c.name]),
    ).values(),
  );
  const pool = [...deckNames, ...rest].slice(0, 600);
  // Letztes erfolgreiches Ergebnis merken (nur das Nötige): ist Commander Spellbook
  // langsam oder weg, zeigen wir dieses statt einer Fehlermeldung.
  const cacheKey = `spellbook:discover:v1:${user.id}`;
  let combos: ComboSearchResult | null = pool.length ? await findCombos(pool, []) : null;
  let combosFrom: string | null = null;
  if (combos) {
    const slim: ComboSearchResult = {
      included: combos.included.slice(0, 40),
      almostIncluded: combos.almostIncluded.filter((c) => c.missing.length === 1).slice(0, 40),
    };
    await supabase.rpc("save_scryfall_cache", { p_key: cacheKey, p_data: slim });
  } else if (pool.length) {
    const { data: row } = await supabase.from("scryfall_cache").select("data, fetched_at").eq("key", cacheKey).maybeSingle();
    if (row?.data) {
      combos = row.data as ComboSearchResult;
      combosFrom = row.fetched_at as string;
    }
  }

  const complete = (combos?.included ?? []).slice(0, 40).map((c) => ({
    id: c.id ?? null,
    cards: c.cards,
    produces: c.produces.slice(0, 3),
    identity: c.identity ?? null,
    missing: null as string | null,
  }));
  const almostRaw = (combos?.almostIncluded ?? []).filter((c) => c.missing.length === 1).slice(0, 40);
  const info = await loadCardInfo(supabase, almostRaw.map((c) => c.missing[0]));
  const almost = almostRaw.map((c) => {
    const missing = c.missing[0];
    const f = friends.byName.get(missing) ?? [];
    return {
      id: c.id ?? null,
      cards: c.cards,
      produces: c.produces.slice(0, 3),
      identity: c.identity ?? null,
      missing,
      missingEur: info.get(missing)?.eur ?? null,
      missingImage: info.get(missing)?.image ?? null,
      friends: f,
    };
  });

  // Ungenutzte Karten: freie eigene Karten aus der EDHREC-Liste je Deck
  type Unused = { name: string; deckId: string; inclusion: number; synergy: number; score: number; image: string | null; eur: number | null };
  const unused: Unused[] = [];
  const imageOf = new Map(myCards.map((c) => [c.name, c] as const));
  for (const deck of decks) {
    const edh = await getCommander(supabase, commandersOf(deck));
    if (!edh) continue;
    const inDeck = new Set(deck.cards.map((c) => c.name));
    const list: Unused[] = [];
    for (const e of edh.cards) {
      if (inDeck.has(e.name) || !(own.get(e.name)?.free)) continue;
      if (e.inclusion < 0.15 && e.synergy < 0.15) continue;
      const mine = imageOf.get(e.name);
      list.push({ name: e.name, deckId: deck.id, inclusion: e.inclusion, synergy: e.synergy, score: e.inclusion * 1.2 + Math.max(0, e.synergy) * 0.8, image: mine?.image_url ?? null, eur: mine?.price_eur ?? null });
    }
    unused.push(...list.sort((a, b) => b.score - a.score).slice(0, 6));
  }

  const grouped = groupSynergies(
    decks.map((d) => ({ id: d.id, name: d.name, identity: d.color_identity, cards: d.cards.map((c) => c.name) })),
    complete,
    almost,
    unused,
  );
  const deckGroups = decks
    .map((d, i) => ({
      deck: { id: d.id, name: d.name, commander: commandersOf(d).join(" + "), image: d.commander_image_url },
      ...grouped.decks[i],
    }))
    .filter((g) => g.present.length || g.extend.length || g.cards.length);

  return Response.json({
    poolSize: pool.length,
    combosAvailable: combos != null,
    /** gesetzt, wenn Spellbook nicht antwortete und ein gespeicherter Stand gezeigt wird */
    combosFrom,
    decks: deckGroups,
    others: grouped.others,
  });
}

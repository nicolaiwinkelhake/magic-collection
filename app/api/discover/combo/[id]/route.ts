import { requireUser, unauthorized } from "@/lib/apiAuth";
import { loadCombo } from "@/lib/comboData";
import { getCommander } from "@/lib/edhrec";
import { alignNames } from "@/lib/edhrecNames";
import { commandersOf, loadCardInfo, loadFriendCards, loadMyCards, loadMyDecks, loadRoles, ownership, withCommander } from "@/lib/discoverData";
import { comboCuts, comboFits } from "@/lib/comboPlan";

export const maxDuration = 60;

/** So viele passende Decks bekommen Streichvorschläge */
const DECKS_PLANNED = 2;
/** Streichkandidaten über die nötige Zahl hinaus (Alternativen) */
const EXTRA_CUTS = 2;

// Combo-Detail: Karten (Besitz, Decks, Freunde, Preis), passende Decks und je
// Deck, welche Karten für die fehlenden Combo-Teile rausfliegen könnten.
// ?deck=<id> (aus einem Deck unter „Synergien“): nur dieses Deck planen und zeigen.
export async function GET(req: Request, { params }: { params: { id: string } }) {
  const { supabase, user } = await requireUser();
  if (!user) return unauthorized();
  const combo = await loadCombo(supabase, params.id);
  if (!combo) return Response.json({ error: "Combo nicht gefunden – Commander Spellbook antwortet evtl. gerade nicht." }, { status: 404 });

  const [decks, myCards, friends] = await Promise.all([loadMyDecks(supabase, user.id), loadMyCards(supabase, user.id), loadFriendCards(supabase)]);
  const own = ownership(myCards, decks);
  const names = combo.cards.map((c) => c.name);
  const info = await loadCardInfo(supabase, names);

  const cards = combo.cards.map((c) => {
    const o = own.get(c.name);
    return {
      ...c,
      image: c.image ?? info.get(c.name)?.image ?? null,
      owned: o?.owned ?? 0,
      free: o?.free ?? 0,
      eur: info.get(c.name)?.eur ?? null,
      inDecks: decks.filter((d) => d.cards.some((x) => x.name === c.name)).map((d) => ({ id: d.id, name: d.name })),
      friends: Array.from(new Map((friends.byName.get(c.name) ?? []).map((f) => [f.ownerId, f])).values()),
    };
  });

  const only = new URL(req.url).searchParams.get("deck");
  const { complete, candidates } = comboFits(
    withCommander(decks).filter((d) => !only || d.id === only).map((d) => ({ id: d.id, name: d.name, identity: d.color_identity, cards: d.cards })),
    names,
    combo.identity,
  );
  const planned = await Promise.all(
    candidates.slice(0, DECKS_PLANNED).map(async (fit) => {
      const deck = decks.find((d) => d.id === fit.deckId)!;
      const [edh, roles] = await Promise.all([getCommander(supabase, commandersOf(deck)), loadRoles(supabase, deck.cards.map((c) => c.name), 40)]);
      const cuts = comboCuts(deck.cards, alignNames(edh?.cards ?? [], deck.cards.map((c) => c.name)), roles, names, fit.missing.length + EXTRA_CUTS);
      return {
        ...fit,
        commander: commandersOf(deck).join(" & "),
        image: deck.commander_image_url,
        swaps: fit.missing.map((m, i) => ({ in: m, out: cuts[i] ?? null })),
        alternatives: cuts.slice(fit.missing.length),
      };
    }),
  );

  return Response.json({
    combo: { id: combo.id, produces: combo.produces, identity: combo.identity, bracketTag: combo.bracketTag, popularity: combo.popularity, steps: combo.steps, manaNeeded: combo.manaNeeded, easyPrerequisites: combo.easyPrerequisites, notablePrerequisites: combo.notablePrerequisites },
    cards,
    complete: complete.map((f) => ({ deckId: f.deckId, deckName: f.deckName })),
    planned,
    /** weitere passende Decks ohne ausführlichen Plan */
    others: candidates.slice(DECKS_PLANNED, DECKS_PLANNED + 4).map((f) => ({ deckId: f.deckId, deckName: f.deckName, missing: f.missing })),
    hasDecks: withCommander(decks).length > 0,
  });
}

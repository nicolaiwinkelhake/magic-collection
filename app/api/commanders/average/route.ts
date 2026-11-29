import { requireUser, unauthorized } from "@/lib/apiAuth";
import { compactCard, type CompactCard } from "@/lib/scryfallCache";
import { loadCardMarks } from "@/lib/cardMarks";
import { getAverageDeck } from "@/lib/edhrecAverage";
import { resolveCards } from "@/lib/resolveCards";

export const maxDuration = 60;

// GET /api/commanders/average?name=…&partner=…&sub=…
// Durchschnitts-Deck von EDHREC mit Bild/Preis (eigener Katalog) und den
// eigenen Markierungen (wie oft besessen, in welchen Decks, welche Freunde).
export async function GET(request: Request) {
  const { supabase, user } = await requireUser();
  if (!user) return unauthorized();
  const url = new URL(request.url);
  const name = url.searchParams.get("name")?.trim();
  const partner = url.searchParams.get("partner")?.trim() || null;
  const sub = url.searchParams.get("sub")?.trim() || "";
  if (!name) return Response.json({ error: "Commander-Name fehlt" }, { status: 400 });

  const deck = await getAverageDeck(supabase, [name, ...(partner ? [partner] : [])], sub);
  if (!deck) {
    return Response.json({ error: sub ? "Für diese Auswahl gibt es bei EDHREC kein Durchschnitts-Deck." : "EDHREC hat für diesen Commander kein Durchschnitts-Deck (oder ist gerade nicht erreichbar)." }, { status: 404 });
  }

  const names = Array.from(new Set(deck.sections.flatMap((s) => s.cards.map((c) => c.name))));
  const byName = new Map<string, CompactCard>();
  try {
    const resolved = await resolveCards(names.map((n, i) => ({ i, name: n })));
    for (const [i, c] of resolved) byName.set(names[i], compactCard(c as never));
  } catch {
    // ohne Bilder/Preise weiter
  }
  const marks = await loadCardMarks(supabase, user.id, names.map((n) => byName.get(n)?.name ?? n));

  return Response.json({
    commanders: deck.commanders,
    sub: deck.sub,
    total: deck.total,
    numDecks: deck.numDecks,
    sections: deck.sections.map((s) => ({
      type: s.type,
      label: s.label,
      cards: s.cards.map((c) => {
        const card = byName.get(c.name);
        const m = marks.get(card?.name ?? c.name);
        return {
          name: card?.name ?? c.name,
          qty: c.qty,
          image: card?.image ?? null,
          typeLine: card?.typeLine ?? "",
          eur: card?.eur ?? card?.eurFoil ?? null,
          owned: m?.owned ?? 0,
          inDecks: m?.inDecks ?? [],
          friends: (m?.friends ?? []).map((f) => f.friendEmail.split("@")[0]),
        };
      }),
    })),
  });
}

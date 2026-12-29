import { NextResponse } from "next/server";
import { requireUser, unauthorized } from "@/lib/apiAuth";
import { deckFormat, isDeckFormat } from "@/lib/deckFormats";
import { unionIdentity } from "@/lib/colorIdentity";
import {
  addCommanderToCollection,
  commanderDeckRow,
  identityOf,
  resolveCommander,
  type ResolvedCommander,
} from "@/lib/deckCommanders";

// Erwartet { name, commanderName, partnerName?, isTest?, format? }. partnerName = zweiter
// Commander (Partner, Background, "Friends forever" …).
export async function POST(request: Request) {
  const { supabase, user } = await requireUser();
  if (!user) return unauthorized();

  const body = await request.json();
  const { name, commanderName, partnerName, isTest, commanderToCollection, format = "commander" } = body as {
    name: string;
    /** nur bei Formaten mit Commander */
    commanderName?: string;
    partnerName?: string;
    /** Testdeck (Migration 060) */
    isTest?: boolean;
    /** Testdeck: Commander trotzdem in die Sammlung eintragen (besitze ich) */
    commanderToCollection?: boolean;
    /** Format (Migration 072) */
    format?: string;
  };


  if (!isDeckFormat(format)) return NextResponse.json({ error: "Unbekanntes Format" }, { status: 400 });
  const withCommander = deckFormat(format).commander;
  if (!name?.trim()) return NextResponse.json({ error: "Deckname ist erforderlich" }, { status: 400 });
  if (withCommander && !commanderName?.trim()) {
    return NextResponse.json({ error: "Commander-Name ist erforderlich" }, { status: 400 });
  }

  const commanders: ResolvedCommander[] = [];
  for (const n of (withCommander ? [commanderName, partnerName] : []).filter((x): x is string => Boolean(x?.trim()))) {
    const resolved = await resolveCommander(n.trim());
    if ("error" in resolved) return NextResponse.json({ error: resolved.error }, { status: 404 });
    commanders.push(resolved);
  }
  const main: ResolvedCommander | undefined = commanders[0];
  const partner: ResolvedCommander | undefined = commanders[1];

  const { data: deck, error } = await supabase
    .from("decks")
    .insert({
      user_id: user.id,
      name: name.trim(),
      format,
      commander_name: main?.card.name ?? null,
      partner_name: partner?.card.name ?? null,
      commander_image_url: main?.imageUrl ?? null,
      // Farbidentität (nicht "colors"): Vereinigung aller Commander.
      color_identity: unionIdentity(commanders.map((c) => identityOf(c.card))),
      ...(isTest ? { is_test: true } : {}),
    })
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Commander direkt als Deckkarten anlegen und in die Sammlung eintragen.
  if (commanders.length) await supabase.from("deck_cards").insert(commanders.map((c) => commanderDeckRow(deck.id, user.id, c)));
  // Testdecks: Commander nur eintragen, wenn man ihn besitzt (Haken im Formular).
  if (!isTest || commanderToCollection) for (const c of commanders) await addCommanderToCollection(supabase, user.id, c);

  return NextResponse.json({ deck });
}

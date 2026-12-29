import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { canLead } from "@/lib/aiDeck";
import { deckFormat } from "@/lib/deckFormats";
import { selectAll } from "@/lib/supabase/selectAll";

// Legendäre Kreaturen/Planeswalker aus der eigenen Sammlung, die als Commander
// infrage kommen - Basis für die Vorschlagsliste im AI Deck Generator.
// ?format=… – welche Karten Commander sein dürfen, hängt vom Format ab.
export async function GET(request: Request) {
  const format = deckFormat(new URL(request.url).searchParams.get("format"));
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Nicht angemeldet" }, { status: 401 });

  // Pauper Commander: auch nicht legendäre Uncommon-Kreaturen
  const types = format.key === "paupercommander" ? "%Creature%" : "%Legendary%";
  const cards = await selectAll<{
    name: string;
    image_url: string | null;
    colors: string[] | null;
    type_line: string | null;
    oracle_text: string | null;
    rarity: string | null;
  }>(() =>
    supabase
      .from("cards")
      .select("name, image_url, colors, type_line, oracle_text, rarity")
      .eq("user_id", user.id)
      .ilike("type_line", types)
      .order("id")
  );

  const { data: existingDecks } = await supabase
    .from("decks")
    .select("commander_name")
    .eq("user_id", user.id)
    .not("commander_name", "is", null);
  const existingCommanders = new Set(
    (existingDecks ?? []).map((d) => d.commander_name.toLowerCase())
  );

  const commanders = cards
    .filter((c) => canLead({ ...c, uncommon: c.rarity === "uncommon" }, format))
    .filter((c, i, all) => all.findIndex((x) => x.name === c.name) === i) // mehrere Drucke
    .map((c) => ({
      name: c.name,
      imageUrl: c.image_url,
      colors: c.colors ?? [],
      hasDeck: existingCommanders.has(c.name.toLowerCase()),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return NextResponse.json({ commanders });
}

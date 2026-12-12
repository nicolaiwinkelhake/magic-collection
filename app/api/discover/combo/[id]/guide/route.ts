import { requireUser, unauthorized } from "@/lib/apiAuth";
import { buildGuidePrompt, generateGuide, GUIDE_MODEL, type ComboGuide } from "@/lib/comboGuide";
import { coachErrorMessage } from "@/lib/deckCoach";
import { fetchCardsCollection } from "@/lib/scryfall";
import { loadCombo } from "@/lib/comboData";

export const maxDuration = 60;

type Face = { oracle_text?: string; name?: string };

// Deutsche Spielanleitung zu einer Combo (einmal erzeugt, dann gespeichert).
// Ohne Claude: die englischen Schritte von Commander Spellbook.
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const { supabase, user } = await requireUser();
  if (!user) return unauthorized();
  const combo = await loadCombo(supabase, params.id);
  if (!combo) return Response.json({ error: "Combo nicht gefunden." }, { status: 404 });

  const key = `combo-guide:v1:${combo.id}`;
  const { data: row } = await supabase.from("scryfall_cache").select("data").eq("key", key).maybeSingle();
  if (row?.data) return Response.json({ guide: row.data as ComboGuide });
  if (!process.env.ANTHROPIC_API_KEY) return Response.json({ guide: null, note: "Keine KI-Anleitung verfügbar – hier die Schritte von Commander Spellbook." });

  try {
    const found = await fetchCardsCollection(combo.cards.map((c) => ({ name: c.name }))).catch(() => new Map());
    const oracle = new Map<string, string>();
    for (const card of found.values()) {
      const faces = (card.card_faces ?? []) as Face[];
      const text = card.oracle_text ?? faces.map((f) => `${f.name}: ${f.oracle_text ?? ""}`).join(" // ");
      oracle.set(card.name, text);
      // Doppelseitige Karten heißen bei Spellbook ggf. nur nach der Vorderseite
      if (card.name.includes(" // ")) oracle.set(card.name.split(" // ")[0], text);
    }
    const guide = await generateGuide(buildGuidePrompt(combo, oracle));
    if (!guide) return Response.json({ guide: null, note: "Die Anleitung konnte nicht erstellt werden – hier die Schritte von Commander Spellbook." });
    await supabase.rpc("save_scryfall_cache", { p_key: key, p_data: { ...guide, model: GUIDE_MODEL } });
    return Response.json({ guide });
  } catch (err) {
    console.error("Combo-Anleitung fehlgeschlagen", err);
    return Response.json({ guide: null, note: `${coachErrorMessage(err)} Hier die Schritte von Commander Spellbook.` });
  }
}

import type Anthropic from "@anthropic-ai/sdk";
import type { SupabaseClient } from "@supabase/supabase-js";
import { bestColors, buildConstructed, fitsColors, isBasic, maxCopies, type PoolCard } from "@/lib/aiDeck";
import { runClaude, type Send } from "@/lib/aiStream";
import type { DeckFormat } from "@/lib/deckFormats";
import { formatStatus } from "@/lib/legalityServer";

const MODEL = "claude-sonnet-4-6";
// Zeit für die Kartenpool-Abfrage vom Budget abziehen (Vercel: 300 s)
const TIMEOUT_MS = 215_000;
const COLOR_NAME: Record<string, string> = { W: "Weiß", U: "Blau", B: "Schwarz", R: "Rot", G: "Grün" };

const card = (withCategory: boolean) => ({
  type: "object",
  properties: {
    name: { type: "string", description: "Exakter Kartenname aus der Pool-Liste oder ein Standardland" },
    quantity: { type: "integer", description: "Anzahl Kopien, höchstens die Zahl hinter dem x in der Pool-Liste" },
    ...(withCategory
      ? { category: { type: "string", enum: ["Land", "Kreatur", "Removal", "Kartenvorteil", "Ramp", "Wincon", "Synergie", "Sonstiges"] } }
      : {}),
  },
  required: withCategory ? ["name", "quantity", "category"] : ["name", "quantity"],
  additionalProperties: false,
});

/** KI-Deck für ein 60-Karten-Format aus den freien Karten der Sammlung. */
export async function constructedDeck({
  supabase,
  userId,
  anthropic,
  send,
  format,
  colors: chosen,
  pool,
}: {
  supabase: SupabaseClient;
  userId: string;
  anthropic: Anthropic;
  send: Send;
  format: DeckFormat;
  /** leer = Farben automatisch */
  colors: string[];
  pool: PoolCard[];
}) {
  const inColors = pool.filter((c) => !isBasic(c.name) && c.scryfall_id && (!chosen.length || fitsColors(c, chosen)));
  const progress = (done: number) =>
    send({ type: "status", message: `Prüfe, welche Karten in ${format.label} erlaubt sind (${done}/${inColors.length})...` });
  progress(0);
  const status = await formatStatus(inColors.map((c) => c.scryfall_id as string), format.key, [], progress);
  if (!status) throw new Error("Scryfall ist gerade nicht erreichbar - bitte später nochmal versuchen.");
  const statusOf = (c: PoolCard) => (c.scryfall_id ? status[c.scryfall_id] : undefined);
  const legal = inColors.filter((c) => ["legal", "restricted"].includes(statusOf(c) ?? ""));

  const colors = chosen.length ? chosen : bestColors(legal);
  const colorText = colors.map((c) => COLOR_NAME[c]).join("/");
  const deckPool = legal.filter((c) => fitsColors(c, colors));
  const copies = deckPool.reduce((s, c) => s + maxCopies(c, statusOf(c)), 0);
  if (copies < 36) {
    throw new Error(
      `Zu wenige freie, in ${format.label} erlaubte Karten in ${colorText} (${copies} Kopien, mindestens 36 nötig). ` +
        "Karten in anderen Decks zählen nicht als frei.",
    );
  }

  const message = `Claude baut ein ${format.label}-Deck in ${colorText} (${deckPool.length} passende Karten)...`;
  send({ type: "status", message });
  const list = deckPool
    .map((c) => {
      const text = c.oracle_text ? ` | ${c.oracle_text.slice(0, 140).replace(/\n/g, " ")}` : "";
      return `${c.name} (x${maxCopies(c, statusOf(c))}) | ${c.type_line ?? "?"} | MW ${c.cmc ?? 0} | ${(c.colors ?? []).join("") || "C"}${text}`;
    })
    .join("\n");

  const text = await runClaude(
    anthropic,
    send,
    {
      model: MODEL,
      max_tokens: 32000,
      thinking: { type: "adaptive" },
      output_config: {
        effort: "low", // wie beim Commander-Deck: mehr riss das Zeitlimit
        format: {
          type: "json_schema",
          schema: {
            type: "object",
            properties: {
              deckName: { type: "string", description: "Kurzer, einprägsamer Deckname auf Deutsch (max. 40 Zeichen)." },
              strategy: { type: "string", description: "Deck-Strategie auf Deutsch (3-5 Sätze): Archetyp, Gameplan, wie das Deck gewinnt." },
              improvementAdvice: {
                type: "string",
                description:
                  "Ehrliche Einschätzung auf Deutsch (3-6 Sätze): wie stark das Deck im Format ist und welche konkreten Karten " +
                  "(auch weitere Kopien bis 4) es am meisten verbessern. Beginne mit 'Meiner Meinung nach...'.",
              },
              cards: { type: "array", description: "Hauptdeck: genau 60 Karten inkl. Standardländern.", items: card(true) },
              sideboard: { type: "array", description: "Sideboard: bis zu 15 Karten.", items: card(false) },
            },
            required: ["deckName", "strategy", "improvementAdvice", "cards", "sideboard"],
            additionalProperties: false,
          },
        },
      },
      system:
        `Du bist ein erfahrener Magic: The Gathering Deckbuilder für das Format ${format.label} (1 gegen 1, 20 Leben).\n\n` +
        "Baue ein Hauptdeck mit genau 60 Karten und ein Sideboard mit bis zu 15 Karten AUSSCHLIESSLICH aus der Pool-Liste - " +
        "erfinde keine Karten. Alle Karten der Liste sind im Format erlaubt. Hinter jedem Namen steht, wie viele Kopien der " +
        "Nutzer frei hat; Deck und Sideboard zusammen dürfen diese Zahl nie überschreiten. Standardländer in den Deckfarben " +
        "(Plains, Island, Swamp, Mountain, Forest) stehen unbegrenzt zur Verfügung.\n\n" +
        "Entscheide dich für einen klaren Archetyp (Aggro, Midrange, Tempo, Kontrolle, Ramp oder Combo). Spiele von den besten " +
        "Karten so viele Kopien wie möglich, damit das Deck zuverlässig läuft. 20-26 Länder (Aggro eher 20-22), niedrige " +
        "Manakurve, genug günstige Interaktion. Das Sideboard enthält Antworten auf Friedhof, Artefakte, Aggro und Kontrolle, " +
        "soweit der Pool sie hergibt.",
      messages: [{ role: "user", content: `Farben: ${colorText}\n\nFreier Kartenpool (Name (xKopien) | Typ | Manawert | Farben | Text):\n${list}` }],
    },
    message,
    TIMEOUT_MS,
  );

  const parsed: {
    deckName: string;
    strategy: string;
    improvementAdvice: string;
    cards: { name: string; quantity: number; category: string }[];
    sideboard: { name: string; quantity: number }[];
  } = JSON.parse(text);
  // Standardländer aus dem Pool mitgeben: So kommt der eigene Druck ins Deck
  const { cards, sideboard, addedLands } = buildConstructed(
    parsed.cards,
    parsed.sideboard,
    [...deckPool, ...pool.filter((c) => isBasic(c.name))],
    colors,
    statusOf,
    format.size,
  );
  const result = {
    type: "result",
    phase: "deck",
    format: format.key,
    commander: null,
    colors,
    deckName: parsed.deckName,
    strategy: parsed.strategy,
    improvementAdvice: parsed.improvementAdvice,
    cards,
    sideboard,
    addedLands,
    totalCount: cards.reduce((s, c) => s + c.quantity, 0),
    combos: null,
  };

  const { data: saved, error } = await supabase
    .from("ai_results")
    .insert({
      user_id: userId,
      kind: "deck_generator",
      title: `${parsed.deckName} (${format.label})`,
      params: { format: format.key, colors },
      result,
      model: MODEL,
    })
    .select("id, created_at")
    .single();
  if (error) console.error("Generator-Ergebnis nicht gespeichert", error);
  send({ ...result, savedId: saved?.id ?? null, savedAt: saved?.created_at ?? null });
}

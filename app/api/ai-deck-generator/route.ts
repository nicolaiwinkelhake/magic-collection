import Anthropic from "@anthropic-ai/sdk";
import { createClient } from "@/lib/supabase/server";
import { fetchCardByName, fetchGameChangerNames } from "@/lib/scryfall";
import { bracketExtras, estimateBracketFlags, findCombos } from "@/lib/commanderSpellbook";
import { analyzeBracket, BRACKET_LABEL, bracketKey, FAST_MANA_GAME_CHANGERS } from "@/lib/bracket";
import { selectAll } from "@/lib/supabase/selectAll";
import { BASIC_LANDS, canLead, fitsColors, type PoolCard } from "@/lib/aiDeck";
import { constructedDeck } from "@/lib/aiConstructed";
import { jsonResponse, ndjsonStream, runClaude, type Send } from "@/lib/aiStream";
import { deckFormat, isDeckFormat, type DeckFormatKey } from "@/lib/deckFormats";
import { formatStatus } from "@/lib/legalityServer";

// Die Generierung ist in zwei Phasen gesplittet (Commander-Wahl, Deckbau),
// damit jeder einzelne Request sicher unter Vercels 300s-Limit bleibt -
// ein kombinierter Aufruf lief bei grossen Sammlungen dagegen.
export const maxDuration = 300;

const MAX_COMBO_LINES = 40;

// Offizielle Commander-Bracket-Kriterien (Beta, Stand 14. Dezember 2026).
// Quelle: Commander Format Panel / magic.wizards.com, Game Changers via Scryfall.
const BRACKET_RULES: Record<number, { name: string; rules: string }> = {
  2: {
    name: BRACKET_LABEL[2],
    rules:
      "KEINE Game-Changer-Karten (im Pool mit [GC] oder [GC-Mana] markiert). Keine 2-Karten-Combos, " +
      "keine Massen-Landzerstörung, höchstens EINE Extrazug-Karte. Rund acht Züge Aufbau, wenig früher " +
      "Druck, Siege bauen sich über mehrere Züge auf. Fokus: rundes, synergetisches Deck mit klarem Gameplan.",
  },
  3: {
    name: BRACKET_LABEL[3],
    rules:
      "Maximal DREI Game-Changer-Karten ([GC]), aber KEINE mit [GC-Mana] (schnelles Mana). Keine " +
      "2-Karten-Combos (egal in welchem Zug), keine Massen-Landzerstörung, höchstens EINE Extrazug-Karte. " +
      "Effiziente Manabasis, dichte Synergien, Interaktion, klare Wincons - rund sieben Züge Aufbau.",
  },
  4: {
    name: BRACKET_LABEL[4],
    rules:
      "Maximal SECHS Game-Changer-Karten insgesamt ([GC] und [GC-Mana] zusammen), davon höchstens DREI mit " +
      "[GC-Mana]. Keine Massen-Landzerstörung. 2-Karten-Combos, Extrazüge und Tutoren sind erlaubt und " +
      "erwünscht, wenn sie das Deck stärker machen. Explosiv und gut abgestimmt, rund fünf Züge Aufbau.",
  },
  5: {
    name: BRACKET_LABEL[5],
    rules:
      "Keine Einschränkungen. Maximale Effizienz und Konsistenz: niedrige Mana-Kurve, kompakte Combo-Wincons, viel " +
      "billige Interaktion (Counter, Removal), Fast Mana und Tutoren maximieren. Baue das " +
      "objektiv stärkste Deck, das dieser Pool hergibt - Themen sind egal, nur Gewinnen zählt.",
  },
};

// Markierung im Pool; schnelles Mana hat ab Dezember 2026 ein eigenes Limit.
function gameChangerTag(names: string[]): (name: string) => string {
  const all = new Set(names.map(bracketKey));
  const fast = new Set(FAST_MANA_GAME_CHANGERS.map(bracketKey));
  return (name) => (!all.has(bracketKey(name)) ? "" : fast.has(bracketKey(name)) ? " [GC-Mana]" : " [GC]");
}

// Allgemeines Deckbau-Grundgerüst, an dem sich der Vorschlag orientieren soll.
const BUILD_GUIDELINES =
  "Grundgerüst eines guten Commander-Decks (99 Karten + Commander): ca. 35-38 Länder " +
  "(bei Bracket 4-5 eher 31-35 zugunsten von Fast Mana), 10-12 Ramp-Karten, 10+ Karten " +
  "Kartenvorteil, 8-12 Interaktion (Spot-Removal, Board Wipes, ggf. Counter) und klar " +
  "erkennbare Wincons, die zur Strategie des Commanders passen. Halte die Mana-Kurve im " +
  "Blick und respektiere STRIKT die Farbidentität des Commanders: keine Karte mit Farben " +
  "außerhalb seiner Farbidentität.";

const SMALL_GUIDELINES =
  "Grundgerüst (59 Karten + Commander): 23-26 Länder, 5-7 Ramp-Karten, 5-7 Karten Kartenvorteil, " +
  "5-7 Interaktion, der Rest günstige Bedrohungen und Synergie zum Commander. Respektiere STRIKT die " +
  "Farbidentität des Commanders.";

// Formate mit Commander außer Commander selbst: kein Bracket, eigener Kartenpool
const VARIANT_RULES: Partial<Record<DeckFormatKey, string>> = {
  brawl: "Brawl (Arena): 1 gegen 1, 25 Leben, 100 Karten inkl. Commander, jede Karte einmal. Schneller als Commander: niedrige Kurve, viel günstige Interaktion.",
  standardbrawl: "Standard Brawl: 1 gegen 1, 25 Leben, 60 Karten inkl. Commander, jede Karte einmal, nur Standard-Karten. Niedrige Kurve, günstige Interaktion.",
  paupercommander: "Pauper Commander: 30 Leben, 100 Karten inkl. Commander, alle Karten außer dem Commander sind Commons, Commander ist eine Uncommon-Kreatur. Spiele werden über Kartenvorteil, Synergie und Kampfschaden entschieden.",
  duel: "Duel Commander: 1 gegen 1, 20 Leben, 100 Karten inkl. Commander, eigene Bannliste. Sehr niedrige Kurve, Tempo und günstige Interaktion.",
};

// Zeit für die Kartenpool-Abfrage vom Claude-Budget abziehen (Vercel: 300 s)
const VARIANT_TIMEOUT_MS = 215_000;

export async function POST(request: Request) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return jsonResponse({ error: "Nicht angemeldet" }, 401);

  const body = await request.json().catch(() => ({}));
  if (body?.format !== undefined && !isDeckFormat(body.format)) return jsonResponse({ error: "Unbekanntes Format" }, 400);
  const format = deckFormat(body?.format);
  const isCommander = format.key === "commander"; // nur hier: Bracket, Game Changer
  const bracket = isCommander ? Number(body?.bracket) : 0;
  const commanderName: string | undefined = body?.commanderName?.trim() || undefined;
  if (isCommander && !BRACKET_RULES[bracket]) {
    return jsonResponse({ error: "Bracket (2-5) erforderlich" }, 400);
  }

  // Seitenweise: ohne Blättern sah der Generator nur 1000 Sammlungszeilen.
  const collectionCards = await selectAll<{
    name: string;
    scryfall_id: string | null;
    color_identity: string[] | null;
    rarity: string | null;
    image_url: string | null;
    type_line: string | null;
    cmc: number | null;
    colors: string[] | null;
    oracle_text: string | null;
    quantity: number;
  }>(() =>
    supabase
      .from("cards")
      .select("name, scryfall_id, image_url, type_line, cmc, colors, color_identity, rarity, oracle_text, quantity")
      .eq("user_id", user.id)
      .order("id")
  );

  if (!collectionCards || collectionCards.length === 0) {
    return jsonResponse({ error: "Deine Sammlung ist leer." }, 400);
  }

  // Alle bereits verbauten Karten zählen als belegt - inklusive Commander
  // anderer Decks (die stecken physisch genauso in einem Deck).
  const deckCardRows = await selectAll<{ name: string }>(() =>
    supabase.from("deck_cards").select("name").eq("user_id", user.id).order("id")
  );

  const { data: existingDecks } = await supabase
    .from("decks")
    .select("commander_name")
    .eq("user_id", user.id)
    .not("commander_name", "is", null);
  const existingCommanders = new Set(
    (existingDecks ?? []).map((d) => d.commander_name.toLowerCase())
  );

  const usedCountByName = new Map<string, number>();
  for (const r of deckCardRows) {
    const key = r.name.toLowerCase();
    usedCountByName.set(key, (usedCountByName.get(key) ?? 0) + 1);
  }

  // Je Kartenname zusammenfassen: Exemplare können auf mehrere Zeilen
  // verteilt sein (Ordner, Foil, verschiedene Drucke) – sonst würden
  // verbaute Karten mehrfach abgezogen bzw. die Karte doppelt angeboten.
  const byName = new Map<string, Omit<PoolCard, "available">>();
  for (const c of collectionCards) {
    const key = c.name.toLowerCase();
    const prev = byName.get(key);
    const uncommon = c.rarity === "uncommon" || !!prev?.uncommon;
    if (prev) byName.set(key, { ...prev, uncommon, quantity: prev.quantity + c.quantity });
    else byName.set(key, { ...c, uncommon });
  }

  const pool: PoolCard[] = Array.from(byName.values())
    .map((c) => {
      const key = c.name.toLowerCase();
      const used = usedCountByName.get(key) ?? 0;
      const available = BASIC_LANDS.has(key) ? c.quantity : Math.max(0, c.quantity - used);
      return { ...c, available };
    })
    .filter((c) => c.available > 0);

  if (pool.length < 20) {
    return jsonResponse(
      {
        error:
          `Zu wenige freie Karten in deiner Sammlung (${pool.length} verfügbar, mindestens 20 nötig). ` +
          "Karten, die schon in einem anderen Deck verbaut sind, zählen nicht als frei.",
      },
      400
    );
  }

  const anthropic = new Anthropic();

  // 60-Karten-Formate: kein Commander, dafür Kopien und Sideboard
  if (!format.commander) {
    const colors = Array.from(new Set(Array.isArray(body?.colors) ? body.colors : [])).filter((c): c is string => typeof c === "string" && /^[WUBRG]$/.test(c));
    if (colors.length > 3) return jsonResponse({ error: "Höchstens drei Farben wählen." }, 400);
    return ndjsonStream((send) => constructedDeck({ supabase, userId: user.id, anthropic, send, format, colors, pool }));
  }

  const bracketInfo = isCommander ? BRACKET_RULES[bracket] : { name: format.label, rules: VARIANT_RULES[format.key] ?? "" };
  const slots = format.size - 1; // Karten neben dem Commander
  const claudeTimeout = isCommander ? undefined : VARIANT_TIMEOUT_MS;
  const goal = isCommander
    ? `Du kennst das offizielle Bracket-System (Beta 2026). Ziel-Bracket: ${bracketInfo.name}. Regeln: ${bracketInfo.rules}`
    : `Format: ${bracketInfo.rules} Der Pool enthält nur Karten, die in diesem Format erlaubt sind.`;

  // Varianten: nur im Format erlaubte Karten (Commander-Pool wie bisher ungeprüft).
  const noLead = new Set<string>(); // Duel: nur als Commander verboten („restricted“)
  const leadOnly = new Set<string>(); // Pauper Commander: Uncommons nur als Commander
  async function legalOnly(cards: PoolCard[], send: Send): Promise<PoolCard[]> {
    if (isCommander) return cards;
    send({ type: "status", message: `Prüfe, welche Karten in ${format.label} erlaubt sind...` });
    const ids = cards.filter((c) => c.scryfall_id).map((c) => c.scryfall_id as string);
    const status = await formatStatus(ids, format.key, [], (done, all) =>
      send({ type: "status", message: `Prüfe, welche Karten in ${format.label} erlaubt sind (${done}/${all})...` }),
    );
    if (!status) throw new Error("Scryfall ist gerade nicht erreichbar - bitte später nochmal versuchen.");
    return cards.filter((c) => {
      const s = c.scryfall_id ? status[c.scryfall_id] : undefined;
      if (s === "restricted") noLead.add(c.name);
      if (s === "legal" || s === "restricted") return true;
      if (format.key !== "paupercommander" || s === "banned" || !c.uncommon) return false;
      leadOnly.add(c.name);
      return true;
    });
  }

  // ---------------------------------------------------------------
  // Phase 1: Commander-Wahl (kein commanderName im Request).
  // Kompakter Prompt (Pool ohne Oracle-Texte), kleiner Output - schnell.
  // ---------------------------------------------------------------
  if (!commanderName) {
    const candidates = pool.filter((c) => canLead(c, format));
    if (candidates.length === 0) {
      return jsonResponse(
        { error: `Keine freie Karte in deiner Sammlung gefunden, die in ${format.label} Commander sein kann.` },
        400
      );
    }

    return ndjsonStream(async (send) => {
      send({
        type: "status",
        message: `Phase 1/2: Wähle den besten Commander (${candidates.length} Kandidaten, ${pool.length} freie Karten)...`,
      });

      const legal = await legalOnly(pool, send);
      const leaders = legal.filter((c) => canLead(c, format) && !noLead.has(c.name));
      if (!leaders.length) {
        send({ type: "error", error: `Keine freie Karte gefunden, die in ${format.label} Commander sein darf.` });
        return;
      }

      const gameChangerNames = isCommander ? await fetchGameChangerNames().catch(() => [] as string[]) : [];
      const gcTag = gameChangerTag(gameChangerNames);

      send({ type: "status", message: "Suche verifizierte Combos in deiner Sammlung..." });
      const nonBasicNames = Array.from(
        new Set(legal.filter((c) => !leadOnly.has(c.name) && !BASIC_LANDS.has(c.name.toLowerCase())).map((c) => c.name))
      );
      const poolCombos = await findCombos(nonBasicNames, []);
      const comboSummary = (poolCombos?.included ?? [])
        .slice(0, MAX_COMBO_LINES)
        .map((c) => `${c.cards.join(" + ")} => ${c.produces.join(", ")}`)
        .join("\n");

      const candidateList = leaders
        .map((c) => {
          const colors = (c.colors ?? []).join("") || "C";
          const deckHint = existingCommanders.has(c.name.toLowerCase()) ? " [hat schon ein Deck]" : "";
          return `${c.name}${deckHint} | ${colors} | ${(c.oracle_text ?? "").replace(/\n/g, " ")}`;
        })
        .join("\n");

      // Bewusst OHNE Oracle-Texte: für die Farb-/Synergie-Abschätzung reichen
      // Name, Typ und Farben - das halbiert die Prompt-Größe dieser Phase.
      const poolOverview = legal
        .filter((c) => !leadOnly.has(c.name))
        .map((c) => {
          const gc = gcTag(c.name);
          return `${c.name}${gc} | ${c.type_line ?? "?"} | ${(c.colors ?? []).join("") || "C"}`;
        })
        .join("\n");

      send({ type: "status", message: "Claude bewertet die Commander-Kandidaten..." });

      const text = await runClaude(
        anthropic,
        send,
        {
          model: "claude-sonnet-4-6",
          max_tokens: 16000,
          thinking: { type: "adaptive" },
          output_config: {
            // "low" statt "medium": bei medium dachte Sonnet über grosse
            // Sammlungen minutenlang nach und riss das Vercel-Zeitlimit.
            effort: "low",
            format: {
              type: "json_schema",
              schema: {
                type: "object",
                properties: {
                  commanderName: {
                    type: "string",
                    description: "Exakter Name des besten Commanders aus der Kandidatenliste.",
                  },
                  reasoning: {
                    type: "string",
                    description: "2-4 Sätze Deutsch: warum dieser Commander mit diesem Pool am stärksten ist.",
                  },
                  alternativeCommanders: {
                    type: "array",
                    description: "2-3 alternative Kandidaten aus der Liste.",
                    items: {
                      type: "object",
                      properties: {
                        name: { type: "string", description: "Exakter Name aus der Kandidatenliste" },
                        reasoning: { type: "string", description: "1-2 Sätze Deutsch." },
                      },
                      required: ["name", "reasoning"],
                      additionalProperties: false,
                    },
                  },
                },
                required: ["commanderName", "reasoning", "alternativeCommanders"],
                additionalProperties: false,
              },
            },
          },
          system:
            `Du bist ein erfahrener Magic: The Gathering Deckbau-Experte für ${format.label}. ${goal}\n\n` +
            "Du bekommst die Commander-Kandidaten des Nutzers (mit Oracle-Text), eine kompakte Übersicht " +
            "seines freien Kartenpools (Name, Typ, Farben; [GC] = Game Changer, [GC-Mana] = Game Changer mit schnellem Mana) und verifizierte Combos aus " +
            "dem Pool. Wähle den Kandidaten, mit dem sich aus diesem Pool das stärkste Deck für das " +
            `${isCommander ? "Ziel-Bracket" : "Format"} bauen lässt: genug` +
            " passende Synergie-Karten in seiner Farbidentität, nutzbare " +
            "Combos, klarer Gameplan. Bevorzuge Kandidaten ohne [hat schon ein Deck]. Wähle NUR Namen aus " +
            "der Kandidatenliste.",
          messages: [
            {
              role: "user",
              content:
                `Commander-Kandidaten (Name | Farbidentität | Oracle-Text):\n${candidateList}\n\n` +
                `Freier Kartenpool (Name [GC?] | Typ | Farben):\n${poolOverview}\n\n` +
                `Verifizierte Combos aus dem Pool (Karten => Effekt):\n${comboSummary || "keine gefunden"}`,
            },
          ],
        },
        "Claude bewertet die Commander-Kandidaten...",
        claudeTimeout
      );

      const parsed: {
        commanderName: string;
        reasoning: string;
        alternativeCommanders: { name: string; reasoning: string }[];
      } = JSON.parse(text);

      const chosen = leaders.find((c) => c.name.toLowerCase() === parsed.commanderName?.toLowerCase());
      if (!chosen) {
        send({ type: "error", error: "Claude hat einen Commander gewählt, der nicht in deiner Sammlung ist - bitte nochmal versuchen." });
        return;
      }

      const alternativeCommanders = (parsed.alternativeCommanders ?? [])
        .filter((a) => a?.name && a.name.toLowerCase() !== chosen.name.toLowerCase())
        .map((a) => {
          const match = leaders.find((c) => c.name.toLowerCase() === a.name.toLowerCase());
          return match ? { name: match.name, imageUrl: match.image_url, reasoning: a.reasoning } : null;
        })
        .filter((a): a is { name: string; imageUrl: string | null; reasoning: string } => a !== null)
        .slice(0, 3);

      send({
        type: "result",
        phase: "commander",
        commander: { name: chosen.name, imageUrl: chosen.image_url },
        reasoning: parsed.reasoning,
        alternativeCommanders,
      });
    });
  }

  // ---------------------------------------------------------------
  // Phase 2: Deckbau für einen festen Commander.
  // Pool ist auf die Farbidentität gefiltert - deutlich kleinerer Prompt.
  // ---------------------------------------------------------------
  const { card, imageUrl, error } = await fetchCardByName(commanderName);
  if (!card) return jsonResponse({ error: error ?? "Commander nicht gefunden" }, 404);
  if (!isCommander) {
    const status = await formatStatus([card.id], format.key, [card.id]);
    if (!status) return jsonResponse({ error: "Scryfall ist gerade nicht erreichbar - bitte später nochmal versuchen." }, 503);
    if (status[card.id] !== "legal") return jsonResponse({ error: `${card.name} darf in ${format.label} nicht Commander sein.` }, 400);
  }
  const identity = card.color_identity ?? card.colors ?? [];
  const commander = { name: card.name, imageUrl, identity, oracle: card.oracle_text ?? "" };

  const colorPool = pool
    .filter((c) => c.name.toLowerCase() !== card.name.toLowerCase())
    .filter((c) => fitsColors(c, identity));

  if (colorPool.length < 20) {
    return jsonResponse(
      {
        error: `Zu wenige freie, farblich passende Karten für ${card.name} (${colorPool.length} gefunden, mindestens 20 nötig).`,
      },
      400
    );
  }

  return ndjsonStream(async (send) => {
    // Pauper Commander: Uncommons im Pool kommen nur als Commander infrage
    const deckPool = await legalOnly(format.key === "paupercommander" ? colorPool.map((c) => ({ ...c, uncommon: false })) : colorPool, send);
    if (deckPool.length < 20) {
      send({ type: "error", error: `Zu wenige freie, in ${format.label} erlaubte Karten für ${commander.name} (${deckPool.length} gefunden, mindestens 20 nötig).` });
      return;
    }
    send({
      type: "status",
      message: `Phase 2/2: Baue ${bracketInfo.name}-Deck für ${commander.name} (${deckPool.length} passende Karten)...`,
    });

    const gameChangerNames = isCommander ? await fetchGameChangerNames().catch(() => [] as string[]) : [];
    const gcTag = gameChangerTag(gameChangerNames);

    send({ type: "status", message: "Suche verifizierte Combos für diesen Pool..." });
    const nonBasicNames = Array.from(
      new Set(deckPool.filter((c) => !BASIC_LANDS.has(c.name.toLowerCase())).map((c) => c.name))
    );
    const poolCombos = await findCombos(nonBasicNames, [commander.name]);
    const comboSummary = (poolCombos?.included ?? [])
      .slice(0, MAX_COMBO_LINES)
      .map((c) => `${c.cards.join(" + ")} => ${c.produces.join(", ")}`)
      .join("\n");

    const cardList = deckPool
      .map((c) => {
        const colors = (c.colors ?? []).join("") || "C";
        const gc = gcTag(c.name);
        const qty = c.available > 1 ? ` (x${c.available})` : "";
        const text = c.oracle_text ? ` | ${c.oracle_text.slice(0, 140).replace(/\n/g, " ")}` : "";
        return `${c.name}${gc}${qty} | ${c.type_line ?? "?"} | CMC ${c.cmc ?? 0} | ${colors}${text}`;
      })
      .join("\n");

    send({ type: "status", message: `Claude baut das Deck für ${commander.name}...` });

    const text = await runClaude(
      anthropic,
      send,
      {
        model: "claude-sonnet-4-6",
        // Thinking-Tokens zählen in max_tokens mit - reichlich Luft lassen.
        max_tokens: 32000,
        thinking: { type: "adaptive" },
        output_config: {
          // "low" statt "medium": bei medium dachte Sonnet über grosse
          // Sammlungen minutenlang nach und riss das Vercel-Zeitlimit.
          effort: "low",
          format: {
            type: "json_schema",
            schema: {
              type: "object",
              properties: {
                deckName: {
                  type: "string",
                  description: "Kurzer, einprägsamer Deckname auf Deutsch (max. 40 Zeichen).",
                },
                strategy: {
                  type: "string",
                  description:
                    "Deck-Strategie auf Deutsch (3-5 Sätze): Gameplan, wie das Deck gewinnt, warum dieser Commander.",
                },
                bracketJustification: {
                  type: "string",
                  description: !isCommander
                    ? `2-3 Sätze Deutsch: wie gut das Deck zum Format ${format.label} passt.`
                    : "2-3 Sätze Deutsch: warum das Deck ins Ziel-Bracket passt (Game-Changer-Anzahl, Combos, Tempo) " +
                    "und wo es innerhalb des Brackets steht.",
                },
                improvementAdvice: {
                  type: "string",
                  description:
                    "Konkrete Einschätzung auf Deutsch, wie das Deck über die verfügbaren Karten hinaus deutlich " +
                    "stärker würde: welche konkreten Karten (auch Nicht-Sammlung) sich lohnen, was im Pool knapp ist, " +
                    "welche Karten sich aus anderen Decks freizumachen lohnen. Beginne mit 'Meiner Meinung nach...'. " +
                    "3-6 Sätze mit Kartennamen, nicht allgemein.",
                },
                cards: {
                  type: "array",
                  description: `Die ${slots} Karten des Decks (ohne Commander). Basics dürfen quantity > 1 haben.`,
                  items: {
                    type: "object",
                    properties: {
                      name: { type: "string", description: "Exakter Kartenname aus der Pool-Liste" },
                      quantity: {
                        type: "integer",
                        description: "Anzahl (mindestens 1) - nur bei Standardländern größer 1, sonst immer 1.",
                      },
                      category: {
                        type: "string",
                        enum: ["Land", "Ramp", "Removal", "Kartenvorteil", "Wincon", "Synergie", "Sonstiges"],
                      },
                    },
                    required: ["name", "quantity", "category"],
                    additionalProperties: false,
                  },
                },
              },
              required: ["deckName", "strategy", "bracketJustification", "improvementAdvice", "cards"],
              additionalProperties: false,
            },
          },
        },
        system:
          `Du bist ein erfahrener Magic: The Gathering Deckbuilder für ${format.label}. ${goal}\n\n` +
          `${format.size === 100 ? BUILD_GUIDELINES : SMALL_GUIDELINES}\n\n` +
          `Baue das Deck (genau bis zu ${slots} Karten inkl. Standardländern, ohne Commander) AUSSCHLIESSLICH aus ` +
          "der Pool-Liste - erfinde keine Karten. Standardländer (Plains/Island/Swamp/Mountain/Forest/Wastes) " +
          "dürfen mehrfach vorkommen (bis zur angegebenen Anzahl x…), alle anderen Karten genau einmal. " +
          (isCommander
            ? "Karten mit [GC] und [GC-Mana] sind offizielle Game Changer - halte die Limits des Ziel-Brackets strikt ein. "
            : "") +
          "Wenn der Pool nicht genug hergibt (z. B. cEDH ohne Fast Mana), baue das " +
          "bestmögliche Deck und sag das ehrlich in bracketJustification und improvementAdvice.",
        messages: [
          {
            role: "user",
            content:
              `Commander: ${commander.name} (Farbidentität: ${identity.join("") || "farblos"})\n` +
              `Oracle-Text Commander: ${commander.oracle}\n\n` +
              `Freier Kartenpool (Name [GC?] (xAnzahl) | Typ | CMC | Farben | Text):\n${cardList}\n\n` +
              `Verifizierte Combos aus dem Pool (Karten => Effekt):\n${comboSummary || "keine gefunden"}`,
          },
        ],
      },
      `Claude baut das Deck für ${commander.name}...`,
      claudeTimeout
    );

    const parsed: {
      deckName: string;
      strategy: string;
      bracketJustification: string;
      improvementAdvice: string;
      cards: { name: string; quantity: number; category: string }[];
    } = JSON.parse(text);

    // Kartenliste gegen Pool, Farbidentität und Mengen validieren.
    const poolByName = new Map(deckPool.map((c) => [c.name.toLowerCase(), c]));
    const seen = new Set<string>();
    const cards = [];
    let totalCount = 0;
    for (const entry of parsed.cards ?? []) {
      const key = entry.name?.toLowerCase();
      if (!key || seen.has(key)) continue;
      const match = poolByName.get(key);
      if (!match) continue;
      seen.add(key);
      const isBasic = BASIC_LANDS.has(key);
      const quantity = isBasic
        ? Math.min(Math.max(1, Math.floor(entry.quantity ?? 1)), match.available, slots - totalCount)
        : 1;
      if (quantity < 1) continue;
      cards.push({
        name: match.name,
        scryfall_id: match.scryfall_id,
        image_url: match.image_url,
        quantity,
        category: entry.category,
        type_line: match.type_line,
        cmc: match.cmc,
        colors: match.colors,
      });
      totalCount += quantity;
      if (totalCount >= slots) break;
    }

    send({ type: "status", message: isCommander ? "Verifiziere Bracket-Einstufung und Combos..." : "Suche Combos im Deck..." });

    const finalNames = cards.map((c) => c.name);
    const [combos, bracketFlags] = await Promise.all([
      findCombos(finalNames, [commander.name]),
      isCommander ? estimateBracketFlags(finalNames, [commander.name]) : null,
    ]);

    // Unabhängige, regelbasierte Gegenprüfung der Bracket-Einstufung –
    // dieselben Regeln und Daten wie auf der Deck-Seite.
    const bracketCheck = !isCommander ? null : analyzeBracket(
      [
        ...cards.map((c) => ({
          name: c.name,
          type_line: c.type_line,
          oracle_text: poolByName.get(c.name.toLowerCase())?.oracle_text ?? null,
          is_commander: false,
        })),
        { name: commander.name, type_line: "Legendary Creature", oracle_text: null, is_commander: true },
      ],
      gameChangerNames,
      bracketExtras(bracketFlags, combos)
    );

    const deckResult = {
      type: "result",
      phase: "deck",
      commander: { name: commander.name, imageUrl: commander.imageUrl, colorIdentity: identity },
      deckName: parsed.deckName,
      strategy: parsed.strategy,
      format: format.key,
      targetBracket: isCommander ? bracket : null,
      bracketJustification: parsed.bracketJustification,
      bracketCheck: bracketCheck && {
        bracket: bracketCheck.bracket,
        label: bracketCheck.label,
        gameChangers: bracketCheck.gameChangers,
        reasons: bracketCheck.reasons,
      },
      improvementAdvice: parsed.improvementAdvice,
      cards,
      totalCount,
      combos,
    };

    // Ergebnis speichern – die Abfrage hat Geld gekostet und soll später
    // wieder abrufbar sein (Tabelle ai_results, Migration 013).
    const { data: savedRow, error: saveError } = await supabase
      .from("ai_results")
      .insert({
        user_id: user.id,
        kind: "deck_generator",
        title: `${parsed.deckName} (${commander.name})`,
        params: { format: format.key, ...(isCommander ? { bracket } : {}), commanderName: commander.name },
        result: deckResult,
        model: "claude-sonnet-4-6",
      })
      .select("id, created_at")
      .single();
    if (saveError) console.error("Generator-Ergebnis nicht gespeichert", saveError);

    send({ ...deckResult, savedId: savedRow?.id ?? null, savedAt: savedRow?.created_at ?? null });
  });
}

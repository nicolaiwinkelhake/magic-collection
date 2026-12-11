import Anthropic from "@anthropic-ai/sdk";
import type { ComboDetail } from "@/lib/commanderSpellbook";

// Spielanleitung für eine Combo: Claude erklärt die (englischen) Schritte von
// Commander Spellbook auf Deutsch – Aufbau, Ablauf, Tipps und Schwachstellen.
// Das Ergebnis gilt pro Combo und wird global gespeichert (scryfall_cache),
// es entsteht also nur einmal ein API-Aufruf je Combo.

export const GUIDE_MODEL = "claude-opus-5-5";

export type ComboGuide = {
  summary: string;
  setup: string[];
  steps: string[];
  finish: string;
  tips: string[];
  risks: string[];
};

const SCHEMA = {
  type: "object",
  properties: {
    summary: { type: "string", description: "1–2 Sätze Deutsch: was die Combo macht und warum sie stark ist." },
    setup: { type: "array", items: { type: "string" }, description: "Voraussetzungen auf Deutsch: welche Karte wo liegen muss, wie viel Mana nötig ist." },
    steps: { type: "array", items: { type: "string" }, description: "Ablauf Schritt für Schritt auf Deutsch, je Eintrag ein Schritt. Kartennamen englisch lassen." },
    finish: { type: "string", description: "1–2 Sätze Deutsch: wie man damit das Spiel gewinnt (ggf. welche weitere Karte als Abschluss nötig ist)." },
    tips: { type: "array", items: { type: "string" }, description: "2–4 praktische Tipps: Teile suchen (Tutoren), Reihenfolge, Timing, Schutz." },
    risks: { type: "array", items: { type: "string" }, description: "2–3 Schwachstellen: womit Gegner die Combo stoppen können." },
  },
  required: ["summary", "setup", "steps", "finish", "tips", "risks"],
  additionalProperties: false,
} as const;

const ZONE: Record<string, string> = { B: "Spielfeld", H: "Hand", G: "Friedhof", E: "Exil", L: "Bibliothek", C: "Kommandozone" };

export function buildGuidePrompt(combo: ComboDetail, oracle: Map<string, string>): string {
  return [
    "Du bist ein erfahrener Commander-(EDH-)Spieler und erklärst einem Mitspieler eine Combo verständlich auf Deutsch.",
    "Halte dich strikt an die Kartentexte und die Schritte unten; erfinde keine Interaktionen. Kartennamen bleiben englisch.",
    "",
    "KARTEN:",
    ...combo.cards.map((c) => `- ${c.name} (${c.typeLine}; zu Beginn: ${c.zones.map((z) => ZONE[z] ?? z).join("/") || "egal"}${c.mustBeCommander ? "; muss Commander sein" : ""})\n  ${(oracle.get(c.name) ?? "").replace(/\n/g, " / ")}`),
    "",
    combo.manaNeeded ? `Benötigtes Mana: ${combo.manaNeeded}` : "",
    combo.easyPrerequisites ? `Einfache Voraussetzungen: ${combo.easyPrerequisites}` : "",
    combo.notablePrerequisites ? `Besondere Voraussetzungen: ${combo.notablePrerequisites}` : "",
    "SCHRITTE (Commander Spellbook):",
    ...combo.steps.map((s, i) => `${i + 1}. ${s}`),
    "",
    `ERGEBNIS: ${combo.produces.join(", ")}`,
  ]
    .filter((l) => l !== "")
    .join("\n");
}

export async function generateGuide(prompt: string): Promise<ComboGuide | null> {
  const client = new Anthropic();
  const response = await client.beta.messages.create({
    model: GUIDE_MODEL,
    max_tokens: 8000,
    output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
    // Bei einer Sicherheitsablehnung automatisch auf ein anderes Modell ausweichen.
    betas: ["server-side-fallback-2026-06-01"],
    fallbacks: [{ model: "claude-opus-4-8" }],
    messages: [{ role: "user", content: prompt }],
  });
  if (response.stop_reason === "refusal" || response.stop_reason === "max_tokens") return null;
  const text = response.content.find((b) => b.type === "text");
  if (!text || text.type !== "text") return null;
  return JSON.parse(text.text) as ComboGuide;
}

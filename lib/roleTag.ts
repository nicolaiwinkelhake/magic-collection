// Kurze Rollen-Marke für Tauschvorschläge (rein, getestet): Was macht die
// Karte im Deck? Erst die erkannten Rollen (Ramp, Removal, …), sonst der
// Kartentyp – damit man sieht, was rausgeht und was reinkommt.
import { ROLE_LABEL, type CardRole } from "@/lib/cardRoles";

const TYPES: Array<[RegExp, string]> = [
  [/\bCreature\b/, "Kreatur"],
  [/\bPlaneswalker\b/, "Planeswalker"],
  [/\bBattle\b/, "Schlacht"],
  [/\bInstant\b/, "Spontanzauber"],
  [/\bSorcery\b/, "Hexerei"],
  [/\bArtifact\b/, "Artefakt"],
  [/\bEnchantment\b/, "Verzauberung"],
  [/\bLand\b/, "Land"],
];

export function roleTags(roles: CardRole[] | null | undefined, typeLine: string | null | undefined, max = 2): { labels: string[]; isRole: boolean } {
  const r = (roles ?? []).filter((x) => ROLE_LABEL[x]).slice(0, max).map((x) => ROLE_LABEL[x]);
  if (r.length) return { labels: r, isRole: true };
  const front = (typeLine ?? "").split(" // ")[0];
  const t = TYPES.find(([re]) => re.test(front));
  return { labels: t ? [t[1]] : [], isRole: false };
}

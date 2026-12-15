// Druck einer erkannten Karte bestimmen (rein, getestet). Statt nur das
// Artwork zu vergleichen, wird alles genutzt, was von der Karte gelesen
// werden konnte:
// - Sammlernummer und/oder Set-Kürzel aus der Infozeile – auch wenn nur eins
//   davon lesbar war, grenzt es die Drucke ein (oft schon auf genau einen)
// - Bild-Fingerabdruck (Kopf mit Rahmen, Artwork, unterer Teil) unter den
//   übrigen Drucken; bei wenigen Kandidaten genügt ein kleinerer Vorsprung
import { hamming, type CardHash } from "@/lib/imageHash";

export type PrintCand = { id: string; set?: string; collectorNumber?: string; hash?: CardHash | null };
export type PartialInfo = { set?: string | null; number?: string | null };
export type PrintChoice<T> = { best: T; by: "nummer+set" | "nummer" | "set" | "bild" } | null;

/** Sammlernummer vergleichbar machen: führende Nullen weg, nur die Ziffern ("007a" → "7"). */
export const normNumber = (n: string | null | undefined) => (n ?? "").replace(/^0+/, "").replace(/\D+$/, "").toLowerCase();

export function narrowPrints<T extends PrintCand>(prints: T[], info: PartialInfo | null | undefined): { list: T[]; by: Array<"nummer" | "set"> } {
  let list = prints;
  const by: Array<"nummer" | "set"> = [];
  const num = normNumber(info?.number);
  if (num) {
    const hit = list.filter((p) => normNumber(p.collectorNumber) === num);
    if (hit.length) {
      list = hit;
      by.push("nummer");
    }
  }
  const set = info?.set?.toLowerCase();
  if (set) {
    const hit = list.filter((p) => p.set?.toLowerCase() === set);
    if (hit.length) {
      list = hit;
      by.push("set");
    }
  }
  return { list, by };
}

/**
 * Bester Druck aus Infozeile + Bild. Liefert nur ein Ergebnis, wenn es
 * eindeutig ist; sonst null (dann bleibt der vermutete Druck stehen).
 */
export function choosePrint<T extends PrintCand>(prints: T[], camHash: CardHash | null, info?: PartialInfo | null): PrintChoice<T> {
  if (!prints.length) return null;
  const { list, by } = narrowPrints(prints, info);
  if (list.length === 1 && by.length) return { best: list[0], by: by.length === 2 ? "nummer+set" : by[0] };
  if (!camHash) return null;
  const scored = list
    .filter((p): p is T & { hash: CardHash } => !!p.hash)
    .map((p) => ({ p, d: hamming(camHash, p.hash) }))
    .sort((a, b) => a.d - b.d);
  if (!scored.length) return null;
  // eingegrenzt (Set oder Nummer passt schon) → kleinerer Vorsprung reicht
  const narrowed = by.length > 0 && list.length < prints.length;
  const maxDist = narrowed ? 72 : 60;
  const margin = narrowed ? 5 : 8;
  if (scored[0].d > maxDist) return null;
  if (scored.length > 1 && scored[1].d - scored[0].d < margin) return null;
  return { best: scored[0].p, by: "bild" };
}

export type FallbackCand = PrintCand & { setType?: string | null; releasedAt?: string | null };

// Reguläre Erweiterungen (Erstdruck) vor Nachdrucken aus Commander-, Masters-,
// Duel-Deck- oder Sonderprodukten. Auswertung der Scanner-Korrekturen: Ohne
// lesbare Infozeile war fast immer der Erstdruck gemeint, gewählt wurde ein Reprint.
const PRIMARY_SET_TYPES = new Set(["expansion", "core"]);

/** Gleich lange Nummern, die sich in höchstens einer Ziffer unterscheiden ("235" ≈ "231"). */
function nearNumber(read: string, n: string): boolean {
  if (read.length !== n.length) return false;
  let diff = 0;
  for (let i = 0; i < read.length; i++) if (read[i] !== n[i]) diff++;
  return diff <= 1;
}

/**
 * Ersatzwahl, wenn Infozeile und Bild den Druck nicht eindeutig bestimmen
 * (z. B. alte Karten ohne Set-Kürzel, gleiches Artwork im Reprint):
 * 1. teilweise gelesene Nummer (mind. 2 Ziffern), passt zu genau einem Druck
 *    bis auf eine Ziffer – oder sie ist die Ziffernfolge eines Set-Kürzels ("22" → J22)
 * 2. sonst der älteste Druck aus einer regulären Erweiterung bzw. einem Grundset
 * Mit Kamerabild nur unter den Drucken, die ihm ähnlich sehen (gleiches Artwork,
 * gleicher Rahmen) – sonst gewann z. B. „Legends“ mit ganz anderem Bild gegen den
 * Masters-25-Druck, den das Foto zeigt. Bleiben dann nur Nachdrucke ohne reguläre
 * Erweiterung, der älteste davon (The List zuletzt – das entscheidet die Symbolprüfung).
 * Liefert null, wenn nichts davon greift (dann bleibt der vermutete Druck).
 */
export function fallbackPrint<T extends FallbackCand>(prints: T[], info?: PartialInfo | null, camHash?: CardHash | null): T | null {
  if (prints.length < 2) return null;
  const look = camHash ? lookAlike(prints, camHash) : null;
  if (look) {
    const pick = fallbackPrint(look, info);
    if (pick) return pick;
    const byAge = [...look].sort((a, b) => Number(a.set === "plst") - Number(b.set === "plst") || (a.releasedAt ?? "9999").localeCompare(b.releasedAt ?? "9999"));
    return byAge[0] ?? null;
  }
  const read = normNumber(info?.number);
  if (read.length >= 2) {
    const near = prints.filter((p) => nearNumber(read, normNumber(p.collectorNumber)));
    if (near.length === 1) return near[0];
    const bySet = prints.filter((p) => (p.set ?? "").replace(/\D/g, "") === read);
    if (bySet.length === 1) return bySet[0];
  }
  const primary = prints
    .filter((p) => p.setType && PRIMARY_SET_TYPES.has(p.setType))
    .sort((a, b) => (a.releasedAt ?? "9999").localeCompare(b.releasedAt ?? "9999"));
  return primary[0] ?? null;
}

/** Abstand (Bits), bis zu dem ein Druck dem besten noch „gleich aussieht“ */
export const LOOK_ALIKE = 12;

/**
 * Drucke, die dem Kamerabild am ähnlichsten sehen: höchstens LOOK_ALIKE Bits schlechter
 * als der beste. null, wenn das Bild nichts taugt (bester zu weit weg, zu wenige Fingerabdrücke).
 */
function lookAlike<T extends PrintCand>(prints: T[], camHash: CardHash): T[] | null {
  const scored = prints.filter((p) => p.hash).map((p) => ({ p, d: hamming(camHash, p.hash!) }));
  if (scored.length < 2 || scored.length < prints.length / 2) return null;
  const best = Math.min(...scored.map((s) => s.d));
  if (best > 72) return null;
  return scored.filter((s) => s.d <= best + LOOK_ALIKE).map((s) => s.p);
}

/**
 * „The List“ zu einer erkannten Karte (rein): Diese Nachdrucke tragen Set und
 * Nummer des Originals („CMM-33“). Zuerst der The-List-Druck mit genau dem Set
 * und der Nummer des erkannten Drucks, sonst der einzige The-List-Druck der
 * Karte. Dazu das Original, dessen Aufdruck er trägt (falls unter den Drucken).
 */
export function listPair<T extends PrintCand>(prints: T[], match: PrintCand): { list: T; orig: T | null } | null {
  const lists = prints.filter((p) => p.set?.toLowerCase() === "plst");
  if (!lists.length) return null;
  const code = (p: T) => p.collectorNumber?.match(/^([a-z0-9]+)-0*(\w+)$/i);
  const same = match.set && match.collectorNumber
    ? lists.find((p) => {
        const c = code(p);
        return !!c && c[1].toLowerCase() === match.set!.toLowerCase() && normNumber(c[2]) === normNumber(match.collectorNumber);
      })
    : undefined;
  const list = same ?? (lists.length === 1 ? lists[0] : null);
  if (!list) return null;
  const c = code(list);
  const orig = c ? prints.find((p) => p.set?.toLowerCase() === c[1].toLowerCase() && normNumber(p.collectorNumber) === normNumber(c[2])) ?? null : null;
  return { list, orig };
}

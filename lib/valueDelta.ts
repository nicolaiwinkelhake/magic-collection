// Erklärung des Rests zwischen Gesamtwert-Änderung und reiner Preisänderung.
// „Entfernt“/„neu“ nur, wenn die Anzahl Exemplare das auch zeigt
// (card_count im Wertverlauf, ab Migration 062).
import { formatEur } from "@/lib/format";

const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : "±"}${formatEur(Math.abs(n))}`;

export function restLabel(rest: number | null, startCount?: number | null, endCount?: number | null): string {
  if (rest === null) return "inkl. neuer und entfernter Karten";
  if (Math.abs(rest) < 0.01) return "keine neuen Karten – nur Preisänderungen";
  const known = startCount != null && endCount != null;
  const diff = known ? endCount! - startCount! : null;
  if (rest > 0 && diff != null && diff > 0) return `davon ${signed(rest)} durch neue Karten`;
  if (rest < 0 && diff != null && diff < 0) return `davon ${signed(rest)} durch entfernte Karten`;
  if (rest > 0 && diff == null) return `davon ${signed(rest)} durch neue Karten (oder erstmals mit Preis)`;
  return `Rest ${signed(rest)}: Preis- und Bestandsänderungen`;
}

// Alle Einträge derselben Karte beim selben Besitzer: andere Editionen,
// Foil/Nicht-Foil (rein, getestet). Für „Deine Versionen“ im Kartendetail.

type VersionCard = {
  id: string;
  user_id: string;
  name: string;
  set_code: string | null;
  collector_number: string | null;
  foil: boolean;
};

const key = (name: string) => name.trim().toLowerCase();

/** Sortiert nach Set, Nummer, Foil – die Reihenfolge bleibt beim Antippen gleich. */
export function versionsOf<T extends VersionCard>(card: T, pool: T[]): T[] {
  const name = key(card.name);
  return pool
    .filter((c) => c.user_id === card.user_id && key(c.name) === name)
    .sort(
      (a, b) =>
        (a.set_code ?? "").localeCompare(b.set_code ?? "") ||
        (a.collector_number ?? "").localeCompare(b.collector_number ?? "", undefined, { numeric: true }) ||
        Number(a.foil) - Number(b.foil) ||
        a.id.localeCompare(b.id),
    );
}

/** Zugeklappt: die ersten `limit` Versionen, die gerade gezeigte ist immer dabei. */
export function visibleVersions<T extends { id: string }>(versions: T[], currentId: string, limit: number): T[] {
  if (versions.length <= limit) return versions;
  const head = versions.slice(0, limit);
  if (head.some((c) => c.id === currentId)) return head;
  const current = versions.find((c) => c.id === currentId);
  return current ? [...head.slice(0, limit - 1), current] : head;
}

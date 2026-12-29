// Viele Zeilen per ID löschen. Supabase schreibt `.in("id", …)` in die Adresse
// der Anfrage; ab mehreren hundert IDs ist sie zu lang und wird mit
// „400 Bad Request“ abgelehnt (700 Karten ≈ 26 000 Zeichen). Daher in Paketen.
import { retryTransient } from "@/lib/dbErrors";

export const DELETE_CHUNK = 200;

/**
 * Ruft `run` je Paket auf (nacheinander) und bricht beim ersten Fehler ab.
 * `done` zählt die IDs der bereits erledigten Pakete – auch im Fehlerfall.
 */
export async function deleteInChunks(
  ids: string[],
  run: (chunk: string[]) => PromiseLike<{ error: { message: string } | null }>,
): Promise<{ done: number; error: string | null }> {
  const unique = Array.from(new Set(ids));
  let done = 0;
  for (let i = 0; i < unique.length; i += DELETE_CHUNK) {
    const chunk = unique.slice(i, i + DELETE_CHUNK);
    try {
      // Löschen ist wiederholbar: bei kurzer Überlastung still noch einmal
      await retryTransient(async () => {
        const { error } = await run(chunk);
        if (error) throw new Error(error.message);
      });
    } catch (e) {
      return { done, error: e instanceof Error ? e.message : String(e) };
    }
    done += chunk.length;
  }
  return { done, error: null };
}

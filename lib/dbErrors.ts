// Kurzzeitige Datenbankfehler (Zeitlimit, Verbindung weg) abfangen: einmal
// still wiederholen und sonst eine verständliche Meldung statt der rohen
// englischen Postgres-Nachricht zeigen.
import { isTransient } from "@/lib/catalogState";

/** Führt `run` aus und wiederholt es bei kurzzeitigen Fehlern nach einer Pause (insgesamt `tries` Versuche). */
export async function retryTransient<T>(run: () => Promise<T>, tries = 2, waitMs = 1500): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await run();
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      if (attempt >= tries || !isTransient(message)) throw e;
      await new Promise((r) => setTimeout(r, waitMs * attempt));
    }
  }
}

/** Fehlermeldung für die Anzeige: Überlastung freundlich erklären, andere Fehler unverändert. */
export function loadErrorText(message: string): string {
  if (isTransient(message)) return "Die Datenbank ist gerade ausgelastet. Bitte lade die Seite in ein paar Sekunden neu.";
  return message;
}

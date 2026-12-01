"use client";

// Aufklappbare Hilfe: wie man eine Kartenliste schreibt – besonders, wie man
// eine bestimmte Version (Set + Sammlernummer) angibt und wo man sie findet.
import { useState } from "react";

const EXAMPLES: Array<[string, string]> = [
  ["Sol Ring", "1 Exemplar, egal welche Version"],
  ["3x Sol Ring", "3 Exemplare („3 Sol Ring“ geht auch)"],
  ["Sol Ring (C13) 259", "genau diese Version: Set-Kürzel in Klammern, dann die Nummer"],
  ["Sol Ring (C13)", "irgendeine Karte aus diesem Set"],
  ["Sol Ring (WHO) 245 *F*", "Foil – mit *F* am Ende (oder „(foil)“)"],
  ["Blitzschlag", "deutsche Namen gehen auch"],
];

export function ListFormatHelp() {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.03]">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-xs text-indigo-300">
        <span>ℹ️ So schreibst du die Liste (Version, Nummer, Foil)</span>
        <span aria-hidden>{open ? "▲" : "▼"}</span>
      </button>
      {open && (
        <div className="px-3 pb-3 space-y-3 text-xs text-zinc-300">
          <p>
            Eine Karte pro Zeile: <code className="rounded bg-black/40 px-1 py-0.5">[Anzahl] Name (SET) Nummer *F*</code> – nur der Name ist Pflicht.
          </p>
          <ul className="space-y-1.5">
            {EXAMPLES.map(([ex, what]) => (
              <li key={ex} className="flex flex-col">
                <code className="text-zinc-100">{ex}</code>
                <span className="text-zinc-500">{what}</span>
              </li>
            ))}
          </ul>
          <div className="space-y-1">
            <p className="font-medium text-zinc-200">Wo finde ich Set-Kürzel und Nummer?</p>
            <p className="text-zinc-400">
              <b>Auf der Karte</b> unten links: die Sammlernummer (z. B. „259/342“ – es reicht „259“) und darunter das Set-Kürzel aus drei bis fünf Zeichen (z. B. „C13“). Ältere Karten haben das noch nicht.
            </p>
            <p className="text-zinc-400">
              <b>In der App</b>: Auf jeder Kachel steht unten rechts das Set-Kürzel, in der Kartenansicht Set und Nummer (z. B. „C13 #259“).
            </p>
            <p className="text-zinc-500">Das Set-Kürzel muss in Klammern stehen. „#259“ oder „259/342“ wie auf der Karte werden auch erkannt. Listen aus Moxfield, Archidekt oder MTG Arena haben dieses Format schon.</p>
          </div>
        </div>
      )}
    </div>
  );
}

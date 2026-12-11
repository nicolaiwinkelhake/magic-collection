"use client";

// Leiste für die Mehrfachauswahl: unten fest (auf dem Handy über der
// Tab-Leiste), mit Anzahl, Alle/Keine, Abbrechen und der Aktion.
// Vor dem Ausführen fragt sie nach – Entfernen ist nicht rückgängig zu machen.

import { confirmDialog } from "@/lib/dialogs";

export function SelectionBar({
  count,
  total,
  onToggleAll,
  onCancel,
  onConfirm,
  actionLabel,
  confirmText,
  busy = false,
  overlay = false,
  secondary,
  tone = "danger",
}: {
  count: number;
  total: number;
  onToggleAll: () => void;
  onCancel: () => void;
  onConfirm: () => void;
  /** z. B. "Entfernen" */
  actionLabel: string;
  /** Rückfrage; {n} wird durch die Anzahl ersetzt (leer = ohne Rückfrage) */
  confirmText?: string;
  /** danger = rot mit Rückfrage (Entfernen), primary = Markenfarbe */
  tone?: "danger" | "primary";
  busy?: boolean;
  /** über einem Vollbild-Fenster (z. B. Scanner) statt über der Tab-Leiste */
  overlay?: boolean;
  /** zusätzliche Aktion(en) ohne Rückfrage, z. B. "Ordner", "Deck" */
  secondary?: { label: string; onClick: () => void } | Array<{ label: string; onClick: () => void }>;
}) {
  const allSelected = total > 0 && count === total;
  const extras = Array.isArray(secondary) ? secondary : secondary ? [secondary] : [];
  return (
    <div
      className={`fixed inset-x-0 px-3 animate-[sheet_280ms_cubic-bezier(.2,.8,.2,1)] ${
        overlay
          ? "z-[65] bottom-[calc(1rem+env(safe-area-inset-bottom))]"
          : "z-[45] bottom-[calc(5.5rem+env(safe-area-inset-bottom))] lg:bottom-4" // über dem Installations-Hinweis
      }`}
      role="toolbar"
      aria-label="Auswahl"
    >
      <div className="mx-auto max-w-xl rounded-2xl border border-white/10 bg-zinc-900 p-2.5 shadow-2xl shadow-black/60 space-y-2">
        {/* Zeile 1: beenden · Anzahl · Alle/Keine · Hauptaktion */}
        <div className="flex items-center gap-2">
          <button onClick={onCancel} aria-label="Auswahl beenden" className="shrink-0 grid place-items-center w-10 h-10 rounded-full bg-white/10 hover:bg-white/15">
            ✕
          </button>
          <p className="min-w-0 flex-1 leading-tight" aria-live="polite">
            <span className="text-base font-semibold tabular-nums">{count.toLocaleString("de-DE")}</span>{" "}
            <span className="text-xs text-zinc-400">gewählt</span>
          </p>
          <button
            onClick={onToggleAll}
            aria-pressed={allSelected}
            className="shrink-0 h-10 px-3 rounded-xl border border-indigo-400/40 bg-indigo-500/10 text-sm font-medium text-indigo-200 hover:bg-indigo-500/20 whitespace-nowrap"
          >
            {allSelected ? "Keine" : `Alle ${total.toLocaleString("de-DE")}`}
          </button>
          <button
            onClick={async () => {
              if (!count) return;
              if (confirmText && !(await confirmDialog({ title: withCount(confirmText, count), confirmLabel: actionLabel, danger: tone !== "primary" }))) return;
              onConfirm();
            }}
            disabled={!count || busy}
            className={`shrink-0 rounded-xl h-10 px-3.5 text-sm font-semibold whitespace-nowrap disabled:opacity-40 ${
              tone === "primary" ? "bg-gradient-to-b from-indigo-400 to-indigo-600 shadow-glow" : "bg-red-600 hover:bg-red-500"
            }`}
          >
            {busy ? "…" : actionLabel}
          </button>
        </div>
        {/* Zeile 2: weitere Aktionen gleich breit, bricht bei Bedarf um */}
        {extras.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {extras.map((a) => (
              <button
                key={a.label}
                onClick={a.onClick}
                disabled={!count || busy}
                className="flex-1 min-w-[5.5rem] rounded-xl bg-white/10 hover:bg-white/15 h-10 px-2 text-sm font-medium whitespace-nowrap disabled:opacity-40"
              >
                {a.label}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** Haken-Kreis auf Karten/Zeilen im Auswahlmodus. */
export function SelectCheck({ selected, className = "" }: { selected: boolean; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`grid place-items-center w-6 h-6 rounded-full border-2 text-xs font-bold transition ${
        selected ? "bg-indigo-500 border-indigo-300 text-white" : "bg-black/50 border-zinc-400 text-transparent"
      } ${className}`}
    >
      ✓
    </span>
  );
}

/** "{n} Karten" → "1 Karte" / "3 Karten" (auch Einträge/Eintrag). */
export function withCount(text: string, n: number): string {
  const t = text.replace("{n}", String(n));
  return n === 1 ? t.replace(/\b1 Karten\b/, "1 Karte").replace(/\b1 Einträge\b/, "1 Eintrag") : t;
}

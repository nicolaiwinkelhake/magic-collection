"use client";

// Bausteine der einheitlichen Filter-Bedienung (Sammlung, Wunschliste,
// Katalog, Geteilt, Trade-Browser, Commander-Seite): Chip-Stil, Knopf
// „Filter“ mit Zähler, Filter-Blatt von unten, Abschnitte und Segmente.
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

export const chipCls = (active: boolean) =>
  `shrink-0 max-w-full inline-flex items-center gap-1.5 rounded-full border px-3 h-8 text-xs font-medium transition ${
    active ? "bg-indigo-500/20 border-indigo-400/60 text-white" : "bg-white/5 border-white/10 text-zinc-300 hover:border-white/20"
  }`;

/** Knopf „Filter“ mit Anzahl aktiver Filter (öffnet das Filter-Blatt). */
export function FilterButton({ active, onClick, className = "h-11 rounded-xl" }: { active: number; onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-haspopup="dialog"
      className={`shrink-0 border px-3 inline-flex items-center gap-1.5 text-sm font-semibold transition ${className} ${
        active ? "bg-indigo-500/20 border-indigo-400/60 text-white" : "bg-white/5 border-white/10 text-zinc-200"
      }`}
    >
      <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
        <path d="M4 6h16M7 12h10M10 18h4" />
      </svg>
      Filter
      {active > 0 && <span className="rounded-full bg-indigo-400 text-[11px] font-bold text-zinc-950 px-1.5 leading-[18px]">{active}</span>}
    </button>
  );
}

/** Aktive Filter als Chips mit ✕ (Antippen entfernt den Filter). */
export function ActiveChips({ chips }: { chips: Array<{ key: string; label: string; clear: () => void }> }) {
  return (
    <>
      {chips.map((c) => (
        <button key={c.key} type="button" onClick={c.clear} aria-label={`${c.label} entfernen`} className={chipCls(true)}>
          <span className="min-w-0 truncate">{c.label}</span> <span className="shrink-0 text-indigo-300" aria-hidden>✕</span>
        </button>
      ))}
    </>
  );
}

/** Filter-Blatt: von unten (Handy) bzw. mittig (Desktop), mit Zurücksetzen und Abschluss-Knopf. */
export function FilterSheetFrame({
  onClose,
  onReset,
  resetDisabled,
  doneLabel = "Fertig",
  title = "Filter",
  children,
}: {
  onClose: () => void;
  onReset: () => void;
  resetDisabled: boolean;
  doneLabel?: string;
  title?: string;
  children: ReactNode;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);
  if (!mounted) return null;
  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-black/70" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div
        className="w-full sm:max-w-lg max-h-[88dvh] flex flex-col rounded-t-[2rem] sm:rounded-3xl bg-zinc-900 border border-white/10 pb-[env(safe-area-inset-bottom)] animate-[sheet_280ms_cubic-bezier(.2,.8,.2,1)] sm:animate-none"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mt-2.5 h-1.5 w-10 rounded-full bg-white/15 sm:hidden" aria-hidden />
        <div className="flex items-center justify-between gap-3 pl-3 pr-5 pt-2 pb-3 border-b border-white/[0.06]">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={onClose}
              aria-label="Schließen"
              className="shrink-0 grid place-items-center w-10 h-10 rounded-full bg-white/10 hover:bg-white/15 text-zinc-200"
            >
              <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
            <h2 className="text-lg font-semibold truncate">{title}</h2>
          </div>
          <button type="button" onClick={onReset} className="text-sm text-indigo-300 disabled:opacity-40" disabled={resetDisabled}>
            Zurücksetzen
          </button>
        </div>
        <div className="flex-1 overflow-y-auto overscroll-contain px-5">{children}</div>
        <div className="px-5 pt-3 pb-4 border-t border-white/[0.06]">
          <button type="button" onClick={onClose} className="btn-primary w-full">
            {doneLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** Abschnitt im Filter-Blatt. */
export function FilterSection({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="py-3 border-b border-white/[0.06] last:border-0">
      <h3 className="text-xs text-zinc-400 mb-2">{title}</h3>
      {children}
      {note && <p className="mt-1.5 text-xs text-zinc-500">{note}</p>}
    </section>
  );
}

/** Segment-Auswahl (eine Option aktiv). */
export function Segmented<K extends string>({
  options,
  value,
  onPick,
  label,
  className = "mt-2",
}: {
  options: Array<{ key: K; label: string }>;
  value: K;
  onPick: (k: K) => void;
  label: string;
  className?: string;
}) {
  return (
    <div className={`${className} flex rounded-xl bg-white/5 border border-white/10 p-0.5`} role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.key}
          type="button"
          role="radio"
          aria-checked={value === o.key}
          onClick={() => onPick(o.key)}
          className={`flex-1 min-w-0 rounded-[10px] px-1 py-1.5 leading-tight text-balance text-xs transition ${value === o.key ? "bg-indigo-500 text-white font-semibold" : "text-zinc-400"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

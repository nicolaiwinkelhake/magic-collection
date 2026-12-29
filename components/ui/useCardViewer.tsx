"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { CardViewer, type ViewerCard } from "@/components/ui/CardViewer";

// Großansicht für jede Kartenliste mit zwei Zeilen Aufwand:
//   const zoom = useCardViewer();
//   <button onClick={() => zoom.open(karten, key)}> … {zoom.viewer}
// Liegt auf einer eigenen Ebene über allem (auch über Scanner, Druckauswahl und
// anderen Dialogen); Tipps und Wischen erreichen die Ansicht dahinter nicht.
export function useCardViewer() {
  const [view, setView] = useState<{ cards: ViewerCard[]; index: number } | null>(null);
  const open = (cards: ViewerCard[], key: string) => {
    const index = cards.findIndex((c) => c.key === key);
    if (index >= 0) setView({ cards, index });
  };
  const viewer = view
    ? createPortal(
        <div
          className="relative z-[90]"
          onClick={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          onTouchMove={(e) => e.stopPropagation()}
          onTouchEnd={(e) => e.stopPropagation()}
        >
          <CardViewer
            cards={view.cards}
            index={view.index}
            onIndexChange={(index) => setView((v) => (v ? { ...v, index } : v))}
            onClose={() => setView(null)}
          />
        </div>,
        document.body,
      )
    : null;
  return { open, viewer };
}

/**
 * Lupe auf einem Kartenbild, dessen Antippen etwas anderes tut (z. B. auswählen).
 * Gehört neben den Auswahl-Knopf (nicht hinein), der Rahmen braucht `relative`.
 */
export function ZoomButton({ name, onClick, className = "top-0 right-0" }: { name: string; onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${name} groß ansehen`}
      className={`absolute z-[1] grid place-items-center w-11 h-11 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 rounded-full ${className}`}
    >
      <span className="grid place-items-center w-7 h-7 rounded-full bg-black/75 text-white ring-1 ring-white/25">
        <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
          <circle cx="10.5" cy="10.5" r="6.5" />
          <path d="M15.5 15.5 21 21M10.5 7.5v6M7.5 10.5h6" />
        </svg>
      </span>
    </button>
  );
}

// Ladegerüste je Seitentyp (für loading.tsx). Sie zeigen sofort nach dem
// Antippen die Form der kommenden Seite – nicht überall ein Kartenraster.
const bar = "rounded-xl bg-white/[0.07]";
const block = "rounded-3xl bg-white/[0.05]";

function Frame({ children, wide = false }: { children: React.ReactNode; wide?: boolean }) {
  return (
    <main className={`page ${wide ? "max-w-5xl" : "max-w-3xl"}`} data-loading aria-busy="true" aria-label="Seite wird geladen">
      <div className="animate-pulse space-y-4">{children}</div>
    </main>
  );
}

/** Deck-Übersicht: Titel, Suche, Deck-Kacheln */
export function DeckListSkeleton() {
  return (
    <Frame wide>
      <div className={`h-9 w-32 ${bar}`} />
      <div className={`h-4 w-56 ${bar}`} />
      <div className="h-11 rounded-xl bg-white/[0.05]" />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className={`h-40 sm:h-48 ${block}`} />
        ))}
      </div>
    </Frame>
  );
}

/** Deck-Detail: Kopfbild, Reiter, Liste */
export function DeckDetailSkeleton() {
  return (
    <Frame wide>
      <div className={`h-52 -mx-4 sm:mx-0 sm:rounded-3xl bg-white/[0.05]`} />
      <div className="h-11 rounded-2xl bg-white/[0.05]" />
      <div className={`h-28 ${block}`} />
      {Array.from({ length: 5 }, (_, i) => (
        <div key={i} className="flex items-center gap-3">
          <div className="w-10 h-14 rounded-[4px] bg-white/[0.06]" />
          <div className={`h-4 flex-1 ${bar}`} />
        </div>
      ))}
    </Frame>
  );
}

/** Listen wie Trades, Freunde: Titel + Karten-Blöcke */
export function ListSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <Frame>
      <div className={`h-9 w-40 ${bar}`} />
      <div className={`h-4 w-52 ${bar}`} />
      <div className="h-14 rounded-2xl bg-white/[0.05]" />
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className={`h-36 ${block}`} />
      ))}
    </Frame>
  );
}

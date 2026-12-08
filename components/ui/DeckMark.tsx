import { deckUseLabel, type DeckUse } from "@/lib/deckUsage";

// Kleines Deck-Zeichen für Listen ohne Sammlungseintrag (Wunschliste, Trades):
// indigo = normales Deck/Side Deck, bernstein "T" = nur Testdecks,
// rosa = Deck eines Freundes.
export function DeckMark({ uses, prefix = "In", friend = false }: { uses: DeckUse[]; prefix?: string; friend?: boolean }) {
  // Normale Decks und Testdecks getrennt (wie in der Sammlung): bei beiden zwei Zeichen
  const reg = uses.filter((u) => !u.test);
  const test = uses.filter((u) => u.test);
  if (reg.length && test.length)
    return (
      <>
        <OneMark uses={reg} prefix={prefix} friend={friend} />
        <OneMark uses={test} prefix={prefix} friend={friend} />
      </>
    );
  return <OneMark uses={uses} prefix={prefix} friend={friend} />;
}

function OneMark({ uses, prefix, friend }: { uses: DeckUse[]; prefix: string; friend: boolean }) {
  if (!uses.length) return null;
  const onlyTest = uses.every((u) => u.test);
  const title = `${prefix}: ${uses.map(deckUseLabel).join(", ")}`;
  const color = onlyTest ? "bg-amber-500/95 text-zinc-950" : friend ? "bg-rose-600/90 text-white" : "bg-indigo-600/90 text-white";
  return (
    <span className={`inline-flex shrink-0 items-center gap-0.5 rounded-md px-1 py-0.5 text-[10px] font-semibold leading-3 ring-1 ring-white/20 ${color}`} title={title} aria-label={title}>
      {onlyTest ? (
        <span className="font-bold">T</span>
      ) : (
        <svg viewBox="0 0 24 24" className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M7 4h10a2 2 0 012 2v12a2 2 0 01-2 2H7a2 2 0 01-2-2V6a2 2 0 012-2zM9 2h8a2 2 0 012 2" />
        </svg>
      )}
      {uses.length}
    </span>
  );
}

/** "Atraxa", "Test Deck Goblins", "2 Decks + 1 Testdeck" */
export function usesShort(uses: DeckUse[]): string {
  if (uses.length === 1) return deckUseLabel(uses[0]);
  const reg = uses.filter((u) => !u.test).length;
  const test = uses.filter((u) => u.test).length;
  return [reg ? `${reg} ${reg === 1 ? "Deck" : "Decks"}` : null, test ? `${test} ${test === 1 ? "Testdeck" : "Testdecks"}` : null].filter(Boolean).join(" + ");
}

/** Chips mit Decknamen (Kartendetail) */
export function DeckChips({ uses, link = false }: { uses: DeckUse[]; link?: boolean }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {uses.map((u) => {
        const cls = `rounded-full border px-2.5 py-1 text-xs ${u.test ? "bg-amber-500/15 border-amber-400/30 text-amber-100" : "bg-white/[0.08] border-white/10"}`;
        const body = (
          <>
            {deckUseLabel(u)}
            {u.count > 1 && <span className="text-zinc-400"> ×{u.count}</span>}
          </>
        );
        return link ? (
          <a key={`${u.deckId}${u.side ? "-s" : ""}`} href={`/decks/${u.deckId}`} className={`${cls} hover:border-white/25`}>
            {body}
          </a>
        ) : (
          <span key={`${u.deckId}${u.side ? "-s" : ""}`} className={cls}>
            {body}
          </span>
        );
      })}
    </div>
  );
}

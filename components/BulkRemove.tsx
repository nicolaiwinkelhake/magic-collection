"use client";

// Karten per Liste entfernen – wie Importieren, nur löschen. Liste einfügen
// (Format wie beim Import), Vorschau prüfen, dann entfernen.
import { useEffect, useMemo, useState } from "react";
import { ListFormatHelp } from "@/components/ListFormatHelp";
import { useRouter } from "next/navigation";
import { textToEntries } from "@/lib/importSource";
import { planRemoval, planWishlistRemoval, stepsFromTakes, type RemovableCard, type RemoveEntry } from "@/lib/bulkRemove";
import { formatEur } from "@/lib/format";
import { basePrice } from "@/lib/valuation";
import { haptic } from "@/lib/haptics";

type Props =
  | { kind: "collection"; cards: RemovableCard[]; deckNames?: Record<string, string[]> }
  | { kind: "wishlist"; items: Array<{ id: string; name: string }> };

const lineOf = (e: RemoveEntry) => `${e.quantity}× ${e.name}${e.set ? ` (${e.set.toUpperCase()}${e.collectorNumber ? ` ${e.collectorNumber}` : ""})` : ""}${e.foil ? " · Foil" : ""}`;

export function BulkRemove(props: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [entries, setEntries] = useState<RemoveEntry[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  const cards = props.kind === "collection" ? props.cards : null;
  const wishItems = props.kind === "wishlist" ? props.items : null;
  const collectionPlan = useMemo(() => (entries && cards ? planRemoval(entries, cards) : null), [entries, cards]);
  // Wie viele Exemplare je Eintrag gehen – vorbelegt mit dem Vorschlag, per −/+ änderbar
  const [takes, setTakes] = useState<Record<string, number>>({});
  useEffect(() => {
    setTakes(collectionPlan ? Object.fromEntries(collectionPlan.steps.map((s) => [s.id, s.remove])) : {});
  }, [collectionPlan]);
  const steps = useMemo(() => (cards ? stepsFromTakes(cards, takes) : []), [cards, takes]);
  const setTake = (c: RemovableCard, n: number) => setTakes((t) => ({ ...t, [c.id]: Math.max(0, Math.min(c.quantity, n)) }));
  const wishPlan = useMemo(() => (entries && wishItems ? planWishlistRemoval(entries, wishItems) : null), [entries, wishItems]);

  function preview() {
    setDone(null);
    const parsed = textToEntries(text);
    if (parsed.problem) {
      setProblem(parsed.problem);
      setEntries(null);
      return;
    }
    setProblem(null);
    setEntries(parsed.entries.map((x) => ({ name: x.name, quantity: x.quantity, foil: x.foil, set: x.set, collectorNumber: x.collectorNumber, line: x.line })));
  }

  async function run() {
    setBusy(true);
    let res: Response | null = null;
    if (collectionPlan) {
      res = await fetch("/api/cards/bulk-remove", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: steps.map((s) => ({ id: s.id, remove: s.remove })) }),
      }).catch(() => null);
    } else if (wishPlan) {
      res = await fetch("/api/wishlist", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: wishPlan.ids }) }).catch(() => null);
    }
    const d = await res?.json().catch(() => null);
    setBusy(false);
    if (!res?.ok) {
      haptic("error");
      setProblem(d?.error ?? "Entfernen hat nicht geklappt – bitte erneut versuchen.");
      return;
    }
    haptic("success");
    setDone(collectionPlan ? `✓ ${d?.removedCards ?? total} Karten aus der Sammlung entfernt.` : `✓ ${wishPlan!.ids.length} Einträge von der Wunschliste entfernt.`);
    setEntries(null);
    setText("");
    router.refresh();
  }

  const total = collectionPlan ? steps.reduce((n, s) => n + s.remove, 0) : wishPlan?.ids.length ?? 0;
  const notFound = collectionPlan?.notFound ?? wishPlan?.notFound ?? [];
  const where = props.kind === "collection" ? "Sammlung" : "Wunschliste";

  return (
    <div className={`rounded-xl border border-white/10 ${open ? "bg-zinc-900/80 p-4 space-y-3" : "bg-white/5"}`}>
      {/* gleicher Aufbau wie „Karten importieren“ (Schriftgröße, Symbol, Pfeil) */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className={`w-full flex items-center justify-between gap-3 text-sm font-medium ${open ? "" : "px-4 py-3"}`}
      >
        <span className="flex items-center gap-2">
          <span className="grid place-items-center w-7 h-7 rounded-full bg-rose-500 text-white text-lg leading-none" aria-hidden>
            −
          </span>
          Karten per Liste entfernen
        </span>
        <span className={`text-zinc-500 transition ${open ? "rotate-180" : ""}`} aria-hidden>
          ▾
        </span>
      </button>
      {open && (
        <>
          <p className="text-xs text-zinc-400">
            Eine Karte pro Zeile wie beim Import, z. B. „2x Sol Ring“. Du siehst erst eine Vorschau
            {props.kind === "collection" ? " und kannst dort die Version wählen." : "; entfernt werden alle Versionen der Karte."}
          </p>
          <ListFormatHelp />
          <textarea
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setEntries(null);
            }}
            rows={5}
            placeholder={"2x Sol Ring\nBlitzschlag\nCounterspell *F*"}
            className="input min-h-[7rem] font-mono text-sm"
          />
          {problem && <p className="text-sm text-red-400">{problem}</p>}
          {done && <p className="text-sm text-emerald-300" aria-live="polite">{done}</p>}
          {!entries ? (
            <button type="button" onClick={preview} disabled={!text.trim()} className="btn-secondary w-full">
              Vorschau
            </button>
          ) : (
            <div className="space-y-3">
              {collectionPlan && collectionPlan.groups.length > 0 && (
                <div className="max-h-[50dvh] overflow-y-auto space-y-2">
                  {collectionPlan.groups.map((g, gi) => {
                    const chosen = g.candidates.reduce((n, x) => n + (takes[x.card.id] ?? 0), 0);
                    return (
                      <div key={gi} className="rounded-xl border border-white/10">
                        <p className="flex items-baseline justify-between gap-2 px-3 pt-2 text-xs text-zinc-400">
                          <span className="min-w-0 truncate">{lineOf(g.entry)}</span>
                          {g.candidates.length > 1 && <span className="shrink-0">{g.candidates.length} Versionen · wähle aus</span>}
                        </p>
                        <ul className="divide-y divide-white/5 text-sm">
                          {g.candidates.map(({ card }) => {
                            const n = takes[card.id] ?? 0;
                            const decks = props.kind === "collection" ? props.deckNames?.[card.id] ?? [] : [];
                            return (
                              <li key={card.id} className={`px-3 py-2 ${n ? "" : "opacity-60"}`}>
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="min-w-0 flex-1">
                                    <span className="block truncate">{card.name}</span>
                                    <span className="block text-xs text-zinc-500 uppercase truncate">
                                      {card.set_code} {card.collector_number}
                                      {card.foil ? " · Foil" : ""} · {formatEur(basePrice(card))}
                                      <span className="normal-case"> · {n ? (card.quantity - n > 0 ? `bleibt ${card.quantity - n}` : "weg") : `hast ${card.quantity}`}</span>
                                    </span>
                                  </span>
                                  <span className="shrink-0 flex items-center gap-1">
                                    <button type="button" onClick={() => setTake(card, n - 1)} disabled={n <= 0} className="icon-btn w-8 h-8 disabled:opacity-30" aria-label={`${card.name} ${card.set_code}: eins weniger entfernen`}>−</button>
                                    <span className={`w-6 text-center tabular-nums ${n ? "text-rose-300 font-semibold" : "text-zinc-500"}`}>{n}</span>
                                    <button type="button" onClick={() => setTake(card, n + 1)} disabled={n >= card.quantity} className="icon-btn w-8 h-8 disabled:opacity-30" aria-label={`${card.name} ${card.set_code}: eins mehr entfernen`}>+</button>
                                  </span>
                                </div>
                                {n > 0 && decks.length > 0 && <p className="text-xs text-amber-300 truncate">⚠ steckt in {decks.join(", ")}</p>}
                              </li>
                            );
                          })}
                        </ul>
                        {chosen !== g.entry.quantity && (
                          <p className="px-3 pb-2 text-xs text-amber-300">Gewählt: {chosen} von {g.entry.quantity}</p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
              {wishPlan && wishPlan.names.length > 0 && (
                <ul className="max-h-[45dvh] overflow-y-auto rounded-xl border border-white/10 divide-y divide-white/5 text-sm">
                  {wishPlan.names.map((n) => (
                    <li key={n} className="px-3 py-2 truncate">− {n}</li>
                  ))}
                </ul>
              )}
              {notFound.length > 0 && (
                <p className="text-xs text-zinc-400">Nicht in deiner {where}: {notFound.map(lineOf).join(" · ")}</p>
              )}
              {collectionPlan && collectionPlan.short.length > 0 && (
                <p className="text-xs text-amber-300">
                  Weniger vorhanden als angegeben: {collectionPlan.short.map((x) => `${x.entry.name} (${x.found} von ${x.entry.quantity})`).join(" · ")}
                </p>
              )}
              {collectionPlan && collectionPlan.otherVersion.length > 0 && (
                <p className="text-xs text-amber-300">Version nicht vorhanden, andere genommen: {collectionPlan.otherVersion.map(lineOf).join(" · ")}</p>
              )}
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setEntries(null)} disabled={busy} className="btn-secondary">
                  Zurück
                </button>
                <button type="button" onClick={() => void run()} disabled={busy || total === 0} className="btn-primary !bg-none !bg-rose-600 hover:!bg-rose-500">
                  {busy ? "Entferne …" : `${total} ${props.kind === "collection" ? (total === 1 ? "Karte" : "Karten") : total === 1 ? "Eintrag" : "Einträge"} entfernen`}
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

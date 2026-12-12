"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { formatEur } from "@/lib/format";
import { ColorIdentity } from "@/components/ui/Mana";
import type { FriendCopy } from "@/lib/deckDoctor";
import type { ComboCut } from "@/lib/comboPlan";
import type { ComboGuide } from "@/lib/comboGuide";
import { cardmarket, getJson, Hint, Loading, Thumb } from "@/components/discoverShared";

// Combo-Detail (aus „Entdecken → Synergien“): Karten mit Besitzstand, in
// welches Deck die Combo passt und was dafür rausfliegt, dazu eine
// Spielanleitung auf Deutsch.

type ComboCard = {
  name: string;
  typeLine: string;
  image: string | null;
  owned: number;
  free: number;
  eur: number | null;
  inDecks: Array<{ id: string; name: string }>;
  friends: FriendCopy[];
};

type PlannedDeck = {
  deckId: string;
  deckName: string;
  commander: string;
  image: string | null;
  has: string[];
  missing: string[];
  swaps: Array<{ in: string; out: ComboCut | null }>;
  alternatives: ComboCut[];
};

type ComboData = {
  combo: { id: string; produces: string[]; identity: string[]; steps: string[]; manaNeeded: string; easyPrerequisites: string; notablePrerequisites: string };
  cards: ComboCard[];
  complete: Array<{ deckId: string; deckName: string }>;
  planned: PlannedDeck[];
  others: Array<{ deckId: string; deckName: string; missing: string[] }>;
  hasDecks: boolean;
};

export function ComboDetailClient({ id, deckId }: { id: string; deckId?: string | null }) {
  const [data, setData] = useState<ComboData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [guide, setGuide] = useState<{ guide: ComboGuide | null; note?: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ text: string; bad: boolean } | null>(null);
  const [wished, setWished] = useState<Set<string>>(new Set());

  const load = useCallback(async () => {
    const r = await getJson<ComboData>(`/api/discover/combo/${encodeURIComponent(id)}${deckId ? `?deck=${encodeURIComponent(deckId)}` : ""}`);
    setError(r.error);
    if (r.data) setData(r.data);
  }, [id, deckId]);

  useEffect(() => {
    load();
    getJson<{ guide: ComboGuide | null; note?: string }>(`/api/discover/combo/${encodeURIComponent(id)}/guide`).then((r) => setGuide(r.data ?? { guide: null, note: r.error ?? undefined }));
  }, [id, load]);

  function say(text: string, bad = false) {
    setNote({ text, bad });
    setTimeout(() => setNote((n) => (n?.text === text ? null : n)), 3500);
  }
  async function post(url: string, body: unknown, method = "POST") {
    const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    const json = await res?.json().catch(() => null);
    return res?.ok ? { ok: true as const } : { ok: false as const, error: (json?.error as string | undefined) ?? "Das hat nicht geklappt." };
  }
  async function swap(deck: PlannedDeck, add: string, out: ComboCut | null) {
    if (busy) return;
    setBusy(`${deck.deckId}:${add}`);
    const added = await post(`/api/decks/${deck.deckId}/cards`, { nameEntries: [{ name: add, quantity: 1 }], addToCollection: false });
    if (!added.ok) {
      setBusy(null);
      return say(added.error, true);
    }
    if (out?.id) {
      const removed = await post(`/api/decks/${deck.deckId}/cards`, { cardId: out.id }, "DELETE");
      say(removed.ok ? `Getauscht in „${deck.deckName}“: ${out.name} → ${add}` : `${add} ist im Deck, ${out.name} konnte nicht entfernt werden.`, !removed.ok);
    } else say(`${add} ist jetzt in „${deck.deckName}“`);
    await load();
    setBusy(null);
  }
  async function wish(name: string) {
    if (busy) return;
    setBusy(name);
    const r = await post("/api/wishlist", { names: name });
    setBusy(null);
    if (r.ok) setWished((w) => new Set(w).add(name));
    say(r.ok ? `${name} steht auf deiner Wunschliste` : r.error, !r.ok);
  }

  const back = (
    <Link href="/discover" className="inline-flex items-center gap-1 text-sm text-indigo-300">
      <span aria-hidden>‹</span> Entdecken
    </Link>
  );
  if (error && !data)
    return (
      <main className="page max-w-3xl">
        {back}
        <p className="text-sm text-red-400">{error}</p>
      </main>
    );
  if (!data)
    return (
      <main className="page max-w-3xl">
        {back}
        <Loading text="Lade die Combo und prüfe deine Decks …" />
      </main>
    );

  const byName = new Map(data.cards.map((c) => [c.name, c]));

  return (
    <main className="page max-w-3xl">
      {back}
      <header className="surface-strong p-4 space-y-2">
        <h1 className="text-xl font-bold tracking-tight break-words">{data.cards.map((c) => c.name).join(" + ")}</h1>
        <div className="flex flex-wrap items-center gap-1.5">
          <ColorIdentity colors={data.combo.identity} size="xs" />
          {data.combo.produces.map((p) => (
            <span key={p} className="rounded-full bg-white/[0.06] px-2 py-0.5 text-xs text-zinc-300">
              {p}
            </span>
          ))}
        </div>
      </header>

      {/* Karten */}
      <section className="space-y-2">
        <h2 className="text-sm font-semibold">Die Karten</h2>
        <ul className="grid grid-cols-3 gap-2">
          {data.cards.map((c) => (
            <li key={c.name} className="surface p-1.5 min-w-0 space-y-1">
              {c.image ? (
                <Image src={c.image} alt={c.name} width={244} height={340} className="w-full h-auto rounded-lg" />
              ) : (
                <div className="aspect-[488/680] rounded-lg bg-white/[0.04] grid place-items-center p-2 text-center text-xs text-zinc-400">{c.name}</div>
              )}
              <p className="text-xs font-medium truncate">{c.name}</p>
              <CardStatus card={c} />
            </li>
          ))}
        </ul>
      </section>

      {/* Decks */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold">{deckId ? "In diesem Deck" : "In deinen Decks"}</h2>
        {data.complete.map((d) => (
          <Link key={d.deckId} href={`/decks/${d.deckId}`} className="surface press flex items-center gap-2 p-3 text-sm">
            <span className="text-emerald-300" aria-hidden>
              ✓
            </span>
            <span className="min-w-0 flex-1 truncate">
              Komplett in <b>„{d.deckName}“</b>
            </span>
            <span className="text-zinc-500" aria-hidden>
              ›
            </span>
          </Link>
        ))}
        {!data.hasDecks ? (
          <Hint>Du hast noch keine Decks – lege eines an, dann schlagen wir vor, wo die Combo hineinpasst.</Hint>
        ) : !data.complete.length && !data.planned.length ? (
          <Hint>
            {deckId ? "Das Deck hat nicht" : "Keines deiner Decks hat"} die passenden Farben ({data.combo.identity.join("") || "farblos"}) für diese Combo.
          </Hint>
        ) : null}
        {data.planned.map((d) => (
          <div key={d.deckId} className="surface p-3 space-y-2.5">
            <Link href={`/decks/${d.deckId}`} className="flex items-center gap-3">
              <Thumb src={d.image} alt={d.commander} w={36} />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold truncate">{d.deckName}</span>
                <span className="block text-xs text-zinc-400 truncate">
                  {d.has.length} von {d.has.length + d.missing.length} Combo-Karten im Deck · {d.commander}
                </span>
              </span>
            </Link>
            <p className="text-xs text-zinc-400">Damit das Deck bei 100 Karten bleibt, schlagen wir je neue Karte eine schwache Karte zum Rausnehmen vor:</p>
            <ul className="space-y-2">
              {d.swaps.map((s) => {
                const card = byName.get(s.in);
                // besessen genügt – steckt sie schon in einem anderen Deck, wird sie hier zusätzlich eingetragen
                const usable = (card?.owned ?? 0) > 0;
                const elsewhere = usable && !(card?.free ?? 0) ? (card?.inDecks ?? []).filter((x) => x.id !== d.deckId).map((x) => x.name) : [];
                const key = `${d.deckId}:${s.in}`;
                return (
                  <li key={s.in} className="rounded-xl bg-white/[0.04] p-2.5 space-y-2">
                    <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-xs">
                      <div className="min-w-0">
                        <p className="text-[11px] uppercase tracking-wide text-rose-300/80">raus</p>
                        <p className="font-medium truncate">{s.out?.name ?? "–"}</p>
                        {s.out && <p className="text-xs text-zinc-500 truncate">{s.out.reason}</p>}
                      </div>
                      <span className="text-zinc-500" aria-hidden>
                        →
                      </span>
                      <div className="min-w-0">
                        <p className="text-[11px] uppercase tracking-wide text-emerald-300/80">rein</p>
                        <p className="font-medium truncate">{s.in}</p>
                        {card && <p className="text-xs text-zinc-500 truncate">{statusText(card)}</p>}
                      </div>
                    </div>
                    {usable ? (
                      <>
                        {elsewhere.length > 0 && <p className="text-xs text-zinc-400">Steckt auch in „{elsewhere.join("“, „")}“ – bleibt dort und kommt zusätzlich in dieses Deck.</p>}
                        <button onClick={() => swap(d, s.in, s.out)} disabled={!!busy} className="btn-primary h-9 w-full text-sm">
                          {busy === key ? "Wird getauscht …" : s.out ? "Tausch übernehmen" : `${s.in} ins Deck`}
                        </button>
                      </>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        <button onClick={() => wish(s.in)} disabled={!!busy || wished.has(s.in)} className="btn-secondary h-8 px-3 text-xs">
                          {wished.has(s.in) ? "Auf der Wunschliste ✓" : "Auf die Wunschliste"}
                        </button>
                        <a href={cardmarket(s.in)} target="_blank" rel="noopener noreferrer" className="btn-secondary h-8 px-3 text-xs inline-flex items-center">
                          {card?.eur != null ? `≈ ${formatEur(card.eur)}` : "Kaufen"} ↗
                        </a>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
            {d.alternatives.length > 0 && (
              <p className="text-xs text-zinc-400">
                Alternativ rausnehmen: {d.alternatives.map((a) => a.name).join(", ")}
              </p>
            )}
          </div>
        ))}
        {data.others.length > 0 && (
          <p className="text-xs text-zinc-400">
            Passt farblich auch in:{" "}
            {data.others.map((o, i) => (
              <span key={o.deckId}>
                {i > 0 && ", "}
                <Link href={`/decks/${o.deckId}`} className="hit relative text-indigo-300">
                  {o.deckName}
                </Link>{" "}
                (fehlt {o.missing.length})
              </span>
            ))}
          </p>
        )}
      </section>

      {/* Spielweise */}
      <section className="space-y-2">
        <h2 className="text-sm font-semibold">So spielst du die Combo</h2>
        {!guide ? (
          <Loading text="Erstelle die Anleitung …" />
        ) : guide.guide ? (
          <GuideView g={guide.guide} />
        ) : (
          <div className="surface p-3 space-y-2">
            {guide.note && <p className="text-xs text-zinc-400">{guide.note}</p>}
            <Steps combo={data.combo} />
          </div>
        )}
        <a href={`https://commanderspellbook.com/combo/${encodeURIComponent(data.combo.id)}/`} target="_blank" rel="noopener noreferrer" className="hit relative inline-block text-xs text-indigo-300">
          Bei Commander Spellbook ansehen ↗
        </a>
      </section>

      {note && (
        <div role="status" className={`fixed inset-x-3 bottom-28 z-40 mx-auto max-w-md rounded-2xl px-4 py-3 text-sm shadow-lg ring-1 ring-inset ${note.bad ? "bg-red-950/95 text-red-100 ring-red-500/40" : "bg-zinc-900/95 text-zinc-100 ring-white/10"}`}>
          {note.text}
        </div>
      )}
    </main>
  );
}

function statusText(c: ComboCard): string {
  if (c.free > 0) return c.free === 1 ? "frei in deiner Sammlung" : `${c.free}× frei in deiner Sammlung`;
  if (c.owned > 0) return c.inDecks.length ? `steckt in „${c.inDecks.map((d) => d.name).join("“, „")}“` : "in deiner Sammlung";
  if (c.friends.length) return `${c.friends.map((f) => f.ownerName).join(", ")} hat sie`;
  return c.eur != null ? `fehlt · ≈ ${formatEur(c.eur)}` : "fehlt";
}

function CardStatus({ card }: { card: ComboCard }) {
  const tone = card.free > 0 ? "text-emerald-300" : card.owned > 0 ? "text-sky-300" : card.friends.length ? "text-indigo-200" : "text-amber-300";
  return <p className={`text-xs leading-snug ${tone}`}>{statusText(card)}</p>;
}

function GuideView({ g }: { g: ComboGuide }) {
  return (
    <div className="surface p-3 space-y-3 text-sm">
      <p className="text-zinc-200">{g.summary}</p>
      {g.setup.length > 0 && (
        <div>
          <h3 className="text-xs font-semibold text-zinc-300">Voraussetzungen</h3>
          <ul className="mt-1 list-disc pl-5 space-y-0.5 text-zinc-300">
            {g.setup.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ul>
        </div>
      )}
      <div>
        <h3 className="text-xs font-semibold text-zinc-300">Ablauf</h3>
        <ol className="mt-1 space-y-1.5">
          {g.steps.map((s, i) => (
            <li key={i} className="flex gap-2.5">
              <span className="grid place-items-center w-5 h-5 shrink-0 rounded-full bg-indigo-500/30 text-xs font-bold text-indigo-100">{i + 1}</span>
              <span className="min-w-0 text-zinc-200">{s}</span>
            </li>
          ))}
        </ol>
      </div>
      <div>
        <h3 className="text-xs font-semibold text-zinc-300">So gewinnst du</h3>
        <p className="mt-1 text-zinc-300">{g.finish}</p>
      </div>
      {g.tips.length > 0 && (
        <div>
          <h3 className="text-xs font-semibold text-zinc-300">Tipps</h3>
          <ul className="mt-1 list-disc pl-5 space-y-0.5 text-zinc-300">
            {g.tips.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ul>
        </div>
      )}
      {g.risks.length > 0 && (
        <div>
          <h3 className="text-xs font-semibold text-amber-300/90">Darauf achten</h3>
          <ul className="mt-1 list-disc pl-5 space-y-0.5 text-zinc-300">
            {g.risks.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ul>
        </div>
      )}
      <p className="text-xs text-zinc-500">Von Claude aus den Schritten von Commander Spellbook erklärt.</p>
    </div>
  );
}

function Steps({ combo }: { combo: ComboData["combo"] }) {
  const pre = [combo.manaNeeded && `Mana: ${combo.manaNeeded}`, combo.easyPrerequisites, combo.notablePrerequisites].filter(Boolean);
  return (
    <div className="space-y-2 text-sm">
      {pre.length > 0 && (
        <ul className="list-disc pl-5 text-xs text-zinc-400">
          {pre.map((p, i) => (
            <li key={i}>{p}</li>
          ))}
        </ul>
      )}
      <ol className="list-decimal pl-5 space-y-1 text-zinc-200">
        {combo.steps.map((s, i) => (
          <li key={i}>{s}</li>
        ))}
      </ol>
    </div>
  );
}

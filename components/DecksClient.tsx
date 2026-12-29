"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import type { Deck } from "@/lib/deckTypes";
import { ColorIdentity, ManaPip } from "@/components/ui/Mana";
import { FormatOptions } from "@/components/ui/FormatOptions";
import { DECK_FORMATS, deckFormat, deckSizeOk, type DeckFormatKey } from "@/lib/deckFormats";
import { DECK_SORTS, filterSortDecks, groupDecksByColors, usedFormats, type DeckSort, type DeckStats } from "@/lib/deckOverview";
import { formatEur } from "@/lib/format";
import { PageHeader } from "@/components/ui/PageHeader";

// Scryfall liefert zu jedem Bild auch einen reinen Artwork-Ausschnitt.
const artCrop = (url: string) => url.replace("/normal/", "/art_crop/").replace("/large/", "/art_crop/");

const COLORS = ["W", "U", "B", "R", "G", "C"] as const;
const COLOR_NAMES: Record<string, string> = { W: "Weiß", U: "Blau", B: "Schwarz", R: "Rot", G: "Grün", C: "Farblos" };

export function DecksClient({
  initialDecks,
  stats = {},
  test = false,
}: {
  initialDecks: Deck[];
  stats?: Record<string, DeckStats>;
  test?: boolean;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [colors, setColors] = useState<string[]>([]);
  const [format, setFormat] = useState<DeckFormatKey | null>(null);
  const [sort, setSortState] = useState<DeckSort>("new");
  // Ansicht: alle Decks oder Ordner je Farbkombination (Dimir, Esper …)
  const [view, setViewState] = useState<"list" | "folders">("list");
  const [openFolders, setOpenFolders] = useState<string[]>([]);
  const openKey = test ? "testdecks-folders-open" : "decks-folders-open";
  const noun = test ? "Testdeck" : "Deck";
  // gemerkte Sortierung erst nach dem ersten Rendern lesen (kein Hydration-Unterschied)
  useEffect(() => {
    try {
      const v = window.localStorage.getItem("decks-sort");
      if (DECK_SORTS.some((o) => o.key === v)) setSortState(v as DeckSort);
      if (window.localStorage.getItem("decks-view") === "folders") setViewState("folders");
      const open = JSON.parse(window.localStorage.getItem(openKey) ?? "[]");
      if (Array.isArray(open)) setOpenFolders(open);
    } catch {}
  }, [openKey]);
  const setView = (v: "list" | "folders") => {
    setViewState(v);
    try {
      window.localStorage.setItem("decks-view", v);
    } catch {}
  };
  const toggleFolder = (key: string) => {
    const next = openFolders.includes(key) ? openFolders.filter((k) => k !== key) : [...openFolders, key];
    setOpenFolders(next);
    try {
      window.localStorage.setItem(openKey, JSON.stringify(next));
    } catch {}
  };
  const setSort = (v: DeckSort) => {
    setSortState(v);
    try {
      window.localStorage.setItem("decks-sort", v);
    } catch {}
  };
  const shown = useMemo(() => filterSortDecks(initialDecks, stats, { query, colors, format, sort }), [initialDecks, stats, query, colors, format, sort]);
  const formats = useMemo(() => usedFormats(initialDecks), [initialDecks]);
  const folders = useMemo(() => groupDecksByColors(shown, stats), [shown, stats]);
  const totals = useMemo(
    () =>
      initialDecks.reduce(
        (t, d) => ({ cards: t.cards + (stats[d.id]?.cards ?? 0), value: t.value + (stats[d.id]?.value ?? 0) }),
        { cards: 0, value: 0 },
      ),
    [initialDecks, stats],
  );
  const filtered = query.trim() !== "" || colors.length > 0 || format !== null;
  const toggleColor = (c: string) =>
    setColors((list) => (c === "C" ? (list.includes("C") ? [] : ["C"]) : list.includes(c) ? list.filter((x) => x !== c) : [...list.filter((x) => x !== "C"), c]));
  const [name, setName] = useState("");
  const [newFormat, setNewFormat] = useState<DeckFormatKey>("commander");
  const [commanderName, setCommanderName] = useState("");
  const [partnerName, setPartnerName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Testdeck: Commander besitze ich → wie bei Decks in die Sammlung eintragen
  const [cmdrOwned, setCmdrOwned] = useState(true);
  const [formOpen, setFormOpen] = useState(initialDecks.length === 0);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const res = await fetch("/api/decks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, format: newFormat, commanderName, partnerName: partnerName.trim() || undefined, isTest: test || undefined, commanderToCollection: test ? cmdrOwned : undefined }),
    });

    const data = await res.json();
    setLoading(false);

    if (!res.ok) {
      setError(data.error);
      return;
    }

    // Zwischenspeicher der Seiten leeren (staleTimes): sonst zeigt die Liste
    // beim Zurückgehen noch bis zu 3 Minuten den alten Stand ohne das neue Deck.
    router.push(`/decks/${data.deck.id}`);
    router.refresh();
  }

  return (
    <main className="page">
      <PageHeader
        title={test ? "Testdecks" : "Decks"}
        subtitle={`${initialDecks.length} ${test ? (initialDecks.length === 1 ? "Testdeck" : "Testdecks") : initialDecks.length === 1 ? "Deck" : "Decks"} · ${totals.cards.toLocaleString("de-DE")} Karten · ${formatEur(totals.value)}`}
        actions={
          <button onClick={() => setFormOpen((v) => !v)} aria-expanded={formOpen} className="btn-primary rounded-full h-10">
            <span className="text-lg leading-none" aria-hidden>{formOpen ? "×" : "+"}</span>
            {test ? "Neues Testdeck" : "Neues Deck"}
          </button>
        }
      />

      {formOpen && (
        <form
          onSubmit={handleCreate}
          className="surface p-4 space-y-3"
        >
          <h2 className="font-medium">{test ? "Neues Testdeck anlegen" : "Neues Deck anlegen"}</h2>
          {test && (
            <p className="text-xs text-zinc-400">
              Testdecks funktionieren wie Decks. Ihre Karten sind in der Sammlung als „Test Deck …“ markiert – auch für Freunde, mit
              denen du deine Sammlung teilst. Karten, die du nicht hast, kommen nicht in die Sammlung.
            </p>
          )}
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <input
              placeholder="Deckname (z. B. 'Atraxa Superfriends')"
              aria-label="Deckname"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              className="h-11 rounded-xl bg-white/5 border border-white/10 px-3 outline-none focus:border-indigo-400/70"
            />
            <label className="relative">
              <span className="sr-only">Format</span>
              <select
                value={newFormat}
                onChange={(e) => setNewFormat(e.target.value as DeckFormatKey)}
                className="input appearance-none pr-8"
              >
                <FormatOptions formats={DECK_FORMATS} />
              </select>
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-zinc-500" aria-hidden>▼</span>
            </label>
            {deckFormat(newFormat).commander && <>
            <input
              placeholder="Commander (exakter Kartenname)"
              aria-label="Commander"
              value={commanderName}
              onChange={(e) => setCommanderName(e.target.value)}
              required
              className="h-11 rounded-xl bg-white/5 border border-white/10 px-3 outline-none focus:border-indigo-400/70"
            />
            <input
              placeholder="Partner / Background (optional)"
              aria-label="Partner oder Background"
              value={partnerName}
              onChange={(e) => setPartnerName(e.target.value)}
              className="h-11 rounded-xl bg-white/5 border border-white/10 px-3 outline-none focus:border-indigo-400/70"
            />
            </>}
            {test && deckFormat(newFormat).commander && (
              <label className="flex items-start gap-2 text-sm cursor-pointer sm:col-span-2 lg:col-span-4">
                <input type="checkbox" checked={cmdrOwned} onChange={(e) => setCmdrOwned(e.target.checked)} className="rounded mt-0.5" />
                <span>
                  <span className="text-zinc-200">Commander besitze ich</span>
                  <span className="block text-xs text-zinc-500">
                    {cmdrOwned ? "Wird wie bei Decks in deine Sammlung eingetragen." : "Nur im Testdeck – deine Sammlung bleibt unverändert."}
                  </span>
                </span>
              </label>
            )}
            <button
              type="submit"
              disabled={loading}
              className="btn-primary"
            >
              {loading ? "Erstelle..." : test ? "Testdeck anlegen" : "Deck anlegen"}
            </button>
          </div>
          <p className="text-xs text-zinc-500">
            {deckFormat(newFormat).label}: {deckFormat(newFormat).hint}
          </p>
          {error && <p className="text-red-400 text-sm">{error}</p>}
        </form>
      )}

      {initialDecks.length === 0 ? (
        <p className="text-zinc-500 text-center py-12">
          {test ? "Noch keine Testdecks angelegt." : "Noch keine Decks angelegt."}
        </p>
      ) : (
        <>
        {initialDecks.length > 1 && (
          <div className="space-y-2">
            <div className="segmented" role="group" aria-label="Ansicht">
              {([["list", "Alle Decks"], ["folders", "Farb-Ordner"]] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setView(key)}
                  aria-pressed={view === key}
                  className={`segment ${view === key ? "segment-active" : ""}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <div className="relative min-w-0 flex-1">
                <svg viewBox="0 0 24 24" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
                  <circle cx="11" cy="11" r="7" />
                  <path d="m20 20-3.5-3.5" />
                </svg>
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Suchen …"
                  aria-label="Decks durchsuchen (Name oder Commander)"
                  className="input pl-10"
                />
              </div>
              <label className="relative shrink-0">
                <span className="sr-only">Sortieren nach</span>
                <select
                  value={sort}
                  onChange={(e) => setSort(e.target.value as DeckSort)}
                  className="input w-auto appearance-none pr-8"
                >
                  {DECK_SORTS.map((o) => (
                    <option key={o.key} value={o.key}>
                      {o.label}
                    </option>
                  ))}
                </select>
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-zinc-500" aria-hidden>▼</span>
              </label>
            </div>
            {formats.length > 1 && (
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Nach Format filtern">
                {formats.map(({ format: f, count }) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setFormat(format === f.key ? null : f.key)}
                    aria-pressed={format === f.key}
                    className={`chip ${format === f.key ? "chip-active" : ""}`}
                  >
                    {f.label} <span className="opacity-60 tabular-nums">{count}</span>
                  </button>
                ))}
              </div>
            )}
            <div className="flex items-center gap-1.5 flex-wrap" role="group" aria-label="Nach Farben filtern">
              {COLORS.map((c) => {
                const on = colors.includes(c);
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => toggleColor(c)}
                    aria-pressed={on}
                    aria-label={COLOR_NAMES[c]}
                    title={COLOR_NAMES[c]}
                    className={`grid place-items-center w-10 h-10 rounded-full border transition ${on ? "bg-indigo-500/25 border-indigo-400/70" : "bg-white/[0.04] border-white/10 opacity-70 hover:opacity-100"}`}
                  >
                    <ManaPip symbol={c} />
                  </button>
                );
              })}
              {filtered && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    setColors([]);
                    setFormat(null);
                  }}
                  className="ml-auto h-10 px-2 text-sm text-indigo-300 hover:underline"
                >
                  {shown.length} von {initialDecks.length} · zurücksetzen
                </button>
              )}
            </div>
          </div>
        )}
        {shown.length === 0 && <p className="surface p-4 text-sm text-zinc-400">Kein Deck passt zu deiner Suche.</p>}
        {view === "list" || initialDecks.length < 2 ? (
          <DeckGrid decks={shown} stats={stats} />
        ) : (
          <div className="space-y-3">
            {folders.map((f) => {
              // Beim Suchen/Filtern sind alle Ordner offen, damit Treffer sichtbar sind
              const open = filtered || openFolders.includes(f.key);
              return (
                <section key={f.key} className="space-y-3">
                  <h2>
                    <button
                      type="button"
                      onClick={() => toggleFolder(f.key)}
                      disabled={filtered}
                      aria-expanded={open}
                      className="surface flex w-full items-center gap-3 px-4 py-3 text-left transition enabled:hover:border-white/25"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold truncate">{f.name}</span>
                        <span className="block text-xs text-zinc-400 tabular-nums">
                          {f.decks.length} {f.decks.length === 1 ? noun : `${noun}s`} · <span className="text-emerald-400">{formatEur(f.value)}</span>
                        </span>
                      </span>
                      <ColorIdentity colors={f.colors} />
                      {!filtered && (
                        <span className={`text-xs text-zinc-500 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden>▼</span>
                      )}
                    </button>
                  </h2>
                  {open && <DeckGrid decks={f.decks} stats={stats} />}
                </section>
              );
            })}
          </div>
        )}
        </>
      )}
    </main>
  );
}

function DeckGrid({ decks, stats }: { decks: Deck[]; stats: Record<string, DeckStats> }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
      {decks.map((deck) => (
        <DeckTile key={deck.id} deck={deck} st={stats[deck.id]} />
      ))}
    </div>
  );
}

function DeckTile({ deck, st }: { deck: Deck; st?: DeckStats }) {
  const format = deckFormat(deck.format);
  return (
    <Link
      href={`/decks/${deck.id}`}
      className="surface group relative block h-40 sm:h-48 overflow-hidden transition hover:border-white/25 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
    >
      {deck.commander_image_url && (
        <Image
          src={artCrop(deck.commander_image_url)}
          alt=""
          fill
          sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
          className="object-cover object-[center_25%] transition duration-500 group-hover:scale-105"
        />
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/50 to-black/0" aria-hidden />
      {format.key !== "commander" && (
        <span className="absolute top-3 left-3 rounded-full bg-black/70 px-2.5 py-1 text-xs font-medium text-zinc-200">{format.label}</span>
      )}
      <div className="absolute top-3 right-3 rounded-full bg-black/70 px-1.5 py-1">
        <ColorIdentity colors={deck.color_identity} />
      </div>
      <div className="absolute inset-x-0 bottom-0 p-4">
        <p className="font-semibold text-lg leading-tight truncate drop-shadow">{deck.name}</p>
        <p className="text-sm text-zinc-300 truncate">
          {deck.commander_name ?? "Ohne Commander"}
          {deck.partner_name && ` + ${deck.partner_name}`}
        </p>
        {st && (
          <p className="mt-1 flex items-center gap-x-2 gap-y-1 flex-wrap text-xs tabular-nums">
            <span className={deckSizeOk(format, st.cards) ? "text-zinc-300" : "text-amber-300"} title={deckSizeOk(format, st.cards) ? "Deck vollständig" : `Ein ${format.label}-Deck hat ${format.commander ? "" : "mindestens "}${format.size} Karten`}>
              {format.commander || st.cards < format.size ? `${st.cards}/${format.size}` : st.cards} Karten
            </span>
            <span className="text-emerald-400 font-medium">{formatEur(st.value)}</span>
            {st.missing > 0 && (
              <span className="rounded bg-amber-500/15 border border-amber-400/30 px-1.5 text-amber-300">{st.missing} fehlen</span>
            )}
          </p>
        )}
      </div>
    </Link>
  );
}

"use client";

import { ZoomButton } from "@/components/ui/useCardViewer";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { CardViewer, type ViewerCard } from "@/components/ui/CardViewer";
import { FormatOptions } from "@/components/ui/FormatOptions";
import { ManaPip } from "@/components/ui/Mana";
import { DECK_FORMATS, deckFormat, SIDEBOARD_MAX, type DeckFormatKey } from "@/lib/deckFormats";
import { PageHeader } from "@/components/ui/PageHeader";

type GeneratedCard = {
  name: string;
  quantity: number;
  category: string;
  type_line: string | null;
  cmc: number | null;
  colors: string[] | null;
  scryfall_id?: string | null;
  image_url?: string | null;
};

type Combo = {
  cards: string[];
  produces: string[];
  description: string;
  popularity: number;
};

type AlmostCombo = Combo & { missing: string[] };

type AlternativeCommander = {
  name: string;
  imageUrl: string | null;
  reasoning: string;
};

type GenerateResult = {
  /** fehlt bei älteren Vorschlägen = Commander */
  format?: string;
  /** null = 60-Karten-Format */
  commander: { name: string; imageUrl: string | null; colorIdentity: string[] } | null;
  colors?: string[];
  sideboard?: GeneratedCard[];
  /** ergänzte Standardländer, damit das Deck 60 Karten hat */
  addedLands?: number;
  deckName: string;
  strategy: string;
  targetBracket?: number | null;
  bracketJustification?: string;
  bracketCheck?: {
    bracket: number;
    label: string;
    gameChangers: string[];
    reasons: string[];
  } | null;
  improvementAdvice: string;
  alternativeCommanders: AlternativeCommander[];
  cards: GeneratedCard[];
  totalCount: number;
  combos: { included: Combo[]; almostIncluded: AlmostCombo[] } | null;
  // Gespeicherte Abfrage (ai_results)
  savedId?: string | null;
  savedAt?: string | null;
};

type SavedGeneration = { id: string; createdAt: string; title: string | null; params: { bracket?: number; format?: string } };

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString("de-DE", { dateStyle: "medium", timeStyle: "short" });
}

type CommanderOption = {
  name: string;
  imageUrl: string | null;
  colors: string[];
  hasDeck: boolean;
};

const COLOR_LABEL: [string, string][] = [["W", "Weiß"], ["U", "Blau"], ["B", "Schwarz"], ["R", "Rot"], ["G", "Grün"]];

const CATEGORY_ORDER = ["Land", "Kreatur", "Ramp", "Removal", "Kartenvorteil", "Wincon", "Synergie", "Sonstiges"];

// Stand: offizielles Bracket-Update vom 14.12.2026
const BRACKETS: { value: number; label: string; description: string }[] = [
  {
    value: 2,
    label: "2 · Battlecruiser",
    description: "Gemütlich: keine Game Changer, keine 2-Karten-Combos. Rund acht Züge Aufbau.",
  },
  {
    value: 3,
    label: "3 · Clash",
    description: "Getunt: bis zu 3 Game Changer, aber kein schnelles Mana von der Liste und keine 2-Karten-Combos. Rund sieben Züge Aufbau.",
  },
  {
    value: 4,
    label: "4 · High-Power",
    description: "Stark: bis zu 6 Game Changer (höchstens 3 mit schnellem Mana), Combos und Extrazüge erlaubt. Rund fünf Züge Aufbau.",
  },
  {
    value: 5,
    label: "5 · Unlimited",
    description: "Keine Grenzen, inklusive cEDH: so stark und schnell wie möglich. Themen egal.",
  },
];

// Der Server sendet während der Generierung alle paar Sekunden ein
// Lebenszeichen - länger als 90s Funkstille heißt: Verbindung/Function tot.
const IDLE_TIMEOUT_MS = 90_000;

function describeError(e: unknown, fallback: string): string {
  if (e instanceof DOMException && (e.name === "TimeoutError" || e.name === "AbortError")) {
    return "Keine Antwort vom Server (90s ohne Lebenszeichen) - bitte nochmal versuchen.";
  }
  if (e instanceof Error) return e.message;
  return fallback;
}

export function AIDeckGeneratorClient() {
  const router = useRouter();
  const [bracket, setBracket] = useState(3);
  const [formatKey, setFormatKey] = useState<DeckFormatKey>("commander");
  const format = deckFormat(formatKey);
  const isCommander = format.key === "commander"; // nur hier gibt es Brackets
  const [colors, setColors] = useState<string[]>([]);
  const [view, setView] = useState<{ cards: ViewerCard[]; index: number } | null>(null);
  const [commanderName, setCommanderName] = useState("");
  const [showCommanderPicker, setShowCommanderPicker] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<GenerateResult | null>(null);
  // Frühere (bezahlte) Vorschläge – gespeichert, jederzeit wieder abrufbar.
  const [savedList, setSavedList] = useState<SavedGeneration[]>([]);
  const [loadingSaved, setLoadingSaved] = useState<string | null>(null);
  useEffect(() => {
    fetch("/api/ai-deck-generator/history")
      .then((r) => (r.ok ? r.json() : { history: [] }))
      .then((d) => setSavedList(d.history ?? []))
      .catch(() => {});
  }, [result?.savedId]);

  async function openSaved(id: string) {
    setLoadingSaved(id);
    const res = await fetch(`/api/ai-deck-generator/history?id=${id}`).catch(() => null);
    const d = await res?.json().catch(() => null);
    setLoadingSaved(null);
    if (!res?.ok || !d) {
      setError(d?.error ?? "Gespeicherter Vorschlag konnte nicht geladen werden.");
      return;
    }
    setError(null);
    setAlternatives([]);
    setResult({ ...(d.result as GenerateResult), alternativeCommanders: [], savedId: d.id, savedAt: d.createdAt });
  }
  const [alternatives, setAlternatives] = useState<AlternativeCommander[]>([]);
  const [creating, setCreating] = useState(false);
  const [commanderOptions, setCommanderOptions] = useState<CommanderOption[] | null>(null);
  const [loadingCommanders, setLoadingCommanders] = useState(true);
  const [generateStatus, setGenerateStatus] = useState<string | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  // Sichtbarer Sekundenzähler, damit klar ist, dass noch etwas passiert
  // (eine komplette Generierung kann mehrere Minuten dauern).
  useEffect(() => {
    if (!loading) return;
    setElapsedSeconds(0);
    const interval = setInterval(() => setElapsedSeconds((s) => s + 1), 1000);
    return () => clearInterval(interval);
  }, [loading]);

  // Liest eine NDJSON-Stream-Antwort (ein JSON-Objekt pro Zeile). Bricht nicht
  // nach fester Gesamtzeit ab, sondern nur wenn IDLE_TIMEOUT_MS lang gar keine
  // Daten mehr ankommen - der Server streamt laufend Status-Lebenszeichen.
  async function streamNdjson(
    url: string,
    options: RequestInit,
    onEvent: (event: { type: string; [key: string]: unknown }) => void
  ): Promise<Record<string, unknown> | null> {
    const controller = new AbortController();
    let idleTimer: ReturnType<typeof setTimeout> | undefined;
    const resetIdle = () => {
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(
        () => controller.abort(new DOMException("Keine Daten mehr empfangen", "TimeoutError")),
        IDLE_TIMEOUT_MS
      );
    };
    resetIdle();

    try {
      const res = await fetch(url, { ...options, signal: controller.signal });
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error ?? `Fehler (Status ${res.status})`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let result: Record<string, unknown> | null = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        resetIdle();
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const event = JSON.parse(line);
          onEvent(event);
          if (event.type === "error") throw new Error(event.error ?? "Unbekannter Fehler");
          if (event.type === "result") result = event;
        }
      }

      if (!result) throw new Error("Antwort unvollständig - bitte nochmal versuchen.");
      return result;
    } finally {
      if (idleTimer) clearTimeout(idleTimer);
    }
  }

  useEffect(() => {
    if (!deckFormat(formatKey).commander) return;
    let stale = false; // Format inzwischen gewechselt
    setLoadingCommanders(true);
    fetch(`/api/ai-deck-generator/commanders?format=${formatKey}`)
      .then((r) => r.json())
      .then((d) => !stale && setCommanderOptions(d.commanders ?? []))
      .catch(() => !stale && setCommanderOptions([]))
      .finally(() => !stale && setLoadingCommanders(false));
    return () => {
      stale = true;
    };
  }, [formatKey]);

  // Die Generierung läuft in zwei getrennten Requests (Commander-Wahl, dann
  // Deckbau), damit jeder einzelne unter Vercels Zeitlimit bleibt. Ist ein
  // Commander vorgegeben, wird Phase 1 übersprungen.
  async function handleGenerate(overrideCommander?: string) {
    let chosenCommander = (overrideCommander ?? commanderName).trim();
    setLoading(true);
    setError(null);
    setResult(null);
    setGenerateStatus("Starte Generierung...");
    const onEvent = (event: { type: string; [key: string]: unknown }) => {
      if (event.type === "status") setGenerateStatus(event.message as string);
    };
    const post = (body: Record<string, unknown>) =>
      streamNdjson(
        "/api/ai-deck-generator",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
        onEvent
      );

    try {
      if (!format.commander) {
        const deck = (await post({ format: format.key, colors })) as unknown as GenerateResult;
        setAlternatives([]);
        setResult({ ...deck, alternativeCommanders: [] });
        return;
      }
      const base = isCommander ? { bracket } : { format: format.key };
      let alts = overrideCommander
        ? alternatives.filter((a) => a.name !== overrideCommander)
        : [];
      if (!chosenCommander) {
        const phase1 = await post(base);
        chosenCommander = (phase1?.commander as { name: string }).name;
        alts = (phase1?.alternativeCommanders as AlternativeCommander[]) ?? [];
        setGenerateStatus(`Commander gewählt: ${chosenCommander} - baue jetzt das Deck...`);
      }
      const phase2 = await post({ ...base, commanderName: chosenCommander });
      setAlternatives(alts);
      const finalResult = phase2 as unknown as GenerateResult;
      finalResult.alternativeCommanders = alts;
      setResult(finalResult);
    } catch (e) {
      setError(describeError(e, "Fehler beim Generieren"));
    } finally {
      setLoading(false);
      setGenerateStatus(null);
    }
  }

  function handleUseAlternative(name: string) {
    setCommanderName(name);
    handleGenerate(name);
  }

  async function handleCreateDeck() {
    if (!result) return;
    setCreating(true);
    setError(null);
    const fail = (message: string) => {
      setCreating(false);
      setError(message);
    };
    const send = (url: string, body: unknown) =>
      fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    // Karten stammen aus der Sammlung: nur ins Deck legen, nicht noch einmal buchen
    const entries = (cards: GeneratedCard[]) => ({
      entries: cards.map((c) => ({ name: c.name, quantity: c.quantity, scryfallId: c.scryfall_id ?? undefined })),
      addToCollection: false,
    });

    const deckRes = await send("/api/decks", {
      name: result.deckName || `${result.commander?.name ?? deckFormat(result.format).label} (KI-Deck)`,
      format: deckFormat(result.format).key,
      ...(result.commander ? { commanderName: result.commander.name } : {}),
    });
    const deckData = await deckRes?.json().catch(() => null);
    if (!deckRes?.ok) return fail(deckData?.error ?? "Deck konnte nicht angelegt werden");

    const cardsRes = await send(`/api/decks/${deckData.deck.id}/cards`, entries(result.cards));
    if (!cardsRes?.ok) {
      const cardsData = await cardsRes?.json().catch(() => null);
      return fail(`Das Deck ist angelegt, aber noch leer: ${cardsData?.error ?? "Karten konnten nicht importiert werden"}`);
    }
    if (result.sideboard?.length) {
      const sideRes = await send(`/api/decks/${deckData.deck.id}/side`, entries(result.sideboard));
      if (!sideRes?.ok) return fail("Das Deck ist angelegt, aber das Sideboard konnte nicht übernommen werden.");
    }
    setCreating(false);

    router.push(`/decks/${deckData.deck.id}`);
    router.refresh();
  }

  const grouped = result
    ? CATEGORY_ORDER.map((cat) => ({
        category: cat,
        cards: result.cards.filter((c) => c.category === cat),
      })).filter((g) => g.cards.length > 0)
    : [];

  // Alle Karten des Vorschlags in Anzeigereihenfolge – zum Durchwischen
  const viewerCards: ViewerCard[] = [
    ...(result?.commander ? [{ key: "commander", name: result.commander.name, image_url: result.commander.imageUrl }] : []),
    ...grouped.flatMap((g) => g.cards).map((c) => ({ ...c, key: `main:${c.name}`, image_url: c.image_url ?? null })),
    ...(result?.sideboard ?? []).map((c) => ({ ...c, key: `side:${c.name}`, image_url: c.image_url ?? null })),
  ];
  const openCard = (key: string) => setView({ cards: viewerCards, index: viewerCards.findIndex((c) => c.key === key) });
  const cardTile = (c: GeneratedCard, section: "main" | "side") => (
    <button
      key={c.name}
      type="button"
      onClick={() => openCard(`${section}:${c.name}`)}
      aria-label={`${c.name} ansehen`}
      className="surface min-w-0 rounded-xl px-2 py-1.5 text-left text-xs text-zinc-300 hover:border-indigo-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
    >
      {c.quantity > 1 ? `${c.quantity}x ` : ""}
      {c.name}
    </button>
  );
  const resultFormat = deckFormat(result?.format);

  return (
    <main className="page max-w-5xl">
      <PageHeader
        eyebrow="Mit Claude"
        title="AI Deck Generator"
        subtitle="Wähle ein Format – Claude baut daraus das stärkste Deck aus deinen freien Karten (nicht in anderen Decks verbaut)."
      />

      {savedList.length > 0 && (
        <details className="surface p-4">
          <summary className="cursor-pointer font-medium">Frühere Vorschläge ({savedList.length})</summary>
          <ul className="mt-3 space-y-1 text-sm">
            {savedList.map((g) => (
              <li key={g.id} className="flex flex-wrap items-baseline justify-between gap-2 border-b border-zinc-800/60 py-1">
                <span>
                  {g.title ?? "Vorschlag"}
                  <span className="text-xs text-zinc-500">
                    {" "}
                    · {formatDateTime(g.createdAt)}
                    {g.params?.format && g.params.format !== "commander" ? ` · ${deckFormat(g.params.format).label}` : ""}
                    {g.params?.bracket ? ` · Bracket ${g.params.bracket}` : ""}
                  </span>
                </span>
                <button
                  onClick={() => openSaved(g.id)}
                  disabled={loadingSaved === g.id}
                  className="text-indigo-400 hover:underline text-xs disabled:opacity-50"
                >
                  {loadingSaved === g.id ? "Lade…" : "Anzeigen"}
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-zinc-500">Gespeicherte Vorschläge kosten beim erneuten Anzeigen nichts.</p>
        </details>
      )}

      <div className="surface p-4 space-y-4">
        <div>
          <label htmlFor="ai-format" className="block text-sm font-medium text-indigo-300 mb-2">
            Format
          </label>
          <select
            id="ai-format"
            value={formatKey}
            disabled={loading}
            onChange={(e) => {
              setFormatKey(e.target.value as DeckFormatKey);
              setCommanderName("");
              setCommanderOptions(null);
            }}
            className="input max-w-md"
          >
            <FormatOptions formats={DECK_FORMATS} />
          </select>
          <p className="mt-1.5 text-xs text-zinc-500">{format.hint}</p>
        </div>
        {!format.commander && (
          <div>
            <p className="text-sm font-medium text-indigo-300 mb-2">Farben (bis zu drei, optional)</p>
            <div className="flex flex-wrap gap-2">
              {COLOR_LABEL.map(([c, label]) => {
                const on = colors.includes(c);
                return (
                  <button
                    key={c}
                    type="button"
                    aria-pressed={on}
                    aria-label={label}
                    disabled={loading || (!on && colors.length >= 3)}
                    onClick={() => setColors(on ? colors.filter((x) => x !== c) : [...colors, c])}
                    className={`grid h-11 w-11 place-items-center rounded-full border transition disabled:opacity-40 ${
                      on ? "border-indigo-400 bg-indigo-500/20 ring-2 ring-indigo-500/60" : "border-white/10 bg-white/[0.04]"
                    }`}
                  >
                    <ManaPip symbol={c} size="md" />
                  </button>
                );
              })}
            </div>
            <p className="mt-1.5 text-xs text-zinc-500">
              {colors.length ? "Claude nutzt nur diese Farben." : "Ohne Auswahl: die zwei Farben, in denen du die meisten passenden Karten frei hast."}
            </p>
          </div>
        )}
        {isCommander && (
        <div>
          <p className="text-sm font-medium text-indigo-300 mb-2">Ziel-Bracket</p>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {BRACKETS.map((b) => (
              <button
                key={b.value}
                onClick={() => setBracket(b.value)}
                className={`text-left rounded-lg border p-3 transition ${
                  bracket === b.value
                    ? "border-indigo-400 ring-2 ring-indigo-500/60 bg-zinc-800/50"
                    : "border-zinc-800 hover:border-indigo-500 bg-zinc-950/50"
                }`}
              >
                <p className="font-medium text-sm">{b.label}</p>
                <p className="text-xs text-zinc-400 mt-1">{b.description}</p>
              </button>
            ))}
          </div>
        </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={() => handleGenerate()}
            disabled={loading}
            className="btn-primary"
          >
            {loading ? `Generiere... (${elapsedSeconds}s)` : "🔮 Schlag mir mein nächstes Deck vor"}
          </button>
          {commanderName && !loading && (
            <span className="text-xs text-zinc-400">
              Commander-Vorgabe: <span className="text-zinc-200">{commanderName}</span>{" "}
              <button onClick={() => setCommanderName("")} className="text-red-400 hover:text-red-300 ml-1">
                ✕ entfernen
              </button>
            </span>
          )}
        </div>

        {loading && generateStatus && (
          <p className="text-xs text-indigo-300 flex items-center gap-2">
            <span className="inline-block h-2 w-2 rounded-full bg-indigo-400 animate-pulse" />
            {generateStatus}
          </p>
        )}
        {loading && (
          <p className="text-xs text-zinc-500">
            Eine komplette Generierung kann je nach Sammlungsgröße 1-4 Minuten dauern.
          </p>
        )}
        {error && <p className="text-sm text-red-400">{error}</p>}
      </div>

      {!result && format.commander && (
        <div className="surface p-4 space-y-3">
          <button
            onClick={() => setShowCommanderPicker((v) => !v)}
            className="text-sm font-medium text-indigo-300 hover:text-indigo-200 transition"
          >
            {showCommanderPicker ? "▾" : "▸"} Commander selbst vorgeben (optional)
          </button>
          {showCommanderPicker && (
            <div className="space-y-3">
              <input
                value={commanderName}
                onChange={(e) => setCommanderName(e.target.value)}
                placeholder="z. B. Atraxa, Praetors' Voice"
                className="input max-w-md"
              />
              {loadingCommanders && (
                <p className="text-sm text-zinc-500">Suche mögliche Commander in deiner Sammlung…</p>
              )}
              {!loadingCommanders && commanderOptions && commanderOptions.length > 0 && (
                <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-3">
                  {commanderOptions.map((c) => (
                    <div key={c.name} className="relative">
                    <button
                      onClick={() => setCommanderName(c.name)}
                      className={`relative block w-full rounded-lg overflow-hidden border text-left transition ${
                        commanderName === c.name
                          ? "border-indigo-400 ring-2 ring-indigo-500/60"
                          : "border-zinc-800 hover:border-indigo-500"
                      }`}
                    >
                      {c.imageUrl ? (
                        <Image src={c.imageUrl} alt={c.name} width={244} height={340} className="w-full h-auto" />
                      ) : (
                        <div className="aspect-[244/340] flex items-center justify-center text-zinc-600 text-xs p-2 text-center bg-zinc-950">
                          {c.name}
                        </div>
                      )}
                      {c.hasDeck && (
                        <span className="absolute top-1 left-1 bg-black/70 text-[10px] rounded px-1.5 py-0.5">
                          hat schon Deck
                        </span>
                      )}
                    </button>
                    <ZoomButton
                      name={c.name}
                      onClick={() => setView({ cards: commanderOptions.map((x) => ({ key: x.name, name: x.name, image_url: x.imageUrl })), index: commanderOptions.indexOf(c) })}
                      className="bottom-0 right-0"
                    />
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {result && (
        <div className="space-y-6">
          {result.savedAt && (
            <p className="text-sm text-zinc-400">
              Vorschlag aus der Abfrage vom <strong className="text-zinc-200">{formatDateTime(result.savedAt)}</strong> –
              gespeichert unter „Frühere Vorschläge“.
            </p>
          )}
          <div className="surface p-4 flex gap-4 items-start">
            {result.commander?.imageUrl && (
              <button type="button" onClick={() => openCard("commander")} aria-label={`${result.commander.name} ansehen`} className="shrink-0">
                <Image src={result.commander.imageUrl} alt={result.commander.name} width={100} height={140} className="rounded-md" />
              </button>
            )}
            <div className="min-w-0 space-y-2">
              <h2 className="text-lg font-medium">
                {result.deckName || result.commander?.name || resultFormat.label}
                {result.commander && <span className="text-zinc-400 font-normal"> · {result.commander.name}</span>}
              </h2>
              {(result.colors || resultFormat.key !== "commander") && (
                <p className="flex flex-wrap items-center gap-1.5 text-sm text-zinc-300">
                  {resultFormat.label}
                  {result.colors?.map((c) => <ManaPip key={c} symbol={c} />)}
                </p>
              )}
              <p className="text-sm text-zinc-400">{result.strategy}</p>
              <p className="text-sm text-zinc-500">
                {result.totalCount} Karten
                {result.sideboard && ` + ${result.sideboard.reduce((n, c) => n + c.quantity, 0)} im Sideboard`} (aus deiner Sammlung, aktuell
                frei verfügbar)
                {result.sideboard && ". Standardländer sind immer eingeplant, auch wenn du sie nicht erfasst hast."}
              </p>
              <button
                onClick={handleCreateDeck}
                disabled={creating}
                className="btn bg-emerald-600 hover:bg-emerald-500 text-white"
              >
                {creating ? "Deck wird erstellt..." : "Deck erstellen"}
              </button>
            </div>
          </div>

          {!!result.totalCount && resultFormat.commander === false && result.totalCount < resultFormat.size && (
            <p className="text-sm text-rose-300">
              Es fehlen noch {resultFormat.size - result.totalCount} Karten bis {resultFormat.size}: Deine freien Karten reichen in diesen Farben nicht aus.
            </p>
          )}

          {result.bracketJustification && (
          <div className="surface p-4 space-y-2">
            <p className="text-sm font-medium text-indigo-300">
              {result.targetBracket ? `Bracket-Einschätzung (Ziel: Bracket ${result.targetBracket})` : "Einschätzung"}
            </p>
            <p className="text-sm text-zinc-400">{result.bracketJustification}</p>
            {result.bracketCheck && (
              <div className="text-xs text-zinc-500 space-y-1 border-t border-zinc-800 pt-2">
                <p>
                  Regelbasierte Gegenprüfung: <span className="text-zinc-300">{result.bracketCheck.label}</span>
                  {result.bracketCheck.gameChangers.length > 0 && (
                    <> · Game Changer im Deck: {result.bracketCheck.gameChangers.join(", ")}</>
                  )}
                </p>
                {result.bracketCheck.reasons.map((r) => (
                  <p key={r}>· {r}</p>
                ))}
              </div>
            )}
          </div>
          )}

          {result.improvementAdvice && (
            <p className="text-sm text-amber-300 bg-amber-900/20 border border-amber-800/50 rounded-md px-3 py-2">
              {result.improvementAdvice}
            </p>
          )}

          {result.alternativeCommanders.length > 0 && (
            <div className="surface p-4 space-y-3">
              <p className="text-sm font-medium text-indigo-300">Alternative Commander</p>
              <div className="grid gap-3 sm:grid-cols-3">
                {result.alternativeCommanders.map((a) => (
                  <div key={a.name} className="flex gap-3 rounded-lg border border-zinc-800 bg-zinc-950/50 p-3">
                    {a.imageUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          setView({
                            cards: result.alternativeCommanders.map((x) => ({ key: x.name, name: x.name, image_url: x.imageUrl })),
                            index: result.alternativeCommanders.indexOf(a),
                          })
                        }
                        aria-label={`${a.name} ansehen`}
                        className="shrink-0 self-start"
                      >
                        <Image src={a.imageUrl} alt={a.name} width={60} height={84} className="rounded-md" />
                      </button>
                    )}
                    <div className="space-y-1">
                      <p className="font-medium text-sm">{a.name}</p>
                      <p className="text-xs text-zinc-400">{a.reasoning}</p>
                      <button
                        onClick={() => handleUseAlternative(a.name)}
                        disabled={loading}
                        className="text-xs text-indigo-400 hover:text-indigo-300 disabled:opacity-50"
                      >
                        → Deck mit diesem Commander bauen
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {grouped.map((group) => (
            <div key={group.category}>
              <p className="text-sm font-medium text-indigo-300 mb-2">
                {group.category} ({group.cards.reduce((sum, c) => sum + c.quantity, 0)})
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2">
                {group.cards.map((c) => cardTile(c, "main"))}
              </div>
            </div>
          ))}

          {!!result.sideboard?.length && (
            <div>
              <p className="text-sm font-medium text-indigo-300 mb-2">
                Sideboard ({result.sideboard.reduce((n, c) => n + c.quantity, 0)}/{SIDEBOARD_MAX})
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2">
                {result.sideboard.map((c) => cardTile(c, "side"))}
              </div>
            </div>
          )}

          {result.combos && (result.combos.included.length > 0 || result.combos.almostIncluded.length > 0) && (
            <div className="space-y-4">
              <p className="text-sm font-medium text-indigo-300">
                🧩 Combos (verifiziert über Commander Spellbook)
              </p>

              {result.combos.included.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs text-zinc-500">Im Deck enthalten</p>
                  {result.combos.included.map((c) => (
                    <div
                      key={c.cards.join("+")}
                      className="bg-emerald-900/20 border border-emerald-800/50 rounded-md px-3 py-2 text-sm"
                    >
                      <p className="font-medium text-emerald-300">{c.cards.join(" + ")}</p>
                      <p className="text-xs text-zinc-400 mt-1">{c.description}</p>
                      {c.produces.length > 0 && (
                        <p className="text-xs text-zinc-500 mt-1">→ {c.produces.join(", ")}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {result.combos.almostIncluded.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs text-zinc-500">
                    Fast vorhanden – fehlt nur 1-2 Karten (lohnende Ergänzung für die Sammlung)
                  </p>
                  {result.combos.almostIncluded.map((c) => (
                    <div
                      key={c.cards.join("+")}
                      className="bg-amber-900/20 border border-amber-800/50 rounded-md px-3 py-2 text-sm"
                    >
                      <p className="font-medium text-amber-300">{c.cards.join(" + ")}</p>
                      <p className="text-xs text-zinc-500">Fehlt: {c.missing.join(", ")}</p>
                      <p className="text-xs text-zinc-400 mt-1">{c.description}</p>
                      {c.produces.length > 0 && (
                        <p className="text-xs text-zinc-500 mt-1">→ {c.produces.join(", ")}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
      {view && view.cards[view.index] && (
        <CardViewer cards={view.cards} index={view.index} onIndexChange={(index) => setView({ ...view, index })} onClose={() => setView(null)} />
      )}
    </main>
  );
}

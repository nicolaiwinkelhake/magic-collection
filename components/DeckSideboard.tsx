"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { CardSearch } from "@/components/CardSearch";
import { TradeCollectionBrowser, type BrowsableCard } from "@/components/TradeCollectionBrowser";
import { createClient } from "@/lib/supabase/client";
import { selectAll } from "@/lib/supabase/selectAll";
import { addToBasket, type Basket } from "@/lib/tradeBasket";
import { parseDeckList } from "@/lib/parseDeckList";
import { ManaCost } from "@/components/ui/Mana";
import { CardViewer, viewerButton } from "@/components/ui/CardViewer";
import { SIDEBOARD_MAX } from "@/lib/deckFormats";
import { formatEur } from "@/lib/format";

// Side Deck eines Decks: Karten, die (noch) nicht im Deck sind – zum Tauschen
// je nach Runde, als Ideen oder Ersatz. Zählt nicht zu Anzahl, Analyse,
// Legalität und Deckwert. Karten lassen sich ins Deck schieben und zurück.

export type SideCard = {
  id: string;
  scryfall_id: string | null;
  name: string;
  image_url: string | null;
  mana_cost: string | null;
  type_line: string | null;
  oracle_text?: string | null;
  colors?: string[] | null;
  color_identity?: string[] | null;
  price_eur: number | null;
  price_eur_foil: number | null;
  set_code: string | null;
  collector_number: string | null;
  foil: boolean;
};

// Überschriften aus kopierten Decklisten (Moxfield, Archidekt …) überspringen
const HEADER = /^(commander|deck|main ?deck|sideboard|side ?deck|maybeboard|companion|mainboard)\s*:?\s*(\(\d+\))?$/i;
const COLL_COLS = "id, scryfall_id, name, name_de, image_url, foil, quantity, price_eur, price_eur_foil, set_code, rarity, type_line, colors, color_identity, cmc, for_trade, created_at";

const priceOf = (c: SideCard) => (c.foil ? c.price_eur_foil ?? c.price_eur : c.price_eur);

const FLASH = "side-deck-flash";

export function DeckSideboard({
  deckId,
  cards: initial,
  onChanged,
  isTest = false,
  sideboard = false,
}: {
  deckId: string;
  cards: SideCard[];
  onChanged: () => void;
  /** Testdeck: Import bucht standardmäßig nicht in die Sammlung */
  isTest?: boolean;
  /** 60-Karten-Format: echtes Sideboard (bis 15 Karten, zählt für die Regeln) */
  sideboard?: boolean;
}) {
  // eigene Liste: Hinzufügen/Entfernen ohne Neuladen; Verschieben ins Deck lädt die Seite neu
  const [cards, setCards] = useState<SideCard[]>(initial);
  useEffect(() => setCards(initial), [initial]);
  const label = sideboard ? "Sideboard" : "Side Deck";
  const [viewKey, setViewKey] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  // Meldung über das Neuladen hinweg (nach „ins Deck“)
  useEffect(() => {
    try {
      const m = sessionStorage.getItem(FLASH);
      if (m) {
        sessionStorage.removeItem(FLASH);
        setMsg(m);
        setTimeout(() => setMsg(null), 3000);
      }
    } catch {}
  }, []);
  const [panel, setPanel] = useState<"none" | "import">("none");
  const [text, setText] = useState("");
  // Importierte Karten auch in die Sammlung buchen? (wie beim Deck-Import; Wahl wird gemerkt, nicht bei Testdecks)
  const [toCollection, setToCollectionState] = useState(!isTest);
  useEffect(() => {
    if (isTest) return;
    try {
      if (localStorage.getItem("side-import-to-collection") === "0") setToCollectionState(false);
    } catch {}
  }, [isTest]);
  const setToCollection = (v: boolean) => {
    setToCollectionState(v);
    if (isTest) return;
    try {
      localStorage.setItem("side-import-to-collection", v ? "1" : "0");
    } catch {}
  };
  const [browse, setBrowse] = useState(false);
  const [mine, setMine] = useState<BrowsableCard[] | null>(null);
  const [mineFailed, setMineFailed] = useState(false);
  const [basket, setBasket] = useState<Basket>([]);

  async function openCollection() {
    setBrowse(true);
    setBasket([]);
    if (mine) return;
    try {
      const supabase = createClient();
      setMine(await selectAll<BrowsableCard>(() => supabase.from("cards").select(COLL_COLS).order("name").order("id")));
    } catch {
      setMineFailed(true);
    }
  }

  function closeCollection() {
    setBrowse(false);
    const entries = basket.filter((b) => (b.card as BrowsableCard).scryfall_id).map((b) => ({
      scryfallId: (b.card as BrowsableCard).scryfall_id,
      quantity: b.qty,
      foil: b.card.foil,
    }));
    const n = basket.reduce((s, b) => s + b.qty, 0);
    if (entries.length) void call("POST", { entries }, `${n} ${n === 1 ? "Karte" : "Karten"} aus der Sammlung ins ${label} gelegt`);
  }

  async function runImport() {
    const entries = parseDeckList(text).filter((e) => !HEADER.test(e.name.trim()));
    if (!entries.length) return setMsg("Fehler: keine Karten in der Liste erkannt");
    const ok = await call("POST", { entries, addToCollection: toCollection }, "");
    if (!ok) return;
    const n = entries.reduce((s, e) => s + e.quantity, 0) - (ok.notFound?.length ?? 0);
    const booked = ok.booked ? ` · ${ok.booked} in die Sammlung gebucht` : "";
    const done = ok.notFound?.length
      ? `${ok.inserted} Karten importiert${booked} · nicht gefunden: ${ok.notFound.join(", ")}`
      : `${ok.inserted ?? n} Karten importiert${booked}`;
    setMsg(done);
    if (ok.booked) {
      // Sammlung hat sich geändert: Seiten-Zwischenspeicher leeren (sonst fehlen die
      // Karten bis zu 3 Minuten in der Sammlung); Meldung übersteht das Neuladen
      try {
        sessionStorage.setItem(FLASH, done);
      } catch {}
      onChanged();
    }
    setText("");
    setPanel("none");
  }

  // gleiche Karte (Druck + Foil) gestapelt
  const stacks = useMemo(() => {
    const m = new Map<string, SideCard[]>();
    for (const c of cards) {
      const k = `${c.scryfall_id ?? c.name}|${c.foil}`;
      m.set(k, [...(m.get(k) ?? []), c]);
    }
    return Array.from(m.values()).sort((a, b) => a[0].name.localeCompare(b[0].name));
  }, [cards]);
  const viewIndex = viewKey ? stacks.findIndex((g) => g[0].id === viewKey) : -1;
  const value = cards.reduce((s, c) => s + (priceOf(c) ?? 0), 0);

  async function call(
    method: "POST" | "PATCH" | "DELETE",
    body: { ids?: string[]; [k: string]: unknown },
    done: string,
  ): Promise<{ inserted?: number; booked?: number; notFound?: string[]; cards?: SideCard[] } | null> {
    setBusy(true);
    setMsg(null);
    const res = await fetch(`/api/decks/${deckId}/side`, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).catch(() => null);
    setBusy(false);
    const data = await res?.json().catch(() => ({}));
    if (!res?.ok) {
      setMsg(`Fehler: ${data?.error ?? res?.status ?? "Verbindung"}${data?.notFound?.length ? ` (${data.notFound.join(", ")})` : ""}`);
      return null;
    }
    if (method === "POST" && Array.isArray(data?.cards)) setCards((c) => [...c, ...data.cards]);
    if (method === "DELETE") setCards((c) => c.filter((x) => !body.ids?.includes(x.id)));
    if (sideboard && method !== "PATCH") onChanged(); // Regelprüfung zählt das Sideboard mit
    if (method === "PATCH") {
      // Deck ändert sich → Seite neu laden, Meldung mitnehmen
      try {
        if (done) sessionStorage.setItem(FLASH, done);
      } catch {}
      onChanged();
      return data ?? {};
    }
    if (done) {
      setMsg(done);
      setTimeout(() => setMsg(null), 2500);
    }
    return data ?? {};
  }

  return (
    <section className="surface p-4 space-y-3" aria-labelledby="side-deck-title">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="side-deck-title" className="font-medium text-lg">
          {label}{" "}
          <span className={`text-sm font-normal tabular-nums ${sideboard && cards.length > SIDEBOARD_MAX ? "text-rose-300" : "text-zinc-500"}`}>
            {cards.length}
            {sideboard && `/${SIDEBOARD_MAX}`}
          </span>
        </h2>
        {cards.length > 0 && <span className="text-sm text-emerald-400 tabular-nums">{formatEur(value)}</span>}
      </div>
      <p className="text-xs text-zinc-500">
        {sideboard
          ? `Bis zu ${SIDEBOARD_MAX} Karten zum Austauschen zwischen den Spielen. Sie zählen bei der Regelprüfung mit (höchstens 4 Kopien zusammen mit dem Deck), nicht beim Deckwert.`
          : "Karten zum Austauschen oder als Ideen. Sie zählen nicht zum Deck (Anzahl, Analyse, Legalität, Deckwert)."}{" "}
        Mit ↑ kommen sie ins Deck;
        aus dem Deck (Reiter „Karten“) kommen sie über „Auswählen“ oder die Kartenansicht hierher.
      </p>

      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => void openCollection()} disabled={busy} className="btn-secondary h-10 px-2 text-sm whitespace-normal leading-tight text-center disabled:opacity-40">
          Aus Sammlung wählen
        </button>
        <button
          type="button"
          onClick={() => setPanel((v) => (v === "import" ? "none" : "import"))}
          aria-expanded={panel === "import"}
          className={`btn-secondary h-10 px-2 text-sm whitespace-normal leading-tight text-center ${panel === "import" ? "ring-1 ring-indigo-400/60" : ""}`}
        >
          Liste importieren
        </button>
      </div>
      {panel === "import" && (
        <div className="space-y-2">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={6}
            placeholder={"1 Sol Ring\n2x Lightning Bolt\n1 Brainstorm (C21) 263 *F*"}
            aria-label={`Kartenliste für das ${label}`}
            className="w-full rounded-xl bg-white/5 border border-white/10 p-3 text-sm outline-none focus:border-indigo-400/70 placeholder:text-zinc-600"
          />
          <p className="text-xs text-zinc-500">Eine Karte pro Zeile, wie beim Deck-Import. Kopierte Listen aus Moxfield, Archidekt & Co. gehen auch.</p>
          <label className="flex items-start gap-2 text-sm cursor-pointer">
            <input type="checkbox" checked={toCollection} onChange={(e) => setToCollection(e.target.checked)} disabled={busy} className="rounded mt-0.5" />
            <span>
              <span className="text-zinc-200">Auch in die Sammlung buchen</span>
              <span className="block text-xs text-zinc-500">
                {toCollection
                  ? `Die Karten kommen ins ${label} und zusätzlich in deine Sammlung.`
                  : `Nur ins ${label} – deine Sammlung bleibt unverändert (z. B. wenn du die Karten schon hast oder erst planst).`}
              </span>
            </span>
          </label>
          <button type="button" onClick={() => void runImport()} disabled={busy || !text.trim()} className="btn-primary w-full disabled:opacity-40">
            {busy ? "Importiere …" : `Ins ${label} importieren`}
          </button>
        </div>
      )}

      <CardSearch
        value={query}
        onChange={setQuery}
        onPick={(match) => {
          setQuery("");
          void call("POST", { scryfallIds: [match.id] }, `${match.name} ins ${label} gelegt`);
        }}
        onFallback={() => setMsg("Keine Karte gefunden – Namen prüfen.")}
        busy={busy}
        suggestions={[]}
        onSuggestion={setQuery}
      />
      {msg && (
        <p role="status" className={`text-sm ${msg.startsWith("Fehler") ? "text-rose-300" : "text-emerald-300"}`}>
          {msg}
        </p>
      )}

      {stacks.length === 0 ? (
        <p className="text-sm text-zinc-500">Noch leer.</p>
      ) : (
        <ul className="divide-y divide-white/5 -mx-1">
          {stacks.map((group) => {
            const c = group[0];
            const p = priceOf(c);
            return (
              <li key={c.id} className="flex items-center gap-3 px-1 py-2">
                <button type="button" onClick={() => setViewKey(c.id)} aria-label={`${c.name} ansehen`} className="flex min-w-0 flex-1 items-center gap-3 rounded-lg text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400">
                <span className="shrink-0 w-10 h-14 rounded-[4px] overflow-hidden bg-zinc-800">
                  {c.image_url && <Image src={c.image_url} alt="" width={40} height={56} className="w-full h-full object-cover" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-1.5 min-w-0">
                    {group.length > 1 && <span className="shrink-0 text-xs text-zinc-500 tabular-nums">{group.length}×</span>}
                    <span className="line-clamp-2 text-sm font-medium leading-tight">{c.name}</span>
                  </span>
                  <span className="mt-0.5 flex items-center gap-1.5 min-w-0 text-xs text-zinc-500">
                    <ManaCost cost={c.mana_cost} size="xs" />
                    {c.set_code && (
                      <span className="truncate">
                        <span className="uppercase">{c.set_code}</span>
                        {c.foil && <span className="text-fuchsia-300"> · Foil</span>}
                      </span>
                    )}
                    <span className="shrink-0 ml-auto tabular-nums text-emerald-400">{p != null ? formatEur(p) : "–"}</span>
                  </span>
                </span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void call("PATCH", { ids: [c.id], to: "main" }, `${c.name} ins Deck verschoben`)}
                  aria-label={`${c.name} ins Deck verschieben`}
                  title="Ins Deck verschieben"
                  className="hit relative shrink-0 grid place-items-center w-8 h-8 rounded-full bg-white/5 text-zinc-300 hover:text-white hover:bg-indigo-500/40 transition disabled:opacity-40"
                >
                  ↑
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void call("DELETE", { ids: [c.id] }, `${c.name} aus dem ${label} entfernt`)}
                  aria-label={`${c.name} aus dem ${label} entfernen`}
                  title={group.length > 1 ? "Eine Kopie entfernen" : "Entfernen"}
                  className="hit relative shrink-0 grid place-items-center w-8 h-8 rounded-full text-zinc-500 hover:text-white hover:bg-red-600/80 transition disabled:opacity-40"
                >
                  ✕
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {viewIndex >= 0 && (
        <CardViewer
          cards={stacks.map((g) => ({ ...g[0], key: g[0].id, quantity: g.length }))}
          index={viewIndex}
          onIndexChange={(i) => setViewKey(stacks[i][0].id)}
          onClose={() => setViewKey(null)}
          actions={(v) => {
            const c = stacks.find((g) => g[0].id === v.key)?.[0];
            return sideboard && c?.scryfall_id ? (
              <button
                onClick={() => void call("POST", { entries: [{ name: c.name, scryfallId: c.scryfall_id, foil: c.foil, quantity: 1 }] }, `Weitere Kopie von ${c.name} ins ${label} gelegt`)}
                disabled={busy}
                className={`${viewerButton.secondary} disabled:opacity-40`}
              >
                + Weitere Kopie
              </button>
            ) : null;
          }}
        />
      )}
      {browse && (
        <TradeCollectionBrowser
          title="Deine Sammlung"
          cards={mine}
          failed={mineFailed}
          basket={basket}
          onAdd={(card) => setBasket((b) => addToBasket(b, [card]))}
          onClose={closeCollection}
          hint={`Antippen legt die Karte ins ${label}`}
          backLabel={`Ins ${label} übernehmen`}
          target={`ins ${label}`}
        />
      )}
    </section>
  );
}

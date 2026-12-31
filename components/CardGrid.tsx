"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

// Karten, die sofort aufgebaut werden, und Nachschub je Scroll-Schritt
const FIRST_BATCH = 60;
const NEXT_BATCH = 180;
import { useRouter } from "next/navigation";
import Image from "next/image";
import { formatPercentShort } from "@/lib/priceChange";
import { formatEur, formatDate } from "@/lib/format";
import { cardValue } from "@/lib/valuation";
import { EmptyState } from "@/components/ui/States";
import { CardViewToggle, QuantityBadge, useCardView } from "@/components/ui/CardView";
import { ManaCost, RarityDot } from "@/components/ui/Mana";
import type { Card, Folder } from "@/lib/types";
import { FolderPicker } from "@/components/ui/FolderPicker";
import { withFolder } from "@/lib/folders";
import { copiesInDecks, deckUseLabel, type DeckUse } from "@/lib/deckUsage";
import { versionsOf, visibleVersions } from "@/lib/cardVersions";
import { groupCards, type GroupKey } from "@/lib/collectionGroups";
import { SwipeSheet } from "@/components/ui/SwipeSheet";
import { SelectionBar } from "@/components/ui/SelectionBar";
import { prune, toggleAll } from "@/lib/selection";
import { PrintPicker } from "@/components/ui/PrintPicker";
import { DeckPicker, type DeckOption } from "@/components/ui/DeckPicker";
import { haptic } from "@/lib/haptics";
import { STAMP_LABEL, type CardTradeMark, type StampState } from "@/lib/tradeMarks";

export function CardGrid({
  cards,
  allCards,
  groupBy = "none",
  folders = [],
  onFoldersChanged,
  readOnly = false,
  detailActions,
  selectAction,
  deckUses = {},
  ownerDeckUses,
  ownerName,
  owned,
  ownerLabels,
  tradeMarks,
  noStock = false,
  decks = [],
  renderList,
  percentOf,
}: {
  /** Preisänderung je Exemplar in Prozent (Sammlung), null = keine Angabe */
  percentOf?: (card: Card) => number | null;
  /** eigene Darstellung statt Raster (z. B. Gewinner/Verlierer); Antippen öffnet das gewohnte Kartendetail */
  renderList?: (open: (card: Card) => void) => ReactNode;
  cards: Card[];
  /** ungefilterte Sammlung: im Kartendetail zu allen Versionen wechseln, auch zu ausgeblendeten */
  allCards?: Card[];
  /** eigene Decks – Karten lassen sich hineinlegen */
  decks?: DeckOption[];
  /** in welchen eigenen Decks steckt der Eintrag (nach card.id) */
  deckUses?: Record<string, DeckUse[]>;
  /** Geteilte Sammlung: in welchen Decks/Side Decks/Testdecks des Besitzers steckt der Eintrag */
  ownerDeckUses?: Record<string, DeckUse[]>;
  /** Geteilte Sammlung eines Freundes: dessen Name (sonst ownerLabels je Eintrag) */
  ownerName?: string;
  /** Geteilte Sammlung: wie oft ich selbst die Karte habe (je Eintrag-ID) */
  owned?: Record<string, number>;
  /** Geteilte Sammlungen aller Freunde: wem der Eintrag gehört (je Eintrag-ID) */
  ownerLabels?: Record<string, string>;
  /** Geteilte Sammlung: Trade-Stempel (angefragt/vereinbart/abgelehnt/vergeben) je Eintrag-ID */
  tradeMarks?: Record<string, CardTradeMark>;
  /** Kein Bestand (z. B. Katalog): Detail ohne Anzahl/Zustand/Bestandswert */
  noStock?: boolean;
  groupBy?: GroupKey;
  /** nur ansehen (z. B. geteilte Sammlung eines Freundes): kein Bearbeiten */
  readOnly?: boolean;
  /** zusätzliche Knöpfe im Kartendetail (z. B. "Für Trade anfragen") */
  detailActions?: (card: Card) => ReactNode;
  /** Mehrfachauswahl mit eigener Aktion statt Entfernen (z. B. Trade) */
  selectAction?: { label: string; onRun: (cards: Card[]) => void };
  /** eigene Ordner (Migration 014) – zum Verschieben */
  folders?: Folder[];
  /** nach Anlegen eines Ordners beim Verschieben */
  onFoldersChanged?: () => void;
}) {
  const router = useRouter();

  // Optimistische lokale Kopie: Änderungen sofort anzeigen, Server folgt.
  // Mit `allCards` umfasst sie die ganze Sammlung, gezeigt wird nur `cards`.
  const source = allCards ?? cards;
  const [local, setLocal] = useState<Card[]>(source);
  useEffect(() => setLocal(source), [source]);
  const listed = useMemo(() => {
    if (!allCards) return local;
    const byId = new Map(local.map((c) => [c.id, c]));
    return cards.flatMap((c) => byId.get(c.id) ?? []);
  }, [allCards, cards, local]);

  const [view, setView] = useCardView(true);
  const [editing, setEditing] = useState<Card | null>(null);
  // Listenplatz, von dem aus geblättert wird – bleibt stehen, wenn man im
  // Detail zu einer anderen Version wechselt (die evtl. ausgefiltert ist).
  const [anchorId, setAnchorId] = useState<string | null>(null);
  const [allVersions, setAllVersions] = useState(false);
  const [preview, setPreview] = useState<Card | null>(null);
  // Ändert sich die Karte von außen (z. B. andere Version im Katalog), das offene Detail mitziehen
  useEffect(() => setEditing((e) => (e ? local.find((c) => c.id === e.id) ?? e : e)), [local]);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [printFor, setPrintFor] = useState<Card | null>(null);
  // Ordner zuordnen: ausgewählte Karten bzw. eine Karte aus der Detailansicht
  const [folderIds, setFolderIds] = useState<string[] | null>(null);
  // In ein Deck legen: ausgewählte Karten bzw. eine Karte aus der Detailansicht
  const [deckFor, setDeckFor] = useState<string[] | null>(null);
  const [deckMsg, setDeckMsg] = useState<string | null>(null);
  const [printBusy, setPrintBusy] = useState(false);
  const [printError, setPrintError] = useState<string | null>(null);

  // Mehrfachauswahl (Bulk-Aktionen)
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  function revert(message: string) {
    haptic("error");
    setLocal(source);
    setErrorMsg(message);
    router.refresh();
  }

  async function patch(card: Card, changes: Partial<Card>) {
    const next = { ...card, ...changes };
    const removing = (changes.quantity ?? next.quantity) <= 0;

    // 1) Sofort lokal anwenden (optimistisch)
    setLocal((prev) =>
      removing
        ? prev.filter((c) => c.id !== card.id)
        : prev.map((c) => (c.id === card.id ? next : c))
    );
    setEditing(removing ? null : next);
    setErrorMsg(null);

    // 2) Server nachziehen; bei Fehler zurückrollen
    const res = await fetch("/api/cards", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: card.id, ...changes }),
    }).catch(() => null);
    if (!res?.ok) {
      revert("Änderung konnte nicht gespeichert werden – Stand zurückgesetzt.");
      return;
    }
    applyServerCard(card.id, await res.json().catch(() => null));
    router.refresh();
  }

  // Antwort des Servers übernehmen. Wurde in eine vorhandene Zeile
  // zusammengelegt (gleicher Druck + Foil gab es schon), verschwindet die
  // alte Zeile und die Detailansicht zeigt die zusammengelegte.
  function applyServerCard(oldId: string, data: { card?: Card; mergedInto?: string } | null) {
    const card = data?.card;
    if (!card) return;
    setLocal((prev) => {
      const without = data?.mergedInto ? prev.filter((c) => c.id !== oldId) : prev;
      return without.some((c) => c.id === card.id)
        ? without.map((c) => (c.id === card.id ? card : c))
        : without.map((c) => (c.id === oldId ? card : c));
    });
    setEditing((e) => (e && (e.id === oldId || e.id === card.id) ? card : e));
    setAnchorId((id) => (id === oldId ? card.id : id));
  }

  // Ordner-Zuordnung wurde gespeichert: lokal übernehmen, Kennzahlen der
  // Ordnerleiste kommen mit dem Neuladen.
  const foldersDirty = useRef(false);
  function folderChanged(folderId: string, ids: string[], add: boolean) {
    const set = new Set(ids);
    setLocal((prev) => withFolder(prev, set, folderId, add));
    setEditing((e) => (e && set.has(e.id) ? withFolder([e], set, folderId, add)[0] : e));
    // Erst beim Schließen neu laden – sonst setzt das Neuladen das offene
    // Ordnerfenster samt Bestätigung zurück
    foldersDirty.current = true;
  }

  // Druck wechseln (nicht optimistisch: Server prüft und legt ggf. zusammen).
  async function changePrint(card: Card, scryfallId: string) {
    setPrintBusy(true);
    setPrintError(null);
    let res: Response | null = null;
    for (let attempt = 1; attempt <= 3; attempt++) {
      res = await fetch("/api/cards", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: card.id, scryfallId }),
      }).catch(() => null);
      // Nur bei "Scryfall kurz weg" erneut – sonst ist die Antwort endgültig.
      if (res && res.status !== 503) break;
      if (attempt < 3) await new Promise((r) => setTimeout(r, 1500 * attempt));
    }
    const data = await res?.json().catch(() => null);
    setPrintBusy(false);
    if (!res?.ok) {
      haptic("error");
      setPrintError(data?.error ?? "Druck konnte nicht geändert werden – bitte erneut versuchen.");
      return;
    }
    haptic("success");
    applyServerCard(card.id, data);
    setPrintFor(null);
    router.refresh();
  }

  // Mehrfachauswahl: zum Tauschen freigeben bzw. zurücknehmen (optimistisch)
  async function setForTrade(ids: string[], value: boolean) {
    const set = new Set(ids);
    setLocal((prev) => prev.map((c) => (set.has(c.id) ? { ...c, for_trade: value } : c)));
    setSelected(new Set());
    setSelectMode(false);
    const res = await fetch("/api/cards/for-trade", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids, value }),
    }).catch(() => null);
    if (!res?.ok) {
      setLocal((prev) => prev.map((c) => (set.has(c.id) ? { ...c, for_trade: !value } : c)));
      setErrorMsg("Tausch-Freigabe konnte nicht gespeichert werden.");
      return;
    }
    haptic("success");
    router.refresh();
  }

  async function removeCards(ids: string[]) {
    setBusy(true);
    setErrorMsg(null);
    const gone = new Set(ids);
    setLocal((prev) => prev.filter((c) => !gone.has(c.id)));
    setEditing(null);
    setSelected(new Set());
    setSelectMode(false);

    const res = await fetch("/api/cards", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids }),
    }).catch(() => null);
    setBusy(false);
    if (!res?.ok) {
      const data = await res?.json().catch(() => null);
      revert(
        data?.deleted > 0
          ? `Nur ${data.deleted} von ${ids.length} Einträgen entfernt – bitte den Rest erneut auswählen.`
          : "Löschen fehlgeschlagen – Stand zurückgesetzt.",
      );
      return;
    }
    haptic("tap");
    router.refresh();
  }

  function openCard(card: Card) {
    setAnchorId(card.id);
    setAllVersions(false);
    setEditing(card);
  }

  function toggleSelected(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const renderCards = (items: Card[]) =>
    view === "list" ? (
        <ul className="surface divide-y divide-white/5 overflow-hidden">
          {items.map((card) => {
            const isSelected = selected.has(card.id);
            const unit = cardValue({ ...card, quantity: 1 });
            return (
              <li key={card.id} className="[content-visibility:auto] [contain-intrinsic-size:auto_72px]">
                <button
                  onClick={() => (selectMode ? toggleSelected(card.id) : openCard(card))}
                  aria-label={
                    selectMode
                      ? `${card.name} ${isSelected ? "abwählen" : "auswählen"}`
                      : `${card.name} bearbeiten`
                  }
                  aria-pressed={selectMode ? isSelected : undefined}
                  className={`w-full flex items-center gap-3 px-3 py-2 text-left transition focus:outline-none focus-visible:bg-white/10 ${
                    isSelected ? "bg-indigo-500/15" : "hover:bg-white/5"
                  }`}
                >
                  {selectMode && (
                    <span
                      aria-hidden="true"
                      className={`w-5 h-5 shrink-0 rounded-full border-2 grid place-items-center text-[10px] font-bold ${
                        isSelected ? "bg-indigo-500 border-indigo-300 text-white" : "border-zinc-600 text-transparent"
                      }`}
                    >
                      ✓
                    </span>
                  )}
                  <span className="relative shrink-0 w-10 h-14 rounded-[4px] overflow-hidden bg-zinc-800">
                    {card.image_url && (
                      <Image src={card.image_url} alt="" width={40} height={56} className="w-full h-full object-cover" />
                    )}
                    {card.foil && (
                      <span className="absolute inset-0 bg-gradient-to-tr from-fuchsia-500/30 via-transparent to-cyan-300/30" aria-hidden />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="truncate font-medium text-sm">{card.name}</span>
                      <ManaCost cost={card.mana_cost} size="xs" />
                    </span>
                    <span className="flex items-center gap-1.5 text-xs text-zinc-500 mt-0.5">
                      <RarityDot rarity={card.rarity} />
                      <span className="uppercase">{card.set_code}</span>
                      {card.collector_number && <span>#{card.collector_number}</span>}
                      {card.foil && <span className="text-fuchsia-300">Foil</span>}
                      {card.condition && card.condition !== "NM" && <span className="text-amber-400">{card.condition}</span>}
                      {card.language && card.language !== "EN" && <span>{card.language}</span>}
                      {ownerLabels?.[card.id] ? <span className="text-sky-300 shrink-0">· von {ownerLabels[card.id]}</span> : null}
                      {tradeMarks?.[card.id]?.stamp ? (
                        <span className={`shrink-0 font-semibold ${STAMP_TEXT[tradeMarks[card.id].stamp!]}`}>· {STAMP_LABEL[tradeMarks[card.id].stamp!]}</span>
                      ) : tradeMarks?.[card.id]?.elsewhere.length ? (
                        <span className="text-amber-300/80 truncate">· ⇄ bei {tradeMarks[card.id].elsewhere.join(", ")}</span>
                      ) : null}
                      {owned?.[card.id] ? <span className="text-emerald-400 shrink-0">· ✓ hast du {owned[card.id]}×</span> : null}
                      {deckUses[card.id]?.length ? (
                        <span className={`${deckUses[card.id].every((u) => u.test) ? "text-amber-300" : "text-indigo-300"} truncate`} title={deckUses[card.id].map(deckUseLabel).join(", ")}>
                          · {usesText(deckUses[card.id])}
                        </span>
                      ) : null}
                      {ownerDeckUses?.[card.id]?.length ? (
                        <span className={`${ownerDeckUses[card.id].every((u) => u.test) ? "text-amber-300" : "text-rose-300"} truncate`} title={ownerDeckUses[card.id].map(deckUseLabel).join(", ")}>
                          · {usesText(ownerDeckUses[card.id])}
                        </span>
                      ) : null}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block text-sm font-medium tabular-nums text-emerald-400">{formatEur(unit)}</span>
                    {card.quantity > 1 && <span className="block text-xs text-zinc-500 tabular-nums">×{card.quantity}</span>}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
      <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7 gap-2 sm:gap-3">
        {items.map((card) => {
          const isSelected = selected.has(card.id);
          return (
            <button
              key={card.id}
              onClick={() =>
                selectMode ? toggleSelected(card.id) : openCard(card)
              }
              aria-label={
                selectMode
                  ? `${card.name} ${isSelected ? "abwählen" : "auswählen"}`
                  : `${card.name} bearbeiten`
              }
              aria-pressed={selectMode ? isSelected : undefined}
              className={`group relative text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 rounded-[10px] [content-visibility:auto] [contain-intrinsic-size:auto_220px] ${
                isSelected ? "ring-2 ring-indigo-400" : ""
              }`}
            >
              <span className="relative block rounded-[4.75%/3.5%] overflow-hidden bg-zinc-900 shadow-md shadow-black/40">
                {card.image_url ? (
                  <Image
                    src={card.image_url}
                    alt={card.name}
                    width={244}
                    height={340}
                    className="w-full h-auto"
                  />
                ) : (
                  <span className="aspect-[244/340] flex items-center justify-center text-zinc-600 text-sm p-2 text-center">
                    {card.name}
                  </span>
                )}
                {card.foil && (
                  <span className="absolute inset-0 bg-gradient-to-tr from-fuchsia-500/20 via-transparent to-cyan-300/25 mix-blend-screen" aria-hidden />
                )}
                {tradeMarks?.[card.id]?.stamp ? (
                  <TradeStamp state={tradeMarks[card.id].stamp!} />
                ) : tradeMarks?.[card.id]?.elsewhere.length ? (
                  <ElsewhereChip names={tradeMarks[card.id].elsewhere} />
                ) : null}
                <QuantityBadge count={card.quantity} />
                {deckUses[card.id]?.length || ownerDeckUses?.[card.id]?.length ? (
                  <span className="absolute bottom-1.5 left-1.5 flex flex-wrap items-center gap-1 max-w-[70%]">
                    {deckUses[card.id]?.length ? <DeckBadges uses={deckUses[card.id]} prefix={ownerDeckUses ? "Bei dir in" : "In"} /> : null}
                    {ownerDeckUses?.[card.id]?.length ? <DeckBadges uses={ownerDeckUses[card.id]} prefix={`Bei ${ownerLabels?.[card.id] ?? ownerName ?? "Freund"} in`} friend /> : null}
                  </span>
                ) : null}
                {owned?.[card.id] ? <OwnedBadge count={owned[card.id]} /> : null}
                {ownerLabels?.[card.id] ? <OwnerBadge name={ownerLabels[card.id]} shifted={selectMode} /> : null}
                {card.for_trade ? <TradeBadge shifted={selectMode} lowered={!!ownerLabels?.[card.id]} /> : null}
              </span>
              {selectMode && (
                <span
                  aria-hidden="true"
                  className={`absolute top-1.5 left-1.5 w-6 h-6 rounded-full border-2 flex items-center justify-center text-xs font-bold ${
                    isSelected
                      ? "bg-indigo-500 border-indigo-300 text-white"
                      : "bg-black/50 border-zinc-400 text-transparent"
                  }`}
                >
                  ✓
                </span>
              )}
              {/* Infozeile unter dem Bild statt Beschriftungen auf der Karte */}
              {view === "details" && (
                <span className="flex items-center justify-between gap-1 px-0.5 pt-1.5 text-[11px]">
                  {(() => {
                    // Ganz ohne Marktpreis (z. B. Spielsteine, Embleme) "–" statt "0,00 €"
                    const noPrice = card.price_eur == null && card.price_eur_foil == null;
                    const price = noPrice ? "–" : formatEur(cardValue({ ...card, quantity: 1 }));
                    const pct = percentOf?.(card);
                    const pctText = pct == null ? null : formatPercentShort(pct);
                    // Wenig Platz (3 Kacheln nebeneinander): bei langem Preis + Prozent "Foil" als ✦
                    const tight = !!pctText && price.length + pctText.length > 12;
                    return (
                      <>
                        <span className="flex items-baseline gap-1 shrink-0">
                          <span className={`tabular-nums font-medium ${noPrice ? "text-zinc-500" : "text-emerald-400"}`} title={noPrice ? "Kein Marktpreis bei Cardmarket" : undefined}>{price}</span>
                          {pctText && (
                            <span className={`tabular-nums text-[10px] font-semibold ${pctText === "~0 %" ? "text-zinc-500" : pct! > 0 ? "text-emerald-300" : "text-rose-400"}`} title="Preisänderung je Exemplar">
                              {pctText.replace(" %", "%")}
                            </span>
                          )}
                        </span>
                        <span className="flex items-center gap-1.5 min-w-0 overflow-hidden text-zinc-500">
                          {card.foil && <span className="shrink-0 text-fuchsia-300" title="Foil">{tight ? "✦" : "Foil"}</span>}
                    {card.condition && card.condition !== "NM" && (
                      <span className="text-amber-400" title="Zustand">{card.condition}</span>
                    )}
                          <span className="uppercase truncate">{card.set_code}</span>
                        </span>
                      </>
                    );
                  })()}
                </span>
              )}
            </button>
          );
        })}
      </div>
      );

  // Gruppen und Raster nur neu bauen, wenn sich Karten/Ansicht/Auswahl
  // ändern – nicht beim Blättern im Kartendetail (sonst wird bei jedem
  // Wischen das ganze Raster mit tausenden Karten neu gerendert).
  const groups = useMemo(() => groupCards(listed, groupBy), [listed, groupBy]);

  // Durch die Sammlung blättern: Reihenfolge wie angezeigt (inkl. Gruppen).
  const ordered = useMemo(() => groups.flatMap((g) => g.cards), [groups]);
  const editIndex = editing ? ordered.findIndex((c) => c.id === anchorId) : -1;
  const versions = useMemo(() => (editing && !noStock ? versionsOf(editing, local) : []), [editing, local, noStock]);
  const folderNames = (c: Card) =>
    folders
      .filter((f) => c.folder_ids?.includes(f.id))
      .map((f) => f.name)
      .join(", ");

  // Auswahl auf sichtbare Karten beschränken (Filter geändert, gelöscht …)
  const visibleKey = useMemo(() => ordered.map((c) => c.id).join(","), [ordered]);
  useEffect(() => {
    setSelected((sel) => prune(sel, visibleKey ? visibleKey.split(",") : []));
  }, [visibleKey]);

  // Nur so viele Karten aufbauen, wie man gerade braucht: Die ersten sofort,
  // weitere beim Scrollen. Tausende Kacheln auf einmal kosten auf dem Handy
  // über eine Sekunde, bevor die Seite überhaupt reagiert.
  const [limit, setLimit] = useState(FIRST_BATCH);
  const moreRef = useRef<HTMLDivElement>(null);
  const total = ordered.length;
  useEffect(() => {
    // neue Liste (Filter, Sortierung) und man steht oben: wieder klein anfangen
    if (typeof window !== "undefined" && window.scrollY < 600) setLimit(FIRST_BATCH);
  }, [visibleKey, groupBy, view]);
  useEffect(() => {
    const el = moreRef.current;
    if (!el || limit >= total) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) setLimit((n) => Math.min(total, n + NEXT_BATCH));
      },
      { rootMargin: "1800px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [limit, total]);
  const shown = useMemo(() => {
    if (limit >= total) return groups;
    const out: typeof groups = [];
    let left = limit;
    for (const g of groups) {
      if (left <= 0) break;
      out.push(g.cards.length <= left ? g : { ...g, cards: g.cards.slice(0, left) });
      left -= g.cards.length;
    }
    return out;
  }, [groups, limit, total]);

  const gridContent = useMemo(() => (
      shown.length === 1 && groupBy === "none" ? (
        renderCards(shown[0].cards)
      ) : (
        <div className="space-y-6">
          {shown.map((g) => (
            <section key={g.key} aria-label={g.label}>
              <h3 className="flex items-baseline justify-between gap-3 mb-2 px-0.5">
                <span className="text-sm font-semibold text-zinc-200">
                  {g.label} <span className="ml-1 text-xs font-normal text-zinc-500 tabular-nums">{g.count}</span>
                </span>
                <span className="text-xs tabular-nums text-emerald-400">{formatEur(g.value)}</span>
              </h3>
              {renderCards(g.cards)}
            </section>
          ))}
        </div>
      )
  ), [shown, groupBy, view, selectMode, selected, deckUses, ownerDeckUses, ownerName, owned, ownerLabels, tradeMarks, percentOf]);

  if (!listed.length) {
    return (
      <EmptyState
        icon="🔍"
        title="Keine Karten gefunden"
        hint="Importiere welche oder ändere die Filter."
      />
    );
  }

  return (
    <>
      {renderList ? (
        <>
          {errorMsg && <p className="text-sm text-red-400 mb-2">{errorMsg}</p>}
          {renderList(openCard)}
        </>
      ) : (
      <>
      {/* Werkzeugleiste: Ansicht + Auswahl */}
      <div className="flex items-center justify-between gap-3 mb-3 min-h-[32px]">
        <div aria-live="polite" className="min-w-0">
          {errorMsg && <p className="text-sm text-red-400">{errorMsg}</p>}
        </div>
        <div className="flex items-center gap-2">
          {(!readOnly || selectAction) && (
          <button
            onClick={() => {
              setSelectMode((v) => !v);
              setSelected(new Set());
            }}
            className={`hit relative rounded-lg px-3 h-8 text-xs font-medium border transition ${
              selectMode ? "bg-indigo-500/20 border-indigo-400/60 text-white" : "bg-white/5 border-white/10 text-zinc-300 hover:border-white/20"
            }`}
          >
            {selectMode ? "Fertig" : "Auswählen"}
          </button>
          )}
          <CardViewToggle mode={view} onChange={setView} allowList />
        </div>
      </div>

      {gridContent}
      {limit < total && (
        <div ref={moreRef} className="py-6 text-center text-xs text-zinc-500" aria-live="polite">
          {limit} von {total} Karten – weitere werden beim Scrollen geladen
        </div>
      )}

      </>
      )}

      {/* Platz, damit die letzten Karten nicht unter der Auswahlleiste liegen */}
      {selectMode && <div className="h-36" aria-hidden />}
      {selectMode && (
        <SelectionBar
          count={selected.size}
          total={ordered.length}
          onToggleAll={() => setSelected((sel) => toggleAll(sel, ordered.map((c) => c.id)))}
          onCancel={() => {
            setSelectMode(false);
            setSelected(new Set());
          }}
          {...(selectAction
            ? {
                onConfirm: () => {
                  selectAction.onRun(ordered.filter((c) => selected.has(c.id)));
                  setSelectMode(false);
                  setSelected(new Set());
                },
                actionLabel: selectAction.label,
                tone: "primary" as const,
              }
            : {
                onConfirm: () => void removeCards([...selected]),
                actionLabel: "Entfernen",
                confirmText: "{n} Einträge wirklich aus der Sammlung entfernen?",
                secondary: [
                  { label: "Ordner", onClick: () => setFolderIds([...selected]) },
                  ...(decks.length ? [{ label: "Deck", onClick: () => setDeckFor([...selected]) }] : []),
                  {
                    // alle gewählten schon freigegeben → zurücknehmen, sonst freigeben
                    label: ordered.filter((c) => selected.has(c.id)).every((c) => c.for_trade) ? "⇄ Nicht tauschen" : "⇄ Tauschen",
                    onClick: () => void setForTrade([...selected], !ordered.filter((c) => selected.has(c.id)).every((c) => c.for_trade)),
                  },
                ],
              })}
          busy={busy}
        />
      )}

      {/* Kartendetail: großes Bild, Preise, Kartentext, Bestand bearbeiten */}
      {editing && editIndex >= 0 && (
        <SwipeSheet
          index={editIndex}
          count={ordered.length}
          onIndexChange={(i) => openCard(ordered[i])}
          contentKey={editing.id}
          onClose={() => setEditing(null)}
          title={editing.name}
          subtitle={editing.name_de || undefined}
          label={`${editing.name} – Details`}
          closeDisabled={busy}
          keyboardDisabled={!!preview || !!printFor || !!folderIds}
        >
            <div key={editing.id} className="px-4 pt-3 pb-4 sm:p-4 grid gap-4 sm:gap-5 sm:grid-cols-[minmax(0,260px)_1fr]">
              {/* Bild */}
              <div className="mx-auto w-[78%] max-w-[300px] sm:w-full sm:max-w-none">
                {editing.image_url ? (
                  <button
                    onClick={() => setPreview(editing)}
                    aria-label={`${editing.name} groß anzeigen`}
                    className="relative block w-full rounded-[4.75%/3.5%] overflow-hidden shadow-xl shadow-black/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
                  >
                    <Image src={editing.image_url} alt={editing.name} width={488} height={680} className="w-full h-auto" />
                    {editing.foil && (
                      <span className="absolute inset-0 bg-gradient-to-tr from-fuchsia-500/20 via-transparent to-cyan-300/25 mix-blend-screen" aria-hidden />
                    )}
                  </button>
                ) : (
                  <div className="aspect-[244/340] rounded-xl bg-zinc-800 grid place-items-center text-zinc-500 text-sm p-3 text-center">
                    {editing.name}
                  </div>
                )}
              </div>

              <div className="space-y-4 min-w-0">
                {/* Kartendaten */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm text-zinc-300">{editing.type_line}</p>
                    <ManaCost cost={editing.mana_cost} />
                  </div>
                  <p className="flex items-center gap-1.5 text-xs text-zinc-500">
                    <RarityDot rarity={editing.rarity} />
                    <span className="uppercase">{editing.set_code}</span>
                    {editing.collector_number && <span>#{editing.collector_number}</span>}
                    {editing.rarity && <span className="capitalize">· {editing.rarity}</span>}
                  </p>
                  {!readOnly && (
                  <button
                    onClick={() => {
                      setPrintError(null);
                      setPrintFor(editing);
                    }}
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 rounded-full bg-white/5 border border-white/10 hover:border-white/25 px-3 py-1.5 text-xs disabled:opacity-50"
                  >
                    Druck / Edition ändern
                  </button>
                  )}
                  {editing.oracle_text && (
                    <p className="text-sm text-zinc-300 whitespace-pre-line rounded-xl bg-white/5 px-3 py-2 leading-relaxed">
                      {editing.oracle_text}
                    </p>
                  )}
                </div>

                {/* Preise */}
                <div className={`grid ${noStock ? "grid-cols-2" : "grid-cols-3"} gap-2 text-center`}>
                  <PriceTile label="Normal" value={editing.price_eur} active={!editing.foil} />
                  <PriceTile label="Foil" value={editing.price_eur_foil} active={editing.foil} />
                  {!noStock && (
                    <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/20 px-2 py-2">
                      <p className="text-sm font-semibold tabular-nums text-emerald-400">{formatEur(cardValue(editing))}</p>
                      <p className="text-xs text-zinc-400">{readOnly ? "Bestandswert" : "Dein Bestand"}</p>
                    </div>
                  )}
                </div>
                {!noStock && editing.condition !== "NM" && (
                  <p className="text-xs text-amber-400 -mt-2">Bestandswert zustandsbereinigt ({editing.condition}).</p>
                )}

                {versions.length > 1 && (
                  <VersionList
                    title={readOnly ? "Versionen in dieser Sammlung" : "Deine Versionen"}
                    versions={versions}
                    currentId={editing.id}
                    expanded={allVersions}
                    onExpand={() => setAllVersions(true)}
                    onPick={setEditing}
                    disabled={busy}
                  />
                )}

                {noStock ? null : readOnly ? (
                  <dl className="rounded-xl bg-white/5 divide-y divide-white/5 text-sm">
                    {[
                      ["Anzahl", `${editing.quantity}×`],
                      ["Foil", editing.foil ? "Ja" : "Nein"],
                      ["Zustand", editing.condition],
                      ["Sprache", editing.language],
                    ].map(([k, v]) => (
                      <div key={k} className="flex items-center justify-between px-3 py-2.5">
                        <dt className="text-zinc-400">{k}</dt>
                        <dd className="font-medium">{v}</dd>
                      </div>
                    ))}
                  </dl>
                ) : (
                  <>
                {/* Bestand */}
                <div className="rounded-xl bg-white/5 divide-y divide-white/5">
                  <div className="flex items-center justify-between px-3 py-2.5">
                    <span className="text-sm text-zinc-300">Anzahl</span>
                    <div className="flex items-center gap-1 rounded-full bg-black/30 p-1">
                      <button
                        disabled={busy}
                        onClick={() => patch(editing, { quantity: editing.quantity - 1 })}
                        aria-label="Menge verringern"
                        className="hit relative grid place-items-center w-8 h-8 rounded-full bg-white/10 hover:bg-white/15 text-lg disabled:opacity-50"
                      >
                        −
                      </button>
                      <span className="w-8 text-center font-semibold tabular-nums" aria-live="polite">
                        {editing.quantity}
                      </span>
                      <button
                        disabled={busy}
                        onClick={() => patch(editing, { quantity: editing.quantity + 1 })}
                        aria-label="Menge erhöhen"
                        className="hit relative grid place-items-center w-8 h-8 rounded-full bg-indigo-500 hover:bg-indigo-400 text-lg disabled:opacity-50"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between px-3 py-2.5">
                    <span className="text-sm text-zinc-300">Foil</span>
                    <button
                      role="switch"
                      aria-checked={editing.foil}
                      disabled={busy}
                      onClick={() => patch(editing, { foil: !editing.foil })}
                      className={`hit relative w-11 h-6 rounded-full transition ${editing.foil ? "bg-fuchsia-500" : "bg-zinc-700"}`}
                    >
                      <span
                        className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${editing.foil ? "left-[1.375rem]" : "left-0.5"}`}
                      />
                    </button>
                  </div>

                  <div className="flex items-center justify-between px-3 py-2.5">
                    <label className="text-sm text-zinc-300" htmlFor="cond">
                      Zustand
                    </label>
                    <select
                      id="cond"
                      disabled={busy}
                      value={editing.condition}
                      onChange={(e) => patch(editing, { condition: e.target.value })}
                      className="rounded-lg bg-black/30 border border-white/10 px-2 py-1.5 text-sm outline-none"
                    >
                      <option value="NM">Near Mint (NM)</option>
                      <option value="LP">Lightly Played (LP)</option>
                      <option value="MP">Moderately Played (MP)</option>
                      <option value="HP">Heavily Played (HP)</option>
                      <option value="DMG">Damaged (DMG)</option>
                    </select>
                  </div>

                  <div className="flex items-center justify-between px-3 py-2.5">
                    <label className="text-sm text-zinc-300" htmlFor="lang">
                      Sprache
                    </label>
                    <select
                      id="lang"
                      disabled={busy}
                      value={editing.language}
                      onChange={(e) => patch(editing, { language: e.target.value })}
                      className="rounded-lg bg-black/30 border border-white/10 px-2 py-1.5 text-sm outline-none"
                    >
                      <option value="EN">Englisch (EN)</option>
                      <option value="DE">Deutsch (DE)</option>
                      <option value="FR">Französisch (FR)</option>
                      <option value="IT">Italienisch (IT)</option>
                      <option value="ES">Spanisch (ES)</option>
                      <option value="JA">Japanisch (JA)</option>
                    </select>
                  </div>

                  <div className="flex items-center justify-between px-3 py-2.5">
                    <span className="text-sm text-zinc-300">Ordner</span>
                    <button
                      onClick={() => setFolderIds([editing.id])}
                      disabled={busy}
                      className="max-w-[60%] truncate rounded-lg bg-black/30 border border-white/10 px-3 py-1.5 text-sm disabled:opacity-50"
                    >
                      {folderNames(editing) || "Keinem Ordner"} ▾
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-3 px-3 py-2.5">
                    <span className="min-w-0">
                      <span className="block text-sm text-zinc-300">Zum Tauschen freigegeben</span>
                      <span className="block text-xs text-zinc-500">Freunde sehen ⇄ und können danach filtern</span>
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={!!editing.for_trade}
                      aria-label="Zum Tauschen freigegeben"
                      disabled={busy}
                      onClick={() => patch(editing, { for_trade: !editing.for_trade })}
                      className={`hit relative shrink-0 w-11 h-6 rounded-full transition disabled:opacity-50 ${editing.for_trade ? "bg-amber-500" : "bg-white/15"}`}
                    >
                      <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${editing.for_trade ? "left-[1.375rem]" : "left-0.5"}`} />
                    </button>
                  </div>
                </div>

                  </>
                )}

                {readOnly && editing.for_trade && (
                  <p className="rounded-xl bg-amber-500/10 border border-amber-400/25 px-3 py-2 text-sm text-amber-200">⇄ Zum Tauschen freigegeben</p>
                )}

                {deckUses[editing.id]?.length ? (
                  <div className="rounded-xl bg-indigo-500/10 border border-indigo-400/20 px-3 py-2.5 space-y-1.5">
                    <p className="text-sm text-indigo-200">In deinen Decks</p>
                    <div className="flex flex-wrap gap-1.5">
                      {deckUses[editing.id].map((u) => (
                        <a
                          key={`${u.deckId}${u.side ? "-s" : ""}`}
                          href={`/decks/${u.deckId}`}
                          className={`hit relative rounded-full border px-2.5 py-1 text-xs hover:border-white/25 ${u.test ? "bg-amber-500/15 border-amber-400/30 text-amber-100" : "bg-white/[0.08] border-white/10"}`}
                        >
                          {deckUseLabel(u)}
                          {u.count > 1 && <span className="text-zinc-400"> ×{u.count}</span>}
                        </a>
                      ))}
                    </div>
                    {!readOnly && copiesInDecks(deckUses[editing.id]) > editing.quantity && (
                      <p className="text-xs text-amber-300">
                        {copiesInDecks(deckUses[editing.id])}× in Decks verbaut, aber nur {editing.quantity}× in diesem Eintrag – es fehlen Exemplare in der Sammlung.
                      </p>
                    )}
                  </div>
                ) : null}

                {ownerDeckUses?.[editing.id]?.length ? (
                  <div className="rounded-xl bg-rose-500/10 border border-rose-400/20 px-3 py-2.5 space-y-1.5">
                    <p className="text-sm text-rose-200">In Decks von {ownerLabels?.[editing.id] ?? ownerName ?? "deinem Freund"}</p>
                    <div className="flex flex-wrap gap-1.5">
                      {ownerDeckUses[editing.id].map((u) => (
                        <span
                          key={`${u.deckId}${u.side ? "-s" : ""}`}
                          className={`rounded-full border px-2.5 py-1 text-xs ${u.test ? "bg-amber-500/15 border-amber-400/30 text-amber-100" : "bg-white/[0.08] border-white/10"}`}
                        >
                          {deckUseLabel(u)}
                          {u.count > 1 && <span className="text-zinc-400"> ×{u.count}</span>}
                        </span>
                      ))}
                    </div>
                    {copiesInDecks(ownerDeckUses[editing.id]) >= editing.quantity && (
                      <p className="text-xs text-zinc-400">Alle Exemplare sind verbaut – für einen Trade müsste es aus dem Deck.</p>
                    )}
                  </div>
                ) : null}

                {!readOnly && decks.length > 0 && (
                  <button onClick={() => setDeckFor([editing.id])} className="btn-secondary w-full h-10 text-sm">
                    In ein Deck legen
                  </button>
                )}

                {detailActions && <div className="flex flex-wrap gap-2">{detailActions(editing)}</div>}

                {/* Links */}
                <div className="flex flex-wrap gap-2 text-sm">
                  <a
                    href={`https://www.cardmarket.com/de/Magic/Products/Search?searchString=${encodeURIComponent(editing.name)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-full bg-white/5 border border-white/10 hover:border-white/20 px-3 py-1.5"
                  >
                    Cardmarket ↗
                  </a>
                  <a
                    href={
                      editing.set_code && editing.collector_number
                        ? `https://scryfall.com/card/${editing.set_code}/${encodeURIComponent(editing.collector_number)}`
                        : `https://scryfall.com/search?q=${encodeURIComponent(`!"${editing.name}"`)}`
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-full bg-white/5 border border-white/10 hover:border-white/20 px-3 py-1.5"
                  >
                    Scryfall ↗
                  </a>
                </div>

                {editing.price_updated_at && (
                  <p className="text-xs text-zinc-600">Preisstand: {formatDate(editing.price_updated_at)}</p>
                )}

                {!readOnly && (
                <button
                  disabled={busy}
                  onClick={() => removeCards([editing.id])}
                  className="w-full rounded-xl border border-red-500/30 text-red-400 hover:bg-red-500/10 py-2.5 text-sm disabled:opacity-50"
                >
                  Aus Sammlung entfernen
                </button>
                )}
              </div>
            </div>
        </SwipeSheet>
      )}

      {folderIds && (
        <FolderPicker
          kind="card"
          folders={folders}
          items={local.filter((c) => folderIds.includes(c.id))}
          onChanged={folderChanged}
          onFolderCreated={() => {
            foldersDirty.current = true;
          }}
          onClose={() => {
            if (foldersDirty.current) {
              foldersDirty.current = false;
              onFoldersChanged?.();
            }
            // nach einer Mehrfachauswahl ist die Aufgabe erledigt
            if (folderIds.length > 1 || selectMode) {
              setSelected(new Set());
              setSelectMode(false);
            }
            setFolderIds(null);
          }}
        />
      )}

      {deckFor && (
        <DeckPicker
          decks={decks}
          cards={local.filter((c) => deckFor.includes(c.id))}
          inDecks={
            deckFor.length === 1
              ? new Set((deckUses[deckFor[0]] ?? []).map((u) => u.deckId))
              : undefined
          }
          onDone={(deck, added) => {
            setDeckMsg(`${added === 1 ? "1 Karte" : `${added} Karten`} in „${deck.name}“ gelegt`);
            setTimeout(() => setDeckMsg(null), 3500);
            setDeckFor(null);
            if (selectMode) {
              setSelected(new Set());
              setSelectMode(false);
            }
            router.refresh(); // Deck-Abzeichen aktualisieren
          }}
          onClose={() => setDeckFor(null)}
        />
      )}
      {deckMsg && (
        <div role="status" className="fixed inset-x-3 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] lg:bottom-4 z-[75] mx-auto max-w-md rounded-2xl bg-emerald-950 text-emerald-100 ring-1 ring-inset ring-emerald-400/30 px-4 py-3 text-sm shadow-card">
          {deckMsg}
        </div>
      )}

      {printFor && (
        <PrintPicker
          name={printFor.name}
          currentId={printFor.scryfall_id}
          busy={printBusy}
          error={printError}
          onPick={(p) => void changePrint(printFor, p.id)}
          onClose={() => setPrintFor(null)}
        />
      )}

      {/* Großansicht (Kartenvorschau) */}
      {preview && preview.image_url && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Großansicht: ${preview.name}`}
          className="fixed inset-0 z-[60] bg-black/85 flex items-center justify-center p-6"
          onClick={() => setPreview(null)}
        >
          <div className="max-w-xs w-full">
            <Image
              src={preview.image_url.replace("/normal/", "/large/")}
              alt={preview.name}
              width={488}
              height={680}
              className="w-full h-auto rounded-xl shadow-2xl"
            />
            <p className="text-center text-sm text-zinc-400 mt-3">
              Tippen zum Schließen
            </p>
          </div>
        </div>
      )}
    </>
  );
}

const VERSIONS_SHOWN = 5;

/** Alle Einträge derselben Karte (Editionen, Foils); Antippen zeigt diese Version. */
function VersionList({
  title,
  versions,
  currentId,
  expanded,
  onExpand,
  onPick,
  disabled,
}: {
  title: string;
  versions: Card[];
  currentId: string;
  expanded: boolean;
  onExpand: () => void;
  onPick: (card: Card) => void;
  disabled: boolean;
}) {
  const shown = expanded ? versions : visibleVersions(versions, currentId, VERSIONS_SHOWN);
  const copies = versions.reduce((n, c) => n + c.quantity, 0);
  return (
    <section aria-label={title} className="rounded-xl bg-white/5 overflow-hidden">
      <h3 className="flex items-baseline justify-between gap-3 px-3 pt-2.5 pb-1.5 text-sm text-zinc-300">
        {title}
        <span className="shrink-0 text-xs text-zinc-500 tabular-nums">{copies} Karten</span>
      </h3>
      <ul className="divide-y divide-white/5">
        {shown.map((c) => {
          const current = c.id === currentId;
          const noPrice = c.price_eur == null && c.price_eur_foil == null;
          return (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => onPick(c)}
                disabled={disabled || current}
                aria-current={current || undefined}
                aria-label={`Version ${(c.set_code ?? "?").toUpperCase()} ${c.collector_number ?? ""}${c.foil ? " Foil" : ""} ${current ? "wird angezeigt" : "ansehen"}`}
                className={`flex w-full items-center gap-3 px-3 py-2 text-left ${current ? "bg-indigo-500/15" : "hover:bg-white/5 disabled:opacity-50"}`}
              >
                <span className="relative shrink-0 w-9 h-[50px] rounded-[4px] overflow-hidden bg-zinc-800">
                  {c.image_url && <Image src={c.image_url} alt="" width={36} height={50} className="w-full h-full object-cover" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 text-sm">
                    <RarityDot rarity={c.rarity} />
                    <span className="uppercase font-medium">{c.set_code ?? "?"}</span>
                    {c.collector_number && <span className="truncate text-zinc-400">#{c.collector_number}</span>}
                  </span>
                  <span className="flex flex-wrap gap-x-1.5 text-xs text-zinc-500">
                    <span>{c.quantity}×</span>
                    {c.foil && <span className="text-fuchsia-300">Foil</span>}
                    <span>{c.condition}</span>
                    <span>{c.language}</span>
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className={`block text-sm font-medium tabular-nums ${noPrice ? "text-zinc-500" : "text-emerald-400"}`}>
                    {noPrice ? "–" : formatEur(cardValue({ ...c, quantity: 1 }))}
                  </span>
                  {current && <span className="block text-xs text-indigo-300">Angezeigt</span>}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {shown.length < versions.length && (
        <button type="button" onClick={onExpand} className="w-full border-t border-white/5 px-3 py-2.5 text-sm text-indigo-300 hover:bg-white/5">
          Alle {versions.length} Versionen zeigen
        </button>
      )}
    </section>
  );
}

function PriceTile({ label, value, active }: { label: string; value: number | null; active: boolean }) {
  return (
    <div className={`rounded-xl px-2 py-2 border ${active ? "bg-white/10 border-white/20" : "bg-white/5 border-transparent"}`}>
      <p className={`text-sm font-semibold tabular-nums ${active ? "text-white" : "text-zinc-400"}`}>
        {value != null ? formatEur(value) : "–"}
      </p>
      <p className="text-xs text-zinc-500">{label}</p>
    </div>
  );
}

/** Kleines Deck-Abzeichen auf der Kachel: in wie vielen Decks die Karte steckt. */
/** Wem gehört der Eintrag (Sammlungen aller Freunde); in der Mehrfachauswahl rechts neben dem Auswahlkreis */
function OwnerBadge({ name, shifted }: { name: string; shifted: boolean }) {
  return (
    <span
      className={`absolute top-1.5 ${shifted ? "left-9" : "left-1.5"} max-w-[55%] truncate rounded-md bg-sky-600/90 px-1.5 py-0.5 text-[10px] font-semibold text-white ring-1 ring-white/20`}
      title={`Gehört ${name}`}
    >
      {name}
    </span>
  );
}

function OwnedBadge({ count }: { count: number }) {
  const title = `Hast du selbst: ${count}×`;
  return (
    <span
      className="absolute bottom-1.5 right-1.5 flex items-center gap-0.5 rounded-md bg-emerald-600/90 px-1 py-0.5 text-[10px] font-semibold text-white ring-1 ring-white/20"
      title={title}
      aria-label={title}
    >
      ✓ {count}
    </span>
  );
}

/** Kurztext für die Infozeile: ein Deck mit Namen, sonst Anzahl */
function usesText(uses: DeckUse[]): string {
  if (uses.length === 1) return deckUseLabel(uses[0]);
  const reg = uses.filter((u) => !u.test);
  const test = uses.filter((u) => u.test);
  const part = (l: DeckUse[], many: string) => (l.length === 1 ? deckUseLabel(l[0]) : `${l.length} ${many}`);
  return [reg.length ? part(reg, "Decks") : null, test.length ? part(test, "Testdecks") : null].filter(Boolean).join(" + ");
}

/** Normale Decks und Testdecks getrennt: steckt eine Karte in beiden, zeigt sie beide Abzeichen */
function DeckBadges({ uses, prefix, friend = false }: { uses: DeckUse[]; prefix: string; friend?: boolean }) {
  const reg = uses.filter((u) => !u.test);
  const test = uses.filter((u) => u.test);
  return (
    <>
      {reg.length ? <DeckBadge uses={reg} prefix={prefix} friend={friend} /> : null}
      {test.length ? <DeckBadge uses={test} prefix={prefix} friend={friend} /> : null}
    </>
  );
}

// Deck-Abzeichen: indigo = eigene Decks, rosa = Decks des Freundes,
// bernstein mit "T" = Testdecks (eigenes Abzeichen neben dem Deck-Abzeichen)
function DeckBadge({ uses, prefix = "In", friend = false }: { uses: DeckUse[]; prefix?: string; friend?: boolean }) {
  const onlyTest = uses.every((u) => u.test);
  const title = `${prefix}: ${uses.map(deckUseLabel).join(", ")}`;
  const color = onlyTest ? "bg-amber-500/95 text-zinc-950" : friend ? "bg-rose-600/90 text-white" : "bg-indigo-600/90 text-white";
  return (
    <span
      className={`flex items-center gap-0.5 rounded-md px-1 py-0.5 text-[10px] font-semibold ring-1 ring-white/20 ${color}`}
      title={title}
      aria-label={title}
    >
      {onlyTest ? (
        <span className="font-bold leading-3">T</span>
      ) : (
        <svg viewBox="0 0 24 24" className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M7 4h10a2 2 0 012 2v12a2 2 0 01-2 2H7a2 2 0 01-2-2V6a2 2 0 012-2zM9 2h8a2 2 0 012 2" />
        </svg>
      )}
      {uses.length}
    </span>
  );
}


// ⇄ = zum Tauschen freigegeben (Migration 052)
function TradeBadge({ shifted, lowered }: { shifted: boolean; lowered: boolean }) {
  return (
    <span
      className={`absolute ${lowered ? "top-7" : "top-1.5"} ${shifted ? "left-9" : "left-1.5"} rounded-md bg-amber-500/95 px-1 py-0.5 text-[10px] font-bold text-zinc-950 ring-1 ring-white/30`}
      title="Zum Tauschen freigegeben"
    >
      ⇄
    </span>
  );
}

// Trade-Stempel quer über dem Bild – halbtransparent, die Karte bleibt lesbar
const STAMP_TEXT: Record<StampState, string> = {
  requested: "text-amber-300",
  agreed: "text-emerald-300",
  declined: "text-rose-300",
  taken: "text-zinc-300",
};
const STAMP_CLS: Record<StampState, string> = {
  requested: "border-amber-300 text-amber-200 bg-amber-950/55",
  agreed: "border-emerald-300 text-emerald-200 bg-emerald-950/55",
  declined: "border-rose-400 text-rose-200 bg-rose-950/55",
  taken: "border-zinc-300 text-zinc-100 bg-zinc-950/65",
};
function TradeStamp({ state }: { state: StampState }) {
  return (
    <span className={`pointer-events-none absolute inset-0 grid place-items-center ${state === "taken" ? "bg-black/45" : ""}`} aria-label={`Trade: ${STAMP_LABEL[state]}`}>
      <span
        className={`-rotate-[14deg] rounded-md border-2 px-1.5 py-0.5 text-[10px] sm:text-sm font-black uppercase tracking-[0.12em] shadow-lg backdrop-blur-[1px] ${STAMP_CLS[state]}`}
      >
        {STAMP_LABEL[state]}
      </span>
    </span>
  );
}

/** Bei einem anderen Freund angefragt/vereinbart: dezenter Hinweis statt Stempel */
function ElsewhereChip({ names }: { names: string[] }) {
  const title = `Schon angefragt bei ${names.join(", ")}`;
  return (
    <span className="pointer-events-none absolute inset-x-1.5 top-[52%] flex justify-center" title={title} aria-label={title}>
      <span className="max-w-full truncate rounded-md bg-zinc-950/80 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200 ring-1 ring-amber-300/40">
        ⇄ bei {names.join(", ")}
      </span>
    </span>
  );
}

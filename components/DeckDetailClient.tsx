"use client";

import { useCardViewer } from "@/components/ui/useCardViewer";
import { actionSheet, confirmDialog, showError, showToast } from "@/lib/dialogs";
import { CardSearch } from "@/components/CardSearch";
import { BASIC_LAND } from "@/lib/deckUsage";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Filters } from "@/components/Filters";
import { chipCls } from "@/components/ui/FilterKit";
import { DEFAULT_FILTERS, filterAndSortCards, setCodes, type FilterState } from "@/lib/cardFilters";
import type { AdvField } from "@/lib/advancedFilter";
import { FormatOptions } from "@/components/ui/FormatOptions";
import { copyLimit } from "@/lib/commanderLegality";
import { deckFormat, switchableFormats } from "@/lib/deckFormats";
import { SaltPanel } from "@/components/SaltPanel";
import { LegalityBadge, LegalityPanel, legalityLabel, useDeckLegality, type DeckLegalityCard } from "@/components/LegalityPanel";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { DeckImport } from "@/components/DeckImport";
import Image from "next/image";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";
import { analyzeDeck } from "@/lib/deckAnalysis";
import { categorizeDeck } from "@/lib/deckCategories";
import { PlaytestClient } from "@/components/PlaytestClient";
import { DeckCharts } from "@/components/DeckCharts";
import { RoleOverview } from "@/components/RoleOverview";
import { ManaBasePanel } from "@/components/ManaBasePanel";
import { DeckCombosPanel } from "@/components/DeckCombosPanel";
import { DeckAnalysisClient } from "@/components/DeckAnalysisClient";
import { deckToText } from "@/lib/deckExport";
import { CardViewToggle, QuantityBadge, useCardView } from "@/components/ui/CardView";
import type { CardRole } from "@/lib/cardRoles";
import { formatEur, formatDate } from "@/lib/format";
import type { Deck, DeckCard } from "@/lib/deckTypes";
import { ColorIdentity, ManaCost } from "@/components/ui/Mana";
import { groupByType } from "@/lib/deckTypeGroups";
import { CardViewer, viewerButton, type ViewerCard } from "@/components/ui/CardViewer";
import { PrintPicker } from "@/components/ui/PrintPicker";
import { SelectCheck, SelectionBar } from "@/components/ui/SelectionBar";
import { DeckSideboard, type SideCard } from "@/components/DeckSideboard";
import { toggle, toggleAll } from "@/lib/selection";

const artCrop = (url: string) => url.replace("/normal/", "/art_crop/").replace("/large/", "/art_crop/");

// feste Referenz: ein neues [] je Rendern würde die Regelprüfung endlos neu starten
const NO_SIDE: SideCard[] = [];

const DECK_TABS = [
  { key: "cards", label: "Karten" },
  { key: "check", label: "Check" },
  { key: "side", label: "Side Deck", short: "Side" },
  { key: "test", label: "Testen" },
  { key: "history", label: "Verlauf" },
] as const;
type DeckTab = (typeof DECK_TABS)[number]["key"];
/** Reiter-Schlüssel aus Adresse/Speicher – alte Namen (Analyse, Tuning) führen zum Check. */
function toTab(key: string | null | undefined): DeckTab | undefined {
  if (key === "analysis" || key === "improve") return "check";
  return DECK_TABS.find((t) => t.key === key)?.key;
}

/** Einklappbarer Abschnitt im Check-Reiter. */
function CheckSection({
  id,
  title,
  hint,
  badge,
  bad,
  open,
  onToggle,
  children,
}: {
  id?: string;
  title: string;
  hint?: string;
  badge?: string;
  bad?: boolean;
  open?: boolean;
  onToggle?: (open: boolean) => void;
  children: React.ReactNode;
}) {
  return (
    <details
      id={id}
      open={open}
      onToggle={onToggle ? (e) => onToggle((e.currentTarget as HTMLDetailsElement).open) : undefined}
      className="group surface overflow-hidden scroll-mt-28 open:border-indigo-400/30"
    >
      <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 group-open:border-b group-open:border-white/10 group-open:bg-white/[0.04] [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">
          <span className="block font-medium">{title}</span>
          {hint && <span className="block text-xs text-zinc-500">{hint}</span>}
        </span>
        {badge && (
          <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${bad ? "bg-rose-500/15 text-rose-300" : "bg-white/[0.06] text-zinc-300"}`}>{badge}</span>
        )}
        <span aria-hidden className="shrink-0 text-zinc-500 transition-transform group-open:rotate-180">⌄</span>
      </summary>
      <div className="space-y-4 p-3">{children}</div>
    </details>
  );
}

/** Gleichnamige Karten zusammenfassen („3× …“) */
function copiesByName<T extends { name: string }>(cards: T[]): T[][] {
  const m = new Map<string, T[]>();
  for (const c of cards) m.set(c.name, [...(m.get(c.name) ?? []), c]);
  return Array.from(m.values());
}

type FriendOwnership = Record<string, { friendEmail: string; quantity: number }[]>;

/** Felder, die Deckkarten nicht haben bzw. die im Deck keinen Sinn ergeben */
const DECK_EXCLUDE: AdvField[] = ["rarity", "quantity", "forTrade", "deck", "folder"];

export function DeckDetailClient({
  deck,
  initialCards,
  sideCards = NO_SIDE,
  missing = [],
  totalValue,
  valueHistory = [],
  folders = [],
  initialTab,
}: {
  deck: Deck;
  initialCards: DeckCard[];
  /** Side Deck (Migration 059) – zählt nicht zum Deck */
  sideCards?: SideCard[];
  missing?: DeckCard[];
  /** Deckwert; im Testdeck nur Karten aus der Sammlung */
  totalValue: number;
  valueHistory?: { captured_on: string; total_value_eur: number }[];
  /** eigene Ordner der Sammlung – Ziel für importierte Karten */
  folders?: { id: string; name: string }[];
  /** Reiter aus der Adresse (?tab=…) – bleibt so auch nach einem Neuladen erhalten */
  initialTab?: string;
}) {
  const router = useRouter();
  // Sideboard für Regelprüfung und Kopien-Limit (60-Karten-Formate)
  const sideRules = useMemo<DeckLegalityCard[]>(
    () =>
      sideCards.flatMap((c) =>
        c.scryfall_id ? [{ scryfall_id: c.scryfall_id, name: c.name, type_line: c.type_line, oracle_text: c.oracle_text ?? null, colors: c.colors ?? null, color_identity: c.color_identity, is_commander: false }] : [],
      ),
    [sideCards],
  );
  const [tab, setTabState] = useState<DeckTab>(() => toTab(initialTab) ?? "cards");
  // „Regeln & Power-Level“ im Check – öffnet sich beim Tippen auf das Legalitäts-Abzeichen
  const format = deckFormat(deck.format);
  // 60-Karten-Format: kein Commander, bis zu 4 Kopien, Sideboard zählt mit
  const constructed = !format.commander;
  const sideName = constructed ? "Sideboard" : "Side Deck";
  // (ohne EDHREC-Check steht dort sonst nichts Offenes)
  const [rulesOpen, setRulesOpen] = useState(!format.edhrec);
  // Reiter je Deck merken: router.refresh (z. B. nach einem Import) baut die
  // Seite neu auf – ohne das spränge sie zurück auf „Karten“.
  const tabKey = `deck-tab:${deck.id}`;
  const setTab = (t: DeckTab) => {
    setTabState(t);
    try {
      sessionStorage.setItem(tabKey, t);
    } catch {}
  };
  useEffect(() => {
    if (initialTab) return;
    try {
      const saved = sessionStorage.getItem(tabKey);
      const t = toTab(saved);
      if (t) setTabState(t);
    } catch {}
  }, [tabKey, initialTab]);
  // Kartendetail zum Durchwischen: Deckliste bzw. Vorschläge einer Kategorie
  const [viewKey, setViewKey] = useState<string | null>(null);
  const zoom = useCardViewer();
  // Druck einer Deckkarte ändern (Migration 017)
  const [printFor, setPrintFor] = useState<DeckCard | null>(null);
  const [printBusy, setPrintBusy] = useState(false);
  const [printError, setPrintError] = useState<string | null>(null);

  async function changeDeckPrint(card: DeckCard, change: { toScryfallId?: string; foil?: boolean }) {
    setPrintBusy(true);
    setPrintError(null);
    const res = await fetch(`/api/decks/${deck.id}/cards`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ scryfallId: card.scryfall_id, isCommander: card.is_commander, ...change }),
    }).catch(() => null);
    const data = await res?.json().catch(() => null);
    setPrintBusy(false);
    if (!res?.ok) {
      setPrintError(data?.error ?? "Druck konnte nicht geändert werden.");
      return false;
    }
    setPrintFor(null);
    router.refresh();
    return true;
  }
  // Mehrfachauswahl in der Kartenliste (Schlüssel = erste Karte eines Stapels)
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [removing, setRemoving] = useState(false);
  const [suggestView, setSuggestView] = useState<{ category: string; index: number } | null>(null);
  // Fast leeres Deck (nur Commander): Import gleich offen zeigen
  const onlyCommander = initialCards.filter((c) => !c.is_commander).length === 0;
  const [importOpen, setImportOpen] = useState(onlyCommander);
  // „Karte hinzufügen“ liegt im ⋯-Menü; bei einem Deck nur mit Commander gleich offen
  const [addOpen, setAddOpen] = useState(onlyCommander);
  const addRef = useRef<HTMLElement>(null);
  function openAdd() {
    setAddOpen(true);
    requestAnimationFrame(() => {
      addRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      addRef.current?.querySelector("input")?.focus();
    });
  }
  const [addQuery, setAddQuery] = useState("");
  const [adding, setAdding] = useState(false);

  // „⋯“-Menü der Kartenliste: Hinzufügen, Auswählen, Import und Export
  async function openDeckMenu() {
    const i = await actionSheet({
      title: "Deckliste",
      actions: [
        { icon: "➕", label: "Karte hinzufügen", hint: "Name oder Set + Nummer" },
        { icon: "📥", label: "Karten importieren", hint: "Liste einfügen oder Datei (Moxfield, Archidekt …)" },
        { icon: "☑️", label: "Mehrere auswählen", hint: `Entfernen oder ins ${sideName} verschieben` },
        { icon: "📋", label: "Deckliste kopieren", hint: "Zum Einfügen in Moxfield oder Archidekt" },
        { icon: "💾", label: "Als .txt speichern" },
      ],
    });
    if (i === 0) openAdd();
    else if (i === 1) {
      setImportOpen(true);
      requestAnimationFrame(() => document.getElementById("deck-import")?.scrollIntoView({ behavior: "smooth", block: "start" }));
    } else if (i === 2) {
      setSelectMode(true);
      setSelected(new Set());
    } else if (i === 3) {
      await navigator.clipboard?.writeText(deckToText(initialCards, sideCards)).catch(() => {});
      showToast("Deckliste kopiert");
    } else if (i === 4) {
      const url = URL.createObjectURL(new Blob([deckToText(initialCards, sideCards)], { type: "text/plain;charset=utf-8" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `${deck.name.replace(/[^\w\- ]+/g, "").trim() || "deck"}.txt`;
      a.click();
      URL.revokeObjectURL(url);
    }
  }

  // Eine Karte über die Suche ins Deck legen. Besessene Karten nur ins Deck;
  // nicht besessene im normalen Deck nach Rückfrage auch in die Sammlung
  // buchen (wie beim Import), im Testdeck nur ins Deck (dann „fehlt“).
  async function addCard(pick: { name: string; scryfallId?: string }) {
    const name = pick.name;
    const same = [...initialCards, ...sideRules].filter((c) => c.name.toLowerCase() === name.toLowerCase());
    if (constructed) {
      if (same.length && same.length >= copyLimit(same[0], 4)) {
        showError(`„${name}“ ist schon ${same.length}× im Deck (Sideboard zählt mit)`);
        return;
      }
    } else if (!BASIC_LAND.test(name) && initialCards.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
      showError(`„${name}“ ist schon im Deck`);
      return;
    }
    setAdding(true);
    let toCollection = false;
    if (!deck.is_test) {
      const check = await fetch(`/api/cards/check?name=${encodeURIComponent(name)}`).catch(() => null);
      const owned = check?.ok ? ((await check.json().catch(() => ({}))) as { owned?: boolean }).owned : false;
      if (!owned) {
        const ok = await confirmDialog({
          title: `„${name}“ hast du noch nicht`,
          message: "Beim Hinzufügen wird die Karte auch in deine Sammlung gebucht – wie beim Import. Nur zum Ausprobieren? Dann lieber ein Testdeck nutzen.",
          confirmLabel: "Hinzufügen",
        });
        if (!ok) {
          setAdding(false);
          return;
        }
        toCollection = true;
      }
    }
    const res = await fetch(`/api/decks/${deck.id}/cards`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...(pick.scryfallId ? { entries: [{ name, quantity: 1, scryfallId: pick.scryfallId }] } : { names: [name] }),
        addToCollection: toCollection,
      }),
    }).catch(() => null);
    setAdding(false);
    if (!res?.ok) {
      const data = await res?.json().catch(() => null);
      showError(data?.error ?? "Hinzufügen fehlgeschlagen");
      return;
    }
    setAddQuery("");
    showToast(toCollection ? `„${name}“ hinzugefügt und in die Sammlung gebucht` : deck.is_test ? `„${name}“ ins Testdeck gelegt` : `„${name}“ hinzugefügt`);
    router.refresh();
  }
  const [cardView, setCardView] = useCardView(true);
  const [ownership, setOwnership] = useState<FriendOwnership>({});
  const [loadingOwnership, setLoadingOwnership] = useState(false);
  const [suggestGroups, setSuggestGroups] = useState<
    Array<{
      category: string;
      label: string;
      cards: {
        id: string;
        name: string;
        imageUrl: string | null;
        eur: number | null;
        ownedQuantity: number;
        usedInDecks: string[];
        friendsOwning: { friendEmail: string; quantity: number }[];
      }[];
    }>
  >([]);
  const [loadingSuggest, setLoadingSuggest] = useState(false);
  const [suggestLoaded, setSuggestLoaded] = useState(false);
  const [suggestEmpty, setSuggestEmpty] = useState(false);
  const [suggestMsg, setSuggestMsg] = useState<{ text: string; type: "success" | "info" | "error" } | null>(null);

  async function loadSuggestions() {
    setLoadingSuggest(true);
    setSuggestLoaded(true);
    try {
      const res = await fetch(`/api/decks/${deck.id}/suggestions`);
      const data = await res.json();
      setSuggestGroups(data.suggestions ?? []);
      setSuggestEmpty(!!data.empty);
      if (data.empty) setSuggestLoaded(false); // nach dem ersten Hinzufügen erneut versuchen

    } finally {
      setLoadingSuggest(false);
    }
  }

  async function addSuggestion(name: string, toSide = false) {
    setSuggestMsg(null);

    // Prüfen ob Karte in Sammlung vorhanden
    const checkRes = await fetch(`/api/cards/check?name=${encodeURIComponent(name)}`);
    const checkData = checkRes.ok ? await checkRes.json() : { owned: false };

    if (checkData.owned || deck.is_test) {
      // Karte besitzen (oder Testdeck) → nur zum Deck hinzufügen, Sammlung bleibt unverändert
      const res = await fetch(`/api/decks/${deck.id}/${toSide ? "side" : "cards"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // Karte ist schon in der Sammlung → nur ins Deck legen, nicht doppelt zählen.
        body: JSON.stringify(toSide ? { entries: [{ name, quantity: 1 }], addToCollection: false } : { names: [name], addToCollection: false }),
      }).catch(() => null);
      setSuggestMsg(
        !res?.ok
          ? { text: `„${name}“ konnte nicht hinzugefügt werden. Bitte noch einmal versuchen.`, type: "error" }
          : toSide
          ? { text: `„${name}“ liegt jetzt im Sideboard.${checkData.owned ? "" : " Die Karte ist nicht in deiner Sammlung."}`, type: "success" }
          : checkData.owned
          ? { text: `„${name}" ist in deiner Sammlung und wurde zum Deck hinzugefügt.`, type: "success" }
          : { text: `„${name}" wurde ins Testdeck gelegt (nicht in deiner Sammlung – als „fehlt“ markiert).`, type: "info" },
      );
    } else {
      // Karte nicht in Sammlung → auf Wunschliste
      const wishRes = await fetch("/api/wishlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ names: name }),
      });
      const wishData = wishRes.ok ? await wishRes.json() : { added: 0 };
      if (wishData.added > 0) {
        setSuggestMsg({ text: `„${name}" ist nicht in deiner Sammlung und wurde zur Wunschliste hinzugefügt.`, type: "info" });
      } else {
        setSuggestMsg({ text: `„${name}" konnte nicht zur Wunschliste hinzugefügt werden.`, type: "error" });
      }
    }

    router.refresh();
  }

  // --- Commander-Bracket ---
  const [bracket, setBracket] = useState<null | {
    bracket: number;
    label: string;
    gameChangers: string[];
    reasons: string[];
    spellbook?: boolean;
    signals: {
      gameChangerCount: number;
      massLandDenial: string[];
      fastMana: string[];
      tutors: string[];
    };
  }>(null);
  const [loadingBracket, setLoadingBracket] = useState(false);
  const [bracketLoaded, setBracketLoaded] = useState(false);

  async function loadBracket() {
    setLoadingBracket(true);
    setBracketLoaded(true);
    try {
      const res = await fetch(`/api/decks/${deck.id}/bracket`);
      const data = await res.json();
      if (res.ok) setBracket(data);
    } finally {
      setLoadingBracket(false);
    }
  }

  // Testdeck (Migration 060): eigene Liste unter "Testdecks"
  const listHref = deck.is_test ? "/testdecks" : "/decks";
  // Testdecks dürfen Karten enthalten, die man (noch) nicht besitzt – sie
  // werden in der Kartenliste als "fehlt" markiert, nicht in die Sammlung gebucht.
  // In 60-Karten-Decks auch sonst: Kopien lassen sich dort ohne Sammlung erhöhen.
  const missingByName = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of missing) m.set(c.name.toLowerCase(), (m.get(c.name.toLowerCase()) ?? 0) + 1);
    return m;
  }, [missing]);
  const missingLabel = (name: string, copies: number) => {
    const n = deck.is_test || constructed ? missingByName.get(name.toLowerCase()) ?? 0 : 0;
    return !n ? null : copies > 1 && constructed ? `${n} ${n === 1 ? "fehlt" : "fehlen"}` : "fehlt";
  };
  const [movingKind, setMovingKind] = useState(false);
  async function toggleTest() {
    setMovingKind(true);
    const res = await fetch(`/api/decks/${deck.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isTest: !deck.is_test }),
    });
    setMovingKind(false);
    if (!res.ok) {
      setEditMsg("Fehler: Konnte nicht verschoben werden");
      return;
    }
    setEditOpen(false);
    router.refresh();
  }

  // --- Deck bearbeiten ---
  const [editOpen, setEditOpen] = useState(false);
  const [newName, setNewName] = useState(deck.name);
  const [newFormat, setNewFormat] = useState<string>(format.key);
  const [newCommander, setNewCommander] = useState("");
  const [newPartner, setNewPartner] = useState("");
  const [removePartner, setRemovePartner] = useState(false);
  const [editMsg, setEditMsg] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  async function saveDeckEdit() {
    setSavingEdit(true);
    setEditMsg(null);
    const body: Record<string, string> = {};
    if (newName.trim() && newName.trim() !== deck.name) body.name = newName.trim();
    if (newFormat !== format.key) body.format = newFormat;
    if (newCommander.trim()) body.commanderName = newCommander.trim();
    if (removePartner) body.partnerName = "";
    else if (newPartner.trim()) body.partnerName = newPartner.trim();
    const res = await fetch(`/api/decks/${deck.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    setSavingEdit(false);
    if (!res.ok) {
      setEditMsg(`Fehler: ${data.error}`);
      return;
    }
    setNewCommander("");
    setNewPartner("");
    setRemovePartner(false);
    setEditOpen(false);
    router.refresh();
  }

  async function deleteDeck() {
    if (!(await confirmDialog({ title: `Deck „${deck.name}“ löschen?`, message: "Die Karten bleiben in deiner Sammlung. Das lässt sich nicht rückgängig machen.", confirmLabel: "Löschen", danger: true }))) return;
    await fetch(`/api/decks/${deck.id}`, { method: "DELETE" });
    router.push(listHref);
    router.refresh();
  }

  // Sofort entfernen, mit „Rückgängig“ in der Einblendung (fügt denselben
  // Druck wieder hinzu, ohne die Sammlung anzufassen).
  async function removeDeckCard(cardId: string, cardName: string): Promise<boolean> {
    const card = initialCards.find((c) => c.id === cardId);
    const res = await fetch(`/api/decks/${deck.id}/cards`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cardId }),
    }).catch(() => null);
    if (!res?.ok) {
      const data = await res?.json().catch(() => ({}));
      showError(`Fehler beim Entfernen: ${data?.error ?? res?.status ?? "Verbindung"}`);
      return false;
    }
    router.refresh();
    showToast(`„${cardName}“ aus dem Deck entfernt`, {
      undo: card
        ? async () => {
            const r = await fetch(`/api/decks/${deck.id}/cards`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                entries: [{ name: card.name, quantity: 1, scryfallId: card.scryfall_id, foil: !!card.foil }],
                addToCollection: false,
              }),
            }).catch(() => null);
            if (r?.ok) {
              showToast(`„${cardName}“ ist wieder im Deck`);
              router.refresh();
            } else showError("Wiederherstellen fehlgeschlagen");
          }
        : undefined,
    });
    return true;
  }

  // 60-Karten-Formate: Kopien im Deck per − / + ändern (nur Deck, Sammlung unverändert).
  // Gesperrt, bis die neue Liste da ist – sonst träfe ein zweiter Tipp dieselbe Kopie.
  const [stepping, setStepping] = useState(false);
  useEffect(() => setStepping(false), [initialCards]);
  const copiesOf = (name: string) => [...initialCards, ...sideCards].filter((c) => c.name === name).length;
  const canAddCopy = (card: DeckCard) => copiesOf(card.name) < copyLimit(card, 4);
  async function addCopy(card: DeckCard) {
    if (stepping || !canAddCopy(card)) return;
    setStepping(true);
    const res = await fetch(`/api/decks/${deck.id}/cards`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        entries: [{ name: card.name, quantity: 1, scryfallId: card.scryfall_id, foil: !!card.foil }],
        addToCollection: false,
      }),
    }).catch(() => null);
    if (!res?.ok) {
      setStepping(false);
      const data = await res?.json().catch(() => null);
      showError(data?.error ?? "Kopie konnte nicht hinzugefügt werden");
      return;
    }
    router.refresh();
  }
  async function removeCopy(card: DeckCard) {
    if (stepping) return;
    setStepping(true);
    if (!(await removeDeckCard(card.id, card.name))) setStepping(false);
  }
  const stepper = (card: DeckCard, count: number) => (
    <span className="flex shrink-0 items-center rounded-full bg-white/[0.06]">
      <button
        type="button"
        onClick={() => void removeCopy(card)}
        disabled={stepping}
        aria-label={count > 1 ? `Eine Kopie von ${card.name} entfernen` : `${card.name} aus dem Deck entfernen`}
        className="grid place-items-center w-9 h-9 rounded-full text-zinc-300 hover:bg-white/10 disabled:opacity-40"
      >
        {count > 1 ? "−" : "✕"}
      </button>
      <span className="min-w-[1.25rem] text-center text-sm font-semibold tabular-nums">{count}</span>
      <button
        type="button"
        onClick={() => void addCopy(card)}
        disabled={stepping || !canAddCopy(card)}
        aria-label={`Weitere Kopie von ${card.name}`}
        className="grid place-items-center w-9 h-9 rounded-full text-zinc-300 hover:bg-white/10 disabled:opacity-40"
      >
        +
      </button>
    </span>
  );

  // Auswahl beenden, wenn der Reiter wechselt
  useEffect(() => {
    setSelectMode(false);
    setSelected(new Set());
  }, [tab]);

  // Ausgewählte Karten (jeweils alle Kopien eines Stapels) aus dem Deck nehmen.
  async function removeSelected() {
    const ids = viewerStacks
      .filter((st) => selected.has(st[0].id) && !st[0].is_commander)
      .flatMap((st) => st.map((c) => c.id));
    if (!ids.length) return;
    setRemoving(true);
    const res = await fetch(`/api/decks/${deck.id}/cards`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cardIds: ids }),
    }).catch(() => null);
    setRemoving(false);
    if (!res?.ok) {
      const data = await res?.json().catch(() => ({}));
      showError(`Fehler beim Entfernen: ${data?.error ?? res?.status ?? "Verbindung"}`);
      return;
    }
    setSelected(new Set());
    setSelectMode(false);
    router.refresh();
  }

  // Deckkarten ins Side Deck schieben (alle übergebenen Kopien)
  async function moveToSide(ids: string[]) {
    if (!ids.length) return;
    setRemoving(true);
    const res = await fetch(`/api/decks/${deck.id}/side`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids, to: "side" }),
    }).catch(() => null);
    setRemoving(false);
    if (!res?.ok) {
      const data = await res?.json().catch(() => ({}));
      showError(`Fehler beim Verschieben: ${data?.error ?? res?.status ?? "Verbindung"}`);
      return;
    }
    setSelected(new Set());
    setSelectMode(false);
    router.refresh();
  }

  // Kartenrollen (Ramp, Draw, Removal …) aus Scryfall-Tags, global gecacht.
  // Fehlende werden in Runden nachgeschlagen; bis dahin schätzt die Analyse
  // per Kartentext.
  const [roles, setRoles] = useState<Map<string, CardRole[]>>(new Map());
  const [rolesPending, setRolesPending] = useState<number | null>(null);
  useEffect(() => {
    const names = Array.from(new Set(initialCards.map((c) => c.name)));
    if (!names.length) return;
    let cancelled = false;
    (async () => {
      for (let round = 0; round < 20 && !cancelled; round++) {
        const data = await fetch("/api/cards/roles", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ names }),
        })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null);
        if (!data || cancelled) break;
        setRoles(new Map(Object.entries(data.roles as Record<string, CardRole[]>)));
        setRolesPending(data.pending || null);
        if (!data.pending) break;
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [initialCards]);

  // Farbidentität nachfüllen (ältere Decks speicherten nur "colors").
  useEffect(() => {
    // … und den Druck (Set + Nummer) älterer Deckkarten
    if (!initialCards.some((c) => c.color_identity == null || c.produced_mana == null || c.set_code === null)) return;
    fetch(`/api/decks/${deck.id}/metadata`, { method: "POST" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && (d.updated > 0 || (deck.commander_name && d.colorIdentity?.join() !== (deck.color_identity ?? []).join()))) router.refresh();
      })
      .catch(() => {});
  }, [initialCards, deck.id]);

  const legality = useDeckLegality(initialCards, sideRules, deck.format);
  const { stats, suggestions } = useMemo(
    () => analyzeDeck(initialCards, constructed ? [] : deck.color_identity ?? [], roles, format.size, format.commander),
    [initialCards, deck.color_identity, roles, format]
  );

  const categories = useMemo(
    () => categorizeDeck(initialCards, roles),
    [initialCards, roles]
  );

  const formattedValue = formatEur(totalValue);

  // Identische Karten (gleiche Scryfall-ID) für die Anzeige stapeln
  const stackedCards = useMemo(() => {
    const groups = new Map<string, DeckCard[]>();
    for (const card of initialCards) {
      const key = `${card.scryfall_id}-${card.is_commander}-${card.foil ? 1 : 0}`;
      const list = groups.get(key);
      if (list) list.push(card);
      else groups.set(key, [card]);
    }
    return Array.from(groups.values());
  }, [initialCards]);

  // Filter über die Rollen-Chips: nur Karten dieser Rolle zeigen
  const [roleFilter, setRoleFilter] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const roleIds = useMemo(() => {
    const g = roleFilter ? categories.find((c) => c.category === roleFilter) : undefined;
    return g ? new Set(g.cards.map((c) => c.id)) : null;
  }, [roleFilter, categories]);
  // Filter wie in der Sammlung (Suche, Farben, Typ, Manawert, Preis, Erweitert, Sortierung)
  const [filters, setFilters] = useState<FilterState>({ ...DEFAULT_FILTERS, sort: "name" });
  const filterable = useMemo(
    () => stackedCards.map((stack) => ({ ...stack[0], foil: !!stack[0].foil, rarity: null, quantity: stack.length, set_code: stack[0].set_code ?? null, stack })),
    [stackedCards],
  );
  const roleStacks = useMemo(() => (roleIds ? filterable.filter((f) => f.stack.some((c) => roleIds.has(c.id))) : filterable), [filterable, roleIds]);
  const shownStacks = useMemo(() => filterAndSortCards(roleStacks, filters).map((f) => f.stack), [roleStacks, filters]);
  const facetCount = useCallback((st: FilterState) => filterAndSortCards(roleStacks, st).reduce((n, f) => n + f.stack.length, 0), [roleStacks]);
  const deckSets = useMemo(() => setCodes(filterable), [filterable]);
  async function pickRole() {
    const options = [{ label: "Alle Rollen", hint: `${stats.totalCards} Karten` }, ...categories.map((c) => ({ label: c.category, hint: `${c.cards.length} ${c.cards.length === 1 ? "Karte" : "Karten"}` }))];
    const i = await actionSheet({ title: "Nach Rolle filtern", actions: options });
    if (i == null) return;
    setRoleFilter(i === 0 ? null : categories[i - 1].category);
  }
  useEffect(() => {
    if (roleFilter && !categories.some((c) => c.category === roleFilter)) setRoleFilter(null);
  }, [roleFilter, categories]);
  const shownCount = shownStacks.reduce((n, st) => n + st.length, 0);

  const typeGroups = useMemo(() => groupByType(shownStacks), [shownStacks]);

  // Reihenfolge wie in der Kartenliste angezeigt (nach Typ gruppiert).
  const viewerStacks = useMemo(() => typeGroups.flatMap((g) => g.stacks), [typeGroups]);
  const viewerCards: ViewerCard[] = useMemo(
    () =>
      viewerStacks.map((stack) => ({
        key: stack[0].id,
        name: stack[0].name,
        image_url: stack[0].image_url,
        type_line: stack[0].type_line,
        mana_cost: stack[0].mana_cost,
        oracle_text: stack[0].oracle_text,
        price_eur: stack[0].price_eur,
        price_eur_foil: stack[0].price_eur_foil,
        set_code: stack[0].set_code ?? null,
        collector_number: stack[0].collector_number ?? null,
        foil: stack[0].foil ?? false,
        quantity: stack.length,
      })),
    [viewerStacks],
  );
  const viewIndex = viewKey ? viewerCards.findIndex((c) => c.key === viewKey) : -1;

  useEffect(() => {
    if (!initialCards.length) return;
    setLoadingOwnership(true);
    fetch("/api/friends/owning", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ names: initialCards.map((c) => c.name) }),
    })
      .then((res) => res.json())
      .then((data) => setOwnership(data.result ?? {}))
      .finally(() => setLoadingOwnership(false));
  }, [initialCards]);

  return (
    <main className="max-w-6xl mx-auto px-4 py-4 sm:py-8 space-y-4">
      {zoom.viewer}
      {/* Kopfbereich: Commander-Artwork als Banner */}
      <header className="relative -mx-4 sm:mx-0 overflow-hidden sm:rounded-2xl border-y sm:border border-white/10 bg-zinc-900">
        {deck.commander_image_url && (
          <Image
            src={artCrop(deck.commander_image_url)}
            alt=""
            fill
            priority
            sizes="(min-width: 1152px) 1152px, 100vw"
            className="object-cover object-[center_25%]"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#0b0b10] via-[#0b0b10]/70 to-black/20" aria-hidden />
        <div className="relative flex items-center justify-between p-3">
          <Link
            href={listHref}
            aria-label={deck.is_test ? "Zurück zu Testdecks" : "Zurück zu Decks"}
            className="grid place-items-center w-9 h-9 rounded-full bg-black/50 backdrop-blur hover:bg-black/70 transition"
          >
            <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M15 18l-6-6 6-6" />
            </svg>
          </Link>
          <button
            onClick={() => setEditOpen((v) => !v)}
            aria-expanded={editOpen}
            className="rounded-full bg-black/50 backdrop-blur hover:bg-black/70 transition px-3 h-9 text-sm"
          >
            Bearbeiten
          </button>
        </div>
        <div className="relative flex items-end gap-4 px-4 pb-4 pt-10 sm:pt-16">
          {deck.commander_image_url && (
            <button
              type="button"
              onClick={() => zoom.open([{ key: "commander", name: deck.commander_name ?? deck.name, image_url: deck.commander_image_url }], "commander")}
              aria-label={`${deck.commander_name ?? "Commander"} ansehen`}
              className="hidden sm:block shrink-0"
            >
              <Image
                src={deck.commander_image_url}
                alt=""
                width={96}
                height={134}
                className="w-24 h-auto rounded-[6px] shadow-xl shadow-black/60 ring-1 ring-white/10"
              />
            </button>
          )}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              {deck.is_test && (
                <span className="rounded-md bg-amber-500/95 px-1.5 py-0.5 text-[11px] font-bold text-zinc-950">Testdeck</span>
              )}
              <ColorIdentity colors={deck.color_identity} />
              <LegalityBadge
                legality={legality}
                onClick={() => {
                  setTab("check");
                  setRulesOpen(true);
                  setTimeout(() => document.getElementById("regeln")?.scrollIntoView({ behavior: "smooth" }), 50);
                }}
              />
            </div>
            <h1 className="mt-1 text-2xl sm:text-3xl font-semibold leading-tight drop-shadow">{deck.name}</h1>
            <p className="text-sm text-zinc-300 truncate">
              {deck.commander_name ?? format.label}
              {deck.partner_name && <> + {deck.partner_name}</>}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
              <span className="font-semibold text-emerald-400 tabular-nums">{formattedValue}</span>
              <span className="text-zinc-300 tabular-nums">{stats.totalCards} Karten</span>
              <span className="text-zinc-400 tabular-nums">Ø {stats.avgCmc} MW</span>
              {deck.is_test && (
                <span className={`tabular-nums ${missing.length ? "text-amber-300" : "text-emerald-400"}`}>
                  {missing.length ? `${missing.length} fehlen dir` : "alles vorhanden"}
                </span>
              )}
              {format.edhrec && deck.commander_name && (
              <Link
                href={`/commanders/${encodeURIComponent(deck.commander_name)}${
                  deck.partner_name ? `?partner=${encodeURIComponent(deck.partner_name)}` : ""
                }`}
                className="text-indigo-300 hover:text-indigo-200"
              >
                Empfehlungen →
              </Link>
              )}
            </div>
          </div>
        </div>
      </header>

      {editOpen && (
        <div className="surface p-4 space-y-3">
          <div className="space-y-1">
            <label className="text-sm text-zinc-400">Deckname</label>
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="input"
            />
          </div>
          <div className="space-y-1">
            <label className="text-sm text-zinc-400" htmlFor="deck-format">Format</label>
            <select id="deck-format" value={newFormat} onChange={(e) => setNewFormat(e.target.value)} className="input">
              <FormatOptions formats={switchableFormats(format)} />
            </select>
            <p className="text-xs text-zinc-500">{deckFormat(newFormat).hint}. Die Karten im Deck bleiben unverändert.</p>
          </div>
          {!constructed && <>
          <div className="space-y-1">
            <label className="text-sm text-zinc-400">
              Commander tauschen (optional)
            </label>
            <input
              value={newCommander}
              onChange={(e) => setNewCommander(e.target.value)}
              placeholder={deck.commander_name ?? ""}
              className="input"
            />
          </div>
          <div className="space-y-1">
            <label className="text-sm text-zinc-400">
              Partner / Background (optional)
            </label>
            <input
              value={newPartner}
              onChange={(e) => setNewPartner(e.target.value)}
              placeholder={deck.partner_name ?? "z. B. Tymna the Weaver"}
              disabled={removePartner}
              className="input disabled:opacity-50"
            />
            {deck.partner_name && (
              <label className="flex items-center gap-2 text-sm text-zinc-400">
                <input type="checkbox" checked={removePartner} onChange={(e) => setRemovePartner(e.target.checked)} />
                Partner „{deck.partner_name}“ entfernen
              </label>
            )}
          </div>
          </>}
          <div className="rounded-xl bg-white/[0.04] border border-white/10 p-3 flex flex-wrap items-center gap-2 justify-between">
            <p className="text-sm text-zinc-300 min-w-0 flex-1 basis-48">
              {deck.is_test
                ? "Testdeck – Karten sind in der Sammlung als „Test Deck“ markiert."
                : "Nur zum Ausprobieren? Als Testdeck führen."}
            </p>
            <button onClick={toggleTest} disabled={movingKind} className="btn-secondary h-9 text-sm shrink-0">
              {movingKind ? "Verschiebe…" : deck.is_test ? "Zu Decks verschieben" : "Zu Testdecks verschieben"}
            </button>
          </div>
          {editMsg && <p className="text-sm text-red-400">{editMsg}</p>}
          <div className="flex items-center justify-between pt-1">
            <button
              onClick={deleteDeck}
              className="text-red-400 hover:underline text-sm"
            >
              Deck löschen
            </button>
            <div className="flex gap-3">
              <button
                onClick={() => setEditOpen(false)}
                className="text-zinc-400 hover:underline text-sm"
              >
                Abbrechen
              </button>
              <button
                onClick={saveDeckEdit}
                disabled={savingEdit}
                className="btn-primary"
              >
                {savingEdit ? "Speichere..." : "Speichern"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reiter */}
      <nav
        className="sticky top-[calc(3.5rem+env(safe-area-inset-top))] z-30 -mx-4 px-4 py-2 bg-[#0b0b10]"
        aria-label="Deck-Bereiche"
      >
        <div className="segmented">
          {DECK_TABS.map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              aria-current={tab === t.key ? "page" : undefined}
              className={`segment flex-1 max-[399px]:px-0 max-[399px]:text-[11px] ${tab === t.key ? "segment-active" : ""}`}
            >
              {"short" in t ? (
                <>
                  <span className="min-[400px]:hidden">{t.short}</span>
                  <span className="hidden min-[400px]:inline">{sideName}</span>
                </>
              ) : (
                t.label
              )}
            </button>
          ))}
        </div>
      </nav>

      {tab === "check" && (
        <>
        {format.edhrec && format.key !== "commander" && (
          <p className="surface p-3 text-sm text-zinc-400">
            Der Deck-Check nutzt EDHREC-Daten für Commander. Vorgeschlagene Karten können in {format.label} verboten sein – ob dein Deck
            legal ist, steht unter „Regeln“.
          </p>
        )}
        {format.edhrec && <DeckAnalysisClient id={deck.id} onChanged={() => router.refresh()} />}

        <CheckSection
          id="regeln"
          title={format.key === "commander" ? "Regeln & Power-Level" : "Regeln"}
          badge={legalityLabel(legality).text}
          bad={!legality.result.legal}
          open={rulesOpen}
          onToggle={setRulesOpen}
        >
        <LegalityPanel legality={legality} />
        {/* Salt und Bracket gibt es nur für Commander */}
        {format.key === "commander" && <>
        <SaltPanel cards={initialCards} />
        <div className="surface p-4">
          <div className="flex items-center justify-between">
            <h2 className="font-medium">Power-Level (Commander-Bracket)</h2>
            {!bracketLoaded && (
              <button
                onClick={loadBracket}
                className="btn-primary h-9 px-3"
              >
                Bracket berechnen
              </button>
            )}
          </div>
          <p className="text-xs text-zinc-500 mt-1">
            Offizielles 5-Stufen-System (Beta), Stand 14. Dezember 2026. Game Changer
            von Scryfall, Combos und Extrazüge von Commander Spellbook.
          </p>

          {loadingBracket && (
            <p className="text-sm text-zinc-500 mt-3">Berechne…</p>
          )}

          {bracket && (
            <div className="mt-3 space-y-3">
              <div className="flex items-center gap-3">
                {[1, 2, 3, 4, 5].map((n) => (
                  <div
                    key={n}
                    className={`flex-1 h-2 rounded-full ${
                      n <= bracket.bracket ? "bg-indigo-500" : "bg-zinc-800"
                    }`}
                  />
                ))}
              </div>
              <p className="font-semibold text-indigo-300">{bracket.label}</p>

              <ul className="text-sm text-zinc-300 space-y-1">
                {bracket.reasons.map((r, i) => (
                  <li key={i}>• {r}</li>
                ))}
              </ul>

              {bracket.gameChangers.length > 0 && (
                <div className="text-sm">
                  <span className="text-zinc-400">Game Changer im Deck: </span>
                  <span className="text-amber-300">
                    {bracket.gameChangers.join(", ")}
                  </span>
                </div>
              )}

              <p className="text-xs text-zinc-500">
                {bracket.spellbook === false &&
                  "Commander Spellbook war nicht erreichbar – Combos und Landzerstörung sind evtl. unvollständig. "}
                Das ist die niedrigste Stufe, die zu den Regeln passt. Entscheidend ist,
                wie das Deck spielt: Bracket 1 ist für reine Themendecks, und ein sehr
                schnelles Deck kann höher gehören.
              </p>
            </div>
          )}
        </div>
        </>}
        </CheckSection>

        {!constructed && (
          <CheckSection title="Combos">
            <DeckCombosPanel deckId={deck.id} />
          </CheckSection>
        )}

        <CheckSection title="Baubarkeit aus deiner Sammlung" badge={missing.length ? `${missing.length} fehlen` : "komplett"}>
        {/* Baubarkeit aus der Sammlung */}
        {(() => {
          const nonCommander = initialCards.filter((c) => !c.is_commander);
          const total = nonCommander.length;
          const owned = total - missing.length;
          const missingValue = missing.reduce((s, c) => s + (c.price_eur ?? 0), 0);

          function getCategory(typeLine: string): string {
            if (typeLine?.includes("Land")) return "Land";
            if (typeLine?.includes("Creature")) return "Kreatur";
            if (typeLine?.includes("Instant")) return "Instant";
            if (typeLine?.includes("Sorcery")) return "Hexerei";
            if (typeLine?.includes("Enchantment")) return "Verzauberung";
            if (typeLine?.includes("Artifact")) return "Artefakt";
            if (typeLine?.includes("Planeswalker")) return "Planeswalker";
            return "Sonstiges";
          }

          const grouped = missing.reduce<Record<string, typeof missing>>((acc, c) => {
            const cat = getCategory(c.type_line ?? "");
            if (!acc[cat]) acc[cat] = [];
            acc[cat].push(c);
            return acc;
          }, {});

          const categoryOrder = ["Land", "Kreatur", "Instant", "Hexerei", "Verzauberung", "Artefakt", "Planeswalker", "Sonstiges"];

          return (
            <div className="surface p-4 space-y-3">
              <h2 className="font-medium">Baubarkeit aus deiner Sammlung</h2>
              {total === 0 ? (
                <p className="text-sm text-zinc-500">Noch keine Karten im Deck.</p>
              ) : (
                <>
                  {/* Fortschrittsbalken */}
                  <div>
                    <div className="flex justify-between text-sm mb-1">
                      <span className="text-zinc-400">{owned} / {total} Karten vorhanden</span>
                      {missing.length > 0 && (
                        <span className="text-zinc-400">Fehlen: <span className="text-emerald-400">{formatEur(missingValue)}</span></span>
                      )}
                    </div>
                    <div className="w-full bg-zinc-700 rounded-full h-2">
                      <div
                        className="bg-emerald-500 h-2 rounded-full transition-all"
                        style={{ width: `${total > 0 ? (owned / total) * 100 : 0}%` }}
                      />
                    </div>
                  </div>

                  {missing.length === 0 ? (
                    <p className="text-sm text-emerald-400">✅ Du besitzt alle Karten dieses Decks.</p>
                  ) : (
                    <div className="space-y-3">
                      {categoryOrder
                        .filter((cat) => grouped[cat]?.length)
                        .map((cat) => (
                          <div key={cat}>
                            <h3 className="text-xs font-semibold text-zinc-500 uppercase tracking-wide mb-1">
                              {cat} ({grouped[cat].length})
                            </h3>
                            <ul className="text-sm text-zinc-300 space-y-0.5">
                              {copiesByName(grouped[cat]).map((copies) => (
                                <li key={copies[0].id} className="flex justify-between gap-2">
                                  <span className="min-w-0">{copies.length > 1 && `${copies.length}× `}{copies[0].name}</span>
                                  <span className="shrink-0 text-zinc-500">{formatEur(copies[0].price_eur)}</span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        ))}
                    </div>
                  )}
                </>
              )}
            </div>
          );
        })()}

        </CheckSection>

        <CheckSection title="Weitere Kennzahlen" hint="Rollen, Manabasis, Kurve, Vorschläge von Scryfall">
        {/* Analyse */}
        <div className="surface p-4 space-y-4">
          <h2 className="font-medium text-lg">📊 Deck-Analyse</h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center text-sm">
            <Stat label="Karten" value={stats.totalCards} />
            <Stat label="Länder" value={stats.lands} />
            <Stat label="Ø Manawert" value={stats.avgCmc} />
            <div className="bg-white/5 rounded-xl py-2">
              <p className="text-lg font-semibold text-emerald-400">
                {formattedValue}
              </p>
              <p className="text-zinc-500 text-xs">{deck.is_test ? "Wert vorhandener Karten" : "Deckwert"}</p>
            </div>
          </div>

          <RoleOverview cards={initialCards} roles={roles} pending={rolesPending} deckSize={constructed ? 0 : format.size} />

          <div className="space-y-2">
            {suggestions.map((s, i) => (
              <div
                key={i}
                className={`text-sm rounded-md px-3 py-2 ${
                  s.severity === "warning"
                    ? "bg-amber-900/40 text-amber-300 border border-amber-800"
                    : "bg-zinc-800 text-zinc-300"
                }`}
              >
                {s.severity === "warning" ? "⚠️ " : "ℹ️ "}
                {s.message}
              </div>
            ))}
          </div>
        </div>

        <div className="surface p-4">
          <ManaBasePanel cards={initialCards} />
        </div>
        <DeckCharts cards={initialCards} />
        {/* Scryfall-basierte Kartenvorschläge */}
        <div className="surface p-4">
          <div className="flex items-center justify-between">
            <h2 className="font-medium">Kartenvorschläge</h2>
            {!suggestLoaded && (
              <button
                onClick={loadSuggestions}
                className="btn-primary h-9 px-3"
              >
                Vorschläge laden
              </button>
            )}
          </div>
          <p className="text-xs text-zinc-500 mt-1">
            {constructed
              ? `Günstige, in ${format.label} erlaubte Karten in den Farben deines Decks. Karten aus deiner Sammlung stehen vorn. Quelle: Scryfall.`
              : "Passend zur Farbidentität des Commanders, gefiltert nach den schwächsten Kategorien deines Decks. Quelle: Scryfall."}
          </p>

          {suggestMsg && (
            <p className={`text-sm mt-2 px-3 py-2 rounded-md ${
              suggestMsg.type === "success" ? "bg-emerald-900/40 text-emerald-300" :
              suggestMsg.type === "info" ? "bg-indigo-900/40 text-indigo-300" :
              "bg-red-900/40 text-red-300"
            }`}>
              {suggestMsg.text}
            </p>
          )}

          {loadingSuggest && (
            <p className="text-sm text-zinc-500 mt-3">Suche Vorschläge…</p>
          )}

          {(suggestLoaded || suggestEmpty) && !loadingSuggest && suggestGroups.length === 0 && (
            <p className="text-sm text-emerald-400 mt-3">
              {suggestEmpty
                ? "Leg zuerst ein paar Karten ins Deck – daraus ergeben sich die Farben."
                : "Keine offensichtlichen Lücken gefunden – das Deck ist gut ausbalanciert."}
            </p>
          )}

          {suggestGroups.map((group) => (
            <div key={group.category} className="mt-4">
              <p className="text-sm font-medium text-indigo-300 mb-2">
                {group.category === "side" ? group.label : `Mehr ${group.label}`}
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
                {group.cards.map((c, i) => (
                  <div
                    key={c.id}
                    className="relative flex flex-col rounded-lg overflow-hidden bg-zinc-950 border border-zinc-800"
                  >
                    <button
                      onClick={() => setSuggestView({ category: group.category, index: i })}
                      aria-label={`${c.name} ansehen`}
                      className="block w-full focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
                    >
                      {c.imageUrl ? (
                        <Image src={c.imageUrl} alt={c.name} width={244} height={340} className="w-full h-auto" />
                      ) : (
                        <div className="aspect-[244/340] flex items-center justify-center text-zinc-600 text-xs p-2 text-center">
                          {c.name}
                        </div>
                      )}
                    </button>
                    {c.eur !== null && (
                      <span className="pointer-events-none absolute top-1 left-1 bg-black/70 text-[10px] rounded px-1.5 py-0.5">
                        {formatEur(c.eur)}
                      </span>
                    )}
                    {(c.ownedQuantity > 0 || c.usedInDecks.length > 0 || c.friendsOwning.length > 0) && (
                      <div className="p-1.5 space-y-1 bg-zinc-950">
                        {c.ownedQuantity > 0 && (
                          <p className="text-xs leading-tight text-emerald-400">
                            In Sammlung ×{c.ownedQuantity}
                          </p>
                        )}
                        {c.usedInDecks.length > 0 && (
                          <p className="text-xs leading-tight text-amber-400">
                            Auch in: {c.usedInDecks.join(", ")}
                          </p>
                        )}
                        {c.friendsOwning.map((f) => (
                          <p key={f.friendEmail} className="text-xs leading-tight text-indigo-300">
                            Bei {f.friendEmail} ×{f.quantity}
                          </p>
                        ))}
                      </div>
                    )}
                    <button
                      onClick={() => addSuggestion(c.name, group.category === "side")}
                      className="mt-auto w-full bg-indigo-600/90 hover:bg-indigo-500 transition text-xs py-2 font-medium"
                    >
                      + Hinzufügen
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
        </CheckSection>
        </>
      )}

      {tab === "cards" && (
        <>
        {/* Karte hinzufügen – geöffnet über das ⋯-Menü */}
        {addOpen && (
        <section ref={addRef} className="surface p-3 space-y-2" aria-label="Karte hinzufügen">
          <div className="flex items-center justify-between gap-2">
            <h2 className="px-1 text-sm font-semibold text-zinc-300 min-w-0 truncate">Karte hinzufügen</h2>
            <span className="flex items-center gap-1.5 shrink-0">
            {!importOpen && (
              <button
                type="button"
                onClick={() => setImportOpen(true)}
                className="hit relative inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-indigo-400/40 bg-indigo-500/10 px-3 h-8 text-xs font-medium text-indigo-200 hover:bg-indigo-500/20"
              >
                <span aria-hidden>📥</span> Importieren
              </button>
            )}
            <button type="button" onClick={() => setAddOpen(false)} aria-label="Karte hinzufügen schließen" className="hit relative icon-btn w-8 h-8 text-zinc-400">
              ✕
            </button>
            </span>
          </div>
          <CardSearch
            value={addQuery}
            onChange={setAddQuery}
            onPick={(match) => void addCard({ name: match.name, scryfallId: match.id })}
            onFallback={(v) => v.trim() && void addCard({ name: v.trim() })}
            busy={adding}
            suggestions={[]}
            onSuggestion={setAddQuery}
          />
        </section>
        )}

        {importOpen && (
          <div id="deck-import" className="space-y-2 scroll-mt-24">
            <div className="flex items-center justify-between gap-2 px-1">
              <h2 className="text-sm font-semibold text-zinc-300">Deckliste importieren</h2>
              <button type="button" onClick={() => setImportOpen(false)} className="text-sm text-zinc-400 hover:text-white h-9 px-2">
                Schließen
              </button>
            </div>
            <DeckImport
              deckId={deck.id}
              test={!!deck.is_test}
              commanders={[deck.commander_name, deck.partner_name].filter((c): c is string => !!c)}
              folders={folders}
              sideboard={constructed ? { ids: sideCards.map((c) => c.id) } : undefined}
            />
          </div>
        )}

        <div ref={listRef} className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-medium text-lg min-w-0 truncate">
              Kartenliste{" "}
              <span className="text-sm font-normal text-zinc-500 tabular-nums">{stats.totalCards}</span>
              {loadingOwnership && <span className="text-xs font-normal text-zinc-500"> · prüfe Freunde…</span>}
            </h2>
            <div className="flex items-center gap-2 shrink-0">
              {selectMode ? (
                <button
                  type="button"
                  onClick={() => {
                    setSelectMode(false);
                    setSelected(new Set());
                  }}
                  className="rounded-lg px-3 h-9 text-xs font-medium border transition bg-indigo-500/20 border-indigo-400/60 text-white"
                >
                  Fertig
                </button>
              ) : (
                <CardViewToggle mode={cardView} onChange={setCardView} allowList />
              )}
              <button type="button" onClick={() => void openDeckMenu()} aria-label="Weitere Aktionen: Karte hinzufügen, Auswählen, Import und Export" className="icon-btn w-9 h-9">
                <span aria-hidden className="text-lg leading-none">⋯</span>
              </button>
            </div>
          </div>

          {/* Filter wie in der Sammlung; Rollen kompakt als ein Chip */}
          <Filters
            state={filters}
            onChange={setFilters}
            sets={deckSets}
            groupable={false}
            count={{ shown: shownCount, total: stats.totalCards }}
            facetCount={facetCount}
            advanced
            exclude={DECK_EXCLUDE}
            newestHint="zuletzt ins Deck gelegte zuerst"
            extraChips={
              categories.length > 0 ? (
                <button type="button" onClick={() => void pickRole()} aria-pressed={!!roleFilter} className={`hit relative max-w-full ${chipCls(!!roleFilter)}`}>
                  <span className="truncate">{roleFilter ? `Rolle: ${roleFilter}` : "Rolle"}</span>
                  <span aria-hidden className={roleFilter ? "text-indigo-300" : "text-zinc-500"}>▾</span>
                </button>
              ) : null
            }
          />
          {typeGroups.length === 0 && (
            <p className="surface p-4 text-sm text-zinc-400">Keine Karte im Deck passt zu deiner Suche.</p>
          )}
          <div className="space-y-5">
            {typeGroups.map((g) => (
              <section key={g.key} aria-label={g.label}>
                <h3 className="flex items-baseline gap-2 mb-2 text-sm font-semibold text-zinc-300">
                  {g.label}
                  <span className="text-xs font-normal text-zinc-500 tabular-nums">{g.count}</span>
                </h3>
                {cardView === "list" ? (
                  <ul className="surface divide-y divide-white/5 overflow-hidden">
                    {g.stacks.map((group) => {
                      const card = group[0];
                      const count = group.length;
                      const owners = ownership[card.name];
                      return (
                        <li key={card.id} className="flex items-center gap-3 px-3 py-2">
                          <button
                            onClick={() =>
                              selectMode
                                ? !card.is_commander && setSelected((sel) => toggle(sel, card.id))
                                : setViewKey(card.id)
                            }
                            aria-label={selectMode ? `${card.name} ${selected.has(card.id) ? "abwählen" : "auswählen"}` : `${card.name} ansehen`}
                            aria-pressed={selectMode ? selected.has(card.id) : undefined}
                            className="flex items-center gap-3 min-w-0 flex-1 text-left rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
                          >
                          {selectMode && (card.is_commander ? <span className="w-6 shrink-0" /> : <SelectCheck selected={selected.has(card.id)} className="shrink-0" />)}
                          <span className="shrink-0 w-10 h-14 rounded-[4px] overflow-hidden bg-zinc-800">
                            {card.image_url && (
                              <Image src={card.image_url} alt="" width={40} height={56} className="w-full h-full object-cover" />
                            )}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className={`flex items-center gap-x-2 ${constructed ? "flex-wrap gap-y-0.5" : ""}`}>
                              {count > 1 && (!constructed || selectMode) && <span className="text-xs text-zinc-500 tabular-nums">{count}×</span>}
                              <span className="truncate text-sm font-medium">{card.name}</span>
                              <ManaCost cost={card.mana_cost} size="xs" />
                              {missingLabel(card.name, count) && (
                                <span className="shrink-0 rounded bg-amber-500/15 border border-amber-400/30 px-1 text-[10px] font-semibold text-amber-300" title="Nicht in deiner Sammlung">
                                  {missingLabel(card.name, count)}
                                </span>
                              )}
                            </span>
                            {owners?.length ? (
                              <span
                                className="block text-xs text-sky-400 truncate"
                                title={`${owners.map((o) => o.friendEmail.split("@")[0]).join(", ")} hat diese Karte`}
                              >
                                👥 {owners.map((o) => o.friendEmail.split("@")[0]).join(", ")}
                              </span>
                            ) : (
                              <span className="block text-xs text-zinc-500 truncate">
                                {card.set_code ? (
                                  <>
                                    <span className="uppercase">{card.set_code}</span>
                                    {card.collector_number && ` #${card.collector_number}`}
                                    {card.foil && <span className="text-fuchsia-300"> · Foil</span>}
                                    {" · "}
                                  </>
                                ) : null}
                                {card.type_line}
                              </span>
                            )}
                          </span>
                          </button>
                          <span className={`shrink-0 text-sm tabular-nums text-emerald-400 ${constructed ? "max-sm:hidden" : ""}`}>
                            {(card.foil ? card.price_eur_foil ?? card.price_eur : card.price_eur) != null ? formatEur((card.foil ? card.price_eur_foil ?? card.price_eur : card.price_eur)!) : "–"}
                          </span>
                          {constructed && !selectMode && stepper(card, count)}
                          {!constructed && !card.is_commander && !selectMode && (
                            <button
                              onClick={() => removeDeckCard(card.id, card.name)}
                              title={count > 1 ? "Eine Kopie aus dem Deck entfernen" : "Aus Deck entfernen"}
                              aria-label={`${card.name} aus dem Deck entfernen`}
                              className="hit relative shrink-0 grid place-items-center w-8 h-8 rounded-full text-zinc-500 hover:text-white hover:bg-red-600/80 transition"
                            >
                              ✕
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7 gap-2 sm:gap-3">
                    {g.stacks.map((group) => {
                      const card = group[0];
                      const count = group.length;
                      const owners = ownership[card.name];
                      return (
                        <div key={card.id} className="relative">
                          <button
                            onClick={() =>
                              selectMode
                                ? !card.is_commander && setSelected((sel) => toggle(sel, card.id))
                                : setViewKey(card.id)
                            }
                            aria-label={selectMode ? `${card.name} ${selected.has(card.id) ? "abwählen" : "auswählen"}` : `${card.name} ansehen`}
                            aria-pressed={selectMode ? selected.has(card.id) : undefined}
                            className={`relative block w-full rounded-[4.75%/3.5%] overflow-hidden bg-zinc-900 shadow-md shadow-black/40 transition hover:-translate-y-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${
                              selectMode && selected.has(card.id) ? "ring-2 ring-indigo-400" : ""
                            } ${selectMode && card.is_commander ? "opacity-50" : ""}`}
                          >
                            {card.image_url ? (
                              <Image
                                src={card.image_url}
                                alt={card.name}
                                width={244}
                                height={340}
                                className="w-full h-auto"
                              />
                            ) : (
                              <div className="aspect-[244/340] flex items-center justify-center text-zinc-600 text-sm p-2 text-center">
                                {card.name}
                              </div>
                            )}
                            <QuantityBadge count={count} />
                            {missingLabel(card.name, count) && (
                              <span className="absolute bottom-1.5 left-1.5 rounded-md bg-amber-500/95 px-1 py-0.5 text-[10px] font-bold text-zinc-950 ring-1 ring-white/30" title="Nicht in deiner Sammlung">
                                {missingLabel(card.name, count)}
                              </span>
                            )}
                          </button>
                          {selectMode && !card.is_commander && (
                            <SelectCheck selected={selected.has(card.id)} className="pointer-events-none absolute top-1.5 left-1.5 z-10" />
                          )}
                          {constructed && !selectMode && <span className="mt-1.5 flex justify-center">{stepper(card, count)}</span>}
                          {!constructed && !card.is_commander && !selectMode && (
                            <button
                              onClick={() => removeDeckCard(card.id, card.name)}
                              title={count > 1 ? "Eine Kopie aus dem Deck entfernen" : "Aus Deck entfernen"}
                              aria-label={`${card.name} aus dem Deck entfernen`}
                              className="hit absolute top-1.5 left-1.5 z-10 bg-black/60 hover:bg-red-600 transition rounded-full w-6 h-6 text-xs opacity-70 hover:opacity-100"
                            >
                              ✕
                            </button>
                          )}
                          {/* Infozeile unter dem Bild statt Beschriftungen auf der Karte */}
                          {cardView === "details" && (
                            <div className="flex items-center justify-between gap-1 px-0.5 pt-1.5 text-[11px]">
                              <span className="tabular-nums font-medium text-emerald-400">
                                {(card.foil ? card.price_eur_foil ?? card.price_eur : card.price_eur) != null ? formatEur((card.foil ? card.price_eur_foil ?? card.price_eur : card.price_eur)!) : "–"}
                              </span>
                              {owners?.length ? (
                                <span
                                  className="text-sky-400 truncate"
                                  title={`${owners.map((o) => o.friendEmail.split("@")[0]).join(", ")} hat diese Karte`}
                                >
                                  👥 {owners.map((o) => o.friendEmail.split("@")[0]).join(", ")}
                                </span>
                              ) : null}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            ))}
          </div>
        </div>
        </>
      )}

      {tab === "side" && <DeckSideboard deckId={deck.id} cards={sideCards} isTest={!!deck.is_test} sideboard={constructed} onChanged={() => router.refresh()} />}

      {tab === "test" && (
        <>
        {/* Playtester / Goldfishing */}
        <PlaytestClient
          cards={initialCards.map((c) => ({
            id: c.id,
            name: c.name,
            image_url: c.image_url,
            type_line: c.type_line,
            is_commander: c.is_commander,
          }))}
        />

        </>
      )}

      {tab === "history" && (
        <>
        {/* Deckwert-Verlauf */}
        {valueHistory.length >= 2 && (
          <div className="surface p-4">
            <h2 className={`font-medium ${deck.is_test ? "mb-1" : "mb-3"}`}>Deckwert-Verlauf</h2>
            {deck.is_test && <p className="mb-3 text-xs text-zinc-500">Im Testdeck zählen nur Karten, die in deiner Sammlung sind.</p>}
            <div className="h-48">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={valueHistory.map((p) => ({
                    date: formatDate(p.captured_on),
                    Wert: Number(p.total_value_eur),
                  }))}
                >
                  <CartesianGrid stroke="#27272a" />
                  <XAxis dataKey="date" stroke="#71717a" fontSize={11} />
                  <YAxis stroke="#71717a" fontSize={11} />
                  <Tooltip
                    contentStyle={{ background: "#18181b", border: "1px solid #3f3f46" }}
                    formatter={(v: number) => formatEur(v)}
                  />
                  <Line type="monotone" dataKey="Wert" stroke="#34d399" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
          {valueHistory.length < 2 && (
            <p className="text-sm text-zinc-500">
              Der Deckwert wird jede Nacht gespeichert – der Verlauf erscheint ab dem zweiten Tag.
            </p>
          )}
        </>
      )}
      {selectMode && tab === "cards" && (
        <>
          <div className="h-36" aria-hidden />
          <SelectionBar
            count={selected.size}
            total={viewerStacks.filter((st) => !st[0].is_commander).length}
            onToggleAll={() =>
              setSelected((sel) => toggleAll(sel, viewerStacks.filter((st) => !st[0].is_commander).map((st) => st[0].id)))
            }
            onCancel={() => {
              setSelectMode(false);
              setSelected(new Set());
            }}
            onConfirm={() => void removeSelected()}
            secondary={{
              label: `→ ${sideName}`,
              onClick: () =>
                void moveToSide(
                  viewerStacks.filter((st) => selected.has(st[0].id) && !st[0].is_commander).flatMap((st) => st.map((c) => c.id)),
                ),
            }}
            actionLabel="Aus Deck"
            confirmText="{n} Karten (jeweils alle Kopien) aus dem Deck entfernen? Sie bleiben in deiner Sammlung."
            busy={removing}
          />
        </>
      )}

      {viewIndex >= 0 && (
        <CardViewer
          cards={viewerCards}
          index={viewIndex}
          onIndexChange={(i) => setViewKey(viewerCards[i].key)}
          onClose={() => setViewKey(null)}
          keyboardDisabled={!!printFor}
          info={(c) => {
            const owners = ownership[c.name];
            const isCommander = viewerStacks.find((st) => st[0].id === c.key)?.[0].is_commander;
            return (
              <div className="space-y-1 text-sm">
                {isCommander && <p className="text-amber-300">♛ Commander</p>}
                {owners?.length ? (
                  <p className="text-sky-400">👥 {owners.map((o) => o.friendEmail.split("@")[0]).join(", ")} hat sie</p>
                ) : null}
              </div>
            );
          }}
          actions={(c) => {
            const head = viewerStacks.find((st) => st[0].id === c.key)?.[0];
            if (!head) return null;
            const printButtons = (
              <>
                <button
                  onClick={() => {
                    setPrintError(null);
                    setPrintFor(head);
                  }}
                  className={viewerButton.secondary}
                >
                  Druck / Edition ändern
                </button>
                <button onClick={() => void changeDeckPrint(head, { foil: !head.foil })} className={viewerButton.secondary} aria-pressed={!!head.foil}>
                  {head.foil ? "✓ Foil" : "Foil"}
                </button>
              </>
            );
            if (head.is_commander) return printButtons;
            return (
              <>
              {printButtons}
              {constructed && (
                <button onClick={() => void addCopy(head)} disabled={stepping || !canAddCopy(head)} className={`${viewerButton.secondary} disabled:opacity-40`}>
                  + Weitere Kopie
                </button>
              )}
              <button
                onClick={() => {
                  setViewKey(null);
                  void moveToSide([head.id]);
                }}
                className={viewerButton.secondary}
              >
                {(c.quantity ?? 1) > 1 ? `Eine Kopie ins ${sideName}` : `Ins ${sideName}`}
              </button>
              <button
                onClick={() => {
                  setViewKey(null);
                  void removeDeckCard(head.id, head.name);
                }}
                className={viewerButton.danger}
              >
                {(c.quantity ?? 1) > 1 ? "Eine Kopie aus dem Deck entfernen" : "Aus Deck entfernen"}
              </button>
              </>
            );
          }}
        />
      )}

      {(() => {
        const group = suggestView && suggestGroups.find((g) => g.category === suggestView.category);
        if (!suggestView || !group || !group.cards[suggestView.index]) return null;
        return (
          <CardViewer
            cards={group.cards.map((c) => ({ key: c.id, name: c.name, image_url: c.imageUrl, price_eur: c.eur }))}
            index={suggestView.index}
            onIndexChange={(index) => {
              setSuggestMsg(null);
              setSuggestView({ category: group.category, index });
            }}
            onClose={() => setSuggestView(null)}
            info={(vc) => {
              const c = group.cards.find((x) => x.id === vc.key);
              if (!c) return null;
              return (
                <div className="space-y-1 text-sm">
                  {suggestMsg && (
                    <p
                      className={`rounded-lg px-3 py-2 ${
                        suggestMsg.type === "success"
                          ? "bg-emerald-500/15 text-emerald-300"
                          : suggestMsg.type === "error"
                            ? "bg-red-500/15 text-red-300"
                            : "bg-sky-500/15 text-sky-300"
                      }`}
                      aria-live="polite"
                    >
                      {suggestMsg.text}
                    </p>
                  )}
                  <p className="text-indigo-300">Vorschlag: mehr {group.label}</p>
                  {c.ownedQuantity > 0 ? (
                    <p className="text-emerald-400">In deiner Sammlung ×{c.ownedQuantity}</p>
                  ) : (
                    <p className="text-zinc-500">Nicht in deiner Sammlung – landet auf der Wunschliste</p>
                  )}
                  {c.usedInDecks.length > 0 && <p className="text-zinc-400">In Decks: {c.usedInDecks.join(", ")}</p>}
                  {c.friendsOwning.length > 0 && (
                    <p className="text-sky-400">👥 {c.friendsOwning.map((f) => f.friendEmail.split("@")[0]).join(", ")}</p>
                  )}
                </div>
              );
            }}
            actions={(vc) => (
              <button onClick={() => void addSuggestion(vc.name, group.category === "side")} className={viewerButton.primary}>
                + Hinzufügen
              </button>
            )}
          />
        );
      })()}
      {printFor && (
        <PrintPicker
          name={printFor.name}
          currentId={printFor.scryfall_id}
          busy={printBusy}
          error={printError}
          onPick={(p) => void changeDeckPrint(printFor, { toScryfallId: p.id })}
          onClose={() => !printBusy && setPrintFor(null)}
        />
      )}
    </main>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="bg-white/5 rounded-xl py-2">
      <p className="text-lg font-semibold">{value}</p>
      <p className="text-zinc-500 text-xs">{label}</p>
    </div>
  );
}

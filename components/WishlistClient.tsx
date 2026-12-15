"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BulkRemove } from "@/components/BulkRemove";
import { statusFor, wishlistTradeStatus, type DeclinedItem, type TradeRow, type WishTradeStatus } from "@/lib/wishlistTradeStatus";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { formatEur } from "@/lib/format";
import { CardViewer, viewerButton } from "@/components/ui/CardViewer";
import { DeckChips, DeckMark, usesShort } from "@/components/ui/DeckMark";
import { SimilarCards } from "@/components/SimilarCards";
import { similarFor, useSimilarCards } from "@/lib/useSimilarCards";
import type { DeckUse } from "@/lib/deckUsage";
import { cardKey } from "@/lib/wishlistMatch";
import { ImportForm } from "@/components/ImportForm";
import { SelectionBar } from "@/components/ui/SelectionBar";
import { toggle, toggleAll } from "@/lib/selection";
import type { Folder } from "@/lib/types";
import { FolderBar } from "@/components/FolderBar";
import { WishlistExport } from "@/components/WishlistExport";
import { FolderPicker } from "@/components/ui/FolderPicker";
import { ALL, UNSORTED, folderStats, inFolder, wishlistMeasure, withFolder, type FolderFilter } from "@/lib/folders";
import { deleteFolder, promptCreateFolder, renameFolder } from "@/lib/folderApi";
import { Filters } from "@/components/Filters";
import { DEFAULT_FILTERS, filterAndSortCards, setCodes, type FilterState } from "@/lib/cardFilters";
import { groupCards } from "@/lib/collectionGroups";
import { CardViewToggle, useCardView } from "@/components/ui/CardView";
import { ManaCost, RarityDot } from "@/components/ui/Mana";
import { filterByFriend, friendCounts, friendLabel, type FriendFilter } from "@/lib/wishlistFilter";
import { TradeComposer } from "@/components/TradeComposer";
import { createClient } from "@/lib/supabase/client";
import { assignToFriends, basketFromFriendCopies } from "@/lib/wishlistTrade";
import { loadDrafts, saveDrafts, withDraft, basketCount, basketValue, type Basket, type BasketCard } from "@/lib/tradeBasket";
import { haptic } from "@/lib/haptics";
import { showError } from "@/lib/dialogs";

type WishItem = {
  id: string;
  name: string;
  image_url: string | null;
  price_eur: number | null;
  /** Ordner, in denen die Karte steht (gemeinsam mit der Sammlung) */
  folder_ids?: string[];
  // aus dem Katalog ergänzt (app/wishlist/page.tsx) – für Filter, Sortierung, Gruppen
  created_at?: string | null;
  name_de?: string | null;
  set_code: string | null;
  collector_number?: string | null;
  rarity: string | null;
  type_line: string | null;
  colors: string[] | null;
  color_identity?: string[] | null;
  cmc: number | null;
  mana_cost?: string | null;
  oracle_text?: string | null;
  foil: boolean;
  price_eur_foil: number | null;
  quantity: number;
};

export function WishlistClient({
  items: initialItems,
  ownership,
  initialFolders = [],
  myDeckUses = {},
  friendDeckUses = {},
}: {
  items: WishItem[];
  ownership: Record<string, string[]>;
  initialFolders?: Folder[];
  /** Für welche eigenen Decks/Testdecks ist die Karte gedacht (nach cardKey) */
  myDeckUses?: Record<string, DeckUse[]>;
  /** Bei welchen Freunden steckt die Karte im Deck (cardKey → E-Mail → Decks) */
  friendDeckUses?: Record<string, Record<string, DeckUse[]>>;
}) {
  const myUses = (name: string) => myDeckUses[cardKey(name)] ?? [];
  // Decks der Freunde, in denen die Karte steckt (alle besitzenden Freunde zusammen)
  const friendUses = (name: string) => Object.values(friendDeckUses[cardKey(name)] ?? {}).flat();
  const router = useRouter();
  // lokal, damit Ordner-Zuordnungen sofort sichtbar sind
  const [allItems, setAllItems] = useState<WishItem[]>(initialItems);
  useEffect(() => setAllItems(initialItems), [initialItems]);

  // Trade-Status je Karte: offen angefragt / vom Freund abgelehnt
  const [tradeStatus, setTradeStatus] = useState<Map<string, WishTradeStatus>>(new Map());
  useEffect(() => {
    const sb = createClient();
    void Promise.all([sb.rpc("my_trades"), sb.from("trade_declined_items").select("trade_id, name, from_user_id")]).then(([t, d]) =>
      setTradeStatus(wishlistTradeStatus((t.data ?? []) as TradeRow[], (d.data ?? []) as DeclinedItem[])),
    );
  }, []);

  // Ordner (dieselben wie in der Sammlung); Auswahl wird im Browser gemerkt
  const folders = initialFolders;
  const [folder, setFolder] = useState<FolderFilter>(ALL);
  const [folderBusy, setFolderBusy] = useState(false);
  const [folderIds, setFolderIds] = useState<string[] | null>(null);
  const foldersDirty = useRef(false);
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("wishlist-folder");
      if (saved) setFolder(saved);
    } catch {
      // Speicher gesperrt
    }
  }, []);
  useEffect(() => {
    if (folder !== ALL && folder !== UNSORTED && !folders.some((f) => f.id === folder)) setFolder(ALL);
  }, [folder, folders]);
  function selectFolder(f: FolderFilter) {
    setFolder(f);
    try {
      window.localStorage.setItem("wishlist-folder", f);
    } catch {
      // ignorieren
    }
  }
  const stats = useMemo(() => folderStats(allItems, wishlistMeasure), [allItems]);
  const inThisFolder = useMemo(() => inFolder(allItems, folder), [allItems, folder]);
  // Filter "Hat ein Freund": Zahlen beziehen sich auf den gewählten Ordner
  const [friendFilter, setFriendFilter] = useState<FriendFilter>(null);
  const friends = useMemo(() => friendCounts(inThisFolder, ownership), [inThisFolder, ownership]);
  // Ist der gewählte Freund im aktuellen Ordner nicht (mehr) dabei, gilt "irgendein Freund"
  const activeFriend = friendFilter && friendFilter !== "any" && !friends.friends.some((f) => f.email === friendFilter) ? "any" : friendFilter;
  const friendItems = useMemo(() => filterByFriend(inThisFolder, ownership, activeFriend), [inThisFolder, ownership, activeFriend]);

  // Filter wie in der Sammlung (im Browser gemerkt, ohne Suchtext)
  const [filters, setFilters] = useState<FilterState>(DEFAULT_FILTERS);
  const [filtersLoaded, setFiltersLoaded] = useState(false);
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("wishlist-filters");
      if (saved) setFilters({ ...DEFAULT_FILTERS, ...(JSON.parse(saved) as Partial<FilterState>), search: "" });
    } catch {
      // Speicher gesperrt oder kaputt: Standard behalten.
    }
    setFiltersLoaded(true);
  }, []);
  useEffect(() => {
    if (!filtersLoaded) return;
    try {
      window.localStorage.setItem("wishlist-filters", JSON.stringify({ ...filters, search: "" }));
    } catch {
      // ignorieren
    }
  }, [filters, filtersLoaded]);
  const sets = useMemo(() => setCodes(inThisFolder), [inThisFolder]);
  const filtered = useMemo(() => filterAndSortCards(friendItems, filters), [friendItems, filters]);
  const facetCount = useCallback((s: FilterState) => filterAndSortCards(friendItems, s).length, [friendItems]);
  // Reihenfolge wie angezeigt (inkl. Gruppen) – zum Blättern im Kartendetail
  const groups = useMemo(() => groupCards(filtered, filters.group), [filtered, filters.group]);
  const items = useMemo(() => groups.flatMap((g) => g.cards), [groups]);
  const [view, setView] = useCardView(true);
  // Trade vorschlagen: gilt für den gewählten Freund (oder den einzigen, der etwas hat)
  const tradeFriend =
    activeFriend && activeFriend !== "any" ? activeFriend : activeFriend === "any" && friends.friends.length === 1 ? friends.friends[0].email : null;
  // Vorbereitete Trades – je Freund einer (aus einer Auswahl über mehrere Freunde entstehen mehrere)
  type PreparedTrade = { partner: { id: string; name: string }; basket: Basket };
  const [trades, setTrades] = useState<PreparedTrade[]>([]);
  const [composerFor, setComposerFor] = useState<string | null>(null);
  const [tradeBusy, setTradeBusy] = useState(false);
  const [tradeMsg, setTradeMsg] = useState<string | null>(null);
  const composerTrade = trades.find((t) => t.partner.id === composerFor) ?? null;
  const openTrades = trades.filter((t) => t.basket.length > 0);

  // Korb ändern und als angefangenen Trade merken (erscheint unter „Trades“)
  function setTradeBasket(t: PreparedTrade, basket: Basket) {
    setTrades((all) => all.map((x) => (x.partner.id === t.partner.id ? { ...x, basket } : x)));
    saveDrafts(withDraft(loadDrafts(), t.partner.id, t.partner.name, basket, new Date().toISOString()));
  }

  /**
   * Trade(s) für Wunschkarten vorbereiten. Jede Karte geht an einen Freund, der sie in
   * seiner freigegebenen Sammlung hat – möglichst wenige Trades. Mit `onlyFriend` nur an ihn.
   */
  async function startTrade(names: string[], onlyFriend?: string) {
    setTradeMsg(null);
    const wanted = Array.from(new Set(names));
    if (!wanted.length) return;
    setTradeBusy(true);
    try {
      const supabase = createClient();
      const { data } = await supabase.rpc("collections_shared_with_me");
      const sharing = new Map(((data ?? []) as Array<{ owner_id: string; owner_email: string }>).map((o) => [o.owner_email.toLowerCase(), o]));
      if (onlyFriend && !sharing.has(onlyFriend.toLowerCase())) {
        setTradeMsg(`${friendLabel(onlyFriend)} hat seine Sammlung nicht mit dir geteilt. Bitte ihn, sie unter „Freunde“ für dich freizugeben – dann kannst du ihm hier einen Trade vorschlagen.`);
        return;
      }
      // je Karte: Freunde, mit denen ein Trade möglich ist (freigegebene Sammlung)
      const candidates: Record<string, string[]> = {};
      const notSharing = new Set<string>();
      for (const n of wanted) {
        const emails = (ownership[n] ?? []).filter((e) => !onlyFriend || e === onlyFriend);
        candidates[n] = emails.filter((e) => sharing.has(e.toLowerCase()));
        for (const e of emails) if (!sharing.has(e.toLowerCase())) notSharing.add(friendLabel(e));
      }
      const { byFriend, unassigned } = assignToFriends(wanted, candidates);
      const without = [...unassigned];
      const prepared: PreparedTrade[] = [];
      for (const [email, cardNames] of byFriend) {
        const owner = sharing.get(email.toLowerCase())!;
        const rows: BasketCard[] = [];
        for (let i = 0; i < cardNames.length; i += 100) {
          const { data: part, error } = await (supabase
            .rpc("shared_collection", { p_owner: owner.owner_id })
            .select("id, name, image_url, foil, quantity, price_eur, price_eur_foil, set_code")
            .in("name", cardNames.slice(i, i + 100)) as unknown as PromiseLike<{ data: BasketCard[] | null; error: { message: string } | null }>);
          if (error) throw new Error(error.message);
          rows.push(...(part ?? []));
        }
        const { basket, missing } = basketFromFriendCopies(rows, cardNames);
        without.push(...missing);
        if (basket.length) prepared.push({ partner: { id: owner.owner_id, name: friendLabel(email) }, basket });
      }

      if (without.length) {
        const why = notSharing.size
          ? ` – ${Array.from(notSharing).join(", ")} ${notSharing.size === 1 ? "hat" : "haben"} die Sammlung nicht für dich freigegeben`
          : "";
        setTradeMsg(`${prepared.length ? "Ohne Trade" : "Kein Trade möglich"}: ${without.join(", ")}${why}.`);
      }
      if (!prepared.length) return;

      // Zu bereits angefangenen Trades mit demselben Freund hinzufügen (auch aus „Geteilt“)
      const drafts = loadDrafts();
      const merged = prepared.map((p) => {
        const before = trades.find((t) => t.partner.id === p.partner.id)?.basket ?? drafts[p.partner.id]?.basket ?? [];
        const basket = [...before, ...p.basket.filter((b) => !before.some((x) => x.card.id === b.card.id))];
        saveDrafts(withDraft(loadDrafts(), p.partner.id, p.partner.name, basket, new Date().toISOString()));
        return { ...p, basket };
      });
      setTrades((all) => [...all.filter((t) => !merged.some((m) => m.partner.id === t.partner.id)), ...merged]);
      setSelectMode(false);
      setSelected(new Set());
      // Nur ein Freund und alles dabei: Dialog gleich öffnen. Sonst zeigt die Leiste je
      // Freund einen Trade – und darüber, welche Karten nicht dabei sind.
      if (merged.length === 1 && !without.length) setComposerFor(merged[0].partner.id);
    } catch {
      setTradeMsg("Der Trade konnte nicht vorbereitet werden. Bitte versuche es erneut.");
    } finally {
      setTradeBusy(false);
    }
  }

  const activeFolder = folders.find((f) => f.id === folder);
  const folderNames = (it: WishItem) =>
    folders
      .filter((f) => it.folder_ids?.includes(f.id))
      .map((f) => f.name)
      .join(", ");

  async function handleCreateFolder() {
    setFolderBusy(true);
    const r = await promptCreateFolder();
    setFolderBusy(false);
    if (!r) return;
    if (r.error || !r.folder) {
      showError(r.error ?? "Ordner konnte nicht angelegt werden");
      return;
    }
    selectFolder(r.folder.id);
    router.refresh();
  }
  async function handleRenameFolder(f: Folder) {
    setFolderBusy(true);
    const err = await renameFolder(f);
    setFolderBusy(false);
    if (err) showError(err);
    router.refresh();
  }
  async function handleDeleteFolder(f: Folder) {
    setFolderBusy(true);
    const r = await deleteFolder(f, stats.get(f.id)?.entries ?? 0);
    setFolderBusy(false);
    if (r === "cancelled") return;
    if (r) {
      showError(r);
      return;
    }
    selectFolder(ALL);
    router.refresh();
  }
  const [viewIndex, setViewIndex] = useState<number | null>(null);
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  // Auswahl gilt zuerst; sonst alle Karten der Liste, die der Freund hat
  const tradeNames = tradeFriend
    ? (selectMode && selected.size ? items.filter((i) => selected.has(i.id)) : items)
        .filter((i) => ownership[i.name]?.includes(tradeFriend))
        .map((i) => i.name)
    : [];
  const [removing, setRemoving] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);

  const total = items.reduce((s, i) => s + (i.price_eur ?? 0), 0);
  const atFriends = items.filter((i) => ownership[i.name]?.length).length;

  async function remove(id: string) {
    await fetch("/api/wishlist", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    router.refresh();
  }

  async function removeSelected() {
    setRemoving(true);
    const res = await fetch("/api/wishlist", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids: [...selected] }),
    }).catch(() => null);
    setRemoving(false);
    if (!res?.ok) {
      haptic("error");
      showError("Entfernen fehlgeschlagen – bitte erneut versuchen.");
      return;
    }
    haptic("tap");
    setSelected(new Set());
    setSelectMode(false);
    router.refresh();
  }

  const onTile = (item: WishItem) =>
    selectMode ? setSelected((sel) => toggle(sel, item.id)) : setViewIndex(items.indexOf(item));
  const friendNames = (item: WishItem) => (ownership[item.name] ?? []).map((e) => e.split("@")[0]);
  // Ersatz aus der eigenen Sammlung (lib/similarCards.ts)
  const similar = useSimilarCards();

  // Darstellung wie CardGrid: Liste, Bilder mit Infozeile oder nur Bilder
  const renderItems = (list: WishItem[]) =>
    view === "list" ? (
      <ul className="surface divide-y divide-white/5 overflow-hidden">
        {list.map((item) => {
          const isSelected = selected.has(item.id);
          const st = statusFor(tradeStatus, item.name);
          const owners = friendNames(item);
          return (
            <li key={item.id}>
              <button
                onClick={() => onTile(item)}
                aria-label={selectMode ? `${item.name} ${isSelected ? "abwählen" : "auswählen"}` : `${item.name} ansehen`}
                aria-pressed={selectMode ? isSelected : undefined}
                className={`w-full flex items-center gap-3 px-3 py-2 text-left transition ${isSelected ? "bg-indigo-500/15" : "hover:bg-white/5"}`}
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
                  {item.image_url && <Image src={item.image_url} alt="" width={40} height={56} className="w-full h-full object-cover" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate font-medium text-sm">{item.name}</span>
                    <ManaCost cost={item.mana_cost ?? null} size="xs" />
                  </span>
                  <span className="flex items-center gap-1.5 text-xs text-zinc-500 mt-0.5 min-w-0">
                    <RarityDot rarity={item.rarity} />
                    <span className="uppercase shrink-0">{item.set_code}</span>
                    {owners.length > 0 && <span className="text-emerald-400 truncate">· ✓ {owners.join(", ")}</span>}
                    {friendUses(item.name).length > 0 && <DeckMark uses={friendUses(item.name)} prefix="Bei Freunden in" friend />}
                    {myUses(item.name).length > 0 && (
                      <span className={`${myUses(item.name).every((u) => u.test) ? "text-amber-300" : "text-indigo-300"} truncate`}>· für {usesShort(myUses(item.name))}</span>
                    )}
                    {similarFor(similar, item.name).length > 0 && (
                      <span className="text-sky-300 truncate">· {similarFor(similar, item.name).length} ähnliche bei dir</span>
                    )}
                    {st?.requested.length ? <span className="text-amber-300 shrink-0">· ⇄ angefragt</span> : null}
                    {st?.declined.length ? <span className="text-rose-300 shrink-0">· ✕ abgelehnt</span> : null}
                  </span>
                </span>
                <span className="shrink-0 text-sm font-medium tabular-nums text-emerald-400">{item.price_eur != null ? formatEur(item.price_eur) : "–"}</span>
              </button>
            </li>
          );
        })}
      </ul>
    ) : (
      <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7 gap-2 sm:gap-3">
        {list.map((item) => {
          const isSelected = selected.has(item.id);
          const st = statusFor(tradeStatus, item.name);
          const owners = friendNames(item);
          return (
            <button
              key={item.id}
              onClick={() => onTile(item)}
              aria-label={selectMode ? `${item.name} ${isSelected ? "abwählen" : "auswählen"}` : `${item.name} ansehen`}
              aria-pressed={selectMode ? isSelected : undefined}
              className={`group relative text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 rounded-[10px] ${isSelected ? "ring-2 ring-indigo-400" : ""}`}
            >
              <span className="relative block rounded-[4.75%/3.5%] overflow-hidden bg-zinc-900 shadow-md shadow-black/40">
                {item.image_url ? (
                  <Image src={item.image_url} alt={item.name} width={244} height={340} className="w-full h-auto" />
                ) : (
                  <span className="aspect-[244/340] flex items-center justify-center text-zinc-600 text-sm p-2 text-center">{item.name}</span>
                )}
                {/* Marken wie in der Sammlung: unten links Freunde, oben rechts Trade-Status */}
                {(owners.length > 0 || myUses(item.name).length > 0) && (
                  <span className="absolute bottom-1.5 left-1.5 right-1.5 flex flex-wrap items-center gap-1">
                    <DeckMark uses={myUses(item.name)} prefix="Für" />
                    <DeckMark uses={friendUses(item.name)} prefix="Bei Freunden in" friend />
                    {owners.length > 0 && (
                      <span
                        className="min-w-0 max-w-full truncate rounded-md bg-emerald-600/90 px-1 py-0.5 text-[10px] font-semibold text-white ring-1 ring-white/20"
                        title={`${owners.join(", ")} hat sie`}
                      >
                        ✓ {owners.length === 1 ? owners[0] : `${owners.length} Freunde`}
                      </span>
                    )}
                  </span>
                )}
                {(st?.requested.length || st?.declined.length) ? (
                  <span className="absolute top-1.5 right-1.5 flex gap-1">
                    {st?.requested.length ? (
                      <span className="grid place-items-center w-5 h-5 rounded-full bg-amber-400 text-[11px] font-bold text-black" title={`Angefragt bei ${st.requested.join(", ")}`}>⇄</span>
                    ) : null}
                    {st?.declined.length ? (
                      <span className="grid place-items-center w-5 h-5 rounded-full bg-rose-500 text-[11px] font-bold text-white" title={`Abgelehnt von ${st.declined.map((d) => d.who).join(", ")}`}>✕</span>
                    ) : null}
                  </span>
                ) : null}
              </span>
              {selectMode && (
                <span
                  aria-hidden="true"
                  className={`absolute top-1.5 left-1.5 w-6 h-6 rounded-full border-2 flex items-center justify-center text-xs font-bold ${
                    isSelected ? "bg-indigo-500 border-indigo-300 text-white" : "bg-black/50 border-zinc-400 text-transparent"
                  }`}
                >
                  ✓
                </span>
              )}
              {view === "details" && (
                <span className="flex items-center justify-between gap-1 px-0.5 pt-1.5 text-[11px]">
                  <span className={`tabular-nums font-medium ${item.price_eur == null ? "text-zinc-500" : "text-emerald-400"}`}>
                    {item.price_eur != null ? formatEur(item.price_eur) : "–"}
                  </span>
                  <span className="uppercase truncate text-zinc-500">{item.set_code}</span>
                </span>
              )}
            </button>
          );
        })}
      </div>
    );

  return (
    <main className="page max-w-7xl space-y-4">
      {/* Kopfbereich wie in der Sammlung: Wert groß, Kennzahlen darunter */}
      <header className="relative isolate overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-fuchsia-500/20 via-zinc-900/80 to-indigo-500/15 p-5 shadow-card">
        <span className="pointer-events-none absolute -z-10 -right-16 -top-20 h-56 w-56 rounded-full bg-fuchsia-500/20 blur-3xl" aria-hidden />
        <span className="pointer-events-none absolute -z-10 -left-10 -bottom-24 h-48 w-48 rounded-full bg-indigo-500/15 blur-3xl" aria-hidden />
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-xs font-semibold uppercase tracking-[0.12em] text-fuchsia-200/80 truncate">
              Wunschliste
              {folder !== ALL && <span className="text-zinc-300"> · {activeFolder?.name ?? "Ohne Ordner"}</span>}
            </h1>
            <p className="mt-1 text-[2.4rem] leading-none sm:text-5xl font-bold tracking-tight tabular-nums text-gradient">{formatEur(total)}</p>
            <p className="text-xs text-zinc-500 mt-1.5">{items.length !== inThisFolder.length ? "Wert der gefilterten Karten" : "Karten, die du noch suchst"}</p>
          </div>
          {allItems.length > 0 && (
            <button
              type="button"
              onClick={() => setExportOpen(true)}
              title="Exportieren"
              aria-label="Wunschliste exportieren"
              className="shrink-0 grid place-items-center w-10 h-10 rounded-full bg-white/10 hover:bg-white/15 transition"
            >
              <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />
              </svg>
            </button>
          )}
        </div>
        <dl className="mt-4 grid grid-cols-3 gap-2 text-center sm:max-w-md">
          <Stat label="Karten" value={items.length === inThisFolder.length ? `${inThisFolder.length}` : `${items.length}/${inThisFolder.length}`} />
          <Stat label="Bei Freunden" value={`${atFriends}`} />
          <Stat label="Sets" value={`${sets.length}`} />
        </dl>
      </header>

      {(folders.length > 0 || allItems.length > 0) && (
        <FolderBar
          folders={folders}
          stats={stats}
          active={folder}
          onSelect={selectFolder}
          onCreate={() => void handleCreateFolder()}
          onRename={(f) => void handleRenameFolder(f)}
          onDelete={(f) => void handleDeleteFolder(f)}
          busy={folderBusy}
        />
      )}

      <ImportForm
        target="wishlist"
        defaultOpen={allItems.length === 0}
        folders={folders}
        defaultFolderId={folder !== ALL && folder !== UNSORTED ? folder : null}
        onFoldersChanged={() => router.refresh()}
      />
      {allItems.length > 0 && <BulkRemove kind="wishlist" items={allItems} />}
      {exportOpen && <WishlistExport items={allItems} folders={folders} onClose={() => setExportOpen(false)} />}

      {allItems.length > 0 && (
        <div className="space-y-2">
          <Filters
            state={filters}
            onChange={setFilters}
            sets={sets}
            count={{ shown: items.length, total: inThisFolder.length }}
            facetCount={facetCount}
            advanced
            savedScope="wishlist"
            folders={folders}
            extraChips={
              friends.any > 0 || friendFilter ? (
                <button
                  type="button"
                  onClick={() => setFriendFilter((f) => (f ? null : "any"))}
                  aria-pressed={!!activeFriend}
                  className={`hit relative shrink-0 inline-flex items-center gap-1.5 rounded-full border px-3 h-8 text-xs font-medium transition ${
                    activeFriend ? "bg-indigo-500/20 border-indigo-400/60 text-white" : "bg-white/5 border-white/10 text-zinc-300 hover:border-white/20"
                  }`}
                  title="Nur Karten, die ein Freund hat"
                >
                  👥 Freund hat sie ({friends.any})
                </button>
              ) : null
            }
          />
          {activeFriend && (friends.friends.length > 1 || (tradeFriend && tradeNames.length > 0)) && (
            <div className="flex flex-wrap items-center gap-2" aria-label="Freund wählen">
              {friends.friends.length > 1 &&
                friends.friends.map((f) => (
                  <button
                    key={f.email}
                    onClick={() => setFriendFilter(activeFriend === f.email ? "any" : f.email)}
                    aria-pressed={activeFriend === f.email}
                    className={`chip h-8 text-xs shrink-0 ${activeFriend === f.email ? "chip-active" : ""}`}
                  >
                    {f.label} ({f.count})
                  </button>
                ))}
              {tradeFriend && tradeNames.length > 0 && (
                <button onClick={() => void startTrade(tradeNames, tradeFriend)} disabled={tradeBusy} className="hit relative btn-primary h-8 px-3 text-xs shrink-0 ml-auto">
                  {tradeBusy ? "Lade …" : `🔁 Trade mit ${friendLabel(tradeFriend)} (${tradeNames.length})`}
                </button>
              )}
            </div>
          )}
          {activeFriend === "any" && friends.friends.length > 1 && (
            <p className="text-xs text-zinc-500">Wähle einen Freund, um ihm einen Trade für diese Karten vorzuschlagen.</p>
          )}
        </div>
      )}

      {items.length === 0 ? (
        <p className="text-zinc-500 text-center py-12">
          {allItems.length === 0
            ? "Deine Wunschliste ist leer."
            : activeFriend
              ? "Keiner deiner Freunde hat eine Karte aus dieser Auswahl."
              : inThisFolder.length === 0
                ? "In diesem Ordner ist noch keine Wunschkarte."
                : "Keine Karte passt zu den Filtern."}
        </p>
      ) : (
        <>
          {/* Werkzeugleiste wie in der Sammlung: Auswahl + Ansicht */}
          <div className="flex items-center justify-end gap-2 min-h-[32px]">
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
            <CardViewToggle mode={view} onChange={setView} allowList />
          </div>
          {groups.length === 1 && filters.group === "none" ? (
            renderItems(groups[0].cards)
          ) : (
            <div className="space-y-6">
              {groups.map((g) => (
                <section key={g.key} aria-label={g.label}>
                  <h3 className="flex items-baseline justify-between gap-3 mb-2 px-0.5">
                    <span className="text-sm font-semibold text-zinc-200">
                      {g.label} <span className="ml-1 text-xs font-normal text-zinc-500 tabular-nums">{g.count}</span>
                    </span>
                    <span className="text-xs tabular-nums text-emerald-400">{formatEur(g.value)}</span>
                  </h3>
                  {renderItems(g.cards)}
                </section>
              ))}
            </div>
          )}
        </>
      )}
      {viewIndex != null && items[viewIndex] && (
        <CardViewer
          cards={items.map((i) => ({ key: i.id, name: i.name, image_url: i.image_url, price_eur: i.price_eur }))}
          index={viewIndex}
          onIndexChange={setViewIndex}
          keyboardDisabled={!!folderIds}
          onClose={() => setViewIndex(null)}
          info={(c) => {
            const owners = ownership[c.name];
            const st = statusFor(tradeStatus, c.name);
            const fmt = (at: string | null) => (at ? ` am ${new Date(at).toLocaleDateString("de-DE")}` : "");
            return (
              <>
                {owners?.length ? <p className="text-sm text-emerald-400">✅ {owners.map((e) => e.split("@")[0]).join(", ")} hat sie</p> : null}
                {(owners ?? []).map((e) => {
                  const busy = friendDeckUses[cardKey(c.name)]?.[e];
                  return busy?.length ? (
                    <div key={`busy-${e}`} className="w-full rounded-xl bg-rose-500/10 border border-rose-400/20 px-3 py-2.5 space-y-1.5">
                      <p className="text-sm text-rose-200">Bei {e.split("@")[0]} im Deck verbaut – ein Trade ist eher schwierig</p>
                      <DeckChips uses={busy} />
                    </div>
                  ) : null;
                })}
                {myUses(c.name).length ? (
                  <div className="w-full rounded-xl bg-indigo-500/10 border border-indigo-400/20 px-3 py-2.5 space-y-1.5">
                    <p className="text-sm text-indigo-200">Für deine Decks</p>
                    <DeckChips uses={myUses(c.name)} link />
                  </div>
                ) : null}
                {st?.requested.length ? <p className="text-sm text-amber-300">⇄ Per Trade angefragt bei {st.requested.join(", ")}</p> : null}
                {st?.declined.map((d) => (
                  <p key={d.who} className="text-sm text-rose-300">✕ Trade-Anfrage von {d.who} abgelehnt{fmt(d.at)}</p>
                ))}
                <SimilarCards wishName={c.name} />
              </>
            );
          }}
          actions={(c) => {
            const it = allItems.find((i) => i.id === c.key);
            return (
              <>
                {(ownership[c.name] ?? []).map((email) => (
                  <button
                    key={email}
                    onClick={() => {
                      setViewIndex(null);
                      void startTrade([c.name], email);
                    }}
                    disabled={tradeBusy}
                    className={viewerButton.primary}
                  >
                    🔁 Trade mit {friendLabel(email)}
                  </button>
                ))}
                <button onClick={() => setFolderIds([c.key])} className={viewerButton.secondary}>
                  📁 {(it && folderNames(it)) || "Ordner"}
                </button>
                <button
                  onClick={() => {
                    setViewIndex(null);
                    void remove(c.key);
                  }}
                  className={viewerButton.danger}
                >
                  Von der Wunschliste entfernen
                </button>
              </>
            );
          }}
        />
      )}
      {/* Vorbereitete Trades: je Freund ein eigener, einzeln abschicken */}
      {(tradeMsg || openTrades.length > 0) && !composerTrade && !selectMode && !folderIds && viewIndex == null && (
        <div className="fixed inset-x-3 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] lg:bottom-4 z-40 mx-auto max-w-md space-y-2 animate-[sheet_280ms_cubic-bezier(.2,.8,.2,1)]">
          {tradeMsg && (
            <div className="flex items-start gap-2 rounded-2xl bg-zinc-900/95 backdrop-blur ring-1 ring-inset ring-amber-400/30 px-3 py-2 text-sm text-amber-200 shadow-lg" role="status">
              <span className="flex-1">{tradeMsg}</span>
              <button onClick={() => setTradeMsg(null)} aria-label="Hinweis schließen" className="shrink-0 text-amber-200/80 hover:text-white">
                ✕
              </button>
            </div>
          )}
          {openTrades.length > 0 && (
            <div className="rounded-2xl bg-zinc-900/95 backdrop-blur ring-1 ring-inset ring-white/15 shadow-glow p-2 space-y-1.5">
              {openTrades.length > 1 && (
                <p className="px-2 pt-1 text-xs text-zinc-300">🔁 Auf {openTrades.length} Trades verteilt – je Freund einzeln abschicken</p>
              )}
              {openTrades.map((t) => (
                <button
                  key={t.partner.id}
                  onClick={() => setComposerFor(t.partner.id)}
                  className="press w-full flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-fuchsia-600 px-3 py-2.5 text-left ring-1 ring-inset ring-white/20"
                >
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold">
                    {openTrades.length === 1 ? `🔁 Trade mit ${t.partner.name}` : t.partner.name}
                  </span>
                  <span className="text-xs text-white/85 tabular-nums whitespace-nowrap">
                    {basketCount(t.basket)} {basketCount(t.basket) === 1 ? "Karte" : "Karten"} · {formatEur(basketValue(t.basket))}
                  </span>
                  <span className="text-sm font-semibold">›</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {composerTrade && (
        <TradeComposer
          partner={composerTrade.partner}
          receive={composerTrade.basket}
          onReceiveChange={(b) => setTradeBasket(composerTrade, b)}
          onClose={() => setComposerFor(null)}
          onSent={() => setTradeBasket(composerTrade, [])}
        />
      )}
      {selectMode && (
        <>
          <div className="h-36" aria-hidden />
          <SelectionBar
            count={selected.size}
            total={items.length}
            onToggleAll={() => setSelected((sel) => toggleAll(sel, items.map((i) => i.id)))}
            onCancel={() => {
              setSelectMode(false);
              setSelected(new Set());
            }}
            onConfirm={() => void removeSelected()}
            actionLabel="Entfernen"
            confirmText="{n} Karten von der Wunschliste entfernen?"
            busy={removing}
            secondary={[
              { label: "Ordner", onClick: () => setFolderIds([...selected]) },
              { label: tradeBusy ? "…" : "🔁 Trade", onClick: () => void startTrade(items.filter((i) => selected.has(i.id)).map((i) => i.name)) },
            ]}
          />
        </>
      )}
      {folderIds && (
        <FolderPicker
          kind="wishlist"
          folders={folders}
          items={allItems.filter((i) => folderIds.includes(i.id))}
          onChanged={(folderId, ids, add) => {
            setAllItems((prev) => withFolder(prev, new Set(ids), folderId, add));
            // erst beim Schließen neu laden (sonst schließt sich das Fenster)
            foldersDirty.current = true;
          }}
          onFolderCreated={() => {
            foldersDirty.current = true;
          }}
          onClose={() => {
            if (foldersDirty.current) {
              foldersDirty.current = false;
              router.refresh();
            }
            if (selectMode) {
              setSelectMode(false);
              setSelected(new Set());
            }
            setFolderIds(null);
          }}
        />
      )}
    </main>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-black/25 px-2 py-2">
      <dd className="text-base font-semibold tabular-nums">{value}</dd>
      <dt className="text-xs text-zinc-400">{label}</dt>
    </div>
  );
}

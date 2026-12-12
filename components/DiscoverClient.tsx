"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import Image from "next/image";
import { formatEur } from "@/lib/format";
import { PageHeader } from "@/components/ui/PageHeader";
import { ColorIdentity } from "@/components/ui/Mana";
import { TradeComposer } from "@/components/TradeComposer";
import { addToBasket, type Basket } from "@/lib/tradeBasket";
import type { DeckHealth, FriendCopy, Swap, SwapIn, SwapOut } from "@/lib/deckDoctor";
import { ROLE_LABEL, type CardRole } from "@/lib/cardRoles";
import { edhrecSlug } from "@/lib/edhrec";
import { SwipeSheet } from "@/components/ui/SwipeSheet";
import { CardViewer, viewerButton, type ViewerCard } from "@/components/ui/CardViewer";
import { EDHREC_LIST, explainIn, explainOut } from "@/lib/swapExplain";
import { cardmarket, getJson, Hint, Loading, ScoreRing, SourceBadge, Thumb } from "@/components/discoverShared";

// Entdecken – entlang der Fragen, die Spieler wirklich haben:
// 1) Deck-Check: Wo hakt mein Deck, welcher Tausch lohnt sich?
// 2) Bei Freunden: Was haben meine Kumpels, das in meine Decks passt?
// 3) Synergien: Combos und ungenutzte Karten mit Potenzial in meiner Sammlung
// 4) Neues Deck: Welchen Commander kann ich aus meiner Sammlung bauen?
// Grundlage: EDHREC-Statistik, Scryfall-Kartenrollen, Commander Spellbook.

const TABS = [
  { key: "decks", label: "Deck-Check" },
  { key: "friends", label: "Bei Freunden" },
  { key: "synergies", label: "Synergien" },
  { key: "new", label: "Neues Deck" },
] as const;
type Tab = (typeof TABS)[number]["key"];
const TAB_KEY = "discover-tab";

const commanderHref = (name: string) => `/commanders/${encodeURIComponent(name)}`;
const pct = (x: number) => `${Math.round(x * 100)} %`;


type TradeState = { partner: { id: string; name: string }; basket: Basket } | null;

export function DiscoverClient() {
  const [tab, setTab] = useState<Tab>("decks");
  const [trade, setTrade] = useState<TradeState>(null);
  const [tradeOpen, setTradeOpen] = useState(false);

  useEffect(() => {
    try {
      const t = window.localStorage.getItem(TAB_KEY) as Tab | null;
      if (t && TABS.some((x) => x.key === t)) setTab(t);
    } catch {
      // Speicher gesperrt
    }
  }, []);
  const choose = (t: Tab) => {
    setTab(t);
    try {
      window.localStorage.setItem(TAB_KEY, t);
    } catch {
      // ignorieren
    }
  };

  // Karte eines Freundes in den Trade legen (Korb je Freund)
  const requestTrade = useCallback((copy: FriendCopy) => {
    setTrade((cur) => {
      const same = cur && cur.partner.id === copy.ownerId;
      const basket = addToBasket(same ? cur!.basket : [], [copy.card]);
      return { partner: { id: copy.ownerId, name: copy.ownerName }, basket };
    });
    setTradeOpen(true);
  }, []);

  return (
    <main className="page max-w-5xl">
      <PageHeader title="Entdecken" subtitle="Was dein Deck braucht, was deine Freunde haben, was in deiner Sammlung steckt" />
      <nav className="segmented" aria-label="Bereiche">
        {TABS.map((t) => (
          <button key={t.key} onClick={() => choose(t.key)} aria-current={tab === t.key ? "page" : undefined} className={`segment ${tab === t.key ? "segment-active" : ""}`}>
            {t.label}
          </button>
        ))}
      </nav>
      {tab === "decks" && <DeckCheck />}
      {tab === "friends" && <Friends onTrade={requestTrade} />}
      {tab === "synergies" && <Synergies onTrade={requestTrade} />}
      {tab === "new" && <NewDeck />}

      {trade && !tradeOpen && trade.basket.length > 0 && (
        <div className="fixed inset-x-3 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] lg:bottom-4 z-40 mx-auto max-w-md">
          <button onClick={() => setTradeOpen(true)} className="press w-full flex items-center gap-3 rounded-2xl bg-gradient-to-r from-indigo-500 to-fuchsia-600 px-4 py-3 text-left shadow-glow ring-1 ring-inset ring-white/20">
            <span aria-hidden>🔁</span>
            <span className="flex-1 text-sm font-semibold">Trade mit {trade.partner.name} · {trade.basket.length} {trade.basket.length === 1 ? "Karte" : "Karten"}</span>
            <span className="text-sm font-semibold">Weiter ›</span>
          </button>
        </div>
      )}
      {trade && tradeOpen && (
        <TradeComposer
          partner={trade.partner}
          receive={trade.basket}
          onReceiveChange={(b) => setTrade((t) => (t ? { ...t, basket: b } : t))}
          onClose={() => setTradeOpen(false)}
          onSent={() => setTrade((t) => (t ? { ...t, basket: [] } : t))}
        />
      )}
    </main>
  );
}

// ---------------------------------------------------------------------------
// 1) Deck-Check
// ---------------------------------------------------------------------------

type DeckSummary = {
  id: string;
  name: string;
  commander: string;
  image: string | null;
  identity: string[];
  health: DeckHealth;
  /** Gesamtnote (Gerüst + Stimmigkeit) */
  overall: number;
  /** die wichtigsten Schritte in Kurzform */
  steps: string[];
  label: { label: string; tone: "good" | "ok" | "bad" };
};

function DeckCheck() {
  const [decks, setDecks] = useState<DeckSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getJson<{ decks: DeckSummary[] }>("/api/discover/decks").then((r) => {
      setError(r.error);
      if (r.data) setDecks(r.data.decks);
    });
  }, []);

  if (error) return <p className="text-sm text-red-400">{error}</p>;
  if (!decks) return <Loading text="Prüfe deine Decks …" />;
  if (!decks.length)
    return (
      <Hint>
        Noch keine Decks. <Link href="/decks" className="text-indigo-300 underline">Lege ein Deck an</Link> – dann siehst du hier, wo es hakt und welche Tausche sich lohnen.
      </Hint>
    );

  return (
    <section className="space-y-3">
      <p className="pb-1 text-sm text-zinc-400">Klappe ein Deck auf für die wichtigsten Schritte und das Gerüst; der vollständige Check zeigt konkrete Tausche zum Übernehmen.</p>
      {decks.map((d) => (
        <DeckDetails
          key={d.id}
          deck={d}
          nameExtra={<ColorIdentity colors={d.identity} size="xs" />}
          badges={<ScoreRing score={d.overall} tone={d.label.tone} />}
        >
          <div className="space-y-3">
            <div>
              <SubHead>Nächste Schritte</SubHead>
              {d.steps.length ? (
                <ul className="mt-1 space-y-1 text-sm">
                  {d.steps.map((s) => (
                    <li key={s} className="flex gap-2">
                      <span className="text-indigo-300" aria-hidden>
                        •
                      </span>
                      <span className="min-w-0">{s}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-sm text-zinc-300">Grundgerüst passt – Feinschliff ansehen.</p>
              )}
            </div>
            <div>
              <SubHead>Gerüst</SubHead>
              <div className="mt-1 flex flex-wrap gap-1">
                {d.health.checks.map((c) => (
                  <span
                    key={c.key}
                    className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${c.ok ? "bg-emerald-500/15 text-emerald-200" : c.have < c.min ? "bg-red-500/15 text-red-200" : "bg-amber-500/15 text-amber-200"}`}
                  >
                    {c.label} {c.have}/{c.target}
                  </span>
                ))}
                <span className="rounded-full bg-white/[0.06] px-2 py-0.5 text-[11px] text-zinc-300">
                  {d.health.cards} Karten · Ø {d.health.avgCmc.toFixed(1).replace(".", ",")} Mana
                </span>
              </div>
            </div>
            <Link href={`/discover/deck/${d.id}`} className="btn-secondary flex w-full items-center justify-center gap-1 text-sm">
              Vollständigen Deck-Check öffnen ›
            </Link>
          </div>
        </DeckDetails>
      ))}
    </section>
  );
}

// ---------------------------------------------------------------------------
// 2) Bei Freunden
// ---------------------------------------------------------------------------

type FriendsData = {
  sharing: number;
  decks: Array<{
    deck: { id: string; name: string; commander: string; image: string | null };
    items: Array<{ name: string; inclusion: number; synergy: number; reason: string; friends: FriendCopy[] }>;
  }>;
};

function Friends({ onTrade }: { onTrade: (c: FriendCopy) => void }) {
  const [data, setData] = useState<FriendsData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [viewer, setViewer] = useState<{ deck: number; index: number } | null>(null);
  useEffect(() => {
    getJson<FriendsData>("/api/discover/friends").then((r) => {
      setError(r.error);
      setData(r.data);
    });
  }, []);

  if (error) return <p className="text-sm text-red-400">{error}</p>;
  if (!data) return <Loading text="Durchsuche die Sammlungen deiner Freunde …" />;
  if (!data.sharing)
    return (
      <Hint>
        Noch teilt kein Freund seine Sammlung mit dir. Unter <Link href="/friends" className="text-indigo-300 underline">Freunde</Link> kann jeder seine Sammlung freigeben – dann siehst du hier, welche ihrer Karten in deine Decks passen.
      </Hint>
    );
  if (!data.decks.length) return <Hint>Gerade hat keiner deiner Freunde Karten, die typisch für deine Decks sind.</Hint>;

  return (
    <section className="space-y-3">
      <p className="pb-1 text-sm text-zinc-400">Karten deiner Freunde, die andere Spieler mit deinen Commandern besonders oft spielen – ohne Karten, die du selbst frei hast.</p>
      {data.decks.map((g, gi) => (
        <DeckDetails key={g.deck.id} deck={g.deck} badges={<Badge tone="indigo">{g.items.length} {g.items.length === 1 ? "Karte" : "Karten"}</Badge>}>
          <ul className="grid gap-2 sm:grid-cols-2">
            {g.items.map((it, i) => (
              <li key={it.name} className="surface flex items-center gap-3 p-2.5 min-w-0">
                <button onClick={() => setViewer({ deck: gi, index: i })} aria-label={`${it.name} ansehen`} className="press flex shrink-0">
                  <Thumb src={it.friends[0]?.card.image_url} alt={it.name} />
                </button>
                <div className="min-w-0 flex-1">
                  <button onClick={() => setViewer({ deck: gi, index: i })} className="block w-full min-w-0 text-left">
                    <span className="block text-sm font-medium truncate">{it.name}</span>
                    <span className="block text-xs text-zinc-400 truncate">{it.reason}</span>
                  </button>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {Array.from(new Map(it.friends.map((f) => [f.ownerId, f])).values()).map((f) => (
                      <button key={f.ownerId} onClick={() => onTrade(f)} className="hit relative press rounded-full bg-indigo-500/20 text-indigo-200 px-2.5 py-0.5 text-[11px] font-medium ring-1 ring-inset ring-indigo-400/40">
                        {f.ownerName} · Trade
                      </button>
                    ))}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </DeckDetails>
      ))}
      {viewer && data.decks[viewer.deck] && (() => {
        const items = data.decks[viewer.deck].items;
        return (
          <CardViewer
            cards={items.map((it) => {
              const c = it.friends[0]?.card;
              return {
                key: it.name,
                name: it.name,
                image_url: c?.image_url ?? null,
                set_code: c?.set_code ?? null,
                price_eur: c?.price_eur ?? null,
                price_eur_foil: c?.price_eur_foil ?? null,
              };
            })}
            index={viewer.index}
            onIndexChange={(index) => setViewer({ deck: viewer.deck, index })}
            onClose={() => setViewer(null)}
            info={(card) => {
              const it = items.find((x) => x.name === card.key);
              return it ? <p className="text-sm text-zinc-400">{it.reason}</p> : null;
            }}
            actions={(card) => {
              const it = items.find((x) => x.name === card.key);
              if (!it) return null;
              return (
                <>
                  {Array.from(new Map(it.friends.map((f) => [f.ownerId, f])).values()).map((f) => (
                    <button
                      key={f.ownerId}
                      onClick={() => {
                        setViewer(null);
                        onTrade(f);
                      }}
                      className={viewerButton.primary}
                    >
                      Trade mit {f.ownerName}
                    </button>
                  ))}
                </>
              );
            }}
          />
        );
      })()}
    </section>
  );
}

// ---------------------------------------------------------------------------
// 3) Synergien
// ---------------------------------------------------------------------------

type SynCombo = {
  id?: string | null;
  cards: string[];
  produces: string[];
  missing: string | null;
  missingEur?: number | null;
  missingImage?: string | null;
  friends?: FriendCopy[];
};
type SynExtend = SynCombo & { inDeck: string[]; fromCollection: string[] };
type SynergyData = {
  poolSize: number;
  combosAvailable: boolean;
  combosFrom?: string | null;
  decks: Array<{
    deck: { id: string; name: string; commander: string; image: string | null };
    present: SynCombo[];
    extend: SynExtend[];
    cards: Array<{ name: string; inclusion: number; synergy: number; image: string | null; eur: number | null }>;
  }>;
  others: { complete: SynCombo[]; almost: SynCombo[] };
};

function DeckDetails({
  deck,
  badges,
  children,
  nameExtra,
}: {
  deck: { name: string; commander: string; image: string | null };
  badges: ReactNode;
  children: ReactNode;
  /** z. B. Farbidentität neben dem Namen */
  nameExtra?: ReactNode;
}) {
  return (
    <details className="group surface overflow-hidden open:border-indigo-400/30 open:bg-white/[0.03]">
      <summary className="press flex cursor-pointer list-none items-center gap-2 p-2.5 min-w-0 group-open:border-b group-open:border-white/[0.08] group-open:bg-white/[0.04] [&::-webkit-details-marker]:hidden">
        <Thumb src={deck.image} alt={deck.commander} w={24} />
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-2">
            <span className="truncate text-sm font-semibold">{deck.name}</span>
            {nameExtra}
          </span>
          <span className="block truncate text-xs text-zinc-500">{deck.commander}</span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-0.5">{badges}</span>
        <svg aria-hidden viewBox="0 0 20 20" className="h-4 w-4 shrink-0 text-zinc-400 transition-transform group-open:rotate-180">
          <path fill="currentColor" d="M5.23 7.21a.75.75 0 0 1 1.06.02L10 11.17l3.71-3.94a.75.75 0 1 1 1.08 1.04l-4.25 4.5a.75.75 0 0 1-1.08 0l-4.25-4.5a.75.75 0 0 1 .02-1.06z" />
        </svg>
      </summary>
      <div className="space-y-4 p-2.5 pt-3">{children}</div>
    </details>
  );
}

function Badge({ tone, children }: { tone: "indigo" | "emerald"; children: ReactNode }) {
  const cls = tone === "emerald" ? "bg-emerald-500/15 text-emerald-200" : "bg-indigo-500/20 text-indigo-200";
  return <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${cls}`}>{children}</span>;
}

/** Combo-Zeile; mit ID führt sie zur Detailseite (Anleitung, Deck, Streichkandidaten). */
function ComboLink({ id, deckId, children }: { id?: string | null; deckId?: string; children: ReactNode }) {
  return id ? (
    <Link href={`/discover/combo/${encodeURIComponent(id)}${deckId ? `?deck=${encodeURIComponent(deckId)}` : ""}`} className="press flex items-start gap-2">
      <span className="min-w-0 flex-1">{children}</span>
      <span className="text-zinc-500 text-lg leading-none" aria-hidden>
        ›
      </span>
    </Link>
  ) : (
    <div>{children}</div>
  );
}

function MissingChips({ c, onTrade }: { c: SynCombo; onTrade: (c: FriendCopy) => void }) {
  if (!c.missing) return null;
  return (
    <div className="mt-1 flex flex-wrap gap-1">
      {Array.from(new Map((c.friends ?? []).map((f) => [f.ownerId, f])).values()).map((f) => (
        <button key={f.ownerId} onClick={() => onTrade(f)} className="hit relative press rounded-full bg-indigo-500/20 text-indigo-200 px-2.5 py-0.5 text-[11px] font-medium ring-1 ring-inset ring-indigo-400/40">
          {f.ownerName} hat sie · Trade
        </button>
      ))}
      <a href={cardmarket(c.missing)} target="_blank" rel="noopener noreferrer" className="hit relative rounded-full bg-white/[0.06] text-zinc-300 px-2 py-0.5 text-[11px]">
        {c.missingEur != null ? `≈ ${formatEur(c.missingEur)}` : "kaufen"} ↗
      </a>
    </div>
  );
}

function SubHead({ children, hint, tone }: { children: ReactNode; hint?: string; tone?: "emerald" | "indigo" }) {
  const dot = tone === "emerald" ? "bg-emerald-400" : tone === "indigo" ? "bg-indigo-400" : "bg-zinc-500";
  return (
    <div>
      <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-zinc-300">
        <span className={`h-1.5 w-1.5 rounded-full ${dot}`} aria-hidden />
        {children}
      </h4>
      {hint && <p className="text-xs text-zinc-500">{hint}</p>}
    </div>
  );
}

function Synergies({ onTrade }: { onTrade: (c: FriendCopy) => void }) {
  const [data, setData] = useState<SynergyData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<{ cards: ViewerCard[]; index: number; combo?: SynCombo } | null>(null);
  const showMissing = (c: SynCombo) =>
    c.missing && setView({ cards: [{ key: c.missing, name: c.missing, image_url: c.missingImage ?? null, price_eur: c.missingEur ?? null }], index: 0, combo: c });
  useEffect(() => {
    getJson<SynergyData>("/api/discover/synergies").then((r) => {
      setError(r.error);
      setData(r.data);
    });
  }, []);

  if (error) return <p className="text-sm text-red-400">{error}</p>;
  if (!data) return <Loading text="Suche Combos und Synergien in deiner Sammlung …" />;

  const others = [...data.others.complete, ...data.others.almost];
  return (
    <section className="space-y-3">
      <p className="pb-1 text-sm text-zinc-400">Je Deck: Combos, die schon drinstecken, und was du aus deiner Sammlung ergänzen kannst. Tippe eine Combo an für Anleitung und Streichkandidaten.</p>
      {data.combosFrom && (
        <p className="text-xs text-zinc-500">Commander Spellbook antwortet gerade nicht – Stand vom {new Date(data.combosFrom).toLocaleDateString("de-DE")}.</p>
      )}
      {!data.combosAvailable && <Hint>Commander Spellbook ist gerade nicht erreichbar – Combos fehlen, passende Karten siehst du trotzdem.</Hint>}
      {data.decks.length === 0 && <Hint>Noch nichts gefunden – lege ein Deck an, dann ordnen wir Combos und passende Karten zu.</Hint>}

      {data.decks.map((g) => (
        <DeckDetails
          key={g.deck.id}
          deck={g.deck}
          badges={
            <>
              {g.present.length > 0 && <Badge tone="emerald">{g.present.length} vorhanden</Badge>}
              {g.extend.length + g.cards.length > 0 && <Badge tone="indigo">{g.extend.length + g.cards.length} zu erweitern</Badge>}
            </>
          }
        >
          <div className="space-y-2">
            <SubHead tone="emerald">Vorhanden</SubHead>
            {g.present.length === 0 ? (
              <p className="text-xs text-zinc-500">Noch keine komplette Combo in diesem Deck.</p>
            ) : (
              <ul className="space-y-2">
                {g.present.map((c, i) => (
                  <li key={c.id ?? i} className="surface p-3">
                    <ComboLink id={c.id} deckId={g.deck.id}>
                      <span className="block text-sm font-medium">{c.cards.join(" + ")}</span>
                      <span className="block text-xs text-emerald-300">{c.produces.join(" · ") || "Combo"}</span>
                    </ComboLink>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="space-y-2">
            <SubHead tone="indigo" hint="Combos, von denen schon Karten im Deck stecken, und freie Karten, die laut EDHREC gut passen.">Zu erweitern</SubHead>
            {g.extend.length === 0 && g.cards.length === 0 && <p className="text-xs text-zinc-500">Gerade nichts Passendes.</p>}
            {g.extend.length > 0 && (
              <ul className="space-y-2">
                {g.extend.map((c, i) => (
                  <li key={c.id ?? i} className="surface flex items-center gap-3 p-3 min-w-0">
                    {c.missing && (
                      <button onClick={() => showMissing(c)} aria-label={`${c.missing} ansehen`} className="press flex shrink-0">
                        <Thumb src={c.missingImage} alt={c.missing} />
                      </button>
                    )}
                    <div className="min-w-0 flex-1">
                      <ComboLink id={c.id} deckId={g.deck.id}>
                        <span className="block text-sm">
                          {c.inDeck.join(" + ")}
                          {c.fromCollection.length > 0 && <span className="font-semibold text-emerald-300"> + {c.fromCollection.join(" + ")}</span>}
                          {c.missing && <span className="font-semibold text-indigo-200"> + {c.missing}</span>}
                        </span>
                        <span className="block text-xs text-zinc-400">
                          {c.produces.join(" · ") || "Combo"}
                          {c.fromCollection.length > 0 && <span className="text-emerald-300"> · {c.fromCollection.length === 1 ? "liegt" : "liegen"} in deiner Sammlung</span>}
                          {c.missing && <span className="text-indigo-200"> · {c.missing} fehlt dir</span>}
                        </span>
                      </ComboLink>
                      <MissingChips c={c} onTrade={onTrade} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {g.cards.length > 0 && (
              <ul className="grid gap-2 sm:grid-cols-2">
                {g.cards.map((u, ui) => (
                  <li key={u.name}>
                    <button
                      onClick={() => setView({ cards: g.cards.map((x) => ({ key: x.name, name: x.name, image_url: x.image, price_eur: x.eur })), index: ui })}
                      className="surface press flex w-full items-center gap-3 p-2.5 min-w-0 text-left"
                    >
                      <Thumb src={u.image} alt={u.name} />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium truncate">{u.name}</span>
                        <span className="block text-xs text-zinc-400 truncate">
                          frei · in {pct(u.inclusion)} der Decks
                          {u.synergy >= 0.1 && ` · Synergie +${Math.round(u.synergy * 100)} %`}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </DeckDetails>
      ))}

      {others.length > 0 && (
        <DeckDetails deck={{ name: "Ohne passendes Deck", commander: "Combos aus deiner Sammlung für ein neues Deck", image: null }} badges={<Badge tone="indigo">{others.length} {others.length === 1 ? "Combo" : "Combos"}</Badge>}>
          <ul className="space-y-2">
            {others.map((c, i) => (
              <li key={c.id ?? i} className="surface flex items-center gap-3 p-3 min-w-0">
                {c.missing && (
                      <button onClick={() => showMissing(c)} aria-label={`${c.missing} ansehen`} className="press flex shrink-0">
                        <Thumb src={c.missingImage} alt={c.missing} />
                      </button>
                    )}
                <div className="min-w-0 flex-1">
                  <ComboLink id={c.id}>
                    <span className="block text-sm">
                      {c.cards.filter((n) => n !== c.missing).join(" + ")}
                      {c.missing && <span className="font-semibold text-indigo-200"> + {c.missing}</span>}
                    </span>
                    <span className="block text-xs text-zinc-400">{c.produces.join(" · ") || "Combo"}</span>
                  </ComboLink>
                  <MissingChips c={c} onTrade={onTrade} />
                </div>
              </li>
            ))}
          </ul>
        </DeckDetails>
      )}
      {view && (
        <CardViewer
          cards={view.cards}
          index={view.index}
          onIndexChange={(index) => setView({ ...view, index })}
          onClose={() => setView(null)}
          actions={() =>
            view.combo?.missing ? (
              <>
                {Array.from(new Map((view.combo.friends ?? []).map((f) => [f.ownerId, f])).values()).map((f) => (
                  <button
                    key={f.ownerId}
                    onClick={() => {
                      setView(null);
                      onTrade(f);
                    }}
                    className={viewerButton.primary}
                  >
                    Trade mit {f.ownerName}
                  </button>
                ))}
              </>
            ) : null
          }
        />
      )}
      <p className="pt-2 text-xs text-zinc-500">Combos von Commander Spellbook; geprüft wurden {data.poolSize} Karten (Deckkarten zuerst, dann die wertvollsten).</p>
    </section>
  );
}

// ---------------------------------------------------------------------------
// 4) Neues Deck
// ---------------------------------------------------------------------------

type Buildable = {
  name: string;
  image: string | null;
  colors: string[];
  hasDeck: boolean;
  numDecks: number;
  themes: string[];
  coverage: number;
  owned: number;
  total: number;
  friends: number;
  topMissing: string[];
};

function NewDeck() {
  const [list, setList] = useState<Buildable[] | null>(null);
  const [pending, setPending] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      // Schrittweise: je Aufruf werden einige Commander neu bei EDHREC abgefragt
      for (let round = 0; round < 25 && !cancelled; round++) {
        const r = await getJson<{ commanders: Buildable[]; pending: number }>("/api/discover/buildable");
        if (cancelled) return;
        if (r.error || !r.data) {
          setError(r.error);
          return;
        }
        setList(r.data.commanders);
        setPending(r.data.pending);
        if (!r.data.pending) return;
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <section className="space-y-4">
      <p className="text-sm text-zinc-400">
        Für jede Legende deiner Sammlung: wie viele der Karten, die andere Spieler mit ihr spielen (gewichtet nach Häufigkeit), du schon besitzt – und wie viele der fehlenden deine Freunde haben.
      </p>
      {error && <p className="text-sm text-red-400">{error}</p>}
      {!list && !error && <Loading text="Werte deine Legenden aus …" />}
      {pending > 0 && <p className="text-xs text-indigo-300 animate-pulse">Analysiere weitere Commander … noch {pending}</p>}
      {list && list.length === 0 && pending === 0 && <Hint>Keine Legenden mit EDHREC-Statistik in deiner Sammlung gefunden.</Hint>}
      {list && list.length > 0 && (
        <ul className="grid gap-3 sm:grid-cols-2">
          {list.map((c) => (
            <li key={c.name} className="surface flex gap-3 p-3 min-w-0">
              <Thumb src={c.image} alt={c.name} w={64} />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-start justify-between gap-2">
                  <Link href={commanderHref(c.name)} className="font-semibold leading-tight hover:text-indigo-300">
                    {c.name}
                  </Link>
                  {c.hasDeck && <span className="shrink-0 rounded-full bg-indigo-500/20 text-indigo-200 px-2 py-0.5 text-[11px]">Deck vorhanden</span>}
                </div>
                <div className="h-2 rounded-full bg-white/[0.06] overflow-hidden">
                  <div className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-teal-300" style={{ width: `${Math.round(c.coverage * 100)}%` }} />
                </div>
                <p className="text-xs text-zinc-300">
                  {pct(c.coverage)} abgedeckt · {c.owned}/{c.total} typische Karten
                  {c.friends > 0 && <span className="text-indigo-300"> · {c.friends} bei Freunden</span>}
                </p>
                {c.themes.length > 0 && <p className="text-xs text-zinc-500 truncate">Themen: {c.themes.join(", ")}</p>}
                {c.topMissing.length > 0 && <p className="text-xs text-zinc-500 truncate">Fehlt z. B.: {c.topMissing.slice(0, 3).join(", ")}</p>}
              </div>
            </li>
          ))}
        </ul>
      )}
      <details className="surface p-3">
        <summary className="cursor-pointer text-sm font-medium">Typal-Suche (Kreaturentyp)</summary>
        <div className="mt-3">
          <Typal />
        </div>
      </details>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Typal (übernommen)
// ---------------------------------------------------------------------------

type TypalCard = { name: string; owned: number; eur?: number | null; gameChanger?: boolean };

function TypalRow({ card, href }: { card: TypalCard; href?: string }) {
  return (
    <li className="flex items-baseline justify-between gap-2 py-1 border-b border-white/5 text-sm">
      <span className="min-w-0 truncate">
        {href ? (
          <Link href={href} className="hover:text-indigo-300">
            {card.name}
          </Link>
        ) : (
          card.name
        )}
      </span>
      <span className="flex items-baseline gap-3 shrink-0">
        {card.eur != null && <span className="text-xs text-zinc-400">{formatEur(card.eur)}</span>}
        {card.owned > 0 ? <span className="text-emerald-400 text-xs">✔ {card.owned}×</span> : <span className="text-zinc-600 text-xs">fehlt</span>}
      </span>
    </li>
  );
}

function Typal() {
  const [type, setType] = useState("");
  const [data, setData] = useState<{ type: string; commanders: TypalCard[]; cards: TypalCard[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function search(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    const r = await getJson<NonNullable<typeof data>>(`/api/discover/typal?type=${encodeURIComponent(type)}`);
    setLoading(false);
    setError(r.error);
    setData(r.data);
  }

  return (
    <div className="space-y-3">
      <form onSubmit={search} className="flex gap-2">
        <input value={type} onChange={(e) => setType(e.target.value)} placeholder="z. B. Elf, Zombie, Dragon" aria-label="Kreaturentyp" className="input w-auto flex-1 min-w-0" />
        <button type="submit" disabled={!type.trim() || loading} className="btn-primary">
          {loading ? "…" : "Suchen"}
        </button>
      </form>
      {error && <p className="text-sm text-red-400">{error}</p>}
      {data && (
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <h4 className="text-sm font-medium mb-1">{data.type}-Commander</h4>
            <ul>
              {data.commanders.map((c) => (
                <TypalRow key={c.name} card={c} href={commanderHref(c.name)} />
              ))}
            </ul>
          </div>
          <div>
            <h4 className="text-sm font-medium mb-1">Beliebte {data.type}-Karten</h4>
            <ul>
              {data.cards.map((c) => (
                <TypalRow key={c.name} card={c} />
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}

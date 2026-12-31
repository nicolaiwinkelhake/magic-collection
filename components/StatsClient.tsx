"use client";

import { useEffect, useMemo, useState } from "react";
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
import { createClient } from "@/lib/supabase/client";
import { formatEur, formatDate } from "@/lib/format";
import { PageHeader } from "@/components/ui/PageHeader";
import { CardGrid } from "@/components/CardGrid";
import { loadBaseline } from "@/lib/priceBaseline";
import { historyInRange, restLabel } from "@/lib/valueDelta";
import { useRouter } from "next/navigation";
import type { Card, Folder } from "@/lib/types";
import type { DeckUse } from "@/lib/deckUsage";
import {
  STATS_RANGES,
  dayString,
  formatPercent,
  priceChange,
  topMovers,
  type Baseline,
  type Mover,
  type StatsRangeKey,
} from "@/lib/priceChange";

type TotalPoint = { captured_on: string; total_value_eur: number; card_count?: number | null };
type CardPoint = { captured_on: string; price_eur: number | null; price_eur_foil: number | null };

const signedEur = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : "±"}${formatEur(Math.abs(v))}`;

function MoverList({ title, items, tone, empty, onOpen }: { title: string; items: Mover<Card>[]; tone: "up" | "down"; empty: string; onOpen: (card: Card) => void }) {
  const color = tone === "up" ? "text-emerald-400" : "text-rose-400";
  return (
    <div className="min-w-0 space-y-2">
      <h3 className={`text-sm font-semibold ${color}`}>{title}</h3>
      {items.length === 0 ? (
        <p className="text-sm text-zinc-500">{empty}</p>
      ) : (
        <ol className="space-y-1.5">
          {items.map((m, i) => (
            <li key={`${m.scryfall_id}-${m.foil}`}>
              <button
                type="button"
                onClick={() => onOpen(m.card)}
                className="press w-full text-left flex items-center gap-3 rounded-xl bg-white/[0.03] border border-white/[0.06] p-2 hover:border-white/15"
              >
              <span className="w-4 shrink-0 text-xs text-zinc-500 text-right">{i + 1}</span>
              <span className="shrink-0 w-8 h-11 rounded overflow-hidden bg-white/5">
                {m.image_url && <Image src={m.image_url} alt="" width={32} height={44} className="w-full h-full object-cover" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">
                  {m.name}
                  {m.foil && <span className="ml-1 text-[11px] text-amber-300">Foil</span>}
                </span>
                <span className="block text-xs text-zinc-500 truncate">
                  {m.set_code ? `${m.set_code.toUpperCase()} · ` : ""}
                  {formatEur(m.before)} → {formatEur(m.now)}
                </span>
              </span>
              <span className="shrink-0 text-right">
                <span className={`block text-sm font-semibold ${color}`}>{signedEur(m.delta)}</span>
                <span className={`block text-xs ${color} opacity-80`}>{formatPercent(m.percent)}</span>
              </span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

export function StatsClient({
  totalHistory,
  cards,
  owned,
  folders = [],
  deckUses = {},
  decks = [],
}: {
  totalHistory: TotalPoint[];
  cards: { scryfall_id: string; name: string }[];
  owned: Card[];
  folders?: Folder[];
  deckUses?: Record<string, DeckUse[]>;
  decks?: { id: string; name: string }[];
}) {
  const supabase = createClient();
  const router = useRouter();
  const [range, setRange] = useState<StatsRangeKey>("1m");
  const [baselines, setBaselines] = useState<Partial<Record<StatsRangeKey, Baseline>>>({});
  const [baselineFrom, setBaselineFrom] = useState<Partial<Record<StatsRangeKey, string>>>({});
  const [moversLoading, setMoversLoading] = useState(false);
  const rangeDef = STATS_RANGES.find((r) => r.key === range)!;
  const since = dayString(rangeDef.days);

  // Preise zu Beginn des Zeitraums (je Zeitraum einmal laden)
  useEffect(() => {
    if (baselines[range]) return;
    let cancelled = false;
    setMoversLoading(true);
    loadBaseline(supabase, since)
      .then(({ baseline: b, earliest }) => {
        if (cancelled) return;
        setBaselines((x) => ({ ...x, [range]: b }));
        if (earliest) setBaselineFrom((x) => ({ ...x, [range]: earliest }));
        setMoversLoading(false);
      })
      .catch(() => !cancelled && setMoversLoading(false));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range]);

  const movers = useMemo(() => topMovers(owned, baselines[range]), [owned, baselines, range]);
  const change = useMemo(() => priceChange(owned, baselines[range]), [owned, baselines, range]);
  const shortHistory = baselineFrom[range] && baselineFrom[range]! > since;
  const moverCards = useMemo(() => [...movers.gainers, ...movers.losers].map((m) => m.card), [movers]);
  const [selected, setSelected] = useState<string>(cards[0]?.scryfall_id ?? "");
  const [cardHistory, setCardHistory] = useState<CardPoint[]>([]);
  const [loading, setLoading] = useState(false);

  async function loadCard(scryfallId: string) {
    setSelected(scryfallId);
    if (!scryfallId) return;
    setLoading(true);
    const { data } = await supabase.rpc("card_value_history", {
      p_scryfall_id: scryfallId,
    });
    setCardHistory(data ?? []);
    setLoading(false);
  }

  // Start = Stand am Ende des Vortags (1 Tag: Ende vorgestern → inkl. gestern gescannter Karten)
  const chartHistory = historyInRange(totalHistory, since);
  const totalData = chartHistory.map((p) => ({
    date: formatDate(p.captured_on),
    Wert: Number(p.total_value_eur),
  }));

  const cardRange = cardHistory.filter((p) => p.captured_on >= since);
  const cardData = (cardRange.length >= 2 ? cardRange : cardHistory).map((p) => ({
    date: formatDate(p.captured_on),
    Normal: p.price_eur !== null ? Number(p.price_eur) : null,
    Foil: p.price_eur_foil !== null ? Number(p.price_eur_foil) : null,
  }));

  const latestTotal = totalHistory.at(-1)?.total_value_eur ?? null;
  const firstInRange = chartHistory[0];
  const totalDelta = firstInRange && latestTotal !== null && chartHistory.length >= 2 ? Number(latestTotal) - Number(firstInRange.total_value_eur) : null;
  const sinceLabel = rangeDef.days === 1 ? "seit gestern" : `seit ${formatDate(firstInRange && firstInRange.captured_on > since ? firstInRange.captured_on : since)}`;

  return (
    <main className="page max-w-4xl">
      <PageHeader title="Wertverlauf" subtitle="So entwickelt sich der Wert deiner Sammlung" />

      <div className="segmented" role="tablist" aria-label="Zeitraum">
        {STATS_RANGES.map((r) => (
          <button
            key={r.key}
            type="button"
            role="tab"
            aria-selected={range === r.key}
            onClick={() => setRange(r.key)}
            className={`segment ${range === r.key ? "segment-active" : ""}`}
          >
            {r.label}
          </button>
        ))}
      </div>

      {/* Gesamtwert */}
      <section className="surface p-4 space-y-3">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="font-medium">Gesamtwert der Sammlung</h2>
          {latestTotal !== null && (
            <span className="text-emerald-400 font-semibold">
              {formatEur(latestTotal)}
            </span>
          )}
        </div>
        <dl className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-2 text-sm [&>div]:min-w-0">
          {totalDelta !== null && (
            <div className="rounded-xl bg-white/[0.04] border border-white/[0.06] p-2.5">
              <dt className="text-xs text-zinc-500">Gesamtwert {sinceLabel}</dt>
              <dd className="font-semibold tabular-nums">{signedEur(totalDelta)}</dd>
              <dd className="text-xs text-zinc-500">
                {/* Anteil, der nicht aus Preisänderungen kommt; „neu/entfernt“ nur, wenn die Anzahl das zeigt */}
                {restLabel(change ? totalDelta - change.delta : null, firstInRange?.card_count, totalHistory.at(-1)?.card_count)}
              </dd>
            </div>
          )}
          {change && (
            <div className="rounded-xl bg-white/[0.04] border border-white/[0.06] p-2.5">
              <dt className="text-xs text-zinc-500">Wertsteigerung deiner Karten</dt>
              <dd className={`font-semibold tabular-nums whitespace-nowrap ${change.delta > 0 ? "text-emerald-400" : change.delta < 0 ? "text-rose-400" : "text-zinc-300"}`}>
                {signedEur(change.delta)} ({formatPercent(change.percent)})
              </dd>
              <dd className="text-xs text-zinc-500">nur durch Preise, ohne neue Karten</dd>
            </div>
          )}
        </dl>

        {totalData.length < 2 ? (
          <p className="text-sm text-zinc-500">
            Noch nicht genug Datenpunkte. Der Verlauf entsteht mit jedem
            Preis-Update – ab dem zweiten Update siehst du hier eine Kurve.
          </p>
        ) : (
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={totalData}>
                <CartesianGrid stroke="#27272a" />
                <XAxis dataKey="date" stroke="#71717a" fontSize={12} />
                <YAxis
                  stroke="#71717a"
                  fontSize={12}
                  width={44}
                  domain={["auto", "auto"]}
                  tickFormatter={(v: number) => Math.round(v).toLocaleString("de-DE")}
                />
                <Tooltip
                  contentStyle={{ background: "#18181b", border: "1px solid #3f3f46" }}
                  formatter={(v: number) => formatEur(v)}
                />
                <Line
                  type="monotone"
                  dataKey="Wert"
                  stroke="#34d399"
                  strokeWidth={2}
                  dot={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      {/* Gewinner & Verlierer */}
      <section className="surface p-4 space-y-4">
        <div>
          <h2 className="font-medium">Wertsteigerung je Karte</h2>
          <p className="text-xs text-zinc-500">
            Welche deiner Karten {rangeDef.days === 1 ? "seit gestern" : `im Zeitraum ${rangeDef.label}`} im Preis gestiegen oder gefallen sind – Änderung je Karte. Antippen öffnet die Karte.
            {shortHistory && ` Der Preisverlauf beginnt am ${formatDate(baselineFrom[range]!)}.`}
          </p>
        </div>
        {moversLoading && !baselines[range] ? (
          <p className="text-sm text-zinc-500">Lade Preise…</p>
        ) : (
          <CardGrid
            cards={moverCards}
            allCards={owned}
            folders={folders}
            deckUses={deckUses}
            decks={decks}
            onFoldersChanged={() => router.refresh()}
            renderList={(open) => (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <MoverList title="Top 5 Wertgewinner" items={movers.gainers} tone="up" empty="Keine Karte ist in diesem Zeitraum im Preis gestiegen." onOpen={open} />
                <MoverList title="Top 5 Wertverlierer" items={movers.losers} tone="down" empty="Keine Karte ist in diesem Zeitraum im Preis gefallen." onOpen={open} />
              </div>
            )}
          />
        )}
      </section>

      {/* Einzelkarte */}
      <section className="surface p-4 space-y-3">
        <h2 className="font-medium">Einzelne Karte</h2>
        {cards.length === 0 ? (
          <p className="text-sm text-zinc-500">
            Noch keine Karten in der Sammlung.
          </p>
        ) : (
          <>
            <select
              value={selected}
              onChange={(e) => loadCard(e.target.value)}
              className="input sm:w-80"
            >
              <option value="">Karte wählen…</option>
              {cards.map((c) => (
                <option key={c.scryfall_id} value={c.scryfall_id}>
                  {c.name}
                </option>
              ))}
            </select>

            {loading ? (
              <p className="text-sm text-zinc-500">Lade Verlauf…</p>
            ) : selected && cardData.length < 2 ? (
              <p className="text-sm text-zinc-500">
                Für diese Karte gibt es noch keinen Verlauf. Er entsteht mit
                jedem Preis-Update.
              </p>
            ) : cardData.length >= 2 ? (
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={cardData}>
                    <CartesianGrid stroke="#27272a" />
                    <XAxis dataKey="date" stroke="#71717a" fontSize={12} />
                    <YAxis stroke="#71717a" fontSize={12} />
                    <Tooltip
                      contentStyle={{ background: "#18181b", border: "1px solid #3f3f46" }}
                      formatter={(v: number) => formatEur(v)}
                    />
                    <Line
                      type="monotone"
                      dataKey="Normal"
                      stroke="#818cf8"
                      strokeWidth={2}
                      dot={false}
                      connectNulls
                    />
                    <Line
                      type="monotone"
                      dataKey="Foil"
                      stroke="#fbbf24"
                      strokeWidth={2}
                      dot={false}
                      connectNulls
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : null}
          </>
        )}
      </section>
    </main>
  );
}

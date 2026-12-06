"use client";

import { QuantityBadge } from "@/components/ui/CardView";
import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { formatEur } from "@/lib/format";
import { CardViewer } from "@/components/ui/CardViewer";
import { catalogSetPrints, type CatalogPrint } from "@/lib/catalogClient";
import { PageHeader } from "@/components/ui/PageHeader";
import type { SetMove, UpcomingSet } from "@/lib/setsView";
import { formatPercent } from "@/lib/priceChange";

type CardRow = {
  scryfall_id: string;
  name: string;
  image_url: string | null;
  quantity: number;
  foil: boolean;
  price_eur: number | null;
  type_line: string | null;
};

type Row = {
  code: string;
  name: string;
  owned: number;
  total: number;
  released: string;
  icon?: string | null;
  cards: CardRow[];
};

const signedEur = (v: number) => `${v > 0 ? "+" : "−"}${formatEur(Math.abs(v))}`;

function MoveBadge({ move, up }: { move: SetMove; up: boolean }) {
  return (
    <span
      className={`inline-flex max-w-full items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${
        up ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300" : "border-rose-400/40 bg-rose-500/15 text-rose-300"
      }`}
    >
      <span aria-hidden>{up ? "📈" : "📉"}</span>
      <span className="truncate">{up ? "Größter Wertzuwachs" : "Größter Wertverlust"} · 7 Tage</span>
      <span className="shrink-0 tabular-nums">
        {signedEur(move.delta)} ({formatPercent(move.percent)})
      </span>
    </span>
  );
}

export function SetsClient({
  rows,
  upcoming = [],
  topUp = null,
  topDown = null,
}: {
  rows: Row[];
  upcoming?: UpcomingSet[];
  /** Set mit dem größten Wertzuwachs bzw. -verlust der letzten 7 Tage */
  topUp?: SetMove | null;
  topDown?: SetMove | null;
}) {
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [viewing, setViewing] = useState<{ code: string; index: number } | null>(null);

  const filtered = rows.filter(
    (r) =>
      r.name.toLowerCase().includes(search.toLowerCase()) ||
      r.code.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <main className="page max-w-4xl">
      <PageHeader title="Sets" subtitle="Wie viele Karten je Set du schon besitzt" />

      <UpcomingSets sets={upcoming} />

      <h2 className="text-lg font-semibold pt-1">Deine Sets</h2>
      <p className="text-sm text-zinc-400 -mt-2">
        Sortiert nach Vollständigkeit – das Set, das du am vollständigsten hast, steht oben. Antippen zeigt deine Karten daraus.
      </p>

      {(topUp || topDown) && (
        <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-2">
          {[topUp && { m: topUp, up: true }, topDown && { m: topDown, up: false }]
            .filter((x): x is { m: SetMove; up: boolean } => !!x)
            .map(({ m, up }) => {
              const row = rows.find((r) => r.code === m.code);
              return (
                <button
                  key={m.code + up}
                  type="button"
                  onClick={() => {
                    setSearch(m.code);
                    setExpanded(m.code);
                  }}
                  className={`press min-w-0 text-left rounded-2xl border p-3 ${
                    up ? "border-emerald-400/30 bg-emerald-500/10" : "border-rose-400/30 bg-rose-500/10"
                  }`}
                >
                  <span className={`block text-xs font-medium ${up ? "text-emerald-300" : "text-rose-300"}`}>
                    {up ? "📈 Größter Wertzuwachs" : "📉 Größter Wertverlust"} · 7 Tage
                  </span>
                  <span className="mt-1 flex items-center gap-2 min-w-0">
                    <SetIcon src={row?.icon ?? null} code={m.code} />
                    <span className="min-w-0 flex-1 truncate font-medium">{row?.name ?? m.code.toUpperCase()}</span>
                    <span className={`shrink-0 text-sm font-semibold tabular-nums ${up ? "text-emerald-400" : "text-rose-400"}`}>{signedEur(m.delta)}</span>
                  </span>
                </button>
              );
            })}
        </div>
      )}

      <input
        placeholder="Set suchen…"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        className="input"
      />

      {filtered.length === 0 ? (
        <p className="text-zinc-500 text-center py-12">Keine Sets gefunden.</p>
      ) : (
        <div className="space-y-3">
          {filtered.map((r) => {
            const pct = r.total > 0 ? Math.round((r.owned / r.total) * 100) : 0;
            const isOpen = expanded === r.code;
            return (
              <div key={r.code} className="surface overflow-hidden">
                <button
                  onClick={() => setExpanded(isOpen ? null : r.code)}
                  className="w-full p-3 text-left hover:bg-zinc-800 transition"
                >
                  <div className="flex items-center justify-between gap-3 mb-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <SetIcon src={r.icon ?? null} code={r.code} />
                      <div className="min-w-0">
                        <span className="font-medium">{r.name}</span>{" "}
                        <span className="text-xs text-zinc-500 uppercase">{r.code}</span>
                        {topUp?.code === r.code && (
                          <span className="block mt-1">
                            <MoveBadge move={topUp} up />
                          </span>
                        )}
                        {topDown?.code === r.code && (
                          <span className="block mt-1">
                            <MoveBadge move={topDown} up={false} />
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-sm text-zinc-400">
                        {r.owned}{r.total > 0 ? ` / ${r.total}` : ""}{" "}
                        {r.total > 0 && (
                          <span className="text-emerald-400 font-medium">({pct}%)</span>
                        )}
                      </span>
                      <span className="text-zinc-500 text-sm">{isOpen ? "▲" : "▼"}</span>
                    </div>
                  </div>
                  {r.total > 0 && (
                    <div className="h-2 bg-zinc-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-emerald-500 rounded-full"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  )}
                </button>

                {isOpen && (
                  <div className="border-t border-zinc-800 p-3">
                    <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7 gap-2 sm:gap-3">
                      {r.cards.map((c, i) => (
                        <button
                          key={c.scryfall_id + String(c.foil)}
                          onClick={() => setViewing({ code: r.code, index: i })}
                          aria-label={`${c.name} ansehen`}
                          className="group relative text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 rounded-[10px]"
                        >
                          <span className="relative block rounded-[4.75%/3.5%] overflow-hidden bg-zinc-900 shadow-md shadow-black/40">
                            {c.image_url ? (
                              <Image src={c.image_url} alt={c.name} width={244} height={340} className="w-full h-auto" />
                            ) : (
                              <span className="aspect-[244/340] flex items-center justify-center text-zinc-600 text-sm p-2 text-center">{c.name}</span>
                            )}
                            {c.foil && (
                              <span className="absolute inset-0 bg-gradient-to-tr from-fuchsia-500/20 via-transparent to-cyan-300/25 mix-blend-screen" aria-hidden />
                            )}
                            <QuantityBadge count={c.quantity} />
                          </span>
                          <span className="flex items-center justify-between gap-1 px-0.5 pt-1.5 text-[11px]">
                            <span className={`tabular-nums font-medium ${c.price_eur == null ? "text-zinc-500" : "text-emerald-400"}`}>
                              {c.price_eur != null ? formatEur(c.price_eur) : "–"}
                            </span>
                            <span className="flex items-center gap-1.5 min-w-0 overflow-hidden text-zinc-500">
                              {c.foil && <span className="shrink-0 text-fuchsia-300">Foil</span>}
                              <span className="uppercase truncate">{r.code}</span>
                            </span>
                          </span>
                        </button>
                      ))}
                    </div>
                    {r.total > r.owned && (
                      <MissingCards code={r.code} ownedIds={r.cards.map((c) => c.scryfall_id)} expected={r.total - r.owned} />
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      {(() => {
        const set = viewing && rows.find((r) => r.code === viewing.code);
        if (!viewing || !set || !set.cards[viewing.index]) return null;
        return (
          <CardViewer
            cards={set.cards.map((c) => ({ ...c, key: c.scryfall_id + String(c.foil), set_code: set.code }))}
            index={viewing.index}
            onIndexChange={(index) => setViewing({ code: set.code, index })}
            onClose={() => setViewing(null)}
          />
        );
      })()}
    </main>
  );
}

const dateDe = (iso: string) => new Date(iso + "T12:00:00Z").toLocaleDateString("de-DE", { day: "numeric", month: "short", year: "numeric" });

function SetIcon({ src, code }: { src: string | null; code: string }) {
  const [broken, setBroken] = useState(false);
  return (
    <span className="grid place-items-center w-8 h-8 shrink-0 rounded-lg bg-white/[0.06]">
      {src && !broken ? (
        // Set-Symbol (SVG) hell einfärben
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" className="w-5 h-5 invert opacity-90" onError={() => setBroken(true)} />
      ) : (
        <span className="text-[9px] font-semibold uppercase text-zinc-300">{code}</span>
      )}
    </span>
  );
}

function UpcomingSets({ sets }: { sets: UpcomingSet[] }) {
  return (
    <section aria-labelledby="upcoming-title" className="space-y-2">
      <h2 id="upcoming-title" className="text-lg font-semibold">Kommende Sets</h2>
      {sets.length === 0 ? (
        <p className="text-sm text-zinc-500">Gerade sind keine neuen Sets angekündigt.</p>
      ) : (
        <ul className="surface divide-y divide-white/5 overflow-hidden">
          {sets.map((s) => {
            const info = [
              s.type,
              s.related.length ? `+ ${s.related.map((r) => r.type).join(", ")}` : null,
              s.spoiled > 0 ? `${s.spoiled} Karten bekannt` : null,
            ]
              .filter(Boolean)
              .join(" · ");
            const body = (
              <>
                <SetIcon src={s.icon} code={s.code} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{s.name}</span>
                  <span className="block truncate text-xs text-zinc-500" title={s.related.map((r) => r.name).join(", ")}>{info}</span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block text-xs font-medium text-violet-200">{dateDe(s.released)}</span>
                  <span className="block text-[11px] text-zinc-500">{s.daysLeft === 1 ? "morgen" : `in ${s.daysLeft} Tagen`}{s.url ? " ↗" : ""}</span>
                </span>
              </>
            );
            return (
              <li key={s.code}>
                {s.url ? (
                  <a href={s.url} target="_blank" rel="noreferrer" title="Vorschau bei Scryfall" className="flex items-center gap-3 px-3 py-2 hover:bg-white/[0.03]">
                    {body}
                  </a>
                ) : (
                  <div className="flex items-center gap-3 px-3 py-2">{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/**
 * Fehlende Karten eines Sets (aus dem eigenen Katalog), auf Wunsch geladen.
 * Antippen zeigt die Karte groß; von dort direkt auf die Wunschliste.
 */
function MissingCards({ code, ownedIds, expected }: { code: string; ownedIds: string[]; expected: number }) {
  const [list, setList] = useState<CatalogPrint[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [viewing, setViewing] = useState<number | null>(null);
  const [wished, setWished] = useState<Set<string>>(new Set());
  const [msg, setMsg] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    const all = await catalogSetPrints(code);
    const owned = new Set(ownedIds);
    setList(all.filter((p) => !owned.has(p.id)));
    setLoading(false);
  }

  async function wish(p: CatalogPrint) {
    setMsg(null);
    const res = await fetch("/api/wishlist/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items: [{ i: 0, name: p.name, scryfallId: p.id }] }),
    }).catch(() => null);
    if (res?.ok) setWished((w) => new Set(w).add(p.id));
    else setMsg("Konnte nicht auf die Wunschliste gesetzt werden.");
  }

  if (!list) {
    return (
      <button onClick={() => void load()} disabled={loading} className="btn-secondary mt-3 h-10 w-full text-sm">
        {loading ? "Lade …" : `Fehlen dir noch (${expected}) anzeigen`}
      </button>
    );
  }
  if (!list.length) return <p className="mt-3 text-sm text-zinc-500">Fehlende Karten konnten nicht geladen werden.</p>;

  return (
    <div className="mt-4 space-y-2">
      <p className="text-sm font-medium text-zinc-300">Fehlen dir noch ({list.length})</p>
      <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7 gap-2 sm:gap-3">
        {list.map((p, i) => (
          <button
            key={p.id}
            onClick={() => setViewing(i)}
            aria-label={`${p.name} (fehlt) ansehen`}
            className="group relative text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 rounded-[10px]"
          >
            <span className="relative block rounded-[4.75%/3.5%] overflow-hidden bg-zinc-900 shadow-md shadow-black/40 opacity-60 group-hover:opacity-100 transition">
              {p.imageUrl ? (
                <Image src={p.imageUrl} alt={p.name} width={244} height={340} className="w-full h-auto grayscale-[40%]" />
              ) : (
                <span className="aspect-[244/340] grid place-items-center p-1 text-center text-[10px] text-zinc-500">{p.name}</span>
              )}
              {wished.has(p.id) && (
                <span className="absolute top-1.5 right-1.5 rounded-md bg-emerald-600/90 px-1 py-0.5 text-[10px] font-semibold text-white ring-1 ring-white/20" title="Auf der Wunschliste">♥</span>
              )}
            </span>
            <span className="flex items-center justify-between gap-1 px-0.5 pt-1.5 text-[11px]">
              <span className={`tabular-nums font-medium ${p.eur == null ? "text-zinc-500" : "text-zinc-400"}`}>{p.eur != null ? formatEur(p.eur) : "–"}</span>
              <span className="text-zinc-500 truncate">#{p.collectorNumber}</span>
            </span>
          </button>
        ))}
      </div>
      {msg && <p className="text-xs text-amber-300">{msg}</p>}
      {viewing !== null && list[viewing] && (
        <CardViewer
          cards={list.map((p) => ({
            key: p.id,
            name: p.name,
            image_url: p.imageUrl,
            set_code: p.set,
            collector_number: p.collectorNumber,
            price_eur: p.eur,
            price_eur_foil: p.eurFoil,
            scryfall_id: p.id,
          }))}
          index={viewing}
          onIndexChange={setViewing}
          onClose={() => setViewing(null)}
          actions={(card) => {
            const p = list.find((x) => x.id === card.key)!;
            return wished.has(p.id) ? (
              <span className="text-sm text-emerald-300">♥ Auf der Wunschliste</span>
            ) : (
              <button onClick={() => void wish(p)} className="btn-primary h-10 px-4 text-sm">
                Auf die Wunschliste
              </button>
            );
          }}
        />
      )}
    </div>
  );
}

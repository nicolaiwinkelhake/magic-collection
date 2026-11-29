"use client";

// Salt-Summe eines Decks (EDHREC): wie sehr das Deck Mitspieler nerven dürfte.
import { useEffect, useMemo, useState } from "react";
import { deckSaltLevel, saltLevel } from "@/lib/edhrecSalt";

type SaltCard = { name: string; type_line: string | null };

const fmt = (v: number) => v.toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const isBasic = (c: SaltCard) => /\bBasic\b/.test((c.type_line ?? "").split(" // ")[0]);

export function SaltPanel({ cards }: { cards: SaltCard[] }) {
  // Standardländer zählen nicht mit (sie haben bei EDHREC kurioserweise auch Salt-Werte)
  const names = useMemo(() => cards.filter((c) => !isBasic(c)).map((c) => c.name), [cards]);
  const key = useMemo(() => Array.from(new Set(names)).sort().join("|"), [names]);
  const [salt, setSalt] = useState<Record<string, number> | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let off = false;
    const unique = key ? key.split("|") : [];
    if (!unique.length) return setSalt({});
    fetch("/api/salt", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ names: unique }) })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (off) return;
        if (!d) setFailed(true);
        setSalt(d?.salt ?? {});
      })
      .catch(() => { if (!off) { setFailed(true); setSalt({}); } });
    return () => { off = true; };
  }, [key]);

  const total = salt ? names.reduce((s, n) => s + (salt[n] ?? 0), 0) : 0;
  const top = salt
    ? Array.from(new Set(names)).filter((n) => salt[n] != null).sort((a, b) => salt[b] - salt[a]).slice(0, 5)
    : [];
  const level = deckSaltLevel(total);
  const tone = level.tone === "high" ? "text-orange-300" : level.tone === "mid" ? "text-amber-200" : "text-emerald-300";

  return (
    <div className="surface p-4 space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-medium">🧂 Salt-Wert</h2>
        {salt && !failed && (
          <span className={`text-sm font-semibold tabular-nums ${tone}`}>
            {fmt(total)} · {level.label}
          </span>
        )}
      </div>
      <p className="text-xs text-zinc-400">
        Salt zeigt, wie sehr Karten Mitspieler nerven (EDHREC-Umfrage, je Karte 0–4). Hier die Summe aller Karten ohne Standardländer. Eure Decks liegen meist zwischen 18 und 30; ab 25 wird es etwas salzig, ab 40 sehr.
      </p>
      {!salt ? (
        <p className="text-sm text-zinc-500">Lade Salt-Werte …</p>
      ) : failed ? (
        <p className="text-sm text-zinc-500">Salt-Werte sind gerade nicht erreichbar.</p>
      ) : top.length > 0 ? (
        <div className="space-y-1">
          <p className="text-xs text-zinc-500">Salzigste Karten im Deck</p>
          <ul className="divide-y divide-white/5 rounded-xl border border-white/10">
            {top.map((n) => (
              <li key={n} className="flex items-center gap-2 px-3 py-1.5 text-sm">
                <span className="min-w-0 flex-1 truncate">{n}</span>
                <span className="shrink-0 text-xs text-zinc-500">{saltLevel(salt[n]).label}</span>
                <span className={`shrink-0 w-8 text-right tabular-nums ${salt[n] >= 2 ? "text-orange-300" : salt[n] >= 1.2 ? "text-amber-200" : "text-zinc-300"}`}>{fmt(salt[n])}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="text-sm text-zinc-500">Keine Salt-Werte für diese Karten.</p>
      )}
    </div>
  );
}

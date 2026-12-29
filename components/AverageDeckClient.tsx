"use client";

// EDHREC-Durchschnitts-Deck in der App: typische 100-Karten-Liste eines
// Commanders, abgeglichen mit der eigenen Sammlung – als Deck übernehmen,
// fehlende Karten auf die Wunschliste setzen oder als Liste kopieren.
import { useCardViewer } from "@/components/ui/useCardViewer";
import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatEur } from "@/lib/format";
import { haptic } from "@/lib/haptics";

type AvgCard = { name: string; qty: number; image: string | null; typeLine: string; eur: number | null; owned: number; inDecks: string[]; friends: string[] };
type AvgData = { commanders: string[]; sub: string; total: number; numDecks: number | null; sections: Array<{ type: string; label: string; cards: AvgCard[] }> };
type Filter = "all" | "owned" | "missing";

const SUBS = [
  { value: "", label: "Alle Decks" },
  { value: "budget", label: "Budget" },
  { value: "expensive", label: "Teuer" },
];

const missingQty = (c: AvgCard) => Math.max(0, c.qty - c.owned);

export function AverageDeckClient({ name, partner, initialSub }: { name: string; partner: string | null; initialSub: string }) {
  const router = useRouter();
  const [sub, setSub] = useState(initialSub);
  const [data, setData] = useState<AvgData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const zoom = useCardViewer();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let off = false;
    setData(null);
    setError(null);
    const q = new URLSearchParams({ name, ...(partner ? { partner } : {}), ...(sub ? { sub } : {}) });
    fetch(`/api/commanders/average?${q}`)
      .then(async (r) => {
        const d = await r.json().catch(() => null);
        if (off) return;
        if (!r.ok) setError(d?.error ?? "Durchschnitts-Deck konnte nicht geladen werden.");
        else setData(d);
      })
      .catch(() => { if (!off) setError("Keine Verbindung – bitte erneut versuchen."); });
    return () => { off = true; };
  }, [name, partner, sub]);

  const all = useMemo(() => data?.sections.flatMap((s) => s.cards) ?? [], [data]);
  const totals = useMemo(() => {
    const cards = all.reduce((n, c) => n + c.qty, 0);
    const have = all.reduce((n, c) => n + Math.min(c.qty, c.owned), 0);
    const missing = all.filter((c) => missingQty(c) > 0);
    const cost = missing.reduce((s, c) => s + (c.eur ?? 0) * missingQty(c), 0);
    return { cards, have, missing, cost };
  }, [all]);

  const commanderHref = `/commanders/${encodeURIComponent(name)}${partner ? `?partner=${encodeURIComponent(partner)}` : ""}`;
  const title = partner ? `${name} + ${partner}` : name;

  async function createDeck() {
    if (!data) return;
    setBusy("deck");
    setMsg(null);
    const res = await fetch("/api/decks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: `${title} (Durchschnitt)`, commanderName: name, partnerName: partner ?? undefined }),
    }).catch(() => null);
    const d = await res?.json().catch(() => null);
    if (!res?.ok) {
      setBusy(null);
      haptic("error");
      setMsg({ ok: false, text: `Deck anlegen: ${d?.error ?? "hat nicht geklappt"}` });
      return;
    }
    // Karten nur ins Deck – die Sammlung bleibt, wie sie ist
    const add = await fetch(`/api/decks/${d.deck.id}/cards`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ addToCollection: false, nameEntries: all.map((c) => ({ name: c.name, quantity: c.qty })) }),
    }).catch(() => null);
    setBusy(null);
    haptic(add?.ok ? "success" : "error");
    router.push(`/decks/${d.deck.id}`);
  }

  async function wishMissing() {
    const list = totals.missing.slice(0, 150);
    if (!list.length) return;
    setBusy("wish");
    setMsg(null);
    const res = await fetch("/api/wishlist/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ batchKey: crypto.randomUUID(), items: list.map((c, i) => ({ i, name: c.name, quantity: 1, foil: false })) }),
    }).catch(() => null);
    setBusy(null);
    if (!res?.ok) {
      haptic("error");
      setMsg({ ok: false, text: "Wunschliste: hat nicht geklappt – bitte erneut versuchen." });
      return;
    }
    haptic("success");
    setMsg({ ok: true, text: `✓ ${list.length} fehlende Karten auf die Wunschliste gesetzt.` });
  }

  async function copyList() {
    if (!data) return;
    const text = [...data.commanders.map((c) => `1 ${c}`), ...all.map((c) => `${c.qty} ${c.name}`)].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      haptic("success");
      setMsg({ ok: true, text: "✓ Liste kopiert („1 Kartenname“ je Zeile) – z. B. für Moxfield oder Archidekt." });
    } catch {
      setMsg({ ok: false, text: "Kopieren hat nicht geklappt." });
    }
  }

  const visible = (c: AvgCard) => (filter === "owned" ? c.owned >= c.qty : filter === "missing" ? missingQty(c) > 0 : true);

  // Durchwischen durch die ganze (gefilterte) Liste
  const viewerCards = all.filter(visible).map((c) => ({ key: c.name, name: c.name, image_url: c.image, type_line: c.typeLine, price_eur: c.eur, quantity: c.qty }));

  return (
    <main className="page max-w-3xl space-y-4">
      {zoom.viewer}
      <Link href={commanderHref} className="text-sm text-zinc-400 hover:text-white">← {title}</Link>
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold">Durchschnitts-Deck</h1>
        <p className="text-sm text-zinc-300 break-words">{title}</p>
      </header>

      <section className="rounded-2xl border border-indigo-400/25 bg-indigo-500/[0.08] p-4 text-sm text-zinc-300 space-y-1">
        <p>
          <b>Was ist das?</b> EDHREC stellt aus {data?.numDecks ? <>{data.numDecks.toLocaleString("de-DE")} gesammelten Decks</> : "allen gesammelten Decks"} mit diesem Commander eine
          typische Liste zusammen: für jeden Bereich (Kreaturen, Länder, …) die Karten, die dort am häufigsten gespielt werden.
        </p>
        <p className="text-zinc-400">Ein guter Startpunkt oder Vergleich – kein „bestes“ Deck. „Budget“ und „Teuer“ mitteln nur günstige bzw. teure Decks.</p>
      </section>

      <div className="segmented" role="group" aria-label="Auswahl der Decks">
        {SUBS.map((s) => (
          <button key={s.value} type="button" onClick={() => setSub(s.value)} aria-pressed={sub === s.value} className={`segment flex-1 ${sub === s.value ? "segment-active" : ""}`}>
            {s.label}
          </button>
        ))}
      </div>
      {sub && !SUBS.some((s) => s.value === sub) && <p className="text-xs text-zinc-400">Thema: {sub}</p>}

      {error && <p className="surface p-4 text-sm text-red-400">{error}</p>}
      {!data && !error && <p className="surface p-4 text-sm text-zinc-400">Lade Durchschnitts-Deck …</p>}

      {data && (
        <>
          <dl className="grid grid-cols-2 gap-2 text-center">
            <div className="surface rounded-xl p-3">
              <dd className="text-lg font-semibold tabular-nums text-emerald-300">{totals.have} / {totals.cards}</dd>
              <dt className="text-xs text-zinc-400">Karten hast du schon</dt>
            </div>
            <div className="surface rounded-xl p-3">
              <dd className="text-lg font-semibold tabular-nums">{formatEur(totals.cost)}</dd>
              <dt className="text-xs text-zinc-400">kosten die fehlenden ({totals.missing.reduce((n, c) => n + missingQty(c), 0)})</dt>
            </div>
          </dl>

          <div className="grid gap-2 sm:grid-cols-3">
            <button type="button" onClick={() => void createDeck()} disabled={!!busy} className="btn-primary">
              {busy === "deck" ? "Lege an …" : "Als neues Deck anlegen"}
            </button>
            <button type="button" onClick={() => void wishMissing()} disabled={!!busy || !totals.missing.length} className="btn-secondary">
              {busy === "wish" ? "Speichere …" : `Fehlende auf Wunschliste (${totals.missing.length})`}
            </button>
            <button type="button" onClick={() => void copyList()} disabled={!!busy} className="btn-secondary">
              Liste kopieren
            </button>
          </div>
          <p className="text-xs text-zinc-500">„Als neues Deck anlegen“ legt die Karten nur ins Deck – deine Sammlung ändert sich nicht.</p>
          {msg && <p className={`text-sm ${msg.ok ? "text-emerald-300" : "text-red-400"}`} aria-live="polite">{msg.text}</p>}

          <div className="segmented" role="group" aria-label="Filter">
            {(
              [
                ["all", "Alle"],
                ["owned", "Hab ich"],
                ["missing", "Fehlen"],
              ] as const
            ).map(([v, l]) => (
              <button key={v} type="button" onClick={() => setFilter(v)} aria-pressed={filter === v} className={`segment flex-1 ${filter === v ? "segment-active" : ""}`}>
                {l}
              </button>
            ))}
          </div>

          {data.sections.map((s) => {
            const cards = s.cards.filter(visible);
            if (!cards.length) return null;
            const count = s.cards.reduce((n, c) => n + c.qty, 0);
            return (
              <section key={s.type} className="space-y-1.5">
                <h2 className="text-sm font-medium text-zinc-300">
                  {s.label} <span className="text-zinc-500 tabular-nums">({count})</span>
                </h2>
                <ul className="surface divide-y divide-white/5 overflow-hidden">
                  {cards.map((c) => {
                    const have = c.owned >= c.qty;
                    return (
                      <li key={c.name}>
                        <button type="button" onClick={() => zoom.open(viewerCards, c.name)} aria-label={`${c.name} ansehen`} className="flex w-full items-center gap-3 p-2 text-left hover:bg-white/5">
                        <span className="shrink-0 w-9 h-[50px] rounded overflow-hidden bg-white/5">
                          {c.image && <Image src={c.image} alt="" width={36} height={50} className="w-full h-full object-cover" />}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">
                            {c.qty > 1 && <span className="tabular-nums text-zinc-400">{c.qty}× </span>}
                            {c.name}
                          </span>
                          <span className="block truncate text-xs">
                            <span className="text-zinc-300 tabular-nums">{c.eur != null ? formatEur(c.eur) : "–"}</span>
                            {c.inDecks.length > 0 && <span className="text-zinc-500"> · in {c.inDecks.join(", ")}</span>}
                            {!have && c.friends.length > 0 && <span className="text-sky-400"> · 👥 {c.friends.join(", ")}</span>}
                          </span>
                        </span>
                        <span className={`shrink-0 text-xs font-medium tabular-nums ${have ? "text-emerald-400" : c.owned > 0 ? "text-amber-300" : "text-zinc-500"}`}>
                          {have ? "✔ hast du" : c.owned > 0 ? `${c.owned}/${c.qty}` : "fehlt"}
                        </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </>
      )}
    </main>
  );
}

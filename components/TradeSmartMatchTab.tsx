"use client";

// Reiter „Smart Match“: je Freund ein Vorschlag – du bekommst Karten von
// deiner Wunschliste aus dessen Sammlung, der Freund bekommt Karten von
// dessen Wunschliste, die du hast. Tauschkarten zuerst, nichts aus Decks oder Side Decks,
// wertmäßig ausgeglichen vorausgewählt. „Als Trade öffnen“ öffnet die
// Trade-Ansicht mit dieser Auswahl als neuen Trade.
import { useCardViewer } from "@/components/ui/useCardViewer";
import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { formatEur } from "@/lib/format";
import { balance, genitive } from "@/lib/tradeView";
import { selectionBasket, selectionSums, type Candidate } from "@/lib/smartMatch";
import { loadSmartMatches, type FriendMatch } from "@/lib/smartMatchData";
import { TONE_CLS, type PickableCard } from "@/components/TradeCardPicker";
import type { Basket } from "@/lib/tradeBasket";

const SHOW = 6;

export type SmartMatchProps = {
  currentUserId: string;
  friends: Array<{ id: string; name: string }>;
  /** Neuen Trade mit einem Freund öffnen, vorbefüllt (Karten, die man bekommt bzw. gibt) */
  onOpenTrade: (partner: { id: string; name: string }, receive?: Basket, give?: Basket) => void;
};

export function TradeSmartMatchTab({ currentUserId, friends, onOpenTrade }: SmartMatchProps) {
  const [rows, setRows] = useState<FriendMatch[] | null>(null);
  const [failed, setFailed] = useState(false);
  const friendKey = friends.map((f) => f.id).join(",");

  useEffect(() => {
    if (!friends.length) return;
    let alive = true;
    setFailed(false);
    loadSmartMatches(currentUserId, friends)
      .then((r) => alive && setRows(r))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUserId, friendKey]);

  if (!friends.length)
    return (
      <p className="surface p-4 text-sm text-zinc-400">
        Smart Match vergleicht eure Wunschlisten – dafür brauchst du zuerst einen bestätigten Freund.{" "}
        <Link href="/friends" className="text-indigo-400 hover:underline">
          Freund hinzufügen
        </Link>
      </p>
    );
  if (failed) return <p className="surface p-4 text-sm text-rose-300">Die Vorschläge konnten nicht geladen werden – bitte später erneut versuchen.</p>;
  if (!rows)
    return (
      <p className="surface p-4 text-sm text-zinc-400" role="status">
        Suche Treffer bei deinen Freunden …
      </p>
    );

  const hits = rows.filter((r) => r.suggestion.get.length || r.suggestion.give.length);
  const none = rows.filter((r) => !r.suggestion.get.length && !r.suggestion.give.length);

  return (
    <div className="space-y-3">
      <p className="text-sm text-zinc-400">Wer hat, was du suchst – und sucht, was du hast? Je Freund ein ausgeglichener Vorschlag, den du anpassen kannst.</p>
      {hits.length === 0 && (
        <p className="surface p-4 text-sm text-zinc-400">
          Gerade keine Treffer: Keiner deiner Freunde hat Karten von deiner Wunschliste übrig, und du hast nichts von ihren Wunschlisten übrig.
        </p>
      )}
      {hits.map((r, i) => (
        <MatchCard key={r.friend.id} row={r} defaultOpen={i === 0} onOpen={(give, receive) => onOpenTrade(r.friend, receive, give)} />
      ))}
      {none.length > 0 && hits.length > 0 && (
        <p className="text-xs text-zinc-500">Ohne Treffer: {none.map((r) => r.friend.name).join(", ")}</p>
      )}

    </div>
  );
}

function MatchCard({ row, defaultOpen, onOpen }: { row: FriendMatch; defaultOpen: boolean; onOpen: (give: Basket, receive: Basket) => void }) {
  const { friend, suggestion: s, shared } = row;
  const p = friend.name;
  const [expanded, setExpanded] = useState(defaultOpen);
  const [sel, setSel] = useState<Set<string>>(() => new Set(s.selected));
  const sums = useMemo(() => selectionSums(s, sel), [s, sel]);
  const bal = balance(sums.get, sums.give);
  const total = sums.get + sums.give;
  const even = bal.fair || Math.abs(bal.diff) <= total * 0.05;
  const label =
    total === 0 ? "nichts ausgewählt" : even ? "ausgeglichen" : bal.diff > 0 ? `+${formatEur(bal.diff)} zu deinen Gunsten` : `${formatEur(-bal.diff)} zu ${genitive(p)} Gunsten`;
  const toggle = (key: string) =>
    setSel((old) => {
      const n = new Set(old);
      if (n.has(key)) n.delete(key);
      else n.add(key);
      return n;
    });
  const skipped = s.skippedGet + s.skippedGive;
  const count = (k: number) => `${k} ${k === 1 ? "Karte" : "Karten"}`;

  return (
    <section className="surface p-3 space-y-3" aria-label={`Vorschlag mit ${p}`}>
      <button type="button" onClick={() => setExpanded((e) => !e)} aria-expanded={expanded} className="w-full flex items-center gap-3 text-left">
        <span className="min-w-0 flex-1">
          <span className="block font-semibold truncate">Vorschlag mit {p}</span>
          <span className="block text-xs text-zinc-400">
            {s.get.length} {s.get.length === 1 ? "Wunsch" : "Wünsche"} bei {p} · {p} sucht {count(s.give.length)} von dir
          </span>
        </span>
        <span className={`shrink-0 text-xs font-semibold ${total === 0 ? "text-zinc-400" : even ? "text-emerald-300" : "text-amber-300"}`}>{label}</span>
        <span className={`shrink-0 text-zinc-500 transition-transform ${expanded ? "rotate-90" : ""}`} aria-hidden>
          ›
        </span>
      </button>

      {expanded && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl bg-white/[0.04] px-3 py-2">
              <div className="text-xs text-zinc-400">Du bekommst</div>
              <div className="text-lg font-bold tabular-nums">{formatEur(sums.get)}</div>
              <div className="text-xs text-zinc-400">{count(sums.getN)}</div>
            </div>
            <div className="rounded-xl bg-white/[0.04] px-3 py-2">
              <div className="text-xs text-zinc-400">Du gibst</div>
              <div className="text-lg font-bold tabular-nums">{formatEur(sums.give)}</div>
              <div className="text-xs text-zinc-400">{count(sums.giveN)}</div>
            </div>
          </div>
          <div className="h-2 rounded-full bg-white/10 flex overflow-hidden" aria-hidden>
            <div className="bg-indigo-500" style={{ width: `${bal.getPct}%` }} />
            <div className="bg-amber-500" style={{ width: `${100 - bal.getPct}%` }} />
          </div>
          {s.selected.length === 0 && s.get.length > 0 && s.give.length > 0 && (
            <p className="text-xs text-amber-300">Kein ausgeglichener Vorschlag möglich – die Werte liegen zu weit auseinander. Wähle selbst aus.</p>
          )}
          <p className="text-xs text-zinc-400">
            Vorausgewählt ist ein möglichst ausgeglichener Tausch. Zuerst Karten, die zum Tausch angeboten sind, danach Karten, die in keinem Deck stecken. Nichts aus Decks oder Side Decks.
          </p>

          <MatchList title={`Du bekommst – von deiner Wunschliste`} tone="text-indigo-300" list={s.get} sel={sel} onToggle={toggle} />
          {!s.get.length &&
            (shared ? (
              <p className="text-xs text-zinc-400">{p} hat nichts von deiner Wunschliste, das in keinem Deck steckt.</p>
            ) : (
              <p className="text-xs text-amber-300">
                {p} hat die Sammlung nicht für dich freigegeben – was {p} von deiner Wunschliste hat, siehst du erst nach einer Freigabe.
              </p>
            ))}
          <MatchList title={`Du gibst – ${p} sucht sie`} tone="text-amber-300" list={s.give} sel={sel} onToggle={toggle} />
          {!s.give.length && <p className="text-xs text-zinc-400">Du hast nichts von {genitive(p)} Wunschliste, das in keinem Deck steckt.</p>}
          {skipped > 0 && (
            <p className="text-xs text-zinc-500">
              {skipped} weitere {skipped === 1 ? "Treffer steckt" : "Treffer stecken"} nur in Decks oder Side Decks – nicht vorgeschlagen.
            </p>
          )}

          <button
            type="button"
            disabled={sums.getN + sums.giveN === 0}
            onClick={() => onOpen(selectionBasket(s.give, sel), selectionBasket(s.get, sel))}
            className="btn-primary w-full"
          >
            Als Trade öffnen
          </button>
        </>
      )}
    </section>
  );
}

function MatchList({
  title,
  tone,
  list,
  sel,
  onToggle,
}: {
  title: string;
  tone: string;
  list: Candidate<PickableCard>[];
  sel: Set<string>;
  onToggle: (key: string) => void;
}) {
  const [all, setAll] = useState(false);
  const zoom = useCardViewer();
  if (!list.length) return null;
  // Ausgewählte immer zeigen, sonst die ersten SHOW
  const shown = all ? list : list.filter((c, i) => i < SHOW || sel.has(c.key));
  const more = list.length - shown.length;
  return (
    <div className="space-y-1">
      <h3 className={`text-sm font-semibold ${tone}`}>{title}</h3>
      <ul className="divide-y divide-white/5">
        {shown.map((c) => (
          <li key={c.key} className="flex items-stretch">
            {/* Häkchen wählt aus, Bild/Name öffnet die Großansicht */}
            <label className="-ml-3 flex w-11 shrink-0 cursor-pointer items-center pl-3">
              <input type="checkbox" checked={sel.has(c.key)} onChange={() => onToggle(c.key)} aria-label={`${c.card.name} auswählen`} className="h-5 w-5 shrink-0 accent-indigo-500" />
            </label>
            <button
              type="button"
              onClick={() => zoom.open(shown.map((x) => ({ ...x.card, key: x.key, quantity: undefined })), c.key)}
              aria-label={`${c.card.name} ansehen`}
              className="flex min-w-0 flex-1 items-center gap-3 rounded-lg py-1.5 text-left active:bg-white/5"
            >
              <span className="relative shrink-0 w-9 h-[3.2rem] rounded-[4px] overflow-hidden bg-zinc-800">
                {c.card.image_url && <Image src={c.card.image_url} alt="" width={36} height={50} className="w-full h-full object-cover" />}
                {c.card.foil && <span className="absolute inset-0 bg-gradient-to-tr from-fuchsia-500/30 via-transparent to-cyan-300/30" aria-hidden />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium break-words">{c.card.name}</span>
                <span className="block text-xs text-zinc-200">{c.why}</span>
                <span className={`block text-xs ${TONE_CLS[c.avail.tone]}`}>{c.avail.text}</span>
              </span>
              <span className="shrink-0 text-sm font-semibold tabular-nums">
                {formatEur(c.value)}
                {c.card.foil && <span className="block text-right text-[11px] font-normal text-fuchsia-300">Foil</span>}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {more > 0 && (
        <button type="button" onClick={() => setAll(true)} className="min-h-[40px] text-sm text-indigo-300 hover:underline">
          Alle {list.length} zeigen
        </button>
      )}
      {zoom.viewer}
    </div>
  );
}

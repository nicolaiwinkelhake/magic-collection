"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { PageHeader } from "@/components/ui/PageHeader";
import { confirmDialog, showError, showToast } from "@/lib/dialogs";
import { haptic } from "@/lib/haptics";
import { formatEur } from "@/lib/format";
import { EventForm, type Friend } from "@/components/EventsClient";
import { CardViewer, type ViewerCard } from "@/components/ui/CardViewer";
import { EventRounds } from "@/components/EventRounds";
import type { EventRound, ParticipantDeck } from "@/lib/eventRounds";
import {
  berlinDay,
  buildPreparation,
  canRemoveParticipant,
  cardCount,
  formatEventDay,
  formatEventTime,
  isParticipant,
  personName,
  relativeDay,
  type EventRow,
  type EventTrade,
  type PrepItem,
  type PrepTrade,
} from "@/lib/events";

export function EventDetailClient({
  me,
  event: e,
  trades,
  friends,
  rounds,
  decks,
}: {
  me: string;
  event: EventRow;
  trades: EventTrade[];
  friends: Friend[];
  rounds: EventRound[];
  decks: ParticipantDeck[];
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const joined = isParticipant(e, me);
  const isCreator = e.created_by === me;
  const addable = friends.filter((f) => !e.participants.some((p) => p.user_id === f.id));
  const prep = useMemo(() => buildPreparation(trades, me), [trades, me]);
  // Am Spieltag (und danach) oder sobald Runden da sind: „Runden“ zuerst
  const [tab, setTab] = useState<"rounds" | "prep">(() =>
    rounds.length > 0 || berlinDay(new Date()) >= berlinDay(new Date(e.starts_at)) ? "rounds" : "prep",
  );

  async function rpc(fn: string, args: Record<string, unknown>, ok: string) {
    const { error } = await createClient().rpc(fn, args);
    if (error) return showError(error.message);
    haptic("success");
    showToast(ok);
    router.refresh();
  }

  async function remove() {
    const ok = await confirmDialog({
      title: "Termin löschen?",
      message: "Der Termin verschwindet für alle Teilnehmer. Die Trades bleiben erhalten.",
      confirmLabel: "Löschen",
      danger: true,
    });
    if (!ok) return;
    const { error } = await createClient().rpc("delete_event", { p_event: e.id });
    if (error) return showError(error.message);
    showToast("Termin gelöscht");
    router.push("/events");
    router.refresh();
  }

  return (
    <main className="page max-w-2xl">
      <Link href="/events" className="text-sm text-zinc-400 hover:text-white">
        ← Termine
      </Link>
      <PageHeader eyebrow={relativeDay(e.starts_at)} title={e.title} />

      {editing ? (
        <div className="surface p-4">
          <EventForm
            friends={friends}
            event={e}
            onDone={() => {
              setEditing(false);
              router.refresh();
            }}
          />
        </div>
      ) : (
        <section className="surface p-4 space-y-2">
          <p className="font-medium">
            📅 {formatEventDay(e.starts_at)} · ab {formatEventTime(e.starts_at)}
          </p>
          <p className={`break-words ${e.location ? "text-zinc-200" : "text-sm text-zinc-500"}`}>
            📍 {e.location ?? (e.created_by === me ? "Ort noch offen – über „Bearbeiten“ eintragen" : "Ort noch offen")}
          </p>
          {e.note && <p className="text-sm text-zinc-400 whitespace-pre-line break-words">{e.note}</p>}
          <p className="text-xs text-zinc-500">Angelegt von {e.created_by === me ? "dir" : personName(e.creator_email)}</p>
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              className={joined ? "btn-secondary" : "btn-primary"}
              onClick={() =>
                joined
                  ? rpc("remove_event_participant", { p_event: e.id, p_user: me }, "Abgesagt")
                  : rpc("add_event_participants", { p_event: e.id, p_users: [me] }, "Du bist dabei")
              }
            >
              {joined ? "Absagen" : "Ich bin dabei"}
            </button>
            {isCreator && (
              <>
                <button className="btn-secondary" onClick={() => setEditing(true)}>
                  Bearbeiten
                </button>
                <button className="btn-danger" onClick={remove}>
                  Löschen
                </button>
              </>
            )}
          </div>
        </section>
      )}

      <section className="surface p-4" aria-labelledby="ev-people">
        <h2 id="ev-people" className="font-semibold">
          Teilnehmer ({e.participants.length})
        </h2>
        <ul className="mt-2 divide-y divide-white/5">
          {e.participants.map((p) => (
            <li key={p.user_id} className="flex items-center gap-3 py-2">
              <span className="grid place-items-center shrink-0 w-8 h-8 rounded-full bg-gradient-to-br from-indigo-400 to-fuchsia-500 text-xs font-semibold uppercase" aria-hidden>
                {personName(p.email)[0]}
              </span>
              <span className="min-w-0 flex-1 truncate">
                {p.user_id === me ? "Du" : personName(p.email)}
                {p.user_id === e.created_by && <span className="ml-1.5 text-xs text-zinc-500">hat eingeladen</span>}
              </span>
              {canRemoveParticipant(e, p, me) && (
                <button
                  className="icon-btn hit relative w-8 h-8 text-sm"
                  aria-label={p.user_id === me ? "Absagen" : `${personName(p.email)} entfernen`}
                  onClick={() =>
                    rpc("remove_event_participant", { p_event: e.id, p_user: p.user_id }, p.user_id === me ? "Abgesagt" : "Entfernt")
                  }
                >
                  ✕
                </button>
              )}
            </li>
          ))}
        </ul>
        {addable.length > 0 && (
          <div className="mt-3">
            <p className="text-xs text-zinc-400">Freunde hinzufügen</p>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {addable.map((f) => (
                <button
                  key={f.id}
                  className="chip"
                  onClick={() => rpc("add_event_participants", { p_event: e.id, p_users: [f.id] }, `${personName(f.email)} hinzugefügt`)}
                >
                  <span className="truncate">+ {personName(f.email)}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      <div className="segmented" role="tablist" aria-label="Bereiche des Termins">
        {(
          [
            ["rounds", `Runden${rounds.length ? ` (${rounds.length})` : ""}`],
            ["prep", "Vorbereitung"],
          ] as const
        ).map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={`segment ${tab === k ? "segment-active" : ""}`} onClick={() => setTab(k)}>
            {label}
          </button>
        ))}
      </div>

      {tab === "rounds" ? (
        <EventRounds
          eventId={e.id}
          eventStartsAt={e.starts_at}
          me={me}
          joined={joined}
          participants={e.participants}
          rounds={rounds}
          decks={decks}
        />
      ) : (
        <Preparation eventId={e.id} joined={joined} prep={prep} />
      )}
    </main>
  );
}

// Antippen von Bild oder Name öffnet die Kartenansicht (Pflicht für jede Kartenliste)
const OpenCard = createContext<(i: PrepItem) => void>(() => {});

function Preparation({ eventId, joined, prep }: { eventId: string; joined: boolean; prep: ReturnType<typeof buildPreparation> }) {
  // Häkchen „eingepackt“ nur auf diesem Gerät
  const key = `event-packed-${eventId}`;
  const [packed, setPacked] = useState<Set<string>>(new Set());
  useEffect(() => {
    try {
      setPacked(new Set(JSON.parse(localStorage.getItem(key) ?? "[]")));
    } catch {}
  }, [key]);
  const toggle = (id: string) =>
    setPacked((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      try {
        localStorage.setItem(key, JSON.stringify([...n]));
      } catch {}
      return n;
    });

  const empty = prep.mine.length === 0 && prep.others.length === 0;

  // Alle Karten der Vorbereitung zum Durchwischen, jede Position einmal
  const viewerItems = useMemo(() => {
    const seen = new Set<string>();
    const all: PrepItem[] = [
      ...prep.bring,
      ...prep.receive,
      ...[...prep.mine, ...prep.others].flatMap((t) => [...t.aGives, ...t.bGives]),
    ];
    return all.filter((i) => (seen.has(i.id) ? false : (seen.add(i.id), true)));
  }, [prep]);
  const viewerCards: ViewerCard[] = viewerItems.map((i) => ({
    key: i.id,
    name: i.name,
    image_url: i.image_url,
    price_eur: i.foil ? null : i.price,
    price_eur_foil: i.foil ? i.price : null,
    foil: !!i.foil,
    quantity: Math.max(1, i.quantity ?? 1),
    scryfall_id: i.scryfall_id,
  }));
  const [viewing, setViewing] = useState<number | null>(null);
  const open = (i: PrepItem) => {
    const idx = viewerItems.findIndex((v) => v.id === i.id);
    if (idx >= 0) setViewing(idx);
  };

  return (
    <OpenCard.Provider value={open}>
    {viewing !== null && viewerCards[viewing] && (
      <CardViewer cards={viewerCards} index={viewing} onIndexChange={setViewing} onClose={() => setViewing(null)} />
    )}
    <section className="space-y-3" aria-label="Vorbereitung">
      <p className="text-sm text-zinc-400">Karten aus vereinbarten Trades zwischen den Teilnehmern – die werden beim Treffen getauscht.</p>

      {!joined ? (
        <p className="surface p-4 text-sm text-zinc-400">Sag zu, um zu sehen, welche Karten bei diesem Treffen getauscht werden.</p>
      ) : empty ? (
        <div className="surface p-4 text-sm text-zinc-400">
          Noch keine vereinbarten Trades zwischen den Teilnehmern.{" "}
          <Link href="/trades" className="text-indigo-300 hover:text-indigo-200">
            Zu den Trades →
          </Link>
        </div>
      ) : (
        <>
          {prep.bring.length > 0 && (
            <div className="surface p-4">
              <h3 className="font-semibold">
                Du bringst mit <span className="text-sm font-normal text-zinc-400">· {cardCount(prep.bring)}</span>
              </h3>
              <p className="text-xs text-zinc-500">
                Abhaken, was eingepackt ist ({prep.bring.filter((i) => packed.has(i.id)).length}/{prep.bring.length})
              </p>
              <ul className="mt-2 divide-y divide-white/5">
                {prep.bring.map((i) => (
                  <li key={i.id}>
                    <div className="flex items-center gap-3 py-2">
                      <label className="-m-2.5 grid shrink-0 place-items-center p-2.5 cursor-pointer">
                        <input
                          type="checkbox"
                          className="w-5 h-5 accent-indigo-500"
                          checked={packed.has(i.id)}
                          onChange={() => toggle(i.id)}
                          aria-label={`${i.name} eingepackt`}
                        />
                      </label>
                      <CardLine item={i} extra={`an ${i.to}`} done={packed.has(i.id)} />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {prep.receive.length > 0 && (
            <div className="surface p-4">
              <h3 className="font-semibold">
                Du bekommst <span className="text-sm font-normal text-zinc-400">· {cardCount(prep.receive)}</span>
              </h3>
              <ul className="mt-2 divide-y divide-white/5">
                {prep.receive.map((i) => (
                  <li key={i.id} className="py-2">
                    <CardLine item={i} extra={`von ${i.from}`} />
                  </li>
                ))}
              </ul>
            </div>
          )}

          {prep.mine.length > 0 && (
            <div className="space-y-2">
              <h3 className="font-semibold">Deine vereinbarten Trades</h3>
              {prep.mine.map((t) => (
                <TradeBlock key={t.id} t={t} mine />
              ))}
            </div>
          )}

          {prep.others.length > 0 && (
            <div className="space-y-2">
              <h3 className="font-semibold">Weitere Trades in der Runde</h3>
              {prep.others.map((t) => (
                <TradeBlock key={t.id} t={t} />
              ))}
            </div>
          )}
        </>
      )}
    </section>
    </OpenCard.Provider>
  );
}

function TradeBlock({ t, mine = false }: { t: PrepTrade; mine?: boolean }) {
  const aLabel = mine ? "Du gibst" : `${t.a.name} gibt`;
  const bLabel = `${t.b.name} gibt`;
  return (
    <article className="surface p-4">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <p className="min-w-0 flex-1 font-medium break-words">
          {mine ? `Mit ${t.b.name}` : `${t.a.name} ⇄ ${t.b.name}`}
          {t.name ? <span className="text-zinc-400 font-normal"> · {t.name}</span> : null}
        </p>
        {mine && (
          <Link href={`/trades?open=${t.id}`} className="text-sm text-indigo-300 hover:text-indigo-200">
            Trade öffnen →
          </Link>
        )}
      </div>
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        <Side label={aLabel} items={t.aGives} value={t.aValue} />
        <Side label={bLabel} items={t.bGives} value={t.bValue} />
      </div>
    </article>
  );
}

function Side({ label, items, value }: { label: string; items: PrepItem[]; value: number }) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-zinc-400">
        {label} · {cardCount(items)} · {formatEur(value)}
      </p>
      {items.length === 0 ? (
        <p className="text-sm text-zinc-500 py-1">nichts</p>
      ) : (
        <ul className="divide-y divide-white/5">
          {items.map((i) => (
            <li key={i.id} className="py-1.5">
              <CardLine item={i} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function CardLine({ item: i, extra, done = false }: { item: PrepItem; extra?: string; done?: boolean }) {
  const q = Math.max(1, i.quantity ?? 1);
  const open = useContext(OpenCard);
  return (
    <button
      type="button"
      onClick={() => open(i)}
      className="flex min-w-0 flex-1 items-center gap-3 text-left rounded-lg active:bg-white/5"
      aria-label={`${i.name} ansehen`}
    >
      {i.image_url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={i.image_url} alt="" loading="lazy" className="w-9 h-[50px] shrink-0 rounded-[4px] object-cover bg-white/5" />
      ) : (
        <span className="w-9 h-[50px] shrink-0 rounded-[4px] bg-white/5" aria-hidden />
      )}
      <span className="min-w-0 flex-1">
        <span className={`block text-sm truncate ${done ? "line-through text-zinc-500" : ""}`}>
          {q > 1 ? `${q}× ` : ""}
          {i.name}
        </span>
        <span className="block text-xs text-zinc-500 truncate">
          {i.foil ? <span className="text-amber-300">Foil · </span> : null}
          {formatEur(i.price)}
          {extra ? ` · ${extra}` : ""}
        </span>
      </span>
    </button>
  );
}

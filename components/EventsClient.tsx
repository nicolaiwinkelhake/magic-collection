"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/States";
import { showError, showToast } from "@/lib/dialogs";
import { haptic } from "@/lib/haptics";
import {
  berlinToIso,
  formatEventDay,
  formatEventTime,
  isParticipant,
  isoToBerlin,
  nextSaturday,
  personName,
  relativeDay,
  splitEvents,
  type EventRow,
} from "@/lib/events";

export type Friend = { id: string; email: string };

// Termine: kommende Treffen im Freundeskreis. Jeder kann einen Termin anlegen,
// Teilnehmer hinzufügen oder selbst zusagen. Details + Vorbereitung unter /events/[id].
export function EventsClient({ me, events, friends }: { me: string; events: EventRow[]; friends: Friend[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [showPast, setShowPast] = useState(false);
  const { upcoming, past } = splitEvents(events);

  async function toggleJoin(e: EventRow) {
    const sb = createClient();
    const joined = isParticipant(e, me);
    const { error } = joined
      ? await sb.rpc("remove_event_participant", { p_event: e.id, p_user: me })
      : await sb.rpc("add_event_participants", { p_event: e.id, p_users: [me] });
    if (error) return showError(error.message);
    haptic("success");
    showToast(joined ? "Abgesagt" : "Du bist dabei");
    router.refresh();
  }

  return (
    <main className="page max-w-2xl">
      <PageHeader title="Termine" subtitle="Die nächsten Treffen im Freundeskreis" />

      <div className="surface p-4">
        <button onClick={() => setOpen(!open)} aria-expanded={open} className="w-full flex items-center gap-3 text-left font-medium">
          <span className="grid place-items-center w-8 h-8 rounded-full bg-gradient-to-br from-indigo-400 to-indigo-600 shadow-glow text-lg leading-none" aria-hidden>
            {open ? "−" : "+"}
          </span>
          <span className="flex-1">Neuen Termin anlegen</span>
          <span className={`text-zinc-500 transition ${open ? "rotate-180" : ""}`} aria-hidden>▾</span>
        </button>
        {open && (
          <div className="mt-3">
            <EventForm
              friends={friends}
              onDone={(id) => {
                setOpen(false);
                if (id) router.push(`/events/${id}`);
                router.refresh();
              }}
            />
          </div>
        )}
      </div>

      {upcoming.length === 0 ? (
        <EmptyState icon="📅" title="Kein Termin geplant" hint="Lege das nächste Treffen an – deine Freunde sehen es sofort." />
      ) : (
        <section className="space-y-3" aria-label="Kommende Termine">
          {upcoming.map((e) => (
            <EventCard key={e.id} event={e} me={me} onToggleJoin={() => toggleJoin(e)} />
          ))}
        </section>
      )}

      {past.length > 0 && (
        <section>
          <button onClick={() => setShowPast((v) => !v)} aria-expanded={showPast} className="chip">
            Vergangene Termine ({past.length}) <span aria-hidden>{showPast ? "▴" : "▾"}</span>
          </button>
          {showPast && (
            <div className="mt-3 space-y-3 opacity-70">
              {past.map((e) => (
                <EventCard key={e.id} event={e} me={me} />
              ))}
            </div>
          )}
        </section>
      )}
    </main>
  );
}

function EventCard({ event: e, me, onToggleJoin }: { event: EventRow; me: string; onToggleJoin?: () => void }) {
  const joined = isParticipant(e, me);
  const d = new Date(e.starts_at);
  const day = new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", day: "numeric" }).format(d);
  const month = new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", month: "short" }).format(d);
  return (
    <article className="surface p-4">
      <Link href={`/events/${e.id}`} className="flex gap-3 min-w-0">
        <span className="grid shrink-0 place-items-center w-14 h-14 rounded-2xl bg-gradient-to-br from-indigo-500/30 to-fuchsia-500/20 border border-white/10 text-center leading-none">
          <span>
            <span className="block text-xl font-bold">{day}</span>
            <span className="block text-xs uppercase text-zinc-300">{month}</span>
          </span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold truncate">{e.title}</span>
          <span className="block text-sm text-zinc-400">
            {formatEventDay(e.starts_at)} · {formatEventTime(e.starts_at)}
          </span>
          <span className="block text-xs text-indigo-300">{relativeDay(e.starts_at)}</span>
          <span className={`mt-0.5 block text-sm break-words ${e.location ? "text-zinc-200" : "text-zinc-500"}`}>
            📍 {e.location ?? "Ort noch offen"}
          </span>
        </span>
      </Link>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="min-w-0 flex-1 text-sm text-zinc-400 break-words">
          👥 {e.participants.length === 0 ? "Noch niemand" : e.participants.map((p) => (p.user_id === me ? "du" : personName(p.email))).join(", ")}
        </span>
        {onToggleJoin && (
          <button onClick={onToggleJoin} className={joined ? "chip chip-active" : "chip"} aria-pressed={joined}>
            {joined ? "✓ Dabei" : "Ich bin dabei"}
          </button>
        )}
      </div>
    </article>
  );
}

/** Formular für neue und bestehende Termine. Bei neuen Terminen Teilnehmer wählbar (Standard: alle Freunde). */
export function EventForm({
  friends,
  event,
  onDone,
}: {
  friends: Friend[];
  event?: EventRow;
  onDone: (id?: string) => void;
}) {
  const init = event ? isoToBerlin(event.starts_at) : { date: nextSaturday(), time: "09:00" };
  const [title, setTitle] = useState(event?.title ?? "Magic-Treffen");
  const [date, setDate] = useState(init.date);
  const [time, setTime] = useState(init.time);
  const [location, setLocation] = useState(event?.location ?? "");
  const [note, setNote] = useState(event?.note ?? "");
  const [picked, setPicked] = useState<Set<string>>(() => new Set(friends.map((f) => f.id)));
  const [busy, setBusy] = useState(false);

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    if (!title.trim() || !location.trim() || !date || !time) return;
    setBusy(true);
    const sb = createClient();
    const starts = berlinToIso(date, time);
    const res = event
      ? await sb.rpc("update_event", { p_event: event.id, p_title: title, p_starts_at: starts, p_location: location, p_note: note })
      : await sb.rpc("create_event", {
          p_title: title,
          p_starts_at: starts,
          p_location: location,
          p_note: note,
          p_participants: [...picked],
        });
    setBusy(false);
    if (res.error) return showError(res.error.message);
    haptic("success");
    showToast(event ? "Termin geändert" : "Termin angelegt");
    onDone(event ? event.id : (res.data as string));
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <label className="block">
        <span className="text-xs text-zinc-400">Titel</span>
        <input className="input mt-1" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} required />
      </label>
      <label className="block">
        <span className="text-xs text-zinc-400">Wo?</span>
        <input
          className="input mt-1"
          value={location}
          onChange={(e) => setLocation(e.target.value)}
          placeholder="z. B. bei Nils"
          maxLength={120}
          required
        />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="block min-w-0">
          <span className="text-xs text-zinc-400">Tag</span>
          <input type="date" className="input mt-1" value={date} onChange={(e) => setDate(e.target.value)} required />
        </label>
        <label className="block min-w-0">
          <span className="text-xs text-zinc-400">Ab</span>
          <input type="time" className="input mt-1" value={time} onChange={(e) => setTime(e.target.value)} required />
        </label>
      </div>
      <label className="block">
        <span className="text-xs text-zinc-400">Notiz (optional)</span>
        <textarea className="input mt-1" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Was mitbringen, Format …" />
      </label>
      {!event && friends.length > 0 && (
        <fieldset>
          <legend className="text-xs text-zinc-400">Teilnehmer (du bist automatisch dabei)</legend>
          <div className="mt-1.5 flex flex-wrap gap-2">
            {friends.map((f) => {
              const on = picked.has(f.id);
              return (
                <button
                  type="button"
                  key={f.id}
                  aria-pressed={on}
                  onClick={() =>
                    setPicked((s) => {
                      const n = new Set(s);
                      if (on) n.delete(f.id);
                      else n.add(f.id);
                      return n;
                    })
                  }
                  className={`chip ${on ? "chip-active" : ""}`}
                >
                  <span className="truncate">{on ? "✓ " : ""}{personName(f.email)}</span>
                </button>
              );
            })}
          </div>
        </fieldset>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="btn-primary flex-1" disabled={busy}>
          {event ? "Speichern" : "Termin anlegen"}
        </button>
        <button type="button" className="btn-secondary" onClick={() => onDone()}>
          Abbrechen
        </button>
      </div>
    </form>
  );
}

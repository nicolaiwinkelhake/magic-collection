"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { CardViewer, type ViewerCard } from "@/components/ui/CardViewer";
import { confirmDialog, showError, showToast } from "@/lib/dialogs";
import { haptic } from "@/lib/haptics";
import { berlinDay, personName, type EventParticipant } from "@/lib/events";
import {
  DURATION_CHOICES,
  MEDALS,
  byPlacement,
  elapsedMin,
  formatDuration,
  newRoundDraft,
  placementLabel,
  setPlacement,
  standings,
  type DraftPlayer,
  type EventRound,
  type ParticipantDeck,
  type RoundPlayer,
} from "@/lib/eventRounds";

// Runden eines Termins: wer mit welchem Deck gespielt hat, Platzierung und Dauer.
// Jeder Teilnehmer kann Runden erfassen und ändern.
export function EventRounds({
  eventId,
  eventStartsAt,
  me,
  joined,
  participants,
  rounds,
  decks,
}: {
  eventId: string;
  eventStartsAt: string;
  me: string;
  joined: boolean;
  participants: EventParticipant[];
  rounds: EventRound[];
  decks: ParticipantDeck[];
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<EventRound | "new" | null>(null);
  const [viewing, setViewing] = useState<number | null>(null);
  const [now, setNow] = useState(() => new Date());
  const running = rounds.some((r) => r.duration_min == null);
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, [running]);

  const name = (uid: string) => {
    if (uid === me) return "Du";
    const p = participants.find((x) => x.user_id === uid);
    return p ? personName(p.email) : "Ehemals dabei";
  };

  // Commander aller Runden zum Durchwischen (Pflicht: Karten antippbar)
  const viewerCards: ViewerCard[] = useMemo(
    () =>
      rounds.flatMap((r) =>
        byPlacement(r.players)
          .filter((p) => p.commander_name)
          .map((p) => ({ key: `${r.id}-${p.user_id}`, name: p.commander_name!, image_url: p.commander_image_url })),
      ),
    [rounds],
  );
  const openCommander = (r: EventRound, p: RoundPlayer) => {
    const i = viewerCards.findIndex((c) => c.key === `${r.id}-${p.user_id}`);
    if (i >= 0) setViewing(i);
  };

  async function finish(r: EventRound) {
    const { data, error } = await createClient().rpc("finish_event_round", { p_round: r.id });
    if (error) return showError(error.message);
    haptic("success");
    showToast(`Runde beendet · ${formatDuration(data as number)}`);
    router.refresh();
  }

  async function remove(r: EventRound, n: number) {
    const ok = await confirmDialog({ title: `Runde ${n} löschen?`, message: "Spieler, Decks und Platzierungen dieser Runde gehen verloren.", confirmLabel: "Löschen", danger: true });
    if (!ok) return;
    const { error } = await createClient().rpc("delete_event_round", { p_round: r.id });
    if (error) return showError(error.message);
    showToast("Runde gelöscht");
    router.refresh();
  }

  if (!joined) {
    return <p className="surface p-4 text-sm text-zinc-400">Sag zu, um Runden zu sehen und zu erfassen.</p>;
  }

  const table = standings(rounds);

  return (
    <div className="space-y-3">
      {viewing !== null && viewerCards[viewing] && (
        <CardViewer cards={viewerCards} index={viewing} onIndexChange={setViewing} onClose={() => setViewing(null)} />
      )}

      {editing === "new" ? (
        <RoundEditor
          eventId={eventId}
          participants={participants}
          decks={decks}
          name={name}
          initial={newRoundDraft(participants.map((p) => p.user_id), rounds, decks)}
          startedAt={() =>
            berlinDay(new Date()) === berlinDay(new Date(eventStartsAt))
              ? new Date().toISOString()
              : new Date(Date.parse(eventStartsAt) + rounds.length * 60_000).toISOString()
          }
          isNew
          onDone={() => {
            setEditing(null);
            router.refresh();
          }}
        />
      ) : (
        <button className="btn-primary w-full" onClick={() => setEditing("new")}>
          + Neue Runde
        </button>
      )}

      {table.length > 0 && rounds.length > 1 && (
        <div className="surface p-4">
          <h3 className="font-semibold">Tabelle</h3>
          <table className="mt-2 w-full text-sm">
            <thead>
              <tr className="text-xs text-zinc-500">
                <th className="text-left font-normal py-1">Spieler</th>
                <th className="text-right font-normal pl-3">Siege</th>
                <th className="text-right font-normal pl-3">Runden</th>
                <th className="text-right font-normal pl-3 whitespace-nowrap" title="Durchschnittlicher Platz">Ø Pl.</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {table.map((s, i) => (
                <tr key={s.user_id}>
                  <td className="py-1.5 max-w-0 w-full truncate">
                    {MEDALS[i + 1] && s.wins > 0 ? `${MEDALS[i + 1]} ` : ""}
                    {name(s.user_id)}
                  </td>
                  <td className="text-right tabular-nums pl-3">{s.wins}</td>
                  <td className="text-right tabular-nums pl-3">{s.played}</td>
                  <td className="text-right tabular-nums pl-3">{s.avg?.toLocaleString("de-DE") ?? "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {rounds.length === 0 && editing !== "new" && (
        <p className="surface p-4 text-sm text-zinc-400">Noch keine Runde erfasst. Tipp auf „Neue Runde“ – Spieler und Decks der letzten Runde werden übernommen.</p>
      )}

      {[...rounds]
        .map((r, i) => ({ r, n: i + 1 }))
        .reverse()
        .map(({ r, n }) =>
          editing !== "new" && editing?.id === r.id ? (
            <RoundEditor
              key={r.id}
              eventId={eventId}
              participants={participants}
              decks={decks}
              name={name}
              round={r}
              initial={r.players.map((p) => ({ user_id: p.user_id, deck_id: p.deck_id, deck_name: p.deck_id ? "" : p.deck_name ?? "", placement: p.placement }))}
              onDone={() => {
                setEditing(null);
                router.refresh();
              }}
            />
          ) : (
            <article key={r.id} className="surface p-4">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <h3 className="font-semibold">Runde {n}</h3>
                <span className="text-sm text-zinc-400">
                  ·{" "}
                  {r.duration_min == null ? (
                    <span className="text-emerald-300">⏱ läuft seit {formatDuration(elapsedMin(r.started_at, now)) === "–" ? "gerade" : formatDuration(elapsedMin(r.started_at, now))}</span>
                  ) : (
                    formatDuration(r.duration_min)
                  )}
                </span>
                <span className="ml-auto flex gap-2">
                  {r.duration_min == null && (
                    <button className="chip chip-active" onClick={() => finish(r)}>
                      Beenden
                    </button>
                  )}
                  <button className="icon-btn hit relative w-9 h-9 text-sm" aria-label={`Runde ${n} bearbeiten`} onClick={() => setEditing(r)}>
                    ✎
                  </button>
                  <button className="icon-btn hit relative w-9 h-9 text-sm" aria-label={`Runde ${n} löschen`} onClick={() => remove(r, n)}>
                    🗑
                  </button>
                </span>
              </div>
              <ul className="mt-2 divide-y divide-white/5">
                {byPlacement(r.players).map((p) => (
                  <li key={p.user_id} className="flex items-center gap-3 py-2">
                    <span className={`w-11 shrink-0 text-sm tabular-nums ${p.placement === 1 ? "font-semibold text-amber-300" : "text-zinc-400"}`}>
                      {placementLabel(p.placement) || "–"}
                    </span>
                    {p.commander_image_url ? (
                      <button type="button" onClick={() => openCommander(r, p)} className="shrink-0" aria-label={`${p.commander_name} ansehen`}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={p.commander_image_url} alt="" loading="lazy" className="w-9 h-[50px] rounded-[4px] object-cover bg-white/5" />
                      </button>
                    ) : (
                      <span className="w-9 h-[50px] shrink-0 rounded-[4px] bg-white/5 grid place-items-center text-xs text-zinc-500" aria-hidden>
                        ?
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{name(p.user_id)}</span>
                      {p.commander_name ? (
                        <button type="button" onClick={() => openCommander(r, p)} className="block max-w-full truncate text-left text-xs text-zinc-400">
                          {p.deck_name ?? p.commander_name}
                          {p.deck_name && p.deck_name !== p.commander_name ? ` · ${p.commander_name}` : ""}
                        </button>
                      ) : (
                        <span className="block truncate text-xs text-zinc-500">{p.deck_name || "Deck nicht angegeben"}</span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
              {r.note && <p className="mt-1 text-sm text-zinc-400 whitespace-pre-line break-words">{r.note}</p>}
            </article>
          ),
        )}
    </div>
  );
}

const OTHER = "__other__";

function RoundEditor({
  eventId,
  participants,
  decks,
  name,
  initial,
  round,
  startedAt,
  isNew = false,
  onDone,
}: {
  eventId: string;
  participants: EventParticipant[];
  decks: ParticipantDeck[];
  name: (uid: string) => string;
  initial: DraftPlayer[];
  round?: EventRound;
  startedAt?: () => string;
  isNew?: boolean;
  onDone: () => void;
}) {
  const [players, setPlayers] = useState<DraftPlayer[]>(initial);
  // „Anderes Deck“ als Freitext gewählt
  const [freeText, setFreeText] = useState<Set<string>>(() => new Set(initial.filter((p) => !p.deck_id && p.deck_name).map((p) => p.user_id)));
  // null = läuft noch (nur bei neuen Runden)
  const [duration, setDuration] = useState<number | null>(round ? round.duration_min : null);
  const [note, setNote] = useState(round?.note ?? "");
  const [busy, setBusy] = useState(false);

  const decksOf = (uid: string) => decks.filter((d) => d.user_id === uid);
  const inRound = (uid: string) => players.some((p) => p.user_id === uid);

  function togglePlayer(uid: string) {
    setPlayers((ps) =>
      ps.some((p) => p.user_id === uid)
        ? ps.filter((p) => p.user_id !== uid)
        : [...ps, { user_id: uid, deck_id: decksOf(uid)[0]?.id ?? null, deck_name: "", placement: null }],
    );
  }
  const update = (uid: string, patch: Partial<DraftPlayer>) => setPlayers((ps) => ps.map((p) => (p.user_id === uid ? { ...p, ...patch } : p)));

  async function save() {
    if (players.length === 0) return showError("Mindestens ein Spieler");
    setBusy(true);
    const { error } = await createClient().rpc("save_event_round", {
      p_event: eventId,
      p_round: round?.id ?? null,
      p_started_at: round ? round.started_at : startedAt?.() ?? new Date().toISOString(),
      p_duration_min: duration,
      p_note: note,
      p_players: players.map((p) => ({
        user_id: p.user_id,
        deck_id: freeText.has(p.user_id) ? null : p.deck_id,
        deck_name: freeText.has(p.user_id) || !p.deck_id ? p.deck_name : null,
        placement: p.placement,
      })),
    });
    setBusy(false);
    if (error) return showError(error.message);
    haptic("success");
    showToast(round ? "Runde gespeichert" : duration == null ? "Runde gestartet" : "Runde erfasst");
    onDone();
  }

  const n = players.length;
  const customDuration = duration != null && !(DURATION_CHOICES as readonly number[]).includes(duration);

  return (
    <div className="surface-strong p-4 space-y-4">
      <h3 className="font-semibold">{round ? "Runde bearbeiten" : "Neue Runde"}</h3>

      <fieldset>
        <legend className="text-xs text-zinc-400">Wer spielt mit?</legend>
        <div className="mt-1.5 flex flex-wrap gap-2">
          {participants.map((p) => {
            const on = inRound(p.user_id);
            return (
              <button key={p.user_id} type="button" aria-pressed={on} className={`chip ${on ? "chip-active" : ""}`} onClick={() => togglePlayer(p.user_id)}>
                <span className="truncate">
                  {on ? "✓ " : ""}
                  {name(p.user_id)}
                </span>
              </button>
            );
          })}
        </div>
      </fieldset>

      {players.length > 0 && (
        <div className="space-y-3">
          <p className="text-xs text-zinc-400">Deck und Platz je Spieler – Platz antippen (nochmal tippen nimmt ihn weg)</p>
          {players.map((p) => {
            const own = decksOf(p.user_id);
            const free = freeText.has(p.user_id) || own.length === 0;
            return (
              <div key={p.user_id} className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-3 space-y-2">
                <p className="font-medium truncate">{name(p.user_id)}</p>
                {own.length > 0 && (
                  <select
                    className="input"
                    aria-label={`Deck von ${name(p.user_id)}`}
                    value={free ? OTHER : p.deck_id ?? ""}
                    onChange={(e) => {
                      const v = e.target.value;
                      setFreeText((s) => {
                        const nx = new Set(s);
                        if (v === OTHER) nx.add(p.user_id);
                        else nx.delete(p.user_id);
                        return nx;
                      });
                      if (v !== OTHER) update(p.user_id, { deck_id: v || null });
                    }}
                  >
                    <option value="">Deck wählen …</option>
                    {own.map((d) => (
                      <option key={d.id} value={d.id}>
                        {!d.commander_name || d.name === d.commander_name ? d.name : `${d.name} (${d.commander_name})`}
                      </option>
                    ))}
                    <option value={OTHER}>Anderes Deck …</option>
                  </select>
                )}
                {free && (
                  <input
                    className="input"
                    placeholder="Deck oder Commander"
                    aria-label={`Deck von ${name(p.user_id)}`}
                    value={p.deck_name}
                    onChange={(e) => update(p.user_id, { deck_name: e.target.value })}
                    maxLength={120}
                  />
                )}
                <div className="flex flex-wrap gap-1.5" role="group" aria-label={`Platz von ${name(p.user_id)}`}>
                  {Array.from({ length: n }, (_, i) => i + 1).map((place) => (
                    <button
                      key={place}
                      type="button"
                      aria-pressed={p.placement === place}
                      onClick={() => setPlayers((ps) => setPlacement(ps, p.user_id, place))}
                      className={`chip min-w-[3rem] justify-center ${p.placement === place ? "chip-active" : ""}`}
                    >
                      {MEDALS[place] ? `${MEDALS[place]} ` : ""}
                      {place}.
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <fieldset>
        <legend className="text-xs text-zinc-400">Dauer</legend>
        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          {(isNew || round?.duration_min == null) && (
            <button type="button" aria-pressed={duration == null} className={`chip ${duration == null ? "chip-active" : ""}`} onClick={() => setDuration(null)}>
              ⏱ Läuft noch
            </button>
          )}
          {DURATION_CHOICES.map((m) => (
            <button key={m} type="button" aria-pressed={duration === m} className={`chip ${duration === m ? "chip-active" : ""}`} onClick={() => setDuration(m)}>
              {formatDuration(m)}
            </button>
          ))}
          <label className={`chip gap-1 ${customDuration ? "chip-active" : ""}`}>
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={1440}
              placeholder="…"
              aria-label="Dauer in Minuten"
              className="w-12 bg-transparent text-right outline-none"
              value={customDuration ? duration ?? "" : ""}
              onChange={(e) => {
                const v = parseInt(e.target.value, 10);
                setDuration(Number.isFinite(v) && v > 0 ? Math.min(1440, v) : null);
              }}
            />
            Min
          </label>
        </div>
        {duration == null && <p className="mt-1.5 text-xs text-zinc-500">Die Uhr läuft ab jetzt – „Beenden“ an der Runde trägt die Dauer ein.</p>}
      </fieldset>

      <label className="block">
        <span className="text-xs text-zinc-400">Notiz (optional)</span>
        <input className="input mt-1" value={note} onChange={(e) => setNote(e.target.value)} placeholder="z. B. Combo-Sieg in Runde 7" maxLength={300} />
      </label>

      <div className="flex flex-wrap gap-2">
        <button className="btn-primary flex-1" onClick={save} disabled={busy}>
          {round ? "Speichern" : duration == null ? "Runde starten" : "Runde speichern"}
        </button>
        <button className="btn-secondary" onClick={onDone}>
          Abbrechen
        </button>
      </div>
    </div>
  );
}

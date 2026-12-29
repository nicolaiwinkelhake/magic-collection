// Runden eines Termins (rein, getestet): Dauer-Texte, Platzierungen,
// Vorbelegung neuer Runden und eine kleine Tabelle über alle Runden.

export type RoundPlayer = {
  user_id: string;
  deck_id: string | null;
  deck_name: string | null;
  commander_name: string | null;
  commander_image_url: string | null;
  placement: number | null;
};

export type EventRound = {
  id: string;
  started_at: string;
  duration_min: number | null;
  note: string | null;
  created_by: string | null;
  players: RoundPlayer[];
};

export type ParticipantDeck = {
  id: string;
  user_id: string;
  name: string;
  commander_name: string | null;
  commander_image_url: string | null;
};

/** „45 Min“, „1 Std“, „1 Std 20 Min“ */
export function formatDuration(min: number | null | undefined): string {
  if (min == null || min <= 0) return "–";
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  if (h === 0) return `${m} Min`;
  return m === 0 ? `${h} Std` : `${h} Std ${m} Min`;
}

/** Minuten seit Beginn (mindestens 0) */
export function elapsedMin(startedIso: string, now: Date = new Date()): number {
  return Math.max(0, Math.round((now.getTime() - Date.parse(startedIso)) / 60_000));
}

export const MEDALS: Record<number, string> = { 1: "🥇", 2: "🥈", 3: "🥉" };

/** „🥇 1.“ / „4.“ */
export function placementLabel(p: number | null | undefined): string {
  if (!p) return "";
  return MEDALS[p] ? `${MEDALS[p]} ${p}.` : `${p}.`;
}

/** Platzierte zuerst (aufsteigend), dann Spieler ohne Platz in Sitzreihenfolge */
export function byPlacement<T extends { placement: number | null }>(players: T[]): T[] {
  return players
    .map((p, i) => ({ p, i }))
    .sort((a, b) => (a.p.placement ?? 99) - (b.p.placement ?? 99) || a.i - b.i)
    .map((x) => x.p);
}

export type DraftPlayer = { user_id: string; deck_id: string | null; deck_name: string; placement: number | null };

/**
 * Vorbelegung einer neuen Runde: dieselben Spieler wie in der letzten Runde
 * (sonst alle Teilnehmer), jeweils mit dem zuletzt gespielten Deck; ohne
 * frühere Runde das erste eigene Deck. Platzierungen leer.
 */
export function newRoundDraft(participants: string[], rounds: EventRound[], decks: ParticipantDeck[]): DraftPlayer[] {
  const sorted = [...rounds].sort((a, b) => a.started_at.localeCompare(b.started_at));
  const last = sorted[sorted.length - 1];
  const ids = last ? last.players.map((p) => p.user_id).filter((id) => participants.includes(id)) : participants;
  return (ids.length ? ids : participants).map((uid) => {
    let prev: RoundPlayer | undefined;
    for (const r of sorted) {
      const p = r.players.find((x) => x.user_id === uid);
      if (p) prev = p;
    }
    if (prev) return { user_id: uid, deck_id: prev.deck_id, deck_name: prev.deck_id ? "" : prev.deck_name ?? "", placement: null };
    const own = decks.find((d) => d.user_id === uid);
    return { user_id: uid, deck_id: own?.id ?? null, deck_name: "", placement: null };
  });
}

/** Ein Tipp auf denselben Platz nimmt ihn wieder weg. */
export function setPlacement(players: DraftPlayer[], uid: string, place: number): DraftPlayer[] {
  return players.map((p) => (p.user_id === uid ? { ...p, placement: p.placement === place ? null : place } : p));
}

export type Standing = { user_id: string; played: number; wins: number; avg: number | null };

/** Tabelle über alle Runden: Siege, Runden, Ø-Platz (nur Runden mit Platz) */
export function standings(rounds: EventRound[]): Standing[] {
  const map = new Map<string, { played: number; wins: number; sum: number; placed: number }>();
  for (const r of rounds)
    for (const p of r.players) {
      const s = map.get(p.user_id) ?? { played: 0, wins: 0, sum: 0, placed: 0 };
      s.played++;
      if (p.placement === 1) s.wins++;
      if (p.placement) {
        s.sum += p.placement;
        s.placed++;
      }
      map.set(p.user_id, s);
    }
  return [...map.entries()]
    .map(([user_id, s]) => ({
      user_id,
      played: s.played,
      wins: s.wins,
      avg: s.placed ? Math.round((s.sum / s.placed) * 10) / 10 : null,
    }))
    .sort((a, b) => b.wins - a.wins || (a.avg ?? 99) - (b.avg ?? 99) || b.played - a.played);
}

export const DURATION_CHOICES = [30, 45, 60, 90, 120] as const;

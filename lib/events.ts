// Termine (rein, getestet): Datumstexte in deutscher Zeit, Einteilung in
// kommende/vergangene Termine, Rechte je Teilnehmer und die „Vorbereitung“ –
// welche Karten bei einem Treffen aus vereinbarten Trades übergeben werden.

export const EVENT_TZ = "Europe/Berlin";

export type EventParticipant = { user_id: string; email: string; added_by: string | null };

export type EventRow = {
  id: string;
  title: string;
  starts_at: string;
  location: string | null;
  note: string | null;
  created_by: string;
  creator_email: string;
  created_at: string;
  participants: EventParticipant[];
};

export const personName = (email: string | null | undefined) => (email ? email.split("@")[0] : "Unbekannt");

/** Kalendertag in deutscher Zeit als "YYYY-MM-DD" */
export function berlinDay(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: EVENT_TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

/** „Samstag, 19. Dezember“ */
export function formatEventDay(iso: string): string {
  return new Intl.DateTimeFormat("de-DE", { timeZone: EVENT_TZ, weekday: "long", day: "numeric", month: "long" }).format(new Date(iso));
}

/** „9:00 Uhr“ */
export function formatEventTime(iso: string): string {
  const t = new Intl.DateTimeFormat("de-DE", { timeZone: EVENT_TZ, hour: "numeric", minute: "2-digit" }).format(new Date(iso));
  return `${t} Uhr`;
}

/** Kurzer Abstand: „Heute“, „Morgen“, „in 4 Tagen“, „vor 2 Tagen“ */
export function relativeDay(iso: string, now: Date = new Date()): string {
  const a = Date.parse(`${berlinDay(new Date(iso))}T00:00:00Z`);
  const b = Date.parse(`${berlinDay(now)}T00:00:00Z`);
  const days = Math.round((a - b) / 86_400_000);
  if (days === 0) return "Heute";
  if (days === 1) return "Morgen";
  if (days === -1) return "Gestern";
  return days > 0 ? `in ${days} Tagen` : `vor ${-days} Tagen`;
}

/** Ein Termin gilt bis zum Ende seines Tages als „kommend“. */
export function splitEvents<T extends { starts_at: string }>(events: T[], now: Date = new Date()): { upcoming: T[]; past: T[] } {
  const today = berlinDay(now);
  const upcoming: T[] = [];
  const past: T[] = [];
  for (const e of events) (berlinDay(new Date(e.starts_at)) >= today ? upcoming : past).push(e);
  upcoming.sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  past.sort((a, b) => b.starts_at.localeCompare(a.starts_at));
  return { upcoming, past };
}

/** Datum ("YYYY-MM-DD") + Uhrzeit ("HH:MM") in deutscher Zeit → ISO (UTC) */
export function berlinToIso(date: string, time: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  // Versatz Berlin ↔ UTC zu diesem Zeitpunkt (Sommer-/Winterzeit)
  const offset = (at: number) => {
    const p = Object.fromEntries(
      new Intl.DateTimeFormat("en-US", {
        timeZone: EVENT_TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
      }).formatToParts(new Date(at)).map((x) => [x.type, x.value]),
    );
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - at;
  };
  let t = guess - offset(guess);
  t = guess - offset(t);
  return new Date(t).toISOString();
}

/** ISO → { date: "YYYY-MM-DD", time: "HH:MM" } in deutscher Zeit (für Formularfelder) */
export function isoToBerlin(iso: string): { date: string; time: string } {
  const d = new Date(iso);
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: EVENT_TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
  return { date: berlinDay(d), time };
}

/** Nächster Samstag (heute zählt nicht) als "YYYY-MM-DD" – Vorschlag für neue Termine */
export function nextSaturday(now: Date = new Date()): string {
  const today = new Date(`${berlinDay(now)}T12:00:00Z`);
  const add = ((6 - today.getUTCDay() + 7) % 7) || 7;
  today.setUTCDate(today.getUTCDate() + add);
  return today.toISOString().slice(0, 10);
}

export const isParticipant = (e: Pick<EventRow, "participants">, me: string) => e.participants.some((p) => p.user_id === me);

/** Darf ich diesen Teilnehmer entfernen? (mich selbst, als Ersteller, oder wen ich hinzugefügt habe) */
export function canRemoveParticipant(e: Pick<EventRow, "created_by">, p: EventParticipant, me: string): boolean {
  return p.user_id === me || e.created_by === me || p.added_by === me;
}

// ---------- Vorbereitung ----------

export type PrepItem = {
  id: string;
  name: string;
  image_url: string | null;
  foil: boolean | null;
  quantity: number | null;
  price: number | null;
  from_user_id: string;
  scryfall_id: string | null;
};

export type EventTrade = {
  id: string;
  name: string | null;
  proposer_id: string;
  partner_id: string;
  proposer_email: string;
  partner_email: string;
  items: PrepItem[];
};

export type PrepTrade = {
  id: string;
  name: string | null;
  /** bei eigenen Trades: der Partner; sonst die beiden Beteiligten */
  a: { id: string; name: string };
  b: { id: string; name: string };
  /** a gibt an b */
  aGives: PrepItem[];
  /** b gibt an a */
  bGives: PrepItem[];
  aValue: number;
  bValue: number;
};

export type Preparation = {
  /** eigene Trades: a = ich, b = Partner */
  mine: PrepTrade[];
  /** Trades zwischen anderen Teilnehmern */
  others: PrepTrade[];
  /** Karten, die ich mitbringen muss (über alle eigenen Trades) */
  bring: (PrepItem & { to: string })[];
  /** Karten, die ich bekomme */
  receive: (PrepItem & { from: string })[];
};

const qty = (i: PrepItem) => Math.max(1, i.quantity ?? 1);
const value = (items: PrepItem[]) => Math.round(items.reduce((s, i) => s + (i.price ?? 0) * qty(i), 0) * 100) / 100;

export function buildPreparation(trades: EventTrade[], me: string): Preparation {
  const mine: PrepTrade[] = [];
  const others: PrepTrade[] = [];
  const bring: Preparation["bring"] = [];
  const receive: Preparation["receive"] = [];
  for (const t of trades) {
    const meIsPartner = t.partner_id === me;
    const swap = meIsPartner; // ich immer als a
    const a = swap ? { id: t.partner_id, name: personName(t.partner_email) } : { id: t.proposer_id, name: personName(t.proposer_email) };
    const b = swap ? { id: t.proposer_id, name: personName(t.proposer_email) } : { id: t.partner_id, name: personName(t.partner_email) };
    const aGives = t.items.filter((i) => i.from_user_id === a.id);
    const bGives = t.items.filter((i) => i.from_user_id === b.id);
    const pt: PrepTrade = { id: t.id, name: t.name, a, b, aGives, bGives, aValue: value(aGives), bValue: value(bGives) };
    if (a.id === me) {
      mine.push(pt);
      for (const i of aGives) bring.push({ ...i, to: b.name });
      for (const i of bGives) receive.push({ ...i, from: b.name });
    } else {
      others.push(pt);
    }
  }
  const byName = (x: { name: string }, y: { name: string }) => x.name.localeCompare(y.name, "de");
  bring.sort(byName);
  receive.sort(byName);
  return { mine, others, bring, receive };
}

/** „3 Karten“ / „1 Karte“ – zählt Exemplare */
export function cardCount(items: PrepItem[]): string {
  const n = items.reduce((s, i) => s + qty(i), 0);
  return n === 1 ? "1 Karte" : `${n} Karten`;
}

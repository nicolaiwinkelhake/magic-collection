// Texte der Push-Mitteilungen und wer welche Art bekommt (rein, ohne Server).

export type PushKind = "trades" | "friends" | "shares" | "loans" | "wishlist" | "prices";

export const PUSH_KINDS: { kind: PushKind; label: string; hint: string }[] = [
  { kind: "trades", label: "Trades", hint: "Neue Anfrage, angenommen oder abgelehnt" },
  { kind: "friends", label: "Freunde", hint: "Freundschaftsanfrage und Bestätigung" },
  { kind: "shares", label: "Geteilte Sammlungen", hint: "Ein Freund teilt seine Sammlung mit dir" },
  { kind: "loans", label: "Leihen", hint: "Dir wurde eine Karte geliehen" },
  { kind: "wishlist", label: "Wunschliste", hint: "Ein Freund hat eine Karte von deiner Wunschliste" },
  { kind: "prices", label: "Preise", hint: "Morgens, wenn deine Sammlung um 5 € oder mehr schwankt oder eine Karte stark springt" },
];

export type PushMessage = {
  kind: PushKind;
  title: string;
  body: string;
  /** Seite, die beim Antippen geöffnet wird */
  url: string;
  /** gleiche Tags ersetzen sich statt sich zu stapeln */
  tag?: string;
};

export type NotificationPrefs = Record<PushKind, boolean>;

export const DEFAULT_PREFS: NotificationPrefs = { trades: true, friends: true, shares: true, loans: true, wishlist: true, prices: true };

/** Anzeigename aus der E-Mail (wie überall in der App). */
export const nameOf = (email: string | null | undefined) => (email ? email.split("@")[0] : "Jemand");

const cards = (n: number) => (n === 1 ? "1 Karte" : `${n} Karten`);

const eur = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : "±"}${Math.abs(n).toFixed(2).replace(".", ",")} €`;

/** Liste mit „und“, gekürzt: „A, B und 3 weitere“ (rein). */
export function listOf(items: string[], max = 3): string {
  if (items.length <= 1) return items[0] ?? "";
  if (items.length <= max) return `${items.slice(0, -1).join(", ")} und ${items[items.length - 1]}`;
  return `${items.slice(0, max).join(", ")} und ${items.length - max} weitere`;
}

export type PriceMover = { name: string; delta: number; percent: number };

export const messages = {
  tradeRequest: (from: string, give: number, receive: number): PushMessage => ({
    kind: "trades",
    title: `Trade-Anfrage von ${from}`,
    body:
      give && receive
        ? `${from} bietet ${cards(give)} und möchte ${cards(receive)} von dir.`
        : receive
          ? `${from} möchte ${cards(receive)} von dir.`
          : `${from} bietet dir ${cards(give)} an.`,
    url: "/trades",
    tag: "trade-request",
  }),
  tradeAccepted: (by: string): PushMessage => ({
    kind: "trades",
    title: "Trade angenommen 🎉",
    body: `${by} hat dem Trade zugestimmt – ihr seid euch einig. Nach dem Tausch auf „Getauscht“ tippen.`,
    url: "/trades",
  }),
  tradeEdited: (by: string): PushMessage => ({
    kind: "trades",
    title: "Trade geändert ✏️",
    body: `${by} hat einen Trade geändert – bitte prüfen und annehmen oder ablehnen.`,
    url: "/trades",
  }),
  tradeItemReleased: (by: string): PushMessage => ({
    kind: "trades",
    title: "Karte aus Trade genommen",
    body: `${by} hatte eine Karte doppelt vereinbart und sie aus eurem Trade genommen – der Rest bleibt vereinbart.`,
    url: "/trades",
  }),
  tradeCompleted: (by: string): PushMessage => ({
    kind: "trades",
    title: "Trade durchgeführt ✅",
    body: `${by} hat den Trade durchgeführt – die Karten sind umgebucht.`,
    url: "/trades",
  }),
  tradeCancelled: (by: string): PushMessage => ({
    kind: "trades",
    title: "Trade abgesagt",
    body: `${by} hat den angenommenen Trade abgesagt.`,
    url: "/trades",
  }),
  tradeDeclined: (by: string): PushMessage => ({
    kind: "trades",
    title: "Trade abgelehnt",
    body: `${by} hat den Trade abgelehnt.`,
    url: "/trades",
  }),
  friendRequest: (from: string): PushMessage => ({
    kind: "friends",
    title: "Neue Freundschaftsanfrage",
    body: `${from} möchte mit dir befreundet sein.`,
    url: "/friends",
    tag: "friend-request",
  }),
  friendAccepted: (by: string): PushMessage => ({
    kind: "friends",
    title: "Freundschaft bestätigt",
    body: `${by} hat deine Anfrage angenommen.`,
    url: "/friends",
  }),
  promptAnswered: (by: string, title: string, yes: boolean): PushMessage => ({
    kind: "friends",
    title: `${by} hat geantwortet`,
    body: `„${title}“: ${yes ? "Ja" : "Nein"}`,
    url: "/friends",
  }),
  inviteAccepted: (by: string): PushMessage => ({
    kind: "friends",
    title: "Einladung angenommen",
    body: `${by} hat deine Einladung angenommen – ihr seid jetzt Freunde.`,
    url: "/friends",
  }),
  shared: (owner: string): PushMessage => ({
    kind: "shares",
    title: "Sammlung geteilt",
    body: `${owner} hat seine Sammlung mit dir geteilt.`,
    url: "/shared",
  }),
  test: (): PushMessage => ({
    kind: "trades",
    title: "Mitteilungen sind an ✅",
    body: "So sieht eine Mitteilung von Magic Collection aus.",
    url: "/account",
    tag: "test",
  }),
  wishlistAvailable: (hits: { card: string; owner: string }[]): PushMessage => {
    const owners = Array.from(new Set(hits.map((h) => h.owner)));
    const cardsList = Array.from(new Set(hits.map((h) => h.card)));
    return {
      kind: "wishlist",
      title: cardsList.length === 1 ? `${cardsList[0]} gibt's bei ${listOf(owners)}` : `${cardsList.length} Wunschkarten bei Freunden`,
      body:
        cardsList.length === 1
          ? `Die Karte von deiner Wunschliste hat jetzt ${listOf(owners)} – frag nach einem Trade.`
          : `${listOf(cardsList)} – bei ${listOf(owners)}.`,
      url: "/wishlist",
      tag: "wishlist",
    };
  },
  priceMoves: (total: number, movers: PriceMover[]): PushMessage => ({
    kind: "prices",
    title: `Deine Sammlung: ${eur(total)} seit gestern`,
    body: movers
      .slice(0, 3)
      .map((m) => `${m.name} ${eur(m.delta)} (${m.percent > 0 ? "+" : "−"}${Math.round(Math.abs(m.percent))} %)`)
      .join(" · ") + (movers.length > 3 ? ` · und ${movers.length - 3} weitere` : ""),
    url: "/stats",
    tag: "prices",
  }),
  loan: (lender: string, card: string): PushMessage => ({
    kind: "loans",
    title: "Karte geliehen",
    body: `${lender} hat dir ${card} geliehen.`,
    url: "/loans",
  }),
};

/** Nutzer, die diese Art bekommen wollen (ohne Eintrag gilt: alles an). */
export function wantsKind(prefs: Partial<NotificationPrefs> | null | undefined, kind: PushKind): boolean {
  return prefs?.[kind] ?? true;
}

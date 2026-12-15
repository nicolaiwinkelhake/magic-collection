// Erweiterte Suche wie in MS Dynamics: Bedingungen aus Feld · Operator · Wert.
// Alle Bedingungen in `all` müssen zutreffen (UND); ist `any` nicht leer,
// muss zusätzlich mindestens eine davon zutreffen (ODER-Gruppe).
// Bedingungen ohne Wert (leerer Text, keine Farbe …) werden ignoriert.
import type { TypeKey } from "@/lib/cardFilters";

export type AdvField =
  | "name"
  | "text"
  | "color"
  | "type"
  | "cmc"
  | "price"
  | "rarity"
  | "set"
  | "deck"
  | "folder"
  | "quantity"
  | "foil"
  | "forTrade";

export type AdvOp =
  | "eq"
  | "ne"
  | "contains"
  | "notContains"
  | "begins"
  | "ends"
  | "within"
  | "gt"
  | "ge"
  | "lt"
  | "le"
  | "hasData"
  | "noData";

export type AdvValue = string | number | boolean | string[] | null;
export type AdvRule = { id: string; field: AdvField; op: AdvOp; value: AdvValue };
export type AdvancedFilter = { all: AdvRule[]; any: AdvRule[] };

export const OP_LABEL: Record<AdvOp, string> = {
  eq: "Ist gleich",
  ne: "Ist ungleich",
  contains: "Enthält",
  notContains: "Enthält nicht",
  begins: "Beginnt mit",
  ends: "Endet mit",
  within: "Innerhalb von",
  gt: "Größer als",
  ge: "Größer als oder gleich",
  lt: "Kleiner als",
  le: "Kleiner als oder gleich",
  hasData: "Enthält Daten",
  noData: "Enthält keine Daten",
};

type Kind = "text" | "color" | "type" | "number" | "rarity" | "set" | "deck" | "folder" | "bool";
export const FIELDS: Array<{ key: AdvField; label: string; group: string; kind: Kind; unit?: string }> = [
  { key: "name", label: "Name", group: "Karte", kind: "text" },
  { key: "text", label: "Kartentext", group: "Karte", kind: "text" },
  { key: "color", label: "Farbe", group: "Karte", kind: "color" },
  { key: "type", label: "Typ", group: "Karte", kind: "type" },
  { key: "cmc", label: "Manawert", group: "Karte", kind: "number" },
  { key: "price", label: "Preis", group: "Wert & Druck", kind: "number", unit: "€" },
  { key: "rarity", label: "Seltenheit", group: "Wert & Druck", kind: "rarity" },
  { key: "set", label: "Set", group: "Wert & Druck", kind: "set" },
  { key: "foil", label: "Foil", group: "Wert & Druck", kind: "bool" },
  { key: "folder", label: "Ordner", group: "Bestand", kind: "folder" },
  { key: "deck", label: "Deck", group: "Bestand", kind: "deck" },
  { key: "quantity", label: "Anzahl (alle Drucke)", group: "Bestand", kind: "number" },
  { key: "forTrade", label: "Zum Tauschen", group: "Bestand", kind: "bool" },
];

const OPS: Record<Kind, AdvOp[]> = {
  text: ["contains", "notContains", "eq", "ne", "begins", "ends"],
  color: ["contains", "notContains", "eq", "ne", "within"],
  type: ["contains", "notContains"],
  number: ["eq", "ne", "gt", "ge", "lt", "le"],
  rarity: ["eq", "ne"],
  set: ["eq", "ne"],
  deck: ["eq", "ne", "hasData", "noData"],
  folder: ["eq", "ne", "hasData", "noData"],
  bool: ["eq"],
};

export const fieldInfo = (f: AdvField) => FIELDS.find((x) => x.key === f)!;
export const opsFor = (f: AdvField): AdvOp[] => OPS[fieldInfo(f).kind];

/** Startwert, wenn ein Feld gewählt wird */
export function defaultRule(field: AdvField, id: string): AdvRule {
  const kind = fieldInfo(field).kind;
  const op = OPS[kind][0];
  const value: AdvValue = kind === "color" || kind === "type" || kind === "rarity" ? [] : kind === "bool" ? true : kind === "number" ? null : "";
  return { id, field, op, value };
}

/** Schnellfilter „×2+ Doppelt“ = Bedingung „Anzahl (alle Drucke) ≥ 2“ */
const isDupesRule = (r: AdvRule) => r.field === "quantity" && r.op === "ge" && Number(r.value) === 2;
export const hasDupesRule = (adv: AdvancedFilter | undefined) => !!adv?.all.some(isDupesRule);
export function toggleDupesRule(adv: AdvancedFilter | undefined, on: boolean): AdvancedFilter {
  const base = adv ?? { all: [], any: [] };
  const all = base.all.filter((r) => !isDupesRule(r));
  return { ...base, all: on ? [...all, { id: "dupes", field: "quantity", op: "ge", value: 2 }] : all };
}

/** Feld wechseln, Operator behalten, wenn er zum neuen Feld passt */
export function changeField(rule: AdvRule, field: AdvField): AdvRule {
  const next = defaultRule(field, rule.id);
  return opsFor(field).includes(rule.op) ? { ...next, op: rule.op } : next;
}

/** Hat die Bedingung einen Wert, mit dem gefiltert werden kann? */
export function isComplete(r: AdvRule): boolean {
  if (r.op === "hasData" || r.op === "noData") return true;
  const v = r.value;
  if (Array.isArray(v)) return v.length > 0;
  if (typeof v === "string") return v.trim() !== "";
  if (typeof v === "number") return Number.isFinite(v);
  return typeof v === "boolean";
}

export const advancedRuleCount = (a?: AdvancedFilter) =>
  a ? a.all.filter(isComplete).length + a.any.filter(isComplete).length : 0;

export type AdvCard = {
  id?: string;
  name: string;
  name_de?: string | null;
  type_line: string | null;
  oracle_text?: string | null;
  colors: string[] | null;
  color_identity?: string[] | null;
  cmc: number | null;
  rarity: string | null;
  set_code: string | null;
  foil: boolean;
  for_trade?: boolean;
  /** Ordner, in denen der Eintrag steht (Sammlung, Wunschliste) */
  folder_ids?: string[] | null;
};
export type AdvContext<T extends AdvCard = AdvCard> = {
  price: (c: T) => number | null;
  /** Gesamtanzahl je Kartenname (alle Drucke) */
  copies?: (c: T) => number;
  deckIdsOf?: Record<string, string[]>;
};

/**
 * Farben vergleichen. „Farblos“ (C) steht für Karten ohne Farbe und lässt sich
 * mit Farben kombinieren: bei Ist gleich/Enthält/Innerhalb von gilt „farblos
 * ODER passt zu den Farben“, bei Ist ungleich/Ohne „nicht farblos UND passt“.
 */
export function colorTest(own: string[], wanted: string[], op: AdvOp): boolean {
  if (!wanted.length) return true;
  if (wanted.includes("C")) {
    const colorless = own.length === 0;
    const rest = wanted.filter((c) => c !== "C");
    if (op === "notContains" || op === "ne") return !colorless && colorTest(own, rest, op);
    return colorless || (rest.length > 0 && colorTest(own, rest, op));
  }
  const set = new Set(own);
  const exact = set.size === wanted.length && wanted.every((c) => set.has(c));
  switch (op) {
    case "contains":
      return wanted.every((c) => set.has(c));
    case "notContains":
      return !wanted.some((c) => set.has(c));
    case "ne":
      return !exact;
    case "within":
      // passt in ein Deck mit diesen Farben (farblose Karten immer)
      return own.every((c) => wanted.includes(c));
    default:
      return exact;
  }
}

function textTest(hay: string, needle: string, op: AdvOp): boolean {
  const h = hay.toLowerCase();
  const n = needle.trim().toLowerCase();
  switch (op) {
    case "eq":
      return h === n;
    case "ne":
      return h !== n;
    case "begins":
      return h.startsWith(n);
    case "ends":
      return h.endsWith(n);
    case "notContains":
      return !h.includes(n);
    default:
      return h.includes(n);
  }
}

function numTest(v: number | null, target: number, op: AdvOp): boolean {
  if (v == null) return op === "ne";
  switch (op) {
    case "ne":
      return v !== target;
    case "gt":
      return v > target;
    case "ge":
      return v >= target;
    case "lt":
      return v < target;
    case "le":
      return v <= target;
    default:
      return v === target;
  }
}

export function testRule<T extends AdvCard>(card: T, r: AdvRule, ctx: AdvContext<T>): boolean {
  const v = r.value;
  switch (r.field) {
    case "name": {
      const s = String(v ?? "");
      const names = [card.name, card.name_de ?? ""].filter(Boolean);
      // „nicht“-Operatoren müssen für beide Namen gelten, die anderen für einen
      return r.op === "ne" || r.op === "notContains" ? names.every((n) => textTest(n, s, r.op)) : names.some((n) => textTest(n, s, r.op));
    }
    case "text":
      return textTest(`${card.type_line ?? ""}\n${card.oracle_text ?? ""}`, String(v ?? ""), r.op);
    case "color": {
      const own = r.op === "within" ? card.color_identity ?? card.colors ?? [] : card.colors ?? [];
      return colorTest(own, (v as string[]) ?? [], r.op);
    }
    case "type": {
      const tl = (card.type_line ?? "").toLowerCase();
      const hit = ((v as TypeKey[]) ?? []).some((t) => tl.includes(t));
      return r.op === "notContains" ? !hit : hit;
    }
    case "cmc":
      return numTest(card.cmc ?? 0, Number(v), r.op);
    case "price":
      return numTest(ctx.price(card), Number(v), r.op);
    case "quantity":
      return numTest(ctx.copies ? ctx.copies(card) : 1, Number(v), r.op);
    case "rarity": {
      const hit = ((v as string[]) ?? []).includes(card.rarity ?? "");
      return r.op === "ne" ? !hit : hit;
    }
    case "set": {
      const hit = (card.set_code ?? "").toLowerCase() === String(v ?? "").toLowerCase();
      return r.op === "ne" ? !hit : hit;
    }
    case "deck": {
      const decks = (card.id && ctx.deckIdsOf?.[card.id]) || [];
      if (r.op === "hasData") return decks.length > 0;
      if (r.op === "noData") return decks.length === 0;
      const hit = decks.includes(String(v));
      return r.op === "ne" ? !hit : hit;
    }
    case "folder": {
      const ids = card.folder_ids ?? [];
      if (r.op === "hasData") return ids.length > 0;
      if (r.op === "noData") return ids.length === 0;
      const hit = ids.includes(String(v));
      return r.op === "ne" ? !hit : hit;
    }
    case "foil":
      return card.foil === (v !== false);
    case "forTrade":
      return !!card.for_trade === (v !== false);
  }
}

export function matchesAdvanced<T extends AdvCard>(card: T, a: AdvancedFilter | undefined, ctx: AdvContext<T>): boolean {
  if (!a) return true;
  const all = a.all.filter(isComplete);
  const any = a.any.filter(isComplete);
  if (!all.every((r) => testRule(card, r, ctx))) return false;
  return any.length === 0 || any.some((r) => testRule(card, r, ctx));
}

const COLOR_NAME: Record<string, string> = { W: "Weiß", U: "Blau", B: "Schwarz", R: "Rot", G: "Grün", C: "farblos" };

/** Lesbare Beschreibung, z. B. „Farbe innerhalb von Schwarz, Rot“ */
export function describeRule(
  r: AdvRule,
  labels: { type?: (k: string) => string; deck?: (id: string) => string; folder?: (id: string) => string } = {},
): string {
  const f = fieldInfo(r.field);
  const op = OP_LABEL[r.op].toLowerCase();
  const where = f.kind === "folder" ? "Ordner" : "Deck";
  if (r.op === "hasData") return `${f.label}: in einem ${where}`;
  if (r.op === "noData") return `${f.label}: in keinem ${where}`;
  let val: string;
  if (f.kind === "color") val = ((r.value as string[]) ?? []).map((c) => COLOR_NAME[c] ?? c).join(", ");
  else if (f.kind === "type") val = ((r.value as string[]) ?? []).map((t) => labels.type?.(t) ?? t).join(" oder ");
  else if (f.kind === "rarity") val = ((r.value as string[]) ?? []).join(" oder ");
  else if (f.kind === "bool") val = r.value === false ? "Nein" : "Ja";
  else if (f.kind === "deck") val = labels.deck?.(String(r.value)) ?? String(r.value);
  else if (f.kind === "folder") val = labels.folder?.(String(r.value)) ?? String(r.value);
  else if (f.key === "price") val = `${String(r.value).replace(".", ",")} €`;
  else if (f.kind === "set") val = String(r.value).toUpperCase();
  else val = f.kind === "text" ? `„${r.value}“` : String(r.value);
  return `${f.label} ${op} ${val}`;
}

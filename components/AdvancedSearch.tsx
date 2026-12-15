"use client";

// Erweiterte Suche wie in MS Dynamics: Bedingungen aus Feld · Operator · Wert.
// „Alle Bedingungen“ (UND) plus eine optionale ODER-Gruppe.
import { Segmented, chipCls } from "@/components/ui/FilterKit";
import { ManaPip } from "@/components/ui/Mana";
import {
  FIELDS,
  OP_LABEL,
  changeField,
  defaultRule,
  fieldInfo,
  hasDupesRule,
  opsFor,
  toggleDupesRule,
  type AdvField,
  type AdvRule,
  type AdvancedFilter,
} from "@/lib/advancedFilter";
import { TYPE_OPTIONS } from "@/lib/cardFilters";

const COLORS = [
  { code: "W", label: "Weiß" },
  { code: "U", label: "Blau" },
  { code: "B", label: "Schwarz" },
  { code: "R", label: "Rot" },
  { code: "G", label: "Grün" },
  { code: "C", label: "Farblos" },
];
export const RARITY_OPTIONS = [
  { value: "common", label: "Common" },
  { value: "uncommon", label: "Uncommon" },
  { value: "rare", label: "Rare" },
  { value: "mythic", label: "Mythic" },
];

const newId = () => Math.random().toString(36).slice(2, 10);
export const EMPTY_ADVANCED: AdvancedFilter = { all: [], any: [] };

const selectCls =
  "w-full h-10 appearance-none rounded-xl bg-white/5 border border-white/10 pl-3 pr-7 text-sm text-zinc-100 outline-none focus:border-indigo-400/70";

function Select({ label, value, onChange, children }: { label: string; value: string; onChange: (v: string) => void; children: React.ReactNode }) {
  return (
    <label className="relative block min-w-0">
      <span className="sr-only">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className={selectCls}>
        {children}
      </select>
      <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] text-zinc-500">▼</span>
    </label>
  );
}

const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

export function AdvancedSearch({
  value,
  onChange,
  sets,
  setLabels,
  decks,
  folders,
  exclude = [],
  dupes = false,
}: {
  value: AdvancedFilter | undefined;
  onChange: (next: AdvancedFilter) => void;
  sets: string[];
  setLabels?: Record<string, string>;
  decks?: Array<{ id: string; name: string }>;
  /** eigene Ordner → Feld „Ordner“ */
  folders?: Array<{ id: string; name: string }>;
  /** Felder, die es hier nicht gibt (z. B. im Deck: Seltenheit, Anzahl) */
  exclude?: AdvField[];
  /** Schnellfilter „×2+ Doppelt“ anbieten (Sammlung, geteilte Sammlungen) */
  dupes?: boolean;
}) {
  const adv = value ?? EMPTY_ADVANCED;
  const fields = FIELDS.filter((f) => !exclude.includes(f.key) && (f.key !== "deck" || decks) && (f.key !== "folder" || folders?.length));
  const groups = [...new Set(fields.map((f) => f.group))];

  const update = (part: "all" | "any", rules: AdvRule[]) => onChange({ ...adv, [part]: rules });
  const patch = (part: "all" | "any", id: string, next: AdvRule) => update(part, adv[part].map((r) => (r.id === id ? next : r)));
  const remove = (part: "all" | "any", id: string) => update(part, adv[part].filter((r) => r.id !== id));
  const add = (part: "all" | "any", field: AdvField = "name") => update(part, [...adv[part], defaultRule(field, newId())]);

  function valueEditor(part: "all" | "any", r: AdvRule) {
    const kind = fieldInfo(r.field).kind;
    const set = (v: AdvRule["value"]) => patch(part, r.id, { ...r, value: v });
    if (r.op === "hasData" || r.op === "noData") return null;
    const list = Array.isArray(r.value) ? (r.value as string[]) : [];
    switch (kind) {
      case "text":
        return (
          <input
            type="text"
            value={String(r.value ?? "")}
            onChange={(e) => set(e.target.value)}
            placeholder={r.field === "text" ? "z. B. flying oder draw" : "z. B. Sol"}
            aria-label="Wert"
            className="input h-10 w-full"
          />
        );
      case "number":
        return (
          <div className="flex items-center gap-2">
            <input
              type="number"
              inputMode="decimal"
              step="any"
              min={0}
              value={r.value == null || r.value === "" ? "" : String(r.value)}
              onChange={(e) => set(e.target.value === "" ? null : Number(e.target.value.replace(",", ".")))}
              placeholder="Zahl"
              aria-label="Wert"
              className="input h-10 w-32"
            />
            {fieldInfo(r.field).unit && <span className="text-sm text-zinc-400">{fieldInfo(r.field).unit}</span>}
          </div>
        );
      case "color":
        return (
          <div className="flex flex-wrap gap-1" role="group" aria-label="Farben">
            {COLORS.map((c) => {
              const on = list.includes(c.code);
              return (
                <button
                  key={c.code}
                  type="button"
                  aria-pressed={on}
                  aria-label={c.label}
                  onClick={() => set(on ? list.filter((x) => x !== c.code) : [...list, c.code])}
                  className={`rounded-full p-0.5 transition ${on ? "ring-2 ring-white" : "opacity-50 hover:opacity-90"}`}
                >
                  <ManaPip symbol={c.code} size="lg" title={c.label} />
                </button>
              );
            })}
          </div>
        );
      case "type":
        return (
          <div className="flex flex-wrap gap-1.5">
            {TYPE_OPTIONS.map((t) => (
              <button key={t.key} type="button" aria-pressed={list.includes(t.key)} onClick={() => set(toggle(list, t.key))} className={chipCls(list.includes(t.key))}>
                {t.label}
              </button>
            ))}
          </div>
        );
      case "rarity":
        return (
          <div className="flex flex-wrap gap-1.5">
            {RARITY_OPTIONS.map((o) => (
              <button key={o.value} type="button" aria-pressed={list.includes(o.value)} onClick={() => set(toggle(list, o.value))} className={chipCls(list.includes(o.value))}>
                {o.label}
              </button>
            ))}
          </div>
        );
      case "set":
        return (
          <Select label="Set" value={String(r.value ?? "")} onChange={set}>
            <option value="">Set wählen …</option>
            {sets.map((s) => (
              <option key={s} value={s}>
                {setLabels?.[s] ? `${setLabels[s]} (${s.toUpperCase()})` : s.toUpperCase()}
              </option>
            ))}
          </Select>
        );
      case "deck":
        return (
          <Select label="Deck" value={String(r.value ?? "")} onChange={set}>
            <option value="">Deck wählen …</option>
            {(decks ?? []).map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </Select>
        );
      case "folder":
        return (
          <Select label="Ordner" value={String(r.value ?? "")} onChange={set}>
            <option value="">Ordner wählen …</option>
            {(folders ?? []).map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </Select>
        );
      case "bool":
        return (
          <Segmented
            options={[
              { key: "yes" as const, label: "Ja" },
              { key: "no" as const, label: "Nein" },
            ]}
            value={r.value === false ? "no" : "yes"}
            onPick={(k) => set(k === "yes")}
            label="Wert"
            className=""
          />
        );
    }
  }

  const ruleCard = (part: "all" | "any", r: AdvRule) => (
    <li key={r.id} className="rounded-2xl bg-white/[0.04] border border-white/10 p-2.5 space-y-2">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-1.5 items-center">
        <Select label="Feld" value={r.field} onChange={(f) => patch(part, r.id, changeField(r, f as AdvField))}>
          {groups.map((g) => (
            <optgroup key={g} label={g}>
              {fields
                .filter((f) => f.group === g)
                .map((f) => (
                  <option key={f.key} value={f.key}>
                    {f.label}
                  </option>
                ))}
            </optgroup>
          ))}
        </Select>
        <button type="button" onClick={() => remove(part, r.id)} aria-label="Bedingung entfernen" className="hit relative icon-btn w-9 h-9 text-zinc-400 sm:order-last">
          ✕
        </button>
        <Select label="Operator" value={r.op} onChange={(op) => patch(part, r.id, { ...r, op: op as AdvRule["op"] })}>
          {opsFor(r.field).map((op) => (
            <option key={op} value={op}>
              {OP_LABEL[op]}
            </option>
          ))}
        </Select>
      </div>
      {valueEditor(part, r)}
    </li>
  );

  return (
    <div className="py-3 space-y-4">
      {dupes && !exclude.includes("quantity") && (
        <section>
          <h3 className="text-xs text-zinc-400 mb-2">Schnellfilter</h3>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => onChange(toggleDupesRule(adv, !hasDupesRule(adv)))}
              aria-pressed={hasDupesRule(adv)}
              title="Nur Karten, die du mindestens zweimal hast (alle Drucke zusammen)"
              className={chipCls(hasDupesRule(adv))}
            >
              ×2+ Doppelt
            </button>
          </div>
        </section>
      )}
      <section>
        <h3 className="text-xs text-zinc-400 mb-2">Alle Bedingungen müssen zutreffen (UND)</h3>
        {adv.all.length > 0 && <ul className="space-y-2 mb-2">{adv.all.map((r) => ruleCard("all", r))}</ul>}
        <button type="button" onClick={() => add("all")} className="btn-secondary w-full h-10 text-sm">
          + Bedingung hinzufügen
        </button>
      </section>

      <section className="rounded-2xl border border-dashed border-indigo-400/40 p-2.5">
        <h3 className="text-xs text-indigo-200 mb-2">ODER-Gruppe: mindestens eine muss zutreffen</h3>
        {adv.any.length > 0 && <ul className="space-y-2 mb-2">{adv.any.map((r) => ruleCard("any", r))}</ul>}
        <button type="button" onClick={() => add("any")} className="btn-ghost w-full h-10 text-sm">
          + ODER-Bedingung
        </button>
      </section>

      <p className="text-xs text-zinc-500">
        Gilt zusätzlich zu den Filtern unter „Einfach“. Bedingungen ohne Wert werden ignoriert. Preis: bei Foil zählt der Foil-Preis.
      </p>
    </div>
  );
}

"use client";

// Gespeicherte Suchen: Chips „Meine Suchen“ über der Liste und „☆ Speichern“
// im Filter-Blatt. Gespeichert wird der ganze Filterzustand inkl. Sortierung.
import { useCallback, useEffect, useState } from "react";
import { chipCls } from "@/components/ui/FilterKit";
import { actionSheet, confirmDialog, promptDialog, showError, showToast } from "@/lib/dialogs";
import { DEFAULT_FILTERS, resetFilters, type FilterState } from "@/lib/cardFilters";
import { MAX_NAME, MAX_SAVED, applySaved, sameSearch, toStored, type SavedSearch, type SearchScope } from "@/lib/savedSearches";
import { createClient } from "@/lib/supabase/client";

export function useSavedSearches(scope: SearchScope | undefined) {
  const [list, setList] = useState<SavedSearch[]>([]);
  const load = useCallback(async () => {
    if (!scope) return;
    const { data, error } = await createClient()
      .from("saved_searches")
      .select("id, scope, name, filters, created_at")
      .eq("scope", scope)
      .order("created_at");
    if (!error && data) setList(data as SavedSearch[]);
  }, [scope]);
  useEffect(() => {
    void load();
  }, [load]);

  /** speichert und liefert die ID (oder null) */
  async function save(state: FilterState): Promise<string | null> {
    if (!scope) return null;
    if (list.length >= MAX_SAVED) {
      showError(`Höchstens ${MAX_SAVED} gespeicherte Suchen – lösche zuerst eine.`);
      return null;
    }
    const name = await promptDialog({
      title: "Suche speichern",
      message: "Filter, erweiterte Bedingungen und Sortierung werden unter diesem Namen gemerkt.",
      label: "Name",
      placeholder: "z. B. Rot unter 1 €",
      confirmLabel: "Speichern",
    });
    if (!name) return null;
    const clean = name.slice(0, MAX_NAME);
    const same = list.find((s) => s.name.toLowerCase() === clean.toLowerCase());
    if (same) {
      const ok = await confirmDialog({ title: `„${same.name}“ überschreiben?`, message: "Eine Suche mit diesem Namen gibt es schon.", confirmLabel: "Überschreiben" });
      if (!ok) return null;
      await overwrite(same, state);
      return same.id;
    }
    const { data, error } = await createClient().from("saved_searches").insert({ scope, name: clean, filters: toStored(state) }).select("id").single();
    if (error) {
      showError("Speichern fehlgeschlagen.");
      return null;
    }
    showToast(`„${clean}“ gespeichert`, { tone: "success" });
    await load();
    const row = (Array.isArray(data) ? data[0] : data) as { id?: string } | null;
    return row?.id ?? null;
  }

  async function overwrite(s: SavedSearch, state: FilterState) {
    const { error } = await createClient().from("saved_searches").update({ filters: toStored(state) }).eq("id", s.id);
    if (error) return showError("Speichern fehlgeschlagen.");
    showToast(`„${s.name}“ aktualisiert`, { tone: "success" });
    await load();
  }

  async function rename(s: SavedSearch) {
    const name = await promptDialog({ title: "Suche umbenennen", label: "Name", defaultValue: s.name, confirmLabel: "Umbenennen" });
    if (!name || name === s.name) return;
    const { error } = await createClient().from("saved_searches").update({ name: name.slice(0, MAX_NAME) }).eq("id", s.id);
    if (error) return showError("Umbenennen fehlgeschlagen.");
    await load();
  }

  async function remove(s: SavedSearch) {
    const { error } = await createClient().from("saved_searches").delete().eq("id", s.id);
    if (error) return showError("Löschen fehlgeschlagen.");
    setList((l) => l.filter((x) => x.id !== s.id));
    showToast(`„${s.name}“ gelöscht`, {
      undo: async () => {
        await createClient().from("saved_searches").insert({ scope: s.scope, name: s.name, filters: s.filters });
        await load();
      },
    });
  }

  return { list, save, overwrite, rename, remove };
}

export type SavedSearchApi = ReturnType<typeof useSavedSearches>;

/** Chips „Meine Suchen“: antippen wendet an; die aktive Suche öffnet ein Menü. */
export function SavedSearchChips({
  api,
  state,
  onChange,
  lastId,
  setLastId,
}: {
  api: SavedSearchApi;
  state: FilterState;
  onChange: (next: FilterState) => void;
  lastId: string | null;
  setLastId: (id: string | null) => void;
}) {
  if (!api.list.length) return null;

  async function menu(s: SavedSearch, changed: boolean) {
    const actions = [
      ...(changed ? [{ label: "Änderungen speichern", icon: "💾", hint: "Aktuelle Filter unter diesem Namen merken" }] : []),
      ...(changed ? [{ label: "Wieder anwenden", icon: "↺" }] : [{ label: "Filter aufheben", icon: "✕" }]),
      { label: "Umbenennen", icon: "✏️" },
      { label: "Löschen", icon: "🗑️", danger: true },
    ];
    const i = await actionSheet({ title: s.name, actions });
    if (i == null) return;
    const label = actions[i].label;
    if (label === "Änderungen speichern") await api.overwrite(s, state);
    else if (label === "Wieder anwenden") onChange({ ...applySaved(s), group: state.group });
    else if (label === "Filter aufheben") {
      onChange({ ...resetFilters(state), sort: DEFAULT_FILTERS.sort, desc: undefined });
      setLastId(null);
    } else if (label === "Umbenennen") await api.rename(s);
    else if (label === "Löschen") {
      await api.remove(s);
      if (lastId === s.id) setLastId(null);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Meine Suchen">
      <span className="text-xs text-zinc-500 mr-0.5">Meine Suchen</span>
      {api.list.map((s) => {
        const active = sameSearch(state, applySaved(s));
        const changed = !active && lastId === s.id;
        return (
          <button
            key={s.id}
            type="button"
            onClick={() => {
              if (active || changed) void menu(s, changed);
              else {
                onChange({ ...applySaved(s), group: state.group });
                setLastId(s.id);
              }
            }}
            aria-pressed={active}
            title={active ? "Aktiv – antippen für Optionen" : changed ? "Geändert – antippen zum Speichern" : "Suche anwenden"}
            className={`hit relative max-w-full ${chipCls(active || changed)}`}
          >
            <span aria-hidden>{active ? "★" : "☆"}</span>
            <span className="truncate">{s.name}</span>
            {changed && <span className="text-amber-300" aria-label="geändert">•</span>}
          </button>
        );
      })}
    </div>
  );
}

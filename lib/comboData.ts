import type { SupabaseClient } from "@supabase/supabase-js";
import { getComboVariant, type ComboDetail } from "@/lib/commanderSpellbook";

// Combo aus Commander Spellbook laden – einmal geladen, bleibt sie gespeichert.
export async function loadCombo(supabase: SupabaseClient, id: string): Promise<ComboDetail | null> {
  const key = `spellbook:variant:v1:${id}`;
  const { data: row } = await supabase.from("scryfall_cache").select("data").eq("key", key).maybeSingle();
  if (row?.data) return row.data as ComboDetail;
  const combo = await getComboVariant(id);
  if (combo) await supabase.rpc("save_scryfall_cache", { p_key: key, p_data: combo });
  return combo;
}

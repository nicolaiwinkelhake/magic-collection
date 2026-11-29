// Nur Server: füllt card_salt beim ersten Bedarf (leere Tabelle direkt nach dem
// Einbau). Danach hält der wöchentliche Salt-Cron die Werte aktuell.
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { refreshSaltTable } from "@/lib/edhrecSalt";

let filling: Promise<void> | null = null;

export async function ensureSalt(supabase: SupabaseClient): Promise<void> {
  const { count } = await supabase.from("card_salt").select("name", { count: "exact", head: true });
  if (count) return;
  filling ??= refreshSaltTable(createAdminClient())
    .then(() => undefined)
    .catch(() => undefined)
    .finally(() => { filling = null; });
  await filling;
}

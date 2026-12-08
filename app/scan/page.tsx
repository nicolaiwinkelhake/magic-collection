import { deckDisplayName } from "@/lib/deckTypes";
import { createClient } from "@/lib/supabase/server";
import { labelFolders } from "@/lib/folderLabels";
import { redirect } from "next/navigation";
import { ScanClient } from "@/components/ScanClient";

export default async function ScanPage() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // Decks als mögliches Ziel für gescannte Karten
  const { data: decks } = await supabase
    .from("decks")
    .select("id, name, is_test")
    .order("created_at", { ascending: false });

  // Eigene Ordner als Ziel in der Sammlung (Migration 014)
  const { data: folders } = await supabase.from("folders").select("id, name, parent_id").order("name");

  return <ScanClient decks={(decks ?? []).map((d) => ({ id: d.id, name: deckDisplayName(d) }))} folders={labelFolders(folders ?? [])} />;
}

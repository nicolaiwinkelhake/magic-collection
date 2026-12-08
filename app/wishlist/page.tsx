import { createClient } from "@/lib/supabase/server";
import { labelFolders } from "@/lib/folderLabels";
import { redirect } from "next/navigation";
import { WishlistClient } from "@/components/WishlistClient";
import { selectAll } from "@/lib/supabase/selectAll";
import { attachFolders } from "@/lib/folders";
import { loadFolderEntries } from "@/lib/folderEntries";
import { loadDeckUsageRows, usesByName, type DeckUse } from "@/lib/deckUsage";

export default async function WishlistPage() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // Seitenweise laden: ohne Blättern zeigte die Liste max. 1000 Einträge.
  type WishRow = { id: string; name: string; image_url: string | null; price_eur: number | null; scryfall_id: string | null; created_at: string | null };
  const rows = await selectAll<WishRow>(() =>
    supabase.from("wishlist").select("*").order("name", { ascending: true }).order("id"),
  ).catch(() => [] as WishRow[]);

  // Kartendaten aus dem Katalog (Set, Seltenheit, Typ, Farben …) – damit
  // Filter, Sortierung und Gruppen wie in der Sammlung funktionieren.
  type CatRow = {
    id: string; name_de: string | null; set: string | null; collector_number: string | null; rarity: string | null; type_line: string | null;
    colors: string[] | null; color_identity: string[] | null; cmc: number | null; mana_cost: string | null; oracle_text: string | null;
  };
  const ids = Array.from(new Set(rows.map((r) => r.scryfall_id).filter((x): x is string => !!x)));
  const idChunks: string[][] = [];
  for (let start = 0; start < ids.length; start += 200) idChunks.push(ids.slice(start, start + 200));
  const catRows = await Promise.all(
    idChunks.map((chunk) =>
      supabase
        .from("catalog_cards")
        .select("id, name_de, set, collector_number, rarity, type_line, colors, color_identity, cmc, mana_cost, oracle_text")
        .in("id", chunk),
    ),
  );
  const catalog = new Map<string, CatRow>();
  for (const { data } of catRows) for (const r of (data ?? []) as CatRow[]) catalog.set(r.id, r);
  const items = rows.map((r) => {
    const c = r.scryfall_id ? catalog.get(r.scryfall_id) : undefined;
    return {
      ...r,
      name_de: c?.name_de ?? null,
      set_code: c?.set ?? null,
      collector_number: c?.collector_number ?? null,
      rarity: c?.rarity ?? null,
      type_line: c?.type_line ?? null,
      colors: c?.colors ?? null,
      color_identity: c?.color_identity ?? null,
      cmc: c?.cmc ?? null,
      mana_cost: c?.mana_cost ?? null,
      oracle_text: c?.oracle_text ?? null,
      foil: false,
      price_eur_foil: null,
      quantity: 1,
    };
  });

  // Welche Freunde besitzen die Wunschkarten? Eine Abfrage je 150 Namen
  // (statt je Karte eine – große Wunschlisten luden sonst sehr lange).
  const ownership: Record<string, string[]> = {};
  const names = Array.from(new Set(items.map((i) => i.name)));
  const chunks: string[][] = [];
  for (let start = 0; start < names.length; start += 150) chunks.push(names.slice(start, start + 150));
  const found = await Promise.all(chunks.map((chunk) => supabase.rpc("friends_owning_cards", { p_names: chunk })));
  for (const { data } of found) {
    for (const r of (data ?? []) as Array<{ name: string; friend_email: string }>) {
      (ownership[r.name] ??= []).push(r.friend_email);
    }
  }

  // Freunde mit Freigabe, die mindestens eine Wunschkarte haben: deren
  // Deck-Belegung zeigt, ob die Karte dort verbaut ist (Trade unwahrscheinlicher).
  const owningEmails = new Set(Object.values(ownership).flat().map((e) => e.toLowerCase()));
  const { data: sharing } = await supabase.rpc("collections_shared_with_me");
  const owningFriends = ((sharing ?? []) as Array<{ owner_id: string; owner_email: string }>).filter((o) =>
    owningEmails.has(o.owner_email.toLowerCase()),
  );

  // Eigene Ordner (gemeinsam mit der Sammlung) + Zuordnungen der Wunschkarten
  const [{ data: folders }, entries, myRows, friendRows] = await Promise.all([
    supabase.from("folders").select("id, name, created_at, parent_id").order("name"),
    loadFolderEntries(supabase, "wishlist"),
    // Für welche eigenen Decks/Testdecks ist die Wunschkarte gedacht?
    loadDeckUsageRows(supabase, user.id),
    Promise.all(owningFriends.map((o) => loadDeckUsageRows(supabase, o.owner_id))),
  ]);
  const myDeckUses = usesByName(myRows, names);
  const friendDeckUses: Record<string, Record<string, DeckUse[]>> = {};
  owningFriends.forEach((o, i) => {
    for (const [k, uses] of Object.entries(usesByName(friendRows[i], names))) (friendDeckUses[k] ??= {})[o.owner_email] = uses;
  });

  return (
    <WishlistClient
      items={attachFolders(items, entries)}
      ownership={ownership}
      initialFolders={labelFolders(folders ?? [])}
      myDeckUses={myDeckUses}
      friendDeckUses={friendDeckUses}
    />
  );
}

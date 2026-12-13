"use client";

// Namen der eigenen Wunschliste (Vorderseite, klein) – für den Filter
// „★ Wunschliste“ in fremden Sammlungen (Trade, Geteilt).
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { selectAll } from "@/lib/supabase/selectAll";

export const wishKey = (name: string) => name.split(" // ")[0].trim().toLowerCase();

export function useWishlistNames(enabled = true): Set<string> | null {
  const [names, setNames] = useState<Set<string> | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const supabase = createClient();
    selectAll<{ name: string }>(() => supabase.from("wishlist").select("name").order("id"))
      .then((rows) => alive && setNames(new Set(rows.map((r) => wishKey(r.name)))))
      .catch(() => alive && setNames(new Set()));
    return () => {
      alive = false;
    };
  }, [enabled]);
  return names;
}

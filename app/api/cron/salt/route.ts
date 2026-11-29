import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { refreshSaltTable } from "@/lib/edhrecSalt";

export const maxDuration = 120;
export const dynamic = "force-dynamic";

// Wöchentlich: Salt-Werte aller Karten von EDHREC (Migration 045).
// Geschützt durch das Cron-Secret (Vercel sendet "Authorization: Bearer $CRON_SECRET").
export async function GET(request: Request) {
  if (!process.env.CRON_SECRET || request.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Nicht autorisiert" }, { status: 401 });
  }
  try {
    const n = await refreshSaltTable(createAdminClient());
    console.log("Salt-Cron fertig", { cards: n });
    return NextResponse.json({ cards: n });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("Salt-Cron fehlgeschlagen", msg);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

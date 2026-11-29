import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { notify } from "@/lib/push";
import { messages, nameOf } from "@/lib/pushMessages";

// Freund per Einladungscode hinzufügen (Migration 044). Die frühere Suche per
// E-Mail ist entfallen – sie verriet, ob eine Adresse registriert ist.
export async function POST(request: Request) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Nicht angemeldet" }, { status: 401 });

  const { code } = await request.json().catch(() => ({}));
  if (typeof code !== "string" || !code.trim()) {
    return NextResponse.json({ error: "Bitte den Einladungscode eingeben" }, { status: 400 });
  }
  const { data: inviterId, error } = await supabase.rpc("redeem_friend_invite", { p_code: code });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await notify([inviterId as string], messages.inviteAccepted(nameOf(user.email)));
  return NextResponse.json({ status: "accepted" });
}

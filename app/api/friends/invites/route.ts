import { NextResponse } from "next/server";
import { requireUser, unauthorized } from "@/lib/apiAuth";

export const dynamic = "force-dynamic";

// Einladungscodes für Freunde (Migration 044): eigene offene Codes,
// neuen Code erzeugen, offenen Code zurückziehen.
export async function GET() {
  const { supabase, user } = await requireUser();
  if (!user) return unauthorized();
  const { data, error } = await supabase
    .from("friend_invites")
    .select("code, created_at, expires_at")
    .is("used_by", null)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ invites: data ?? [] });
}

export async function POST() {
  const { supabase, user } = await requireUser();
  if (!user) return unauthorized();
  const { data, error } = await supabase.rpc("create_friend_invite");
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ code: data as string });
}

export async function DELETE(request: Request) {
  const { supabase, user } = await requireUser();
  if (!user) return unauthorized();
  const { code } = await request.json().catch(() => ({}));
  if (typeof code !== "string" || !code) return NextResponse.json({ error: "Code fehlt" }, { status: 400 });
  const { error } = await supabase.from("friend_invites").delete().eq("code", code).eq("inviter_id", user.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

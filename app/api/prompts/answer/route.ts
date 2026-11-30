import { NextResponse } from "next/server";
import { requireUser, unauthorized } from "@/lib/apiAuth";
import { notify } from "@/lib/push";
import { messages, nameOf } from "@/lib/pushMessages";

// POST { id, answer } – Frage beantworten (Migration 049); der Fragende
// bekommt eine Mitteilung mit der Antwort.
export async function POST(request: Request) {
  const { supabase, user } = await requireUser();
  if (!user) return unauthorized();
  const { id, answer } = await request.json().catch(() => ({}));
  if (typeof id !== "string" || typeof answer !== "boolean") {
    return NextResponse.json({ error: "Ungültige Antwort" }, { status: 400 });
  }
  const { data: prompt } = await supabase.from("user_prompts").select("title").eq("id", id).maybeSingle();
  const { data, error } = await supabase.rpc("answer_user_prompt", { p_id: id, p_answer: answer });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  const r = data as { asked_by: string | null; applied: number | null };
  if (r.asked_by && r.asked_by !== user.id) {
    await notify([r.asked_by], messages.promptAnswered(nameOf(user.email), prompt?.title ?? "Frage", answer)).catch(() => 0);
  }
  return NextResponse.json({ ok: true, applied: r.applied });
}

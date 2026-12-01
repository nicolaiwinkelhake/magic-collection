"use client";

// Offene Fragen an mich (Migration 049), z. B. „Karten in Ordner einsortieren?“ –
// erscheint beim Öffnen der App, nach anderen Fenstern (z. B. „Neu in der App“).
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { haptic } from "@/lib/haptics";

type Prompt = { id: string; kind: string; title: string; body: string; yes_label: string; no_label: string };

export function UserPrompts() {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const [queue, setQueue] = useState<Prompt[]>([]);
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let off = false;
    let timer: ReturnType<typeof setInterval> | null = null;
    supabase
      .from("user_prompts")
      .select("id, kind, title, body, yes_label, no_label")
      .is("answered_at", null)
      .order("created_at")
      .then(({ data }) => {
        if (off || !data?.length) return;
        setQueue(data as Prompt[]);
        // erst zeigen, wenn kein anderes Fenster offen ist
        timer = setInterval(() => {
          if (!document.querySelector('[role="dialog"]')) {
            if (timer) clearInterval(timer);
            if (!off) setVisible(true);
          }
        }, 700);
      });
    return () => {
      off = true;
      if (timer) clearInterval(timer);
    };
  }, [supabase]);

  const current = queue[0];
  if (!visible || !current) return null;
  // reine Nachricht (kind "info"): nur ein Knopf, Antwort wird nur als „gelesen“ gespeichert
  const info = current.kind === "info";

  async function answer(yes: boolean) {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/prompts/answer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: current.id, answer: yes }),
    }).catch(() => null);
    const d = await res?.json().catch(() => null);
    setBusy(false);
    if (!res?.ok) {
      haptic("error");
      setError(d?.error ?? "Antwort konnte nicht gespeichert werden – bitte erneut versuchen.");
      return;
    }
    haptic("success");
    if (yes && typeof d?.applied === "number") {
      setDone(d.applied ? `✓ Erledigt – ${d.applied} ${d.applied === 1 ? "Karte" : "Karten"} einsortiert.` : "✓ Erledigt – es war nichts mehr einzusortieren.");
      router.refresh();
    } else {
      next();
    }
  }
  function next() {
    setDone(null);
    setQueue((q) => q.slice(1));
  }

  return (
    <div
      className="fixed inset-0 z-[60] grid place-items-end sm:place-items-center bg-black/65 backdrop-blur-sm px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-[calc(1rem+env(safe-area-inset-top))]"
      role="dialog"
      aria-modal="true"
      aria-label={current.title}
    >
      <div className="w-full max-w-md rounded-3xl border border-white/10 bg-zinc-900 p-5 space-y-4 shadow-2xl">
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-indigo-300">{info ? "Nachricht für dich" : "Frage an dich"}</p>
          <h2 className="text-lg font-semibold">{current.title}</h2>
          <p className="text-sm text-zinc-300 whitespace-pre-line">{current.body}</p>
        </div>
        {error && <p className="text-sm text-red-400">{error}</p>}
        {done ? (
          <div className="space-y-3">
            <p className="text-sm text-emerald-300">{done}</p>
            <button type="button" onClick={next} className="btn-primary w-full">Schließen</button>
          </div>
        ) : (
          info ? (
            <button type="button" onClick={() => void answer(true)} disabled={busy} className="btn-primary w-full">
              {busy ? "…" : current.yes_label}
            </button>
          ) : (
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => void answer(false)} disabled={busy} className="btn-secondary">
              {current.no_label}
            </button>
            <button type="button" onClick={() => void answer(true)} disabled={busy} className="btn-primary">
              {busy ? "…" : current.yes_label}
            </button>
          </div>
          )
        )}
      </div>
    </div>
  );
}

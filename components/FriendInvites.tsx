"use client";

// Freunde per Einmal-Einladungscode verbinden (Migration 044):
// Code erzeugen und teilen (Link oder Code), offene Codes zurückziehen,
// einen erhaltenen Code einlösen.
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { haptic } from "@/lib/haptics";

type Invite = { code: string; created_at: string; expires_at: string };

/** "LGJGVFE3" → "LGJG-VFE3" */
export const prettyCode = (c: string) => (c.length === 8 ? `${c.slice(0, 4)}-${c.slice(4)}` : c);

export function FriendInvites({ initialCode = "" }: { initialCode?: string }) {
  const router = useRouter();
  const [invites, setInvites] = useState<Invite[] | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [code, setCode] = useState(initialCode);
  const [redeemMsg, setRedeemMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function load() {
    const res = await fetch("/api/friends/invites").catch(() => null);
    const d = await res?.json().catch(() => null);
    setInvites(d?.invites ?? []);
  }
  useEffect(() => { void load(); }, []);

  const linkFor = (c: string) => `${window.location.origin}/friends?code=${c}`;

  async function create() {
    setBusy(true);
    setMsg(null);
    const res = await fetch("/api/friends/invites", { method: "POST" }).catch(() => null);
    const d = await res?.json().catch(() => null);
    setBusy(false);
    if (!res?.ok) {
      haptic("error");
      setMsg(d?.error ?? "Code konnte nicht erzeugt werden.");
      return;
    }
    haptic("success");
    setFresh(d.code);
    void load();
  }

  async function share(c: string) {
    const url = linkFor(c);
    const text = `Werde mein Freund in Magic Collection: ${url} (Code ${prettyCode(c)})`;
    try {
      if (navigator.share) {
        await navigator.share({ title: "Einladung", text, url });
        return;
      }
    } catch {
      return; // abgebrochen
    }
    try {
      await navigator.clipboard.writeText(text);
      haptic("success");
      setMsg("Link kopiert – jetzt z. B. per WhatsApp schicken.");
    } catch {
      setMsg(`Link: ${url}`);
    }
  }

  async function revoke(c: string) {
    await fetch("/api/friends/invites", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: c }) });
    if (fresh === c) setFresh(null);
    haptic("tap");
    void load();
  }

  async function redeem(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setRedeemMsg(null);
    const res = await fetch("/api/friends", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }) }).catch(() => null);
    const d = await res?.json().catch(() => null);
    setBusy(false);
    if (!res?.ok) {
      haptic("error");
      setRedeemMsg({ ok: false, text: d?.error ?? "Einlösen hat nicht geklappt." });
      return;
    }
    haptic("success");
    setRedeemMsg({ ok: true, text: "✓ Ihr seid jetzt Freunde!" });
    setCode("");
    router.replace("/friends");
    router.refresh();
  }

  const days = (iso: string) => Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 86400000));

  return (
    <div className="grid gap-3">
      {initialCode && (
        <form onSubmit={redeem} className="surface p-4 space-y-3 border border-indigo-400/30">
          <p className="text-sm">Du hast einen Einladungslink geöffnet. Code einlösen, um Freunde zu werden?</p>
          <div className="flex flex-wrap gap-2">
            <span className="font-mono text-lg tracking-widest">{prettyCode(code.toUpperCase())}</span>
            <button type="submit" disabled={busy || !code} className="btn-primary ml-auto">Einlösen</button>
          </div>
          {redeemMsg && <p className={`text-sm ${redeemMsg.ok ? "text-emerald-300" : "text-red-400"}`}>{redeemMsg.text}</p>}
        </form>
      )}

      <section className="surface p-4 space-y-3">
        <div>
          <h2 className="font-medium">Freund einladen</h2>
          <p className="text-sm text-zinc-400">Jeder Code gilt für genau eine Person und 14 Tage. Wer ihn einlöst, ist sofort mit dir befreundet.</p>
        </div>
        {fresh ? (
          <div className="rounded-xl bg-indigo-500/10 border border-indigo-400/25 p-3 space-y-2 text-center">
            <p className="font-mono text-2xl tracking-[0.2em]">{prettyCode(fresh)}</p>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => void share(fresh)} className="btn-primary">Link teilen</button>
              <button
                type="button"
                onClick={async () => {
                  try { await navigator.clipboard.writeText(prettyCode(fresh)); haptic("success"); setMsg("Code kopiert."); } catch { setMsg(null); }
                }}
                className="btn-secondary"
              >
                Code kopieren
              </button>
            </div>
          </div>
        ) : (
          <button type="button" onClick={() => void create()} disabled={busy} className="btn-primary w-full">
            {busy ? "Erzeuge …" : "Einladungscode erzeugen"}
          </button>
        )}
        {msg && <p className="text-sm text-zinc-300" aria-live="polite">{msg}</p>}
        {invites && invites.filter((i) => i.code !== fresh).length > 0 && (
          <div className="space-y-1.5">
            <p className="text-xs text-zinc-500">Offene Einladungen</p>
            <ul className="divide-y divide-white/5 rounded-xl border border-white/10">
              {invites.filter((i) => i.code !== fresh).map((i) => (
                <li key={i.code} className="flex items-center gap-2 px-3 py-2">
                  <span className="min-w-0">
                    <span className="block font-mono text-sm tracking-wider whitespace-nowrap">{prettyCode(i.code)}</span>
                    <span className="block text-xs text-zinc-500">noch {days(i.expires_at)} {days(i.expires_at) === 1 ? "Tag" : "Tage"}</span>
                  </span>
                  <button type="button" onClick={() => void share(i.code)} className="ml-auto shrink-0 text-xs text-indigo-300">Teilen</button>
                  <button type="button" onClick={() => void revoke(i.code)} className="shrink-0 text-xs text-red-400">Zurückziehen</button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {!initialCode && (
        <form onSubmit={redeem} className="surface p-4 space-y-2">
          <h2 className="font-medium">Code einlösen</h2>
          <div className="flex gap-2">
            <input
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="z. B. LGJG-VFE3"
              autoCapitalize="characters"
              autoComplete="off"
              className="input flex-1 min-w-0 font-mono uppercase tracking-widest placeholder:font-sans placeholder:normal-case placeholder:tracking-normal"
            />
            <button type="submit" disabled={busy || code.trim().length < 8} className="btn-primary shrink-0">Einlösen</button>
          </div>
          {redeemMsg && <p className={`text-sm ${redeemMsg.ok ? "text-emerald-300" : "text-red-400"}`}>{redeemMsg.text}</p>}
        </form>
      )}
    </div>
  );
}

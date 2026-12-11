"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { onDialog, onToast, type DialogRequest, type ToastRequest } from "@/lib/dialogs";

// Zeigt Dialoge und Einblendungen aus lib/dialogs.ts. Einmal im Layout.
export function DialogHost() {
  const [mounted, setMounted] = useState(false);
  const [dialog, setDialog] = useState<DialogRequest | null>(null);
  const [toasts, setToasts] = useState<ToastRequest[]>([]);
  useEffect(() => {
    setMounted(true);
    const offD = onDialog((d) => setDialog(d));
    const offT = onToast((t) => {
      setToasts((list) => [...list.slice(-2), t]);
      const ms = t.duration ?? (t.undo ? 6000 : t.tone === "error" ? 5000 : 3500);
      setTimeout(() => setToasts((list) => list.filter((x) => x.id !== t.id)), ms);
    });
    return () => {
      offD();
      offT();
    };
  }, []);
  if (!mounted) return null;
  return createPortal(
    <>
      {dialog && <DialogSheet key={Math.random()} req={dialog} onDone={() => setDialog(null)} />}
      <div
        className="fixed inset-x-0 z-[95] flex flex-col items-center gap-2 px-4 pointer-events-none bottom-[calc(6.5rem+env(safe-area-inset-bottom))] sm:bottom-6"
        aria-live="polite"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            role={t.tone === "error" ? "alert" : "status"}
            className={`pointer-events-auto w-full max-w-md flex items-center gap-3 rounded-2xl px-4 py-3 text-sm shadow-xl shadow-black/50 border backdrop-blur animate-[toast_220ms_ease-out] ${
              t.tone === "error"
                ? "bg-rose-950/95 border-rose-400/30 text-rose-100"
                : t.tone === "info"
                  ? "bg-zinc-900/95 border-white/10 text-zinc-100"
                  : "bg-zinc-900/95 border-emerald-400/25 text-zinc-100"
            }`}
          >
            <span className="min-w-0 flex-1">
              {t.tone === "error" ? "⚠ " : t.tone === "info" ? "" : "✓ "}
              {t.text}
            </span>
            {t.undo && (
              <button
                type="button"
                onClick={() => {
                  t.undo?.();
                  setToasts((list) => list.filter((x) => x.id !== t.id));
                }}
                className="shrink-0 -my-1 h-9 rounded-full px-3 font-semibold text-indigo-300 hover:bg-white/10"
              >
                Rückgängig
              </button>
            )}
          </div>
        ))}
      </div>
    </>,
    document.body,
  );
}

function DialogSheet({ req, onDone }: { req: DialogRequest; onDone: () => void }) {
  const [value, setValue] = useState(req.kind === "prompt" ? req.defaultValue ?? "" : "");
  const inputRef = useRef<HTMLInputElement>(null);
  const close = (ok: boolean) => {
    if (req.kind === "confirm") req.resolve(ok);
    else if (req.kind === "prompt") req.resolve(ok ? value.trim() : null);
    else req.resolve(null);
    onDone();
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close(false);
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    if (req.kind === "prompt") setTimeout(() => inputRef.current?.select(), 50);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const danger = req.kind === "confirm" && req.danger;
  const disabled = req.kind === "prompt" && !req.allowEmpty && !value.trim();
  return (
    <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-black/70" role="dialog" aria-modal="true" aria-label={req.title} onClick={() => close(false)}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!disabled) close(true);
        }}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md rounded-t-[2rem] sm:rounded-3xl bg-zinc-900 border border-white/10 px-5 pt-2.5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-5 space-y-4 animate-[sheet_280ms_cubic-bezier(.2,.8,.2,1)] sm:animate-none"
      >
        <div className="mx-auto h-1.5 w-10 rounded-full bg-white/15 sm:hidden" aria-hidden />
        <div className="space-y-1.5 pt-1">
          <h2 className="text-lg font-semibold leading-snug">{req.title}</h2>
          {req.message && <p className="text-sm text-zinc-400 whitespace-pre-line">{req.message}</p>}
        </div>
        {req.kind === "actions" && (
          <ul className="-mx-2 space-y-1">
            {req.actions.map((a, i) => (
              <li key={i}>
                <button
                  type="button"
                  onClick={() => {
                    req.resolve(i);
                    onDone();
                  }}
                  className={`w-full flex items-center gap-3 rounded-2xl px-3 min-h-[3.25rem] py-2 text-left hover:bg-white/[0.06] active:bg-white/10 ${a.danger ? "text-rose-300" : "text-zinc-100"}`}
                >
                  {a.icon && (
                    <span className="grid place-items-center w-9 h-9 shrink-0 rounded-xl bg-white/[0.06] text-lg" aria-hidden>
                      {a.icon}
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-medium">{a.label}</span>
                    {a.hint && <span className="block text-xs text-zinc-500">{a.hint}</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {req.kind === "prompt" && (
          <label className="block space-y-1.5">
            {req.label && <span className="text-sm text-zinc-400">{req.label}</span>}
            <input
              ref={inputRef}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder={req.placeholder}
              inputMode={req.inputMode === "decimal" ? "decimal" : "text"}
              enterKeyHint="done"
              className="input h-12 text-base"
            />
          </label>
        )}
        {req.kind === "actions" ? (
          <button type="button" onClick={() => close(false)} className="btn-secondary w-full h-12">
            Abbrechen
          </button>
        ) : (
        <div className="flex gap-2 pt-1">
          <button type="button" onClick={() => close(false)} className="btn-secondary flex-1 h-12">
            {(req.kind === "confirm" && req.cancelLabel) || "Abbrechen"}
          </button>
          <button
            type="submit"
            disabled={disabled}
            className={`flex-1 h-12 disabled:opacity-40 ${danger ? "rounded-xl bg-rose-600 hover:bg-rose-500 font-semibold text-white" : "btn-primary"}`}
          >
            {req.confirmLabel ?? (req.kind === "prompt" ? "OK" : "Bestätigen")}
          </button>
        </div>
        )}
      </form>
    </div>
  );
}

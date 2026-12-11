// App-eigene Dialoge statt window.alert/confirm/prompt: ein Blatt von unten
// (Handy) bzw. ein Fenster (Desktop) und kurze Einblendungen mit optionalem
// „Rückgängig“. Angezeigt von <DialogHost /> im Layout; Aufruf von überall:
//   if (!(await confirmDialog({ title: "Deck löschen?", danger: true }))) return;
//   const name = await promptDialog({ title: "Neuer Ordner" });
//   showToast("Gespeichert");  showToast("Entfernt", { undo: () => … });

export type ConfirmOptions = {
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** rote Bestätigung (Löschen, Ausbuchen …) */
  danger?: boolean;
};
export type PromptOptions = {
  title: string;
  message?: string;
  label?: string;
  defaultValue?: string;
  placeholder?: string;
  confirmLabel?: string;
  /** "decimal" für Preise (Komma oder Punkt) */
  inputMode?: "text" | "decimal";
  /** leere Eingabe erlauben (sonst ist „OK“ gesperrt) */
  allowEmpty?: boolean;
};
export type ActionOption = { label: string; icon?: string; hint?: string; danger?: boolean };
export type ActionSheetOptions = { title: string; message?: string; actions: ActionOption[] };
export type ToastOptions = {
  tone?: "success" | "error" | "info";
  /** zeigt „Rückgängig“; wird beim Antippen aufgerufen */
  undo?: () => void;
  /** Anzeigedauer in ms (Standard 3,5 s, mit Rückgängig 6 s, Fehler 5 s) */
  duration?: number;
};

export type DialogRequest =
  | ({ kind: "confirm"; resolve: (ok: boolean) => void } & ConfirmOptions)
  | ({ kind: "prompt"; resolve: (value: string | null) => void } & PromptOptions)
  | ({ kind: "actions"; resolve: (index: number | null) => void } & ActionSheetOptions);
export type ToastRequest = { id: number; text: string } & ToastOptions;

type Listener<T> = (x: T) => void;
const dialogListeners = new Set<Listener<DialogRequest>>();
const toastListeners = new Set<Listener<ToastRequest>>();
let toastId = 0;

export function onDialog(fn: Listener<DialogRequest>) {
  dialogListeners.add(fn);
  return () => void dialogListeners.delete(fn);
}
export function onToast(fn: Listener<ToastRequest>) {
  toastListeners.add(fn);
  return () => void toastListeners.delete(fn);
}

/** Bestätigung; true = bestätigt. Ohne Host (sollte nicht vorkommen) Browser-Dialog. */
export function confirmDialog(opts: ConfirmOptions): Promise<boolean> {
  if (!dialogListeners.size) return Promise.resolve(typeof window !== "undefined" && window.confirm([opts.title, opts.message].filter(Boolean).join("\n\n")));
  return new Promise((resolve) => dialogListeners.forEach((l) => l({ kind: "confirm", resolve, ...opts })));
}

/** Texteingabe; null = abgebrochen. Ergebnis ist getrimmt. */
export function promptDialog(opts: PromptOptions): Promise<string | null> {
  if (!dialogListeners.size) {
    const v = typeof window !== "undefined" ? window.prompt(opts.title, opts.defaultValue) : null;
    return Promise.resolve(v == null ? null : v.trim());
  }
  return new Promise((resolve) => dialogListeners.forEach((l) => l({ kind: "prompt", resolve, ...opts })));
}

/** Auswahlblatt (z. B. „⋯“-Menü); liefert den Index der gewählten Aktion oder null. */
export function actionSheet(opts: ActionSheetOptions): Promise<number | null> {
  if (!dialogListeners.size) return Promise.resolve(null);
  return new Promise((resolve) => dialogListeners.forEach((l) => l({ kind: "actions", resolve, ...opts })));
}

/** Kurze Einblendung unten (über der Tab-Leiste). */
export function showToast(text: string, opts: ToastOptions = {}) {
  const req = { id: ++toastId, text, ...opts };
  toastListeners.forEach((l) => l(req));
}

/** Fehler als Einblendung – Ersatz für alert(). */
export function showError(text: string) {
  showToast(text, { tone: "error" });
}

/** "12,50" / "12.5" / "12 €" → 12.5; ungültig → null */
export function parseEuro(input: string | null | undefined): number | null {
  if (input == null) return null;
  const s = input.replace(/€/g, "").replace(/\s/g, "").replace(",", ".");
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
}

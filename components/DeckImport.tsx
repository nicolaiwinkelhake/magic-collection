"use client";

// Karten ins Deck importieren – gleich aufgebaut wie „Karten importieren“ in
// der Sammlung: Ordnerwahl, Format-Hilfe, Liste/CSV/Link, Fortschritt und ein
// Bericht (hinzugefügt, mehrfach, nicht gefunden).
import { confirmDialog, promptDialog } from "@/lib/dialogs";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { splitSideboard } from "@/lib/parseDeckList";
import { fileToEntries, textToEntries, type ParsedSource } from "@/lib/importSource";
import { createFolder } from "@/lib/folderApi";
import { ListFormatHelp } from "@/components/ListFormatHelp";

type Added = { name: string; quantity: number; foil: boolean; set: string | null; number: string | null };
type Missing = { name: string; quantity: number; foil: boolean };
type Report = {
  source: string;
  at: string;
  replaced: boolean;
  /** false: nur ins Deck, Sammlung unverändert */
  toCollection?: boolean;
  added: Added[];
  notFound: Missing[];
  repeated: Array<{ name: string; count: number }>;
};

const sumQty = (l: Array<{ quantity: number }>) => l.reduce((n, x) => n + x.quantity, 0);
const karten = (n: number) => `${n} ${n === 1 ? "Karte" : "Karten"}`;

export function DeckImport({
  deckId,
  commanders,
  folders,
  test = false,
  sideboard,
}: {
  deckId: string;
  /** Testdeck: Karten standardmäßig NICHT in die Sammlung buchen */
  test?: boolean;
  /** Commander des Decks – Hinweis, wenn ein verlinktes Deck einen anderen hat */
  commanders: string[];
  /** 60-Karten-Format: „Sideboard“ in der Liste kommt ins Sideboard; ids = bisheriges Sideboard (für „ersetzen“) */
  sideboard?: { ids: string[] };
  folders: Array<{ id: string; name: string }>;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [url, setUrl] = useState("");
  const [loadingUrl, setLoadingUrl] = useState(false);
  const [folderList, setFolderList] = useState(folders);
  const [folder, setFolder] = useState("");
  const [replace, setReplace] = useState(false);
  // Karten zusätzlich in die Sammlung buchen? (Wahl wird im Browser gemerkt)
  const [toCollection, setToCollectionState] = useState(!test);
  useEffect(() => {
    if (test) return; // Testdeck: immer erst einmal nur ins Deck
    try {
      if (localStorage.getItem("deck-import-to-collection") === "0") setToCollectionState(false);
    } catch {}
  }, []);
  const setToCollection = (v: boolean) => {
    setToCollectionState(v);
    if (test) return; // Wahl im Testdeck nicht für normale Decks merken
    try {
      localStorage.setItem("deck-import-to-collection", v ? "1" : "0");
    } catch {}
  };
  const [running, setRunning] = useState<{ total: number; attempt: number } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // Bericht über ein Neuladen hinweg behalten (router.refresh baut die Seite neu auf)
  const storeKey = `deck-import-report:${deckId}`;
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(storeKey);
      if (saved) {
        setReport(JSON.parse(saved));
        setOpen(true);
      }
    } catch {}
  }, [storeKey]);
  function showReport(r: Report | null) {
    setReport(r);
    try {
      if (r) sessionStorage.setItem(storeKey, JSON.stringify(r));
      else sessionStorage.removeItem(storeKey);
    } catch {}
  }

  async function loadFromUrl() {
    setLoadingUrl(true);
    setNotice(null);
    const res = await fetch(`/api/deck-list-from-url?url=${encodeURIComponent(url.trim())}`).catch(() => null);
    const data = await res?.json().catch(() => null);
    setLoadingUrl(false);
    if (!res?.ok || !data) {
      setNotice(`Fehler: ${data?.error ?? "Link konnte nicht geladen werden"}`);
      return;
    }
    setText(data.text);
    const other = ((data.commanders as string[]) ?? []).filter((c) => !commanders.includes(c));
    setNotice(
      `${data.text.split("\n").length} Zeilen geladen – prüfen und auf „Importieren“ tippen.` +
        (other.length ? ` Hinweis: Das verlinkte Deck hat als Commander ${other.join(" + ")}.` : ""),
    );
  }

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (fileRef.current) fileRef.current.value = "";
    if (!file) return;
    let content: string;
    try {
      content = await file.text();
    } catch {
      setNotice("Die Datei konnte nicht gelesen werden.");
      return;
    }
    await run(fileToEntries(content), file.name);
  }

  async function handleText() {
    if (!text.trim()) return;
    const parts = sideboard ? splitSideboard(text) : null;
    if (!parts?.side) {
      if (await run(textToEntries(parts?.main ?? text), "Liste")) setText("");
      return;
    }
    const side = textToEntries(parts.side).entries;
    // Liste nur mit Sideboard: das Hauptdeck bleibt, wie es ist
    const ok = parts.main.trim() ? await run(textToEntries(parts.main), "Liste", side) : await importSide(side, false);
    if (ok) setText("");
  }

  // Sideboard-Teil der Liste. Erst hinzufügen, dann (beim Ersetzen) die alten
  // Karten löschen – so geht bei einem Fehler nichts verloren.
  async function importSide(entries: ParsedSource["entries"], replaceOld: boolean): Promise<boolean> {
    const url = `/api/decks/${deckId}/side`;
    const send = (method: string, body: unknown) =>
      fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    setRunning({ total: sumQty(entries), attempt: 1 });
    let res = await send("POST", { entries, addToCollection: toCollection });
    // 503 = Scryfall kurz weg, noch nichts geschrieben → gefahrlos noch einmal
    if (res?.status === 503) {
      await new Promise((r) => setTimeout(r, 2000));
      res = await send("POST", { entries, addToCollection: toCollection });
    }
    const data = await res?.json().catch(() => null);
    let cleared = true;
    if (res?.ok && replaceOld && sideboard?.ids.length) cleared = !!(await send("DELETE", { ids: sideboard.ids }))?.ok;
    setRunning(null);
    router.refresh();
    if (!res?.ok) {
      setNotice(`Sideboard nicht importiert: ${data?.error ?? "Verbindung abgebrochen"}`);
      return false;
    }
    const missing = (data?.notFound as string[] | undefined) ?? [];
    setNotice(
      `${karten(data?.inserted ?? 0)} ins Sideboard gelegt.` +
        (missing.length ? ` Nicht gefunden: ${missing.join(", ")}.` : "") +
        (cleared ? "" : " Das alte Sideboard konnte nicht entfernt werden – bitte prüfen."),
    );
    return true;
  }

  // Der Server löst erst alle Karten auf und schreibt danach; meldet er 503
  // (Scryfall kurz weg), wurde noch nichts geändert → neuer Versuch gefahrlos.
  async function run(parsed: ParsedSource, source: string, side: ParsedSource["entries"] = []): Promise<boolean> {
    if (parsed.problem) {
      setNotice(parsed.problem);
      return false;
    }
    if (replace && !(await confirmDialog({ title: "Deckliste ersetzen?", message: sideboard ? `Die bestehende Deckliste wird durch diese Karten ersetzt.${side.length ? " Auch das Sideboard wird ersetzt." : ""}` : "Die bestehende Deckliste wird durch diese Karten ersetzt. Der Commander bleibt erhalten.", confirmLabel: "Ersetzen", danger: true }))) return false;
    const total = sumQty(parsed.entries);
    setNotice(null);
    showReport(null);
    try {
      for (let attempt = 1; attempt <= 3; attempt++) {
        setRunning({ total, attempt });
        let res: Response;
        try {
          res = await fetch(`/api/decks/${deckId}/cards`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ entries: parsed.entries, replace, addToCollection: toCollection, folderId: toCollection ? folder || null : null }),
          });
        } catch {
          // Unklar, ob der Server schon geschrieben hat – nicht blind wiederholen.
          setNotice("Verbindung abgebrochen. Bitte prüfe die Deckliste, bevor du es erneut versuchst.");
          router.refresh();
          return false;
        }
        const data = await res.json().catch(() => ({}));
        if (res.status === 503 && attempt < 3) {
          await new Promise((r) => setTimeout(r, 2000 * attempt));
          continue;
        }
        const notFound: Missing[] = data.notFoundEntries ?? (data.notFound ?? []).map((n: string) => ({ name: n, quantity: 1, foil: false }));
        if (!res.ok) {
          if (res.status === 422 && notFound.length) {
            showReport({ source, at: new Date().toISOString(), replaced: false, added: [], notFound, repeated: [] });
          } else setNotice(`Fehler: ${data.error ?? `Server antwortet mit ${res.status}`}`);
          return false;
        }
        showReport({ source, at: new Date().toISOString(), replaced: replace, toCollection, added: data.added ?? [], notFound, repeated: data.repeated ?? [] });
        router.refresh();
        if (side.length) await importSide(side, replace); // Meldung steht dann im Hinweis
        return true;
      }
      return false;
    } finally {
      setRunning(null);
    }
  }

  // Nicht gefundene zurück ins Textfeld – zum Korrigieren und erneut Importieren
  function retryNotFound() {
    if (!report) return;
    setText(report.notFound.map((m) => `${m.quantity} ${m.name}${m.foil ? " *F*" : ""}`).join("\n"));
    setReplace(false);
    setNotice("Nicht gefundene stehen im Textfeld – Schreibweise prüfen (z. B. englischer Name) und erneut importieren.");
  }

  const busy = running !== null;

  return (
    <div className={`rounded-xl border border-white/10 ${open ? "bg-zinc-900/80 p-4" : "bg-white/5"}`}>
      <button
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className={`w-full flex items-center justify-between gap-3 text-sm font-medium ${open ? "" : "px-4 py-3"}`}
      >
        <span className="flex items-center gap-2 min-w-0">
          <span className="shrink-0 grid place-items-center w-7 h-7 rounded-full bg-indigo-500 text-white text-lg leading-none" aria-hidden>
            +
          </span>
          Karten importieren
          <span className="hidden sm:inline text-xs font-normal text-zinc-500">Liste, CSV oder Link (Moxfield, Archidekt …)</span>
        </span>
        <span className={`text-zinc-500 transition ${open ? "rotate-180" : ""}`} aria-hidden>
          ▾
        </span>
      </button>

      {open && (
        <div className="mt-3 space-y-3">
          <label className="flex items-start gap-2 text-sm cursor-pointer">
            <input type="checkbox" checked={toCollection} onChange={(e) => setToCollection(e.target.checked)} disabled={busy} className="rounded mt-0.5" />
            <span>
              <span className="text-zinc-200">Auch in die Sammlung buchen</span>
              <span className="block text-xs text-zinc-500">
                {toCollection
                  ? "Die Karten kommen ins Deck und zusätzlich in deine Sammlung."
                  : "Nur ins Deck – deine Sammlung bleibt unverändert (z. B. wenn du die Karten schon hast oder erst planst)."}
              </span>
            </span>
          </label>
          {toCollection && (
          <label className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-zinc-400">In der Sammlung ablegen in</span>
            <select
              value={folder}
              disabled={busy}
              onChange={async (e) => {
                if (e.target.value === "__new") {
                  const name = await promptDialog({ title: "Neuer Ordner", label: "Name", confirmLabel: "Anlegen" });
                  if (!name) return;
                  const r = await createFolder(name);
                  if (r.folder) {
                    setFolderList((l) => [...l, { id: r.folder!.id, name: r.folder!.name }]);
                    setFolder(r.folder.id);
                  } else setNotice(r.error ?? "Ordner konnte nicht angelegt werden");
                  return;
                }
                setFolder(e.target.value);
              }}
              className="max-w-full rounded-lg bg-zinc-800 border border-white/10 px-2 py-1.5 outline-none"
            >
              <option value="">Kein Ordner</option>
              {folderList.map((f) => (
                <option key={f.id} value={f.id}>
                  📁 {f.name}
                </option>
              ))}
              <option value="__new">+ Neuer Ordner …</option>
            </select>
          </label>
          )}
          <p className="text-sm text-zinc-400">
            Ein Kartenname pro Zeile. Menge per „2x Name“, Foil per „Name *F*“.
            {sideboard && " Karten unter einer Zeile „Sideboard“ kommen ins Sideboard."}
          </p>
          <ListFormatHelp />
          <div className="flex gap-2">
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="Link zu Moxfield, Archidekt, TappedOut …"
              aria-label="Deck-Link"
              disabled={busy}
              className="input flex-1 min-w-0 text-sm"
            />
            <button
              onClick={() => void loadFromUrl()}
              disabled={!url.trim() || loadingUrl || busy}
              className="btn-secondary shrink-0"
            >
              {loadingUrl ? "Lade …" : "Laden"}
            </button>
          </div>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={6}
            placeholder={"Sol Ring\n1x Arcane Signet\nSwords to Plowshares (C13) 50"}
            disabled={busy}
            className="input font-mono text-sm"
          />
          <div className="flex flex-wrap items-center gap-3">
            <button onClick={() => void handleText()} disabled={busy || !text.trim()} className="btn-primary">
              {busy ? "Importiere..." : "Importieren"}
            </button>
            <span className="text-zinc-600 text-sm">oder</span>
            <label
              className={`btn-secondary ${
                busy ? "opacity-50 pointer-events-none" : "cursor-pointer"
              }`}
            >
              CSV-Datei wählen
              <input ref={fileRef} type="file" accept=".csv,text/csv" onChange={handleFile} disabled={busy} className="hidden" />
            </label>
            <span className="text-xs text-zinc-500">(Moxfield- oder ManaBox-CSV mit Scryfall-ID wird exakt zugeordnet)</span>
          </div>
          <label className="flex items-start gap-2 text-sm text-zinc-400 cursor-pointer">
            <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} disabled={busy} className="rounded mt-0.5" />
            <span>
              Deckliste ersetzen ({sideboard ? "bisherige Karten" : "bisherige Karten außer dem Commander"} werden entfernt
              {toCollection ? " und aus der Sammlung abgezogen" : "; die Sammlung bleibt unverändert"})
            </span>
          </label>
          {notice && <p className="text-sm text-amber-400">{notice}</p>}

          {running && (
            <div className="space-y-1" aria-live="polite">
              <div className="relative h-3 w-full overflow-hidden rounded-full bg-zinc-800" role="progressbar" aria-label="Deck-Import läuft">
                <div className="absolute inset-y-0 w-2/5 rounded-full bg-indigo-400 animate-[indeterminate_1.2s_ease-in-out_infinite]" />
              </div>
              <p className="text-xs text-zinc-400">
                {running.total} Karten werden nachgeschlagen und ins Deck gelegt …
                {running.attempt > 1 && ` (Scryfall antwortete nicht – Versuch ${running.attempt} von 3)`}
              </p>
            </div>
          )}

          {report && (
            <section className="border-t border-zinc-800 pt-3 space-y-3" aria-live="polite">
              <h3 className="font-medium">
                Import „{report.source}“{report.replaced && " · Deckliste ersetzt"}{report.toCollection === false && " · nur Deck"}{" "}
                <span className="text-xs text-zinc-500">{new Date(report.at).toLocaleString("de-DE")}</span>
              </h3>
              <ul className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-sm">
                {report.added.length > 0 && (
                  <li className="rounded-md bg-zinc-800/60 px-3 py-2">
                    <div className="font-semibold text-emerald-400">{karten(sumQty(report.added))}</div>
                    <div className="text-xs text-zinc-400">ins Deck gelegt</div>
                  </li>
                )}
                {report.notFound.length > 0 && (
                  <li className="rounded-md bg-zinc-800/60 px-3 py-2">
                    <div className="font-semibold text-amber-400">{karten(sumQty(report.notFound))}</div>
                    <div className="text-xs text-zinc-400">nicht gefunden</div>
                  </li>
                )}
                {report.repeated.length > 0 && (
                  <li className="rounded-md bg-zinc-800/60 px-3 py-2">
                    <div className="font-semibold text-zinc-300">{karten(report.repeated.length)}</div>
                    <div className="text-xs text-zinc-400">mehrfach im Deck</div>
                  </li>
                )}
              </ul>
              <div className="flex flex-wrap gap-2">
                {report.notFound.length > 0 && (
                  <button onClick={retryNotFound} className="btn-primary h-9 px-3">
                    Nicht gefundene korrigieren ({report.notFound.length})
                  </button>
                )}
                <button onClick={() => showReport(null)} className="text-zinc-400 hover:text-zinc-200 px-3 py-1.5 text-sm">
                  Bericht schließen
                </button>
              </div>
              <div className="space-y-1">
                {report.notFound.length > 0 && (
                  <details open className="text-sm">
                    <summary className="cursor-pointer text-amber-400">Nicht gefunden ({report.notFound.length} Positionen)</summary>
                    <ul className="mt-1 ml-4 max-h-60 overflow-y-auto space-y-0.5 text-zinc-300 break-words">
                      {report.notFound.map((m, i) => (
                        <li key={i}>{m.quantity}× {m.name}{m.foil ? " (Foil)" : ""}</li>
                      ))}
                    </ul>
                  </details>
                )}
                {report.repeated.length > 0 && (
                  <details className="text-sm">
                    <summary className="cursor-pointer text-zinc-300">Mehrfach im Deck ({report.repeated.length})</summary>
                    <ul className="mt-1 ml-4 max-h-60 overflow-y-auto space-y-0.5 text-zinc-300 break-words">
                      {report.repeated.map((r) => (
                        <li key={r.name}>{r.count}× {r.name}</li>
                      ))}
                    </ul>
                  </details>
                )}
                {report.added.length > 0 && (
                  <details className="text-sm">
                    <summary className="cursor-pointer text-emerald-400">Ins Deck gelegt ({report.added.length} Positionen)</summary>
                    <ul className="mt-1 ml-4 max-h-60 overflow-y-auto space-y-0.5 text-zinc-300 break-words">
                      {report.added.map((a, i) => (
                        <li key={i}>
                          {a.quantity}× {a.name}{a.foil ? " (Foil)" : ""}
                          {a.set && <span className="text-zinc-500"> · {a.set.toUpperCase()}{a.number ? ` #${a.number}` : ""}</span>}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

import Anthropic from "@anthropic-ai/sdk";

// Gemeinsame Bausteine der KI-Routen: Antwort-Stream und Claude-Aufruf.

export type Send = (obj: unknown) => void;

export function jsonResponse(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

// NDJSON-Stream mit Status-Lebenszeichen. Der gesamte Ablauf ist in try/catch
// gekapselt, damit jeder unerwartete Fehler als "error"-Event beim Client
// ankommt statt als kommentarlos abgebrochener Stream.
export function ndjsonStream(run: (send: (obj: unknown) => void) => Promise<void>) {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (obj: unknown) => controller.enqueue(encoder.encode(JSON.stringify(obj) + "\n"));
      try {
        await run(send);
      } catch (e) {
        try {
          send({ type: "error", error: e instanceof Error ? e.message : "Unerwarteter Fehler" });
        } catch {
          // Stream bereits geschlossen - nichts mehr zu tun.
        }
      }
      controller.close();
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8" },
  });
}

// Bricht den Claude-Aufruf ab, BEVOR Vercel die Function hart killt -
// so bekommt der Client eine klare Fehlermeldung statt eines toten Streams.
const CLAUDE_TIMEOUT_MS = 260_000;

// Claude-Aufruf mit Lebenszeichen an den Client bei JEDEM Stream-Event (auch
// während der Thinking-Phase) - sonst schlägt dessen Idle-Timeout fälschlich zu.
// Die Statusmeldung zeigt den Token-Fortschritt, damit sichtbar ist, dass und
// wie schnell Claude tatsächlich arbeitet.
export async function runClaude(
  anthropic: Anthropic,
  send: (obj: unknown) => void,
  params: Parameters<Anthropic["messages"]["stream"]>[0],
  workingMessage: string,
  timeoutMs = CLAUDE_TIMEOUT_MS
) {
  const anthropicStream = anthropic.messages.stream(params);
  const started = Date.now();
  let lastTick = started;
  let charCount = 0;
  anthropicStream.on("streamEvent", (event) => {
    if (event.type === "content_block_delta") {
      const delta = event.delta as { text?: string; thinking?: string };
      charCount += delta.text?.length ?? delta.thinking?.length ?? 0;
    }
    const now = Date.now();
    if (now - lastTick > 5000) {
      lastTick = now;
      const seconds = Math.round((now - started) / 1000);
      const tokens = Math.round(charCount / 4);
      send({ type: "status", message: `${workingMessage} (${seconds}s, ~${tokens} Tokens erzeugt)` });
    }
  });

  let timedOut = false;
  const watchdog = setTimeout(() => {
    timedOut = true;
    anthropicStream.abort();
  }, timeoutMs);

  let response;
  try {
    response = await anthropicStream.finalMessage();
  } catch (e) {
    if (timedOut) {
      throw new Error(
        `Claude hat das Zeitbudget (${Math.round(timeoutMs / 1000)}s) überschritten - bitte nochmal versuchen.`
      );
    }
    throw e;
  } finally {
    clearTimeout(watchdog);
  }

  if (response.stop_reason === "refusal") throw new Error("Anfrage wurde abgelehnt");
  if (response.stop_reason === "max_tokens") {
    throw new Error("Antwort wurde abgeschnitten (zu lang) - bitte nochmal versuchen.");
  }
  const textBlock = response.content.find((b) => b.type === "text");
  if (!textBlock || textBlock.type !== "text") throw new Error("Keine Antwort erhalten");
  return textBlock.text;
}

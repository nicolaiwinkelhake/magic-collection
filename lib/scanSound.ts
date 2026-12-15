// Scanner-Töne nach Kartenwert, im Stil eines Spielautomaten: Walze rastet ein,
// dann Glockentöne aufwärts – unter 1 € zwei, ab 1 € ein Dreiklang, ab 5 € ein
// Lauf mit langem Schlusston. Nicht erkannt: Töne abwärts („Niete“).
// Dateien in public/sounds/scan/, erzeugt mit scripts/sounds/slot.py.
//
// iPhone: Töne gibt Safari erst nach einem Tippen frei – deshalb lädt und
// entsperrt `unlockScanSound()` beim Tipp auf „Scanner starten“. Damit der Ton
// auch bei Lautlos-Schalter kommt, läuft die Tonausgabe währenddessen als
// Wiedergabe (Audio Session „playback“, ab iOS 17); beim Schließen zurück.

export type ScanTone = "normal" | "gut" | "super" | "fehler";

/** Ab diesen Preisen (EUR) der bessere Ton */
export const TONE_GUT = 1;
export const TONE_SUPER = 5;

/** Ton zum Preis der gescannten Karte (Foil-Preis, wenn als Foil gescannt; rein) */
export function toneForPrice(p: { eur: number | null; eurFoil: number | null } | null, foil: boolean): ScanTone {
  const price = (foil ? (p?.eurFoil ?? p?.eur) : (p?.eur ?? p?.eurFoil)) ?? 0;
  return price >= TONE_SUPER ? "super" : price >= TONE_GUT ? "gut" : "normal";
}

/** Rangfolge: ein späterer Preis wertet nur auf (rein) */
export const toneRank = (t: ScanTone) => ({ fehler: 0, normal: 1, gut: 2, super: 3 })[t];

const TONES: ScanTone[] = ["normal", "gut", "super", "fehler"];
const CACHE = "mtg-data-sounds-v1";
let ctx: AudioContext | null = null;
const buffers = new Map<ScanTone, AudioBuffer>();
let loading: Promise<void> | null = null;

type AudioSessionNav = Navigator & { audioSession?: { type: string } };

async function load(c: AudioContext) {
  const cache = await caches.open(CACHE).catch(() => null);
  await Promise.all(
    TONES.map(async (t) => {
      try {
        const url = `/sounds/scan/${t}.mp3`;
        let res = await cache?.match(url);
        if (!res) {
          res = await fetch(url);
          if (!res.ok) return;
          await cache?.put(url, res.clone()).catch(() => {});
        }
        buffers.set(t, await c.decodeAudioData(await res.arrayBuffer()));
      } catch {
        // dieser Ton fehlt → Ersatzton
      }
    }),
  );
}

/** Töne schon beim Öffnen der Scanner-Seite laden (braucht keinen Tipp; abspielen erst nach unlock). */
export function preloadScanSound() {
  try {
    ctx ??= new AudioContext();
    loading ??= load(ctx);
  } catch {
    // ohne Ton weiter
  }
}

/** Beim Tippen auf „Scanner starten“ aufrufen: Tonausgabe freischalten und Töne laden. */
export function unlockScanSound() {
  try {
    const nav = navigator as AudioSessionNav;
    if (nav.audioSession) nav.audioSession.type = "playback";
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    // kurzer stummer Puffer: entsperrt die Ausgabe auf älteren iPhones
    const src = ctx.createBufferSource();
    src.buffer = ctx.createBuffer(1, 1, 22050);
    src.connect(ctx.destination);
    src.start();
    loading ??= load(ctx);
  } catch {
    // ohne Ton weiter
  }
}

/** Scanner geschlossen: Tonausgabe wieder wie normal (Lautlos-Schalter gilt). */
export function releaseScanSound() {
  try {
    const nav = navigator as AudioSessionNav;
    if (nav.audioSession) nav.audioSession.type = "auto";
  } catch {
    // egal
  }
}

/** Ton abspielen. Lädt er noch, kurz darauf warten; sonst kurzer Ersatzton. */
export function playScanTone(tone: ScanTone) {
  if (!buffers.has(tone) && loading) {
    void Promise.race([loading, new Promise((r) => setTimeout(r, 600))]).then(() => playNow(tone));
    return;
  }
  playNow(tone);
}

function playNow(tone: ScanTone) {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    const buf = buffers.get(tone);
    if (buf) {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      src.start();
      return;
    }
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = tone === "fehler" ? 330 : tone === "normal" ? 1046 : 1318;
    gain.gain.setValueAtTime(0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.12);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.12);
  } catch {
    // ohne Ton weiter
  }
}

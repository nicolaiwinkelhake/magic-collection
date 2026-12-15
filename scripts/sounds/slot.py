# Scanner-Töne im Stil eines Spielautomaten (eigene Synthese, keine fremden
# Aufnahmen oder Melodien): Walze rastet ein, dann kurze Glockentöne.
#   python3 scripts/sounds/slot.py <ordner>
# danach je Datei: ffmpeg -i x.wav -c:a libmp3lame -b:a 96k public/sounds/scan/x.mp3
import os, sys, wave
import numpy as np

SR = 44100
rng = np.random.default_rng(5)
out = sys.argv[1]
os.makedirs(out, exist_ok=True)


def mix(events, total):
    out = np.zeros(int(SR * total))
    for at, x in events:
        i = int(at * SR)
        if i >= len(out):
            continue
        n = min(len(x), len(out) - i)
        out[i : i + n] += x[:n]
    return out


def room(s, wet=0.12):
    """kleiner Raum (Tisch im Zimmer)"""
    out = s.copy()
    for dl, g in ((0.011, 0.5), (0.017, 0.4), (0.023, 0.35), (0.031, 0.3)):
        k = int(dl * SR)
        y = s.copy()
        for i in range(k, len(y)):
            y[i] += g * y[i - k]
        out += wet * y / 4
    return out


def soften(s, a=0.3):
    """Höhen etwas zurücknehmen (klingt weniger schrill als echte Euro-Münzen)"""
    y = np.zeros_like(s)
    acc = 0.0
    for i, v in enumerate(s):
        acc += a * (v - acc)
        y[i] = acc
    return y


def save(path, s):
    s = s / (np.max(np.abs(s)) or 1) * 0.85
    f = int(0.02 * SR)
    s[-f:] *= np.linspace(1, 0, f)
    with wave.open(path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((s * 32767).astype("<i2").tobytes())


N = lambda m: 440 * 2 ** ((m - 69) / 12)


def klack(amp=1.0):
    """Walze rastet ein: kurzer, trockener Kunststoff-/Metallschlag"""
    n = int(SR * 0.09)
    t = np.arange(n) / SR
    x = rng.standard_normal(n) * np.exp(-t / 0.004)
    body = np.sin(2 * np.pi * 320 * t) * np.exp(-t / 0.018) + 0.5 * np.sin(2 * np.pi * 870 * t) * np.exp(-t / 0.01)
    return amp * (0.5 * soften(x, 0.4) + 0.8 * body)


def chime(m, dur=0.5, amp=1.0):
    """heller Glockenton der Gewinnanzeige"""
    t = np.arange(int(SR * dur)) / SR
    f = N(m)
    s = np.sin(2 * np.pi * f * t) + 0.35 * np.sin(2 * np.pi * 2 * f * t) * np.exp(-t / 0.08) + 0.15 * np.sin(2 * np.pi * 3.01 * f * t) * np.exp(-t / 0.05)
    return amp * s * np.exp(-t / (dur / 3)) * np.minimum(t / 0.003, 1)


# Alle Töne im Stil des Fehler-Tons: Walze rastet ein, dann kurze, eher tiefe
# Glockentöne – aufwärts statt abwärts, je mehr die Karte wert ist, desto mehr.
def melody(notes, step, last_len=0.35, klacks=1, amp=0.5):
    ev = [(0.1 * i, klack(1.0 - 0.05 * i)) for i in range(klacks)]
    t0 = 0.12 + 0.1 * (klacks - 1)
    for i, m in enumerate(notes):
        ev.append((t0 + step * i, chime(m, last_len if i == len(notes) - 1 else 0.25, amp)))
    return ev, t0 + step * (len(notes) - 1) + last_len


# unter 1 €: zwei Töne leicht aufwärts
ev, end = melody([55, 60], 0.12)
save(os.path.join(out, "normal.wav"), room(soften(mix(ev, end + 0.1), 0.3), 0.05))

# ab 1 €: drei Töne aufwärts (Dur-Dreiklang)
ev, end = melody([55, 59, 62, 67], 0.1, 0.45)
save(os.path.join(out, "gut.wav"), room(soften(mix(ev, end + 0.1), 0.3), 0.08))

# ab 5 €: drei Walzen, Lauf nach oben und ein langer Schlusston
ev, end = melody([55, 59, 62, 67, 71, 74, 79], 0.075, 0.9, klacks=3)
ev.append((end - 0.9, chime(67, 0.9, 0.35)))  # Schlusston als Zweiklang
save(os.path.join(out, "super.wav"), room(soften(mix(ev, end + 0.15), 0.3), 0.12))

# nicht erkannt: Walze rastet ein, kurzer tiefer „Niete“-Ton
ev = [(0, klack()), (0.12, chime(55, 0.25, 0.5)), (0.24, chime(52, 0.35, 0.5))]
save(os.path.join(out, "fehler.wav"), room(soften(mix(ev, 0.6), 0.3), 0.05))

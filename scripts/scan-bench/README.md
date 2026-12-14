# Scanner-Messstand

Misst, wie gut und wie schnell der Scanner Karten erkennt – mit genau dem
Code der App (`lib/scanRecognize.ts`). Aus echten Kartenbildern werden
künstliche Kamerabilder gebaut (Tisch, Schräglage, Unschärfe, Rauschen,
Spiegelung) und durch die Erkennung geschickt.

```bash
python3 scripts/scan-bench/fetch-data.py <daten>   # einmalig, braucht <daten>/own-sets.txt
node scripts/scan-bench/run.mjs <daten>            # alle Bedingungen
node scripts/scan-bench/run.mjs <daten> --limit 60 --only typisch
```

Ausgabe je Bedingung (`ideal`, `typisch`, `schwer`, `fern`, `dunkel` = wenig Licht):

- **sofort richtig** – Name per Wörterbuch sicher, ohne Netz
- **falsche Karte** – sicher, aber falsch (muss 0 sein)
- **über Set/Nr** – Name unsicher, aber Set + Nummer gelesen und der Name passt dazu
- **nur per Netz** – unscharfe Suche mit dem gelesenen Text
- **nicht erkannt** – in der App: nächstes Kamerabild
- **Druck gelesen** – Set + Nummer richtig (genauer Druck → richtiger Preis)

`exp.mjs` vergleicht einzelne Varianten (Ausschnitt, Höhe, Lesemodus) – damit
wurden die Einstellungen in `lib/scanRead.ts` gewählt.

Stand (262 Karten aus den Sets der Sammlung): typisch 88 % sofort richtig,
94 % erkannt, 0 falsche Karten bei 1048 Scans.

Schwarze Karten werden gesondert ausgewiesen, wenn im Datenordner eine
`tones.json` liegt (Helligkeit des Kartenrahmens je Karte; < 60 = dunkel).
`--only` nimmt auch mehrere Bedingungen (`--only typisch,dunkel`).

Stand nach den Scanner-Verbesserungen (130 Karten, je Bedingung), sofort richtig:
ideal 98,5 % · typisch 93,8 % · schwer 87,7 % · fern 89,2 % · dunkel 86,9 %
(vorher 76,2 %), schwarze Karten bei wenig Licht 76 % (vorher 41 %);
0 falsche Karten außer einem Grenzfall in `schwer` (unverändert).

## „The List“ erkennen (`listicon.mjs`)

Nachdrucke aus „The List“ tragen Set-Code und Nummer des Originals plus ein
kleines Planeswalker-Symbol unten links. `lib/listIcon.ts` vergleicht diese Ecke
im Kamerabild mit beiden Scryfall-Vorlagen (Suche in einem etwas größeren
Bereich, weil die Kartenkanten ungenau sein können).

```bash
# <ordner>/pairs.json: [{ name, list: { id }, orig: { id, frame } }], Bilder unter <ordner>/img/<id>.jpg
node scripts/scan-bench/listicon.mjs <ordner> [seeds]
# Varianten: AREA='{"x":…,"y":…,"w":…,"h":…}' (Ausschnitt), REFW=146 (Vorlagen so klein wie über /api/card-image), TAG=name
```

Stand (60 Paare, alle Bedingungen, Vorlagen 146 px, Abstand 0,15): 74 % der
The-List-Karten sicher erkannt, 0 von 297 Originalen fälschlich als The List,
89 % der Originale sicher bestätigt. Unsichere Fälle bleiben beim Original und
bekommen im Scan-Stapel den Umschalter „The List?“.

## Bilderkennung (Scanner-Datenpaket)

`IMAGE=1 node scripts/scan-bench/run.mjs <daten> --throttle 1` lädt das Paket aus
`public/scan-data/` samt Modell aus `public/ml/` und nimmt – wie die App – die
Bilderkennung als Ersatz, wenn der Text nicht reicht (Spalte „per Bild“).
`node scripts/scan-pack/bench.mjs <karten.json> <bilder>` misst die
Bilderkennung allein (Trefferquote, Vorsprung, Zeit).

Stand 14.12.2026 (200 zufällige Karten, Suche in allen 53 252 Artworks):

| Bedingung | nicht erkannt ohne Bild | mit Bild | falsche Karte |
|---|---|---|---|
| typisch | 15,5 % | 4,0 % | 0 % (unverändert) |
| schwer | 21,5 % | 5,0 % | 1 % (unverändert, aus der Texterkennung) |
| dunkel | 25,0 % | 11,0 % | 1 % (unverändert) |

Bild allein (1 540 Testbilder, andere Karten als im Training): Platz 1 richtig
typisch 93 %, schwer 91 %, dunkel 87 %, fern 93 %; ab Vorsprung 0,10 kein
Fehler (79 % der Bilder), die App nimmt das Bild allein ab 0,12 (75 %), ab
0,06 bei zwei gleichen Bildern nacheinander, sonst nur mit passendem Text.

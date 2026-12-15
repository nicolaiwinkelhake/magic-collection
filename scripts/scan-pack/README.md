# Scanner-Datenpaket (Bilderkennung + Fingerabdrücke)

Der Scanner kann ein Datenpaket laden (einmalig, danach im Gerätespeicher):

- **Bilderkennung:** je Artwork ein Merkmalsvektor (int8). Das Kamerabild wird
  mit demselben Modell ( MobileNet V2, TensorFlow.js, `public/ml/`) zu einem
  Vektor und mit allen Artworks verglichen – erkennt Karten auch, wenn der Name
  nicht lesbar ist.
- **Fingerabdrücke aller Drucke** (192 Bit, `lib/imageHash.ts`): die Druckwahl
  per Bildvergleich braucht keine Kartenbilder mehr zu laden.
- **Ecken-Vorlagen „The List“** (`lib/listIcon.ts`, 20×40, int8): linke untere
  Ecke aller The-List-Drucke und ihrer Originale – der Symbolvergleich braucht
  keine Kartenbilder mehr zu laden.

Ausgeliefert unter `public/scan-data/v1/`:

| Datei | Inhalt |
|---|---|
| `base/meta.json`, `base/arts.bin`, `base/prints.bin` | Grundmenge (Format in `lib/scanPack.ts`) |
| `base/list.bin.gz` | Ecken-Vorlagen The List (gzip; Format in `lib/scanPack.ts`) |
| `delta/…` | Nachtrag neuer Sets, gleiches Format (GitHub Action `scan-pack.yml`, monatlich) |
| `proj.json`, `proj.bin` | Projektion der Modellmerkmale auf den Paketvektor |
| `size.json` | Downloadgröße (Anzeige in der App) |

## Merkmale (App und Skripte identisch)

1. Karte entzerren und auf 146×204 px verkleinern (`cardForImage`) – so groß
   wie die Vorlagen (Scryfall „small“). Glättet Rauschen und Unschärfe.
2. 224×224, Helligkeit/Kontrast angleichen (Mittelwert/Streuung).
3. MobileNet V2 bis zur letzten Faltung (7×7×1280), 3×3 Bereiche mitteln
   (räumliche Anordnung zählt – Karten sind entzerrt), L2.
4. Kanal-PCA je Bereich (1280 → c), L2, gelernte Weißung + PCA (→ dims), L2.
   Die Weißung ist aus Paaren „künstliches Kamerabild ↔ Vorlage“ gelernt
   (Messstand `scripts/scan-bench`, andere Karten als im Test).

## Grundmenge neu bauen (nur bei neuem Modell/Format; sonst reicht der Nachtrag)

```bash
npm i --no-save @tensorflow/tfjs-node@4.22.0
cd <arbeitsordner>
python3 scripts/scan-pack/list.py cards.json                 # alle Papier-Drucke (Scryfall-Suche je Set)
python3 scripts/scan-pack/dl.py cards.json small img/small   # Vorlagen für die Merkmale
python3 scripts/scan-pack/dl.py cards.json normal img/normal # für die Fingerabdrücke
node scripts/scan-pack/hashes.mjs cards.json img/normal hashes.json
node scripts/scan-pack/strips.mjs cards.json img/normal public/scan-data/v1/base/list.bin.gz
# Repräsentant je Illustration → reps_list.json [{id, path}], dann
node scripts/scan-pack/embed.mjs reps_list.json emb/reps
# Trainings-/Testbilder aus dem Messstand
node scripts/scan-pack/queries.mjs train.json img/normal qt typisch,schwer,dunkel,fern
node scripts/scan-pack/embed.mjs qt/queries.json emb/qt
python3 scripts/scan-pack/learn.py <c> <dims> save            # misst und speichert Projektion + Vektoren
python3 scripts/scan-pack/write.py public/scan-data/v1
node scripts/scan-pack/update.mjs                             # Nachtrag + size.json
```

## Messstand

Siehe Abschnitt „Bilderkennung“ in `scripts/scan-bench/README.md`.

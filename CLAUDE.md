# Arbeitsregeln für dieses Repository

Antworten und UI-Texte auf Deutsch.

- **Mobil zuerst:** Jede UI-Änderung bei 360 und 390 px Breite prüfen (kein
  horizontaler Überstand). Nicht nachfragen – einfach prüfen und anpassen.
  Das gilt auch für Filter- und Chip-Leisten: keine seitlich wischbaren
  Zeilen (`overflow-x-auto`), die über den Rand laufen – Chips brechen um
  (`flex-wrap`), lange Chip-Texte werden gekürzt (`max-w-full` + `truncate`),
  Reiter-Beschriftungen brechen zweizeilig um statt abgeschnitten zu werden.
- **Karten immer antippbar (Pflicht):** Überall, wo Karten in einer Liste oder
  einem Raster erscheinen (auch in neuen Bereichen, Vorschlägen, Checklisten),
  öffnet ein Tipp auf Bild oder Name den `CardViewer`
  (`components/ui/CardViewer.tsx`) – zum Durchwischen durch die angezeigte Liste.
  Andere Bedienelemente der Zeile (Häkchen, Knöpfe) bleiben getrennt antippbar.
- **PROJECT.md pflegen:** Nach jedem Push/Merge `PROJECT.md` aktualisieren –
  Eintrag im „Änderungsprotokoll“ (neueste zuerst) und betroffene Abschnitte
  (Datenmodell, Backlog, Entscheidungen). Die Aktualisierung gehört in denselben PR.
- **Ablauf:** Ein PR je Feature, nach grüner CI selbst mergen. Migrationen selbst
  anwenden (rückwärts-inkompatible erst direkt vor dem Merge).
- **Neuigkeiten:** Jede Änderung – auch reine Fehlerkorrekturen – bekommt einen
  Eintrag in `lib/releaseNotes.ts`.
- **Datenschutz:** Keine E-Mail-Adressen in Skripten/Anfragen; Nutzer per ID ansprechen.
- **Vor unumkehrbarem Löschen von Daten** kurz Bescheid geben.

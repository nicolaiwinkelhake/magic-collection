# PROJECT.md – Architektur & Projektstand

Dieses Dokument hält Architektur, Entscheidungen und offene Punkte fest,
damit man jederzeit (auch in einer neuen Session) sauber weiterarbeiten kann.

## Zweck

Private Plattform für einen Freundeskreis: Magic-Sammlungen verwalten,
Commander-Decks pflegen und analysieren, Karten untereinander handeln und den
Wertverlauf der Sammlung verfolgen. Kartendaten und Bilder kommen von Scryfall,
Preise sind Cardmarket-Trendpreise (EUR) aus Cardmarkets öffentlicher Preisliste.

> **Pflege-Regel:** Dieses Dokument wird nach jedem Push/Merge aktualisiert
> (Abschnitt „Änderungsprotokoll“ + betroffene Abschnitte). Siehe `CLAUDE.md`.

## Tech-Stack

- **Next.js 14** (App Router), TypeScript
- **Supabase**: Auth (E-Mail/Passwort) + Postgres mit Row Level Security
- **Scryfall**: Karten, Bilder; nächtlicher Katalog aus der Scryfall-Gesamtdatei
  (`catalog_cards`, ~111 000 Drucke)
- **Cardmarket Price Guide** (`price_guide_1.json`, öffentlich): Trendpreise
  je Produkt (alle Sprachen gleich); Fallback Katalog/Scryfall
- **Tailwind CSS**, **recharts** (Charts), **Tesseract.js** (Scanner-OCR),
  **TensorFlow.js** (Scanner-Bilderkennung, MobileNet V2, nur im Scanner nachgeladen)
- **Web Push** (VAPID, `web-push`) + Service Worker (`public/sw.js`), PWA
- Hosting: Vercel (Hobby, Region dub1; nur `main` wird gebaut – siehe
  `ignoreCommand` in `vercel.json`) + Supabase (Free-Tier, Grenze 500 MB –
  aktuell ~250 MB, davon ~180 MB Katalog)

## Verzeichnisstruktur (Kurzüberblick)

```
app/
  collection/        Sammlung (Kacheln mit Preis + % je Karte, Ordner)
  catalog/           Katalog aller Karten (Filter, Versionen, + Sammlung/Wunschliste)
  scan/              Scanner (Kamera-OCR, deutsch/englisch, Set/Nummer/Druck)
  commanders/        Commander-Seiten im EDHREC-Stil (Themen, Listen, Filter)
  discover/          Entdecken (baubare Commander, Ranglisten, Typal, Sets)
  sets/              Set-Fortschritt + Wertbewegung 7 Tage
  sell/              Extern verkaufen (Cardmarket/Kleinanzeigen)
  news/              „Neu in der App“ (lib/releaseNotes.ts)
  account/           Konto + Mitteilungs-Einstellungen
  decks/             Deckliste + /decks/[id] Detail (Reiter Karten · Check · Side · Testen · Verlauf)
  wishlist/          Wunschliste
  loans/             Leih-Tracking
  shared/            Von Freunden freigegebene Sammlungen
  friends/           Freundschaftsverwaltung + Freigaben
  events/            Termine (Liste) + /events/[id] Detail mit Teilnehmern und „Vorbereitung“
  trades/            Reiter Meine Wünsche · Smart Match · Verhandlungen
  stats/             Wertverlauf (gesamt + je Karte)
  api/               Import, Export, Decks, Freunde, Trades, Wunschliste,
                     Leihen, Freigaben, Preise, Scryfall-Resolve, Vorschläge
components/          Client-Komponenten (UI + State)
lib/
  scryfall.ts        API-Anbindung inkl. Batch- & Suggestion-Abruf
  scryfallSearch.ts  Query-Builder für Vorschläge (rein, getestet)
  deckAnalysis.ts    Heuristische Deck-Verbesserungen + schwache Kategorien
  parseDeckList.ts   Parser für "2x Name *F*"-Notation (getestet)
  csv.ts             CSV-Import/-Export (getestet)
  format.ts          Zentrale €-/Datums-Formatierung
  supabase/          Server- & Browser-Client
tests/               Vitest-Unit-Tests der Kernlogik
supabase/
  schema.sql         Vollständiges Schema für FRISCHE Installation
  migrations/        001..013 (für bestehende DBs)
```

## Datenmodell

- **cards**: Sammlung pro Nutzer. Eindeutig je `(user_id, scryfall_id, foil, language)`
  (Migration 041), Mengen über `quantity`. Preisfelder + `price_updated_at`.
  Preis-Fallback überall: Normal → Foil (Foil-only-Drucke) bzw. Foil → Normal.
  `for_trade` (Migration 052): Eintrag zum Tauschen freigegeben (⇄-Marke, Filter „⇄ Tausch“,
  auch in der geteilten Sammlung über `shared_collection`). `color_identity` (Migration 057):
  Farbidentität aus dem Katalog, per Trigger bei Insert/anderem Druck gefüllt (genutzt von „Innerhalb von“ – in der Sammlung clientseitig, im Katalog seit Migration 063).
- **folders** / **folder_entries**: Ordner als Tags (eine Karte in mehreren Ordnern).
- **wishlist**: Wunschliste (eigene, RLS), Ordner wie Sammlung. RPC `friend_wishlist(p_friend)` (Migration 065, security definer): Wunschliste eines bestätigten Freundes (Freundschaft `accepted`, eine Richtung genügt) – nur Name, Druck, Bild, Preis; keine E-Mail-Adressen. Für Smart Match.
- **saved_searches** (Migration 061): gespeicherte Suchen je Bereich (`scope` collection/wishlist/shared), `filters` jsonb = Filterzustand inkl. Sortierung und erweiterter Bedingungen; nur Besitzer (RLS).
- **push_subscriptions**, **notification_prefs**, **wishlist_alerts**: Mitteilungen.
- **catalog_cards** / **catalog_oracle**: Katalog (nächtlich, `catalog_browse()`). Abgleich schreibt über `catalog_upsert(jsonb)` (Migration 069) nur neue/geänderte Drucke; `updated_at` = letzte Änderung, `name_de` pflegt `catalog_set_names`.
- **card_salt**: Salt je Kartenname (EDHREC, 0–4), wöchentlich; beim ersten Bedarf
  automatisch gefüllt (`lib/edhrecSaltServer.ts`).
- **trade_declined_items**: beim teilweisen Annehmen abgewählte Trade-Karten (Migration 050,
  `accept_trade` merkt sie vor dem Löschen); Wunschliste zeigt daraus „abgelehnt von …“, der
  Trade zeigt sie durchgestrichen (ab 056 mit Bild/Foil/Preis). `trades.hidden_for`: Nutzer, die
  einen abgelehnten/zurückgezogenen Trade gelöscht haben (`delete_trade`).
- **user_prompts**: Fragen an einzelne Nutzer mit Ja/Nein (`components/UserPrompts.tsx`,
  `/api/prompts/answer` → `answer_user_prompt()`), Antwort wird je `kind` umgesetzt und
  der Fragende bekommt eine Mitteilung. Fragen werden per SQL angelegt.
- **friend_invites**: Einmal-Einladungscodes (14 Tage); `create_friend_invite()`,
  `redeem_friend_invite()` → Freundschaft beidseitig bestätigt. `find_user_by_email`
  findet nur noch bestehende Freunde (keine E-Mail-Enumeration mehr).
- **decks** / **deck_cards**: Decks und ihre Karten, eine Zeile je Kopie. `commander_name` ist leer bei Decks ohne Commander (60-Karten-Formate, Migration 073); Farben und Titelbild kommen dort aus den Karten (`deckFace`).
- **decks.format** (Migration 072/073): Format, Schlüssel wie bei Scryfall (mit Commander: `commander` Standard, `brawl`, `standardbrawl`, `paupercommander`, `duel`; ohne: `standard`, `pioneer`, `modern`, `legacy`, `vintage`, `pauper`; der Check-Constraint verlangt passend dazu einen bzw. keinen Commander). Größe, Bezeichnung und ob EDHREC-Daten passen: `lib/deckFormats.ts`. Neues Format = dort eintragen + Constraint erweitern.
- **deck_side_cards** (Migration 059): Side Deck je Deck, gleiche Kartenspalten wie `deck_cards` (ohne Commander).
- **decks.is_test** (Migration 060): Testdeck-Kennzeichen (Wert zählt dort nur Karten aus der Sammlung); `/decks` zeigt nur `false`, `/testdecks` nur `true`. RPC `shared_deck_usage(p_owner)` (security definer) liefert Deck-/Side-/Testdeck-Belegung des Besitzers selbst oder eines Freundes mit Freigabe (`collection_shares`) – nur Name, Druck, Foil, Deckname.
  Zählt nicht zu Anzahl/Analyse/Legalität/Deckwert. Verschieben atomar per RPC `move_deck_cards(p_deck, p_ids, p_to)`.
- **friendships**: gegenseitige Bestätigung (`pending`/`accepted`).
- **trades** / **trade_items**: Handelsvorschläge + Positionen. Status (Migration 053):
  `pending` → `accepted` (Partner nimmt an = Einigung, keine Kartenbewegung) → `completed`
  (`complete_trade()`, einer der beiden, bucht um, `completed_at`); `declined`/`cancelled`
  (vereinbarte Trades können beide absagen). Migration 055: `name` (optional) und `awaiting_id`
  (wer zustimmen muss – anfangs der Partner; nach `edit_trade()` mit Kartenänderung die andere Seite,
  Status wieder `pending`). accept/decline richten sich nach `awaiting_id`. `from_user_id`
  je Position bestimmt die Richtung. Preis zum Trade-Zeitpunkt wird festgehalten.
  Migration 064: `last_change` (jsonb `{by, at, added[], removed[]}` – letzte Kartenänderung
  aus `edit_trade()`, für „X hat geändert“ und die Markierung „neu“) und `rounds` (Runden,
  +1 je Kartenänderung). `edit_trade()` nur noch bei `pending` – vereinbarte Trades kann man
  nicht mehr ändern, nur absagen oder durchführen. Karten nur noch aus Sammlungen
  (`buildFromCollections`), die Eingabe per Name ist entfernt.
  Migration 068: Vereinbart = vergeben. `trade_reserved(p_owner)` (security definer, nur Besitzer
  selbst oder Freunde mit Freigabe) liefert je Druck (scryfall_id + Foil) die in `accepted`-Trades
  gebundene Menge, ohne Namen der anderen Seite (`mine` = Aufrufer beteiligt). `buildFromCollections`
  begrenzt Mengen auf die freien Exemplare (409, wenn nichts frei ist); `accept_trade` prüft per
  `trade_check_reserved` zusätzlich, dass nach Abzug anderer vereinbarter Trades genug frei ist.
  Migration 070: `trade_check_reserved` sperrt je Besitzer per `pg_advisory_xact_lock` (keine
  Doppelvergabe bei gleichzeitigem Annehmen). `release_trade_item(p_item_id)`: Besitzer nimmt eine
  **überbuchte** Karte (alle `accepted`-Trades zusammen > Bestand des Drucks) aus einem vereinbarten
  Trade – landet in `trade_declined_items`, `last_change` zeigt „− Karte“, leerer Trade → `cancelled`.
  Migration 071: `trade_items_follow_print(old, old_foil, new, new_foil, image)` – wechselt der Besitzer
  Druck/Foil einer Karte (`PATCH /api/cards`), werden seine offenen/vereinbarten Trade-Positionen des
  alten Drucks auf den neuen umgehängt, soweit der alte Bestand sie nicht mehr deckt (neueste Trades
  zuerst, gleiche Position im Trade zusammengelegt; Name und vereinbarter Preis bleiben).
- **events** / **event_participants** (Migration 066): Termine (Titel, `starts_at`, Ort, Notiz, `created_by`) und Teilnehmer (`added_by`). Keine RLS-Policies – alles über security-definer-RPCs: `my_events()` (sichtbar für Ersteller, Teilnehmer und Freunde des Erstellers, mit Teilnehmerliste), `create_event` (Ersteller automatisch dabei, weitere nur eigene Freunde), `update_event`/`delete_event` (nur Ersteller), `add_event_participants` (sich selbst = zusagen oder eigene Freunde), `remove_event_participant` (sich selbst, Ersteller oder wer hinzugefügt hat), `event_trades(p_event)` (nur für Teilnehmer: vereinbarte Trades = Status `accepted`, bei denen beide Seiten Teilnehmer sind – Grundlage der „Vorbereitung“). Logik/Anzeige in `lib/events.ts` (Zeitzone Europe/Berlin, getestet).
- **event_rounds** / **event_round_players** (Migration 067): Runden je Termin – `started_at`, `duration_min` (leer = läuft noch), `note`; je Spieler `deck_id` (eigenes Deck des Spielers, geprüft) plus Kopie von Deckname/Commander/Bild (bleibt lesbar, wenn das Deck gelöscht wird) oder freier `deck_name`, `placement` (1–20, gleiche Plätze erlaubt, leer = keine Angabe), `seat`. Nur für Teilnehmer, alles über RPCs: `event_rounds_list`, `event_participant_decks` (Decks aller Teilnehmer ohne Testdecks), `save_event_round` (anlegen/ändern, ersetzt Spieler), `finish_event_round` (Dauer = jetzt − Beginn), `delete_event_round`. Logik in `lib/eventRounds.ts` (getestet).
- **card_price_history**: globaler Preisverlauf je `(scryfall_id, captured_on)`.
- **collection_value_history**: Tages-Snapshot des Gesamtwerts je Nutzer; `card_count` (Migration 062) = Exemplare zum Zeitpunkt des Snapshots. `snapshot_collection_value()` rechnet wie `lib/valuation.ts` (Zustand, Foil-Ersatzpreis, Cent-Rundung) mit dem Tagespreis aus `card_price_history`.
- **card_price_history**: ein Preis je Druck und Tag. Verbindlich ist der nächtliche Lauf (`apply_card_prices` überschreibt); `record_card_price` (Deck-/Karten-Hinzufügen, Preis-Aktualisierung) schreibt nur, wenn für den Tag noch nichts da ist.

## Wichtige Designentscheidungen

1. **Sicherheit über RLS**: Jede Tabelle hat Policies, sodass Nutzer nur eigene
   Daten sehen. Sensible, tabellenübergreifende Logik (fremder Kartenbesitz,
   Trade-Annahme, Preisverlauf-Writes) läuft über `security definer`-Funktionen
   mit expliziten Berechtigungsprüfungen statt offener Policies.
2. **Trades verändern echte Bestände**: `accept_trade()` prüft Bestand beider
   Seiten und transferiert Karten atomar. Es können keine Karten „aus dem Nichts“
   entstehen. Statuswechsel laufen ausschließlich über Funktionen (keine
   Update-Policy auf `trades`), damit niemand `accepted` ohne Transfer setzen kann.
3. **Preise = Cardmarket-Trendpreis** aus der öffentlichen Preisliste (kein
   OAuth nötig). Nicht-englische Drucke haben bei Scryfall keine Cardmarket-ID →
   Preis des englischen Drucks mit gleichem Set + Nummer.
4. **Nächtlicher Preis-Cron** (`/api/cron/prices`, 04:00 UTC): alle Drucke aus
   Sammlungen, Decks, Wunschlisten und offenen Trades → `apply_card_prices()`
   schreibt Preise, Preisverlauf und offene Trade-Werte (tagesaktuell).
5. **Wertverlauf**: tägliche Snapshots; Prozent-Anzeigen vergleichen dieselben
   Karten (`lib/priceChange.ts`), nicht den Gesamtwert (neue Karten ≠ Gewinn).
6. **Mobil zuerst**: jede UI-Änderung wird bei 360 und 390 px geprüft
   (kein horizontaler Überstand, `overflow-x: clip` global).
7. **Keine Browser-Fenster**: statt `alert/confirm/prompt` die App-Dialoge aus
   `lib/dialogs.ts` (`confirmDialog`, `promptDialog`, `showToast`, `showError`),
   angezeigt vom `DialogHost` im Layout. Löschen mit Rückfrage nur, wenn es nicht
   rückgängig zu machen ist; sonst sofort ausführen + Einblendung „Rückgängig“.
8. **Tippflächen**: kleine Knöpfe behalten ihre Optik, bekommen aber `hit`
   (unsichtbare Fläche ≥ 44 px auf Touch-Geräten). Lesbarer Text mindestens
   12 px; 10–11 px nur für Abzeichen auf Kartenbildern und die Tab-Leiste.
9. **Filter mit Dynamics-Operatoren**: Farben „Enthält“ (Standard) · „Ist gleich“ ·
   „Ist ungleich“ · „Enthält nicht“ · „Innerhalb von“ (Farbidentität). Der Katalog
   bietet nur, was die RPC `catalog_browse` kann (`CATALOG_COLOR_MODES`).
   „Farblos“ (C) ist mit Farben kombinierbar: Enthält/Ist gleich/Innerhalb von =
   „farblos ODER passt zu den übrigen Farben“, Enthält nicht/Ist ungleich =
   „nicht farblos UND passt“ (`colorTest`, RPC seit Migration 063).
   Reiter „Erweitert“ (`lib/advancedFilter.ts`, `components/AdvancedSearch.tsx`):
   Bedingungen Feld · Operator · Wert, alle per UND plus eine ODER-Gruppe; gilt
   zusätzlich zu „Einfach“, rein clientseitig (nicht im Katalog). Die Sortierung
   bleibt im Filter-Blatt; die Suche steht nur noch oben über der Liste.
10. **Ähnliche Karten zu Wünschen** (`lib/similarCards.ts`): nachvollziehbare Regeln
   statt KI – gleiche Funktion (Scryfall-Rollen aus dem Cache ∪ Oracle-Muster), Farbidentität
   innerhalb der des Wunsches (passt in dieselben Decks), Typ und Manawert als Rangfolge.
   Jeder Vorschlag sagt im Klartext, warum. Wünsche ohne erkennbare Funktion bekommen
   keine Vorschläge (lieber nichts als Beliebiges).

## Setup / Resume

1. Supabase-Projekt anlegen.
2. **Frische DB**: `supabase/schema.sql` im SQL-Editor ausführen.
   **Bestehende DB (v1)**: nur `supabase/migrations/002_trades_history.sql`
   ausführen (enthält Bestandsbereinigung + neue Objekte).
3. `.env.local` aus `.env.local.example` füllen.
4. `npm install && npm run dev`.

## Features seit Version 3

Wunschliste, CSV-Import/-Export, Deck-Baubarkeit (fehlende Karten aus der
Sammlung), Mana-Kurve/Farbverteilung, Deckwert-Verlauf, read-only
Sammlungs-Freigabe an Freunde, Leih-Tracking und Trade-Balance.

## EDHREC-ähnliche Funktionen (Phasen 0–4)

Ziel: die EDHREC-Funktionen, die die Gruppe zum Deckbau nutzt, direkt in der
App – verknüpft mit Sammlung, Decks und Freundeskreis. Inzwischen werden die
EDHREC-Commander-Seiten (JSON) gelesen und 7 Tage gecacht (`lib/edhrec.ts`,
`lib/edhrecPage.ts`: Anteil/Inclusion und Synergie je Karte). Daneben
Scryfall (Beliebtheit `edhrec_rank`, Tagger-`otag:`, Game Changer), Commander
Spellbook (Combos, Bracket-Merkmale, Import per Link), Claude (Themen, Coach)
und eigene Gruppen-Statistiken. Auf EDHREC wird nur verlinkt (`lib/edhrecLinks.ts`).

- **Phase 0 – Fundament** (`lib/cardRoles.ts`, Migration 009): Kartenrollen aus
  Scryfall-Tags, global gecacht in `card_roles`; korrekte Farbidentität je Deck
  (Vereinigung der Commander); Partner/Background.
- **Phase 1 – Commander-Seite** (`/commanders`, `/commanders/[name]`, Migration 010):
  Themen per Claude (`lib/commanderProfile.ts`, gespeichert in `commander_profiles`),
  Kartenlisten (`lib/commanderLists.ts`, `lib/commanderData.ts`) über
  `lib/scryfallCache.ts` (Tabelle `scryfall_cache`), Markierungen Besitz/Decks/
  Freunde/Gruppe, Filter Budget/Game Changer/Besitz, Combos.
- **Phase 2 – Deck-Analyse** (Migration 011): Reiter auf der Deckseite,
  Rollen-Bilanz, Mana-Basis (`lib/manaBase.ts`, `deck_cards.produced_mana`),
  Bracket mit Spellbook-Merkmalen, Combos + „eine Karte fehlt“.
  (Der Gruppenvergleich wurde am 29.12.2026 entfernt.)
- **Phase 3 – Deck verbessern**: Import per Link, Export. (Der KI-Deck-Coach
  wurde am 12.12.2026 entfernt – der Deck-Check deckt Tausche ohne KI ab.)
- **Phase 4 – Entdecken** (`/discover`, Migration 012): baubare Commander,
  Ranglisten (inkl. Gruppe), Typal, neue Sets.
- **Phase 5**: Anteil (Inclusion) und Synergie je Karte, Salt (EDHREC-Salt-Liste,
  Tabelle `card_salt`, wöchentlicher Cron `/api/cron/salt`) an Karten und als
  Deck-Summe; Erklär-Abschnitt „Was bedeuten die Zahlen?“; Durchschnitts-Deck als
  eigene Seite `/commanders/[name]/average` (`lib/edhrecAverage.ts`,
  `/api/commanders/average`).

## Import in Paketen (idempotent)

Problem vorher: Ein Import lief als eine lange Anfrage. Brach er ab (Zeitlimit,
Verbindung), wusste niemand, welche Karten schon gespeichert waren – erneutes
Hochladen erzeugte Dubletten, Fehler wurden nicht gemeldet.

Jetzt (`lib/importJob.ts`, `components/ImportForm.tsx`, `/api/import/batch`,
`migrations/005_import_batches.sql`):
- Der Browser fasst gleiche Karten zusammen und teilt den Import in Pakete à
  100 Positionen. Jedes Paket hat einen Schlüssel = SHA-256 seines Inhalts.
- Der Server löst die Karten bei Scryfall auf und schreibt das Paket über
  `import_cards_batch()` in **einer Transaktion** (ganz oder gar nicht).
  Bereits gebuchte Schlüssel stehen in `import_batches` → derselbe Inhalt wird
  nie doppelt gebucht (Retry, Fortsetzen, dieselbe Datei erneut hochladen).
- Ist Scryfall nicht erreichbar, antwortet der Server 503 statt Karten als
  „nicht gefunden“ zu markieren; der Client wiederholt das Paket.
- Bericht je Position (neu / Menge erhöht / schon vorhanden / nicht gefunden /
  Fehler / offen), bleibt in localStorage erhalten. Aktionen: Fehlgeschlagene
  wiederholen, unterbrochenen Import fortsetzen, nicht Importierte als CSV.

## Features seit Version 9 (Architektur-Review-Runde)

Architektur-Review dokumentiert in `ARCHITECTURE.md` (Befunde-Tabelle).
Umgesetzt: zentrale zustandsbereinigte Bewertung (`lib/valuation.ts`, ersetzt
3 duplizierte Rechnungen; Anzeige + Cron nutzen sie), Zwei-Karten-Combo-
Erkennung im Bracket (`lib/combos.ts`, kuratierte Liste, hebt auf mind. B4),
zentraler Auth-Helfer (`lib/apiAuth.ts`), Bulk-Löschen (`DELETE /api/cards`
mit `ids[]` + Mehrfachauswahl im CardGrid), optimistische Updates mit
Fehler-Rollback im CardGrid, Kartenvorschau (Großansicht), A11y-Runde
(aria-Attribute, Dialog-Rollen, Fokus-Ringe). Tests: valuation (10) und
combos (7) neu – offline verifiziert.

## Features seit Version 8

Playtester/Goldfishing (`lib/playtest.ts`, `components/PlaytestClient.tsx`):
Testhand ziehen, London-Mulligan, Nachziehen, Länder-Zähler. Reine Frontend-
Logik mit seedbarem PRNG, durch Unit-Tests abgesichert (`tests/playtest.test.ts`).

## Features seit Version 7

Kartendetails (Zustand NM–DMG + Sprache, `migrations/004_card_details.sql`),
Set-Fortschritt (`/sets`, `lib/scryfall.ts` fetchSets), Deck-Kategorien
(`lib/deckCategories.ts`, getestet), Set-Filter & Sortierung in der Sammlung,
und der nächtliche Preis-Cron (`app/api/cron/prices`, `vercel.json`,
`lib/supabase/admin.ts`) inkl. Service-Role-Client. Politur: wiederverwendbare
`EmptyState`/`Spinner` in `components/ui/States.tsx`.

## Features seit Version 6

Commander-Bracket-Rechner (`lib/bracket.ts`, `/api/decks/[id]/bracket`):
regelbasierte Power-Level-Einstufung nach dem offiziellen 5-Stufen-System,
gestützt auf die Game-Changers-Liste von Scryfall (`is:gamechanger`). Durch
Unit-Tests abgesichert (`tests/bracket.test.ts`). Combos, Landzerstörung und
Extrazüge ergänzt Commander Spellbook. Regelstand: 14.12.2026.

## Härtung (Betriebsreife)

- **Trade-Übertragung getestet**: `tests/tradeLogic.test.ts` sichert die
  kritischste Logik ab (Bestandsprüfung, Teiltausch, Foil-Trennung,
  beidseitiger Tausch, keine Seiteneffekte). `lib/tradeLogic.ts` spiegelt die
  Regeln der SQL-Funktion `accept_trade`.
- **RLS-Review**: `supabase/SECURITY_REVIEW.md` dokumentiert alle Policies und
  Funktionen inkl. offener Punkte (E-Mail-Enumeration) und manueller Gegenprobe.
- **CI**: `.github/workflows/ci.yml` (Typecheck, Tests, Build bei Push/PR).

## Features seit Version 5

Kartenverwaltung direkt in der Sammlung (Menge, Foil, Löschen per Editor-
Overlay), Deck-Bearbeitung (Umbenennen, Commander tauschen, Deckkarten
entfernen, Deck löschen) und Account-Verwaltung (Passwort/E-Mail ändern,
abmelden) unter `/account`.

## Features seit Version 4

Foto-Import per Kamera mit Browser-OCR (Tesseract.js) und Scryfall-Abgleich
inkl. Bestätigungsschritt (`/scan`), sowie Scryfall-basierte Kartenvorschläge
pro Deck (nach Farbidentität und schwächsten Kategorien). Dazu Unit-Tests
(Vitest) für die Kernlogik.

10. **Scanner-Datenpaket statt Netz**: Bilderkennung (Merkmale aller 53 252
    Artworks) und Fingerabdrücke aller ~111 000 Drucke liegen als statische Dateien
    im Repo (`public/scan-data/v1/`, Modell `public/ml/`, zusammen ~41 MB; dazu die
    Ecken-Vorlagen „The List“ aller The-List-Drucke und ihrer Originale, `list.bin.gz`) und
    werden einmalig auf Wunsch geladen (Cache Storage `mtg-data-scanpack-v1`).
    Grundmenge fest; neue Sets kommen monatlich per GitHub Action
    (`scan-pack.yml`) als Nachtrag `delta/` direkt auf main – so wächst das Repo
    nur um die neuen Drucke. Format und Bauweg: `scripts/scan-pack/README.md`.

## Backlog / offen

- **Deck-Formate** (Nutzerwunsch vom 29.12.2026): ✓ 1 Commander-Varianten · ✓ 2 60-Karten-Formate
  (Standard, Pioneer, Modern, Legacy, Vintage, Pauper): Decks ohne Commander, bis zu 4 Kopien mit
  Mengenauswahl, Sideboard mit 15 Karten; Commander-Funktionen dort ausblenden · ✓ 3a Kartenvorschläge · ✓ 3b
  KI-Decks je Format. Offen: Der Wert eines Testdecks zählt nach Name,
  nicht nach Menge (4 Kopien zählen voll, auch wenn man nur eine hat).
- **Katalog: fehlende Versionen** (z. B. Tormods Krypta „The Dark Italian“) – prüfen.
- **Trades neu** (Mock-ups/Prototyp vom 15.12.2026, Claude-Leinwand „Trades – Mock-ups“):
  ✓ 1 Trade-Ansicht (`TradeView`) · ✓ 2 Reiter „Meine Wünsche“ (von der Wunschliste aus
  tauschen, Filter Tauschkarten/Decks/Side Deck, Entwürfe je Freund) und „Verhandlungen“ ·
  ✓ 3 Smart Match (ausgeglichener Vorschlag je Freund, Tauschkarten zuerst) · ✓ 4 „Ähnliche Karten in deiner Sammlung“
  zu Wünschen (Wunschliste und „Meine Wünsche“).
- **Usability-Fahrplan** (Analyse vom 11.12.2026): ✓ 1 Dialog-Bausteine ·
  ✓ 2 Deck-Detail (Start „Karten“, Karte hinzufügen, Suche/Filter, ⋯-Menü) ·
  ✓ 3 Deck-Übersicht · ✓ 4 Navigation („Mehr“ gruppieren, Badges) · ✓ 5 Trades nach
  Status · ✓ 6 Feinschliff (Tippflächen, Schriftgrößen, Ladezustände).

### Bewusst nicht geplant
- Native iOS-/Android-App (Apple-Entwicklerkonto 99 €/Jahr) – PWA mit Web-Push reicht.
- Prozent-Gewinn im Katalog (bräuchte täglichen Preisverlauf für ~100 000 Drucke).
- Wunschlisten-Frage bei angenommenen Trades.
- Binder-Ansicht (Sammelalbum 3×3) – gebaut, auf Wunsch wieder entfernt (Revert von PR #140).

## Änderungsprotokoll (neueste zuerst)

- **2026-12-31** Kartendetail: Abschnitt „Deine Versionen“ (Nutzerwunsch) listet alle Einträge derselben Karte (Edition, Foil) desselben Besitzers, Tipp wechselt dorthin; ab 6 Versionen gekürzt mit „Alle N Versionen zeigen“. Logik `lib/cardVersions.ts` (getestet). `CardGrid` bekommt dafür `allCards` (ungefilterte Sammlung) und hält die optimistische Kopie darüber; geblättert wird weiter ab dem ursprünglichen Listenplatz (`anchorId`). Gilt in Sammlung, Wertverlauf und geteilten Sammlungen (dort „Versionen in dieser Sammlung“), nicht im Katalog. Keine Migration.
- **2026-12-30** Commander-Brackets nach dem offiziellen Update vom 14.12.2026 (`lib/bracket.ts`): neue Namen, 4–6 Game Changer → 4, ab 7 → 5; „Permanent Fast Mana“ (Liste `FAST_MANA_GAME_CHANGERS`, bei Updates prüfen) 1–3 → 4, ab 4 → 5; Zwei-Karten-Combos und mehr als ein Extrazug → 4; Massen-Landzerstörung → 5. Bracket 1 wird nicht automatisch vergeben (Absicht). Behoben: `/estimate-bracket` von Commander Spellbook liefert Gründe je Regel (`reasons`) statt `cards` – Landzerstörung und Extrazüge kamen dadurch leer an; ein unbekanntes Format gilt jetzt als Ausfall. „Contextual“-Combos sind nur ein Hinweis, außer sie stehen in `lib/combos.ts`. AI Deck Generator: neue Regeln im Prompt, Markierung `[GC-Mana]`, Gegenprüfung mit Spellbook-Daten. Nächste offizielle Termine: 8.3., 21.6., 4.10., 13.12.2027. Keine Migration.
- **2026-12-29** Großansicht an allen Stellen mit Kartenbildern (gemeldet: Smart Match ließ sich nicht antippen). Neuer Baustein `components/ui/useCardViewer.tsx`: `useCardViewer()` (öffnet den `CardViewer` auf eigener Ebene über allen Dialogen) und `ZoomButton` (Lupe, wo ein Tipp auf das Bild schon etwas auswählt: Druckauswahl, Commander-Auswahl im AI Deck Generator, Sammlung → Side Deck). Nachgerüstet: Smart Match, Meine Wünsche, entfernte/abgelehnte Trade-Karten, Durchschnitts-Deck, Combo-Seite, Commander-Kopf, Deck-Kopf (ab sm), Neues Deck, „Schwächste Karten“, Testhand, Wunschlisten-Abgleich, Kartensuche, Scan-Stapel (Bild öffnete bisher die Druckauswahl; die bleibt über „Druck ändern“). `tests/cardZoom.test.ts` schlägt an, sobald eine Komponente Kartenbilder ohne Großansicht zeigt (Ausnahmen dort mit Begründung). Keine Migration.
- **2026-12-29** Deck-Check: Abschnitt „Häufig in vergleichbaren Decks eurer Gruppe“ entfernt (Nutzerwunsch), Bereich heißt jetzt „Combos“. `/api/decks/[id]/combos` liefert `staples`/`comparable` nicht mehr. Die DB-Funktion `group_deck_staples` bleibt ungenutzt bestehen. Keine Migration.
- **2026-12-29** Deck-Formate, Teil 3b: AI Deck Generator für alle Formate. Mit Commander: gleicher Zwei-Phasen-Weg, außerhalb von Commander ohne Bracket, dafür Pool vorab auf im Format erlaubte Karten gefiltert (`formatStatus` in `lib/legalityServer.ts`, auch von `/api/legality/cards` genutzt). Ohne Commander: `lib/aiConstructed.ts` (ein Aufruf; bis zu drei Farben oder automatisch `bestColors`), Antwort wird in `lib/aiDeck.ts` auf Besitz, 4 Kopien über Deck + Sideboard, Vintage-Beschränkung und 60/15 Karten begrenzt; fehlende Karten füllen Standardländer auf (gelten als vorhanden, höchstens 27 Länder). `canLead` legt fest, wer Commander sein darf (Planeswalker nur in Brawl oder mit Regeltext). Stream-Helfer in `lib/aiStream.ts`. Behoben: „Deck erstellen“ buchte die Karten ein zweites Mal in die Sammlung. Karten im Vorschlag öffnen den `CardViewer`. Geprüft mit simulierter KI-Antwort und echter Scryfall-Abfrage, 360/390 px; ein echter Claude-Aufruf steht aus (kein Schlüssel in der Entwicklungsumgebung).
- **2026-12-29** Deck-Formate, Teil 3a: Kartenvorschläge für 60-Karten-Decks (`constructedCategories`, `ownedFirst` in `lib/scryfallSearch.ts`): Removal, Kreaturen, Kartenziehen, Sideboard – im Format legal, Manawert ≤ 3, Farben aus den Deckkarten, eigene Karten zuerst. Scryfall kennt keine Beliebtheit je 60-Karten-Format; die Reihenfolge folgt deshalb EDHREC (Sortierung nach MTGO-Preis war unbrauchbar). Knopf „+ Hinzufügen“ verdeckt „In Sammlung“ nicht mehr. **Fehlerbehebung (ganze App):** `app/loading.tsx` entfernt – Next 14 vergisst das oberste Ladegerüst beim ersten `router.refresh()` und hängt die Seite neu ein (Dialoge, Eingaben, geladene Listen weg). Jeder Bereich hat jetzt ein eigenes `loading.tsx` (`PageSkeleton`), abgesichert durch `tests/rootLoading.test.ts`. Geprüft bei 360/390 px.
- **2026-12-29** Deck-Formate, Teil 2: Standard, Pioneer, Modern, Legacy, Vintage, Pauper – Decks ohne Commander (Migration 073 angewendet, rückwärtskompatibel; `group_deck_staples` vergleicht nur noch Decks mit Commander). `checkConstructed` in `lib/commanderLegality.ts`: ab 60 Karten, höchstens 4 Kopien über Deck + Sideboard, Sideboard bis 15, Bannliste, Kartenpool, Vintage-Beschränkung. Kartenliste mit −/+ (nur Deck, Sammlung unverändert); Import trennt „Sideboard“/„SB:“ (`splitSideboard`). „Fehlt“ zählt jetzt in allen Decks je Kopie (`missingCopies`), Standardländer weiter nur ganz oder gar nicht. Ausgeblendet ohne Commander: EDHREC-Check, Bracket, Salt, Combos, Kartenvorschläge, Rollen-Richtwerte. In `/api/discover` belegen diese Decks weiter Karten (`ownership`), fallen aber über `withCommander` aus den EDHREC-Auswertungen. Wechsel zwischen Formaten mit und ohne Commander ist gesperrt. Kartenstatus je Sitzung gemerkt. Side-Deck-Karten öffnen den `CardViewer`. DB-Regeln mit echtem Nutzer in nicht gespeicherter Transaktion geprüft; geprüft bei 360/390 px.
- **2026-12-29** Deck-Formate, Teil 1 (Nutzerwunsch): Format je Deck beim Anlegen und unter „Bearbeiten“ (Migration 072 angewendet, rückwärtskompatibel). `checkDeckLegality` (`lib/commanderLegality.ts`) prüft Größe, Commander, Singleton, Farbidentität, Bannliste und Kartenpool je Format; Kartenstatus über `POST /api/legality/cards` (Scryfall `legalities`), Commander weiter nur über die gecachte Bannliste (Vorschau-Karten sind dort sonst `not_legal`). Merke: Scryfalls `restricted` heißt bei Duel Commander „als Commander verboten“; Pauper Commander führt Uncommon-Commander als `not_legal`, deshalb eigene Suche nach einem Uncommon-Druck. Solange der Kartenpool fehlt, steht im Abzeichen „Wird geprüft …“ bzw. „Bannliste ungeprüft“ statt „legal“. Bracket und Salt nur bei Commander, EDHREC-Check nicht bei Standard Brawl/Pauper Commander (`edhrec` in `lib/deckFormats.ts`). Richtwerte und Vorschläge richten sich nach Größe und Format. Übersicht: Format-Chips als Filter, Format auf der Kachel. Geprüft bei 360/390 px.
- **2026-12-29** Fix Löschen vieler Karten (gemeldet von mehreren Nutzern): `DELETE /api/cards` schickte alle IDs in einem `.in("id", …)`. Supabase schreibt sie in die URL – bei ~700 Karten ~26 000 Zeichen → „400“, in der App „Löschen fehlgeschlagen – Stand zurückgesetzt“. Jetzt `deleteInChunks` (`lib/deleteInChunks.ts`, 200er-Pakete, kurze DB-Fehler werden wiederholt, getestet), genutzt in Sammlung, Wunschliste, Deck, Side Deck und Verkaufen. Bricht es mittendrin ab, nennt die Sammlung die Zahl der schon entfernten Einträge; Verbindungsabbruch lässt die Auswahlleiste nicht mehr hängen. Merke: `.in()` mit Nutzer-Auswahlen immer in Pakete teilen. Keine Migration, kein Layout geändert.
- **2026-12-26** Fix Testdeck-Wert (Nutzerwunsch): In Testdecks zählt eine Karte nur zum Wert, wenn sie (nach Name, wie bei „fehlt“) in der Sammlung liegt – auch der Commander. Gilt für Übersicht/Farb-Ordner (`deckStats`), Deckseite (`deckCardsValue`) und den nächtlichen Schnappschuss in `deck_value_history` (`deckSnapshotValues` im Preis-Cron), alles über `countsForValue` in `lib/deckOverview.ts`. Normale Decks unverändert; der Sammlungswert (`collection_value_history`) zählte Testdecks nie mit. Keine Migration; die gespeicherten Tageswerte der Testdecks bis 26.12. per Daten-Fix aus `card_price_history` umgerechnet (35 Einträge in 5 Decks; Kartenbestand nach `cards.created_at`, daher Näherung – ein am 23.12. neu importiertes Deck rechnet davor mit der heutigen Liste). Die von der App nicht genutzte RPC `snapshot_deck_value` rechnet weiter mit allen Karten.
- **2026-12-26** Fix Deck-Check warf doppelseitige Karten raus (gemeldet: Kessig Naturalist im Tovolar-Deck, bei EDHREC in 91 % der Decks): EDHREC führt sie nur mit der Vorderseite, unsere Decks/Sammlungen als „A // B“, verglichen wurde exakt. `alignNames` (`lib/edhrecNames.ts`) bringt EDHREC-Listen auf die Schreibweise aus Deck → Sammlung → Freunde; genutzt in allen `/api/discover`-Routen mit EDHREC-Daten (Deck-Check, Übersicht, Freunde, Combo, Zusammenspiel, Neues Deck bauen). `loadCardInfo` fragt Scryfall jetzt nach der Vorderseite (`/cards/collection` findet „A // B“ nicht). `loadSalt` findet Salt-Werte jetzt auch über die Vorderseite. Merke: EDHREC-Namen nie direkt mit Kartennamen aus der DB vergleichen. Betroffen waren 81 Karten in 33 Decks; keine Migration.
- **2026-12-26** Deck-Übersicht (/decks, /testdecks): Umschalter „Alle Decks“ · „Farb-Ordner“ (Nutzerwunsch, ähnlich ManaBox). Ordner entstehen automatisch aus der Farbidentität (`groupDecksByColors` in `lib/deckOverview.ts`: Mono-Farben, Gilden, Shards/Wedges, „Ohne <Farbe>“, Fünffarbig, Farblos), mit Deckzahl und Gesamtwert; auf-/zuklappbar, bei Suche/Farbfilter alle offen. Keine Migration: Ansicht (`decks-view`) und offene Ordner (`decks-folders-open`/`testdecks-folders-open`) merkt sich das Gerät in `localStorage`. Geprüft bei 360/390 px.
- **2026-12-18** Fix Trade passt nicht mehr zur Sammlung nach Druckwechsel: Wechselt der Besitzer Druck oder Foil einer Karte, die in einem offenen/vereinbarten Trade steckt, ziehen die Trade-Positionen mit (Migration 071 angewendet, rückwärtskompatibel; `PATCH /api/cards` ruft `trade_items_follow_print` in beiden Pfaden – Umbuchen und Zusammenlegen). Vorher scheiterte „Getauscht“ an `trade_check_stock`. Einzelner Altfall (Titan's Strength, Trade vom 24.11. aus der Zeit der Namenseingabe, anderer „The List“-Druck) per Daten-Fix auf den Druck im Besitz umgehängt. In zurückgerollter Transaktion mit echtem Nutzer geprüft (1 umgehängt, zweiter Aufruf 0).
- **2026-12-18** Fix Wertverlauf (`/stats`): Das Kartendetail der Gewinner/Verlierer zeigte „Noch keine Ordner“, weil `app/stats/page.tsx` weder Ordner noch Zuordnungen (`loadFolderEntries`/`attachFolders`) noch Decks lud. Jetzt wie in der Sammlung geladen und an `CardGrid` durchgereicht (inkl. `deckUses`, `decks`, `onFoldersChanged` → `router.refresh()`).
- **2026-12-18** Fix Doppelvergabe in Trades: Vor Migration 068 (16.12. 21:23) konnten Karten mehrfach vereinbart werden (4 echte Fälle: Laughing Mad, Unsubstantiate, Slagdrill Scrapper, Suspicious Bookcase – je 1× im Besitz, 2× vereinbart). Der Hinweis zählt jetzt gegen den Bestand (`ownedByPrint`/`stockByPrint`/`shortage` in `lib/tradeMarks.ts`, Bestand lädt `app/trades/page.tsx`): Liste „⚠ N Karten öfter vereinbart, als du sie hast“ (vereinbart) bzw. „nicht mehr frei“ (offen); reicht der Bestand, gibt es keine Warnung mehr, „Auch mit … vereinbart“ steht dann grau. Trade-Ansicht: „⚠ Du hast 1×, vereinbart 2× – überbucht“ + Knopf „Herausnehmen“ (`release_item` → `release_trade_item`, Push `tradeItemReleased` an den Partner). Migration 070 angewendet (rückwärtskompatibel), Sperre per Advisory-Lock gegen gleichzeitiges Annehmen. Geprüft bei 360/390 px.
- **2026-12-17** Trade-Ansicht: Steckt eine Karte auch in einem weiteren Trade mit demselben Partner, heißt es jetzt „Steckt auch in eurem vereinbarten/offenen Trade „Name“ bzw. vom Datum“ statt „Schon mit <Partner> vereinbart“ (`competingTrades` liefert dafür `ours`).
- **2026-12-17** Fix „Fehler beim Laden: canceling statement due to statement timeout“ in der Sammlung: Ein von Hand gestarteter Katalog-Abgleich (111 000 Drucke, alle neu geschrieben, je 8 Indizes) lastete die Datenbank ~15 Min. aus, die Kartenabfrage lief ins 8-s-Limit. Migration 069 (angewendet, rückwärtskompatibel): `catalog_upsert(jsonb)` überspringt unveränderte Drucke. `/api/cron/catalog`: nur noch ein Schreibblock gleichzeitig + 150 ms Pause dazwischen; deutsche Namen in 300er-Paketen (vorher 2000, scheiterte am Zeitlimit – letzter erfolgreicher Lauf 20.11.) mit Halbieren/Wiederholen bei Engpässen (`saveNames`). Sammlung: einmal still neu versuchen (`retryTransient`, `lib/dbErrors.ts`), sonst deutsche Meldung + „Neu laden“. In zurückgerollter Transaktion geprüft (unverändert → 0, Preis geändert → 1). Geprüft bei 360/390 px.
- **2026-12-17** Trade-Fenster aus geteilter Sammlung/Wunschliste/Entdecken/Deck-Analyse (`TradeComposer`): Statt des Suchfelds für eigene Karten gibt es wie in der Trade-Ansicht „+ Aus deiner Sammlung“ und „+ Aus …s Sammlung“, beide öffnen `TradeCardPicker` (Suche, Filter, Wünsche oben, Decks ausgeblendet). Sammlungen werden erst beim Öffnen geladen (`loadTradeCollection`, aus `TradeView` nach `TradeCardPicker.tsx` verschoben). Karten im Korb öffnen per Tipp den `CardViewer`. Geprüft bei 360/390 px.
- **2026-12-16** Trade-Stempel: In geteilten Sammlungen (`CardGrid`-Prop `tradeMarks`, Logik `lib/tradeMarks.ts`) trägt das Exemplar des angefragten Freundes einen schrägen Stempel ANGEFRAGT/VEREINBART/ABGELEHNT (je Besitzer + Kartenname, auch Trades, die der Freund mir vorgeschlagen hat; abgelehnt bis zur erneuten Anfrage). Gleiche Karte bei anderen Freunden: Chip „⇄ bei …“. VERGEBEN (abgedunkelt), wenn alle Exemplare des Drucks mit jemand anderem vereinbart sind – Anfragen dann gesperrt (Kartendetail, Mehrfachauswahl, Server). Kartendetail: Text „Angefragt bei X seit …“ + „Trade öffnen“ (`/trades?open=`). Chip „⇄ Angefragte ausblenden“. Besitzer: in der Trade-Ansicht je eigener Karte „⇄ Auch angefragt von …“ / „⚠ Schon mit … vereinbart“, in der Verhandlungsliste als Zähler (`competingTrades`). Migration 068 angewendet (rückwärtskompatibel), RPCs mit echten Nutzern in zurückgerollter Transaktion geprüft. Geprüft bei 360/390 px.
- **2026-12-16** Fix Termine: Reiter „Runden“/„Vorbereitung“ waren auf Touch-Geräten nicht antippbar. Ursache: `.hit` (unsichtbare 44-px-Fläche per `::before`, absolut positioniert) an ✕ (Teilnehmer) und ✎/🗑 (Runden) ohne `relative` → die Fläche richtete sich an der Seite aus, war seitenbreit und lag über den Reitern. Knöpfe haben jetzt `relative`. Merke: `hit` immer zusammen mit `relative` (oder anderer Positionierung) verwenden. Geprüft mit Produktions-Build und Touch-Emulation (390 px).
- **2026-12-16** Wertverlauf: Ein Eintrag in `collection_value_history` ist der Stand am Tagesende (jeder Scan überschreibt „heute“). Startpunkt eines Zeitraums ist daher der letzte Eintrag *vor* dem Stichtag (`historyInRange` in `lib/valueDelta.ts`). Vorher zeigte „1 Tag“ gestern gescannte Karten als „keine neuen Karten“. Y-Achse der Gesamtwert-Kurve mit Auto-Bereich. Geprüft bei 360/390 px.
- **2026-12-16** Termine: Reiter **Runden** · **Vorbereitung** im Termin (`components/EventRounds.tsx`; „Runden“ zuerst am Spieltag/danach oder sobald Runden existieren). Neue Runde: Spieler-Chips (Teilnehmer), je Spieler Deck-Auswahl aus seinen Decks oder „Anderes Deck …“ (Freitext) und Platz-Chips 1…n (🥇🥈🥉, erneut tippen = weg); Vorbelegung aus der letzten Runde (`newRoundDraft`). Dauer: „⏱ Läuft noch“ (Runde starten, an der Runde „Beenden“ → `finish_event_round`), Schnellwahl 30/45/60/90/120 Min oder eigene Minuten. Rundenkarte: Spieler nach Platz mit Commander-Bild (antippbar → `CardViewer`, alle Commander durchwischbar), bearbeiten ✎, löschen 🗑 (mit Rückfrage). Ab 2 Runden Tabelle (Siege, Runden, Ø-Platz). Migration 067 angewendet (zuerst mit Sieger-Feld, direkt danach auf Platz je Spieler umgestellt – Tabelle war leer). RPCs mit echtem Nutzer in zurückgerollter Transaktion getestet. Geprüft bei 360/390 px.
- **2026-12-16** Termine: Ort als Pflichtfeld „Wo?“ direkt unter dem Titel (neu und Bearbeiten; DB bleibt nullable für Altbestand). Terminliste zeigt den Ort als eigene Zeile „📍 …“ statt klein hinter „in X Tagen“, sonst „📍 Ort noch offen“; im Termin ebenso (Ersteller: „… über „Bearbeiten“ eintragen“). Erster Termin: Ort „Bei Nils“ (per SQL nachgetragen). Geprüft bei 360/390 px.
- **2026-12-16** Termin-Vorbereitung: Karten (Mitbringen, Bekommen, alle Trade-Blöcke) öffnen per Tipp auf Bild/Name den `CardViewer`, durchwischbar über alle Karten des Treffens (jede Position einmal); das Häkchen „eingepackt“ ist ein eigenes Bedienelement. Neue Pflicht-Regel in `CLAUDE.md`: Karten in jeder Liste sind antippbar. Geprüft bei 360/390 px.
- **2026-12-16** Neuer Bereich **Termine** (`/events`, im „Mehr“-Menü unter „Freunde & Tauschen“): Liste kommender Treffen (Datumskachel, „in 4 Tagen“, Teilnehmer, Chip „Ich bin dabei“/„✓ Dabei“), vergangene aufklappbar; „Neuen Termin anlegen“ (Titel, Tag – Vorschlag nächster Samstag –, Uhrzeit, Ort, Notiz, Teilnehmer-Chips, Standard alle Freunde). Detail `/events/[id]`: zusagen/absagen, Ersteller bearbeitet/löscht, Teilnehmer entfernen (✕) und Freunde hinzufügen. **Vorbereitung**: vereinbarte Trades zwischen Teilnehmern – „Du bringst mit“ (Abhak-Liste, nur auf dem Gerät in `localStorage`), „Du bekommst“, „Deine vereinbarten Trades“ (Link in den Trade) und „Weitere Trades in der Runde“. Migration 066 (angewendet); erster Termin angelegt: „Magic-Treffen“, Sa 19.12.2026 ab 9:00, alle vier aus dem Freundeskreis. Geprüft bei 360/390 px mit Beispieldaten.
- **2026-12-16** Vercel-Deployment-Speicher (Hobby: 10 GB) war voll – jedes Deployment trägt ~70 MB statische Daten (`public/scan-data` 27 MB, `public/ml` 14 MB, OCR-Dateien), und jeder Push auf einen `claude/*`-Zweig erzeugte zusätzlich zum `main`-Merge ein Preview-Deployment. Jetzt `ignoreCommand` in `vercel.json`: Vercel baut nur noch `main` (Previews werden als „Canceled“ ohne Speicher übersprungen; PRs prüft weiterhin die GitHub-CI inkl. `next build`). Empfohlen zusätzlich im Vercel-Dashboard: Deployment-Retention (Previews/Fehler/Abgebrochene kurz halten).
- **2026-12-15** „Ähnliche Karten in deiner Sammlung“ (`SimilarCards`, Trades + Wunschliste): Zeilen sind antippbar und öffnen den `CardViewer` (per Portal über einer bereits offenen Kartenansicht, Klick/Wischen wird nicht nach hinten durchgereicht). Geprüft bei 360/390 px.
- **2026-12-15** „×2+ Doppelt“ aus Chip-Leiste und Abschnitt „Bestand“ entfernt (überall: Sammlung, Geteilt, Trade-Kartenwahl, Trade-Sammlung). Jetzt Schnellfilter im Reiter „Erweitert“ (`AdvancedSearch`, Prop `dupes`, gesetzt über `Filters dupesFilter`) = Bedingung „Anzahl (alle Drucke) ≥ 2“ (`toggleDupesRule`/`hasDupesRule` in `lib/advancedFilter.ts`, getestet). Aktiv als eigener Chip „×2+ Doppelt ✕“; alte gespeicherte `dupes: true` wirken weiter und lassen sich per Chip entfernen. Geprüft bei 360/390 px.
- **2026-12-15** `TradeCardPicker`: Zeile ist nicht mehr ein einziger Hinzufügen-Knopf – Bild/Name öffnen den `CardViewer` (blättern durch die angezeigte Liste, mit Wählen/Abwählen als Aktion), rechts `PickStepper`: „+“, nach dem Wählen „✕/− n +“. Neue Prop `onRemove` (TradeView: `setBasketQty` −1). Geprüft bei 360/390 px.
- **2026-12-15** Trade-Ansicht: neu hinzugefügte, noch nicht gesendete Karten („von dir neu“) öffnen per Tipp auf Bild oder Name den `CardViewer` (werden hinter den Trade-Karten in `viewerCards` angehängt); vorher nur gesendete Karten antippbar. Geprüft bei 360/390 px.
- **2026-12-15** Neuigkeiten-Eintrag für den Fix „★ Wunschliste immer sichtbar“ nachgetragen; Regel geändert: auch Fehlerkorrekturen bekommen immer einen Eintrag in `lib/releaseNotes.ts` (`CLAUDE.md`).
- **2026-12-15** Trade-Kartenwahl: Chip „★ Wunschliste“ steht in der Sammlung des Freundes immer da (vorher nur, wenn freie Wunschkarten da waren – sonst unsichtbar). Leer-Hinweis erklärt, ob Wunschkarten nur in Decks/Side Decks stecken („Auch aus Decks“ zeigt sie) oder gar nicht vorhanden sind.
- **2026-12-15** Trades-Reiter: „Verhandlungen“ samt Zahl lief auf dem iPhone (größere Schrift) rechts über den Reiter hinaus. Beschriftungen trennen jetzt (`hyphens-auto`, zweizeilig), die Zahl „wartet auf dich“ sitzt als Abzeichen oben rechts in der Ecke (`TradesClient`). Geprüft bei 360/390 px, auch mit 20–22 px Grundschrift.
- **2026-12-15** Trade-Kartenwahl mit Filtern: `TradeCardPicker` nutzt jetzt `Filters` + `filterAndSortCards` wie die Sammlung (Suche inkl. „Im Text“, Farben, Filter-Blatt, Sortierung, ⇄ Tausch, ×2+ Doppelt) und den Kurzfilter-Chip „★ Wunschliste“ (nur in der Partner-Sammlung); „Auch aus Decks“ ist ein Chip in derselben Leiste. Bei Standard-Sortierung (Name ↑) bleiben Wünsche und Tauschangebote oben (`pickOrder(…, keepOrder)`), eine andere Sortierung gilt für die ganze Liste. Eigene Sammlung lädt dafür zusätzlich `rarity, type_line, colors, color_identity, cmc, oracle_text, created_at`. Keine Migration. Geprüft bei 360/390 px.
- **2026-12-15** Trades, Schritt 3 – Smart Match (Reiter „Smart Match“, `components/TradeSmartMatchTab.tsx`, Logik `lib/smartMatch.ts` mit Tests, Laden in `lib/smartMatchData.ts`): je Freund eine Karte mit Wertbilanz – du bekommst Karten von deiner Wunschliste aus der Sammlung des Freundes (nur bei freigegebener Sammlung), der Freund bekommt Karten von dessen Wunschliste, die du hast. Nichts, was nur in Decks/Side Decks steckt (Zahl der ausgelassenen Treffer steht darunter). Vorauswahl: alle Kombinationen der ersten 10 Kandidaten je Seite, Bewertung = gemeinsamer Wert − Differenz, freie (nicht zum Tausch angebotene) Karten zählen halb → Tauschkarten zuerst. Je Karte Klartext („Steht auf Maras Wunschliste“, „Mara bietet sie zum Tausch an“, „Nicht zum Tausch angeboten – nur auf Nachfrage“). Häkchen ändern die Auswahl, „Als Trade öffnen“ öffnet `TradeView` als neuen Trade mit beiden Seiten vorbefüllt (neue Prop `initialGive`). Migration 065 `friend_wishlist` (angewendet). Geprüft bei 360/390 px mit gemockten Daten.
- **2026-12-15** Trades, Schritt 4 – „Ähnliche Karten in deiner Sammlung“ zu Wünschen: Logik `lib/similarCards.ts` (rein, getestet): Funktion einer Karte aus gecachten Scryfall-Rollen (`card_roles`, kein neuer Abruf) ∪ eigenen Oracle-Mustern (Removal, Counterspell, Board Wipe, Ramp, Kartenvorteil, Tutor, Schutz, Rekursion, Blinken, Kopieren, Spielsteine; Länder: Fixing; Erinnerungstext in Klammern zählt nicht). Ersatz braucht eine gemeinsame Funktion, Farbidentität innerhalb der des Wunsches, Land nur für Land, Manawert ±3; Punkte für gleichen Typ, Manawert, gleiche Farben und gleiches Removal-Ziel, Abzug wenn ganz in Decks verbaut. Klartext „Auch ein Counterspell für 2 Mana“ + Details („Spontanzauber wie gewünscht · 1 Mana günstiger“) + Verfügbarkeit („Frei in deiner Sammlung“, „Liegt in Side Deck X“). Route `GET /api/wishlist/similar` (alle Wünsche auf einmal, je Wunsch bis 6), Hook `lib/useSimilarCards.ts` (ein Abruf je Seite), Komponente `components/SimilarCards.tsx` (aufklappbar, ohne Treffer unsichtbar). Eingebunden unter jeder Wunsch-Zeile in Trades → „Meine Wünsche“ (`TradeWishExtra`) sowie in der Wunschliste: Kartendetail (CardViewer) und „N ähnliche bei dir“ in der Listenansicht. Keine Migration. Geprüft bei 360/390 px mit gemockter API; Vorschlagsqualität mit echten Wunschnamen gegen 1 400 Commander-Karten von Scryfall.
- **2026-12-15** Trades, Schritt 2 – Reiter „Meine Wünsche“ · „Smart Match“ · „Verhandlungen“ (`TradesClient`, `?tab=wishes|match|deals`; Start in „Verhandlungen“, wenn ein Trade auf mich wartet, sonst „Meine Wünsche“; rote Zahl am Reiter). **Meine Wünsche** (`components/TradeWishesTab.tsx`, Logik `lib/wishOffers.ts` mit Tests): lädt im Browser die eigene Wunschliste und aus jeder freigegebenen Sammlung (`collections_shared_with_me` → `shared_collection` gefiltert auf die Wunschnamen, + `shared_deck_usage`) die passenden Exemplare; je Wunsch und Freund das beste Angebot mit Status „zum Tausch markiert“ / „frei in der Sammlung“ / „liegt in Deck X“ / „im Side Deck X“. Filter-Chips (umbrechend): ⇄ Nur Tauschkarten, Auch aus Decks, Auch aus Side Decks (Deck-Angebote standardmäßig aus). Antippen legt das Exemplar in den Entwurf je Freund (`trade-drafts` im Browser, wie unter „Geteilt“); Entwürfe (`components/TradeDraftList.tsx`) öffnen per Tipp die `TradeView` als neuen Trade, vorbefüllt (`initialReceive`); nach dem Senden wird der Entwurf gelöscht. Hinweis auf Freunde ohne Freigabe. **Smart Match**: Platzhalter `components/TradeSmartMatchTab.tsx` (Props `friends`, `onOpenTrade(partner, receive?)`), Inhalt folgt in Schritt 3. **Platz für Schritt 4**: `components/TradeWishExtra.tsx` wird unter jeder Wunsch-Zeile gerendert (bekommt die `WishRow`), liefert bisher nichts. **Verhandlungen**: bisherige Liste nach Status mit `TradeRow` und „Neuen Trade erstellen“. Geprüft bei 360/390 px mit Beispieldaten.
- **2026-12-15** Trades, Schritt 1 – neue Trade-Ansicht (`components/TradeView.tsx`, Logik `lib/tradeView.ts` mit Tests): ein Trade öffnet sich ganz statt als Karte mit Knöpfen plus separatem Bearbeiten-Fenster. Statusleiste Entwurf → Verhandlung → Vereinbart → Getauscht, Hinweis „X hat geändert – du bist dran“ mit den Änderungen (+/−) aus `trades.last_change`, Bilanz-Balken, beide Kartenlisten. Bis zur Vereinbarung ändern beide: ✕/↺ an Karten, neue Karten über `TradeCardPicker` (Liste statt Raster: Wunschliste oben, dann zum Tausch angeboten; Karten, die ganz in Decks/Side Decks stecken, ausgeblendet mit Schalter). Von der anderen Seite entfernte Karten bleiben durchgestrichen sichtbar und lassen sich zurückholen. Knöpfe je Stand: senden / Gegenangebot senden / So vereinbaren / Ablehnen / Zurückziehen / Absagen / Getauscht ✓. Sprechende Verfügbarkeit („Mara bietet sie zum Tausch an“, „Nicht zum Tausch angeboten – nur auf Nachfrage“, „Steckt in deinem Deck“). Liste der Trades als kompakte Zeilen; `/trades?open=<id>` öffnet direkt. Entfernt: `TradeEditor`, Teilannahme per Häkchen, Karten per Name (`buildFromText`, `partnerEmail`). Migration 064 (`last_change`, `rounds`, `edit_trade` nur bei `pending`). Geprüft bei 360/390 px mit Beispieldaten.
- **2026-12-15** Farbfilter: „Farblos“ lässt sich mit Farben kombinieren (vorher löschte das Antippen von Farblos alle Farben und umgekehrt). Logik in `colorTest` (`lib/advancedFilter.ts`): positive Operatoren = farblos ODER Farben, negative = nicht farblos UND Farben; Farbleiste in `Filters` und `AdvancedSearch` schaltet C wie jede Farbe. Migration `063_colorless_combinable.sql` (angewendet): `catalog_browse` mit gleicher Logik; außerdem wertet `p_color_mode = 'identity'` (Innerhalb von) im Katalog jetzt die Farbidentität aus – vorher fiel es auf „genau“ zurück.
- **2026-12-13** Chip „★ Wunschliste N“ in fremden Sammlungen: im Trade-Browser (Sammlung des Partners) und unter „Geteilt“ – zeigt nur Karten, die auf der eigenen Wunschliste stehen (Abgleich über den Namen der Vorderseite, `lib/useWishlistNames.ts`). Erscheint nur, wenn es Treffer gibt.
- **2026-12-12** Deck-Kartenliste aufgeräumt: „Karte hinzufügen“ ist aus der Seite ins ⋯-Menü gewandert (öffnet das Eingabefeld samt „Importieren“, ✕ schließt; bei einem Deck nur mit Commander gleich offen), ebenso „Mehrere auswählen“; im Kopf der Liste stattdessen die Ansichtsumschaltung. Filter wie in der Sammlung (gemeinsame `Filters`-Komponente: Suche, Farben mit Dynamics-Operatoren, Typ, Manawert, Preis, Set, Erweitert, Sortierung; Zahlen an den Chips). Die Rollen-Chips (viel Platz) sind ein einzelner Chip „Rolle ▾“ mit Auswahlblatt. Neue Prop `exclude` an `Filters`/`AdvancedSearch` blendet Felder aus, die es nicht gibt (Deck: Seltenheit, Anzahl, Tausch, Deck, Ordner).
- **2026-12-12** Deck-Seite: Reiter „Analyse“ und „Tuning“ zu **„Check“** zusammengelegt. Oben der Deck-Check (`DeckAnalysisClient`, bisher eigene Seite `/discover/deck/[id]` – leitet jetzt auf `/decks/[id]?tab=check` um; Kopf ohne Deckname/„Deck öffnen“, meldet Änderungen per `onChanged` → `router.refresh`). Darunter einklappbare Abschnitte (`CheckSection`): Regeln & Power-Level (Legalität, Salz, Bracket – öffnet sich beim Tippen auf das Legalitäts-Abzeichen), Combos, Baubarkeit aus der Sammlung, Weitere Kennzahlen (Rollen, Manabasis, Kurve, Scryfall-Vorschläge – Dopplungen räumt ein Folge-PR auf). Alte Reiter-Schlüssel `analysis`/`improve` führen zum Check. Entfernt: KI-Deck-Coach (`DeckCoachPanel`, `/api/decks/[id]/coach`, `lib/deckCoach.ts`, Test) und `/api/ai-results/[id]`; gespeicherte Coach-Ergebnisse in `ai_results` bleiben unangetastet.
- **2026-12-12** Deck-Check, Vorschlagszeilen (`AddRow`, u. a. „Typische Länder“): Herkunft (Sammlung/Freund · Trade) und Preis stehen jetzt in einer eigenen Zeile unter Name und Grund statt daneben – vorher schob der Freundes-Chip über den Namen und lief bei 360 px über. `SourceBadge`: Freundes-Chip kürzt (`max-w-full truncate`) statt `whitespace-nowrap`.
- **2026-12-12** Wertverlauf korrigiert: „davon −0,27 € durch entfernte Karten“ trotz unveränderter Sammlung. Ursache: `record_card_price` überschrieb tagsüber den Tagespreis (z. B. bei Deck-Importen anderer Nutzer), der Vergleich „seit gestern“ passte dann nicht mehr zum Snapshot. Jetzt: Tagespreis wird nur einmal geschrieben (nächtlicher Lauf bleibt verbindlich), `snapshot_collection_value` rechnet wie der nächtliche Lauf, neue Spalte `card_count`; „neue“/„entfernte Karten“ nur noch, wenn sich die Anzahl wirklich geändert hat, sonst „Rest: Preis- und Bestandsänderungen“ (`lib/valueDelta.ts`). Migration 062 angewendet.
- **2026-12-12** Mobil-Prüfung der ganzen App (360/390 px) mit Testkonto und echten Kartendaten: alle 33 Seiten inkl. Deck-Reiter und Entdecken-Reiter sowie 30 Zustände (Mehr-Blatt, Filter-Blätter, Kartendetail, Auswahlmodus, Deck-Menü/Bearbeiten/Suche, Trade-Fenster, Verkaufs-Reiter …). Gemessen: Elemente über dem Bildschirmrand, seitlich wischbare Leisten, Text, der aus Knöpfen/Chips läuft. Behoben: untere Tab-Leiste bei 360 px („Sammlung“/„Entdecken“ 5 px zu breit → schmalere Innenabstände unter 380 px), Side-Deck-Knöpfe („Aus Sammlung wählen“ bricht um), Zusatzaktionen der Auswahlleiste („⇄ Nicht tauschen“ – Knöpfe nehmen ihre Textbreite, `flex-auto`), Vorschlagszeilen in der Deck-Analyse (Quelle/Preis rutscht bei Platzmangel in eine zweite Zeile).
- **2026-12-12** Synergien nur noch Combos: die freien EDHREC-Einzelkarten unter „Zu erweitern“ entfallen (gehören in den Deck-Check); `/api/discover/synergies` lädt dafür keine EDHREC-Seiten mehr, `groupSynergies` ohne `unused`/`cards`.
- **2026-12-12** Entdecken: `DeckDetails` als umrahmter Kasten (Kopfzeile abgesetzt, Inhalt im selben Rahmen, Abschnittsköpfe mit Farbpunkt), damit klar ist, wo ein Deck endet. Combo-Detail aus einem Deck heraus (`/discover/combo/[id]?deck=<id>`, API ebenso) plant und zeigt nur dieses Deck („In diesem Deck“); ohne Parameter wie bisher alle passenden Decks. „Tausch übernehmen“ auch für Combo-Karten, die schon in einem anderen Deck stecken (Hinweis „Steckt auch in …“, Karte bleibt dort) – Wunschliste/Kaufen nur noch für nicht besessene. Combo-Anleitung ohne KI: `lib/comboSteps.ts` (`comboStart`: Zonen auf Deutsch) + Voraussetzungen/Schritte/Ergebnis von Spellbook; Route `/api/discover/combo/[id]/guide` und `lib/comboGuide.ts` entfernt (gespeicherte `combo-guide:v1:*` werden nicht mehr gelesen).
- **2026-12-12** Erweiterte Suche: Feld „Ordner“ (Ist gleich / Ist ungleich / Enthält Daten = in einem Ordner / Enthält keine Daten = in keinem Ordner) für Sammlung und Wunschliste; nutzt `folder_ids` der Einträge, Unterordner mit „Eltern › Kind“-Namen. Nur sichtbar, wenn Ordner existieren (Prop `folders` an `Filters`).
- **2026-12-12** Gespeicherte Suchen: „☆ Speichern“ im Filter-Blatt (Name per Dialog, gleicher Name → überschreiben), Chips „Meine Suchen“ über der Filterzeile in Sammlung, Wunschliste und Geteilt. Antippen wendet an (★ = aktiv, • = seitdem geändert); aktive/geänderte Suche öffnet Menü: Änderungen speichern / Wieder anwenden / Filter aufheben / Umbenennen / Löschen (mit Rückgängig). Vergleich ohne Leer-/Standardwerte und ohne Gruppierung (`lib/savedSearches.ts`). Tabelle `saved_searches` (Migration 061, angewendet).
- **2026-12-12** Filter neu: Farb-Operatoren wie in MS Dynamics (Enthält – jetzt Standard –, Ist gleich, Ist ungleich, Enthält nicht, Innerhalb von); Zahlen an den Chips (Typ, Manawert, Preis, Seltenheit = Treffer beim Dazunehmen, Prop `facetCount`); doppeltes Suchfeld im Blatt entfernt; Reiter „Erweitert“ mit Bedingungen (Feld · Operator · Wert, UND + ODER-Gruppe) für Sammlung, Wunschliste, Geteilt und Trade-Browser. Katalog: „Ohne diese“ wirkte serverseitig wie „Genau diese“ – jetzt nur noch Enthält / Ist gleich / Innerhalb von.
- **2026-12-12** Entdecken → Deck-Check ebenfalls als `DeckDetails` (eingeklappt, Farbidentität + Note in der Zeile); aufgeklappt nächste Schritte, Gerüst-Chips (`health.checks`: grün erfüllt, gelb unter Ziel, rot unter Minimum), Kartenzahl/Ø-Manawert und Knopf zum vollständigen Check `/discover/deck/[id]`. Synergien: fehlende Combo-Karte und freie EDHREC-Karten öffnen den `CardViewer` (fehlende mit „Trade mit …“). Fix: Kartenbilder in Knöpfen hatten 0 px Tippfläche (Knopf jetzt `flex`).
- **2026-12-12** Entdecken → Synergien je Deck (einklappbar wie „Bei Freunden“, gemeinsame `DeckDetails`): „Vorhanden“ = Combos komplett im Deck; „Zu erweitern“ = Combos, von denen das Deck ≥ 1 Karte hat und die zur Farbidentität passen (Rest aus der Sammlung oder genau eine fehlende Karte mit Freund/Cardmarket), plus bis zu 6 freie EDHREC-Karten je Deck. Übrige Combos unter „Ohne passendes Deck“. Logik in `lib/synergyGroups.ts` (getestet); `Combo.identity` aus Commander Spellbook (`identity`), ältere gespeicherte Stände ohne Identität landen unter „Ohne passendes Deck“. API `/api/discover/synergies` liefert `decks`/`others` statt `complete`/`almost`/`unused`; bis zu 40 statt 15 Combos.
- **2026-12-12** Entdecken → Bei Freunden: jedes Deck als einklappbare Zeile (`<details>`, Standard eingeklappt) mit Commander, Anzahl passender Karten und Pfeil; aufgeklappt die bisherige Kartenliste mit Trade-Knöpfen. Bild bzw. Name einer Karte öffnen den `CardViewer` (Blättern innerhalb des Decks, Grund als Info, je Freund „Trade mit …“).
- **2026-12-15** Scanner-Töne robuster: Dateien werden schon beim Öffnen der Scanner-Seite geladen (`preloadScanSound`), und ein Ton wartet bis 0,6 s auf das Laden statt sofort den alten Ersatz-Piep zu spielen.
- **2026-12-15** Scanner-Töne nach Kartenwert (Spielautomat: Walze rastet ein, Glockentöne aufwärts): unter 1 € / ab 1 € / ab 5 € (Foil-Preis bei Foil), nicht erkannt abwärts. Dateien `public/sounds/scan/*.mp3` (je ~10–20 KB, selbst synthetisiert mit `scripts/sounds/slot.py`), geladen per Web Audio, Cache `mtg-data-sounds-v1`, Ersatzton ohne Dateien. Freigeschaltet beim Tipp auf „Scanner starten“ (`lib/scanSound.ts`) – vorher blieb der Piep auf dem iPhone oft stumm (AudioContext außerhalb eines Tipps erzeugt). Audio Session „playback“ (iOS 17), solange der Scanner läuft: Ton auch bei Lautlos; laufende Musik pausiert dabei. Sofort bestätigte Karten: Ton, sobald der Preis da ist (max. 0,9 s, dann normaler Ton und ggf. der bessere hinterher). `sounds/` ohne Login (Middleware).
- **2026-12-15** Scanner-Druckwahl: Ist das Foto zwischen gleich aussehenden Drucken nicht eindeutig (z. B. A25 vs. The List), wählt die Ersatzwahl (`fallbackPrint`) nur noch unter den Drucken, die dem Foto ähnlich sehen (≤ 12 Bit schlechter als der beste) – vorher gewann der älteste Erweiterungsdruck mit ganz anderem Bild (Fallen Angel → Legends statt A25). Ohne reguläre Erweiterung in dieser Gruppe der älteste Nachdruck, The List zuletzt. „The List“ wird jetzt erst nach der Druckwahl geprüft (mit dem gewählten Druck), statt parallel – beide überschrieben sich teils, und bei unsicherem Druck fiel die Prüfung ganz weg.
- **2026-12-15** „The List“ ohne Netz: Das Scanner-Datenpaket enthält die Ecken-Vorlagen (linke untere Ecke, 20×40, int8) aller 5 742 The-List-Drucke und ihrer Originale (11 519 Vorlagen, `base/list.bin.gz`, 5,8 MB gepackt; App entpackt per `DecompressionStream`). `checkList` nimmt sie aus dem Paket statt zwei Kartenbilder zu laden; ohne Paket wie bisher. Gilt auch für am Bild erkannte Karten. Nachtrag (`update.mjs`) ergänzt neue The-List-Drucke in `delta/list.bin.gz`. Paket jetzt ~41 MB. Prüfung: Paket- vs. Bildvorlage Kosinus ≥ 0,998; 205 Paare, 0 Fehlentscheidungen.
- **2026-12-15** Scanner-Datenpaket wird beim Öffnen des Scanners angeboten (Blatt „Bilderkennung laden?“ mit „Laden und Scanner starten“ / „Ohne Bilderkennung starten“, wie bei ManaBox); „Ohne“ gilt bis zum nächsten Seitenaufruf. Während des Ladens zeigt das Kamerabild „Bilderkennung lädt … N %“, gescannt wird schon. Kasten auf der Startseite bleibt.
- **2026-12-14** Scanner-Bilderkennung (Datenpaket, wie bei Kartenscanner-Apps): Im Scanner „Bilderkennung laden“ (~36 MB, danach im Gerätespeicher, `lib/scanPackClient.ts`). Das Kamerabild wird entzerrt, auf 146×204 px verkleinert (`cardForImage`) und mit MobileNet V2 (TensorFlow.js, WebGL) zu einem 256er-Vektor (3×3 Bereiche, Kanal-PCA, gelernte Weißung aus künstlichen Kamerabildern) – Suche über alle 53 252 Artworks (`lib/scanPack.ts`, int8). Ersatz, wenn der Text nicht reicht (`acceptByImage`): Bild + gelesener Teiltext passen (unter den ersten 10 Treffern), Bild allein mit Vorsprung ≥ 0,12, oder ≥ 0,06 bei zwei gleichen Bildern; bei wenig Licht nie Bild allein. Manuell/Foto: Bildtreffer als Vorschläge. Druckwahl: Fingerabdrücke aller Drucke aus dem Paket (`printHash`), dann alle Drucke statt höchstens 40 verglichen. Messstand: nicht erkannt typisch 15,5 → 4 %, schwer 21,5 → 5 %, dunkel 25 → 11 %, keine zusätzlichen Fehlgriffe. Middleware lässt `scan-data/` und `ml/` ohne Login durch. Nachtrag neuer Sets: `scripts/scan-pack/update.mjs` + monatliche Action.
- **2026-12-14** Scanner: The List nach Auswertung der `scan_reports` vom 13./14.12. (49 Berichte: alle 28 Druck-Korrekturen waren The List → Original, 21 nicht erkannt, meist ohne lesbaren Text). Die The-List-Prüfung (`checkList`) setzte gelesenes Set + Nummer voraus und lief deshalb fast nie. Jetzt geht sie vom erkannten Druck aus: `listPair` (lib/printChoice) findet den The-List-Druck mit gleichem Aufdruck („CMM-33“), sonst den einzigen The-List-Druck der Karte, samt Original als Vergleichsvorlage (traf alle 28 Fälle). `listStreak` (lib/scanStack): sind zwei der drei letzten Einträge aus The List, genügt ein unklarer Symbol-Vergleich für The List. `setAlternative` nimmt optional das Original als Rücktausch-Druck.
- **2026-12-12** Nichts ragt mehr über den Bildschirmrand: Alle seitlich wischbaren Chip-Leisten umbrechend statt `overflow-x-auto` – Filterzeile der Sammlung/Kataloge (`Filters`), aktive Filter auf Commander-Seiten, Rollen-Chips im Deck, Freunde-Auswahl der Wunschliste; Trades-Status als 2×2-Raster (ab `sm` eine Zeile). `.chip`/`chipCls` mit `max-w-full`, aktive Filter-Chips kürzen lange Texte (`truncate`). Reiter (`.segment`, `Segmented` im Filter-Blatt) brechen lange Beschriftungen zweizeilig um statt sie abzuschneiden („Bei Freunden“, „Nur Sammlung“, „Nur aus meiner Sammlung“). Geprüft per Playwright bei 360/390 px (Entdecken mit allen Reitern, Filterzeile, Filter-Blatt, alle Reiterleisten). Regel in `CLAUDE.md` präzisiert.
- **2026-12-11** Combo-Detailseite `/discover/combo/[id]` (Spellbook-Varianten-ID; „Entdecken → Synergien“ verlinkt komplette und Fast-Combos). `GET /api/discover/combo/[id]`: Variante über `getComboVariant` (gespeichert unter `spellbook:variant:v1:<id>` in `scryfall_cache`, `lib/comboData.ts`), Karten mit Besitz/frei/Decks/Freunden/Preis, passende Decks (`comboFits`: Farbidentität deckt die Combo ab; komplette zuerst, dann nach vorhandenen Combo-Karten) und für die besten zwei je fehlender Karte ein Streichkandidat (`comboCuts`: entbehrlichste Nicht-Länder laut EDHREC/Rollen, nie Commander/„behalten“/Combo-Teile) plus zwei Alternativen; Tausch direkt übernehmbar, wenn die Karte frei in der Sammlung liegt, sonst Wunschliste/Cardmarket. `GET …/guide`: deutsche Spielanleitung von Claude (Zusammenfassung, Voraussetzungen, Ablauf, Gewinnen, Tipps, Schwachstellen) aus Kartentexten + Spellbook-Schritten, global gespeichert unter `combo-guide:v1:<id>`; ohne API-Schlüssel/bei Fehler die englischen Spellbook-Schritte.
- **2026-12-11** Deck-Import wieder sichtbar: Knopf „Liste importieren“ direkt neben „Karte hinzufügen“ (zusätzlich zum ⋯-Menü); bei einem Deck nur mit Commander ist der Import gleich offen.
- **2026-12-11** Feinschliff: Knöpfe im alten Stil (`bg-zinc-800 … rounded-md`) auf `btn-secondary`/`btn-ghost`/`chip`/`segmented` umgestellt; erklärende Texte von 10–11 px auf 12 px (`text-xs`), Abzeichen auf Kartenbildern bleiben klein. Neue Utility `.hit` (globals.css): auf Touch-Geräten unsichtbare Tippfläche ≥ 44 px Höhe für 55 kleine Knöpfe/Links, ohne sichtbare Änderung. Ladegerüste je Seitentyp (`components/ui/Skeletons.tsx`: Deck-Übersicht, Deck-Detail, Listen) für /decks, /testdecks, /decks/[id], /trades, /friends, /loans, /news.
- **2026-12-11** Trades nach Status: Reiter „Warten auf dich“ (rote Zahl), „Beim Partner“, „Vereinbart“, „Erledigt“ statt einer langen Verlaufsliste (`lib/tradeGroups.ts`). Start im ersten sinnvollen Reiter (dich → vereinbart → Partner → erledigt); nach Annehmen/Durchführen/Neu-Anlegen springt die Ansicht in den passenden Reiter, Rückmeldungen als Einblendung.
- **2026-12-11** Navigation: „Mehr“ (Handy-Blatt und Desktop-Menü) in Gruppen „Sammeln & Decks“, „Freunde & Tauschen“, „Werkzeuge“ (`MORE_GROUPS` in AppNav). Rote Zähler für Trades, die auf mich warten (`pending` und `awaiting_id ?? partner_id` = ich, `lib/navBadges.ts`), und Freundschaftsanfragen an mich – am Eintrag und als Summe am „Mehr“-Knopf; neu geladen bei jedem Seitenwechsel.
- **2026-12-11** Deck-Übersicht (/decks, /testdecks): Kopfzeile mit Anzahl, Karten gesamt und Gesamtwert; je Deck „N/100 Karten“ (gelb, wenn unvollständig), Wert und „N fehlen“ (nicht in der Sammlung, ohne Commander). Suche (Name/Commander/Partner), Farbfilter (alle gewählten Farben enthalten; Farblos exklusiv) und Sortierung Neueste/Name/Wert/Kartenzahl (gemerkt unter `decks-sort`). Daten: `lib/loadDeckOverview.ts` (Server), Logik `lib/deckOverview.ts`.
- **2026-12-11** Deck-Detail aufgeräumt: startet im Reiter „Karten“ (jetzt erster Reiter; `?tab=` und der gemerkte Reiter gelten weiter). Oben „Karte hinzufügen“ mit `CardSearch` – besessene Karten nur ins Deck, nicht besessene im normalen Deck nach Rückfrage auch in die Sammlung, im Testdeck nur ins Deck; Doppelte (außer Standardländern) werden abgewiesen. Kartenliste mit Suche (Name/Typ) und Rollen-Chips statt der Kacheln „Karten nach Rolle“; Import und Export im „⋯“-Menü (`actionSheet` in `lib/dialogs.ts`).
- **2026-12-11** App-Dialoge statt Browser-Fenster: `lib/dialogs.ts` + `components/ui/DialogHost.tsx` (Bestätigungs- und Eingabe-Blatt im Stil der Filter-Blätter, Einblendungen über der Tab-Leiste mit optionalem „Rückgängig“). Alle 28 `alert/confirm/prompt` ersetzt (Ordner, Decks, Import, Scanner, Verkaufen, Trades, Wunschliste, Auswahlleiste). Karte aus dem Deck entfernen geht jetzt ohne Rückfrage, mit „Rückgängig“ (fügt denselben Druck wieder hinzu, Sammlung unberührt). Preis-Eingaben über `parseEuro` (Komma/Punkt/€).
- **2026-12-10** Side-Deck-Import bucht in die Sammlung: `POST /api/decks/[id]/side` mit `addToCollection: true` addiert die Karten (je Druck + Foil) in `cards`; Haken „Auch in die Sammlung buchen“ im Import (Standard an, bei Testdecks aus; Wahl gemerkt unter `side-import-to-collection`). Danach `router.refresh()`, damit die Sammlung sofort stimmt. „Aus Sammlung wählen“ und Suche buchen weiterhin nicht.
- **2026-12-09** Fix: Neu angelegtes (Test-)Deck fehlte bis zu 3 Minuten in der Liste – nach dem Anlegen fehlte `router.refresh()` (Seiten-Zwischenspeicher `staleTimes`).
- **2026-12-08** Deck-Zeichen auf Wunschliste und Trades: `usesByName` (lib/deckUsage) fasst `shared_deck_usage` nach Kartenname zusammen; `components/ui/DeckMark.tsx` (Zeichen, Kurztext, Chips). `useMyCollection` lädt die Belegung jetzt über die RPC (inkl. Side Decks/Testdecks, `myDecks.byName`). Trades: Warnung bei abzugebenden Karten aus eigenen Decks, rosa Hinweis, wenn eine erhaltene Karte beim Partner verbaut ist (nur bei geteilter Sammlung). Wunschliste: „für Deck/Test Deck XY“ und verbaute Exemplare bei Freunden (Server lädt die Belegung nur für besitzende Freunde mit Freigabe).
- **2026-12-08** Gemischte Deck-Abzeichen: Steckt eine Karte in normalen Decks und in Testdecks, zeigt das Raster beide Abzeichen (Deck + „T“, `DeckBadges` in CardGrid, umbrechend nach oben); Infozeile z. B. „Atraxa + Test Deck Goblins“. Legende der geteilten Sammlung: „T = im Testdeck“.
- **2026-12-08** Testdecks überall erkennbar: `deckDisplayName` (lib/deckTypes) zeigt „Test Deck XY“ in Auswahllisten (In ein Deck legen, Deck-Filter der Sammlung, Scanner-Ziel, Commander-Seiten) und in „Entdecken“ (Testdecks zählen dort mit). Neues Testdeck: Haken „Commander besitze ich“ (Standard an) → `commanderToCollection` trägt den Commander wie bei Decks in die Sammlung ein.
- **2026-12-08** Testdecks mit Karten, die man nicht besitzt: `POST /api/decks/[id]/cards` bucht bei `is_test` nur bei ausdrücklichem `addToCollection: true` in die Sammlung (Scanner sendet das, Import-Haken ist im Testdeck standardmäßig aus und wird nicht für normale Decks gemerkt). Vorschläge landen im Testdeck statt auf der Wunschliste. Nicht besessene Karten tragen im Testdeck „fehlt“, der Deckkopf zeigt „N fehlen dir“.
- **2026-12-08** Testdecks + Deck-Markierungen in geteilten Sammlungen: Migration 060 (`decks.is_test`, RPC `shared_deck_usage`). Neuer Menüpunkt „Testdecks“ (`/testdecks`, gleiche Liste wie Decks; Commander wird bei Testdecks nicht in die Sammlung eingetragen), Verschieben Deck ⇄ Testdeck im Bearbeiten-Bereich. `DeckUse` kennt `side`/`test`; Beschriftung „Side Deck XY“ / „Test Deck XY“ (`deckUseLabel`). Eigene Sammlung zählt jetzt auch Side Decks; geteilte Sammlung zeigt rosa Abzeichen (Deck des Freundes) bzw. „T“ (nur Testdeck) und im Detail „In Decks von …“.
- **2026-12-08** Side Deck als eigener Deck-Reiter („Side“ unter 400 px); Füllen über „Aus Sammlung wählen“
  (`TradeCollectionBrowser` mit `hint`/`backLabel`/`target` wiederverwendet) und „Liste importieren“ (`parseDeckList`,
  Überschriften wie „Sideboard“ werden übersprungen). `POST /api/decks/[id]/side` nimmt `entries` und löst über
  `resolveCards` auf (Katalog zuerst), liefert `notFound` + eingefügte Karten; Liste aktualisiert sich ohne Neuladen.
- **2026-12-08** Side Deck je Deck: Tabelle `deck_side_cards` + RPC `move_deck_cards` (Migration 059), API
  `/api/decks/[id]/side` (POST aus Katalog, PATCH verschieben, DELETE). Karten-Reiter: Bereich „Side Deck“ mit
  Suche, ↑ ins Deck, ✕; Auswahlleiste „→ Side Deck“, Kartenansicht „Ins Side Deck“. Export hängt „Sideboard“ an.
- **2026-12-08** Scanner nach Auswertung der `scan_reports` (33 Berichte: 17 nicht erkannt, 12 Druck korrigiert,
  4 The-List): `fallbackPrint` in `lib/printChoice.ts` – wenn Infozeile + Bild unentschieden sind, Nummernrest
  (eine Ziffer Abweichung bzw. Ziffern eines Set-Kürzels) oder ältester Druck aus `expansion`/`core` statt Reprint
  (traf 10 von 12 Korrekturen, vorher 0). Automatik: Set + Nummer zweimal gleich gelesen und kein Name erkennbar →
  Karte über die Infozeile (trc 476, rvr 246 wären erkannt worden). Katalog-Drucke liefern dafür `set_type`.
- **2026-12-08** Wertverlauf: Untertitel bei „Gesamtwert seit …“ zeigt jetzt den tatsächlichen Anteil neuer/entfernter
  Karten (Gesamtänderung − Preisänderung) bzw. „keine neuen Karten – nur Preisänderungen“ statt eines festen Hinweises.
- **2026-12-06** `FilterSheetFrame`: ✕-Knopf „Schließen“ oben links neben dem Titel (alle Filter-Blätter).
- **2026-12-06** Farbmodus „Farbidentität“ durch „Ohne diese“ ersetzt (keine der gewählten Farben; mit
  Farblos-Pip = nur farbige Karten). `ColorMode = exact|contains|without`; alte gespeicherte Werte fallen auf
  „genau“ zurück. Migration `058_color_mode_without.sql` (`catalog_browse`, `p_color_mode = 'without'`).
- **2026-12-06** Filter-Blatt: Suchfeld (inkl. „Im Text“) ganz oben; gemeinsame Komponente `SearchField` in
  `Filters.tsx`, gleicher `FilterState.search` wie die Leiste – Eingaben werden übernommen.
- **2026-12-06** `SelectionBar` zweizeilig: oben ✕, Anzahl, „Alle n“/„Keine“ als Knopf und Hauptaktion;
  darunter die Zusatzaktionen (Ordner, Deck, Tauschen) gleich breit mit Umbruch. Behebt überlappendes
  „Alle“ bei vielen Aktionen/großer Schrift. Abstandshalter unter Listen auf `h-36`.
- **2026-12-06** Suche: Umschalter „Im Text“ (Kartentext durchsuchen) wieder direkt im Suchfeld
  (rechts im Feld) statt im Filter-Blatt; Chip „Im Kartentext“ entfällt.
- **2026-12-06** Einheitliches Layout überall, wo Karten/Filter erscheinen: neues Bausteinset
  `components/ui/FilterKit.tsx` (`FilterButton`, `ActiveChips`, `FilterSheetFrame`, `FilterSection`,
  `Segmented`), von `Filters.tsx` und der Commander-Seite genutzt. Commander-Seite: Werkzeugleiste
  = `CardViewToggle` (Liste/Bilder) + „Sortiert: …“ + Filter-Knopf, Blatt mit Karten anzeigen
  (Alle/Habe ich/Fehlen mir), Preis je Karte, „Ohne Game Changer“, Sortieren, Deck-Ziel.
  `CardViewToggle` hat `modes`. Sets-Seite und Trade-Sammlungsbrowser nutzen das Standardraster
  (3/4/5/6 Spalten) und CardGrid-Kacheln (Preis, Foil, Set, Mengenabzeichen).
- **2026-12-06** Wunschliste im Sammlungs-Layout: Kopf mit Wert und Kennzahlen (Karten, Bei Freunden,
  Sets, Export-Knopf), `Filters` (Schnell-Chip „👥 Freund hat sie“ über neues `extraChips`, Freundesauswahl
  darunter), Werkzeugleiste Auswählen + `CardViewToggle`, Raster/Liste/Bilder und Gruppen wie `CardGrid`
  (Marken: ✓ Freund unten links, ⇄/✕ Trade-Status oben rechts). `app/wishlist/page.tsx` ergänzt Set,
  Seltenheit, Typ, Farben, Manawert usw. aus `catalog_cards`. Filter gemerkt in `wishlist-filters`.
- **2026-12-06** Filter neu (Migration 057): `components/Filters.tsx` kompakt (Suche + Knopf „Filter“
  mit Anzahl, wischbare Zeile mit Farben, aktiven Filtern als ✕-Chips, ⇄ Tausch, ×2+ Doppelt; Zeile
  „n von m · Zurücksetzen“ + Sortierung mit ↑/↓) und Filter-Blatt (Portal, z-90): Suche im Kartentext,
  Farben mit Modus genau/enthält/Farbidentität, Typ-Chips (ODER, „Legendär“ zusätzlich UND), Manawert
  0–6+, Preisstufen, Deck (alle/keins/Deck), Seltenheiten, Sortieren (+ „Neueste“, Reihenfolge),
  Gruppieren, Set. `FilterState` lebt jetzt in `lib/cardFilters.ts` (statt `rarity`/`type`:
  `rarities`/`types`, neu `colorMode`, `cmc`, `prices`, `deck`, `dupes`, `desc`); Kontext `deckIdsOf`
  für den Deck-Filter. Sammlung speichert die Filter in localStorage `collection-filters`.
  Migration 057: `cards.color_identity` (+ Trigger aus `catalog_cards`), `catalog_browse` mit
  `p_color_mode`, `p_types`, `p_cmc`, `p_rarities`, `p_prices`, `p_desc`, Sortierung `newest`
  (Erscheinungsdatum); alte Parameter bleiben gültig.
- **2026-12-06** Abgelehnte Trade-Karten anzeigen, Trades löschen (Migration 056):
  `trade_declined_items` speichert Bild/Foil/Preis, `my_trades` liefert `declined_items` und blendet
  über `trades.hidden_for` gelöschte Trades aus. `delete_trade` (nur abgelehnt/zurückgezogen) löscht
  für die eigene Seite, haben beide gelöscht, wird der Trade entfernt. `edit_trade` streicht wieder
  aufgenommene Karten aus den abgelehnten. UI: durchgestrichene Zeilen „abgelehnt“ im Trade,
  im Editor „+“ zum Wiederaufnehmen, Knopf „🗑 Trade löschen“; API-Aktion `delete`.
- **2026-12-05** Sammlung im Trade durchstöbern: `components/TradeCollectionBrowser.tsx`
  (Vollbild-Overlay über dem Trade-Editor, Filter/Sortierung wie in der Sammlung inkl. „⇄ Tausch“,
  Raster mit „n/Menge“-Markierung, Antippen legt die Karte in den Trade). Je Seite ein Knopf
  „Deine Sammlung / Sammlung von … durchstöbern“ in `TradeEditor.tsx`.
- **2026-12-05** Trades erstellen/benennen/bearbeiten (Migration 055): `components/TradeEditor.tsx`
  (Bottom-Sheet: Name, Partner, Suche in eigener und geteilter Sammlung, „Per Name hinzufügen“,
  Wertbilanz) ersetzt das Textformular in „Trades“; „✏️ Bearbeiten“ an offenen/vereinbarten Trades
  (Karten entfernen ↶/✕, hinzufügen). `edit_trade()` → Gegenangebot, `awaiting_id` = andere Seite,
  Push „Trade geändert“. Trade-Karte zeigt Name und „Du bist dran“/„Wartet auf …“.
  Positionsaufbau in `lib/tradeItemsServer.ts` (Anlegen + Bearbeiten). Inline-✕ des Anfragenden entfällt.
- **2026-12-05** Farbfilter „Farblos“ (◇, Code `C`) in `Filters` (Sammlung, Geteilt, Katalog) und
  `CommanderRanking`; schließt Farben aus und umgekehrt. Treffer = Karten ohne Farbe. Migration 054:
  `catalog_browse` versteht `p_colors = '{C}'` (Bedingung gezielt ersetzt).
- **2026-12-05** Deck-Import: Schalter „Auch in die Sammlung buchen“ (Standard an, Wahl in
  localStorage `deck-import-to-collection`). Aus → `addToCollection: false`, kein Ordner; beim
  Ersetzen wird dann auch nichts aus der Sammlung abgezogen.
- **2026-12-05** Deck-Import wie Sammlung: neue `components/DeckImport.tsx` (Kopf/Ordnerwahl inkl.
  „+ Neuer Ordner“, `ListFormatHelp`, Link/Liste/CSV, Bericht mit „ins Deck gelegt“/„nicht gefunden“/
  „mehrfach“ und „Nicht gefundene korrigieren“). `POST /api/decks/[id]/cards` liefert zusätzlich
  `added` und `notFoundEntries`. Fix: Deck-Seite sprang nach `router.refresh` auf „Analyse“ zurück –
  Reiter (`deck-tab:<id>`) und Bericht (`deck-import-report:<id>`) liegen in sessionStorage.
- **2026-12-05** Trade annehmen ≠ durchführen (Migration 053): `accept_trade` setzt nur noch
  „Vereinbart“ (Bestand wird geprüft, nichts bewegt); neu `complete_trade()` bucht die Karten um
  (beide Seiten dürfen, nur einmal), `decline_trade` sagt vereinbarte Trades ab. `my_trades` liefert
  `completed_at`. UI: Kasten „Ihr seid euch einig …“ mit „✓ Durchführen“/„Absagen“, Status
  „Durchgeführt“; Push an die andere Seite. Wunschliste/Export zählen vereinbarte Trades als angefragt.
- **2026-12-05** Karten zum Tauschen freigeben (Migration 052 `cards.for_trade`): Schalter
  „Zum Tauschen freigegeben“ im Kartendetail, Mehrfachauswahl „⇄ Tauschen“/„⇄ Nicht tauschen“
  (`POST /api/cards/for-trade`), gelbe ⇄-Marke auf der Kachel und Filter-Chip „⇄ Tausch“ in
  Sammlung und geteilter Sammlung (Freunde sehen, was abgegeben wird).
- **2026-12-05** Trades: Unter eigenen Karten („Du gibst“) steht „🃏 im Deck: …“, wenn die Karte in
  einem eigenen Deck steckt (Name/Vorderseite). Fix: Trade-Karten liefen auf dem Handy rechts aus dem
  Bild (Raster ohne `grid-cols-1`, Spalte wuchs mit langen Namen).
- **2026-12-03** „Karten per Liste entfernen“: Kopfzeile wie „Karten importieren“ (14 px, gleiches
  Symbol und Pfeil, rotes −).
- **2026-12-01** Hilfe „So schreibst du die Liste“ (`components/ListFormatHelp.tsx`) beim Import und
  beim Entfernen: Format `[Anzahl] Name (SET) Nummer *F*`, Beispiele, wo Set-Kürzel und Nummer auf
  der Karte bzw. in der App stehen. Parser erkennt jetzt auch „#259“ und „259/342“.
- **2026-12-01** „Karten per Liste entfernen“: Vorschau zeigt je Zeile alle passenden Versionen
  mit −/+ (Vorschlag vorbelegt: günstigste Nicht-Foil); `RemovalPlan.groups`, `stepsFromTakes`.
  Anlass: 5 Sol-Ring-Versionen, die Vorschau zeigte nur die automatisch gewählte.
- **2026-12-01** `user_prompts` kann jetzt auch reine Nachrichten (`kind = 'info'`, ein Knopf,
  Kopfzeile „Nachricht für dich“) – für Nutzer ohne Push-Mitteilungen. Erste Nachricht an Nils:
  „🎄 Türchen 1 – Karten per Liste entfernen“.
- **2026-12-01** „Karten per Liste entfernen“ in Sammlung und Wunschliste (Wunsch von Nils):
  `lib/bulkRemove.ts` (Zuordnung über englischen/deutschen Namen, Set/Nummer, Foil; ohne Angabe
  zuerst günstigste Nicht-Foil-Version), `components/BulkRemove.tsx` (Vorschau mit Deck-Warnung,
  nicht gefunden, zu wenig vorhanden), `/api/cards/bulk-remove` (Menge verringern, bei 0 löschen).
- **2026-12-01** Import-Bericht: Knopf „Übersprungene nachbuchen (n)“ (nur Sammlung, Import ohne
  „Doppelte erhöhen“) – bucht die übersprungenen Zeilen nach Rückfrage erneut mit erhöhter Menge
  (Set/Foil/Scryfall-ID wie im Original). Der Bericht liegt im Browser (localStorage
  `import-job-v1`), der Server kennt die Kartennamen der Pakete nicht.
- **2026-12-01** Import-Fehler behoben (Migration 051): Ohne „Doppelte erhöhen“ gingen Karten
  verloren, die im selben Import mehrfach vorkamen und in verschiedenen Paketen landeten
  (zweites Paket → „schon vorhanden“). `import_cards_batch(…, p_job_started)`: Einträge, die
  erst seit Importbeginn (Serverzeit des ersten Pakets) existieren, werden erhöht. Nicht
  gefundene Namen werden jetzt am Paket in `import_batches.result.not_found` vermerkt.
  Anlass: René (30 übersprungene Zeilen in einem Import in eine leere Sammlung).
- **2026-11-30** Binder-Ansicht (PR #140) auf Wunsch wieder entfernt.
- **2026-11-30** Echte Mana-Symbole (`lib/manaSymbols.ts`: SVG-Pfade aus der „Mana“-Schrift von
  Andrew Gioia, MIT; Farben wie `ms-cost`). `ManaPip` zeichnet W/U/B/R/G/C als Symbol, Hybrid
  geteilt, Zahlen grau – genutzt in Farbfiltern (Filters, Commander-Rangliste), Manakosten,
  Farbidentität.
- **2026-11-30** Deck-Analyse: Rollen-Marken bei Tausch- und Ergänzungsvorschlägen
  (`lib/roleTag.ts`: Rollen wie Ramp/Removal, sonst Kartentyp) – rot für raus, grün für rein.
- **2026-11-30** Wunschliste zeigt Trade-Status je Karte (`lib/wishlistTradeStatus.ts`): „⇄ angefragt
  bei …“ (offen) und „✕ abgelehnt von …“ (Trade abgelehnt oder beim teilweisen Annehmen
  abgewählt, Migration 050); erneute offene Anfrage bei derselben Person blendet die
  Ablehnung aus. Teil-Ablehnungen vor dem 30.11. sind nicht mehr rekonstruierbar.
- **2026-11-30** Migration 049: Fragen an einzelne Nutzer in der App (`user_prompts`), erste Art
  `wishlist_folders_backfill` (`apply_wishlist_folders()` sortiert nachträglich ein). Frage an
  Nils angelegt (16 Karten → Ordner „hat Nico“); bei dir gab es nichts nachzutragen.
- **2026-11-30** Migration 048: Trigger auf `cards` (Einfügen oder höhere Menge) übernimmt die
  Ordner passender Wunschlisten-Einträge (Name/Vorderseite, jede Version) in die Sammlung –
  gilt für Katalog, Scanner, Import, Trades und Decks. Das Fenster „Von der Wunschliste
  nehmen?“ zeigt die übernommenen Ordner.
- **2026-11-30** Geteilte Sammlungen: Filter „✨ Neu · 7 Tage“ (Einträge mit `created_at` der
  letzten 7 Tage, neueste zuerst; kombinierbar mit „Nur fehlende“ und „Alle Freunde“).
  Hinweis: zählt neu angelegte Einträge – ein weiteres Exemplar einer schon vorhandenen
  Karte (nur Menge erhöht) zählt nicht als neu.
- **2026-11-29** Zeitraum „gesamt“ für Gesamtwert-Anzeige und Kachel-Prozente (`PERIODS`
  in `lib/priceChange.ts`, Stichtag 3650 Tage = erster bekannter Preis). Migration 047:
  `my_price_baselines` per Index-Suche je Druck (66 ms statt 1,7 s).
- **2026-11-29** Migration 046: `my_price_baselines` nimmt bei fehlendem Preis am Stichtag
  den ältesten Preis danach (bis gestern). Vorher hatten bei „30 Tage“ nur 614 von 1 642
  eigenen Drucken einen Vergleich (Preisverlauf vieler Karten erst seit Mitte November),
  jetzt alle. Abfrage ~0,7 s.
- **2026-11-29** Commander Spellbook robuster: `find-my-combos` antwortet bei 600 Karten mit
  bis zu 4 MB → Zeitlimit 22 s statt 12 s, zweiter Versuch bei Zeitüberschreitung/5xx/429,
  Fehlergrund im Log. Entdecken merkt sich das letzte Ergebnis (`scryfall_cache`,
  `spellbook:discover:v1:<user>`) und zeigt es mit Datum, wenn Spellbook nicht antwortet.
- **2026-11-29** Durchschnitts-Deck in der App (`/commanders/[name]/average`,
  `components/AverageDeckClient.tsx`): EDHREC-Liste nach Kartentyp, abgeglichen mit der
  Sammlung (hast du / fehlt / Teilmenge, Freunde), Kosten der fehlenden Karten, Auswahl
  Alle/Budget/Teuer (Thema wird von der Commander-Seite übernommen). Aktionen: als neues
  Deck anlegen (nur Deck, Sammlung unverändert), Fehlende auf die Wunschliste, Liste kopieren.
- **2026-11-29** EDHREC-Salt (Migration 045, `lib/edhrecSalt.ts`, `/api/salt`,
  `/api/cron/salt` montags 02:23 UTC): 🧂 an Karten ab 1,5 auf Commander-Seiten, Salt
  des Commanders im Kopf, Salt-Summe je Deck ohne Standardländer (`components/SaltPanel.tsx`;
  Stufen: < 25 entspannt, ab 25 etwas, ab 40 sehr salzig – eure Decks 18–34). Neuer
  Abschnitt „Was bedeuten die Zahlen?“ (Anteil, Synergie, Salt, Platz).
- **2026-11-29** Freunde per Einladungscode (Migration 044, `components/FriendInvites.tsx`,
  `/api/friends/invites`, `/api/friends` = Code einlösen): einmalig, 14 Tage, max. 10
  offene je Nutzer; Link `/friends?code=…` (ohne Login: Middleware/Login leiten per
  `next` zurück). E-Mail-Suche für Freunde entfernt; `find_user_by_email` nur noch für
  bestehende Freunde (Trades, Leihen, Freigaben).
- **2026-11-29** Commander-Legalität je Deck (`lib/commanderLegality.ts`,
  `components/LegalityPanel.tsx`, `/api/legality/banned` = Scryfall `banned:commander`,
  3 Tage gecacht): 100 Karten, Commander inkl. Partner/Partner with/Friends forever/
  Background/Doctor's companion, Singleton (Ausnahmen Standardländer, „any number“,
  „up to seven“), Farbidentität, Bannliste. Abzeichen im Deck-Kopf, Details im Reiter
  Analyse. Stand beim Bau: 13 von 15 Decks legal, 2 mit doppelter Karte.
- **2026-11-29** Preise: Ohne Cardmarket-Trendpreis gilt Durchschnitt (30/7 Tage,
  gesamt), zuletzt „ab“-Preis (`lib/cardmarket.ts`) – 6 Karten (neue plst/FDN-
  Jumpstart) haben dadurch einen Preis. Kacheln ohne jeden Marktpreis zeigen „–“
  (37 Spielsteine/Embleme, 15 MDD-Grundländer). Zwei MTGO-Drucke (me1/vma) bei
  einem Freund sind vermutlich falsch erfasst. Katalog: italienische Cardmarket-
  Editionen (The Dark Italian 1837, Legends Italian 1838) wären per `idMetacard`
  zuordenbar – nicht gebaut, da niemand solche Karten hat.
- **2026-11-29** Sicherungstabelle `undo_backup_cards_20261110` gelöscht; PROJECT.md
  auf aktuellen Stand gebracht, Pflege-Regel in `CLAUDE.md`.
- **2026-11-28** Nach dem Hinzufügen zur Sammlung (Katalog, Scanner, Import) Frage
  „Von der Wunschliste nehmen?“ (`components/WishlistCleanup.tsx`, `lib/wishlistMatch.ts`).
- **2026-11-27** Migration 043: `my_price_baselines()` + Index – frühere Preise in
  0,1 s statt > 8 s (vorher Zeitabbruch → keine Prozente).
- **2026-11-26** Gewinn/Verlust in % je Karte auf den Sammlungs-Kacheln („~0%“ unter 0,5 %).
- **2026-11-25** Sprache je Eintrag (Migration 041), Scanner erkennt deutsche Karten;
  Foil-Fallback in Trades (042); Trades tagesaktuell (040).
- **2026-11** Push-Mitteilungen + Vibration (036/037), Cardmarket-Trendpreise direkt,
  Statistik mit Zeiträumen + Gewinner/Verlierer (038/039), Sets mit 7-Tage-Bewegung,
  Commander-Seite im EDHREC-Stil, Wunschliste exportieren (Cardmarket-Wants).

## Bewusst (noch) nicht gebaut – eigene Projekte

- **Karten-Erkennung per Bild-KI (Edition-genau)**: Der aktuelle Foto-Import
  liest nur den Namen (OCR). Eine Erkennung der exakten Edition/des Drucks aus
  dem Bild bräuchte ein Vision-Modell oder einen kostenpflichtigen Dienst
  (z. B. Ximilar). Nächster möglicher Ausbau, falls Editions-Genauigkeit nötig wird.
- **EDHREC-Vorschläge**: erfordert Klärung der Datennutzung/API-Zugang von
  EDHREC. Die aktuellen Vorschläge nutzen bewusst nur Scryfall-Daten (inkl.
  edhrec_rank zur Sortierung), was rechtlich unbedenklich ist. Bei grünem Licht
  von EDHREC ließen sich synergiebasierte Vorschläge ergänzen.

## Bekannte Grenzen / nächste sinnvolle Schritte

- **Snapshot beider Trade-Parteien**: nach `accept_trade` wird nur der eigene
  Wert-Snapshot aktualisiert; der des Partners erst bei dessen nächstem Update.
- **Tests**: Vitest, > 400 Tests in `tests/`; CI führt Typecheck, Tests und Build aus.
```

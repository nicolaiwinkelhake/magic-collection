// Neuigkeiten für das "Neu in der App"-Fenster und die Seite /news.
//
// Pflege: Bei jedem Deploy mit sichtbaren Neuerungen oben einen Eintrag
// ergänzen (neue id = Datum, bei mehreren am Tag "2026-11-18b"). Nur der
// neueste Eintrag erscheint nach dem Update einmal als Fenster. Auch
// Fehlerkorrekturen bekommen immer einen Eintrag.

export type ReleaseItem = {
  icon: string;
  title: string;
  text: string;
  /** Knopf "Ansehen" führt dorthin */
  href?: string;
};

export type Release = {
  id: string;
  date: string; // ISO
  title: string;
  items: ReleaseItem[];
};

export const RELEASES: Release[] = [
  {
    id: "2026-12-31",
    date: "2026-12-31",
    title: "Zwischen deinen Versionen wechseln",
    items: [
      {
        icon: "🗂️",
        title: "Deine Versionen im Kartendetail",
        text: "Hast du eine Karte in mehreren Editionen oder auch als Foil, listet das Kartendetail jetzt alle mit Set, Anzahl und Preis auf. Ein Tipp zeigt die jeweilige Version – auch wenn ein Filter sie gerade ausblendet. Geht auch in den Sammlungen deiner Freunde.",
        href: "/collection",
      },
    ],
  },
  {
    id: "2026-12-30",
    date: "2026-12-30",
    title: "Neue Commander-Brackets",
    items: [
      {
        icon: "⚖️",
        title: "Brackets nach den Regeln vom 14. Dezember",
        text: "Die Stufen heißen jetzt Exhibition, Battlecruiser, Clash, High-Power und Unlimited. Zwei-Karten-Combos, mehrere Extrazüge und schnelles Mana von der Game-Changer-Liste führen zu Bracket 4, mehr als sechs Game Changer oder Massen-Landzerstörung zu Bracket 5. Berechne deine Decks im Check neu – manche rutschen eine Stufe höher.",
        href: "/decks",
      },
      {
        icon: "🔮",
        title: "AI Deck Generator zieht mit",
        text: "Die Ziel-Brackets folgen den neuen Regeln, und das fertige Deck wird jetzt genauso streng geprüft wie auf der Deck-Seite.",
      },
      {
        icon: "🛠️",
        title: "Erkennung repariert",
        text: "Manche Landzerstörung und Extrazüge wurden zuletzt nicht erkannt, weil unsere Datenquelle ihr Format geändert hatte.",
      },
    ],
  },
  {
    id: "2026-12-29g",
    date: "2026-12-29",
    title: "Karten überall groß ansehen",
    items: [
      {
        icon: "🔍",
        title: "Smart Match und Meine Wünsche",
        text: "Tippe in den Trades auf Bild oder Name, um die Karte groß zu sehen und durch die Liste zu wischen. Das Häkchen wählt weiterhin nur aus.",
        href: "/trades",
      },
      {
        icon: "🃏",
        title: "Auch an allen übrigen Stellen",
        text: "Durchschnitts-Deck, Combo-Seite, Commander-Seite, Neues Deck, Testhand, Kartensuche und Scan-Stapel öffnen die Großansicht jetzt ebenfalls. Wo ein Tipp die Karte auswählt (Druckauswahl, Commander-Auswahl, Side Deck), gibt es dafür eine Lupe auf dem Bild. Im Scan-Stapel änderst du den Druck über „Druck ändern“.",
      },
    ],
  },
  {
    id: "2026-12-29f",
    date: "2026-12-29",
    title: "Deck-Check aufgeräumt",
    items: [
      {
        icon: "🧹",
        title: "Nur noch Combos",
        text: "Die Liste „Häufig in vergleichbaren Decks eurer Gruppe“ im Deck-Check ist weg. Combos und „Nur eine Karte fehlt“ bleiben.",
      },
    ],
  },
  {
    id: "2026-12-29e",
    date: "2026-12-29",
    title: "KI-Decks für alle Formate",
    items: [
      {
        icon: "🔮",
        title: "Format wählen, Deck bauen lassen",
        text: "Der AI Deck Generator baut jetzt auch Brawl, Pauper Commander, Duel Commander sowie Standard, Pioneer, Modern, Legacy, Vintage und Pauper – aus deinen freien Karten, bei 60-Karten-Decks samt Sideboard.",
        href: "/ai-deck-generator",
      },
      {
        icon: "🛠️",
        title: "Keine doppelten Karten mehr",
        text: "„Deck erstellen“ hat die Karten bisher ein zweites Mal in deine Sammlung gebucht. Das ist behoben. Die Karten eines Vorschlags lassen sich jetzt antippen.",
      },
    ],
  },
  {
    id: "2026-12-29d",
    date: "2026-12-29",
    title: "Kartenvorschläge für 60-Karten-Decks",
    items: [
      {
        icon: "💡",
        title: "Vorschläge je Format",
        text: "Im Deck unter Check → „Weitere Kennzahlen“: günstige, im Format erlaubte Karten in deinen Farben – auch fürs Sideboard. Was du schon besitzt, steht vorn.",
        href: "/decks",
      },
      {
        icon: "🛠️",
        title: "Seite bleibt, wie sie war",
        text: "Nach dem ersten Speichern oder Hinzufügen sprangen Seiten manchmal auf Anfang: Fenster gingen zu, geladene Listen verschwanden. Das ist behoben.",
      },
    ],
  },
  {
    id: "2026-12-29c",
    date: "2026-12-29",
    title: "60-Karten-Decks: Standard, Modern & Co.",
    items: [
      {
        icon: "🃏",
        title: "Decks ohne Commander",
        text: "Neu beim Anlegen: Standard, Pioneer, Modern, Legacy, Vintage und Pauper. Mit − und + änderst du die Zahl der Kopien direkt in der Kartenliste.",
        href: "/decks",
      },
      {
        icon: "🔁",
        title: "Sideboard mit 15 Karten",
        text: "In diesen Formaten zählt das Sideboard bei der Regelprüfung mit. Beim Import kommen Karten unter der Zeile „Sideboard“ automatisch dorthin.",
      },
      {
        icon: "🔎",
        title: "Fehlende Karten nach Anzahl",
        text: "Hast du eine Karte einmal, brauchst sie aber viermal, zeigt das Deck jetzt „3 fehlen“. Karten im Side Deck lassen sich außerdem antippen und durchwischen.",
      },
    ],
  },
  {
    id: "2026-12-29b",
    date: "2026-12-29",
    title: "Decks: mehrere Formate",
    items: [
      {
        icon: "🎴",
        title: "Neue Formate für deine Decks",
        text: "Beim Anlegen wählst du jetzt das Format: Commander, Brawl, Standard Brawl, Pauper Commander oder Duel Commander. Bei bestehenden Decks änderst du es unter „Bearbeiten“.",
        href: "/decks",
      },
      {
        icon: "⚖️",
        title: "Regelprüfung je Format",
        text: "Der Check prüft Deckgröße, Commander, Kartenpool und Bannliste des gewählten Formats. In der Deck-Übersicht kannst du nach Format filtern.",
      },
    ],
  },
  {
    id: "2026-12-29",
    date: "2026-12-29",
    title: "Viele Karten auf einmal löschen",
    items: [
      {
        icon: "🗑",
        title: "Löschen großer Auswahlen repariert",
        text: "Waren mehrere hundert Karten ausgewählt, schlug das Entfernen aus der Sammlung fehl und alle Karten waren wieder da. Jetzt klappt es unabhängig von der Anzahl – genauso auf der Wunschliste, in Decks und beim Verkaufen.",
        href: "/collection",
      },
    ],
  },
  {
    id: "2026-12-26c",
    date: "2026-12-26",
    title: "Testdecks: Wert nur für eigene Karten",
    items: [
      {
        icon: "🧪",
        title: "Testdeck-Wert korrigiert",
        text: "Der Wert eines Testdecks zählt jetzt nur noch Karten, die in deiner Sammlung sind. Fehlende Karten rechnen nicht mehr mit – in der Übersicht, im Deck und ab der nächsten Nacht auch im Wertverlauf des Decks.",
        href: "/testdecks",
      },
    ],
  },
  {
    id: "2026-12-26b",
    date: "2026-12-26",
    title: "Deck-Check erkennt doppelseitige Karten",
    items: [
      {
        icon: "🛠️",
        title: "Keine falschen Rauswürfe mehr",
        text: "Karten mit zwei Seiten (z. B. Werwölfe wie Kessig Naturalist) galten im Deck-Check als „selten gespielt“ und sollten raus – selbst wenn fast jedes Deck sie spielt. Jetzt zählen sie richtig: bei Tauschvorschlägen, Stimmigkeit, Zusammenspiel, Karten von Freunden und Salt.",
        href: "/decks",
      },
    ],
  },
  {
    id: "2026-12-26",
    date: "2026-12-26",
    title: "Decks nach Farben geordnet",
    items: [
      {
        icon: "📁",
        title: "Farb-Ordner für deine Decks",
        text: "Tippe bei den Decks oben auf „Farb-Ordner“: Deine Decks liegen dann nach Farbkombination in Ordnern – Dimir, Golgari, Esper, Mono-Blau … Die Zuordnung passiert automatisch über den Commander. Sortierung, Suche und Farbfilter gelten auch dort.",
        href: "/decks",
      },
    ],
  },
  {
    id: "2026-12-18c",
    date: "2026-12-18",
    title: "Trades folgen dem Druckwechsel",
    items: [
      {
        icon: "🛠️",
        title: "Druck geändert – Trade bleibt gültig",
        text: "Änderst du in deiner Sammlung den Druck oder Foil einer Karte, die in einem Trade steckt, zieht der Trade jetzt mit. Vorher ließ sich so ein Trade nicht mehr als „Getauscht“ abschließen.",
        href: "/trades?tab=deals",
      },
    ],
  },
  {
    id: "2026-12-18b",
    date: "2026-12-18",
    title: "Ordner auch im Wertverlauf",
    items: [
      {
        icon: "🛠️",
        title: "Ordner im Kartendetail des Wertverlaufs",
        text: "Öffnest du unter „Wertsteigerung je Karte“ einen Gewinner oder Verlierer, siehst du jetzt deine Ordner (und Decks) wie in der Sammlung – statt „Noch keine Ordner“.",
        href: "/stats",
      },
    ],
  },
  {
    id: "2026-12-18",
    date: "2026-12-18",
    title: "Keine doppelt vereinbarten Karten mehr",
    items: [
      {
        icon: "🛠️",
        title: "Überbuchte Karten erkennen und lösen",
        text: "Steckt eine Karte in mehr vereinbarten Trades, als du Exemplare hast, steht jetzt „Du hast 1×, vereinbart 2× – überbucht“. Mit „Herausnehmen“ nimmst du sie aus einem der Trades, dein Partner bekommt Bescheid. Reicht dein Bestand, gibt es keine Warnung mehr.",
        href: "/trades?tab=deals",
      },
    ],
  },
  {
    id: "2026-12-17c",
    date: "2026-12-17",
    title: "Klarerer Hinweis bei doppelten Karten im Trade",
    items: [
      {
        icon: "🛠️",
        title: "Zweiter Trade mit derselben Person",
        text: "Steckt eine Karte, die du gibst, auch in einem anderen Trade mit demselben Freund, steht jetzt „Steckt auch in eurem vereinbarten Trade …“ mit Name oder Datum – statt des verwirrenden „Schon mit … vereinbart“.",
      },
    ],
  },
  {
    id: "2026-12-17b",
    date: "2026-12-17",
    title: "Sammlung lädt auch bei vollem Katalog-Abgleich",
    items: [
      {
        icon: "🛠️",
        title: "Kein „statement timeout“ mehr",
        text: "Während eines Katalog-Abgleichs konnte die Sammlung mit „Fehler beim Laden“ leer bleiben. Der Abgleich schreibt jetzt nur noch geänderte Drucke und lässt der App Luft. Ist die Datenbank doch einmal ausgelastet, versucht die Sammlung es still ein zweites Mal und zeigt sonst einen verständlichen Hinweis mit „Neu laden“.",
      },
      {
        icon: "🇩🇪",
        title: "Deutsche Kartennamen werden wieder aktualisiert",
        text: "Der wöchentliche Abgleich der deutschen Namen scheiterte am Zeitlimit der Datenbank. Er speichert jetzt in kleinen Paketen und versucht es bei Engpässen erneut.",
      },
    ],
  },
  {
    id: "2026-12-17",
    date: "2026-12-17",
    title: "Trade aus der geteilten Sammlung: volle Kartenauswahl",
    items: [
      {
        icon: "⇄",
        title: "Karten wählen wie in „Trades“",
        text: "Startest du einen Trade aus der geteilten Sammlung, fügst du Karten jetzt über „+ Aus deiner Sammlung“ und „+ Aus …s Sammlung“ hinzu – mit Suche, Filtern und deinen Wünschen oben. Karten im Trade lassen sich antippen und ansehen.",
      },
    ],
  },
  {
    id: "2026-12-16h",
    date: "2026-12-16",
    title: "Angefragt? Stempel drauf!",
    items: [
      {
        icon: "🏷️",
        title: "Stempel in geteilten Sammlungen",
        text: "Karten, die du bei einem Freund angefragt hast, tragen dort jetzt einen Stempel: ANGEFRAGT, VEREINBART oder ABGELEHNT. Liegt die Karte noch bei anderen Freunden, siehst du dort „⇄ bei …“. Antippen zeigt seit wann und führt direkt zum Trade. Mit „⇄ Angefragte ausblenden“ siehst du nur, worum du dich noch nicht gekümmert hast.",
        href: "/shared",
      },
      {
        icon: "🔒",
        title: "Vereinbart heißt vergeben",
        text: "Ist eine Karte schon mit jemand anderem vereinbart, steht VERGEBEN darauf und sie lässt sich nicht mehr anfragen – bis der Trade durch oder abgesagt ist. Hat jemand mehrere Exemplare, bleibt der Rest frei.",
      },
      {
        icon: "⇄",
        title: "Mehrfach angefragt",
        text: "Fragen mehrere Freunde dieselbe Karte bei dir an, siehst du das im Trade („Auch angefragt von …“) und schon in der Liste der Verhandlungen.",
        href: "/trades",
      },
    ],
  },
  {
    id: "2026-12-16g",
    date: "2026-12-16",
    title: "Reiter „Runden“ wieder antippbar",
    items: [
      {
        icon: "🛠️",
        title: "Fehler behoben",
        text: "Im Termin ließen sich die Reiter „Runden“ und „Vorbereitung“ auf dem Handy nicht antippen – eine unsichtbare Tippfläche der ✕-Knöpfe bei den Teilnehmern lag darüber. Jetzt klappt’s.",
        href: "/events",
      },
    ],
  },
  {
    id: "2026-12-16f",
    date: "2026-12-16",
    title: "Wertverlauf: gestern gescannte Karten zählen",
    items: [
      {
        icon: "📈",
        title: "„1 Tag“ korrigiert",
        text: "Der Zeitraum „1 Tag“ beginnt jetzt beim Stand vom Vortagsende. Gestern gescannte Karten erscheinen dadurch als „durch neue Karten“, statt schon im Ausgangswert zu stecken. Das gilt entsprechend auch für die längeren Zeiträume. Die Kurve skaliert jetzt passend, statt platt bei 0 € zu beginnen.",
        href: "/stats",
      },
    ],
  },
  {
    id: "2026-12-16e",
    date: "2026-12-16",
    title: "Runden beim Treffen festhalten",
    items: [
      {
        icon: "🎲",
        title: "Runden je Termin",
        text: "Im Termin gibt es jetzt den Reiter „Runden“: wer mitspielt, mit welchem Deck (aus den eigenen Decks oder frei eingetragen) und wer welchen Platz gemacht hat – einfach 🥇 1., 🥈 2. … antippen. Spieler und Decks der letzten Runde werden für die nächste übernommen.",
        href: "/events",
      },
      {
        icon: "⏱",
        title: "Dauer per Tipp",
        text: "„Runde starten“ lässt die Uhr laufen, „Beenden“ trägt die Dauer ein. Oder nachträglich 30 Min, 45 Min, 1 Std … bzw. eigene Minuten wählen. Ab zwei Runden zeigt eine Tabelle Siege und Ø-Platz.",
        href: "/events",
      },
    ],
  },
  {
    id: "2026-12-16d",
    date: "2026-12-16",
    title: "Termine: Wo findet's statt?",
    items: [
      {
        icon: "📍",
        title: "Ort immer sichtbar",
        text: "Beim Anlegen eines Termins fragt die App jetzt direkt nach dem Ort („Wo?“, gleich unter dem Titel). In der Terminliste und im Termin steht der Ort gut sichtbar mit 📍 – fehlt er bei älteren Terminen, steht dort „Ort noch offen“.",
        href: "/events",
      },
    ],
  },
  {
    id: "2026-12-16c",
    date: "2026-12-16",
    title: "Karten in der Termin-Vorbereitung ansehen",
    items: [
      {
        icon: "🔍",
        title: "Antippen zeigt die Karte",
        text: "In der Vorbereitung eines Termins öffnet ein Tipp auf Bild oder Name jetzt die Kartenansicht mit Text und Preis – zum Durchwischen durch alle Karten des Treffens. Das Häkchen „eingepackt“ tippst du weiter separat an.",
        href: "/events",
      },
    ],
  },
  {
    id: "2026-12-16b",
    date: "2026-12-16",
    title: "Neu: Termine",
    items: [
      {
        icon: "📅",
        title: "Treffen planen",
        text: "Unter „Mehr → Termine“ stehen die nächsten Treffen. Jeder kann einen Termin anlegen, Freunde hinzufügen oder selbst „Ich bin dabei“ tippen. Das nächste Treffen steht schon drin: Samstag, 19. Dezember, ab 9 Uhr – alle sind eingetragen.",
        href: "/events",
      },
      {
        icon: "🎒",
        title: "Vorbereitung",
        text: "Im Termin zeigt „Vorbereitung“ alle vereinbarten Trades zwischen den Teilnehmern: was du mitbringen musst (zum Abhaken), was du bekommst und welche Trades die anderen in der Runde machen.",
        href: "/events",
      },
    ],
  },
  {
    id: "2026-12-16",
    date: "2026-12-16",
    title: "Hinter den Kulissen: schlankere Veröffentlichung",
    items: [
      {
        icon: "🧹",
        title: "Weniger Speicher beim Hosting",
        text: "Neue Versionen der App werden nur noch einmal gebaut, wenn sie wirklich veröffentlicht werden. Das spart Speicher beim Hosting, damit Updates weiter zuverlässig ankommen. Für dich ändert sich nichts.",
      },
    ],
  },
  {
    id: "2026-12-15m",
    date: "2026-12-15",
    title: "Ähnliche Karten lassen sich öffnen",
    items: [
      {
        icon: "🔎",
        title: "„Ähnliche Karten in deiner Sammlung“ antippen",
        text: "In der Trade-Wunschübersicht und auf der Wunschliste öffnet ein Tipp auf eine ähnliche Karte jetzt die Kartenansicht mit Bild, Kartentext und Preisen – zum Durchwischen durch alle Vorschläge, samt Grund und ob sie frei in deiner Sammlung ist.",
        href: "/trades",
      },
    ],
  },
  {
    id: "2026-12-15l",
    date: "2026-12-15",
    title: "„×2+ Doppelt“ jetzt unter „Erweitert“",
    items: [
      {
        icon: "🧹",
        title: "Aufgeräumte Filterleiste",
        text: "Der Filter „×2+ Doppelt“ steht nicht mehr in der Leiste über den Karten, sondern im Filter-Blatt unter „Erweitert“ als Schnellfilter – in der Sammlung, in geteilten Sammlungen und beim Karten-Wählen im Trade. Ist er an, siehst du ihn weiter als Chip „×2+ Doppelt ✕“ über der Liste.",
        href: "/collection",
      },
    ],
  },
  {
    id: "2026-12-15k",
    date: "2026-12-15",
    title: "Karten im Trade wieder abwählen",
    items: [
      {
        icon: "↩️",
        title: "Abwählen und ansehen beim Karten-Wählen",
        text: "Beim Wählen von Karten für einen Trade zeigt eine gewählte Karte jetzt „✕ 1 +“ – damit nimmst du sie wieder heraus oder legst weitere Exemplare dazu. Ein Tipp auf Bild oder Name öffnet die Kartenansicht; auch dort kannst du sie wählen oder abwählen.",
        href: "/trades",
      },
    ],
  },
  {
    id: "2026-12-15j",
    date: "2026-12-15",
    title: "Neue Karten im Trade ansehen",
    items: [
      {
        icon: "🔍",
        title: "Antippen zeigt die Karte",
        text: "Karten, die du gerade neu in einen Trade gelegt hast („von dir neu“), lassen sich jetzt wie alle anderen antippen – Bild oder Name öffnet die Kartenansicht mit Text und Preisen.",
        href: "/trades",
      },
    ],
  },
  {
    id: "2026-12-15i",
    date: "2026-12-15",
    title: "Wunschliste-Filter im Trade immer da",
    items: [
      {
        icon: "★",
        title: "„★ Wunschliste“ beim Karten-Wählen",
        text: "Wählst du im Trade Karten aus der Sammlung eines Freundes, steht der Filter „★ Wunschliste“ jetzt immer da – vorher fehlte er, wenn keine freie Karte passte. Findet er nichts, steht dabei, ob deine Wünsche dort nur in Decks stecken („Auch aus Decks“ zeigt sie) oder gar nicht vorhanden sind.",
        href: "/trades",
      },
    ],
  },
  {
    id: "2026-12-15h",
    date: "2026-12-15",
    title: "Filter beim Karten-Wählen im Trade",
    items: [
      {
        icon: "🔎",
        title: "Filtern wie in der Sammlung",
        text: "Wählst du im Trade Karten aus deiner oder der Sammlung deines Freundes, hast du jetzt dieselbe Suche und dieselben Filter wie in der Sammlung – Farben, Typ, Seltenheit, Preis, Sortierung. Mit dem Kurzfilter „★ Wunschliste“ siehst du auf einen Tipp nur die Karten, die du dir wünschst.",
        href: "/trades",
      },
    ],
  },
  {
    id: "2026-12-15g",
    date: "2026-12-15",
    title: "Trades: Smart Match",
    items: [
      {
        icon: "✨",
        title: "Smart Match",
        text: "Je Freund ein fertiger Tauschvorschlag: Du bekommst Karten von deiner Wunschliste aus der Sammlung deines Gegenübers und gibst Karten, die dort auf der Wunschliste stehen. Zum Tausch angebotene Karten kommen zuerst, nichts aus Decks oder Side Decks – und die Auswahl ist möglichst wertmäßig ausgeglichen. Häkchen anpassen, dann „Als Trade öffnen“.",
        href: "/trades?tab=match",
      },
    ],
  },
  {
    id: "2026-12-15f",
    date: "2026-12-15",
    title: "Ersatz für Wünsche aus deiner Sammlung",
    items: [
      {
        icon: "🔁",
        title: "Ähnliche Karten in deiner Sammlung",
        text: "Unter jedem Wunsch – in „Meine Wünsche“ bei den Trades und im Kartendetail der Wunschliste – zeigt dir „Ähnliche Karten in deiner Sammlung“, was du schon hast und was ihn ersetzen könnte – mit Begründung wie „Auch ein Counterspell für 2 Mana“, passend zu den Farben des Wunsches. Dazu steht, ob die Karte frei ist oder schon in einem Deck liegt. In der Listenansicht der Wunschliste siehst du die Zahl direkt an der Karte.",
        href: "/trades?tab=wishes",
      },
    ],
  },
  {
    id: "2026-12-15e",
    date: "2026-12-15",
    title: "Trades: von deinen Wünschen aus",
    items: [
      {
        icon: "★",
        title: "Meine Wünsche",
        text: "Trades starten jetzt bei deiner Wunschliste: Zu jedem Wunsch siehst du, welche Freunde die Karte haben – zum Tausch markiert, frei in der Sammlung, in einem Deck oder im Side Deck. Antippen legt die Karte in einen Entwurf für diesen Freund; ein Tipp auf den Entwurf öffnet den fertigen Trade.",
        href: "/trades?tab=wishes",
      },
      {
        icon: "🤝",
        title: "Verhandlungen",
        text: "Deine laufenden, vereinbarten und erledigten Trades findest du im Reiter „Verhandlungen“.",
        href: "/trades?tab=deals",
      },
    ],
  },
  {
    id: "2026-12-15d",
    date: "2026-12-15",
    title: "Trades: neu verhandeln",
    items: [
      {
        icon: "🤝",
        title: "Ein Trade, eine Ansicht",
        text: "Ein Tipp auf einen Trade öffnet ihn ganz: oben der Stand (Entwurf → Verhandlung → Vereinbart → Getauscht), darunter, was dein Freund zuletzt geändert hat, die Wertbilanz und beide Kartenlisten. Bis zur Vereinbarung könnt ihr beide Karten entfernen und hinzufügen und als Gegenangebot zurückschicken. Ist der Trade vereinbart, geht nur noch Absagen oder „Getauscht“.",
        href: "/trades",
      },
      {
        icon: "🃏",
        title: "Nur echte Karten",
        text: "Karten kommen nur noch aus den Sammlungen – deine Wünsche stehen oben, Karten aus Decks und Side Decks sind ausgeblendet. Statt Kürzeln steht da, ob eine Karte zum Tausch angeboten ist oder nur auf Nachfrage.",
        href: "/trades",
      },
    ],
  },
  {
    id: "2026-12-15c",
    date: "2026-12-15",
    title: "Farblos kombinierbar",
    items: [
      {
        icon: "🎨",
        title: "Farblos plus Farben",
        text: "Im Farbfilter lässt sich „Farblos“ jetzt mit Farben kombinieren – z. B. Rot + Farblos zeigt rote und farblose Karten zusammen. Bei „Enthält nicht“ und „Ist ungleich“ fallen farblose Karten dagegen zusätzlich heraus. Gilt in Sammlung, Decks, Katalog und der erweiterten Suche.",
        href: "/collection",
      },
    ],
  },
  {
    id: "2026-12-15b",
    date: "2026-12-15",
    title: "Scanner klingt nach Kartenwert",
    items: [
      {
        icon: "🎰",
        title: "Ton je nach Preis",
        text: "Beim Scannen rastet eine Walze ein, danach steigen Töne auf: unter 1 € zwei, ab 1 € ein Dreiklang, ab 5 € ein ganzer Lauf. Nicht erkannt: Töne abwärts. Der Ton kommt auch, wenn das iPhone auf lautlos steht. Abschalten mit „Ton“ im Scanner.",
        href: "/scan",
      },
    ],
  },
  {
    id: "2026-12-15",
    date: "2026-12-15",
    title: "The List sofort erkannt",
    items: [
      {
        icon: "📷",
        title: "The-List-Symbol aus dem Datenpaket",
        text: "Das Datenpaket der Bilderkennung enthält jetzt die Ecke unten links aller The-List-Karten und ihrer Originale. Der Scanner entscheidet anhand des kleinen Symbols sofort und auch ohne Netz, ob eine Karte aus „The List“ stammt – auch wenn sie nur am Bild erkannt wurde. Wer das Paket schon hat, bekommt den Zusatz (ca. 6 MB) beim nächsten Start des Scanners automatisch.",
        href: "/scan",
      },
    ],
  },
  {
    id: "2026-12-14b",
    date: "2026-12-14",
    title: "Scanner erkennt Karten am Bild",
    items: [
      {
        icon: "🖼️",
        title: "Bilderkennung",
        text: "Beim Öffnen des Scanners wird die Bilderkennung einmalig angeboten (ca. 41 MB, am besten im WLAN) – scannen geht schon, während sie lädt. Danach erkennt der Scanner Karten auch am Artwork, wenn der Name nicht lesbar ist – bei Glanz, Folie oder wenig Licht. Bild und gelesener Text werden gegeneinander geprüft, damit keine falsche Karte im Stapel landet.",
        href: "/scan",
      },
      {
        icon: "⚡",
        title: "Druck schneller bestimmt",
        text: "Mit dem Paket vergleicht der Scanner das Kamerabild mit allen Drucken einer Karte, ohne deren Bilder erst zu laden – schneller und auch bei schwachem Netz.",
        href: "/scan",
      },
    ],
  },
  {
    id: "2026-12-14",
    date: "2026-12-14",
    title: "Scanner erkennt „The List“ besser",
    items: [
      {
        icon: "📷",
        title: "The-List-Karten",
        text: "Der Scanner prüft jetzt bei jeder Karte, ob es sie auch aus „The List“ gibt – auch wenn Set und Nummer unten links nicht lesbar sind. Scannst du mehrere The-List-Karten hintereinander, wählt er bei unklarem Symbol gleich The List. Falsch? Ein Tipp auf „Doch Original?“.",
        href: "/scan",
      },
    ],
  },
  {
    id: "2026-12-13",
    date: "2026-12-13",
    title: "Wunschliste beim Tauschen",
    items: [
      {
        icon: "★",
        title: "Filter „Wunschliste“",
        text: "In der Sammlung deines Trade-Partners und unter „Geteilt“ zeigt der Chip „★ Wunschliste“ nur Karten, die auf deiner Wunschliste stehen.",
        href: "/trades",
      },
    ],
  },
  {
    id: "2026-12-12f",
    date: "2026-12-12",
    title: "Decks filtern wie die Sammlung",
    items: [
      {
        icon: "🔎",
        title: "Filter in der Deckliste",
        text: "Die Kartenliste im Deck hat jetzt denselben Filter wie die Sammlung: Farben, Typ, Manawert, Preis, Set, erweiterte Suche und Sortierung.",
        href: "/decks",
      },
      {
        icon: "🧹",
        title: "Mehr Platz",
        text: "„Karte hinzufügen“ und „Mehrere auswählen“ findest du jetzt im ⋯-Menü der Kartenliste, die Rollen (Ramp, Removal …) als einen Chip „Rolle“.",
        href: "/decks",
      },
    ],
  },
  {
    id: "2026-12-12e",
    date: "2026-12-12",
    title: "Deck-Check im Deck",
    items: [
      {
        icon: "🩺",
        title: "Analyse und Tuning heißen jetzt „Check“",
        text: "Im Deck gibt es einen Reiter „Check“ statt „Analyse“ und „Tuning“. Oben steht der Deck-Check mit Gerüst, Kartentauschen und Stimmigkeit. Darunter kannst du Regeln & Power-Level, Combos, Baubarkeit und weitere Kennzahlen aufklappen. „Vollständigen Deck-Check öffnen“ in Entdecken führt direkt dorthin.",
      },
      {
        icon: "🧹",
        title: "Deck-Coach entfernt",
        text: "Den KI-Coach gibt es nicht mehr. Tauschvorschläge findest du im Check unter „Karten“.",
      },
    ],
  },
  {
    id: "2026-12-12d",
    date: "2026-12-12",
    title: "Entdecken übersichtlicher",
    items: [
      {
        icon: "🧭",
        title: "Klare Deck-Abschnitte",
        text: "Ein aufgeklapptes Deck ist jetzt als eigener Kasten umrahmt – man sieht sofort, wo das nächste Deck beginnt. Öffnest du eine Combo aus einem Deck heraus, zeigt die Combo-Seite nur noch dieses Deck. Die Anleitung kommt jetzt sofort – Ausgangslage, Ablauf und Ergebnis direkt von Commander Spellbook.",
        href: "/discover",
      },
    ],
  },
  {
    id: "2026-12-12c",
    date: "2026-12-12",
    title: "Erweiterte Suche nach Ordner",
    items: [
      {
        icon: "🗂️",
        title: "Feld „Ordner“",
        text: "Im Filter unter „Erweitert“ gibt es jetzt das Feld Ordner – z. B. Ordner ist ungleich „Binder“ oder „Enthält keine Daten“ für Karten, die in keinem Ordner stehen.",
        href: "/collection",
      },
    ],
  },
  {
    id: "2026-12-12b",
    date: "2026-12-12",
    title: "Filter wie in Dynamics",
    items: [
      {
        icon: "🎨",
        title: "Klarere Farb-Filter",
        text: "Enthält, Ist gleich, Ist ungleich, Enthält nicht und Innerhalb von (passt in ein Deck dieser Farben). Neu ist „Enthält“ der Standard: Rot antippen zeigt alle Karten mit Rot.",
        href: "/collection",
      },
      {
        icon: "🔢",
        title: "Zahlen an den Filtern",
        text: "Typ, Manawert, Preis und Seltenheit zeigen, wie viele Karten du mit dem Filter siehst.",
      },
      {
        icon: "🧩",
        title: "Erweiterte Suche",
        text: "Im Filter unter „Erweitert“ eigene Bedingungen bauen, z. B. Farbe innerhalb von Schwarz/Rot UND Preis größer als 5 € – mit ODER-Gruppe.",
        href: "/collection",
      },
      {
        icon: "⭐",
        title: "Suchen speichern",
        text: "Im Filter „☆ Speichern“ tippen und einen Namen vergeben – die Suche erscheint als Chip „Meine Suchen“ über der Liste und ist mit einem Tipp wieder da, samt Sortierung.",
        href: "/collection",
      },
    ],
  },
  {
    id: "2026-12-12",
    date: "2026-12-12",
    title: "Entdecken je Deck",
    items: [
      {
        icon: "🩺",
        title: "Deck-Check zum Aufklappen",
        text: "Jedes Deck im Deck-Check ist jetzt eine einklappbare Zeile mit Note. Aufgeklappt siehst du die nächsten Schritte und das Gerüst (Länder, Ramp, Karten, Removal, Wipes) – der vollständige Check ist einen Tipp entfernt.",
        href: "/discover",
      },
      {
        icon: "♾️",
        title: "Synergien je Deck",
        text: "Unter Entdecken → Synergien ist jetzt alles nach Decks sortiert: „Vorhanden“ zeigt Combos, die schon komplett im Deck stecken, „Zu erweitern“ Combos, für die Karten aus deiner Sammlung fehlen oder nur noch eine Karte – plus freie Karten, die gut passen. Fehlende und passende Karten lassen sich antippen.",
        href: "/discover",
      },
      {
        icon: "🗂️",
        title: "Übersichtlicher je Deck",
        text: "Unter Entdecken → Bei Freunden ist jedes Deck jetzt eine eingeklappte Zeile mit der Anzahl passender Karten. Antippen klappt die Karten deiner Freunde auf – und jede Karte lässt sich antippen: Bild, Kartentext, Preis und direkt „Trade mit …“.",
        href: "/discover",
      },
    ],
  },
  {
    id: "2026-12-11b",
    date: "2026-12-11",
    title: "Combos zum Antippen",
    items: [
      {
        icon: "♾️",
        title: "Combo-Details mit Anleitung",
        text: "Unter Entdecken → Synergien lässt sich jede Combo antippen: Karten mit Besitzstand, eine deutsche Schritt-für-Schritt-Anleitung samt Tipps und Schwachstellen – und in welches deiner Decks sie passt, mit Vorschlägen, welche Karten dafür rausfliegen.",
        href: "/discover",
      },
    ],
  },
  {
    id: "2026-12-11",
    date: "2026-12-11",
    title: "Decks schneller bearbeiten",
    items: [
      {
        icon: "🔁",
        title: "Trades nach Status",
        text: "Reiter zeigen, was auf dich wartet, was beim Partner liegt, was vereinbart und was erledigt ist.",
        href: "/trades",
      },
      {
        icon: "🧭",
        title: "Aufgeräumtes „Mehr“-Menü",
        text: "Die Bereiche sind jetzt gruppiert. Rote Zähler zeigen Trades, die auf deine Zustimmung warten, und neue Freundschaftsanfragen.",
      },
      {
        icon: "📊",
        title: "Deck-Übersicht mit Werten",
        text: "Jedes Deck zeigt Kartenzahl, Wert und fehlende Karten. Dazu Suche, Farbfilter und Sortierung nach Name, Wert oder Kartenzahl.",
        href: "/decks",
      },
      {
        icon: "🃏",
        title: "Deck öffnet mit den Karten",
        text: "Oben gleich „Karte hinzufügen“, darunter Suche und Rollen-Filter für die Deckliste. Import und Export findest du im ⋯-Menü.",
      },
      {
        icon: "🪟",
        title: "Keine Browser-Fenster mehr",
        text: "Rückfragen und Eingaben (z. B. Ordnername, Verkaufspreis) erscheinen jetzt als Blatt von unten – größer, besser lesbar und mit klarer roter Taste bei endgültigen Aktionen.",
      },
      {
        icon: "↩️",
        title: "Rückgängig statt Rückfrage",
        text: "Karte aus dem Deck entfernt? Ein Tipp auf „Rückgängig“ in der Einblendung holt sie zurück.",
      },
    ],
  },
  {
    id: "2026-12-10",
    date: "2026-12-10",
    title: "Side-Deck-Import füllt die Sammlung",
    items: [
      {
        icon: "🗂",
        title: "Side Deck: Import auch in die Sammlung",
        text: "Beim „Liste importieren“ im Side Deck gibt es jetzt den Haken „Auch in die Sammlung buchen“ (wie beim Deck-Import). Angehakt landen die Karten zusätzlich in deiner Sammlung, vorhandene Mengen werden addiert. Bei Testdecks ist der Haken anfangs aus.",
        href: "/decks",
      },
    ],
  },
  {
    id: "2026-12-08b",
    date: "2026-12-08",
    title: "Testdecks und Deck-Markierungen bei Freunden",
    items: [
      {
        icon: "🧪",
        title: "Neuer Bereich „Testdecks“",
        text: "Unter „Mehr“ → „Testdecks“ legst du Decks zum Ausprobieren an. Sie funktionieren genau wie Decks und dürfen auch Karten enthalten, die du nicht hast: Diese landen nicht in deiner Sammlung und sind im Deck als „fehlt“ markiert. Ihre Karten tragen in der Sammlung die Markierung „Test Deck …“ (Abzeichen „T“). Bestehende Decks lassen sich unter „Bearbeiten“ zwischen Decks und Testdecks verschieben.",
        href: "/testdecks",
      },
      {
        icon: "🔗",
        title: "Sieh, was bei Freunden im Deck steckt",
        text: "In geteilten Sammlungen sind Karten markiert, die der Freund in einem Deck, Side Deck oder Testdeck verbaut hat (rosa Abzeichen bzw. „T“). Im Kartendetail steht, in welchem. Umgekehrt sehen deine Freunde das auch bei dir. In der eigenen Sammlung erscheinen jetzt auch Side Decks.",
        href: "/shared",
      },
      {
        icon: "⇄",
        title: "Deck-Zeichen bei Trades und Wunschliste",
        text: "Trades warnen, wenn du eine Karte abgibst, die in einem deiner Decks, Side Decks oder Testdecks steckt, und zeigen, wenn eine Karte beim Partner im Deck verbaut ist. Auf der Wunschliste siehst du, für welches Deck oder Testdeck du eine Karte brauchst und ob sie beim Freund im Deck steckt.",
        href: "/trades",
      },
    ],
  },
  {
    id: "2026-12-08",
    date: "2026-12-08",
    title: "Side Deck und schlauerer Scanner",
    items: [
      {
        icon: "🗂",
        title: "Side Deck für jedes Deck",
        text: "Jedes Deck hat einen eigenen Reiter „Side Deck“: Karten zum Austauschen oder als Ideen, die nicht zum Deck zählen. Füllen per Suche, „Aus Sammlung wählen“ oder „Liste importieren“ (auch kopierte Listen aus Moxfield & Co.). Mit ↑ kommen Karten ins Deck, im Reiter „Karten“ über „Auswählen“ → „→ Side Deck“ zurück. Beim Kopieren der Deckliste kommen sie als „Sideboard“ mit.",
        href: "/decks",
      },
      {
        icon: "📷",
        title: "Richtiger Druck bei alten Karten",
        text: "Kann der Scanner Set und Nummer nicht lesen, nimmt er jetzt den Erstdruck aus der regulären Erweiterung statt eines Reprints (z. B. Zendikar statt Modern Masters). Ein gelesener Nummernrest hilft zusätzlich. Ausgewertet aus deinen bisherigen Korrekturen.",
        href: "/scan",
      },
      {
        icon: "🔎",
        title: "Karten mit unlesbarem Namen",
        text: "Wird der Name nicht erkannt, Set und Nummer aber zweimal gleich gelesen, wird die Karte darüber erkannt – z. B. bei Glanz auf dem Namen.",
        href: "/scan",
      },
    ],
  },
  {
    id: "2026-12-06",
    date: "2026-12-06",
    title: "Neue Filter",
    items: [
      {
        icon: "🔎",
        title: "Suche im Filter-Blatt",
        text: "Ganz oben im Filter-Blatt gibt es jetzt auch das Suchfeld (mit „Im Text“) und links oben ein ✕ zum Schließen. Was du vorher schon eingetippt hast, steht dort bereits drin – und umgekehrt.",
      },
      {
        icon: "☑️",
        title: "Auswahlleiste aufgeräumt",
        text: "Beim Auswählen mehrerer Karten steht oben „Alle“ / „Keine“ und die Hauptaktion, darunter Ordner, Deck und Tauschen – nichts überlappt mehr, auch bei großer Schrift.",
      },
      {
        icon: "🧭",
        title: "Überall gleich bedienbar",
        text: "Commander-Seite, Sets und das Durchstöbern beim Trade sehen jetzt aus wie die Sammlung: gleiche Kartenkacheln (Preis, Foil, Set), gleicher „Filter“-Knopf mit Blatt von unten und Chips für aktive Filter. Auf der Commander-Seite stecken Habe ich / Fehlen mir, Preis, Game Changer und Sortierung jetzt im Filter-Blatt.",
        href: "/commanders",
      },
      {
        icon: "⭐",
        title: "Wunschliste wie die Sammlung",
        text: "Die Wunschliste hat jetzt denselben Aufbau wie deine Sammlung: Wert und Kennzahlen oben, dieselben Filter (inkl. „👥 Freund hat sie“), Sortieren, Gruppieren und die Ansichten Liste / Bilder mit Infos / nur Bilder.",
        href: "/wishlist",
      },
      {
        icon: "🎛",
        title: "Filter neu und kompakter",
        text: "Über den Karten stehen nur noch Suche, „Filter“ und die Farben. Aktive Filter erscheinen als Chips – ✕ entfernt sie. Im Filter-Blatt: Typ (Kreatur, Hexerei …), Manawert, Preisstufen, Seltenheit (mehrere), Deck (in Deck XY / in keinem Deck) und „×2+ Doppelt“. „Im Text“ (Suche auch im Kartentext) sitzt direkt im Suchfeld. Deine Auswahl in der Sammlung bleibt gespeichert.",
        href: "/collection",
      },
      {
        icon: "🎨",
        title: "Farben: genau, enthält oder ohne",
        text: "Bei den Farben wählst du jetzt „Genau diese“, „Enthält“ oder „Ohne diese“ – z. B. Grün antippen und „Ohne diese“ zeigt alle Karten ohne Grün.",
        href: "/catalog",
      },
      {
        icon: "↕",
        title: "Sortieren: Neueste und Reihenfolge",
        text: "Neue Sortierung „Neueste“ (zuletzt hinzugefügt, im Katalog zuletzt erschienen). Der Pfeil neben der Sortierung dreht die Reihenfolge um.",
      },
    ],
  },
  {
    id: "2026-12-05",
    date: "2026-12-05",
    title: "Karten zum Tauschen freigeben",
    items: [
      {
        icon: "🗑",
        title: "Abgelehnte Karten bleiben sichtbar, alte Trades löschen",
        text: "Karten, die bei der Annahme abgelehnt wurden, stehen weiter durchgestrichen im Trade. Beim Bearbeiten holst du sie mit „+“ wieder rein. Abgelehnte oder zurückgezogene Trades lassen sich mit „🗑 Trade löschen“ aus deinem Verlauf entfernen.",
        href: "/trades",
      },
      {
        icon: "🔎",
        title: "Sammlung im Trade durchstöbern",
        text: "Im Trade-Fenster öffnet „Sammlung von … durchstöbern“ die ganze Sammlung deines Freundes (oder deine eigene) mit Suche und Filtern – inklusive „⇄ Tausch“ für freigegebene Karten. Antippen legt die Karte direkt in den Trade, aus dem du kommst.",
        href: "/trades",
      },
      {
        icon: "✏️",
        title: "Trades erstellen, benennen und bearbeiten",
        text: "In „Trades“ legst du neue Trades direkt an: Karten aus deiner Sammlung und der geteilten Sammlung deines Freundes suchen (oder per Name eintragen) und dem Trade einen Namen geben. Offene und vereinbarte Trades lassen sich bearbeiten – Karten raus- und reinnehmen. Danach ist die andere Seite dran und nimmt den neuen Stand an.",
        href: "/trades",
      },
      {
        icon: "◇",
        title: "Farbfilter „Farblos“",
        text: "Neben den fünf Farben gibt es jetzt das farblose Mana-Symbol als Filter – in Sammlung, geteilter Sammlung, Katalog und Commander-Rangliste. Es zeigt Karten ohne Farbe (Artefakte, Eldrazi, Länder …).",
      },
      {
        icon: "📥",
        title: "Deck-Import wie in der Sammlung",
        text: "Im Deck unter „Karten“ → „Karten importieren“: gleiche Bedienung wie in der Sammlung mit Format-Hilfe, Ordnerwahl und Bericht. Nicht gefundene Karten lassen sich mit einem Tipp korrigieren und erneut importieren. Mit „Auch in die Sammlung buchen“ wählst du, ob die Karten nur ins Deck kommen.",
      },
      {
        icon: "🤝",
        title: "Trade annehmen ≠ durchführen",
        text: "Annehmen heißt jetzt nur: ihr seid euch einig. Erst wenn ihr die Karten wirklich getauscht habt, tippt einer von euch auf „Durchführen“ – dann werden sie aus der einen Sammlung entfernt und der anderen hinzugefügt. Vereinbarte Trades lassen sich noch absagen.",
        href: "/trades",
      },
      {
        icon: "⇄",
        title: "Tausch-Freigabe",
        text: "Markiere im Kartendetail oder per Mehrfachauswahl, welche Karten du abgeben würdest. Sie tragen ein gelbes ⇄ – Freunde sehen das in deiner geteilten Sammlung und filtern mit „⇄ Tausch“ danach.",
        href: "/collection",
      },
      {
        icon: "🃏",
        title: "Trades: Karte im Deck?",
        text: "Bei deinen Karten in einem Trade steht jetzt, ob sie in einem deiner Decks stecken.",
        href: "/trades",
      },
    ],
  },
  {
    id: "2026-12-01",
    date: "2026-12-01",
    title: "Karten per Liste entfernen",
    items: [
      {
        icon: "➖",
        title: "Wie Importieren, nur löschen",
        text: "In Sammlung und Wunschliste gibt es jetzt „Karten per Liste entfernen“: Liste einfügen (z. B. „2x Sol Ring“, auch deutsche Namen oder „(M11) 149“ für eine bestimmte Version), Vorschau prüfen – mit Hinweis, wenn eine Karte in einem Deck steckt –, dann entfernen. Danke für die Idee, Nils!",
        href: "/collection",
      },
    ],
  },
  {
    id: "2026-11-30e",
    date: "2026-11-30",
    title: "Echte Mana-Symbole",
    items: [
      {
        icon: "🌳",
        title: "Sonne, Tropfen, Schädel, Feuer, Baum",
        text: "Die Farbfilter (Sammlung, Katalog, geteilte Sammlungen, Commander-Rangliste) zeigen jetzt die echten Mana-Symbole statt bunter Punkte – ebenso Manakosten und Farbidentität von Decks.",
        href: "/collection",
      },
    ],
  },
  {
    id: "2026-11-30d",
    date: "2026-11-30",
    title: "Was geht raus, was kommt rein?",
    items: [
      {
        icon: "🔁",
        title: "Rollen bei Tauschvorschlägen",
        text: "In der Deck-Analyse steht bei jedem Tausch jetzt, welche Aufgabe die Karten haben – z. B. „− Noxious Gearhulk [Removal]“ und „+ Arcane Signet [Ramp]“. Hat eine Karte keine besondere Rolle, steht ihr Kartentyp da.",
        href: "/discover",
      },
    ],
  },
  {
    id: "2026-11-30c",
    date: "2026-11-30",
    title: "Trade-Status auf der Wunschliste",
    items: [
      {
        icon: "⇄",
        title: "Angefragt oder abgelehnt?",
        text: "Auf der Wunschliste siehst du jetzt an jeder Karte, ob du sie gerade per Trade angefragt hast (orange, „angefragt bei …“) oder ob ein Freund deine Anfrage abgelehnt hat (rot, „abgelehnt von …“) – auch wenn er nur einen Teil des Trades angenommen hat. Fragst du erneut an, verschwindet die Ablehnung.",
        href: "/wishlist",
      },
    ],
  },
  {
    id: "2026-11-30b",
    date: "2026-11-30",
    title: "Ordner wandern mit",
    items: [
      {
        icon: "📁",
        title: "Wunschlisten-Ordner gehen in die Sammlung über",
        text: "Liegt eine Karte auf der Wunschliste in einem Ordner (z. B. „buff“) und kommt sie in deine Sammlung – per Katalog, Scanner, Import, Trade oder Deck, auch in einer anderen Version –, landet sie automatisch im selben Ordner der Sammlung.",
        href: "/collection",
      },
    ],
  },
  {
    id: "2026-11-30",
    date: "2026-11-30",
    title: "Was ist neu bei Freunden?",
    items: [
      {
        icon: "✨",
        title: "Neu · 7 Tage",
        text: "In geteilten Sammlungen zeigt der Filter „✨ Neu · 7 Tage“ die Karten, die dein Freund in der letzten Woche hinzugefügt hat – neueste zuerst. Funktioniert auch in „Alle Freunde“ und lässt sich mit „Nur fehlende“ kombinieren.",
        href: "/shared",
      },
    ],
  },
  {
    id: "2026-11-29e",
    date: "2026-11-29",
    title: "Wertentwicklung „gesamt“",
    items: [
      {
        icon: "📈",
        title: "Neuer Zeitraum: gesamt",
        text: "Unter dem Sammlungswert wechselst du per Antippen jetzt zwischen gestern, 7 Tagen, 30 Tagen und gesamt. „Gesamt“ vergleicht jede Karte mit ihrem ersten bekannten Preis – auch die Prozente auf den Kacheln.",
        href: "/collection",
      },
    ],
  },
  {
    id: "2026-11-29d",
    date: "2026-11-29",
    title: "Durchschnitts-Deck in der App",
    items: [
      {
        icon: "🃏",
        title: "Typische Liste je Commander",
        text: "Auf jeder Commander-Seite führt „Durchschnitts-Deck →“ jetzt zu einer eigenen Seite: die typische 100-Karten-Liste von EDHREC, abgeglichen mit deiner Sammlung – mit Kosten der fehlenden Karten, als neues Deck übernehmen, Fehlende auf die Wunschliste oder als Liste kopieren. Auch für Budget- und teure Decks.",
        href: "/commanders",
      },
    ],
  },
  {
    id: "2026-11-29c",
    date: "2026-11-29",
    title: "Salt & Kennzahlen erklärt",
    items: [
      {
        icon: "🧂",
        title: "Salt – wie sehr nervt eine Karte?",
        text: "Auf den Commander-Seiten steht an besonders nervigen Karten ein 🧂 mit dem Salt-Wert (EDHREC-Umfrage, 0–4), im Deck unter Analyse die Salt-Summe deines Decks mit den salzigsten Karten.",
        href: "/decks",
      },
      {
        icon: "📊",
        title: "Was bedeuten die Zahlen?",
        text: "Ein neuer Abschnitt auf jeder Commander-Seite erklärt Anteil („in 62 % der Decks“), Synergie, Salt und Platz – mit Beispielen.",
        href: "/commanders",
      },
    ],
  },
  {
    id: "2026-11-29b",
    date: "2026-11-29",
    title: "Freunde per Einladungscode",
    items: [
      {
        icon: "🎟️",
        title: "Einladen statt E-Mail suchen",
        text: "Unter Freunde erzeugst du einen Einladungscode und teilst ihn als Link, z. B. per WhatsApp. Wer ihn einlöst, ist sofort mit dir befreundet. Jeder Code gilt für eine Person und 14 Tage. Die Suche per E-Mail ist weg – so verrät die App nicht mehr, wer registriert ist.",
        href: "/friends",
      },
    ],
  },
  {
    id: "2026-11-29",
    date: "2026-11-29",
    title: "Ist mein Deck Commander-legal?",
    items: [
      {
        icon: "⚖️",
        title: "Legalitäts-Check je Deck",
        text: "Oben im Deck steht jetzt „✓ Commander-legal“ oder „✗ Nicht legal“. Im Reiter Analyse siehst du, was geprüft wird: 100 Karten, gültiger Commander (auch Partner und Background), jede Karte nur einmal, Farbidentität und die offizielle Bannliste – mit den betroffenen Karten.",
        href: "/decks",
      },
    ],
  },
  {
    id: "2026-11-28",
    date: "2026-11-28",
    title: "Wunschliste räumt mit auf",
    items: [
      {
        icon: "🧹",
        title: "Von der Wunschliste nehmen?",
        text: "Legst du eine Karte in die Sammlung (Katalog, Scanner oder Import), die noch auf deiner Wunschliste steht – auch in einer anderen Version –, fragt die App, ob sie dort entfernt werden soll. Antippen wählt einzelne Karten ab.",
        href: "/wishlist",
      },
    ],
  },
  {
    id: "2026-11-26",
    date: "2026-11-26",
    title: "Gewinn und Verlust je Karte",
    items: [
      {
        icon: "📈",
        title: "Prozent auf jeder Kachel",
        text: "In der Sammlung steht neben dem Preis jetzt, wie viel die Karte gewonnen (grün) oder verloren (rot) hat – je Exemplar; „~0%“ heißt kaum verändert. Der Zeitraum richtet sich nach der Anzeige unter dem Gesamtwert: Antippen wechselt zwischen gestern, 7 und 30 Tagen.",
        href: "/collection",
      },
    ],
  },
  {
    id: "2026-11-25c",
    date: "2026-11-25",
    title: "Scanner erkennt deutsche Karten",
    items: [
      {
        icon: "🇩🇪",
        title: "Sprache beim Scannen",
        text: "Erkennt der Scanner eine Karte über den deutschen Text (oder liest „DE“ unten auf der Karte), speichert er sie als deutsch. An jeder gescannten Karte kannst du EN/DE per Tipp umstellen. Deutsche und englische Exemplare derselben Version sind jetzt eigene Einträge.",
        href: "/scan",
      },
    ],
  },
  {
    id: "2026-11-25b",
    date: "2026-11-25",
    title: "Mitteilungen für Wunschliste & Preise",
    items: [
      {
        icon: "🎁",
        title: "Wunschkarte bei einem Freund",
        text: "Legt ein Freund eine Karte von deiner Wunschliste in seine mit dir geteilte Sammlung, bekommst du morgens Bescheid – jede Karte nur einmal.",
        href: "/wishlist",
      },
      {
        icon: "📈",
        title: "Preisbewegungen",
        text: "Schwankt deine Sammlung an einem Tag um 5 € oder mehr oder springt eine Karte stark, gibt es morgens eine Mitteilung mit den größten Bewegungen. Beides einzeln abschaltbar unter Konto → Mitteilungen & Feedback.",
        href: "/account",
      },
    ],
  },
  {
    id: "2026-11-25",
    date: "2026-11-25",
    title: "Mitteilungen, Töne & Vibration",
    items: [
      {
        icon: "🔔",
        title: "Mitteilungen aufs Handy",
        text: "Erfahre sofort von Trade-Anfragen, angenommenen Trades, Freundschaftsanfragen, geteilten Sammlungen und geliehenen Karten – auch wenn die App zu ist. Einschalten unter Konto → Mitteilungen & Feedback. Auf dem iPhone in der App vom Homescreen.",
        href: "/account",
      },
      {
        icon: "🎵",
        title: "Eigene Töne und Vibration",
        text: "Ist die App offen, hat jede Mitteilung ihren eigenen kleinen Ton. Dazu kurze Vibration beim Hinzufügen, Senden, Annehmen und bei Fehlern – beides abschaltbar.",
        href: "/account",
      },
    ],
  },
  {
    id: "2026-11-24b",
    date: "2026-11-24",
    title: "Farbfilter: genau diese Farben",
    items: [
      {
        icon: "🎨",
        title: "Blau heißt jetzt nur blau",
        text: "Der Farbfilter zeigt in Sammlung und Katalog genau die gewählten Farben: Blau nur einfarbig blaue Karten, Blau + Weiß nur blau-weiße.",
        href: "/catalog",
      },
    ],
  },
  {
    id: "2026-11-24",
    date: "2026-11-24",
    title: "Neu: der Katalog",
    items: [
      {
        icon: "📚",
        title: "Alle Magic-Karten durchsuchen",
        text: "Unter „Mehr → Katalog“ findest du über 33.000 Karten – mit denselben Filtern wie in deiner Sammlung: Farben, Seltenheit, Typ, Set, Sortieren und Gruppieren. Standardmäßig die beliebtesten zuerst.",
        href: "/catalog",
      },
      {
        icon: "🔍",
        title: "Auch im Kartentext suchen",
        text: "Mit „Im Text“ findest du Karten nach ihrer Beschreibung, z. B. „draw a card“ – deutsch oder englisch beim Namen.",
        href: "/catalog",
      },
      {
        icon: "🃏",
        title: "Versionen ansehen",
        text: "Im Kartendetail zeigt „Versionen ansehen“ alle Drucke. Wählst du einen, legt „+ Sammlung“ oder „+ Wunschliste“ genau diesen an.",
        href: "/catalog",
      },
    ],
  },
  {
    id: "2026-11-23d",
    date: "2026-11-23",
    title: "Scanner verbessern helfen",
    items: [
      {
        icon: "🧪",
        title: "Fehlschläge freiwillig teilen",
        text: "Auf der Scanner-Seite gibt es den Haken „Scanner verbessern helfen“. Eingeschaltet wird bei nicht erkannten oder korrigierten Karten ein kleines Bild nur der Karte gespeichert – damit lässt sich die Erkennung an echten Fällen verbessern.",
        href: "/scan",
      },
    ],
  },
  {
    id: "2026-11-23c",
    date: "2026-11-23",
    title: "Karten schneller von Hand hinzufügen",
    items: [
      {
        icon: "🔎",
        title: "Suchen beim Tippen",
        text: "Im Scanner reicht der Anfang des Namens – deutsch oder englisch. Die Treffer erscheinen sofort mit Bild, Set-Symbol, Nummer und Preis. Ein Tipp legt die Karte in den Stapel, „Druck…“ lässt dich gleich den Druck wählen.",
        href: "/scan",
      },
      {
        icon: "🔢",
        title: "Set + Nummer wie auf der Karte",
        text: "„mkm 94“, „94 mkm“ oder „MKM-94“ findet genau diesen Druck – mit Bindestrich auch den aus „The List“.",
        href: "/scan",
      },
    ],
  },
  {
    id: "2026-11-23b",
    date: "2026-11-23",
    title: "Scanner: The List und keine Doppelten",
    items: [
      {
        icon: "🪐",
        title: "Nachdrucke aus „The List“",
        text: "Karten mit dem kleinen Planeswalker-Symbol unten links erkennt der Scanner jetzt als „The List“ statt als Original. Ist er sich nicht sicher, tippst du im Stapel auf „The List?“ – oder „Doch Original?“.",
        href: "/scan",
      },
      {
        icon: "✋",
        title: "Keine doppelten Scans",
        text: "Liegt dieselbe Karte noch da, zählt der Scanner sie nicht ein zweites Mal. Willst du sie wirklich zweimal: einmal aufs Kamerabild tippen. Der Auslöser zählt immer.",
        href: "/scan",
      },
      {
        icon: "🎯",
        title: "Druck korrigiert sich selbst",
        text: "Hat der Scanner die Nummer beim ersten Bild verlesen, korrigiert er den Druck, solange die Karte noch daliegt.",
        href: "/scan",
      },
    ],
  },
  {
    id: "2026-11-23",
    date: "2026-11-23",
    title: "Trade aus mehreren Wunschkarten",
    items: [
      {
        icon: "🔁",
        title: "Markieren und Trade anfragen",
        text: "In der Wunschliste „Auswählen“, Karten markieren, „🔁 Trade“ – egal von welchen Freunden. Die App verteilt die Karten auf möglichst wenige Trades, je Freund einen, und sagt dir, welche Karten keiner deiner Freunde mit freigegebener Sammlung hat.",
        href: "/wishlist",
      },
    ],
  },
  {
    id: "2026-11-21",
    date: "2026-11-21",
    title: "In allen Freunde-Sammlungen suchen",
    items: [
      {
        icon: "👥",
        title: "Alle Freunde auf einmal",
        text: "Unter „Geteilt“ gibt es jetzt den Reiter „Alle Freunde“: Du durchsuchst und filterst die Sammlungen aller Freunde zusammen. An jeder Karte steht, wem sie gehört.",
        href: "/shared",
      },
      {
        icon: "🔁",
        title: "Trades teilen sich automatisch auf",
        text: "Wählst du Karten von mehreren Freunden, entsteht für jeden Freund ein eigener Trade. Du schickst sie einzeln ab und gibst jeweils an, was du dafür gibst.",
        href: "/shared",
      },
    ],
  },
  {
    id: "2026-11-20c",
    date: "2026-11-20",
    title: "Trade direkt aus der Wunschliste",
    items: [
      {
        icon: "🔁",
        title: "Trade vorschlagen",
        text: "Filtere die Wunschliste mit „Hat ein Freund“, wähle einen Freund und tippe auf „Trade mit …“. Die Karten, die er hat, landen direkt im Trade-Dialog – du suchst nur noch aus, was du dafür gibst. Auch in der Kartenansicht gibt es den Knopf. Das klappt bei Freunden, die ihre Sammlung für dich freigegeben haben.",
        href: "/wishlist",
      },
    ],
  },
  {
    id: "2026-11-20b",
    date: "2026-11-20",
    title: "Wunschliste: Hat ein Freund?",
    items: [
      {
        icon: "👥",
        title: "Filter „Hat ein Freund“",
        text: "In der Wunschliste zeigst du mit einem Tipp nur die Karten, die mindestens ein Freund besitzt. Mit mehreren Freunden wählst du zusätzlich einen bestimmten aus. Zusammen mit „Auswählen“ lässt sich daraus schnell ein Tausch vorbereiten.",
        href: "/wishlist",
      },
    ],
  },
  {
    id: "2026-11-20",
    date: "2026-11-20",
    title: "Commander-Seite wie bei EDHREC",
    items: [
      {
        icon: "📊",
        title: "Statistik zum Commander",
        text: "Tippst du einen Commander an, siehst du jetzt wie bei EDHREC Platz, Anzahl Decks, Mana-Kurve, Kartentypen, Brackets und Preisklassen.",
        href: "/commanders",
      },
      {
        icon: "🃏",
        title: "Empfohlene Karten mit Anteil und Synergie",
        text: "Neue Karten, Hohe Synergie, Top-Karten, Kreaturen, Spontanzauber, Länder und mehr – mit „% der Decks“ und Synergie. Dazu weiter, was du schon hast oder in welchem Deck die Karte steckt.",
        href: "/commanders",
      },
      {
        icon: "🎯",
        title: "Themen und Budget",
        text: "Wähle ein Thema (z. B. Infect) oder nur Budget- bzw. teure Decks – die Listen passen sich an. Ähnliche Commander sind direkt verlinkt.",
        href: "/commanders",
      },
    ],
  },
  {
    id: "2026-11-19d",
    date: "2026-11-19",
    title: "Commander-Rangliste",
    items: [
      {
        icon: "👑",
        title: "Beliebteste Commander",
        text: "Unter Commander siehst du die Top 100 der letzten 2 Jahre von EDHREC – mit Platz, Bild und Anzahl Decks. Deine eigenen sind markiert, nach Farben filterbar.",
        href: "/commanders",
      },
      {
        icon: "🏅",
        title: "Deine Commander im Vergleich",
        text: "Unter „Deine“ stehen alle Commander aus Sammlung und Decks, sortiert nach Beliebtheit – mit ihrem Platz in der Rangliste.",
        href: "/commanders",
      },
    ],
  },
  {
    id: "2026-11-19c",
    date: "2026-11-19",
    title: "Eigene Kartendatenbank",
    items: [
      {
        icon: "📚",
        title: "Alle Magic-Karten an Bord",
        text: "Die App kennt jetzt alle 111.000 Drucke selbst – Importieren, Hinzufügen und Scannen gehen schneller, deutsche Kartennamen werden direkt erkannt.",
      },
      {
        icon: "🧩",
        title: "Was dir im Set fehlt",
        text: "Unter Sets ein Set aufklappen und „Fehlen dir noch“ antippen: alle fehlenden Karten mit Sammlernummer – mit einem Tipp auf die Wunschliste.",
        href: "/sets",
      },
      {
        icon: "💶",
        title: "Tagespreise für die Wunschliste",
        text: "Wunschliste und Deck-Karten bekommen jetzt jeden Tag aktuelle Preise, nicht nur deine Sammlung.",
        href: "/wishlist",
      },
    ],
  },
  {
    id: "2026-11-19b",
    date: "2026-11-19",
    title: "Besserer Scanner, flexiblere Trades",
    items: [
      {
        icon: "📷",
        title: "Scanner: dunkle Karten und wenig Licht",
        text: "Schwarze Karten und Karten bei schwachem Licht werden deutlich öfter erkannt. Bei wenig Licht prüft der Scanner jede Karte doppelt (weniger Fehltreffer) und bietet die Taschenlampe an.",
        href: "/scan",
      },
      {
        icon: "🎯",
        title: "Scanner: richtige Version",
        text: "Für die Version nutzt der Scanner jetzt alles, was er lesen kann – auch nur das Set-Kürzel oder nur die Nummer – und vergleicht erst dann das Bild.",
        href: "/scan",
      },
      {
        icon: "🔋",
        title: "Scanner: sparsamer",
        text: "Die Automatik schaut nur noch schnell ins Kamerabild, wenn eine neue Karte daliegt – das schont den Akku.",
      },
      {
        icon: "✂️",
        title: "Einzelne Karten entfernen",
        text: "In einem offenen Trade, den du vorgeschlagen hast, nimmst du mit ✕ einzelne Karten wieder heraus.",
        href: "/trades",
      },
      {
        icon: "☑️",
        title: "Nur einen Teil annehmen",
        text: "Bekommst du einen Trade, kannst du einzelne Karten abwählen und nur den Rest annehmen – getauscht werden nur die angehakten.",
        href: "/trades",
      },
      {
        icon: "✅",
        title: "„Hast du schon“ bei Trades",
        text: "Karten, die du bekommst und schon besitzt, sind mit ✓ markiert; im Detail siehst du auch deine Decks.",
        href: "/trades",
      },
    ],
  },
  {
    id: "2026-11-19",
    date: "2026-11-19",
    title: "Besser tauschen mit Freunden",
    items: [
      {
        icon: "✅",
        title: "Was du schon hast",
        text: "In der geteilten Sammlung eines Freundes zeigt ein grünes Häkchen, welche Karten du selbst hast (jede Version), ein lila Abzeichen, in welchen deiner Decks sie stecken. Mit „Nur fehlende“ blendest du alles andere aus.",
        href: "/shared",
      },
      {
        icon: "🔁",
        title: "Angefangene Trades bleiben",
        text: "Karten, die du für einen Trade anfragst, gehen beim Seitenwechsel nicht mehr verloren. Unter Trades stehen sie oben als „Noch nicht abgeschickt“.",
        href: "/trades",
      },
      {
        icon: "🔍",
        title: "Trade-Karten im Detail",
        text: "Karten in einem Trade antippen zeigt sie groß mit Set und Nummer – so suchst du den richtigen Druck leichter heraus.",
        href: "/trades",
      },
      {
        icon: "📁",
        title: "Ordner mit Bestätigung",
        text: "Beim Zuordnen zu einem Ordner siehst du, wie viele Karten übernommen wurden, und das Fenster bleibt für weitere Ordner offen.",
      },
    ],
  },
  {
    id: "2026-11-18b",
    date: "2026-11-18",
    title: "Sets im Blick und Scannen in Reihenfolge",
    items: [
      {
        icon: "🗓️",
        title: "Kommende Sets",
        text: "Unter Sets siehst du, welche Sets demnächst erscheinen – mit Datum, Tagen bis zum Release und Vorschau. Deine Sets sind jetzt nach Vollständigkeit sortiert, das vollständigste oben.",
        href: "/sets",
      },
      {
        icon: "📷",
        title: "Scan-Stapel in Reihenfolge",
        text: "Jede gescannte Karte bleibt ein eigener Eintrag, die neueste oben – auch bei gleichem Druck. So prüfst du die Drucke Karte für Karte wie in deinem Stapel.",
        href: "/scan",
      },
    ],
  },
  {
    id: "2026-11-18",
    date: "2026-11-18",
    title: "Verkaufen, neues Logo und mehr Überblick",
    items: [
      {
        icon: "🏷️",
        title: "Extern verkaufen",
        text: "Karten für Cardmarket und Kleinanzeigen vorbereiten: Preisvorschlag nach Druck, Foil und Zustand, fertige Anzeigentexte mit Sammelfoto, „Verkauft“ bucht aus der Sammlung aus.",
        href: "/sell",
      },
      {
        icon: "📈",
        title: "Gewinn und Verlust in Prozent",
        text: "Unter dem Sammlungswert siehst du, wie sich die Preise deiner Karten entwickelt haben – antippen wechselt zwischen gestern, 7 und 30 Tagen.",
        href: "/collection",
      },
      {
        icon: "🃏",
        title: "Deck nach Rollen filtern",
        text: "Im Deck unter „Karten“ eine Rolle wie Ramp oder Removal antippen – die Kartenliste zeigt nur noch diese Karten.",
        href: "/decks",
      },
      {
        icon: "💎",
        title: "Neues Logo",
        text: "Magic Collection hat ein eigenes Logo. Auf dem iPhone die App einmal vom Home-Bildschirm entfernen und neu hinzufügen, damit auch das Symbol wechselt.",
      },
      {
        icon: "💶",
        title: "Zuverlässigere Preise",
        text: "Das nächtliche Preis-Update holt jetzt die Preise aller Drucke – vorher fehlten bei vielen Karten die Tageswerte.",
      },
    ],
  },
];

export const LATEST_RELEASE = RELEASES[0];

/** Ob das Fenster gezeigt werden soll: es gibt Neuigkeiten, die noch nicht gesehen wurden. */
export function shouldShowRelease(seen: string | null | undefined, latest: Release | undefined = LATEST_RELEASE): boolean {
  if (!latest) return false;
  return !seen || seen < latest.id;
}

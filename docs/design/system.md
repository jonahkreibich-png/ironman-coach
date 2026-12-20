# Design-System „B neu“ (Auftrag 55)

Gilt für das neue Design (Schalter Mehr → „Bisher / B neu“, nur in der Test-Umgebung, bis Jonah „ja“ sagt).
Alle Werte stehen als Variablen in `web/src/ds.css`. Alle Bausteine stehen auf der Seite `#/design`. Bildschirme benutzen nur diese Bausteine.
Die Farben bleiben, wie sie sind (`web/src/theme.css`).

Vorbilder: Apple Fitness, Health, Whoop, Strava.

## Abstände
- Nur 4, 8, 12, 16, 24, 32, 48 px (`--sp-1` … `--sp-7`).
- Seitenrand 16, Karte innen 16, zwischen Karten 12, zwischen Abschnitten 32.

## Schrift
Systemschrift (SF Pro auf dem iPhone).

| Stufe | Größe | Gewicht | Wofür |
|---|---|---|---|
| Titel | 34 | fett | großer Seitentitel |
| Abschnitt | 22 | halbfett | Abschnitts- und Blatt-Titel |
| Kartentitel | 17 | halbfett | eine Zeile |
| Text | 17 | normal | Fließtext, Listenzeilen |
| Neben | 15 | normal, grau | zweite Zeile, Erklärung |
| Klein | 13 | halbfett, grau | Beschriftung, Datum |
| Kennzahl | 28 / 40 / 48 / 64 | halbfett, gerundet, gleich breite Ziffern | große Zahlen; 28 nur wenn 3 nebeneinander stehen und in „Geplant / Gemacht“ |

- Einheit klein und grau hinter der Zahl („45 min“: 45 groß, min klein).
- Höchstens etwa 2 Zeilen je Aussage.
- Einzige Ausnahme: die Beschriftung der Tab-Leiste mit 11, wie in iOS.

## Ecken
- Karten 16, Blätter 20.
- Knöpfe, Chips und Umschalter ganz rund.
- Eingabefeld und Karte in einer Karte 12, Symbol-Quadrat 8.

## Flächen
- Keine Rahmen. Ebenen entstehen nur über den Hintergrund, höchstens 3: Seite, Karte, Karte in Karte.
- Hell: sehr weicher Schatten. Dunkel: kein Schatten.
- Listen wie in iOS: feine, eingerückte Trennlinien.

## Farbe
- Akzentfarbe nur für Handlungen (Knöpfe, Links).
- Sportfarben nur für Sportarten (Kachel, Balken).
- Grün, Gelb und Rot nur für den Zustand (Ampel, Trend).
- Höchstens 1 farbiges Element je Karte.
- Kontrast: Text mindestens 4,5:1, große Zahlen und Symbole mindestens 3:1.

## Symbole
- Ein Satz (`web/src/icons.ts`), 20 oder 24 px.
- Keine Emojis.

## Tippen
- Jede Tippfläche ist mindestens 44 × 44 px groß.
- Die ganze Karte ist tippbar, nicht nur ein Pfeil.

## Bewegung
- 200 bis 300 ms, weich auslaufend.
- Blätter federn von unten herein.
- Zahlen zählen einmal hoch, der Ring füllt sich.
- Bei „Bewegung reduzieren“ ist alles aus.

## Kopf und Leiste
- Der große Titel steht am Anfang der Seite. Beim Scrollen erscheint er klein im Kopf.
- Kopf und Tab-Leiste sind Milchglas (fast deckend).
- Über der Leiste blendet ein weicher Verlauf aus.
- Nichts bleibt darunter verdeckt: Prüfer `covered`, Fehlerart A16.

## Laden und Leere
- Beim Laden stehen Platzhalter in Kartenform (`skeleton`).
- Leer heißt: ein Satz und eine Handlung (`emptyState`), nie nur „–“.

## Inhalt
- Jede Karte hat eine Aussage. Erklärungen stehen hinter „Details“ bzw. „i“.
- Keine Fachwörter: Fitness, Müdigkeit und Form statt CTL, ATL und TSB.
- Jede Zahl steht nur einmal je Karte.

## Bausteine (`web/src/kit.ts`)

| Baustein | Funktion |
|---|---|
| Karte | `.card` |
| Kennzahl | `metric`, `metrics` |
| Ring | `ring` |
| Balken | `bar` |
| Mini-Diagramm | `sparkline` |
| großes Diagramm | `lineChart` / `trendChart` |
| Listenzeile | `li` |
| Sport-Kachel | `sportTile` |
| Knopf | `.btn` (Haupt) und `.btn.soft` (Neben) |
| Chip | `.chip` |
| Umschalter | `toggle`, `.seg` |
| Blatt | `openSheet` |
| Hinweis-Banner | `banner` |
| Leerzustand | `emptyState` |
| Lade-Platzhalter | `skeleton` |

## Diagramme
- Weiche Linie, höchstens 3 Gitterlinien.
- Datum am Anfang und am Ende.
- Der aktuelle Wert ist ein beschrifteter Punkt.
- Der gute Bereich ist eine blasse Fläche, das Ziel eine gestrichelte Linie.
- Antippen oder Ziehen zeigt den Wert.
- Keine übertriebene Skala, kein verzerrter Punkt.

## Prüfung (automatisch, `tests/e2e/auftrag55-design.spec.ts`)
- Nur erlaubte Abstände, Schriftgrößen und Ecken.
- Kontrast reicht.
- Tippflächen sind groß genug.
- Titel stehen auf einer Zeile, auch auf dem iPhone SE.
- Nichts ist unter Kopf oder Leiste verdeckt.
- Die erste Coach-Nachricht steht nicht unter dem Titel.
- Kein Wort bricht mitten im Wort um (Knöpfe, Titel, Kennzahlen nie; Fließtext nur mit Trennstrich).
- Jede Aufklapp-Zeile hat genau einen Pfeil.
- Felder nebeneinander stehen auf einer Linie, auch bei zweizeiliger Beschriftung.
- Beschriftungen im Ring und unter Kennzahlen stehen ganz da (kein „…“).

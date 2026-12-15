# Design-Vorschau – Auftrag 53 (15.12.2026)

**Nur in der Test-Umgebung** (stamio-test): Mehr → oben „Neues Design ausprobieren“ (Bisher / Neu), oder `?look=neu` bzw. `?look=alt` an der Adresse.
Die echte App bleibt beim bisherigen Design, bis Jonah „ja“ sagt (Test `tests/unit/auftrag53-look.test.ts`).

- **Nebeneinander (6 wichtigste Bildschirme, iPhone 15 Pro, hell):** [design/a53/vergleich.png](design/a53/vergleich.png) – oben vorher, unten nachher
- Alle Bilder: [design/a53/vorher/](design/a53/vorher/) und [design/a53/nachher/](design/a53/nachher/) – Heute, Plan, Einheit, Coach, Scores, Mehr; iPhone SE und 15 Pro; hell und dunkel
- Neu erzeugen: `npm run build`, `node scripts/test-server.mjs 4180`, `node scripts/design-a53.mjs docs/design/a53`

## Was im neuen Design anders ist

| Punkt | Bisher | Neu |
|---|---|---|
| Eine Hauptsache oben (Heute) | Bereit-Ring groß, Einheiten darunter | Einheiten von heute zuerst, groß; Ampel als kleine Zeile darunter, „Warum?“ mit Verlauf (14 Tage) |
| Schriftgrößen | 4–7 je Bildschirm (11–56 px) | 4 Stufen: 13 / 16 / 20 / 32 px |
| Abstände, Kästen | Rahmen und Schatten um fast alles, Kästen in Kästen | ein Raster (4/8/12/16/24), Karten ohne Rahmen, innere Kästen flach |
| Ecken (AO) | 8, 11, 12, 14, 24 px | 14 px klein, 20 px Karten |
| Erklärtexte | stehen offen da (z. B. über „Ich bin krank“, Wert-Erklärungen im Heute-Tab) | weg, wo der Knopf es selbst sagt; sonst hinter „Warum?“ bzw. „Details“ |
| Fensterkopf (AQ) | knapp | mehr Luft, Einheit-Kopf mit großer Zeile „Geplant“ |
| Übergänge | – | ruhiges Aufklappen, nur wenn das Gerät Bewegung erlaubt |
| Farben | bleiben | bleiben |

## Diagramme (neu, alle gleich aufgebaut)

Achse mit Zahlen, Datum nur am Anfang und Ende, aktueller Wert am Ende beschriftet, guter Bereich als Band, Antippen zeigt Datum und Wert,
Skala nicht übertrieben (mindestens 15 % des Werts bzw. 20 Punkte bei Scores), eine Zeile Bedeutung („Gestiegen um 4 in 5 Wochen (gut)“).
Gilt für Scores-Fenster, Test-Kurven unter Zonen und Tests und den Ampel-Verlauf im Heute-Tab. Bild: `nachher/scores-15pro-light.png`.

## Für alle (nicht nur Vorschau)

- **Tippflächen 44 px (AP):** vorher 47 Stellen darunter (z. B. „Ich bin krank“ 36 px, Anstrengung 1–10 nur 27 px breit, Anheften 28 px). Jetzt alle ≥ 44 px, Anstrengung in 2 Reihen zu 5.
- **Verzerrter Punkt (A7):** Endpunkt der Mini-Linie war ein Oval (7 × 6 px), jetzt rund.
- **Fachwörter (W1):** „Weitere Werte“ zeigt „Fitness · Müdigkeit · Form“ statt „CTL · ATL · TSB“; „Sweet Spot“ heißt im Titel „zügig“.

Prüfer: Anzeige-Prüfer (`auftrag51-anzeige.spec.ts`) und Design-Prüfer (`auftrag52-design.spec.ts`, D1–D4) laufen für **beide** Designs.

---

# Design – Stand Auftrag 52 (13.12.2026)

Fotos: 6 Hauptbildschirme (Heute, Plan, Einheit, Coach, Scores, Mehr), iPhone SE (375 × 667) und iPhone 15 Pro (393 × 852), hell und dunkel.
Gleiche Demo-Daten für alle Fotos (`node scripts/design-a52.mjs <ordner>`, braucht `npm run build` und `node scripts/test-server.mjs 4180`).

- Vorher: [design/a52-vorher/](design/a52-vorher/) (Stand 3.42)
- Nachher: [design/a52-nachher/](design/a52-nachher/)
- Messung je Bildschirm (Schriftgrößen, Ecken, Abstände, kleine Tippflächen): `messung.json` im jeweiligen Ordner

## Was geändert wurde (nur Gefahrloses)

| Stelle | Vorher | Nachher | Bild |
|---|---|---|---|
| Scores-Fenster | Zahl, Verlauf, dann lange Liste „Warum dieser Wert?“, Sicherheit, alle Hebel, alle Teile | Zahl mit Stufe, Verlauf, 3–4 Teil-Balken, **eine** Zeile „Was am meisten bringt“, Rest unter „Details“ | `scores-15pro-dark.png` |
| Bereit-Ring (Heute) | „VON 100“ mit 9 px kaum lesbar | 11 px wie andere kleine Beschriftungen | `heute-se-light.png` |
| Kopf der Einheit | Sport-Symbol 0 px breit, Datum dadurch eingerückt | Symbol sichtbar wie in den Listen, Datum bündig | `einheit-se-light.png` |
| „Details“ (Scores) | ohne Pfeil | Pfeil wie überall (`more()`) | `scores-*.png` |

Prüfer: `tests/e2e/auftrag52-design.spec.ts` (alle 6 Bildschirme, beide Größen, hell und dunkel, aufgeklappt; Fehlerarten D1–D3 in `docs/fehlerarten.md`).
Vor der Änderung war er rot (genau diese 3 Funde), danach grün.

## Gemessen, aber nicht geändert (Vorschlag)

- **Ecken:** Karten 24 px, kleine Flächen 14 px (`--r-sm`), aber Eingabefelder, Abschnitts-Zeilen und Umschalter mit fest 12 px. Optisch kaum zu sehen, deshalb nur Vorschlag: alles auf `--r-sm`.
- **Kleine Tippflächen:** Anstrengung 1–10 beim Eintragen (28 × 38 px auf dem SE) und Anheften im Coach (28 × 28 px). Größer geht nur mit anderem Aufbau (10 Knöpfe in einer Zeile).
- **Schriftgrößen:** 8 verschiedene Größen (11–34 px, Kennzahl 56 px). Das ist eine Stufenleiste und kein Wildwuchs. Bleibt so.
- **Kopf im geöffneten Fenster (hell):** Der Titelbereich ist grau abgesetzt, die große Zahl darunter sitzt knapp. Etwas mehr Abstand oben wäre ruhiger.

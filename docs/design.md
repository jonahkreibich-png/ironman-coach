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

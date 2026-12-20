# Langzeit-Simulation: was sie abdeckt (Auftrag 54)

36 erfundene Nutzer (alle Zielarten, 16–64 Jahre, mit/ohne Uhr, Teamsport, Watt-Messer, fleißig bis faul), 12–24 Monate.
Code: `tests/helpers/sim36.ts` (Tagesablauf) + `tests/helpers/sim54.ts` (Eintragen wie ein Mensch, Abgleich mit der Wahrheit).
Läuft im großen Test (`scripts/grosser-test.mjs`, `tests/sim/sim36-*.test.ts`); iPhone-Tage: `tests/e2e/auftrag54-sim.spec.ts`.

**Regel:** Jede neue Funktion kommt hier hinein (Aktion in der Simulation + Prüfung gegen die Wahrheit) und in diese Liste.

## Abgedeckt

| Bereich | Was die Simulation tut | Geprüft gegen |
|---|---|---|
| Einheit eintragen | Uhr-Datei (TCX über das Einlesen der App), Uhr-Werte, Gesamtwerte, Tempo statt Dauer, Abschnitte, Wiederholungen (freier Modus), erst Gesamt dann Abschnitte, nur Dauer/Strecke/Anstrengung | Wahrheit: Dauer ±2 s, Strecke, keine zwei Quellen (W6), keine Rückfrage (W7), kein „?“ (F6), mm:ss (A8) |
| Extra-Einheiten | etwa jede 3.–6. Woche, Lauf/Rad/Schwimmen | wie oben, Plan-Zeile = Einheit (W2) |
| Plan-Pflege | auslassen, verschieben, kürzen, umwandeln, anders gemacht, Titel ändern, Tagesanpassung (Deckelung, Stufenwechsel), Verlängern, Neu-Planen | Ausgelassenes nie geplant (U1), Plan-Regeln, Daten-Check nachts vor der Pflege (P8, P9), Titel der nächsten 14 Tage wöchentlich (A15 Name doppelt, A12) |
| Krank, verletzt | Pausen mit Rückkehr | Score steigt nicht in der Pause |
| Tests und Wettkämpfe | Schwimm-, Lauf-, Radtests, Rennen | Schwellen, Score-Sprünge, Prognose-Sprünge |
| Ziele | neues Ziel, Ziel ändern | Plan passt, keine fremden Ziele |
| Coach | Fragen aus 8 typischen Fragen, Bewertung erledigter Einheiten | kein kaputter Text, Zahlen über `checkValueClaims` (Korrekturen gezählt), Pull Buoy richtig |
| Belastung | jede eingetragene Einheit | unabhängige Gegenprobe `tests/helpers/ref-load.ts` (L2) |
| Mitteilungen | jeden Tag wie der Server (höchstens 3) | Text-Prüfer, kein gleicher Text in 7 Tagen, nichts Ausgelassenes |
| Scores, Prognose | jeden Tag | gültig, keine Sprünge ohne Grund; alle 4 Wochen Prognose-Prüfer `progIssues` (A56: Format, Basis je Sportart, keine Widersprüche, Texte) |
| Detail-Blatt (A56) | alle 4 Wochen: Score-Verlauf 6 Monate (`scoreHistory`), Kennzahlen 3 M, Markierungen mit dem angepassten Plan | Verlauf endet beim Score von heute, min ≤ Ø ≤ max, „aktuell“ = Score; jeder erledigte Test/Wettkampf ist markiert, keine Pause an einem Trainingstag |
| Schwimmen je Lage (A56) | Uhr-Schwimmeinheiten mit Kraul und Brust (etwa jede dritte, ohne Zufallszahl) | Lagen-Blöcke = Kraul und Brust, jedes Lagen-Feld besteht die Eingabe-Prüfung, Pace je Lage = Wahrheit, Coach-Bewertung nennt beide, Coach-Kontext hat Werte je Lage (`sim36.ts`); Schutz: wer oft mit Uhr schwimmt, muss Lagen-Einheiten haben. Lauf 20.12.: S36-v27 4 von 10 Uhr-Schwimmeinheiten mit zwei Lagen, 0 Befunde |
| Anzeige | alle 8 Wochen + letzter Tag: Heute, Plan, Einheit, Fortschritt (mit Trends), Coach in WebKit | Überlauf, Quetschen, Überdecken, Zahlenbereich umgebrochen (A11), BAD_TEXT, Fachwörter und unklare Kennzahlen (W10) |

## Noch nicht abgedeckt (eigene Tests vorhanden)

| Bereich | Wo stattdessen geprüft |
|---|---|
| Sync zwischen Geräten und Tabs | `auftrag29-sync.spec.ts`, `server/test` |
| Verbindungen (intervals.icu, Kurzbefehl, Oura) | `server/test/connect.test.ts` |
| Kraft-Einheiten mit Übungen von Hand | `auftrag36-ablaeufe.spec.ts`, Simulation nur „wie geplant“ |
| Cardiofitness/Cardio-Erholung über den Kurzbefehl | `auftrag54-cardio.test.ts` |
| Design-Entwürfe A/B/C | `auftrag54-design.spec.ts` |

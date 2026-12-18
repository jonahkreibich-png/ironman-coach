# Fehlerarten und Prüfer

Regel (CLAUDE.md, Auftrag 51): Jeder gefundene Fehler bekommt eine **Fehlerart** und, wo möglich, einen **automatischen Prüfer**, der die ganze Art in der App sucht – nicht nur einen Einzeltest. Neue Funde: Zeile ergänzen.

Alle Prüfer laufen im vollen Pflichtlauf (`node scripts/pflichtlauf.mjs`, steckt in `node scripts/veroeffentlichen.mjs`). Ausnahme: Mutationstests (`node scripts/mutation.mjs`, einmal pro Auftrag bzw. nachts).

## Eingabe (Feld-Prüfer)

Prüfer: `tests/e2e/auftrag51-feldpruefer.spec.ts` (Bausteine `tests/e2e/pruefer.ts`). Findet alle Eingabefelder selbst: alle Bildschirme aus `web/src/main.ts`, dazu die Fenster zum Eintragen. In WebKit (iPhone) und Chromium (Android).

| Art | Was schiefgeht | Prüfer prüft | Beispiel |
|---|---|---|---|
| F1 Tastatur passt nicht | Erlaubter Wert lässt sich mit der Bildschirmtastatur nicht tippen | je Feld: Tastatur (inputmode/type) gegen erlaubte Werte; Minus → ±-Knopf, Kommazahl → Komma, Zeit → Ziffern genügen | Temperatur −3 °C auf dem iPhone (A51); Doppelpunkt bei Zeiten (A39); Pause „15,12“ (A51) |
| F2 Zahlenfeld ohne Grenzen | Feld nimmt jeden Wert, Tastatur kann nicht passend gewählt werden | jedes Zahlenfeld trägt Grenzen aus `shared/validate.ts` (`data-lo`/`data-hi`) | 21 Felder in Profil, Zonen, Ausrüstung, Essen, Satz/Wiederholung (A51) |
| F3 Wert geht verloren oder ändert sich still | Gültige Eingabe ist nach dem Neuladen weg oder anders | echte Eingabe, Neuladen, gleicher Wert; deutsche Schreibweise (Komma) | Wettkampf-Temperatur 10,4 → 10 (A51) |
| F4 Ungültig ohne Meldung | Falscher Wert wird still gespeichert oder steht unmarkiert da | leer, Grenzen, knapp außerhalb, negativ, Komma/Punkt, sehr groß, Buchstaben, Leerzeichen, Einfügen → Meldung bzw. rote Markierung | Satz-/Wiederholungsfelder: Fehlermarkierung war unsichtbar (A51) |
| F5 Unsinn im Datumsfeld | Ein Datumsfeld enthält eingetippten Unsinn (Browser ohne Datumswähler) und ein Bereich stürzt ab | jedes Datumsfeld an allen Orten mit „999999“ → Meldung, kein kaputter Bereich (Feld-Prüfer, WebKit); Abhilfe an einer Stelle in `web/src/main.ts` | Essen-Datum „999999“ → „Bereich konnte nicht geladen werden“ (A51, Zufalls-Tester) |

## Anzeige (Anzeige-Prüfer)

Regel für Texte an einer Stelle: `tests/helpers/anzeige-regeln.ts` (`badText`) – für Bildschirme, Simulationstage und Coach-Texte.

| Art | Was schiefgeht | Prüfer | Beispiel |
|---|---|---|---|
| A1 Platzhalter-Rest | „undefined“, „NaN“, „null“, „Infinity“, „[object Object]“ | `auftrag51-anzeige.spec.ts` (alle Bildschirme, iPhone SE und groß, hell/dunkel), `auftrag51-anzeige.test.ts` (Simulationstage), Zufalls-Tester | – |
| A2 leere Einheit | Zahl fehlt vor der Einheit („ min“, „Ø W“) | wie A1 | – |
| A3 unmöglicher Wert | negative Dauer, Puls 0, „0 min“ als Dauer | wie A1 | – |
| A4 Text abgeschnitten / gequetscht | Text ragt heraus, bricht nach jedem Buchstaben um | `layout.spec.ts`, `auftrag29-ueberlauf.spec.ts`, `squeezedText`/`narrowText` (helpers.ts), `auftrag51-anzeige.spec.ts` | gequetschter Text in Karten (A46/A47) |
| A5 überlappend / außerhalb | Elemente liegen übereinander oder außerhalb des Bildschirms | `auftrag51-anzeige.spec.ts` (Überlappung von Knöpfen, Feldern, Überschriften) | – |
| A6 Kontrast zu schwach | Schrift oder Symbol schlecht lesbar (WCAG AA) | `auftrag35-kontrast.spec.ts` (gemessen, inkl. ausgewählter Zustände), `contrast26.test.ts` (Farben) | Haken auf ausgewählten Chips (A35) |
| D1 Schrift zu klein | sichtbarer Text unter 11 px (A52: „VON 100“ im Bereit-Ring mit 9 px) | `auftrag52-design.spec.ts`: 6 Hauptbildschirme (aufgeklappt), iPhone SE und 15 Pro, hell und dunkel; Gegenprobe | Bereit-Ring |
| D2 leeres Symbol | Symbol ohne Stil hat 0 px Breite und lässt nur eine Lücke (A52: Sport-Symbol im Kopf der Einheit, Datum eingerückt) | wie D1 | Kopf der Einheit |
| D3 Aufklappen uneinheitlich | Aufklapp-Zeile ohne Pfeil, weil ein eigenes `<details>` statt `more()` gebaut wurde | wie D1 | „Details“ im Scores-Fenster |

| A7 verzerrter Punkt | ein runder Punkt in einer gestreckten Grafik wird zum Oval (A53: Endpunkt der Mini-Linie 7×6 px, weil die ganze Linie in die Breite gezogen wird) | `distorted` in `pruefer.ts`, läuft im Anzeige-Prüfer (alle Bildschirme, altes und neues Design); Gegenprobe mit dem alten Punkt rot | Mini-Linie unter Fortschritt |

## Ausgelassenes und Rückfragen (Auftrag 53)

| Art | Was schiefgeht | Prüfer (ganze Art) | Beispiel |
|---|---|---|---|
| U1 Ausgelassenes gilt weiter als geplant | jede Stelle filterte selbst; Mitteilung, Coach, Chat, Wetter oder Wochen-Zähler nannten eine ausgelassene Einheit noch als anstehend | eine Funktion (`plannedSessions`/`openSessions` in `shared/core.ts`) für alle Stellen; `auftrag53-ausgelassen.test.ts`: 12 Nutzer × 21 Tage, Auslassen zu verschiedenen Zeiten, alle Mitteilungen, Morgen-Nachricht, Chat, Wochen-Zähler; Gegenprobe mit altem Code 13/14 rot; `auftrag53.spec.ts` im Browser | „Heute: Kraft 30 min“ morgens nach dem Auslassen am Vorabend |
| U2 Frage passt nicht zu den Knöpfen | der Fragetext nennt Wege, die es als Knopf nicht gibt | Text aus den angebotenen Knöpfen gebaut (`askLine`); `auftrag53-wiederholt.test.ts` prüft für alle Fragen: jedes Wort im Fragetext hat einen Knopf | „Verschieben, kürzer oder streichen?“ bei einer langen Ausfahrt ohne „Kürzer“ |

## Verständlichkeit (Auftrag 53)

| Art | Was schiefgeht | Prüfer (ganze Art) | Beispiel |
|---|---|---|---|
| W1 Fachwort ohne Erklärung | Abkürzung oder Fachwort (CTL, ATL, TSB, HFV, RPE, VDOT, CSS, FTP, Sweet Spot, Over-Unders, Entkopplung …) steht ohne einfaches Wort, Klammer-Erklärung oder Lexikon-Link | eine Liste und Regel in `shared/plainwords.ts`; Bildschirme: `jargon` im Anzeige-Prüfer (alle Bildschirme und Eintrage-Fenster, altes und neues Design); Texte: `auftrag46-texte.test.ts` „Fachwörter erklärt (W1)“ (Coach, Titel, Anleitung, Mitteilungen von 12 Test-Personen), Gegenprobe ohne Umschreibung 6 rot | „CTL 51 · ATL 38 · TSB +13“ unter „Weitere Werte“; „Rad-Intervalle 3×10 min Sweet Spot“ |
| W2 Widerspruch zwischen Bildschirmen | dieselbe Größe zählt an zwei Stellen verschieden | `auftrag53-widerspruch.test.ts`: Plan-Kopf, Wochenrückblick/Chat/Mitteilung und Tagesliste zählen für 40 Nutzer × 4 Tage mit zufällig erledigt/ausgelassen/gestrichen/extra gleich; Gegenprobe mit dem alten Zähler rot | „3 von 6 geschafft“ im Rückblick, „3/5“ im Plan-Kopf (Ausgelassenes mitgezählt) |
| W3 Text an keinem Prüfer vorbei | Die Erklärung oben im Plan lief nie durch den Text-Prüfer: „Grundlage bis 7.3..“ (doppelter Punkt) und „Rad 3× (Rad trainiert …)“ (Wort doppelt) fielen nicht auf | `auftrag46-texte.test.ts` „Erklärung des Plans“: alle Zeilen für 4 Personen × 8 Zielarten durch `textIssues`; Referenz `__golden__/auftrag53-referenz-erklaerung.txt` |
| W4 Einfaches Wort nur an einer Stelle | Dieselbe Einheit hieß in der Zeile „Rad-Intervalle 2×12 min zügig“, im Blatt darunter „Geplant: … Sweet Spot“; nach „anders gemacht“ stand auch in der Zeile wieder „Sweet Spot“. Die Umschreibung saß nur in `shortTitle`, nicht in `plannedLine` und nicht im Titel des Gemachten | `plannedLine` (shared/results.ts) und `sessionTitle` (Gemachtes) nutzen `plainWords(…, 'title')`; Anzeige-Prüfer: Testdaten mit einer „anders gemachten“ Over-Unders-Einheit, Fachwort-Prüfer auf allen Bildschirmen und im Ort „Einheit anders gemacht“ | Pflichtlauf 3.44.0: `auftrag29-felder` und `auftrag38` erwarteten noch „Sweet Spot“ |
| W5 Kurzfassung macht Verschiedenes gleich | Veröffentlichung 3.44.0 (18.12.): die Kurzzeile einer Einheit (`shortPlan`) machte aus zwei verschiedenen Technik-Serien zweimal „4×50 m Technik-Übungen“, aus einer Pyramide zweimal „100 m Kraul zügig“, beim langen Lauf zweimal „5 min locker“, und beim Wettkampf eines Schwimm-Ziels „0 m · undefined m Kraul“. Der Browser-Prüfer fand es nur an einem Tag bei einem Nutzer | `shortPlan` zählt gleiche Serien zusammen, schreibt Pyramiden als „100-200-300-200-100 m“, nimmt die Notiz lockerer Stücke, zeigt bei Wettkampf/Teamsport keine Serien; `auftrag46-texte.test.ts` „Kurzzeile jeder Einheit“: alle Personen × 8 Zielarten × alle Wochen (3970 Einheiten) durch Text- und Wiederholungs-Prüfer |

## Plan und Ziele (Auftrag 52)

| Art | Was schiefgeht | Prüfer (ganze Art) | Beispiel |
|---|---|---|---|
| E1 Pace statt Zeit | ein Testwert wird als Pace eingetragen, wo die Zeit gemeint ist (oder umgekehrt), und rechnet falsch weiter | `auftrag52-testwerte.test.ts`: jedes Zeit-, Pace- und Hauptfeld aller Tests mit Grenzen; Wert neben Uhr-Runde oder über 20 % neben den eigenen Werten → erst fragen, unmögliche Werte nie übernehmen | Nutzer 1: „Zeit 200 m Brust“ 2:31 → Brust-Tempo 1:16/100 m |
| E2 offenes Teil mit Soll | „so weit wie möglich“ bekam Soll-Meter, die Summe tat genau | `auftrag52-testwerte.test.ts` (Teil 1b): alle Tests, offene Teile ohne Soll, Summe „ca.“ | Kraul-Check |
| P3 Teil des Ablaufs doppelt | „Hauptteil 22,4 min“ stand zusätzlich unter den Intervallen | `auftrag52-ablauf.test.ts` (`mainDuplicate`): viele Einheiten × Datenquellen (Runden, Auto-Runden, von Hand) | Nutzer 1, 3 × 1 km |
| P4 Widerspruch in den Angaben | Fragebogen, Profil, Wochenaufbau und Schwerpunkt sagen Verschiedenes; der Plan nimmt still eines davon | `auftrag52-angaben.test.ts` + `auftrag52-angaben.spec.ts` (`profileDoubts`): Frage mit Vorschau, „Passt so“ hält | Nutzer 1: Rennrad fehlt im Profil, Rad 3× / 2× / 3×, Kraul 25 m gegen gemessen 100 m |
| P5 Distanz mit älterer Rechnung gespeichert | eine Rechnung ändert sich (hier: Halbmarathon-Tempo aus der Zieldistanz statt aus Zone 3); gespeicherte kommende Einheiten behalten die alte Distanz, die Bausteine ergeben eine andere | Start-Test mit echten Daten (Plan-Check, wie der Server nach seinem nächsten Lauf ausliefert) + `auftrag52-formelstand.test.ts` (`staleNumbers`): viele Lauf- und Radeinheiten, auch fest eingeplante und Anpassungen; Vergangenes, Erledigtes und Eigenes bleibt | Nutzer 1: 6 Läufe Feb.–Apr. 2027, 8,9 statt 9,1 km (Start-Test vor 3.43.0) |
| P6 Kürzung schaukelt sich auf | zwei Kürzungen (Gesamtumfang, dann Laufumfang) kürzen dieselbe Woche nacheinander; die zu kleine Woche ist der Bezug der nächsten, der Plan schrumpft Woche für Woche | `auftrag53-vorschlaege.test.ts` (AN): kein Plan aller Testnutzer sinkt nach einem B-Rennen um mehr als 15 %; eine Stelle für „lässt sich kürzen“ (`scalable` in `enforceVolume`) | ab 60, Radmarathon (B) vor Langdistanz: 4,9 h → 2,7 h pro Woche, lange Ausfahrt 90 → 35 min (Auftrag 53) |
| P7 Regel streicht Gewolltes mit falschem Grund | „Tag vor dem Qualitätslauf“ strich den fest eingeplanten Koppellauf bzw. die Generalprobe vor dem Triathlon; der Grund hieß „vor dem Laufziel“ | Ziel-Abdeckung `brick` (jetzt 100 %, war 97 %) in `auftrag52-zielabdeckung.test.ts` + AN-Test | fester Wochenaufbau, olympische Distanz (B) |
| G1 Ziel nicht abgedeckt | der Plan trainiert am nächsten A/B-Ziel vorbei (Laufziel mit wenig Lauf-Qualität, zu langes oder fehlendes Tapering) | `auftrag52-zielabdeckung.test.ts` (`COVER_RULES`, 82 Pläne: Testnutzer × Zielarten × A/B), Untergrenzen je Regel | Nutzer 1: HM-Ziel, Lauf-Qualität erst ab festem Datum |
| G2 Regel ohne Prüfer oder am Nutzer vorbei | eine Regel steht im Wissen, wird aber nicht geprüft, oder gilt für Nutzer, für die sie nicht passt | `auftrag52-regeln.test.ts`: jede Regel mit Prüfer, „gilt nur, wenn“, Passt-Prüfer (Spur der Regel nur, wo sie gilt), Gegenprobe | Koppellauf vor einem reinen Laufziel |
| G3 Vorschlag kehrt zurück | nach „Übernehmen“ kam die Ziel-Karte gleich wieder, weil eine Variante nichts behob | `auftrag52-zielabdeckung.test.ts` („nach dem Übernehmen jeder Variante kein neuer Vorschlag“), `auftrag52-zielplan.spec.ts` | 3. Lauf ohne Nutzen |
| G4 Prüfung meldet Unbehebbares | die Prüfung meldet einen Fehler, den die Korrektur nicht beheben kann (Tagesgrenze aus dem Profil nicht bekannt) | Prüfung und Korrektur nutzen dieselbe Funktion (`longShareEasy` mit `dayCapOn`); Langzeit-Tests (`auftrag19/20-gross`, `longterm21`) | u18 mit 45 min am Donnerstag |
| G5 Korrekturen widersprechen sich | zwei Korrekturen drehen dieselbe Einheit hin und her (Lauf-Qualität ↔ ruhige Rennwoche) | Regel-Tabelle (alle Regeln zugleich auf denselben Plänen), Sperrfenster 6 Tage vor A/B an allen drei Stellen | Lauf 6 Tage vor dem Rennen |
| G6 doppelte Logik zeigt anderes als der Plan | die Tapering-Anzeige rechnete eigene Längen, der Plan andere | `prognosis-race.test.ts`: Anzeige nutzt `taperDays` aus dem Plan; C-Rennen ohne Tapering | Wettkampf-Seite |
| G7 Wort doppelt | „etwa ca. 1:52“ aus zwei Stellen zusammengesetzt | `textIssues` in `auftrag23.test.ts` (Prognose-Texte aller Testnutzer) | Prognose-Kopfzeile |
| G8 veralteter Schwerpunkt-Text | Wochen-Schwerpunkt nennt einen alten Stand („Kraul aktuell 25 m“) | P4-Prüfer (`focus`), Text-Prüfer in `auftrag46-texte.test.ts` | Nutzer 1 |

## Ablauf (Zufalls-Tester)

Prüfer: `tests/e2e/auftrag51-zufall.spec.ts` – tippt, wischt, trägt ein, öffnet und schließt zufällig (feste Zeit, WebKit, 5 Testnutzer, nur lokal). Jeder Fund wird mit Startwert und Schritten in `tests/e2e/zufall-faelle.json` gespeichert und läuft danach als fester Test.

| Art | Was schiefgeht |
|---|---|
| Z1 Absturz | Fehler im Programm (pageerror) |
| Z2 Konsolen-Fehler | Fehlermeldung in der Konsole |
| Z3 leere Seite / Bereich nicht geladen | `#app` leer oder „konnte nicht geladen werden“ |
| Z4 kaputter Text | wie A1–A3 nach einer Aktion |
| Z5 App hängt | ein Schritt samt Prüfung dauert über 45 s (Wächter im Zufalls-Tester) |

## Test-Umgebung

| Art | Was schiefgeht | Prüfer / Abhilfe |
|---|---|---|
| T1 Test hängt an „Seite verlassen?“ | Wechsel der Seite, während die App noch speichert → Fenster „Seite verlassen?“; abgelehnt bleibt WebKit bis zum Zeitlimit stehen (50–110 s, unter Last häufiger) | `storage-harness.ts` bestätigt es in WebKit (in Chromium bricht Bestätigen den Seitenaufruf ab) (Auftrag 51) |
| T2 Fehlalarm durch zu frühes Prüfen | Prüfung, bevor die App fertig gestartet ist (`data-app-state="loading"`) | Zufalls-Tester wartet auf „ready“/„error“ |
| T3 Fehlalarm durch Feld-Beschriftung | „Minuten“ über einem Eingabefeld gilt nicht als leere Einheit | `screenText` in `pruefer.ts` lässt Beschriftungen weg |
| T4 fester Test-Server-Port | Test ruft `localhost:4180` direkt auf, im Pflichtlauf hat jeder Teil einen eigenen Port → „Verbindung abgelehnt“ | `BASE` aus `push-helpers.ts` (PW_PORT); Prüfung im Unit-Test `auftrag51-pflicht.test.ts`: keine Browser-Test-Datei nennt 4180 |
| T5 zu viele Browser gleichzeitig | 10 Browser auf 16 GB Speicher: Seiten laden nicht, Hunderte Zeitüberschreitungen | Pflichtlauf wählt die Zahl der Browser nach Speicher (je Teil etwa 2,6 GB; 16 GB → 4 Chromium + 2 WebKit, gemessen) |
| T6 Prüfer-Fehlalarm bei Netz und Neuladen | WebKit meldet abgefangene Server-Abfragen als Seitenfehler („/api/… due to access control checks“); Prüfer urteilte während eines Neuladens (Abmelden) | Zufalls-Tester: Seitenfehler zu /api/ zählen nicht, echte unbehandelte Fehler meldet die Seite selbst (unhandledrejection); bei „lädt“ erst auf den Start warten; Selbsttest im Zufalls-Tester |
| T8 fremde Last während des Pflichtlaufs | Release-Lauf 3.41.0 (12.12.): 81 Browser-Tests rot, fast alle „page.goto/reload Zeitüberschreitung“, weil nebenher alle Logik-Tests in einem zweiten Arbeitsordner liefen. Zweiter Lauf ohne eigenen Nebenlauf: 73 rot, gehäuft in den ersten 35 min in allen Teilen (Lastspitze anderer Programme), allein alle grün | `scripts/pflichtlauf.mjs` bricht beim Start ab, wenn schon ein anderer Vitest- oder Playwright-Lauf arbeitet (`otherRuns`); misst die Last mit (`loadWatch`, im Ergebnis „Last: …“); Fehlschläge bis 300 werden allein nachgeprüft (vorher 60), ein echter Fehler bleibt dort rot. Release-Lauf 3.42.0 (13.12.): Logik-Stufe 3× langsamer, ein langer Logik-Test über seiner Zeitgrenze (allein 25 s) und 3 Melde-Zeitüberschreitungen von Vitest → auch rote Logik-Dateien (bis 10) werden allein nachgeprüft, wenn alle sonstigen Fehler reine Melde-Zeitüberschreitungen sind (`vitestFailures`). Tests in `auftrag51-pflicht.test.ts` |
| T7 Test mit echter Nebenwirkung | Logik-Test ruft publishRelease mit ersetzten Schritten auf, die Funktion führte Git und das Aufräumen der Sicherungen aber selbst aus → Marke „veroeffentlicht“ verschoben, Sicherungen komprimiert | alles mit Wirkung nach außen als Schritt in execute; Prüfung in `auftrag51-pflicht.test.ts`: publishRelease ruft nichts selbst auf |
| T9 mehrere Arbeiter an einem Test-Server | Nachprüfung im Release-Lauf 3.41.0 mit 3 Arbeitern an einem Server: Meldungen beim Betreiber, Abgleich und KI-Test rot, allein grün (Tests mit Server-Zustand stören sich) | Nachprüfung in 3 Teilen mit eigenem Server und je einem Arbeiter; Prüfer in `auftrag51-pflicht.test.ts`: kein `--workers` über 1 in Pflichtlauf und großem Test, jeder Teil eigener Port |
| T10 Befund beim Abbruch des Laufs | Pflichtlauf gestoppt (13.12.): der Zufalls-Tester speicherte 2 Abläufe („Start fehlgeschlagen“, „reagiert nicht“), weil der Test-Server schon weg war; beide danach grün | Zufalls-Tester speichert nur, wenn der Test-Server noch antwortet (sonst übersprungen); Prüfer in `auftrag51-pflicht.test.ts` |
| T11 Schnelllauf ohne betroffenen Browser-Test | Release-Lauf 3.42.0 (13.12.): Kopfzeile der Chat-Antwort geändert (S5, „Heute, Mi 14.10. – Woche 4, …“), `auftrag7.spec.ts` erwartete noch „Heute (“. Der Schnelllauf wählt Browser-Tests nach Dateinamen; der Test nennt `explain.ts` nicht und lief erst im vollen Lauf | `changedSpecs` in `scripts/pflichtlauf.mjs`: Änderung an `shared/coach/` oder `shared/texttidy.ts` nimmt alle Browser-Tests mit, die Coach-Nachrichten lesen (23 Dateien). Test in `auftrag51-pflicht.test.ts`; der Test prüft jetzt Kopfzeile und nummerierte Schritte mit Zahlen |
| T12 Cloudflare-Upload ohne Abschluss | Release-Lauf 3.43.0 (14.12.): Pages meldete „couldn’t ascertain the final status“; die neue Bereitstellung lieferte 404, die Test-App weiter den alten Stand | `verifyDeployment` in `veroeffentlichen.mjs` vergleicht Startseite, JavaScript und Service Worker mit dem lokalen Build und hält an (echte App blieb unberührt); Abhilfe: Veröffentlichung neu starten |
| T13 Test-Server stürzt bei abgebrochener Anfrage ab | Release-Lauf 3.43.0 (14.12.): ein Browser brach einen Upload ab (ECONNRESET „aborted“), der unbehandelte Fehler beendete `test-server.mjs`; danach 4 Tests „Could not connect to server“ | `tests/unit/testserver-abbruch.test.ts`: Abbruch mitten im Senden an allen lesenden Wegen (Sync, Setup, Push, Schalter), Server muss weiter antworten; im alten Stand rot |
| T14 Seitenwechsel mitten im Speichern | Release-Lauf 3.43.0: 42 Browser-Tests scheiterten zuerst und liefen allein durch (meist in 0–3 s); 29 davon hingen in `page.goto`/`page.reload`, weil die App noch speicherte und „Seite verlassen?“ fragte (unter Last dauert Speichern länger). Dazu startete die App in WebKit unter Last langsamer als die 5 s, die Tests auf „#app gefüllt“ warteten | `storage-harness.ts` wartet vor jedem Seitenwechsel, bis nicht mehr gespeichert wird (beide Browser); `expect`-Wartezeit 10 s (`playwright.config.ts`). Messung unter Last vorher/nachher in ERGEBNIS.md |
| T15 Start unter CPU-Last | in WebKit dauerte der App-Start unter Last (Logik-Tests und mehrere Browser gleichzeitig) über 10 s; „#app leer“ scheiterte nach 10 s. Ohne Last startet jede Ansicht in unter 0,5 s | Test-Hilfe `storage-harness.ts` wartet nach jedem Seitenaufruf bis 30 s auf den fertigen Start (Fehler beim Start bleiben sichtbar; `noStartWait` für Tests, die den Ladezustand selbst prüfen). Gemessen: WebKit-Layout mit Fremdlast vorher 8 von 55 rot, nachher 66 von 66 grün | Auftrag 53, Lauf e2e2/e2e3 |
| T16 Toter Code und gleichwertige Änderungen | Mutationstest Auftrag 53: `keyRun` in plangen.ts wurde nirgends aufgerufen, seine Fehler konnte kein Test finden; dazu Änderungen, die nachweislich nichts ändern (z. B. `num()`-Hilfen, stetige Grenzen). Beides drückte die Quote, ohne dass ein Fehler unentdeckt blieb | `deadFunctions` in `scripts/mutation.mjs` meldet nie aufgerufene Funktionen je geprüfter Datei; Liste `EQUIV` (eng gefasst, mit Grund) zählt gleichwertige Änderungen nicht mit |
| T17 Abfangen aufgehoben, während es noch wartet | Pflichtlauf 3.44.0: `auftrag33-abgleich` verzögerte den Abgleich im Test (setTimeout) und hob das Abfangen mit `page.unroute` auf, während ein Abgleich noch wartete → unter Last „Route is already handled“; dazu brach der Test-Server einmal eine reine Lese-Anfrage ab (ECONNRESET). Allein 6 von 6 grün | `auftrag51-pflicht.test.ts` „Abfangen mit Verzögerung (T17)“: keine Browser-Test-Datei mit verzögertem Abfangen nutzt `page.unroute` (sondern `unrouteAll({ behavior: 'wait' })`), mit Gegenprobe; Lese-Anfrage einmal wiederholt |
| T18 Befund ohne Ursache | Der Zufalls-Tester meldete dreimal „Start fehlgeschlagen (render)“ (Fälle 10, 12, 15), immer unter Last, allein grün – die Meldung der App fehlte, die Ursache blieb offen | Zufalls-Tester liest bei Startfehlern die letzte Start-Meldung aus dem Fehlerprotokoll der App (`ec_errors`) und schreibt sie in den Befund |
| T19 Teil ohne Ergebnis zählt als bestanden | Veröffentlichung 3.44.0 (18.12.): Browser-Teil chromium-2 brach nach 5 s ab (EPERM im gemeinsamen Zwischenspeicher von Playwright, alle Teile starteten gleichzeitig). Die Ergebnisdatei hatte 0 Tests und 1 Ladefehler; die Auswertung zählte nur gescheiterte Tests und wäre ohne diese 164 Tests grün geworden. Veröffentlichung vor Sicherung und Upload angehalten | Pflichtlauf: eigener Zwischenspeicher je Teil (`PWTEST_CACHE_DIR`), Teil mit Ladefehler läuft einmal neu, bleibt er, ist der Lauf rot (`summary.browser.ladefehler`); `auftrag51-pflicht.test.ts` „Teil ohne Ergebnis (T19)“ |
| T20 Übersprungen erst im Test | Veröffentlichung 3.44.0: der Knopf-Test soll nur in Chromium laufen, übersprang sich in WebKit aber erst im Test (`test.skip(browserName …)`). Vorher startete der Rahmen eine Seite – unter Last über 30 s, rot. In der Nachprüfung korrekt übersprungen, also nie „bestanden“ → Lauf rot. Gleiches Muster in 10 Dateien | Browser-Auswahl als Markierung (`{ tag: '@nur-chromium' }` bzw. `@nur-webkit`), die Projekte filtern sie (`grepInvert` in playwright.config.ts und playwright.gross.config.ts): solche Tests starten gar nicht erst. `auftrag51-pflicht.test.ts` „Browser-Auswahl über Markierung (T20)“: kein `test.skip(browserName …)` mehr, mit Gegenprobe |

## Rechnen (Test-Prüfer)

Prüfer: `scripts/mutation.mjs` – baut in Plan, Ablauf, Zuordnung, Scores, Prognose, Zwei-von-drei und Felder je einen kleinen Fehler ein (Vergleich, Rechenzeichen, Zahl, und/oder …) und prüft, ob die Tests ihn finden. Überlebende Fehler = schwache Stelle → Test ergänzen. Ergebnis in ERGEBNIS.md.

| Art | Was schiefgeht |
|---|---|
| M1 Rechenfehler unbemerkt | eine Änderung an der Rechnung lässt alle Tests grün |
| K1 Code im Kommentar verschluckt | ein `//` mitten in der Zeile schaltet den Rest ab; die Typprüfung merkt nichts, wenn die Felder optional sind (A51: `paceCtx` ohne Schwimm-Grundlage, „drinnen“ und Rad-Name). Prüfer: `tests/unit/auftrag51-kommentare.test.ts` (ganzer Code: kein Spread, Aufruf mit Komma oder „Feld: Wert,“ hinter `//`) |
| K2 Logik hängt am Wortlaut | Reihenfolge der Bewertungs-Punkte erkannte „Dauer unter Plan“ am Text („Nur 32 von 45 min“); nach der neuen Formulierung „13 min kürzer als geplant“ rutschte sie nach vorn und verdrängte „1000 m von geplant 1800 m“. Prüfer: Vergleichslauf mit Kopien der echten Daten (fand es vor dem Release), Test in `auftrag47.test.ts`; Punkte werden beim Erzeugen markiert (`pushLate`), nicht am Wortlaut erkannt |
| V1 Vergleich zu grob erklärt | eine Erklärung im Vergleichslauf deckt alle Änderungen eines Werts, obwohl nur ein Wort gewollt war. Prüfer: Erklärung mit `ersetze` (genaue Ersetzung, sonst ungeklärt), ganzer Text im Vergleich; Test in `auftrag50-vergleichslauf.test.ts` |

## Coach-Texte (Auftrag 51, Prüfung der echten Nachrichten)

Prüfer für alle Arten: `scripts/coach-pruefung.ts` auf einer Kopie der echten Daten (nur lesen; Test `server/test/coachpruefung.test.ts`) und derselbe Weg für 12 simulierte Nutzer in `tests/unit/auftrag46-texte.test.ts` („Text-Prüfer“, läuft in jedem Pflichtlauf).

| Art | Was schiefgeht | Prüfer |
|---|---|---|
| C2 Prüfer verfälscht den Text | der Zahlen-Prüfer hält einen Unterschied oder Schwellenwert für einen Messwert: „Ruhepuls 10 Schläge höher als normal“ wurde „67 Schläge höher“, „Schwellen-Pace 5:29/km“ wurde gestrichen | erzeugte Texte dürfen sich durch `verifyCoachText` nicht ändern (alle Nachrichten der simulierten Nutzer); Fälle in `auftrag29.test.ts` |
| C3 Zahl oder Titel doppelt auf der Karte | Titel „Langer Lauf 70 min“, Text „70 min … 70 von 70 min“; „Etappenziel erreicht“ in Titel und Text; „Guten Morgen“ als Titel und Gruß | `textIssues` mit `card` zählt den Titel mit; Bewertungen mit Kartentitel (`cardTitle`, dieselbe Funktion wie die App); Gegenprobe mit den alten Texten |
| C4 Hinweis wiederholt Unverändertes | „Schwimmen an dein Tempo angepasst“ zweimal in 4 Tagen mit gleichem Text, obwohl sich nur ein anderer Wert geändert hatte | kein gleicher Text in 7 Tagen (Hinweise, Bewertungen, Wochen, Warnungen; nicht das tägliche Briefing); `swimRateNotice` nennt nur Geändertes |
| C5 Kernaussage zu lang | Morgen-Nachricht an Ruhetagen mit 4 Sätzen („Heute ist kein Training geplant. Genieß den Ruhetag.“) | `leadSentences` in `shared/texttidy.ts` (Gruß zählt nicht); Test „Kernaussage höchstens 3 Sätze“ in `auftrag34.test.ts` für 5 Test-Personen × 14 Tage, Gegenprobe mit dem alten Text rot |
| C6 Kürzen ändert den Sinn | Titel „Lange Ausfahrt 75 min (Gravelbike), mit Kadenz-Blöcken“ wurde „…, Kadenz-Blöcken“; in der Mitteilung „A, B, C“ statt „A und B“ – sah aus wie drei Einheiten | Text-Prüfer: kein Titel verliert „mit“ (alle Einheiten der simulierten Nutzer), Morgen-Mitteilung mit 2 Einheiten enthält „und“; Gegenprobe rot |
| C7 Chat-Antwort unvollständig | „Was steht heute an?“ endete bei Schwimmen mit „Einschwimmen:“ (nur die Überschrift der Anleitung); Kopfzeile „Woche 13 (Block 3, Woche 4)“ als Klammer in Klammer | Test „Chat-Antwort zum Tag“ in `auftrag46-texte.test.ts` (5 Test-Personen × 4 Fragen, mit Block); `coach-pruefung.ts` spielt die echten Chat-Fragen nach (`--fragen-tage`) |
| C8 Prüfer-Fehlalarm Zahl doppelt | „2:59/100 m“ (Pace-Einheit) und „3 × 100 m + 4 × 100 m“ im Namen der Einheit galten als doppelte Zahl | `textIssues`: „/100 m“ ist keine Zahl, im Titel zählt jede Zahl einmal; echte Wiederholung bleibt ein Befund (Test) |
| O1 Oura-Werte an die KI | Umformulieren (Routine-Modell) bekam Warnungen, Hinweise und Wochenrückblicke mit Oura-Werten; geschützt waren nur Briefing und Anpassung am Oura-Tag | `server/test/ai.test.ts` „Umformulieren“: alle Nachrichtenarten mit Oura-Daten, kein Aufruf; Gegenprobe mit der alten Regel rot |

## Frühere Fehler (Auftrag 31–50) und ihre Prüfer

| Fehler | Art | Prüfer (ganze Art) |
|---|---|---|
| Doppelpunkt-Eingabe: iPhone-Zahlentastatur hat keinen Doppelpunkt (A39) | F1 | Feld-Prüfer: jede Zeit braucht nur Ziffern (`autoColon`), alle Zeitfelder; `auftrag39-zeit.test.ts` |
| Gequetschter Text (A46/A47) | A4 | `squeezedText`/`narrowText` in `layout.spec.ts`, `auftrag29-ueberlauf.spec.ts` und Anzeige-Prüfer, alle Bildschirme |
| Schwacher Kontrast beim Haken (A35) | A6 | `auftrag35-kontrast.spec.ts`: jede sichtbare Schrift und jedes Symbol gegen den echten Hintergrund, ausgewählte Zustände inbegriffen |
| Doppelte Coach-Nachrichten (A41/A46) | C1 Wiederholung | `auftrag46-texte.test.ts` (Text-Prüfer `textIssues`, „nichts doppelt“), `auftrag43.test.ts` (Mitteilungs-Simulation: jede höchstens einmal, keine gleiche Botschaft an Folgetagen, `shared/repeatcheck.ts`), Coach-Labor |
| Rückwirkend geänderter Plan (A50) | P1 Vergangenheit geändert | `auftrag50-einfrieren.test.ts`: Hintergrund-Änderungen ändern nie heutige oder vergangene Einheiten, alle Sportarten; Vergleichslauf (`scripts/vergleichslauf.mjs`) mit allen echten Nutzern vor jedem Release |
| Falsche Uhr-Zuordnung (A50) | P2 Zuordnung | `auftrag50-uhrzuordnung.test.ts`, Vergleichslauf (jede Abweichung in der Zuordnung stoppt das Release), Mutationstests „Zuordnung“/„Ablauf“ |
| Mitteilungen bzw. Uhrzeit (A43/A46/A49) | N1 Zeit/Inhalt | `auftrag43.test.ts` mit `tests/helpers/push43-sim.ts`: 30 Testnutzer × 8 Wochen, Uhrzeit nur mit bekannter Trainingszeit, Ruhezeit, höchstens 3 pro Tag, kein gleicher Text in 7 Tagen |
| Getauschte Intervalle (A46) | P2 Zuordnung | `auftrag46.test.ts` (getauschte Sätze gelten als wie geplant, alle Sportarten), `auftrag46.spec.ts` |

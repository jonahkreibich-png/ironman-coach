# Auftrag 57: Intervalle nach Leistung, eine Schwelle, Pausen ersetzen, Coach, Design (23.12.)

**Stand:** Version 3.47.0 ist fertig und getestet (nur Logik für die echte App; Design „B neu“ bleibt in der Test-App). **3.47.0 ist live** (24.12. abends, 3. Versuch, geprüft, 10 Minuten ohne Startfehler). Die ersten zwei Versuche hielten vor der echten App an und fanden P13 und W11 (Tabelle unten).

## 1. Intervalle wachsen nach Leistung
- Jede Form hat einen eigenen Stand: Laufen Tempo, Schwelle, VO2max, Renntempo, langer Lauf mit Tempo; Rad Sweet Spot, Schwelle, VO2max, Renntempo; Schwimmen CSS, Technik, Ausdauer; Kraft je Übung (`shared/familystand.ts`).
- Der Stand kommt aus allen gemachten Einheiten, auch Extra-Einheiten und eigenen Formen (3 × 1 km statt 2 × 8 min). Neu planen setzt ihn nicht zurück.
- Steigern nur, wenn alles im Ziel lag und das Gefühl ≤ 7 war. Knapp: wiederholen. Nicht geschafft, krank, Ampel rot oder lange Pause: eine Stufe zurück, mit Grund.
- Immer nur eine Größe auf einmal. Schwelle Laufen 20–30 min und höchstens etwa 10 % der Laufwoche, VO2max 12–20 min.
- Vor der Einheit steht „Letztes Mal (…): … Heute: …“, danach „Nächstes Mal …“.
- Prüfer: Verlaufs-Test in `tests/unit/auftrag57.test.ts` mit tausenden zufälligen Verläufen: kein Rückschritt ohne Grund, höchstens 2 Wiederholungen, kein Sprung über eine Stufe, Neuplanung behält den Stand. Dazu die Langzeit-Simulation (`tests/helpers/sim36.ts`).

## 2. Hauptteil nicht gemacht
40 min locker statt 2 × 8 min zügig: „erledigt, aber locker“, ein Satz im Coach, die Form steigt nicht. Ohne Messwerte gibt es kein Urteil. Test: `tests/unit/auftrag57.test.ts` (A57-2).

## 3. Eine Schwelle pro Sportart
- Der Profil-Wert gilt überall: Plan, Zonen, Prognose, Scores, Coach. Er ändert sich höchstens einmal pro Woche und nur in kleinen Schritten. Die Herkunft steht dabei.
- **Nutzer 1, Laufen:** Schwelle **5:39/km**, „Trend aus deinen Einheiten“. Die harten Läufe zeigen etwa 5:22/km. Dazu steht: „Deine harten Läufe zeigen eine schnellere Schwelle, sie wird Woche für Woche angepasst.“
- **Weitere Sportarten:** Schwimmen Kraul 2:31/100 m (aus deinen Uhrdaten, 13.12.). Rad 28,0 km/h (von dir eingetragen).
- Prüfer: Prognose, Score-Teil und Coach-Kontext nennen nie zwei Schwellen (Fehlerart E8). Gegenprobe mit den Formeln von Daniels und Riegel für 5 km bis Marathon: Ein Halbmarathon ist langsamer als die Schwelle, ein 5 km schneller.
- Der Bereich ist enger: Je mehr Läufe es gibt, desto weniger zählt die Streuung (E9).

**Prognose Nutzer 1 (echte Daten, Kopie vom 22.12.):**
| Ziel | alt (3.46.0) | neu |
|---|---|---|
| Halbmarathon 4.4. | 1:54:26 (1:48:29–2:03:21), mittel; Schwelle 5:22/km „geschätzt aus Intervall-Lauf 21.12.“ | 2:00:18 (1:56:01–2:06:43), hoch; Schwelle 5:39/km |
| Olympisch | 2:58:07 | 2:58:49 |

Der Halbmarathon war am 22.12. 6 min langsamer, weil die Prognose jetzt dieselbe Schwelle nimmt wie dein Plan (5:39 statt 5:22). Wird die Schwelle über die Wochen schneller, wird auch die Prognose schneller.

**Stand 24.12. (Kopie von heute, Vergleichslauf):** Die App hat deine Lauf-Schwelle heute aus deinen Einheiten auf **5:21/km** nachgeführt (ein Wochen-Schritt). Damit rechnen alt und neu fast gleich: Halbmarathon 1:54:17 (alt) → **1:54:16** (neu), Olympisch 2:58:09 → 2:58:06.

## 4. Teampause (Winterpause 19.12.–31.1.)
Dein Team fällt Mo und Fr abends aus (bis 180 min pro Woche). Die App fragt „Winterpause: Plan anpassen?“ und zeigt eine Vorschau. Erst „Übernehmen“ ändert den Plan, danach geht „Rückgängig“. Ein Teil der Teamzeit wird ersetzt: lockere Ausfahrten an den frei gewordenen Abenden.

**Nutzer 1, Minuten pro Woche (echte Daten, Plan heute gegen neu geplant):**
| Woche ab | vorher | nachher | Ersatz |
|---|---|---|---|
| 28.12. | 442 | 446 | Fr Ausfahrt 30 min |
| 4.1. (Erholungswoche) | 272 | 285 | – |
| 11.1. | 424 | 485 | Fr Ausfahrt 50 min |
| 18.1. | 419 | 472 | Mo Ausfahrt 60 min |
| 25.1. | 482 | 582 | Fr Ausfahrt 55 min |

Prüfer: Fehlerart P11 für alle Pausen-Wochen (Winter/Sommer, Lauf-/Triathlon-Ziel, mit und ohne festen Wochenaufbau, mit und ohne „Laufen nie Fr“). Die Wochenzeit fällt nie ohne Ersatz, und lange Einheiten bleiben in ihren Regeln.

**Plan Nutzer 1 bis zum Halbmarathon 4.4. (Minuten pro Woche):**
| Woche ab | vorher | nachher | Unterschied |
|---|---|---|---|
| 1.2. | 473 | 511 | Do lockerer Lauf 65 statt 50 min |
| 8.2. | 704 | 714 | |
| 15.2. | 641 | 648 | Do 2 × 20 min Halbmarathon-Tempo statt 2 × 15 |
| 22.2. | 674 | 688 | |
| 1.3. | 480 | 498 | |
| 8.3. | 635 | 640 | |
| 15.3. | 646 | 644 | Do 2 × 20 statt 3 × 12 (eine Größe auf einmal) |
| 22.3. | 705 | 721 | |
| 29.3. | 479 | 490 | Taper |

Rechnung: `scratch/a57/weeks2.ts` mit einer Kopie deiner Daten (Datei liegt nur auf deinem PC).

## 5. Erledigt „von 43“
Bei einer erledigten Einheit steht in der Plan-Liste deine Dauer, dahinter klein und grau „von 43“, aber nur, wenn sie abweicht. Das gilt in beiden Designs. Test: `tests/e2e/auftrag57-design.spec.ts` („Plan-Zeile erledigt“, beide Designs, Chromium und WebKit).

## 6. Coach
- **Schmerz-Fall vom 19.12.:** mit dem Stand aus Auftrag 56 nachgespielt. Er wird zurückgenommen und bleibt als Test (`tests/unit/auftrag56-dialog.test.ts`).
- **Wochenrückblick:** Die Zahlen kommen aus einer Stelle. Es gilt: geplant = geschafft + ausgelassen + offen, für alle Kombinationen geprüft (C2).
- **Kraft:** einfacher Satz statt „Es fehlen: tatsächlich trainierter Kraftbereich“.
- **Schwimmen „Stufe 5“:** Für Stufe 6 brauchst du 2 × 200 m Kraul, im Plan gab es aber nur Stücke über 100 m. Die Stufe konnte so nie steigen. Jetzt gibt es ein ruhiges Versuchs-Stück zur nächsten Strecke.

## 7. Design „B neu“ (nur Test-App)
- Lagen sind aufklappbare Karten.
- Felder: 44 px hoch, Beschriftung oben, Einheit im Feld, zwei Spalten, fester Platz für Fehler. Dazu „+ Weitere Werte“ (aufklappbar), SWOLF mit Erklärung.
- Heute: 3 Kennzahlen, „Erledigt“ verschwindet nach dem Erledigen.
- Trend: Ø/Min/Max nur, wenn sie sich unterscheiden. Unter 3 Werten steht „Noch zu wenig Werte, nach dem nächsten Test mehr“. „von 100“ steht nur einmal.

Bilder (nur auf deinem PC, Demo-Daten): `docs/design/a57/vorher/` und `docs/design/a57/nachher/`, iPhone 15 Pro und SE, hell/dunkel. Ich habe jedes Bild selbst angesehen.
| Bildschirm (B neu) | sauber? | Beleg |
|---|---|---|
| Lagen als Karten (zu und offen) | ja | `docs/design/a57/nachher/lagen-se-hell.png`, `docs/design/a57/nachher/lagenzu-se-hell.png`, `tests/e2e/auftrag57-design.spec.ts` |
| Felder (44 px, Einheit im Feld, zwei Spalten) | ja, erst nach Fix (Auswahl „Beckenlänge“ sah in WebKit anders aus) | `docs/design/a57/nachher/felder-15pro-dunkel.png`, `tests/e2e/auftrag57-design.spec.ts` |
| Heute, erledigte Einheit | ja | `docs/design/a57/nachher/heute-se-hell.png`, `tests/e2e/auftrag57-design.spec.ts` |
| Plan-Zeile „45 min von 50“ | ja, erst nach Fix (in „Bisher“ sahen beide Zahlen gleich aus) | `docs/design/a57/nachher/plan-15pro-hell.png`, `tests/e2e/auftrag57-design.spec.ts` |
| Trend-Blatt mit wenigen Werten | ja | `docs/design/a57/nachher/trend-se-dunkel.png`, `tests/unit/auftrag57.test.ts` |
| Score-Blatt („von 100“ einmal) | ja | `docs/design/a57/nachher/score-se-hell.png`, `tests/e2e/auftrag57-design.spec.ts` |

## 8. Trainingsregeln
Neue und erweiterte Regeln mit Quellen in `docs/TRAININGSREGELN.md` und `shared/trainingknowledge.ts`: Steigerung nach Ergebnissen, Schwelle Laufen begrenzt, Pausen des Teams ersetzen. Die Regeln laufen im Plan-Check und in der Simulation mit.

## Gefundene Fehler und ihre Fehlerart
| Fehler | Fehlerart | Prüfer |
|---|---|---|
| Stufe kam aus „wie oft im Plan“, Extras zählten nicht | S1 | Verlaufs-Test `tests/unit/auftrag57.test.ts` |
| Schwimm-Stufe 6 ohne passendes Stück im Plan | S2 | Versuchs-Stück-Test |
| Locker statt Intervalle galt als geschafft | S3 | `keyCheck`-Tests |
| 3 × 1 km statt 2 × 8 min hieß „abgebrochen“ | S4 | Test „andere Form“ |
| Wochenanpassung und Daten-Check mit zwei Stufen-Regeln | S5 | Daten-Check-Test |
| Hauptteil wuchs über die Stufe („Etwas länger“) | S6 | Test + Simulation |
| Progressionslauf sprang Stufe 1 → 4 beim Kürzen auf den Stand (Simulation) | S6 | Test „alle Formen, alle Stufen“ |
| Formwechsel nahm 2×7 statt 2×10 min Schwelle, danach Sprung um 2 Stufen (Simulation) | S6 | Test „gleiche Schwellen-Form zwei Wochen“ |
| Prüfer meldete „Mitteilung nennt Ausgelassenes“, gemeint war eine verschobene Einheit gleichen Namens (Fehlalarm) | T31 | Simulation |
| Wochenanpassung ohne Plan-Regeln | S7 | Plan-Check nach jeder Anpassung |
| Stand machte HM-Tempo 25 → 34 min, Woche brauchte dann 2 Läufe (Simulation) | P9 | Test „hoher Stand“ (mit/ohne Stand) |
| Kraft-Score 10 → 32 ohne Grund (Simulation) | E10 | `tests/unit/scores.test.ts` |
| Ersatz verlängerte einen langen Lauf 20 → 35 min (Simulation) | P11 | P11-Test v02 |
| Umwandlung „kürzer“ galt als Bezug, nächste Einheit sah wie 2 Stufen aus (Simulation) | P8 | Test „Kürzung ist kein Bezug“ |
| Prüfer nahm nach einer Woche ohne langen Lauf einen alten 15-min-Bezug (Fehlalarm, Simulation) | P12 | Test „Bezug langer Lauf“ |
| Leichtere Einheit senkte den Stand (Simulation, 16 Nutzer) | S8 | Verlaufs-Test mit leichteren Wochen |
| Plan 5:39, Prognose 5:22 (zwei Schwellen) | E8 | Prüfer über alle Stellen |
| Prognose-Bereich zu breit trotz 20 Läufen | E9 | Daniels/Riegel-Gegenprobe |
| Schwimm-Score fiel 50 → 33 ohne Grund-Text (Simulation) | E10 | `tests/unit/scores.test.ts`, Simulation |
| Teampause ohne Ersatz; bei Nutzer 1 Woche ab 28.12. ganz ohne Ersatz | P11 | zwei P11-Tests (ohne und mit festem Wochenaufbau) |
| Ersatz-Lauf wurde zum „Langen Lauf“ (Simulation) | P11 | P11-Test zählt Regeln langer Einheiten |
| „1 von 2 geschafft …, 6 ausgelassen“ | C2 | Zähl-Test alle Kombinationen |
| „16 min statt 16 min“, „4 statt 4 h“, „6:35/km (vor 3 Wochen 6:35/km)“ | C3 | `textIssues` |
| Felder verschieden hoch, Hilfetext schob Felder | A24 | `tests/e2e/auftrag57-design.spec.ts` |
| Lagen nicht zuklappbar | A25 | `tests/e2e/auftrag57-design.spec.ts` |
| Ø = Min = Max, Diagramm mit 1–2 Punkten | A26 | Test A57-7 |
| Feld-Prüfer meldete verschobene Felder in zugeklappten Karten (Fehlalarm) | T22 | Test mit Gegenprobe |
| Test hing an der echten Uhr (scheiterte nur am 23.12.) | T29 | Prüfer: jede Anpassung in Tests mit simulierter Zeit |
| Simulation: „statt Schwimmen gelaufen“ mit Schwimm-Uhrdaten | T30 | Simulation |
| „?“ im Feldnamen ragte 9 px ins Feld darunter (WebKit, B neu) | A5 | Anzeige-Prüfer |
| „von 43“ in 11,7 px (Skala erlaubt 13) | A17 | Design-Regeln B neu |
| Feld-Prüfer fand den ±-Knopf in der Einheiten-Hülle nicht (Fehlalarm) | T32 | Selbsttest „±-Knopf bei jeder Bauweise“ |
| Einheit im Feld als „leere Einheit“, „+“ vor „Weitere Werte“ als zweiter Pfeil gelesen (Fehlalarm) | T33 | Gegenproben A2 und A19 |
| Zufalls-Ablauf „App reagiert nicht“ nach Abmelden: der Test wartete endlos, die App war bereit | T34 | Prüfer „wartet nie ohne Zeitgrenze“ |
| Vergleichslauf vor 3.47.0: Schwimm-Prognose Nutzer 5 48:04 → 38:24 (Prognose nahm eine geschätzte CSS, die der Plan nicht nimmt) | E11 | `tests/unit/auftrag57.test.ts`, 24 Fälle: Prognose = Wert des Plans |
| Vergleichslauf vor 3.47.0: Rolle „Alle 2 Intervalle im Zielbereich“ und „ohne Intervalle gefahren“ im selben Text | E12 | Text-Prüfer `textIssues` mit Gegenprobe |
| Release-Prüfung 3.47.0 mit deinen Daten: Do 28.1. 2×15 min Schwelle bei 153 min Laufen in der Woche. Dein Plan ist vom 19.12., also älter als die Regel, und die nächtliche Plan-Pflege kannte sie nicht. Jetzt wird daraus 3×7 min, gleich lang, und es steht unter Plan → Änderungen. | P13 | `tests/unit/auftrag57.test.ts` „Fehlerart P13“ (Gegenprobe rot) |
| Release-Prüfung 3.47.0, zweiter Versuch: deine Indoor-Radfahrt vom 24.12. kam aus HealthFit mit „Tempo 0 km/h“. Jetzt gilt 0 als „nicht gemessen“, auch bei Puls, Watt und Kadenz. | W11 | `tests/unit/datacheck22.test.ts` (Gegenprobe rot) |

## Tests (wirklich gelaufen)
- Logik-Tests (`npx vitest run`, 23.12.): 4255 bestanden, 2 übersprungen, 0 rot.
- Langzeit-Simulation alle Nutzer (`vitest.sim.config.ts`, 23.12.): 36 Nutzer, 37 Tests grün. Vorher rot: v02, v05, v12, v41, v20, laeuferin-hm – jeder Befund oben in der Fehler-Tabelle.
- Gegenproben (alter Code, Test muss rot sein): S6 (2×), P8, P9, P11 v02, P12, E10 Kraft – alle rot.
- Nutzer 1: Plan und Prognose nach allen Korrekturen neu gerechnet, gleich wie oben.
- Voller Pflichtlauf (24.12.): erst rot (Funde T32–T34, A5, A17, alle behoben), dann grün: Logik 4257, Browser 1344 bestanden (`scratch/a57/pflicht-voll3.log`).
- Vergleichslauf mit Kopie der echten Daten (24.12.): 275 Einheiten, 49 Abweichungen, alle erklärt (`docs/vergleich/3.47.0.json`). Er fand E11 und E12.
- Schneller Pflichtlauf nach E11/E12 (24.12.): grün, Logik 4261, Browser 1322 bestanden (`scratch/a57/schnell.log`).
- Mutationstest: 172 von 180 Fehlern gefunden (Auftrag 56: 171). Zwei neue Grenz-Tests in `tests/unit/auftrag51-grenzen.test.ts` (`scratch/a57/mutation2.log`).
- Veröffentlichung (`scripts/veroeffentlichen.mjs`, 24.12., 3. Versuch): voller Pflichtlauf grün (Logik 4267, Browser 1344; 22 scheiterten nur unter Last und bestanden allein), Sicherung der echten Daten, alle 3 Nutzer laden und starten fehlerfrei, Vergleichslauf 275 Einheiten, 50 Abweichungen, 0 ungeklärt, 10 Minuten ohne Startfehler (`scratch/a57/release3.log`).

# Auftrag 56: Design-Fehler, Trend-Blatt, VO2max, Prognosen, Schwimmen je Lage, Coach-Dialog (20.12.)

**Stand:** Version 3.46.0 ist seit 21.12. abends in der echten App (nur Logik: Trend-Blatt, Prognosen, VO2max, Schwimmen je Lage, Coach-Dialog, Fehlerbehebungen). Design „B neu“ bleibt in der Test-App (https://stamio-test.pages.dev → Mehr → „B neu“), bis du zustimmst.

## 1. Design „B neu“: Fehler behoben, bessere Prüfer
- Banner-Symbol riesig (295 px), Sport-Kachelreihe unsichtbar, Kennzahl zu groß/klein, leerer Lade-Platzhalter, Text über Text: behoben (Symbole 20–24 px, Kennzahl 28–40 px).
- Neue Prüfer für die ganze Art: A21 Symbol/Bild zu groß, A22 Baustein leer oder unsichtbar, A23 Kennzahl (Größe, Beschriftung unter der Zahl), dazu Text-über-Text. Sie laufen im Durchgang `tests/e2e/auftrag56-durchgang.spec.ts` über alle Bildschirme, beide Designs, iPhone SE/15 Pro/Pro Max, hell/dunkel, in 3 Zuständen (wie geöffnet, alles aufgeklappt, lange Titel).
- Mit deinen echten Daten fand der Durchgang noch 5 Fehler, alle behoben (siehe Tabelle „Gefundene Fehler“): riesiges Symbol im Coach („4 Plan-Anpassungen diese Woche“, 127 px), gequetschtes Symbol im Knopf „Erledigt“, Wort getrennt („Ruhe/puls“), Felder versetzt („Dauer“ neben „längste Strecke Kraul am Stück“) und ein Fehlalarm des Prüfers.

**Bilder** (nur auf deinem PC, nicht im öffentlichen Repo, weil deine echten Daten drauf sind): `docs/design/a56/vergleich.png` (Bisher gegen B neu, iPhone 15 Pro, hell), `docs/design/a56/se.png` (B neu auf dem iPhone SE, hell und dunkel), `docs/design/a56/bausteine.png` (alle Bausteine hell und dunkel). Aufnahmen ohne Ausschnitt-Trick: echter Bildschirm, Leiste unten an ihrem Platz.

Ich habe jedes Bild selbst angesehen. Sauber heißt: nichts abgeschnitten, nichts übereinander, keine Zahl getrennt.
| Bildschirm (B neu) | sauber? | Beleg |
|---|---|---|
| Heute | ja | `docs/design/a56/se.png`, `tests/e2e/auftrag56-durchgang.spec.ts` |
| Einheit (Geplant / Gemacht) | ja | `docs/design/a56/vergleich.png`, `tests/e2e/auftrag56-durchgang.spec.ts` |
| Einheit, Lagen-Blöcke | ja | `docs/design/a56/se.png`, `tests/e2e/auftrag29-felder.spec.ts` |
| Plan | ja | `docs/design/a56/se.png`, `tests/e2e/auftrag56-durchgang.spec.ts` |
| Prognose | ja | `docs/design/a56/vergleich.png`, `tests/e2e/auftrag56-durchgang.spec.ts` |
| Trend-Blatt | ja | `docs/design/a56/se.png`, `tests/e2e/auftrag56-trendblatt.spec.ts` |
| Score-Blatt | ja, erst nach Fix (vorher „26 von / 100“ umgebrochen) | `docs/design/a56/se.png`, `tests/e2e/auftrag56-trendblatt.spec.ts` |
| Coach | ja | `docs/design/a56/vergleich.png`, `tests/e2e/auftrag56-durchgang.spec.ts` |
| Bausteine | ja | `docs/design/a56/bausteine.png`, `tests/e2e/auftrag55-design.spec.ts` |

## 2. Trend-Blatt (alle Trends und Scores, beide Designs)
Antippen öffnet ein Blatt: großes Diagramm (280 px), Zeitraum 4 W / 3 M / 1 J / Alles, mit dem Finger über die Kurve fahren zeigt Datum und Wert, Kennzahlen (aktuell, Ø, Bestwert, Änderung „−3 bpm gegenüber Nov.“), Band/Ziel/7-Tage-Schnitt, Markierungen (Tests, Wettkämpfe, Krankheit), mehrere Linien zum An- und Ausschalten, „Was das heißt“ und „Was hilft“, Werteliste.
Belege: `tests/unit/auftrag56-trendblatt.test.ts` (10 Tests), `tests/e2e/auftrag56-trendblatt.spec.ts` (iPhone WebKit und Chromium), Simulation alle 4 Wochen (`tests/helpers/sim36.ts`).

## 3. VO2max
Die VO2max der Uhr wird nicht mehr mit der Schwelle verglichen. Die Sicherheit der Lauf-Prognose hängt jetzt an Test oder Wettkampf (und deren Alter) und an harten Läufen. Beispiel echte Daten (Nutzer 1, Halbmarathon): vorher „niedrig – Schwelle und VO2max der Uhr passen nicht zusammen“, jetzt „mittel“ mit Basis „Schwelle 5:24/km, geschätzt aus deinem Tempolauf vom 15.12. und 5 weiteren harten Läufen“.

## 4. Prognosen gegen unabhängige Referenzen
Referenzen: Lauf-Tabellen nach Daniels (VDOT), Rad aus eigener Physik-Rechnung (Luftwiderstand, Rollwiderstand), Schwimmen aus der Schwellen-Pace (CSS) mit Freiwasser-Zuschlag, Wechselzeiten aus Altersklassen-Ergebnissen; Marathon bis +6 % (Vickers & Vertosick 2016). Rechnung: `scripts/prognose-abgleich.ts`, Referenzen in `tests/helpers/prog-ref.ts`, Test `tests/unit/auftrag56-prognose.test.ts`.

**Ergebnis: 19 von 19 im Referenzbereich, größte Abweichung −1,4 %.** Alt (Stand vor Auftrag 56) und neu sind gleich: 0 von 64 Zeiten geändert – geändert haben sich nur Bereich, Sicherheit und Anzeige.

| Ziel (Testperson) | alt = neu | Referenz (Bereich) | Abweichung |
|---|---|---|---|
| 5 km (A) | 24:20 | 24:08 (23:39–24:37) | +0,8 % |
| 10 km (A) | 50:29 | 50:03 (49:03–51:03) | +0,9 % |
| Halbmarathon (A) | 1:51:24 | 1:50:59 (1:48:46–1:53:12) | +0,4 % |
| Marathon (A) | 3:55:37 | 3:54:21 (3:45:09–4:03:32) | +0,5 % |
| 5 km (C) | 20:04 | 19:57 (19:33–20:21) | +0,6 % |
| 10 km (C) | 41:37 | 41:21 (40:31–42:11) | +0,6 % |
| Halbmarathon (C) | 1:31:50 | 1:31:35 (1:29:45–1:33:25) | +0,3 % |
| Marathon (C) | 3:14:14 | 3:14:38 (3:07:00–3:22:16) | −0,2 % |
| Supersprint (B) | 38:25 | 38:48 (36:47–40:49) | −1,0 % |
| Sprint (B) | 1:15:44 | 1:15:50 (1:12:32–1:19:07) | −0,1 % |
| Olympisch (B) | 2:33:39 | 2:33:33 (2:27:03–2:40:04) | +0,1 % |
| Olympisch, ohne Watt (N) | 2:44:34 | 2:43:28 (2:37:16–2:49:39) | +0,7 % |
| Mitteldistanz (B) | 5:21:37 | 5:22:46 (5:08:32–5:37:00) | −0,4 % |
| Mitteldistanz (C) | 4:55:51 | 4:57:40 (4:44:29–5:10:51) | −0,6 % |
| Langdistanz (B) | 11:14:59 | 11:24:19 (10:46:00–12:02:38) | −1,4 % |
| Duathlon (B) | 1:11:10 | 1:11:17 (1:08:21–1:14:13) | −0,2 % |
| Aquathlon (B) | 43:19 | 43:14 (41:31–44:56) | +0,2 % |
| Radrennen 100 km (B) | 3:08:28 | 3:10:35 (2:59:28–3:21:41) | −1,1 % |
| Schwimmen 1,5 km (B) | 28:45 | 28:23 (28:00–28:45) | +1,3 % |

Auffällig: Schwimmen liegt überall 1–2 % langsamer als die Mitte der Referenz (beim 1,5-km-Ziel genau am Rand), der Lauf in der Langdistanz 3,3 % schneller. Beides noch im Bereich, nicht geändert (Vorschlag BE).

**Echte Daten (Kopie vom 20.12.), Zeit gleich, Bereich und Sicherheit neu:**
| Nutzer, Ziel | alt | neu |
|---|---|---|
| Nutzer 1, Halbmarathon | 1:55:26 (1:43:59–2:12:36), niedrig | 1:55:26 (1:49:24–2:04:29), mittel |
| Nutzer 1, Sprint | 1:29:19 (1:24:00–1:37:25), mittel | 1:29:19 (1:25:11–1:35:39), mittel |
| Nutzer 1, Olympisch | 2:58:09 (2:46:52–3:15:15), mittel | 2:58:09 (2:49:14–3:11:42), mittel |
| Nutzer 1, Mitteldistanz | 5:54:10 (5:28:06–6:33:31), niedrig | 5:54:10 (5:32:37–6:26:45), niedrig |
| Nutzer 1, Langdistanz | 11:52:52 (10:50:51–13:26:17), niedrig | 11:52:52 (10:58:54–13:14:12), niedrig |
| Nutzer 2, Halbmarathon | 2:07:36 (1:55:31–2:25:44), niedrig | 2:07:36 (2:01:31–2:16:43), mittel |
| Nutzer 2, Olympisch | 3:13:32 (2:50:57–3:47:33), niedrig | 3:13:32 (2:53:45–3:43:22), niedrig |
| Nutzer 5, Schwimmziel | 47:44 (42:24–55:43), niedrig | 47:44 (42:24–55:43), niedrig |
Bereiche sind enger, weil die VO2max sie nicht mehr künstlich verbreitert.

**Anzeige (alle Zieltypen gleich):** „2:00 · 1:57–2:04“, darunter „Ziel 1:50 · noch 10 min“, kleiner Verlauf („vor 12 Wochen …, jetzt …“), „Basis:“ je Sportart, „Sicherheit: mittel – Grund“, „Was bringt am meisten“ (1–2 Punkte), Rest unter „Details“. Prüfer `progIssues` (`shared/progview.ts`): Zahlen gültig und im Bereich, ein Zeitformat, Basis je Sportart, keine Widersprüche („noch“/„Luft“, „hoch“ trotz Schätzung, gleicher Wert mit zwei Zahlen), Texte sauber. Läuft über 13 Zieltypen × 3 Niveaus × 4 Abstände × 3 Wunschzeiten × 3 Grundlagen (1.404 Fälle) und in der Langzeit-Simulation.

## 5. Schwimmen je Lage
Unter „Weitere Werte“ je Lage ein Block (Kraul, Brust, Rücken, Delfin, Lagen) mit Meter, Ø Pace, Meter pro Zug, Züge pro Bahn, Züge pro Minute, SWOLF, Ø Puls. Gezeigt werden nur Lagen mit Werten, weitere über „+ Lage“.
- Nichts geht verloren: Die bisherigen Felder sind der Kraul-Block; bei alten Einheiten ohne Lagen-Angabe heißt er „Kraul / gesamt“.
- Uhr: Bahnen je Lage füllen die Blöcke (ab 4 Bahnen), Puls je Lage aus der Runde.
- Genutzt in Coach (Bewertung „Pace je Lage: Kraul 2:05, Brust 2:40 pro 100 m.“, KI-Kontext), Trends (eine Linie je Lage im Pace-Verlauf), Schwellen und Prognose (Kraul-Pace aus dem Kraul-Block); Grenzen je Lage bei der Eingabe.
- Belege: `tests/unit/auftrag56-strokes.test.ts` (13 Tests), Feld-Prüfer `tests/e2e/auftrag29-felder.spec.ts` (alle 35 Lagen-Felder eintippen, neu laden, gleiche Zahl), Text-Prüfer `tests/unit/auftrag46-texte.test.ts`, Simulation (Uhr mit zwei Lagen gegen die Wahrheit).

## 6. Coach-Dialog
Vorher bestanden **86 von 276** Gesprächen (31 %) den Dialog-Prüfer, jetzt **276 von 276**. Behoben: Rücknahme („doch nicht“) wurde übergangen, gleiche Frage wiederholt, „1“ + „ja“ bei nur einer Einheit, Datum als Ziel gelesen, „Einheit, das“. Beleg: `tests/unit/auftrag56-dialog.test.ts`.

## Gefundene Fehler (Fehlerart in docs/fehlerarten.md, jeweils mit Prüfer für die ganze Art)
| Fehler | Fehlerart | Prüfer |
|---|---|---|
| Banner-Symbol 295 px; im Coach 127 px (echte Daten) | A21 | Bausteine-Prüfer im Durchgang; Abhilfe für alle Symbole: Grundgröße 20 px |
| Kachelreihe unsichtbar, Lade-Platzhalter leer, Symbol im Knopf auf 9 px gequetscht | A22 | Bausteine-Prüfer; Symbole nie zusammendrücken |
| Kennzahl zu groß/klein, Beschriftung neben der Zahl | A23 | Bausteine-Prüfer |
| Zahl einer Trend-Karte über dem Text daneben | A5b | `textOverlaps` (Text über Text) |
| „Ruhe/puls“, „Erho/lung“ getrennt (echte Daten) | A18 | `brokenWords` |
| „Dauer“ und „längste Strecke Kraul am Stück“ nicht auf einer Linie (echte Daten) | A17 | „Felder nicht auf einer Linie“ |
| Prüfer meldete abgeschnittenen Text als „unter der Leiste“ | A16 (Fehlalarm) | misst nur Sichtbares |
| Trend-Blatt: „aktuell“ war nicht der neueste Wert bei unsortierten Daten | M2 | Misch-Test (20 Reihenfolgen) |
| Formular und Coach zeigten zwei verschiedene „Pace /100 m“ derselben Einheit | M3 | Simulation, Lagen-Test |
| „1:00 · 59:14–1:02“ (zwei Zeitformate) | E4 | `progIssues` |
| „hoch“ obwohl eine Sportart nur geschätzt | E5 | `progIssues` |
| „Was bringt am meisten“ leer bei Schwimmern | E6 | Test + echte Daten |
| Rad-Basis 22,5 km/h, Annahme 20,2 km/h (Gravel) | E7 | `progIssues` mit Gegenprobe |
| Zwei Karten boten denselben Lauftest an | G9 | Analyse: eine Karte je Anlass |
| VO2max der Uhr wie ein Lauftest behandelt | E3 | Prognose-Tests, Basis-Zeile |
| Dialog: Rücknahme übergangen, Frage wiederholt, „1“ + „ja“, Datum als Ziel | D4–D6 | Dialog-Prüfer (276 Gespräche) |
| „Einheit, das“ (falscher Bezug) | C9 | `textIssues` |
| Release-Skript rief eine entfernte Funktion auf (Typ-Check sah Skripte nicht) | T25 | `tsconfig.json` schließt die Skripte ein |
| Bericht nannte Bilder, die es nicht gab | R1 | `scripts/bericht-pruefen.mjs` im Pflichtlauf |
| Kennzahlen im Trend-Blatt brachen um („26 von / 100“, „14,3 Atemzüge/ / min“), beim Ansehen der Bilder gefunden | A11 | `brokenRanges` kennt Einheiten aus mehreren Wörtern; neuer Test: jedes Trend- und Score-Blatt bei 320 px (vorher 20 Funde, jetzt 0) |
| Gegenprobe „Felder auf einer Linie“ fand nichts mehr, weil die App die Probe selbst ausrichtete | T26 | Proben legen ihre Gestaltung selbst fest |
| Pflichtlauf: „68 von / 100“ im Fließtext (Fortschritt) – App und Prüfer hatten zwei Einheiten-Listen | A11 | eine Liste `NR_UNIT` für App und Prüfer, Unit-Test `tests/unit/auftrag54-anzeige.test.ts` |
| Pflichtlauf: Kennzahl „130–145“ lief bei großer Schrift aus ihrer Spalte (WebKit, 320 px) | A4 | `tests/e2e/layout.spec.ts`, `tests/e2e/auftrag29-ueberlauf.spec.ts` |
| Pflichtlauf: Kopf-Titel „Bausteine“ vor dem Scrollen unsichtbar, als Kontrast 1,00 gemeldet (Fehlalarm) | A6 | Kontrast-Prüfer misst Unsichtbares nicht, Seiten mit großem Titel zusätzlich gescrollt |
| Pflichtlauf: älterer Schwimmtest-Test fand die Brust-Pace nicht mehr (steht jetzt im Block „Brust“) | T27 | Test nimmt „+ Brust“ dazu wie ein Mensch |
| Release: Vergleichslauf verglich gegen 3.42.0 statt gegen die laufende 3.45.0 | T28 | Marke `veroeffentlicht`, Unit-Test `tests/unit/auftrag51-pflicht.test.ts` |
| Danach: nach „+ Brust“ sprang der Fokus 50 ms später weg, eine angefangene Eingabe brach ab („215“ → „2:00“) | F3 | eine Stelle `focusField`, Unit-Test `tests/unit/auftrag56-strokes.test.ts` sucht weitere |

## Mutationstest (eingebaute Fehler, die die Tests finden müssen)
| Bereich | Auftrag 55 | Auftrag 56, 1. Lauf | Auftrag 56 nach neuen Grenz-Tests |
|---|---|---|---|
| Plan | 20 von 24 | 20 von 24 | 20 von 24 |
| Ablauf | 21 von 21 | 21 von 21 | 21 von 21 |
| Uhr-Zuordnung | 22 von 23 | 22 von 23 | 22 von 23 |
| Scores | 18 von 21 | 17 von 21 | 19 von 21 |
| Prognose | 23 von 23 | 20 von 23 | 22 von 23 (die letzte Stelle findet jetzt ein neuer Test; von Hand eingebaut: Test rot) |
| Zwei von drei | 22 von 23 | 22 von 23 | 22 von 23 |
| Felder | 22 von 22 | 21 von 23 | 23 von 23 |
| Mitteilungen | 22 von 22 | 22 von 22 | 22 von 22 |
| **Gesamt** | **170 von 179** | 165 von 180 | **171 von 180** |

Die Fehler werden je Datei fest ausgewählt; neuer Code verschiebt die Auswahl. Offen: 2 Stellen in Scores (Schwellen nur für den Titel einer Einheit, ändern bei echten Daten nichts Sichtbares). Neue Grenz-Tests in `tests/unit/auftrag51-grenzen.test.ts`.

## Tests (wirklich gelaufen)
- Voller Pflichtlauf: 1. Lauf rot (Funde oben in der Tabelle, alle behoben), 2. Lauf grün – 4.215 Logik-Tests, 1.305 Browser-Tests (iPhone Chromium und WebKit); 15 scheiterten nur unter Last und bestanden allein.
- Durchgang mit Kopien deiner echten Daten (`tests/e2e/auftrag56-durchgang.spec.ts`, alle Bildschirme, beide Designs, 3 Geräte, hell/dunkel): 36 von 36.
- Trend- und Score-Blätter bei 320 px (`tests/e2e/auftrag56-trendblatt.spec.ts`): alter Stand 20 Funde, neuer 0.
- Prognose-Abgleich 19 von 19, Dialog-Prüfer 276 von 276, Mutationstest 171 von 180, Simulation mit Lagen grün.
- Veröffentlichung (`scripts/veroeffentlichen.mjs`): alle Tests, Sicherung der echten Daten, alle 3 Nutzer laden und starten fehlerfrei, Vergleich alt/neu mit deinen 267 Einheiten: 4 Abweichungen, alle dieselbe gewollte Änderung („Aufwärmen 10,2 min“ → „10:12 min“, erklärt in `docs/vergleich/3.46.0.json`), 10 Minuten ohne Startfehler.

# Auftrag 55: Design „B neu“ hochwertig (20.12.)

**Stand:** Nur in der Test-App (https://stamio-test.pages.dev, Mehr → oben „Bisher / B neu“). Die echte App bleibt unverändert, bis du „ja“ sagst. Textkorrekturen, die für beide Designs gelten, sind unten markiert (beide).

**Bilder mit deinen echten Daten** (nur auf diesem Rechner, nicht im öffentlichen Repo): `docs/design/a55/vergleich.png` (iPhone 15 Pro, hell und dunkel), `docs/design/a55/se.png` (iPhone SE), `docs/design/a55/design.png` (Baukasten). Alle Bausteine in der Test-App unter `#/design` (Mehr → „Alle Bausteine ansehen“).

## Grundlage
- Feste Regeln in `docs/design/system.md`: Abstände 4–32, 7 Schriftstufen, Ecken 8/12/16/20/rund, Karten ohne Rahmen, Tippflächen ab 44, Kopf fast deckend.
- Alles als Variablen in `web/src/ds.css`; Bausteine in `web/src/kit.ts` (Karte, Kennzahl, Ring, Banner, Liste, Blatt, Umschalter, Diagramm).

## Bildschirme
| Bildschirm | Vorher | Jetzt |
|---|---|---|
| Heute | Ring, Wort und Satz gequetscht; mehrere Hinweis-Karten; „Erledi/gt“ | Ring mit Wort in Ampelfarbe, Satz darunter; Hinweise in einem Banner; Titel ohne doppelte Dauer; Kennzahlen auf einer Linie |
| Einheit | 3 große Zahlen, Titel mit „· 40 min“, zwei Pfeile im Kasten „angepasst“ | Geplant / Gemacht als Tabelle; Datum · Sport eine Zeile; ein Pfeil (beide) |
| Plan | Wochentitel über 3 Zeilen | „Woche 14“, Block und Ziel klein darunter; „3 von 7“ im Ring |
| Fortschritt / Trends | „fortgeschritt/en“, „Temperaturab/weichung“, „▲ +1 6 Wo.“, „Gesunken um 446“ | Wörter ganz; „▲ +1 in 6 Wo.“ (beide); „Gesunken um 7 min“ (beide) |
| Coach | öffnete unter dem Titel; „67 / ms“ getrennt | erste neue Nachricht unter dem Kopf; Zahl und Einheit bleiben zusammen (beide) |
| Mehr | – | Gruppen wie iOS; Design-Schalter mit Link zum Baukasten |
| Blätter | Titel zweizeilig, Felder versetzt | Titel eine Zeile (sonst eine Stufe kleiner), Beschriftung über dem Feld, Felder auf einer Linie, Knopf unten fest |

Texte für alle (beide Designs): Ampel-Gründe „…, nur 6,4 h geschlafen“ (vorher „Nur“ mitten im Satz), „Temperatur erhöht – wirst du krank?“, „Hauptteil 40:10 statt 20 min“ (vorher „40,2“), „7-9 h“ bricht nicht mehr vor dem h um.

## Prüfliste je Bildschirm (automatisch, iPhone SE und 15 Pro, hell und dunkel)
| Prüfung | Heute | Einheit (3 Zustände) | Plan | Fortschritt | Trends | Coach | Mehr | Werte-Blatt | Baukasten |
|---|---|---|---|---|---|---|---|---|---|
| Abstände, Schrift, Ecken, Rahmen nach system.md | ja | ja | ja | ja | ja | ja | ja | ja | ja |
| Kontrast, Tippflächen ab 44 | ja | ja | ja | ja | ja | ja | ja | ja | ja |
| Titel eine Zeile | ja | ja | ja | ja | ja | ja | ja | ja | ja |
| nichts unter Kopf oder Leiste | ja | ja | ja | ja | ja | ja | ja | ja | ja |
| kein Wort mitten getrennt (A18) | ja | ja | ja | ja | ja | ja | ja | ja | ja |
| ein Pfeil je Aufklapp-Zeile (A19) | ja | ja | ja | ja | ja | ja | ja | ja | ja |
| Felder auf einer Linie, Beschriftung ganz | ja | ja | ja | ja | ja | ja | ja | ja | ja |
Dazu der Anzeige-Prüfer auf allen Seiten (beide Designs) und die Bilder oben von Hand durchgesehen (2 Runden: erst Heute und Einheit, dann der Rest).

## Gefundene Fehler (Fehlerart in docs/fehlerarten.md, jeweils mit Prüfer für die ganze Art)
| Fehler | Fehlerart | Prüfer |
|---|---|---|
| Coach öffnete unter dem Titel, Inhalt unter der Leiste | A16 | „verdeckt“ auf allen Bildschirmen |
| Schrift, Abstände, Ecken, Rahmen uneinheitlich; Felder versetzt; „Bereitsc…“ abgeschnitten | A17 | Design-Prüfer mit neuen Regeln (Felder, Beschriftung) |
| „Erledi/gt“, „fortgeschritt/en“, „Temperaturab/weichung“ | A18 (neu) | `brokenWords` |
| zwei Pfeile im Kasten „angepasst“ | A19 (neu) | `doubleMarker` (gemessen) |
| „Gesunken um 446 in 3 Wochen“ (Sekunden) | A20 (neu) | Unit-Test über alle Diagramm-Formate |
| „40,2 statt 20 min“, Zeitfeld „12:30 (12,5 min)“ | A8 | Regel erweitert, Zufalls-Tester |
| „7-9 / h“, „67 / ms“ getrennt | A11 | erweitert auf Zahl + Einheit |
| Tests nahmen die neueste echte Sicherung | T23 | Prüfer im Pflicht-Test |
| Layout-Prüfer meldete mit „…“ abgeschnittenen, unsichtbaren Text | Fehlalarm | misst nur den sichtbaren Teil |
| „zu schmal“ in 5 Simulationen (Text in Stücken gemessen) | T24 (neu) | Prüfer misst den ganzen Satz, Gegenprobe |

## Mutationstest (eingebaute Fehler, die die Tests finden müssen)
| Bereich | Auftrag 54 | Auftrag 55 |
|---|---|---|
| Plan | 20 von 24 | 20 von 24 |
| Ablauf | 21 von 21 | 20 von 21 → mit neuem Grenz-Test 21 von 21 |
| Uhr-Zuordnung | 22 von 23 | 22 von 23 |
| Scores | 17 von 21 | 18 von 21 |
| Prognose | 23 von 23 | 23 von 23 |
| Zwei von drei | 22 von 23 | 22 von 23 |
| Felder | 22 von 22 | 22 von 22 |
| Mitteilungen | 22 von 22 | 22 von 22 |
| **Gesamt** | **169 von 179 (94 %)** | **170 von 179 (95 %)** |

## Tests
- Voller Pflichtlauf (20.12., 73 min): Logik 4097 bestanden, Browser 1267 bestanden. Rot waren 1 Logik-Test und 5 Simulationen: beides Folgen der neuen Zahl+Einheit-Klammer (T24), behoben.
- Danach alle 15 Bildschirm-Prüfungen, die die beiden Prüfer nutzen: 279 bestanden; 4 scheiterten nur unter Last und liefen allein durch. Die neue Gegenprobe ist grün; mit dem alten Prüfer schlägt sie fehl.

# Auftrag 54: eine Quelle je Zahl, Belastung, Cardiofitness, Trends, Langzeit-Simulation, Design-Entwürfe (19.12.)

**Stand:** **3.45.0 ist live** (19.12., 3. Versuch, geprüft, 10 Minuten ohne Startfehler). Vorher gesichert, Start-Test aller echten Nutzer fehlerfrei, Vergleichslauf: 3 Abweichungen bei dir, alle erklärt (Folge von 1a). Deine 2 alten Einheiten und der doppelte Titel bei Nutzer 5 sind danach über den normalen Abgleich repariert (mit Sicherung, Ergebnis nachgelesen). Das neue Design gibt es weiter nur in stamio-test. `entwicklung` ist gepusht; `main` ziehe ich erst nach deinem Wort nach.

## Was neu ist
| Teil | Vorher | Jetzt |
|---|---|---|
| 1a Eine Quelle | Extra 15.12.: Abschnitte 36:24 min, Prüfung „6 km in 7 min (51,4 km/h)? Meintest du 0,6 km?“, Plan-Zeile „?“ | Mit Abschnitten sind Gesamtdauer und -strecke immer deren Summe (überall dieselbe Zahl). Vorschläge zerstören keine gültigen Abschnitte mehr. 2 alte Einheiten von dir repariert (Vorschau, erst Test-App, dann echte App). |
| 1b/1c Zeiten | „22,5 min“, je Stelle anders gerundet | „22:30 min“ überall, eine Stelle für Dauer und Rundung; Uhr-Dateien sekundengenau |
| 1d Plan-Tag | Ausgefallenes mit ganzer Beschreibung | eine graue Zeile; Schwimm-Zeilen bündig |
| 2 Belastung | Last aus Ø-Puls bzw. Zonen-Mitte; 0-Werte setzten alles auf 0; zwei Karten für dasselbe | Last aus dem Puls je Abschnitt; 0 aus Importen wird ignoriert; eine Karte „Letzte 7 Tage gegen gewohnt“, ohne Angst-Wörter; unabhängige Gegenprobe |
| 3 Cardiofitness | deine eingetragenen Werte wurden nicht gelesen | Karten Cardiofitness und Cardio-Erholung; Kurzbefehl nimmt sie an (FUER-JONAH.md); Prognose nimmt VO2max nur bis 4 Wochen alt |
| 4 Trends | – | „Ziel und Plan“ (Prognose-Verlauf, Plan geschafft, Schwellen), Atemfrequenz; nur Karten mit Daten; höchstens 3 Achsenwerte, aktueller Wert beschriftet, guter Bereich als Fläche; runder Umschalter |
| 5 Simulation | 36 Nutzer, aber Eintragen nur „wie geplant“ | Eintragen wie ein Mensch auf 7 Wegen (Uhr-Datei, Uhr, Summen, Tempo, Abschnitte, Wiederholungen, erst Summe dann Abschnitte), Abgleich mit der Wahrheit, iPhone-Tage in WebKit |
| 6 Design | – | Drei Entwürfe A Ruhig, B Sportlich, C Kompakt (nur Test-App, Schalter oben unter Mehr). Bilder mit deinen echten Daten: docs/design/a54/entwuerfe.png (nur auf diesem Rechner, das Repository ist öffentlich), mit Demo-Daten: [entwuerfe.png](docs/design/a54-demo/entwuerfe.png), [dunkel](docs/design/a54-demo/entwuerfe-dunkel.png), [iPhone SE](docs/design/a54-demo/entwuerfe-se.png). **Du wählst; übernommen wird erst danach.** |

Was du genannt hast und überall gilt (auch im bisherigen Design): „Noch kein Test“ statt „unbekannt –“, „… von 100“ statt „14 Pkt.“, Fitness statt „CTL 51 / 75“, „Letzte 7 Tage −26 %“ statt „Belastung 0,74“, höchstens 3 Achsenwerte, Schwimm-Kopf = Summe der Anleitung. Nur in den Entwürfen: großer Ring oben, Zahl nicht noch einmal im Text, „1 von 8 Einheiten“, Wochenstunden einmal.

## Gefundene Fehler (Fehlerart in docs/fehlerarten.md, jeweils mit Prüfer für die ganze Art)
| Fehler | Fehlerart | Prüfer |
|---|---|---|
| Gesamtwert und Abschnitte als zwei Quellen (15.12.) | W6 | Summen-Prüfer in Simulation und Unit-Tests; Reparatur-Suche für alle Nutzer |
| Fehlalarm auf gültige Einheit, Vorschlag hätte Daten zerstört | W7 | Fehlalarm-Prüfer: 600 erfundene Einheiten auf 7 Wegen |
| Berechneter Wert („36.4“ min) wie Tipp-Eingabe geprüft → „?“ | F6 | Feld-Prüfer für übernommene Werte |
| Uhr-Datei auf ganze Minuten gerundet (57:17 → 57 min) | W8 | gleiche Einheit auf 4 Wegen → gleiche Dauer ±2 s |
| Minuten mit Komma | A8 | Text-Prüfer auf allen Bildschirmen |
| „hohes Verletzungsrisiko“ zur Belastungszahl | A9 | Text-Prüfer |
| Nullwert 8.10. als Startwert | L1 | 200 Zufallsreihen |
| Belastung ohne Gegenprobe | L2 | eigene Nachrechnung gegen die App |
| Schwimm-Kopf 1.600 m, Anleitung 800 m | W9 | Design-Prüfer + Unit-Test |
| „Belastung 0,74“, „CTL 29 / 95“, „14 Pkt.“, „CTL ATL TSB“ unter Morgenwerte | W10 | Verständlichkeits-Prüfer (unklare Kennzahlen) |
| Ring-Zahl im Text, Wochenstunden 4–5× | A10 | Design-Prüfer |
| „137-“ / „150 bpm“ über zwei Zeilen | A11 | neuer Prüfer für alle Bildschirme und Simulations-Tage |
| Diagramm-Endwert ragte bei großer Schrift heraus | A4 | Überlauf-Prüfer (320 px, große Schrift) |
| Simulation: „1:60 /100 m“ (21 Kopien der Zeit-Formatierung) | A12 | Code-Prüfer gegen Kopien + Anzeige-Regel |
| Simulation: Daten-Check fragte bei „88.4“ min „1:28:24 oder 1:28:40?“ (alle 36 Nutzer) | F6 | eine Prüfung für gespeicherte Werte |
| Simulation: Uhr-Datei, letzte angefangene Minute zählte voll (+2 Last) | L2 | Gegenprobe jetzt auch mit Uhr-Dateien |
| Simulation: Mitteilungs-Titel „Morgen ist es so weit: Halbmarathon im Frühjahr“ zu lang | A13 | Text-Prüfer je Mitteilung |
| Simulation: „Schwimmen 25 min (Generalprobe) (24 min)“ | A14 | Plan-Prüfung Titel/Dauer auch für Generalproben |
| Simulation: nach gekürztem langem Lauf meldete der Nacht-Check „120 min nach 105 min“ (Deckelung bzw. eigene Umwandlung „kürzer“ nicht als Kürzung erkannt) | P8 | jede Anpassungsart muss eingeordnet sein |
| Simulation: Stufenwechsel machte Einheiten länger (Schwimmen 51 → 54 min, Schwellen-Intervalle 30 → 59 min), dann fehlte laut Regel eine zweite Einheit | P9 | alle Schwimm-Formen × Stufen × Dauern; Wochenanpassung Laufen und Schwimmen |
| Simulation + echte Daten: „kurze schnelle Stücke, kurze schnelle Stücke“, Beinschlag-Block doppelt (Stufenwechsel zweimal angewendet; 1 Einheit bei einem Nutzer repariert) | P10 | Umbau zweimal = nichts doppelt; Anzeige-Regel A15 |
| Simulation auf dem iPhone: „HFV an 3 von 5 Tagen“, „Sweet Spot“ ohne Erklärung | W1 | Fachwort-Prüfer auf allen Simulations-Tagen |
| Simulation auf dem iPhone: „Heute: Lockerer Lauf 30 min, Lockerer Lauf 30 min“ | A15 | Anzeige-Regel; „2×“ an einer Stelle |
| Simulation auf dem iPhone: „3:53:53 – 4:56:50“ nur zum Teil eingefasst, „3:“ brach um | A11 | Bereich-Prüfer, Unit-Test |
| Simulation auf dem iPhone: Hebel-Zeile gequetscht, Prognose „ca. 12:30–17:30 h“ lief aus der Spalte | A4 | Quetsch- und Überlauf-Prüfer |
| Test: „Speicher voll“ bei 2-Jahres-Nutzern (nur im Test, die App nutzt IndexedDB); Prüfer-Fehlalarm in gekürzter Karte | T21, T22 | am Test bzw. Prüfer behoben |
| Prüfer-Fehlalarme (Rückblick „Zuletzt am …“, Klammer über zwei Einheiten, Ziel „(nächstes Jahr) (nächstes Jahr)“ vom Generator) | W7 | an den Prüfern bzw. am Generator behoben |

## Herkunft deiner alten Belastungswerte (Sep. bis 13.10.)
- 16.9.–12.10.: Fitness (CTL), Müdigkeit (ATL) und VO2max kamen von **intervals.icu** (über die alte App-Verbindung, zusammen mit Ruhepuls, HFV und Schlaf). intervals.icu rechnet mit eigener Last, darum passen sie nicht genau zur App.
- 8.10.: CTL 0 / ATL 0 kam ebenfalls von dort (Lesefehler, am selben Tag Schlaf 1,6 h, Ruhepuls 80). Wird jetzt ignoriert.
- 13.10.: letzter Wert, beim Umzug auf die neue App mitkopiert.
- **Seitdem kommt nichts:** In der neuen App sind nur Oura und Dropbox (HealthFit) verbunden, intervals.icu nicht mehr. 20.10. und 23.10. hast du von Hand eingetragen. Seitdem rechnet die App die Werte selbst aus deinen Einheiten (Vorschlag AY).

## Belastung alt/neu (Nutzer 1, 85 Einheiten)
16 Einheiten haben eine andere Last (meist ±1–4), z. B. 12.11. Lauf 56 → 60, 18.11. Rad 65 → 62, 15.12. Tempolauf neu 52 (vorher ohne Last). Heute: Fitness 28,7 → 29,9, Müdigkeit 24,5 → 29,3. Andere Nutzer: unverändert.

## Simulation
36 erfundene Nutzer (alle Zielarten, 16–64 Jahre, mit/ohne Uhr, Teamsport, fleißig bis faul), 12–24 Monate: zusammen 19.292 Tage, 8.636 eingetragene Einheiten (davon 685 Extra) auf 8 Wegen (Uhr 2.896, Uhr-Datei 1.388, Gesamtwerte 1.416, Abschnitte 1.339, erst Summe dann Abschnitte 929, Wiederholungen 924, nur Teilwerte 817, Tempo statt Dauer 429).
Jeden Tag geprüft gegen die Wahrheit: Summen und Fehlalarme (je 9.321), Plan-Zeile, Belastung (Gegenprobe), Ausgelassenes, Mitteilungen (je 19.292), Plan-Titel (2.756 Wochen), nachts der Daten-Check vor der Pflege. Dazu 354 Tage auf dem iPhone (WebKit): zuerst 32 von 36 Nutzern mit Befund (Fachwörter, doppelter Name, Bereiche, gequetschte Zeile, dazu 2 Test-/Prüfer-Fehler), nach der Behebung alle 36 sauber.
**Ergebnis: 5 Durchgänge.** Gefunden und an der Ursache behoben: A12, F6, L2, A13, A14, P8, P9, P10 und Prüfer-Fehlalarme (Tabelle oben). **Letzter Durchgang: alle 36 Nutzer ohne Befund.** Jeder Fund bleibt als schneller Test. Abdeckung: [docs/simulation-abdeckung.md](docs/simulation-abdeckung.md).

## Mutationstest (eingebaute Fehler, die die Tests finden müssen)
Neuer Code brachte neue Stellen ins Los, die kein Test prüfte (Fehlerart M1). Dafür gibt es jetzt Grenz-Tests; 4 Änderungen ändern nachweislich nichts und zählen mit Grund nicht mit.
| Bereich | Auftrag 53 | erster Lauf | nachher |
|---|---|---|---|
| Plan | 20 von 24 | 20 von 24 | 20 von 24 |
| Ablauf | 19 von 23 | 17 von 23 | 21 von 21 |
| Uhr-Zuordnung | 22 von 23 | 22 von 23 | 22 von 23 |
| Scores | 17 von 21 | 17 von 21 | 17 von 21 |
| Prognose | 20 von 23 | 20 von 24 | 23 von 23 |
| Zwei von drei | 22 von 23 | 22 von 23 | 22 von 23 |
| Felder | 20 von 22 | 19 von 22 | 22 von 22 |
| Mitteilungen | 22 von 23 | 20 von 23 | 22 von 22 |
| **Gesamt** | **162 von 182 (89 %)** | 157 von 183 (86 %) | **169 von 179 (94 %)** |

## Tests
- Pflichtlauf voll (90 min): 4147 Logik- und 1221 Browser-Tests bestanden; was unter Last scheiterte, hat allein bestanden.
- Start-Test aller echten Nutzer, Vergleichslauf mit 262 Einheiten, Prüfung nach dem Release: grün.
- Warum 3 Versuche: (1) meine Nebenarbeit machte den PC zu langsam (T8, der Pflichtlauf meldet das jetzt auch während des Laufs); (2) Vergleich fand 3 gewollte Abweichungen ohne Erklärung; (3) ein Test nahm die neueste Sicherung deiner Daten, in der schon deine Fußball-Winterpause stand – jetzt feste Sicherung und Prüfer für alle Tests (T23).
- Der Testlauf läuft jetzt mit niedriger Priorität, damit dein PC nicht mehr ruckelt.

---

# Auftrag 53: Ausgelassenes, Design-Vorschau, Verständlichkeit, Vorschläge (15.12.)

**Live (18.12.):** 3.44.0 ist in der echten App (https://coach-app-efc7.pages.dev) und auf `main`. Vorher gesichert (Test-App und echte App), alle echten Nutzer im Start-Test fehlerfrei, 10 Minuten ohne Startfehler. **Das neue Design und der Schalter „Neues Design ausprobieren“ gibt es nur in stamio-test**; die echte App hat das bisherige Design, bis du in Auftrag 54 einen Entwurf wählst (geprüft: echte App meldet „production“, der Schalter ist dort nicht im Code).

**Vorab:** 3.43 war schon auf `main`.

## Was neu ist
| Teil | Vorher | Jetzt |
|---|---|---|
| 1 Ausgelassenes | Eine ausgelassene Einheit stand noch in Mitteilung, Coach, Chat, Wetter oder Wochenzahl | Sie verschwindet überall (eine gemeinsame Stelle). Unter Heute steht eine Zeile mit „Rückgängig“. |
| 2 Wiederholt ausgelassen | keine Reaktion | 3-mal derselbe Wochentag bzw. 3 Wochen kein Teamsport: eine Frage mit Vorschau (Tag tauschen oder Pause, z. B. Winterpause mit einem Antippen) |
| 3 Design-Vorschau | – | Schalter nur in der Test-Umgebung, einheitliche Diagramme (Antippen zeigt Datum und Wert), AO und AQ. Bilder: [vergleich.png](docs/design/a53/vergleich.png) |
| 4 Verständlichkeit | Fachwörter wie CTL, ATL, HFV und Sweet Spot ohne Erklärung | Prüfer für Fachwörter auf allen Bildschirmen, im Coach und in Mitteilungen; einfache Wörter (Liste unten) |
| 6 AH | – | Der Coach fragt morgens nach Werten, wenn 7 Tage keine kamen |
| 6 AJ | – | „Was steht heute an?“ zeigt den Ablauf der Einheit |
| 6 AL | Marathon/Halbmarathon: Der lange Lauf war oft fast die Hälfte des Laufens | Vorschlag „Mit 4. Lauf“ mit Vorschau, nur wenn es hilft |
| 6 AM | – | Prüfer für den Jahresumfang (Ziel höchstens etwa +10 % pro Jahr). Bei echten Nutzern wird er nur gemessen. |
| 6 AN | Vor einem Triathlon fiel nach einem Rad-Ziel der Koppellauf weg | Koppellauf bleibt (82 von 82 Test-Plänen) |
| 6 AP | Tippflächen 28 px | mindestens 44 px, mit Prüfer in beiden Designs |

## Gefundene Fehler (mit Fehlerart in docs/fehlerarten.md)
| Fehler | Fehlerart | Prüfer |
|---|---|---|
| Ausgelassenes galt an manchen Stellen weiter als geplant | U1 | eine Funktion für offene Einheiten + Test für alle Stellen |
| Fragetext nannte Wege, die es als Knopf nicht gab | U2 | Frage wird aus den Knöpfen gebaut, Test für alle Fragen |
| Runder Punkt im Diagramm wurde zum Oval | A7 | `distorted` im Anzeige-Prüfer |
| Fachwörter ohne Erklärung | W1 | Fachwort-Prüfer (Bildschirme, Coach, Mitteilungen, Neuer-Nutzer-Durchgang) |
| Gleiche Größe an zwei Stellen verschieden gezählt | W2 | Widerspruchs-Test (40 Nutzer × 4 Tage) |
| Nach einem B-Rennen schrumpfte der Plan Woche für Woche (z. B. 4,9 → 2,7 h) | P6 | Test: kein Plan sinkt nach dem B-Rennen unter 85 % |
| Regel strich den fest eingeplanten Koppellauf mit falschem Grund | P7 | Ziel-Abdeckung `brick` jetzt Pflicht 100 % |
| Browser-Tests scheiterten unter Rechenlast beim App-Start | T15 | Test-Hilfe wartet bis 30 s auf den fertigen Start |
| Plan-Erklärung: „Grundlage bis 7.3..“ und „Rad 3× (Rad trainiert …)“ | W3 | Plan-Erklärung läuft jetzt durch den Text-Prüfer |
| Dieselbe Einheit hieß in der Zeile „zügig“, im Fenster darunter „Sweet Spot“ (auch nach „anders gemacht“) | W4 | Anzeige-Prüfer mit einer anders gemachten Einheit; Gegenprobe ohne Korrektur rot |
| Test hob das Abfangen auf, während ein Abgleich noch wartete (nur unter Last rot) | T17 | Prüfer über alle Browser-Tests |
| Zufalls-Tester meldete „Start fehlgeschlagen“ ohne Ursache | T18 | schreibt jetzt die Meldung der App mit |
| Kurzzeile einer Einheit: „4×50 m Technik-Übungen · 4×50 m Technik-Übungen“, Pyramide doppelt, beim Schwimm-Wettkampf „undefined m“, beim Fußball falsch „90 min locker“ (gefunden in der Veröffentlichung) | W5 | Kurzzeile aller Einheiten (3970) im Text-Prüfer |
| Pflichtlauf: ein abgestürzter Browser-Teil (0 Tests) hätte als grün gezählt | T19 | Teil ohne Ergebnis läuft einmal neu, sonst rot |
| Tests für nur einen Browser übersprangen sich erst im Test und scheiterten vorher unter Last | T20 | Browser-Auswahl per Markierung, Prüfer gegen das alte Muster |
| Nie benutzte Funktion im Plan (keyRun) | T16 | Mutationstest meldet nie aufgerufene Funktionen |
| Schwimm-Anleitung: Einschwimmen und Ausschwimmen mit gleichem Fokus | (Text-Regel 46) | vorhandener Text-Prüfer, jetzt grün |
| Wiederholungs-Prüfer trennte Sätze nach „ca.“ | (Prüfer-Fehler) | Test mit Abkürzungen |

## Unverständliche Stellen: vorher / nachher
| Stelle | Vorher | Nachher |
|---|---|---|
| Trends | „ATL/CTL“ | „Belastung gegen gewohnt“ |
| Trends, Hinweis | „Separater Handwert widerspricht CTL und ATL“ | „… widerspricht Fitness (CTL) und Müdigkeit (ATL)“ |
| Trends, gesperrt | „Tagen mit CTL über null“ | „Tag mit Training“ |
| Heute/Plan, Titel | „Rad Sweet Spot 2×15“ | „Rad zügig 2×15“ (im Text mit Erklärung) |
| Coach, Belastung | „ACWR 1,05“ | „zuletzt 1,05 × gewohnt“ |
| Scores | „Fitness/CTL 51“ | „Fitness-Wert 51“ |
| Scores, Leistung | „Tempo, Watt, CSS, Kraft“ | „Tempo, Watt, Schwimm-Tempo, Kraft“ |
| Lauf-Hinweis | „… (etwa VDOT 36)“ | ohne VDOT |
| Felder, Trends | „Aerobe Entkopplung“ | „Puls-Anstieg (Entkopplung)“ |
| Werte, Oura, Einstellungen, Rückkehr | „HFV“ | „Erholung (HFV)“ bzw. „Erholungswert (HFV)“ |
| Profil | „Schwellenpuls, Pace, FTP und CSS …“ | „Schwellen für Puls, Laufen, Rad und Schwimmen …“ |

Neuer-Nutzer-Durchgang (zwei frische Nutzer, alle Bildschirme, iPhone in Chromium und WebKit): ohne Befund.

## Mutationstest (eingebaute Fehler, die die Tests finden müssen)
Gemessen wird je Bereich mit 24 zufällig eingebauten Fehlern. Änderungen, die nachweislich nichts verändern, zählen nicht mit (Liste mit Grund im Skript).
| Bereich | vorher (Auftrag 52) | nachher |
|---|---|---|
| Plan | 12 von 24 (50 %) | 20 von 24 (83 %) |
| Ablauf | 12 von 24 (50 %) | 19 von 23 (83 %) |
| Uhr-Zuordnung | 15 von 24 (63 %) | 22 von 23 (96 %) |
| Scores | 10 von 24 (42 %) | 17 von 21 (81 %) |
| Prognose | 15 von 24 (63 %) | 20 von 23 (87 %) |
| Zwei von drei (Strecke/Zeit/Tempo) | 16 von 24 (67 %) | 22 von 23 (96 %) |
| Felder | 18 von 24 (75 %) | 20 von 22 (91 %) |
| Mitteilungen (neu gemessen) | 3 von 24 (13 %) | 22 von 23 (96 %) |

Neu dafür: Tests für Mitteilungen auf einer Test-Datenbank (Ruhezeit, Rückschau, Bestwerte, jede Mitteilung genau einmal), Grenzwert-Tests und ein Referenz-Test (10 Testnutzer und 82 Ziel-Pläne: Plan, Scores, Prognose und Plan-Erklärung). Dabei gefunden: eine nie benutzte Funktion im Plan (entfernt, Fehlerart T16) und die zwei Textfehler in der Plan-Erklärung (W3).

## Tests unter Last (AK)
Vorher scheiterten unter Rechenlast 8 von 55 Browser-Tests („App leer“, WebKit-Start über 10 s). Jetzt: 66 von 66 grün unter Last, 55 von 55 ohne Last.

## Ziel-Abdeckung (82 Test-Pläne)
Koppellauf 97 % → 100 %, Qualität für das nächste Ziel 99 %, langer Lauf höchstens 40 % des Laufens 84 % (Rest: erfahrene Läufer und Ü60-Marathon mit schon 4 Läufen, siehe Vorschlag AR).

## Tests
- Voller Pflichtlauf (16.12.): Logik 4061 bestanden; Browser 1160 bestanden. 104 Browser-Tests scheiterten nur unter Last und waren allein grün (der Rechner war an dem Abend etwa doppelt so langsam).
- 1 Test blieb auch in der Nachprüfung rot: `auftrag33-abgleich` (Fehler im Test, nicht in der App, Fehlerart T17). Behoben, danach 12 von 12 grün in Chromium und WebKit, dazu ein Prüfer für alle Browser-Tests.
- Zufalls-Tester: 3 neue Abläufe (unter Last), allein alle grün; sie bleiben als feste Tests.
- Neuer-Nutzer-Durchgang, Anzeige-, Design- und Fachwort-Prüfer: grün.
- Veröffentlichung (18.12.): Logik 4070, Browser 1165 bestanden (87 nur unter Last rot, allein grün). Drei Anläufe wurden vor der Sicherung angehalten, weil die Prüfungen W5, T19 und T20 fanden; erst der vierte war vollständig grün.
- Gegenprobe W4: ohne die Korrektur meldet der Anzeige-Prüfer „Over-Unders“ auf allen Bildschirmen.

## Vorschläge
Neue Ideen und Design-Ideen mit Bild: VORSCHLAEGE.md (AR–AX).

# Auftrag 52: Plan nach Zielen, Testwerte, Rückfragen, Scores, Design (13.12.)

**Stand:** Version 3.43.0. **3.43.0 ist live** (14.12., geprüft, ohne Startfehler). `entwicklung` ist gepusht; `main` ziehe ich erst nach deinem Wort nach.

**Vorab:** 3.40–3.42 sind auf `main` (origin/main = 87d8495).

## Was neu ist
| Teil | Vorher | Jetzt |
|---|---|---|
| 1a Schwimmtest | „Zeit 200 m Brust“ 2:31 wurde als Zeit gelesen. Gemeint war die Pace der Uhr. Ergebnis: Brust-Tempo 1:16/100 m | Passt ein Wert nicht zur Uhr oder liegt er über 20 % neben deinen Werten, fragt die App erst. Unmögliche Werte nimmt sie nie. Deinen Wert vom 8.12. kannst du mit Vorschau korrigieren. |
| 1b Offene Test-Teile | „so weit wie möglich“ hatte eine feste Meterzahl | keine feste Zahl, Summe mit „ca.“ |
| 2 Plan nach Zielen | Lauf-Qualität erst ab einem festen Datum, obwohl der Halbmarathon das nächste Ziel ist | Karte „Plan auf Halbmarathon ausrichten“ mit Vorschau. Ohne „Übernehmen“ ändert sich nichts. |
| 3 Hauptteil doppelt | unter 3 × 1 km stand noch „Hauptteil 22,4 min“ | nicht mehr angezeigt und nicht mitgezählt |
| 4 Scores-Fenster | lange Liste | Zahl mit Stufe, Verlauf, 3–4 Balken, eine Zeile „Was am meisten bringt“, Rest unter „Details“. Keine Zahl fehlt. |
| 5 Design | – | Fotos vorher/nachher, 3 kleine Angleichungen, neuer Prüfer (siehe unten) |
| Nachtrag 3 | Widersprüche in deinen Angaben blieben unbemerkt | einmal nachfragen, mit Vorschau (Räder, wie oft pro Woche, Kraul-Strecke) |

## Dein Plan vorher / nachher (Halbmarathon 4.4.)
Vorher waren es 11 Funde: Wochen ohne Lauf-Qualität, ein Schwerpunkt, der nicht zum Ziel passt, mehr harte Rad- als Lauf-Einheiten und ein Tapering, das nicht zur Distanz passt.

Mit „Übernehmen“ gibt es 0 Funde:
- Lauf-Qualität bis 4.4.: 7 → 12
- Rad-Qualität bis 4.4.: 9 → 5
- Schwimm-Qualität bis 4.4.: 2 → 1

Ein 3. Lauf pro Woche wäre gut, weil Fußball keinen Lauf ersetzt. In deiner Woche liegt aber jeder freie Tag neben einem Lauf oder Spiel. Deshalb fragt die Karte nur nach, ob du einen Tag tauschen kannst.

Prognose: „Ziel 1:50 (5:13/km), heute etwa 2:09. Bis zum Renntag ist das ambitioniert, aber möglich (Prognose 1:52:11 bis 2:12:05).“

## Ziel-Abdeckung (82 Test-Pläne: 4 Testnutzer und ein fester Wochenaufbau × Zielarten × A/B)
| Regel | bestanden |
|---|---|
| Qualität für das nächste Ziel | 99 % (1 Fund: Jugendlicher mit Fußball, Schwimmziel B, 2 Wochen ohne Schwimm-Qualität) |
| Vorrang der Zielsportart | 100 % |
| Koppellauf vor Triathlon | 98 % (2 Funde, Vorschlag AN) |
| Schwerpunkt passt zum Ziel | 100 % |
| Tapering nach Distanz und Priorität | 100 % |
| langer Lauf höchstens 40 % | 84 % (13 Funde, alle mit 3 Läufen pro Woche, Vorschlag AL) |
| Wettkampftempo aus VDOT | 100 % |

## Regeln (Nachtrag 1): 72 Regeln, 23 mit Plan-Prüfer
Gezählt werden nur Pläne, für die eine Regel gilt („gilt nur, wenn“). Alle Prüfer liegen bei 100 %, außer:

| Regel | Prüfer | bestanden | Fehler |
|---|---|---|---|
| Qualität passend zum Ziel | ja | 99 % (81/82) | Schwimmziel B, Jugendlicher |
| Koppellauf vor dem Triathlon | ja | 95 % (40/42) | Rad-Ziel B vor Langdistanz; fester Wochenaufbau |
| Langer Lauf höchstens 40 % | ja | 59 % (19/32) | Marathon/HM mit 3 Läufen |

Ohne Plan-Prüfer (49) sind Coach- und Text-Regeln, zum Beispiel Schlaf, Hitze oder Verpflegung. Teils prüfen andere Tests sie, etwa Kohlenhydrat-Laden und Abnehmen (`prognosis-race`, `auftrag44`). Der Passt-Prüfer findet nichts: Keine Regel steht im Plan, wenn sie für den Nutzer nicht gilt. Die ganze Liste steht in `docs/TRAININGSREGELN.md`.

## Nachtrag 2: je Punkt
| Punkt | Stand | Quelle |
|---|---|---|
| Vorrang für das nächste Ziel | neu | Spiering 2021, Bickel 2011 |
| Langer Lauf höchstens 40 % | neu | Daniels, Pfitzinger |
| Kohlenhydrate laden (über 90 min, 10–12 g/kg, unter 18 ohne g/kg) | neu | Thomas/Erdman/Burke 2016 |
| Jahresumfang langsam steigern | neu (ohne Prüfer, Vorschlag AM) | Friel |
| Tapering nach Distanz und Priorität | verbessert | Bosquet 2007, Mujika |
| Wettkampftempo aus VDOT | verbessert | Daniels |
| Teamsport ersetzt keinen Lauf vor Laufziel mit Zielzeit | verbessert | Daniels, Friel |
| VO2max im HM-Aufbau (alle 2–3 Wochen) | verbessert | Seiler, Coggan |
| Koppellauf nur vor Triathlon/Duathlon | verbessert | Friel |
| Wochen-Schwerpunkt passt zum Ziel | verbessert | dein Plan |
| Kraft: schwer + Sprünge | verbessert | Rønnestad 2014, Balsalobre-Fernández 2016 |
| Pacing im Rennplan | verbessert | Abbiss & Laursen 2008 |
| Abnehmen langsam, im Tapering kein Defizit | verbessert | Thomas 2016, IOC RED-S |
| Wiedereinstieg nach Verletzung | verbessert | Mujika & Padilla |
| 75–80 % locker | schon da | Seiler 2010, Stöggl & Sperlich 2014 |
| Übergangsphase, Intervall-Auswertung, Freiwasser | schon da | Bompa, Auftrag 38, Harris 2010 |

## Gefundene Fehler und Fehlerart (docs/fehlerarten.md)
| Fehler | Art | Prüfer |
|---|---|---|
| Pace als Zeit gelesen | E1 | alle Zeit- und Pace-Felder aller Tests |
| feste Zahl bei „so weit wie möglich“ | E2 | alle Tests |
| Hauptteil doppelt | P3 | viele Einheiten × Datenquellen |
| widersprüchliche Angaben | P4 | `profiledoubts` |
| Plan trainiert am Ziel vorbei | G1 | Ziel-Abdeckung, 82 Pläne |
| Regel ohne Prüfer oder am Nutzer vorbei | G2 | Regel-Tabelle und Passt-Prüfer |
| Vorschlag kommt nach „Übernehmen“ wieder | G3 | Test je Variante |
| Prüfung meldet Unbehebbares | G4 | gleiche Funktion für Prüfung und Korrektur |
| zwei Korrekturen drehen hin und her | G5 | alle Regeln auf denselben Plänen |
| Tapering-Anzeige ≠ Plan | G6 | eine Rechnung |
| „etwa ca.“ | G7 | Text-Prüfer |
| veralteter Schwerpunkt-Text | G8 | P4-Prüfer, Text-Prüfer |
| 6 deiner Läufe Feb.–Apr. mit alter Distanz (8,9 statt 9,1 km), gefunden vom Start-Test | P5 | Auffrischung rechnet neu (auch fest eingeplante), Test über viele Einheiten |
| Test-App nach dem Hochladen nicht erneuert (Cloudflare ohne Abschluss), Release hielt richtig an | T12 | Prüfung nach dem Test-Deploy |
| Test-Server stürzt ab, wenn der Browser eine Anfrage abbricht | T13 | `testserver-abbruch`: Abbruch an allen lesenden Stellen |
| „VON 100“ mit 9 px, Symbol 0 px, „Details“ ohne Pfeil | D1–D3 | Design-Prüfer, 6 Bildschirme × 2 iPhones × hell/dunkel |

## Start-Test hat etwas gefunden
Der 1. Veröffentlichungs-Versuch hielt vor der echten App an. Sechs deiner Läufe mit Halbmarathon-Tempo hatten noch die Distanz aus der alten Rechnung. Jetzt rechnet der Server solche Einheiten bei seinem nächsten Lauf neu: gleicher Tag, gleicher Ablauf, gleiche Dauer, nur die Distanz stimmt. Die Änderung kommt über den normalen Sync, ohne Coach-Meldung.

## Design
Fotos: `docs/design/a52-vorher/` und `docs/design/a52-nachher/` (Heute, Plan, Einheit, Coach, Scores, Mehr; iPhone SE und 15 Pro; hell und dunkel). Erklärung in `docs/design.md`.
Geändert habe ich nur Gefahrloses. Weitere Ideen stehen als Vorschläge AO–AQ in VORSCHLAEGE.md.

## Tests
- Pflichtlauf voll: Logik 3957 grün, Browser 1136 grün (Chromium und WebKit), 204 übersprungen. 44 Tests waren nur unter Last rot und allein grün.
- Start-Test mit Kopien der echten Daten: alle 3 Nutzer laden fehlerfrei, 0 Befunde.
- Mutationstest 98/168 = 58 % (vorher 57 %).
- Vergleich alte/neue Version: 243 Einheiten, 0 ungewollte Abweichungen.
- Design-Prüfer und Text-Prüfer grün.
- Die Veröffentlichung brauchte 5 Anläufe. Gestoppt haben sie P5 (siehe oben), einmal du (Pause), T12 und T13. Die echte App war dabei nie betroffen.

Neue Ideen: VORSCHLAEGE.md, AL–AQ.

# Auftrag 51, Schritt 7: Abschluss (13.12.)

**Stand:** **3.42.0 ist live.** Alle Schritte 1–7 sind fertig. `entwicklung` ist gepusht; `main` wird erst nach deinem Wort nachgezogen.

## Mutationstest
Er baut absichtlich kleine Fehler in die Rechen-Teile ein und prüft, ob die Tests sie finden.

**95/168 gefunden (57 %)**, so viel wie nach Schritt 3, also nicht gesunken. Werte je Teil: Felder 18, Zwei-von-drei 16, Zuordnung 15, Prognose 15, Plan 11, Ablauf 10 und Scores 10 (jeweils von 24).

## Gefundene Fehler je Prüfer (ganzer Auftrag)
| Prüfer | echte Fehler in der App | Fehler im Testen selbst |
|---|---|---|
| Feld-Prüfer | 5: Minus auf dem iPhone, Komma im Datum, 21 Felder ohne Grenzen, 10,4 → 10, unsichtbare Fehler (F1–F4) | – |
| Zufalls-Tester | 1: Essen-Datum „999999“ ließ einen Bereich abstürzen (F5) | 3 Fehlalarme des Testers (T6), 2 Funde beim Abbruch (T10), 5 Funde unter Last (T8). Alle 11 Abläufe bleiben als feste Tests. |
| Anzeige-Prüfer | 0 (alle Bildschirme, klein und groß, hell und dunkel) | – |
| Coach-Prüfung mit echten Daten | 8: Prüfer verfälschte Zahlen, Zahl oder Titel doppelt, Hinweis wiederholt, Ruhetag zu lang, „mit“ verloren, Chat-Antwort abgehackt, Oura an die KI (C2–C7, O1) | 1 Fehlalarm des Prüfers bei „/100 m“ (C8) |
| Vergleichslauf | 1: eigener Fehler, Reihenfolge der Bewertungs-Punkte hing am Wortlaut (K2) | 1: Erklärung zu grob (V1) |
| Watt-Tests | 2: Kommentar mitten in der Zeile schaltete Plan-Angaben ab (K1), E-Bike falsch zugeordnet | – |
| Mutationstests | Testlücken: Felder 8 → 18, Zwei-von-drei 12 → 16 und Prognose 11 → 15 von 24 | 1: Kommentare mitgezählt (M1) |
| Pflichtlauf und Veröffentlichung | – | 9: Seite-verlassen-Fenster (T1), fester Port (T4), zu viele Browser (T5), Test mit echter Wirkung (T7), fremde Last (T8, auch bei Logik-Tests), ein Server für mehrere Arbeiter (T9), Abbruch-Funde (T10), Schnelllauf ohne betroffenen Test (T11) |

Jede Fehlerart steht in `docs/fehlerarten.md` und hat einen eigenen Prüfer für die ganze Art.

Die meisten Fehlversuche bei Veröffentlichungen lagen am Testlauf, nicht an der App:
- 3.41.0 brauchte 5 Versuche.
- 3.42.0 brauchte 3 Versuche.
- Bei 3.42.0 kam nach dem Fehlversuch nur eine Test-Erwartung an den neuen Text dazu (T11).

Um Fehlschläge unter Last direkt zu verringern statt sie nur nachzuprüfen, gibt es Vorschlag AK.

# Auftrag 51, Schritte 5 und 6: Coach geprüft, Vorschläge AD–AG (13.12.)

**Stand:** Version **3.42.0**, **veröffentlicht am 13.12.** (3. Versuch). Erst Test-App, dann echte App mit Sicherung. Start-Test aller echten Nutzer ok, 10 Minuten ohne Startfehler. Pflichtlauf 70 min: 3898 Logik- und 1104 Browser-Tests bestanden.

**Warum erst im 3. Versuch:**
- Versuch 1: Der Rechner war 3× langsamer als sonst. Ein langer Logik-Test kam über seine Zeitgrenze (allein 25 s, grün). Für Logik-Tests gab es noch keine Nachprüfung. Jetzt gibt es sie (T8).
- Versuch 2: Ein Browser-Test erwartete noch die alte Kopfzeile der Chat-Antwort. Der Schnelllauf hatte ihn nicht ausgewählt. Jetzt nimmt er bei Coach-Änderungen alle Coach-Browser-Tests mit (T11, neu).

## 5. Coach geprüft
Geprüft wurden echte Nachrichten der letzten 30 Tage, alle echten Chat-Fragen und die Mitteilungen. Alles lief auf einer Kopie der Daten, die nur gelesen wurde (`scripts/coach-pruefung.ts`). Dazu kamen das Testlabor und die neuen Nachrichtenarten im Text-Prüfer.

| Was | vorher ohne Befund | nachher ohne Befund |
|---|---|---|
| Morgen-Nachrichten und Bewertungen (112), mit dem neuen Code neu erzeugt | 64 % | **100 %** |
| Chat-Fragen (20, alle seit Oktober; in den letzten 30 Tagen gab es keine) | 95 % | **100 %** |
| alle gespeicherten Nachrichten (193), so wie die App sie heute zeigt | 66 % | 71 % |

Alte Nachrichten werden nicht umgeschrieben. Die Fehler sind dort behoben, wo die Texte entstehen, und gelten für alle neuen Nachrichten.

**Beispiele vorher → nachher**
- Morgen: „… Heute ist kein Training geplant. Genieß den Ruhetag.“ (4 Sätze) → „… Heute ist Ruhetag, genieß ihn.“
- Bewertung, Titel „Langer Lauf 70 min“: „Mo 23.11.: 70 min, 10 km … Dauer passt: 70 von 70 min.“ → „Mo 23.11.: 10 km … Dauer genau wie geplant.“
- Etappenziel: „Laufen: Etappenziel erreicht, Schwellen-Pace 5:29/km (Ziel war 5:29/km).“ → „Laufen: Schwellen-Pace 5:29/km. Nächstes Etappenziel: 5:19/km.“
- Ruhepuls: „10 Schläge höher als normal“ wurde vom Zahlen-Prüfer zu „67 Schläge höher“ verfälscht → bleibt jetzt „10 Schläge höher“.
- Mitteilung: „Heute: Lange Ausfahrt 75 min, Kadenz-Blöcken, Schwimmtest …“ → „Heute: Lange Ausfahrt 75 min mit Kadenz-Blöcken und Schwimmtest …“
- Chat „Was steht heute an?“: endete beim Schwimmen mit „Einschwimmen:“ → jetzt mit der ersten Übung. Kopfzeile „Woche 13 (Block 3, Woche 4)“ → „Woche 13, 4. Woche im Block 3“.
- **Oura:** Beim Umformulieren durch die KI gingen Warnungen, Hinweise und Wochenrückblicke mit Oura-Werten an die KI. Jetzt geht keine Nachricht mit Oura-Werten mehr an die KI. Ein Test prüft alle Nachrichtenarten.

## 6. Vorschläge AD–AG
- **AD:** Lädst du dieselbe Schwimmdatei noch einmal, werden fehlende Bahnen und Lagen ergänzt. Zuordnung und eigene Werte bleiben.
- **AE:** Beim Rampentest kommen die Watt aus der besten Minute der Uhrdatei.
- **AF:** „Test fällig“ kommt mit Vorschlag. „Übernehmen“ macht eine passende Einheit zum Test.
- **AG:** Ab 4 Tests zeigt der Testverlauf eine kleine Kurve (oben = besser).

## Geprüft
- Vergleichslauf mit Kopien der echten Daten (243 Einheiten): 40 Abweichungen, alle nur in Bewertungstexten, alle mit genauer Ersetzung erklärt. Die neue Dauer wird dabei nachgerechnet.
- Text-Prüfer (`auftrag46-texte`) für alle neuen Texte, 428 Coach-Browser-Tests in Chromium und WebKit.

## Gefundene Fehler
| Prüfer | Fehler | Fehlerart | Behoben |
|---|---|---|---|
| Coach-Prüfung (echte Daten) | Ruhetag: Kernaussage mit 4 Sätzen | C5 (neu) | ein Satz; Test für 5 Personen × 14 Tage |
| Coach-Prüfung (Mitteilungen) | Kürzen ließ „mit“ weg, Einheiten mit Komma statt „und“ | C6 (neu) | Prüfer über alle Titel und Morgen-Mitteilungen |
| Coach-Prüfung (Chat) | Antwort endete mit „Einschwimmen:“, Klammer in Klammer | C7 (neu) | Test mit 4 Fragen × 5 Personen |
| Coach-Prüfung | Prüfer zählte „/100 m“ als doppelte Zahl | C8 (neu) | Prüfer korrigiert, echte Wiederholung bleibt Befund |
| Coach-Prüfung | Zahl oder Titel doppelt auf der Karte, Zahlen-Prüfer verfälschte Text, gleicher Hinweis zweimal, Oura an die KI | C2, C3, C4, O1 | behoben, je ein Prüfer |
| Vergleichslauf | eigener Fehler: neue Dauer-Formulierung verschob die Reihenfolge, „1000 m von geplant 1800 m“ fiel weg | K2 (neu) | Reihenfolge wird beim Erzeugen festgelegt |
| Pflichtlauf | Logik-Test unter Last zu langsam, ohne Nachprüfung rot | T8 | rote Logik-Dateien werden allein nachgeprüft |
| Pflichtlauf (Schnelllauf) | Browser-Test mit altem Wortlaut nicht ausgewählt | T11 (neu) | Coach-Änderung nimmt alle Coach-Browser-Tests mit |
| Logik-Test | AD-Test schrieb mit Zeitstempel in der Zukunft, die Ergänzung verlor | – | Test korrigiert |

# Auftrag 51, Schritt 4: Watt-Messung je Rad (12.12.)

**Stand:** Version **3.41.0**, **veröffentlicht am 13.12.** Ablauf: erst Test-App, dann echte App mit Sicherung. Vergleichslauf mit 243 Einheiten: 12 Abweichungen, alle erklärt. Start-Test aller echten Nutzer ok, 10 Minuten ohne Startfehler. Pflichtlauf 60 min: 3868 Logik- und 1100 Browser-Tests bestanden.

**Warum erst im 5. Versuch:** Die App hatte keinen Fehler, die Ursache lag jedes Mal am Testlauf selbst:
- Versuch 1: Neben dem Pflichtlauf lief ein zweiter Testlauf (T8).
- Versuch 2: Der Rechner war zeitweise stark ausgelastet (T8).
- Versuch 3: Drei Nachprüfungen liefen an einem gemeinsamen Test-Server (T9).
- Versuch 4: auf Jonahs Wunsch gestoppt. Der Abbruch hinterließ 2 falsche Funde (T10).

Für jede dieser Fehlerarten gibt es jetzt einen eigenen Prüfer:
- Der Pflichtlauf bricht ab, wenn schon ein anderer Testlauf läuft, und schreibt die Last des Rechners mit.
- Fehlschläge werden bis zu 300 Stück einzeln nachgeprüft, jede Nachprüfung mit eigenem Server.
- Nach einem Abbruch speichert der Zufalls-Tester keine Funde.

Im grünen Lauf sind 36 Tests unter Last zunächst gescheitert und haben allein bestanden.

## Was sich ändert
- Unter **Ausrüstung** gibt es je Rad bzw. Rolle eine Auswahl: **genau** (Wattmesser, Smart-Trainer), **ungenau** (nur geschätzt), **keine**. Das ersetzt „Wattmesser am Rad“ und „Smart-Trainer oder einfache Rolle“. Dieselbe Frage steht im Fragebogen.
- Genau: Watt zählen für Bewertung, Scores, FTP und Prognose. Ungenau: Watt nur als Hinweis („ca. 206 W (ungenau)“). Keine: keine Watt, auch keine Watt-Felder in der Einheit.
- Eine Umstellung gilt **ab heute**. Frühere Fahrten nur über „Auch frühere Fahrten neu bewerten“: erst Vorschau (wie viele Fahrten, Rad-Score und FTP vorher → nachher), dann bestätigen.
- Eine FIT-Datei mit Wattmesser oder Smart-Trainer zählt als gemessen, außer du hast „ungenau“ selbst gewählt. Das gilt für neu eingelesene Dateien.
- Bestehende Nutzer: nichts umgeschrieben. Ohne eigene Wahl gilt der bisherige Stand. **Nutzer 1 bleibt ungenau**, bis er umstellt.

## Geprüft
- Vergleichslauf mit Kopien der echten Daten (242 Einheiten, alle Nutzer): 12 Abweichungen, alle bei Nutzer 1 und nur das Wort „(geschätzt, ohne Wattmessung)“ → „(ungenau)“. Das ist mit genauer Ersetzung geprüft. Scores, Plan, Prognose, Stufen und Bestwerte sind gleich.
- Neue Tests: 33 Logik-Tests (alte Angaben, FIT-Gerät, Umstellen, rückwirkend, Plan, Bewertung, Fragebogen) und 6 Browser-Tests in Chromium und WebKit (auswählen, übernehmen, neu laden, gleicher Wert; Vorschau, Abbrechen, Bestätigen; nur E-Bike; Watt-Felder bei genau bzw. keine). Dazu Text-Prüfer für alle neuen Texte.

## Gefundene Fehler
| Prüfer | Fehler | Fehlerart | Behoben |
|---|---|---|---|
| Watt-Test (neu) | eigener Code: ein Kommentar mitten in der Zeile schaltete im Plan die Schwimm-Grundlage, „drinnen“ und den Rad-Namen ab, die Typprüfung war grün | K1 (neu) | korrigiert, Prüfer über den ganzen Code |
| Watt-Test (neu) | E-Bike stand in der Gravel-Zeile, gerechnet wurde es als Hauptrad: die Einstellung hätte nicht gewirkt | – | dieselbe Zuordnung wie die Rechnung |
| Vergleichslauf | eine Erklärung hätte alle Änderungen einer Bewertung freigegeben, nicht nur das eine Wort | V1 (neu) | Erklärung mit genauer Ersetzung, ganzer Text |


# Auftrag 51, Schritte 1 bis 3: Eingabefelder, feste Prüfer, schnellerer Pflichtlauf (12.12.)

**Stand:** Version **3.40.0**, **veröffentlicht am 12.12.** (Test-App, dann echte App mit Sicherung; Vergleichslauf 242 Einheiten, 0 Abweichungen; Start-Test aller echten Nutzer ok; 10 Minuten ohne Startfehler).

## 1. Minus auf dem iPhone
- Jedes Zahlenfeld, das unter 0 gehen kann, hat jetzt einen **±-Knopf** (Temperatur, Entkopplung, Temperatur-Abweichung). Grundlage sind die Grenzen in validate.ts, nicht eine Liste.
- Jedes Zahlenfeld kennt seine Grenzen. Ungültige Werte sind rot markiert.

## 2. Gefundene Fehler je Prüfer
| Prüfer | Fehler | Fehlerart | Behoben |
|---|---|---|---|
| Feld-Prüfer | Temperatur ohne Minus auf dem iPhone | F1 | ±-Knopf |
| Feld-Prüfer | Urlaubs-Datum „15,12“ abgelehnt | F1 | Komma wie Punkt |
| Feld-Prüfer | 21 Zahlenfelder ohne Grenzen | F2 | Grenzen aus validate.ts |
| Feld-Prüfer | Wettkampf-Temperatur 10,4 → still 10 | F3 | eine Nachkommastelle |
| Feld-Prüfer | Fehler in Satz-/Wiederholungsfeldern unsichtbar | F4 | rote Markierung |
| Zufalls-Tester | Essen-Datum „999999“ → Bereich stürzt ab | F5 (neu) | alle 9 Datumsfelder an einer Stelle abgesichert, Meldung |
| Anzeige-Prüfer | keine Fehler (alle Bildschirme, iPhone SE und groß, hell/dunkel) | A1–A6 | – |
| Pflichtlauf | WebKit-Tests hingen bis 110 s („Seite verlassen?“) | T1 | Fenster in WebKit bestätigen |
| Pflichtlauf | Tests mit fester Server-Adresse scheiterten im geteilten Lauf | T4 (neu) | Adresse je Teil, Unit-Test prüft alle Dateien |
| Pflichtlauf | 10 Browser auf 16 GB: Seiten laden nicht | T5 (neu) | Zahl der Browser nach Speicher |
| Mutationstests | Fehler in Kommentaren mitgezählt (Quote verfälscht) | M1 | Kommentare ausgenommen |
| Zufalls-Tester (Release-Lauf) | 3 Fehlalarme: WebKit meldet abgefangene Server-Fehler als Absturz; Prüfung mitten im Neuladen nach „Abmelden“ | T6 (neu) | Prüfer korrigiert, Selbsttest; Abläufe bleiben als feste Tests |
| Pflichtlauf | Logik-Test der Veröffentlichung setzte die Git-Marke und räumte Sicherungen echt auf | T7 (neu) | eigene Schritte, Unit-Test prüft das |

Alle Fehlerarten mit Prüfer: docs/fehlerarten.md.

**Zufalls-Tester:** 5 Testnutzer je 2 min in WebKit (10 min), 1 echter Fund (Essen-Datum). Der Ablauf läuft jetzt als fester Test mit. Frühere Funde waren Fehlalarme des Testers selbst (zu früh geprüft, Feld-Beschriftung, „Seite verlassen?“) und sind behoben.

## 3. Pflichtlauf
|  | vorher (3.39.0) | jetzt |
|---|---|---|
| Dauer voll | 1 h 47 min | **60 min** (Release-Lauf 78 min, siehe unten) |
| Dauer schnell | – | **7 min** |
| Logik-Tests | 3790 | **3823** |
| Browser-Tests | 988 | **1068** |
| Aufteilung | 1 Browser nacheinander | 4 Chromium + 2 WebKit, Logik mit 8 Arbeitern |

- **Schnell** (`node scripts/pflichtlauf.mjs --schnell`): alle Logik-Tests + Browser-Tests der Dateien, die seit der letzten Veröffentlichung geändert sind (gemessen: 7 min). Vorher verglich er mit main (bleibt bis zu deiner Freigabe zurück) und testete fast alles.
- **Voll**: Pflicht vor jedem echten Release, steckt in veroeffentlichen.mjs.
- Unter Last gescheiterte Tests werden nachgeprüft (diesmal 24, alle grün). Mehr als 60 gilt sofort als rot.
- Der Release-Lauf brauchte 78 min: die zwei langen Prüfer lagen im selben WebKit-Teil (41 min), und 16 Tests wurden einzeln nacheinander nachgeprüft (25 min). Jetzt laufen die langen Prüfer als eigener Teil, sobald ein Chromium-Teil fertig ist, und die Nachprüfung mit 3 Arbeitern. Geprüft wird gleich viel.
- Kein Test gelöscht. Der Knöpfe-Test ist in einzelne Tests je Bildschirm geteilt (prüft dasselbe).

**Die 20 langsamsten Dateien** (Rechenzeit):
| s | Datei |
|---|---|
| 720 | e2e webkit auftrag51-zufall |
| 600 | e2e chromium auftrag15-many |
| 592 | e2e chromium auftrag39-rundgang |
| 399 | unit longitudinal24 |
| 396 | unit longterm21 |
| 365 | unit longterm30 |
| 353 | e2e webkit layout |
| 338 | e2e webkit auftrag51-feldpruefer |
| 278 | e2e webkit auftrag17-many |
| 255 | e2e webkit auftrag39-rundgang |
| 240 | e2e chromium auftrag51-zufall |
| 215 | e2e chromium auftrag51-feldpruefer |
| 212 | unit auftrag20-gross |
| 210 | e2e webkit auftrag19-many |
| 209 | e2e chromium auftrag39-knoepfe |
| 197 | unit auftrag19-gross |
| 190 | unit auftrag17-many |
| 187 | e2e webkit auftrag15-many |
| 162 | e2e chromium auftrag37 |
| 136 | e2e webkit auftrag39-zeit |

## 4. Mutationstests (Test-Prüfer)
Je Bereich 24 kleine eingebaute Fehler (Vergleich, Rechenzeichen, Zahl, und/oder). Gezählt: wie viele die schnellen Tests finden.
| Bereich | vorher | nachher |
|---|---|---|
| Plan | 11/24 | 11/24 |
| Ablauf | 9/24 | 10/24 |
| Zuordnung | 15/24 | 15/24 |
| Scores | 10/24 | 10/24 |
| Prognose | 11/24 | 15/24 |
| Zwei-von-drei | 12/24 | 16/24 |
| Felder | 8/24 | 18/24 |
| **Gesamt** | **76/168 (45 %)** | **95/168 (57 %)** |

- Neue Grenzwert-Tests: tests/unit/auftrag51-grenzen.test.ts (16): Zeit- und Tempo-Grenzen, Rückfragen bei unmöglichem Tempo, Zwei-von-drei, Schwimm-Zuschlag, Neopren, Ist einer Wiederholung.
- Korrektur des Prüfers: Fehler in Kommentaren wurden mitgezählt. Das ist behoben; beide Spalten sind mit dem korrigierten Prüfer gemessen.
- Noch schwach: Plan, Scores, Zuordnung. Viele der übrigen Fehler fallen nur in den langen Simulationen auf, die der Mutationstest aus Zeitgründen nicht startet. Ein Teil ist gleichwertig (ändert das Ergebnis nicht). Weitere Tests: im nächsten Auftrag, die Quote darf nicht sinken.

---

# Auftrag 50, Schritt 4: Vorschläge AA bis AC (11.12.)

**Stand:** Version **3.39.0** – Schritt 4 von 4, **veröffentlicht am 11.12.** (Test-App, dann echte App mit Sicherung; Start-Test aller echten Nutzer ok; 10 Minuten ohne Startfehler). Pflichtlauf grün: 3790 Unit-, 988 Browser-Tests, Dauer 1 h 47 min. **Auftrag 50 ist damit fertig.** `main` bleibt auf 3.35.0, bis du bestätigst.

- **AA Test-Werte aus der Uhr:** Nach dem Einlesen eines Tests zeigt der Ablauf „So habe ich deine Uhrdaten zugeordnet“ mit den Test-Werten (z. B. Zeit 400 m, Ø Pace der 30 min). „Passt“ trägt sie ein, „Anpassen“ springt ins Feld, „Nicht übernehmen“ lässt alles leer. Nur leere Felder, eigene Werte bleiben. Hinter demselben Schalter wie Schritt 2 (`flag_watchmap`). Rampentest bleibt zum Eintippen.
- **AB Verlauf:** Unter „Zonen und Tests“ steht je Test-Art der Verlauf (neueste zuerst, höchstens 6) mit „besser/schwächer“ zum vorigen Test.
- **AC Test fällig:** Ist der letzte Test einer Sportart über 8 Wochen her und keiner geplant, steht „Lauftest fällig“ (Rad, Schwimmen) im Hinweis des Tages. Höchstens alle 14 Tage je Sportart, nur für Sportarten mit früherem Test.
- **Rückfallwege mit Test:** Datei ohne passende Runden, Wert außerhalb der Grenzen, Schalter aus, Fehler (Eintrag im Fehlerprotokoll, Einheit bleibt).
- **Tests:** tests/unit/auftrag50-vorschlaege.test.ts (6), tests/e2e/auftrag50-vorschlaege.spec.ts (7), Text-Prüfer „Vorschläge AA bis AC“.

## Vergleichslauf (alle echten Nutzer, Kopie)
237 Einheiten bis heute, 3.38.0 gegen 3.39.0: **0 Unterschiede.** Gewollt: Test-Werte aus der Uhr kommen nur nach „Passt“ und nur in leere Felder; Verlauf und „Test fällig“ ändern keine Einheit.

## Auftrag 50 im Überblick
- **Hinter dem Schalter `flag_watchmap`:** die neue Uhr-Zuordnung (Schritt 2), der Knopf „Uhrdaten neu zuordnen“ und die Test-Werte aus der Uhr (AA). Schalter aus = alles wie vorher.
- **Ohne Schalter:** Einfrieren (Schritt 1, Zurückrollen über die Vorversion; alle Anpassungen bleiben gespeichert), Lage und Übung (Schritt 3, nur beim Lesen umgedeutet), Verlauf (AB) und „Test fällig“ (AC).
- **Schwimmen vom 5.12. vorher/nachher:** siehe Schritt 2. **Stellen, die heutige oder vergangene Einheiten ändern konnten:** siehe Schritt 1.
- **Vergleichsläufe:** 3.36.0 3 erklärt, 3.37.0 0, 3.38.0 18 erklärt, 3.39.0 0 – nie ungeklärt.
- **Neue Ideen:** VORSCHLAEGE.md (AD–AG).


---

# Auftrag 50, Schritt 3: Lage und Übung getrennt (10.12.)

**Stand:** Version **3.38.0** – Schritt 3 von 4, **veröffentlicht am 11.12.** (Test-App, dann echte App mit Sicherung; Start-Test aller echten Nutzer ok; 10 Minuten ohne Startfehler). Pflichtlauf grün: 3783 Unit-, 974 Browser-Tests. `main` bleibt auf 3.35.0, bis du bestätigst.

**Vorher:** Eine Auswahl „Lage bzw. Art“ mit Kraul, Brust, Rücken, Delfin, Lagen, Technikübung und Beine. Brust-Beine oder Rücken-Technik ließen sich nicht eintragen.

**Jetzt:**
- Zwei Auswahlen: **Lage** (Kraul, Brust, Rücken, Delfin, Lagen) und **Übung** (normal, Technik, Beine, Arme). Das gilt für Wiederholungen und für Abschnitte.
- Unter „Lagen“ steht die Erklärung „Delfin, Rücken, Brust und Kraul nacheinander“.
- Die Lagen, die jemand selbst geschwommen ist, stehen oben. Wer nur Brust schwimmt, sieht Brust zuerst.
- Bewertung, Kraul am Stück, Pull-Tempo, Schwimm-Stufen und Scores nutzen Lage und Übung zusammen:
  - Technik und Beine zählen nie als Kraul.
  - Brust-Beine zählt als Beinarbeit.
  - Kraul Arme ohne Pull Buoy zählt nicht als Kraul ohne Hilfsmittel.
- Die Uhr-Zuordnung übernimmt die Lage von der Uhr und die Übung aus dem Plan.

**Bestehende Daten:**
- Alte Einträge werden beim Lesen umgedeutet: „Beine“ wird zu Kraul + Beine, „Technikübung“ zu Kraul + Technik.
- In der Datenbank wird nichts geändert. Erst wer eine Wiederholung ändert, speichert sie neu.
- Alte und neue Schreibweise ergeben dieselbe Bewertung; ein Test prüft das.

**Neue Tests:**
- Unit: tests/unit/auftrag50-lage-uebung.test.ts (8)
- Text-Prüfer: Lage und Übung
- Browser: 4 Tests in tests/e2e/auftrag50.spec.ts (Eingabe, Neuladen, alte Einträge, Reihenfolge, 320 px)
- Feld-Test Auftrag 29 läuft automatisch mit dem neuen Feld „Übung“

## Vergleichslauf = Probelauf der Umwandlung (alle echten Nutzer, Kopie)
237 Einheiten bis heute (Stand 11.12.), 3.37.0 gegen 3.38.0. **18 Unterschiede, alle erklärt:** Die Intervall-Auswertung von 18 Schwimmeinheiten hat das neue Feld „Übung“. Bei Nutzer 1 am 24.11. wurden 3 Wiederholungen „Technikübung“ zu Kraul + Technik. Feld für Feld geprüft: Urteile, Strecken, Zeiten, Pace und Zuordnung sind gleich. Scores, Prognosen, Schwimm-Stufen und Bestwerte sind unverändert.


---

# Auftrag 50, Schritt 2: Uhrdaten richtig in den Ablauf (10.12.)

**Stand:** Version **3.37.0** – Schritt 2 von 4, **veröffentlicht am 10.12.** (Test-App, dann echte App mit Sicherung; Start-Test aller echten Nutzer ok; 10 Minuten ohne Startfehler). Pflichtlauf grün: 3774 Unit-, 966 Browser-Tests. Ein Lauf hielt vorher an einem Konto-Test an (las den Speicher während des Neuladens nach der Anmeldung; Test korrigiert, kein App-Fehler). `main` bleibt auf 3.35.0, bis du bestätigst.

## Schwimmen vom 5.12.: vorher und nachher
Plan: 200 m Brust · 4 × 25 m Technik · 4 × 100 m Kraul · 5 × 150 m Pull Buoy · 2 × 100 m Brust · 100 m Brust. Uhr: 1.250 m in 26 Stücken.

| Teil | Vorher (alter Weg, nur Uhr) | Nachher |
|---|---|---|
| Einschwimmen 200 m | leer; die 175 m galten als 1. Kraul-Wiederholung „zu hart“ | 25 + 175 m (mit kurzer Pause) |
| Technik 4 × 25 m | leer | 25 · 25 · 25 · 25 m |
| 4 × 100 m Kraul | 175 m „zu hart“, 100 m, 2 × 75 m „kürzer“, dazu 2 × 50 m „zusätzlich“ | 100 · 50 + 25 + 25 · 50 + 25 + 25 · 75 + 25 m |
| 5 × 150 m Pull Buoy | 5 × „kürzer“ (75, 50, 50, 75, 50 m) | 75 + 75 · 50 + 50 + 25 + 25 · 75 + 50 + 25 m, 2 fehlen |
| 2 × 100 m Brust | 2 × „kürzer“ (50 m) | fehlen |
| Ausschwimmen 100 m | leer | 50 + 50 m |

Nachher gilt mit Lage je Bahn aus der Datei (nachgebaut wie die Datei vom 5.12.: 300 m Brust). In deiner gespeicherten Aufzeichnung vom 5.12. fehlt die Lage je Runde. Deshalb wird sie nicht automatisch neu zugeordnet. Du hast den Ablauf dort selbst eingetragen, das bleibt. Mit dem Knopf „Uhrdaten neu zuordnen“ siehst du die Vorschau und entscheidest selbst.

## Was neu ist
- Die Runden der Uhr kommen auf den ganzen geplanten Ablauf, vom Einschwimmen bis zum Ausschwimmen.
- Kurze Pausen (unter 30 s oder unter der geplanten Pause) gehören zur Wiederholung, zum Beispiel 50 + 25 + 25 m = 100 m.
- Die Sätze im Hauptteil dürfen in anderer Reihenfolge geschwommen sein.
- Was die Uhr nicht sieht (Beine mit Brett, Technik), gilt als „wie geplant“.
- Liegt die Gesamtstrecke innerhalb von ±10 %, gilt die Einheit als wie geplant gemacht.
- Nach dem Einlesen zeigt die Einheit „So habe ich deine Uhrdaten zugeordnet“ mit „Passt“, „Anpassen“ und „Rückgängig“.
- Laufen und Rad funktionieren genauso: Runden der Uhr bzw. erkannte Abschnitte bei automatischen Runden.

## Hinter dem Schalter
Die neue Zuordnung hängt an einem Schalter in den Server-Einstellungen (`flag_watchmap`, Betreiber: `POST /api/admin/flags {"watchMap": false}`). Ist er aus, wird nichts Gespeichertes gelesen und alles läuft wie vorher, ohne Update.

## Rückfallwege (jeder mit festem Test)
Diese Fälle laufen wie bisher und ändern nichts:
- Datei ohne Züge je Bahn
- Datei ohne Pausen
- Plan ohne Wiederholungen
- Schalter aus
- Fehler bei der Zuordnung (dazu ein Eintrag im Fehlerprotokoll)
- eigene Einträge
- nach „Rückgängig“ ordnet das Einlesen dieselbe Aufzeichnung nicht noch einmal zu

## Vergleichslauf (alle echten Nutzer, Kopie)
235 Einheiten bis heute, 3.36.0 gegen 3.37.0: **0 Unterschiede.** Das ist gewollt: Vergangene Einheiten werden nie automatisch neu zugeordnet. Die neue Zuordnung wirkt nur beim Einlesen neuer Dateien und über den Knopf „Uhrdaten neu zuordnen“ (mit Vorschau und Rückgängig).


---

# Auftrag 50, Schritt 1: Einheiten am Tag einfrieren (10.12.)

**Stand:** Version **3.36.0** – Schritt 1 von 4, **veröffentlicht am 10.12.** (erst Test-App, dann echte App mit Sicherung; Start-Test aller echten Nutzer ok; 10 Minuten ohne Startfehler). Pflichtlauf grün: 3751 Unit-, 954 Browser-Tests. Zwei Läufe hielten vorher an (Testdaten ohne Markierung „eigene Änderung“; Bildraten-Test unter Last, Entscheidung 777) – beides Tests, keine App-Fehler. Jeder Schritt wird einzeln getestet und veröffentlicht. `main` bleibt auf 3.35.0, bis du bestätigst.

## Dein Befund vom 5.12. („jetzt 1.800 m“)
Die Daten waren nie falsch (geplant 1.750 m, gemacht 1.250 m). Die Box „angepasst“ zeigte als Original den Stand von *vor* einer Stufen-Anpassung, die schon vor dem Trainingstag kam. Jetzt gilt: Was vor dem Tag angepasst wurde, ist das Soll des Tages. Die Box zeigt nur noch eigene Änderungen und Änderungen vom Tag selbst.

## Stellen, die heutige oder vergangene Einheiten ändern konnten, und wie sie jetzt geschützt sind
| Stelle | Vorher | Jetzt |
|---|---|---|
| Wochen-Deckel und Sonntags-Umfang (Plan-Pflege) | konnten am Montag bzw. Sonntag die Einheit desselben Tages kürzen | wirken erst ab morgen |
| Schwimm-Stufen-Anpassung | konnte die heutige Einheit ändern | erst ab morgen |
| Zonen-/Tempo-Neuberechnung | nach dem Basisplan-Datum: eine auf heute vorgezogene Einheit galt als „Zukunft“ | nach dem echten Tag der Einheit (auch nach Verschieben) |
| Coach-Analyse „Puls-Grenze“ | änderte auch heutige Läufe | erst ab morgen |
| Neu planen | begann heute, auch wenn heute schon eine Einheit stand | dann erst ab morgen |
| Anzeige „angepasst“ | Original von vor dem Trainingstag | Soll des Tages als Original |

**Eine Stelle für alles:** `applyAdjustments` (App, Coach und Server lesen den Plan darüber). Eine automatische Änderung, die am Tag der Einheit (0 Uhr Ortszeit) oder später entstand, wirkt auf diese Einheit nicht. Sie bleibt gespeichert, nichts wird gelöscht – ein Zurückrollen bleibt möglich.

**Ausnahmen:** deine eigenen Änderungen (Umwandeln, Verschieben, Kürzen, Original wiederherstellen, Rückgängig, Coach-Chat, angenommene Vorschläge) und der Tages-Schutz am Morgen (Ampel, Schmerz, Wiedereinstieg). Eine verpasste Einheit darf weiter automatisch nachrücken. Extra-Einheiten und Einheiten, die du auf heute verschiebst, funktionieren wie bisher.

**Heute** = Ortszeit, auch wenn die App über Mitternacht offen ist und bei der Zeitumstellung.

**Vergangene Einheiten wiederherstellen:** Seit 29.10. wurde der Basisplan bei keiner vergangenen Einheit umgeschrieben. Das Soll vom Trainingstag ist also erhalten; eine Datenkorrektur war nicht nötig.

## Vergleichslauf (alle echten Nutzer, Kopie)
235 Einheiten bis heute, alter Stand (3.35.0) gegen neuen: Soll, Anleitung, Ablauf, Intervall-Zuordnung und -Bewertung, Coach-Bewertung, Gemacht/Soll, Scores, Prognosen, Stufen, Bestwerte.

**1 Unterschied, erklärt:** Nutzer 2, Schwimmen am 24.11. Die Wochen-Auswertung vom Sonntag wurde erst am Dienstag um 6:10 Uhr nachgeholt und kürzte die Einheit desselben Tages von 800 auf 700 m. Neu gilt das Soll zu Tagesbeginn (800 m). Die Einheit wurde nicht gemacht: keine Bewertung, kein Score betroffen. Sonst keine Unterschiede (Scores, Prognosen, Stufen, Bewertungen gleich).

Der Vergleichslauf ist jetzt fester Schritt beim Veröffentlichen: ungeklärter Unterschied = kein Release.

## Tests
Neu: 19 feste Tests zum Einfrieren (alle Sportarten): automatische Änderungen ab dem Tag, eigene Änderungen, Morgen-Schutz, Verschieben, auf heute vorgezogen, Rückgängig/Original, Mitternacht mit offener App, Zeitumstellung März/Oktober, andere Zeitzone, nachgeholte Wochen-Auswertung, Zonen-/Tempo-Neuberechnung, Schwimm-Stufe, Plan-Pflege, Wochenumfang, Neu planen, Anzeige. Dazu Tests für den Vergleichslauf selbst.

Dauer: ganzer Veröffentlichungslauf 1 h 46 min (Unit-Tests ca. 25 min, Browser-Tests 1,1 h, Vergleichslauf unter 1 min, 10 min Beobachtung).

**Schalter:** Schritt 1 hat keinen eigenen Schalter (er ändert keine Daten, nur welche Anpassung wirkt). Zurück geht es mit dem normalen Zurückrollen auf 3.35.0; alle Anpassungen sind noch gespeichert. Die Uhr-Zuordnung (Schritt 2) kommt hinter einen Schalter.

---

# Auftrag 49: Tests verständlich, Textreste, Vorschläge Y und Z, für alle Nutzer (8.12.)

**Stand:** Version **3.35.0** – veröffentlicht am 8.12. (erst Test-App, dann echte App mit Sicherung; Start-Test aller echten Nutzer ok, auch vom alten Stand aus; 10 Minuten ohne Startfehler). Pflichtlauf grün: 3728 Unit-, 954 Browser-Tests. `main` bleibt auf 3.34.0, bis du bestätigst.

## Was vorhanden war und was geändert ist
| Punkt | Vorher | Jetzt |
|---|---|---|
| 1 Test-Einheiten | Test stand als normale Einheit da (Zonen, Tempo-Ziele), die Teile in Klammern, die Felder irgendwo unter den Gesamtwerten | Box „So läuft der Test“ mit A/B/C, Teile ohne festes Ziel, im Ablauf markiert mit eigenen Ergebnis-Feldern, Kopf „Test“. Nach dem Abhaken eine Ergebnis-Karte: Werte, Vergleich mit dem letzten Test, was sich ändert, „Rückgängig“ bzw. „Übernehmen“. Gilt für Schwimm-, Lauf- und Radtests. Am Vorabend: „Morgen Test: so geht's“. Kraul-Check → CSS-Test nimmt deine gewählte Test-Art. |
| 2 Textreste | z. B. „bergauf (zügig bergauf (Gefühl 6-7/10); Puls …)“, „((a) Kraul so weit …)“, „undefined m Kraul“, „Schwimm-Stufe bleibt (Stufe wiederholen)“, „Wie weit am Stück?: …“ | An der Quelle behoben. Der Text-Prüfer erkennt doppelte/verschachtelte Klammern, Klammern mit Wort aus der Überschrift, abgehackte Sätze und doppelte Satzzeichen. Danach 0 Funde in allen 6571 Einheiten der Test-Personen und 693 Einheiten deiner echten Daten (Kopie). |
| 3 Y | Extra-Einheit im Plan nur mit Dauer | „Gemacht: 45 min · 8,0 km · 5:38/km“ |
| 3 Z | Monatsrückblick nur im Coach | ein Satz in der Morgen-Mitteilung am 1., keine eigene Mitteilung |
| 3b Nachrichten | Hinweise ohne Einheit kamen einzeln | eine Nachricht pro Einheit, Hinweise ohne Einheit höchstens einmal am Tag gesammelt (Warnungen bleiben eigene) |
| 3b „erreicht“ | Stufenziel „erreicht“, obwohl Zonen etwas anderes sagten | eine Regel für Stufenziele, Zonen, Scores und Prognose |
| 3b Ziele | ferne Effizienz-Ziele, „m pro Herzschlag“ unklar | Ziel erst ab 80 % genannt, erklärt („du läufst sparsamer“) |
| 3b „Bereitlegen“ | kam abends um 21 Uhr bei jeder frühen Einheit | Ursache: alter Server lief bis 21:25. Jetzt nur bei Einheiten ab 2 h, um 19 Uhr |
| 3b Protokoll | Mitteilungen ohne Text gespeichert | Titel, Text (ohne Gesundheitswerte) und Auslöser im Admin-Bereich unter „Protokoll (7 Tage)“ |

**Wirklich neu** ist nur `shared/testguide.ts`: eine Beschreibung je Test-Art, aus der Box, Ablauf, Felder, Karte und Mitteilung lesen. Dazu eine Spalten-Erweiterung von `push_log` (Migration 0009). Alles andere steckt im vorhandenen Code.

## Bilder (iPhone, Testdaten, Kraul-Check)
| | Vorher (3.34.0) | Nachher (3.35.0) |
|---|---|---|
| Anleitung | ![](docs/previews/auftrag49/schwimmtest-anleitung-vorher.png) | ![](docs/previews/auftrag49/schwimmtest-anleitung-nachher.png) |
| Ablauf mit Test-Feldern | ![](docs/previews/auftrag49/ablauf-testfelder-vorher.png) | ![](docs/previews/auftrag49/ablauf-testfelder-nachher.png) |
| Nach dem Abhaken | ![](docs/previews/auftrag49/ergebnis-karte-vorher.png) | ![](docs/previews/auftrag49/ergebnis-karte-nachher.png) |

## Nebenbei gefundene Fehler (behoben)
- Nach dem Abhaken zeigte das Fenster den alten Stand (Test-Auswertung kam erst danach).
- Im Kraul-Check stand Teil A im Ablauf zuletzt.
- Ein lockerer Lauf hatte als „Warum“ „Kurze Reize im Wettkampftempo“ (alter gespeicherter Text).

## Tests
Neu: Test-Anleitung für alle 8 Test-Arten, Ergebnis-Karte (übernommen → rückgängig → übernehmen, ungewöhnliche Werte, fehlende Werte), Text-Prüfer über alle Einheiten, Sammel-Nachricht, Regel „erreicht“, Mitteilungen (Vorabend-Test, „Bereitlegen“ um 19 Uhr, Monatsrückblick am 1., Protokoll ohne Gesundheitswerte). Im Browser (WebKit und Chromium): Werte eintippen wie ein Mensch, neu laden, gleiche Zahl; Karte; Extra-Zeile.

---

# Auftrag 48: Start wie eine echte App, eine Ansicht für alle Einheiten, Weitere Werte, Vorschläge U–W (5.12.)

**Stand:** Version **3.34.0** – veröffentlicht am 5.12. (erst Test-App, dann echte App mit Sicherung; Start-Test aller 3 echten Nutzer ok, auch vom alten Stand aus; 10 Minuten ohne Startfehler). `main` bleibt auf 3.33.0, bis du bestätigst.

## Was vorhanden war und was geändert ist
| Punkt | Vorher | Jetzt |
|---|---|---|
| 1 Start | Die App öffnete dort, wo sie zuletzt war (auch eine andere Plan-Woche, offenes Fenster) | Nach einem Neustart oder über 30 min Pause: Heute, Plan auf dieser Woche, Fenster zu, oben. Kurzer Wechsel: alles bleibt. Link bzw. Mitteilung gewinnt. Angefangene Extra-Einheit und Coach-Text bleiben. |
| 2 Extra-Einheit | Eigene, ältere Seite ohne Bewertung, Uhrzeit und Rückgängig | Gleiche Ansicht wie eine Plan-Einheit (Kopf, Ablauf, Gesamtwerte, Coach-Bewertung, Gefühl). Titel, Uhrzeit, Entfernen unter „Mehr“. Bewertung auch ohne Soll. Alte Extra-Einheiten unverändert übernommen. |
| 3 Weitere Werte | Wiederholungen und Abschnitte hatten verschiedene Felder | Eine Liste je Sportart für alle Teile. Wichtiges oben, der Rest unter „Weitere Werte“. Laufen: Schrittfrequenz, Schrittlänge, Bodenkontakt, Watt, Höhenmeter, max. Puls, Anstrengung, Untergrund, Notiz. Rad: Trittfrequenz, NP, Watt, Höhenmeter, max. Puls, Anstrengung, Notiz. Schwimmen: Züge pro Bahn, SWOLF, Lage, Hilfsmittel, Puls, Anstrengung, Notiz. Kraft: neu Anstrengung je Übung (zählt für die Steigerung). |
| 3b Reihenfolge | Laufen: Dauer → Strecke → Pace | Überall Strecke → Pace bzw. Tempo → Dauer, auch bei den Gesamtwerten. Zwei eintragen, das dritte rechnet die App (grau „berechnet“). Werte aus dem Plan stehen grau mit „aus dem Plan“. |
| 3c Extra = Plan | Intervalle von Extra-Einheiten ohne Bewertung | Belastung, Scores, Prognose, Bestwerte, Stufen, Zuletzt und Bewertung gleich wie bei einer Plan-Einheit (Test vergleicht beide). Weitere Werte fließen in die Gesamtwerte und den Coach (z. B. Schrittfrequenz in Intervallen). |
| U | – | Tempo je Lage (Kraul, Brust, Pull Buoy) unter Zonen und Tests: Ziel und gemessen |
| V | – | Monatsrückblick am 1. des Monats, wie der Wochenrückblick |
| W | Zonen-Hinweis bei jeder passenden Bewertung | höchstens einmal pro Woche und Sportart |

**Wirklich neu** sind nur `shared/partfields.ts` (eine Feldliste statt zwei) und `web/src/startview.ts` (Start-Regel). Alles andere steckt im vorhandenen Code.

## Bilder (iPhone, Testdaten)
| | Vorher (3.33.0) | Nachher (3.34.0) |
|---|---|---|
| Extra-Einheit eintragen (Ablauf direkt dabei) | ![](docs/previews/auftrag48/extra-hinzufuegen-vorher.png) | ![](docs/previews/auftrag48/extra-hinzufuegen-nachher.png) |
| Gespeicherte Extra-Einheit öffnen | ![](docs/previews/auftrag48/extra-ansicht-vorher.png) | ![](docs/previews/auftrag48/extra-ansicht-nachher.png) |
| Abschnitt mit „Weitere Werte“ | ![](docs/previews/auftrag48/abschnitt-vorher.png) | ![](docs/previews/auftrag48/abschnitt-nachher.png) |
| Neustart nach anderer Plan-Woche | ![](docs/previews/auftrag48/neustart-vorher.png) | ![](docs/previews/auftrag48/neustart-nachher.png) |

## Zusammengeführt bzw. entfernt (Punkt 5)
- Feldlisten der Abschnitte und Wiederholungen → eine Liste (`shared/partfields.ts`).
- Extra-Einheit: eigene Seite → Bausteine der Plan-Einheit; alte Felder-Handler entfernt.
- Zwei von drei: gilt jetzt auch für die Gesamtwerte, mit derselben Regel wie im Ablauf.
- „Ansehen“ im Coach öffnet auch Extra-Einheiten.
- Hilfsmittel-Namen: aus einer Liste statt doppelt.
- Unbenutzter Code entfernt: `closeIfOpen`, `parseClock`, `SOURCE_NAMES`, alte Felder-Liste in `session.ts`.
- **Bleibt getrennt:** Die Zeile einer Extra-Einheit im Plan ist eine eigene, einfachere Zeile. Sie sieht gleich aus, hat aber keine Anleitung und kein Soll.

## Nebenbei gefundene Fehler (behoben)
- Ein neu geöffnetes Fenster begann an der Scroll-Stelle des vorigen (z. B. nach „Speichern“ unten).
- Von Hand eingetragene Höhenmeter kannte der Coach nicht (nur die der Uhr).
- Beim Tippen wurden Zwischenstände gespeichert, die nicht zusammenpassten (Strecke „1“ zu Dauer „50“).
- Werte aus dem Plan sahen aus wie selbst eingetippt.
- Monatsrückblick: Fitness ohne Vergleich wird nicht genannt.
- Strecke eintragen und gleich danach auf einen Knopf tippen (z. B. Anstrengung): das Antippen ging verloren, weil das Fenster genau dazwischen neu gezeichnet wurde. Jetzt wartet das Neuzeichnen, bis der Finger los ist.

## Tests
Eintippen wie ein Mensch, neu laden, gleiche Zahl in Liste und Coach, für alle Teil-Felder in Laufen, Rad und Schwimmen (WebKit und Chromium). Dazu: nur Pace tippen → Dauer gerechnet, Strecke ändern → Dauer neu, Start-Regeln, Entwürfe, neues Fenster oben, Tempo je Lage, Monatsrückblick und Schrittfrequenz im Text-Prüfer, Zonen-Hinweis einmal pro Woche, Extra- und Plan-Einheit gleich.

---

# Auftrag 47: eine Nachricht pro Einheit, Wochenrückblick mit Bedeutung, Morgen-Mitteilung, Intervalle nach Strecke (3.12.)

**Stand:** Version **3.33.0** – veröffentlicht am 4.12. (erst Test-App, dann echte App mit Sicherung; Start-Test aller 3 echten Nutzer ok, auch vom alten Stand aus; 10 Minuten ohne Startfehler). `main` bleibt auf 3.32.0, bis Jonah bestätigt.

## Was vorhanden war und was geändert ist
| Punkt | Vorhanden | Jetzt |
|---|---|---|
| 1 Intervalle | Name immer nach der Zeit, ähnliche Sätze galten als „zusätzlich“ und „ohne“ | Name nach der Strecke, wenn danach trainiert wurde. Ähnliche Sätze: „4 × statt 3 ×“. Alle Sportarten. |
| 2 Coach | Jede Neuigkeit eine eigene Nachricht, Korrekturen mit „Korrigiert …“ | Eine Nachricht pro Einheit, das Wichtigste in einem Satz, Rest beim Antippen, klein „aktualisiert“ |
| 3 Morgen | feste Uhrzeit, oft „Morgenwerte fehlen“ | höchstens eine, wartet auf Ring oder Uhr, Hinweis nur bei Handeingabe |
| 4 Wochenrückblick | Zahlen ohne Einordnung | jede Zahl mit Bedeutung und Vergleich, auch in Fortschritt, Coach und Belastungswerten |
| 5 Texte | erst bei der Anzeige bereinigt | an der Quelle und beim Speichern sauber, KI-Kontext ebenso |
| 6 R und S | Pull-Buoy-Ziel = Kraul-Ziel, Rad-Strecke in m | eigenes Pull-Buoy-Tempo, Rad-Strecke in km |
| 6b Coach-Tab | Schnellantworten immer sichtbar | beim Hochscrollen weg, unten oder beim Antippen des Eingabefelds wieder da |

**Wirklich neu** sind `shared/coach/onemsg.ts` (Nachrichten zusammenfassen), `shared/coach/weekly.ts` (eine Rechnung für Coach und Mitteilung) und `shared/meaning.ts` (Bedeutung der Werte). Dafür gab es bisher keine zentrale Stelle. Alles andere ist im vorhandenen Code geändert.

## Vorher / nachher (Kopie deiner echten Daten, Gesundheitswerte ausgeblendet)
**Lauf 2.12.**
- Vorher: „Bewertung aktualisiert: Lauf 4 × 3:06 min Schwelle“, „Korrigiert … zusätzlich 4 × 3:06 min Schwelle, ohne 3 × 3 min Schwelle“
- Nachher: **„Lauf 4 × 600 m Schwelle“**: „Mi 02.12.: 37 min, 6 km, 6:11/km … Alle 4 Intervalle im Zielbereich (Puls), dabei schneller als geplant.“ Beim Antippen: „4 × statt 3 × 3 min Schwelle (600 m in etwa 3:06 min) – mehr Schwelle-Zeit (12 statt 9 min), gut.“

**Schwimmen 1.12.**
- Vorher: 4 Nachrichten in etwa einer Minute (Bewertung, Tempo angepasst, Schwimm-Stufe, Neuer Bestwert)
- Nachher: **1 Nachricht**: „Di 01.12.: 42 min, 1000 m … 3 von 5 Intervallen schneller als geplant, dabei locker, gleichmäßig.“ Der Rest steht beim Antippen.

**Wochenrückblick 29.11.**
- Vorher: „Deine Woche: 4 von 9 Einheiten und 2 extra, 51 % der geplanten Belastung … Woche 12: 24 % weniger Umfang … etwa 6,1 h … Nächste Woche: 11 Einheiten, 9,8 h“
- Nachher: „4 von 8 Einheiten geschafft und 2 extra. Fitness gestiegen: 27,2 → 27,8 (+2 %). Schnellster Lauf ab 5 km seit Oktober: 6:24 → 6:00/km. Nächste Woche 15 % weniger (ca. 10,5 statt 12 h), weil du zuletzt ca. 5 h pro Woche trainiert hast.“
- Neu gerechnet mit dem heutigen Plan-Stand, deshalb andere Einheiten-Zahlen als damals.

**Pull Buoy:** gemessen aus 4 Einheiten 2:35/100 m (Kraul 2:39).

## Simulierte Woche der Mitteilungen für Nutzer 1 (26.11.–2.12.)
Annahme: Die Ring-Werte kommen um 9:00 Uhr an.

| Tag | Vorher (3.32.0) | Nachher (3.33.0) |
|---|---|---|
| Do 26.11. | 07:10 „… Morgenwerte noch offen“ | 09:00 Ampel + „Lockerer Lauf 35 min mit Steigerungen steht an. Diese Woche schon 3 von 8 geschafft.“ |
| Fr 27.11. | 07:10 „… Die Morgenwerte fehlen noch“ | 09:00 Ampel + „Heute: Fußball: Spiel (90 min), Lockeres Rad am Morgen 30 min (Rolle). Zuletzt am Di: Kraft Ganzkörper 30 min.“ |
| Sa 28.11. | 09:00 Ampel + Plan | 09:00 Ampel + „Ruhetag, gute Erholung. Noch 127 Tage bis Halbmarathon.“ |
| So 29.11. | 09:00 Ampel + Plan | 09:00 Ampel + „Schwimmen: 100-m-Stücke Kraul, 1.500 m (55 min) steht an. Diese Woche schon 4 von 8 geschafft.“ |
| So 29.11. | 19:30 „… Fitness +0,6. Nächste Woche: 12 Einheiten, 10,9 h. Woche 12: 24 % weniger Umfang.“ | 19:30 „4 von 8 Einheiten geschafft und 2 extra. Fitness gestiegen: 27,2 → 27,8 (+2 %). Nächste Woche: 12 Einheiten, 11 h.“ |
| Mo 30.11. | 07:10 „… Die Morgenwerte fehlen noch“ | 09:00 Ampel + „Heute: Fußball-Training (90 min), Lockerer Lauf 40 min, Rad-Intervalle 1×12 min Sweet Spot (44 min).“ |
| Di 01.12. | 07:10 „… Kurz die Morgenwerte eintragen?“ | 09:00 Ampel + „Auf dem Plan: Schwimmen: 100-m-Stücke Kraul, 1.250 m (47 min), Kraft Ganzkörper 30 min.“ |
| Di 01.12. | 17:45 Schwimmsachen | 17:45 Schwimmsachen |
| Mi 02.12. | 07:10 „… Morgenwerte noch offen“ | 09:00 Ampel + „Lauf-Intervalle 3×3 min (38 min) steht an. Diese Woche schon 2 von 12 geschafft.“ |
| Mi 02.12. | 21:00 Ausfahrt morgen | 21:00 Ausfahrt morgen |

Die Anzahl bleibt bei 10, aber nie mehr „Morgenwerte fehlen“ und jeden Morgen genau eine. In der Wochen-Mitteilung fehlt hier das „x % weniger“, weil die gespeicherte alte Wochen-Notiz den vorherigen Umfang nicht kennt. Ab dem nächsten Sonntag steht es drin.

## Bilder
Coach unten und beim Hochscrollen (WebKit, iPhone-Größe): [unten](docs/previews/auftrag47/coach-unten.png) · [hochgescrollt](docs/previews/auftrag47/coach-hoch.png)

## Tests
- Einheiten-Tests: 3689 grün (1 übersprungen), darin Coach-Prüfer, Text-Prüfer und 22 neue Tests für Auftrag 47.
- Browser-Tests (Chromium und WebKit, iPhone-Größe): 920 grün, 160 übersprungen (Server-Tests nur mit Server). Neu: Schnellantworten beim Hochscrollen, Eingabefeld, „Bewegung reduzieren“, Tab-Wechsel, eine Nachricht pro Einheit, Rad in km.
- Echte Daten (Kopie): alle Nutzer laden und starten fehlerfrei, Plan-Check ohne Befund.
- Große Simulation (Auftrag 36): 107 von 107 Fällen grün (23 Dateien). Vitest meldete am Ende eine eigene Zeitüberschreitung bei hoher Last, kein Test war betroffen.
- **Vor dem Veröffentlichen gefunden und behoben** (der erste Lauf hielt an): Bei „Abhaken ohne Werte“ lautete die Kernaussage „Gut geschlafen“, jetzt geht es um die Einheit. Bei zwei neuen Bestwerten in einer Einheit (Kraul und Pull Buoy) fehlte der zweite, jetzt stehen beide da.
- Zwei Prüfer waren zu streng und wurden angepasst: „3:15/100 m“ galt als geschwommene Strecke, und die Simulation verbot Punkte in einer Krankheitswoche auch nach Training. Sie war mit 3.32.0 genauso rot.

---

# Auftrag 46: Intervalle, Dauer, weniger Text, Mitteilungen, Verbindungen (2.12.)

**Stand:** Version **3.32.0** – veröffentlicht am 2.12. (erst Test-App, dann echte App mit Sicherung; Start-Test aller 3 echten Nutzer ok, auch vom alten Stand aus; 10 Minuten ohne Startfehler). `main` bleibt unverändert, bis Jonah bestätigt.

## Wichtig: zwei Ursachen waren anders als vermutet
| Thema | Vermutet | Gefunden (an einer Kopie der echten Daten) |
|---|---|---|
| „bereitlegen“ um 21 Uhr | alte Antwort `timeOfDay = morning` | `timeOfDay` war in allen Sicherungen seit 8.11. leer. Die App las die **Pace „7:21–7:55/km“ als Uhrzeit 07:21**. Freitags kam zusätzlich der feste Morgen-Platz (06:30) dazu. Beides behoben, `timeOfDay` ist trotzdem wie gewünscht abgesichert. |
| Kraul-Ziele | zwei Rechnungen | Stimmt. Dazu ging die neue CSS verloren: am 25.11. 2:50 → 2:39, danach wieder 2:50, weil der Wert noch als „geschätzt“ galt. Behoben; der Trend darf neu rechnen. |

## Was vorhanden war und was geändert ist
| Punkt | Vorhanden | Jetzt |
|---|---|---|
| 1 Layout | Abzeichen neben dem Text, halb durchsichtige Kopfzeile | Abzeichen eigene Zeile, Kopfzeile deckend, Coach unten feste deckende Leiste, keine Karte in der Karte. Der Breiten-Test (60 %) fand noch eine enge Stelle im Wettkampf-Pacing, behoben. |
| 2 Intervalle | Zuordnung nach Position | Zuordnung nach Inhalt (Laufen, Rad, Schwimmen; Kraft nach Übung). „Reihenfolge anders“, „1 × statt 2 ×“, „nicht eingetragen“ mit „gemacht“ / „ausgelassen“. |
| 3 Zielwerte | drei Kopien der Schwellen | eine Quelle. Pull Buoy war fest 3 s langsamer angesetzt (ohne Begründung), jetzt gleich wie ohne. „Schneller, locker“ statt „zu hart“; die vorhandene Vorschlags-Karte schlägt auch Pace, CSS und FTP vor. |
| 4 Zwei von drei | keine Berechnung | `shared/triple.ts` (neu, für Wiederholungen und Abschnitte). Widerspruch fragt „Zeit inklusive Pause?“, speichert trotzdem. |
| 5 Text | Wiederholungs-Prüfer | Text-Regeln in CLAUDE.md, `shared/texttidy.ts` (neu), Text-Prüfer im Einheiten- und im Browser-Test |
| 6 Mitteilungen | siehe oben | Abwechslung mit echten Daten, 7 Tage kein gleicher Text, Morgen nur mit Neuem, Warnungen zusammengefasst, gestrige Warnung kommt nicht mehr am nächsten Morgen. Einmalige Frage, ob das Morgen-Zeitfenster weg soll. |
| 7 O und Q | Regeln und Daten da | Wetter-Fragen im Coach, bis zu 4 Saison-Zeiträume. P später. |
| 9 Verbindungen | Erneuern nur beim Abruf, jeder Fehler = „neu verbinden“ | nur bei echter Ablehnung; sonst mehrere Versuche und „vorübergehend gestört“; nachts vorab erneuern; letzter erfolgreicher Abruf sichtbar. **Zusätzlich gefunden:** Gleichzeitige Abrufe konnten ein einmal gültiges Token verlieren. Das kann die Oura-Trennung im November erklären, beweisen lässt es sich nicht mehr. |
| 9 Betreiber | nur Listen | `server/src/operator.ts` (neu): Sammel-Nachricht höchstens einmal am Tag, Dringendes sofort, Liste „Zu prüfen“ im Admin-Bereich. Keine Namen, keine Gesundheitsdaten. |

## Text-Prüfer
- 401 gespeicherte Coach-Nachrichten aller echten Nutzer: vorher 54 mit Befund, jetzt **0**. Umgeschrieben wird bei der Anzeige, die Datenbank bleibt unverändert. Häufigste Funde: interne Wörter, „Frauen“ bei Männern (8×), Widerspruch „länger“ / „so gut wie dein Bestwert“ (3×).
- Browser-Tour und Quelltext: „Reiz“ an 5 Stellen umgeschrieben (Fortschritt, Lexikon, zwei Plan-Texte, Coach-Bewertung).
- 12 Test-Nutzer (Coach-Nachrichten, Titel, 7 Tage Mitteilungen): 0 Befunde. Gegenprobe: Der Prüfer findet die alten Texte.

## Bilder (vorher / nachher)
- Kopf: [kopf](docs/previews/auftrag46/kopf-vorher-nachher.png)
- Ablauf mit getauschten Sätzen: [ablauf](docs/previews/auftrag46/ablauf-vorher-nachher.png)
- Coach-Nachrichten und Leiste unten: [coach](docs/previews/auftrag46/coach-vorher-nachher.png)

## Simulierte Woche für Nutzer 1 (23.–29.11., Kopie der echten Daten)
Gerechnet mit dem heutigen Plan-Stand. Deshalb deckt sich „vorher“ nicht genau mit dem, was wirklich kam.

**Vorher (3.31.0): 12 Mitteilungen**

| Zeit | Titel | Text |
|---|---|---|
| Mo 23.11. 07:10 | Guten Morgen | Noch keine Morgenwerte, kurz eintragen? Heute: Fußball-Training (90 min), 07:21 Langer Lauf 70 min (70 min) |
| Di 24.11. 07:10 | Guten Morgen | Noch keine Morgenwerte, kurz eintragen? Heute: Schwimmen: Kraul lernen, Stufe 5: 100-m-Stücke Kraul · Technik (1.750 m) (60 min), Kraft Ganzkörper 30 min (30 min) |
| Di 24.11. 09:00 | 🔴 Ampel rot | (Gesundheitswert hier ausgeblendet). Heute Ruhe oder ganz locker. |
| Di 24.11. 17:45 | Bald: Schwimmen: Kraul lernen, Stufe 5: 100-m-Stücke Kraul · Technik (1.750 m) | Zone 2. Schwimmsachen dabei? Brille, Handtuch, Pull Buoy. |
| Mi 25.11. 06:00 | 🔴 Ampel rot | (Gesundheitswert hier ausgeblendet). Heute Ruhe oder ganz locker. |
| Mi 25.11. 07:10 | Guten Morgen | Noch keine Morgenwerte, kurz eintragen? Heute: Kein Training geplant. |
| Do 26.11. 07:10 | Guten Morgen | Noch keine Morgenwerte, kurz eintragen? Heute: 07:21 Lockerer Lauf 35 min mit Steigerungen (35 min) |
| Do 26.11. 21:00 | Morgen 06:30: Lockeres Rad am Morgen 30 min (Rolle) | Rolle aufbauen, Flasche, Handtuch und Ventilator bereitstellen. Aufstehen etwa 06:00, deshalb gegen 22:00 ins Bett (etwa 8 h Schlaf). |
| Fr 27.11. 07:10 | Guten Morgen | Noch keine Morgenwerte, kurz eintragen? Heute: Fußball: Spiel (90 min), 06:30 Lockeres Rad am Morgen 30 min (Rolle) (30 min) |
| Sa 28.11. 09:00 | Deine Ampel heute: 🟢 Intervalle möglich | Heute: Kein Training geplant. |
| So 29.11. 09:00 | Deine Ampel heute: 🟢 Intervalle möglich | Heute: Schwimmen: Kraul lernen, Stufe 5: 100-m-Stücke Kraul · Beinschlag (1.500 m) (55 min) |
| So 29.11. 19:30 | Deine Woche | 4 von 8 Einheiten erledigt, dazu 2 extra. Fitness +0,6. Nächste Woche: 12 Einheiten, 10,8 h. Woche 12: 24 % weniger Umfang. |

**Nachher (3.32.0): 9 Mitteilungen**

| Zeit | Titel | Text |
|---|---|---|
| Mo 23.11. 07:10 | Guten Morgen | Auf dem Plan: Fußball-Training (90 min), Langer Lauf 70 min. Zuletzt am So: Schwimmen: 100-m-Stücke Kraul, 1.550 m. Morgenwerte noch offen. |
| Di 24.11. 07:10 | Guten Morgen | Heute: Schwimmen: 100-m-Stücke Kraul, 1.750 m (60 min), Kraft Ganzkörper 30 min. Die Morgenwerte fehlen noch. Zuletzt am Mo: Langer Lauf 70 min. |
| Di 24.11. 09:00 | 🔴 Ampel rot | (Gesundheitswert hier ausgeblendet). Heute Ruhe oder ganz locker. |
| Di 24.11. 17:45 | Bald: Schwimmen: 100-m-Stücke Kraul, 1.750 m | Zone 2. Schwimmsachen dabei? Brille, Handtuch, Pull Buoy. |
| Do 26.11. 07:10 | Guten Morgen | Auf dem Plan: Lockerer Lauf 35 min mit Steigerungen. Diese Woche schon 3 von 8 geschafft. Morgenwerte noch offen. |
| Fr 27.11. 07:10 | Guten Morgen | Heute: Fußball: Spiel (90 min), Lockeres Rad am Morgen 30 min (Rolle). Die Morgenwerte fehlen noch. Zuletzt am Di: Kraft Ganzkörper 30 min. |
| Sa 28.11. 09:00 | 🟢 Intervalle möglich (gestern 🟡) | Ruhetag, gute Erholung. Noch 127 Tage bis Halbmarathon. |
| So 29.11. 09:00 | 🟢 Intervalle möglich | Schwimmen: 100-m-Stücke Kraul, 1.500 m (55 min) steht an. Diese Woche schon 4 von 8 geschafft. |
| So 29.11. 19:30 | Deine Woche | 4 von 8 Einheiten erledigt, dazu 2 extra. Fitness +0,6. Nächste Woche: 12 Einheiten, 10,8 h. Woche 12: 24 % weniger Umfang. |

Ein Gesundheitswert ist hier ausgeblendet, weil diese Datei auf GitHub liegt.

## Tests
- **Unit- und Server-Tests:** 3656 bestanden, 1 übersprungen.
- **Browser-Tests (Chromium und WebKit als iPhone):** 912 bestanden, 160 übersprungen, 0 rot.
- **1. Release-Lauf hielt an**, bevor etwas auf den Server ging: Beim Rad sprang Enter von Dauer zur neuen Strecke statt zu Watt. Behoben, der 2. Lauf war komplett grün.

**Vorher beim Testen gefunden und behoben:**
- Die neue Zuordnung der Intervalle hing bei unlesbaren Werten endlos. Das hat etwa 3 Stunden gekostet.
- Die Frage zum Morgen-Zeitfenster wurde auf Heute nie angezeigt.
- Zwei Testläufe gleichzeitig störten sich an denselben Ports. Das erklärt sehr wahrscheinlich die früheren roten `push31`-Läufe; kein Fehler der App.

**Noch offen:** Der neue 60-%-Breiten-Test läuft nur in `auftrag46.spec.ts`, noch nicht in den allgemeinen Layout- und Überlauf-Tests.

# Auftrag 42 + 44: Ernährungsziel, Saison und Pausen, Fragebogen, Vorschläge I–L, langes Drücken (30.11.)

**Stand:** Version **3.31.0** – veröffentlicht am 30.11. (erst Test-App, dann echte App mit Sicherung; Start-Test aller echten Nutzer ok, 10 Minuten ohne Startfehler).

## Was neu bzw. erweitert ist
| Was | Status |
|---|---|
| Auftrag 42: Ernährungsziel (Leistung, halten, langsam abnehmen, Muskelaufbau); Abnehmen nur ab 18, nur an leichten Tagen, kleines Minus | erweitert (Bedarfsrechnung, Essen, Coach) |
| Auftrag 42: Foto-Schätzung entfernt (App, Server, Freischaltung) | entfernt |
| Teamsport: Saison als Monate, Pausen jedes Jahr, „endet am …“, an Feiertagen frei (außer gewünscht) | erweitert, alte Daten übernommen |
| Mehrere Teamsportarten bzw. Gruppentermine (z. B. Fußball + Lauftreff), je mit eigener Saison | erweitert (Lauftreff = feste Laufeinheit) |
| Ändern ohne Fragebogen in den Berücksichtigungen; danach passt sich der Plan an | erweitert (gleiches Vormerken wie bisher) |
| „Gibt es eine Winterpause?“ (ab 15.11., Sommer ab 15.5.), einmal pro Jahr | neu |
| Feiertage nach Land/Bundesland (DE, AT, CH) ohne Kosten berechnet; „an Feiertagen frei / normal / mehr Zeit“ | neu |
| Fragebogen kürzer: Pflicht nur Ziel, Person + Gesundheits-Check, Sportarten, Können, Wochenraster (Teamsport-Teil nur bei „ja“) | umgebaut |
| Gesundheits-Check nach PAR-Q (7 Fragen) statt Ja/Nein; bei Ja Hinweis auf ärztliche Abklärung, Plan vorsichtiger | erweitert |
| „Wann trainierst du meistens?“ (je Wochentag optional) – wirkt jetzt auf die Erinnerungen; gelernte Zeiten haben Vorrang | erweitert (vorher wirkungslos) |
| Kraft nach Ort/Ausrüstung und Erfahrung (Übungen und Sätze) | erweitert |
| Rest als „Ergänzen“-Karte auf Heute (höchstens eine pro Tag, Regel C) | neu |
| Jeden Fragebogen-Teil einzeln ändern (Profil → Deine Angaben), Plan passt sich an; „Fragebogen neu“ bleibt | neu |
| Vorschlag I: Erfahrene (18–59) starten eine Stufe höher, Erholungswoche bleibt 60–70 % | erweitert |
| Vorschlag J: harte Radeinheit etwa einmal im Monat bei wenig Zeit + Teamsport (nur mit Rad im Ziel) | erweitert |
| Vorschlag K: Wetter-Hinweise (Hitze, Gewitter, Glätte, Sturm) über Open-Meteo, nur mit grobem Ort | neu |
| Vorschlag L: neue Test-Art auch für schon geplante Tests (mit Vorschau, rückgängig) | erweitert |
| Langes Drücken wie in einer echten App (kein Markieren/Menü/Bild sichern/Doppeltipp-Zoom; Felder, Coach-Antworten, Codes bleiben markierbar) | neu |
| M später, N nicht (VORSCHLAEGE.md) | vermerkt |

## Frage → wo sie wirkt
| Frage | Wirkt in |
|---|---|
| Ziele (Art, Datum, Priorität, Wunschzeit) | Plan-Phasen, Tapering, Prognose, Realismus-Check |
| Warum diese Ziele? | Coach-Kontext (neu; vorher wirkungslos) |
| Geburtsjahr | Zonen-Schätzung, Altersregeln, Steigerung, Schlafbedarf, Essen |
| Geschlecht | Schwellen-Schätzung, Essens-Bedarf, Zyklus-Hinweise |
| Größe, Gewicht | Essens-Bedarf, Kraft-Werte |
| Verletzungen/Beschwerden | Regeln (z. B. kein Bergablaufen), Tipps in Einheiten, Coach |
| Gesundheits-Check (7 Fragen) | vorsichtiger Plan, Hinweis auf ärztliche Abklärung, Coach |
| Sportarten | Plan |
| Teamsport ja/nein | Teamsport-Teil, feste Termine |
| Erfahrung (Jahre) | Niveau, Startstufe (Vorschlag I), Schwellen-Schätzung, Mehrjahres-Hinweis |
| Stunden bisher | Start-Umfang |
| Bestzeiten | Zonen |
| Kraul, Strecke, Brust, Becken, Hilfsmittel, Freiwasser (+ Monate) | Schwimm-Stufen und -Einheiten, Freiwasser-Einheiten |
| Laufen am Stück, längste Radfahrt | Länge der Einheiten, Lauf-Geh-Stufen |
| Räder, Wattmesser, Rolle, Gelände | Rad-Einheiten, Watt/Zonen, Berg- und Bahn-Einheiten |
| Teams (Tage, Dauer, Spiele, Saison, Pausen, Ende, Feiertage) | feste Termine, Spieltag-Regeln, Belastung, Wochenumfang |
| Wochenraster | Zeit je Tag, Wochenstunden, Häufigkeit, Regeln |
| Wann trainierst du meistens? | Uhrzeit der Erinnerungen (neu) |
| Ort, Land, Bundesland | Feiertage, Wetter-Hinweise |
| An Feiertagen … | Zeit an Feiertagen im Plan |
| Besondere Wünsche (Sätze) | Regeln |
| Kraft: Ort, Erfahrung | Übungen und Sätze |
| Ernährung (vegetarisch/vegan) | Essens-Ideen |
| Ernährungsziel | Essens-Bedarf, Coach |
| Jetzt verbinden | Verbindungen |
| Einstiegstest | Tests in den ersten 2 Wochen |

**Gestrichen (wirkten nirgends):** „Plan genau oder flexibel“, „Übliche Schlafdauer“, „Was nutzt du?“ (Geräte); im Profil „Plan-Stil“ und „Lieber Intensität oder Umfang“. **Doppelt und entfernt:** Profil-Schalter „gesundheitliche Einschränkungen“ und „vegetarisch“ (stehen jetzt im Fragebogen-Teil). Ein Test prüft jede Frage automatisch: anders beantwortet → anderes Profil bzw. anderer Plan.

## Gefundene Fehler (behoben, mit Test)
| Fehler | Ursache | Behoben |
|---|---|---|
| Schalter „Wechseljahre“ wurde nie gespeichert | fehlte in der Liste der vorzumerkenden Felder | ja |
| Erholungswoche nach einem Trainingswettkampf nur 47 % | Woche mit C-Wettkampf (kleiner geplant) galt als Bezug | ja (Generator, Prüfer, Plan-Pflege gleich) |
| „Fragebogen neu“ löschte gemessene Schwimmwerte, Notizen und Vorlieben | Können wurde ersetzt statt zusammengeführt | ja |
| Teamsport nach dem Saison-Ende nie wieder | Saison als festes Datum mit Jahr | ja (jährlich) |

## Tests (tatsächlich gelaufen)
- Einheitentests: 3577 bestanden, 1 übersprungen (169 Dateien), darunter 20 neue Test-Nutzer (66 Tests) und Auftrag 44 (31 Tests).
- Browser (iPhone-Breite, Chromium und WebKit): 889 bestanden, 0 rot (159 nur für die andere Umgebung übersprungen), darunter langes Drücken, Pausen eintippen, Ernährungsziel, einzelne Teile ändern mit Wetter, Ergänzen-Karte, kurzer Fragebogen mit Gesundheits-Check, Überlauf.
- Veröffentlichung: Sicherung beider Datenbanken geprüft, Kopie der echten Daten aller Nutzer: laden fehlerfrei, 0 Befunde.
- Erster Lauf hielt bei 1 Test an (ein Langzeit-Nutzer nur 1× statt 2× Schwimmen durch Vorschlag I). Ursache behoben, zweiter Lauf grün.

# Auftrag 43: Große Prüfung, Mitteilungen, Steigerung nach echten Ergebnissen, Vorschläge A–H (28.11.)

**Stand:** Version **3.30.0** – veröffentlicht am 29.11. (erst Test-App, dann echte App mit Sicherung; Kopie der echten Daten aller Nutzer geprüft, Start-Test aller Nutzer ok, 10 Minuten ohne Startfehler).

## 1. Mitteilungen
| Was | Status |
|---|---|
| Vorabend nur vor bekannt früher Einheit (vor 9 Uhr), Packliste je Einheit, Bettzeit aus Aufstehzeit und Schlafbedarf nach Alter | erweitert |
| Snack-Hinweis nach Art der Einheit (lang, hart, Schwimmen, Test) statt nach Datum | erweitert |
| „Wie war's?“ 45 min nach dem Ende, nur wenn noch offen | erweitert |
| „Genug gegessen?“ nur, wer an 5 von 14 Tagen Essen einträgt | erweitert |
| Höchstens 3 pro Tag (Gesundheits-Warnungen zusätzlich), Tag wird nach Wichtigkeit geplant, kein gleicher Text an zwei Tagen | erweitert (vorher 4) |
| Trainingszeit gelernt aus den Startzeiten je Wochentag (ab 3 Aufzeichnungen in 8 Wochen) | neu |
| Test-Vortag mit Ablauf, Wettkampfwoche (6 Tage und 1 Tag vorher) | neu |
| Inhalte auf dem Sperrbildschirm ausblenden (Werte weg, Plan bleibt) | neu |
| Zeitumstellung und Reisen (verpasste, noch gültige Mitteilungen kommen nach, nichts doppelt) | neu, getestet |
| Wiederholungs-Prüfer für Mitteilungen und Wochenrückblick (eine Stelle für alles) | erweitert |

Simulation: 30 Nutzer × 8 Wochen (1.680 Tage, über die Zeitumstellung) mit dem echten Server-Ablauf: 3.022 Mitteilungen, 0 Fehler, nie mehr als 3 pro Tag.

## 2. Heute: „Zuletzt“ und Extra-Einheiten
- „Zuletzt“ zeigt die letzte Einheit jeder Art nach Datum und Uhrzeit, mit „+1“ bei mehreren – **erweitert** (vorhandene Liste des Coaches statt einer zweiten).
- Extra-Einheiten zählen jetzt auch in der Wochenleiste (Punkt), im Wochenrückblick („dazu 2 extra“) und bei Bestwerten – **erweitert**. Scores, Coach und Plan zählten sie schon.

## 3. Steigerung nach echten Ergebnissen
| Was | Status |
|---|---|
| Laufen/Rad: nächste Stufe nur, wenn die Werte der letzten Einheit im Ziel lagen | war schon da, jetzt eine gemeinsame Bewertung |
| Schwimmen nach Ergebnis | neu |
| Kraft je Übung aus den eingetragenen Sätzen (+2,5 kg bzw. +1 Wiederholung, zweimal nicht geschafft → −10 %) | neu |
| Pause: ab 3 Wochen ohne die Sportart eine Stufe zurück, ab 6 Wochen zwei | neu |
| Einsteiger halb so schnell; VO2max-, CSS- und Sweet-Spot-Ketten | war schon da |
| Erfahrene eine Stufe höher starten | gebaut und zurückgenommen (Erholungswoche wurde zu flach) → Vorschlag I |
| „Warum“-Zeile: „Stufe 2 von 5 … Als Nächstes …, wenn …“ | neu |

Simulation 7 Profile über 6–24 Monate (2.371 Tage): 0 Fehler.

**Beispiel-Steigerung über 12 Wochen** (Qualitätseinheit je Woche, Ergebnis):
- **Sprint-Triathlon, 36 J., Einsteiger (Schwimmen):** W2 Stufe 1 ausgelassen → W4 Stufe 1 geschafft → W5 Stufe 2 geschafft → W7/W8 Stufe 3 knapp → W10 zurück auf Stufe 2, nicht geschafft → W11 Stufe 2 geschafft.
- **Halbmarathon, 22 J.:** Steigerungen Stufe 2 → Fahrtspiel Stufe 1 → Progressionslauf Stufe 1 → Steigerungen Stufe 3 → Lauf-ABC Stufe 2 → Progressionslauf Stufe 2 → W11 erste Schwellen-Intervalle; alles geschafft.
- **Ironman, 38 J., 12 J. Erfahrung:** Schwimmen Stufe 1→2→3 (W1–W3), Stufe 3 erst knapp, dann geschafft; Rad Sweet Spot Stufe 2 → 3; Lauf Steigerungen → Progressionslauf Stufe 2 → Schwelle; jede 4. Woche Erholung ohne Qualität.

## 4. Trainingswissen
Neu bzw. verbessert, je mit Quelle, Status und Test, genutzt von Plan, Prüfer und Coach: Monotonie/Strain (Warnung), Formverlust erklärt, Magen-Training, Schweißrate, Koffein (nicht unter 18), Eisen/Vitamin D (bei langer Müdigkeit), Wechseljahre (wirken im Plan wie ab 50), Test-Varianten (Lauf 5 km, Rad 2 × 8 min oder Rampe, Schwimmen T30), Schuh-km je Schuh (erweitert), Weg über mehrere Jahre (neu).

## 5. Vorschläge A–H
Alle eingebaut: Englisch und imperial in „Mehr“ ausgeblendet (wer es nutzt, sieht es weiter), höchstens 2 Hinweis-Karten auf Heute, Plan-Änderungen je Einheit mit Netto-Unterschied und Rückgängig, Plan-Nachrichten einer Woche gruppiert, gesperrte Fortschritts-Karten unten, „?“ grau für ohne Eintrag.

## 6. Große Prüfung
- 22 neue, sehr unterschiedliche Nutzer (Alter 14–73, alle Ziele), Sportart- und Zielwechsel, leere Zustände.
- 4 Jahre Daten: jeder geprüfte Schritt unter 0,1 s.
- Zwei Geräte/offline: über die vorhandenen Abgleich-Tests.
- VoiceOver: Beschriftungen auf allen Haupt-Tabs (dauerhafter Test).
- Server: Zugriff nur auf eigene Daten (getestet); neu höchstens 600 Anfragen pro Minute je Nutzer.
- Doppeltes zusammengeführt: Test-Erkennung (3 → 1), Stufen-Bewertung (2 → 1), Kraft-Verlauf (2 → 1), Wiederholungs-Prüfer (eine Stelle).
- Neue Ideen: VORSCHLAEGE.md (I–N).

## Gefundene Fehler
| Fehler | Schwere | Ursache | Behoben |
|---|---|---|---|
| Stufe stieg nach 4 Wochen Pause weiter | mittel | ausgelassene höhere Stufe zählte als Nachweis | ja, Test |
| Vorabend-Mitteilung trotz Test am frühen Morgen doppelt | klein | Reihenfolge der Zeitprüfung | ja, Test |
| „Genug gegessen?“ kam nie | klein | hing an „Kalorien zählen“ (fast immer aus) | ja, Test |
| 3 Felder (Krankheitsphase) ohne Beschriftung für VoiceOver | klein | fehlende Beschriftung | ja, Test |
| „Rampentest Rad“ war in der Plan-Anzeige kein Test | klein | drei verschiedene Test-Erkennungen | ja, Test |
| Erholungswoche nach dem Neu-Planen bei 49 % | klein | alte Grenze im Generator (wenige Einheiten, Tagesgrenzen) | ja, Test |
| „Was soll ich essen“ → Antwort zu Eisen | klein | Tippfehler-Toleranz („essen“ ≈ „eisen“) | ja, Test |

## Tests
- Unit 3.478 grün, Typprüfung ok.
- Simulation: 36 Nutzer über 12–24 Monate (19.292 Tage) 0 Fehler; dazu Mitteilungen 30 Nutzer × 8 Wochen (1.680 Tage) und Steigerung 7 Profile (2.371 Tage), 0 Fehler. Neu durchgerechnet in 20 min.
- Großer Test 63 min (Rechner ausgelastet, sonst 34 min): Rot durch Zeitlimits einzeln wiederholt und grün; echte Funde oben behoben (Entscheidungen 680–682).
- Browser-Tests 875 grün (beide iPhone-Browser). Zwei Release-Läufe hielten an: ein veralteter Trends-Test (gesperrte Karten stehen seit Vorschlag F unten) und ein Start-Test, der genau beim Neuladen nach der Anmeldung las – beide Tests korrigiert; ein Bildraten-Ausreißer bei Last war allein dreimal grün.
- Entscheidungen 661–683.

# Auftrag 41 (von dir „Auftrag 40“ genannt): keine Wiederholungen, Anleitung oben, Kopf aufgeräumt (23.11.)

**Stand:** Version **3.29.0** – veröffentlicht am 23.11. (erst Test-App, dann echte App mit Sicherung; Kopie der echten Daten aller Nutzer geprüft, Start-Test aller Nutzer ok, 10 Minuten ohne Startfehler). Intern „Auftrag 41“, weil es Auftrag 40 (3.28.0) schon gab.

## 1. Box „verschoben/angepasst“ ohne Wiederholungen
- **Ursache:** Jede Anpassung wurde gespeichert, auch solche ohne sichtbaren Unterschied (z. B. dieselbe Verschiebung zweimal, hin und zurück). Die Box listete alle. Dazu stand bei alten KI-Verschiebungen ein interner Platzhalter im Titel.
- **Jetzt:** Anpassungen ohne Unterschied werden nicht gespeichert. Die Box zeigt nur Original → jetzt, jeden Schritt einmal mit Datum, und heißt „verschoben“, „angepasst“ oder „verschoben und angepasst“. Ohne echten Unterschied gibt es keine Box. Platzhalter sind nie sichtbar.
- **Bestehende Daten:** Leere oder doppelte Anpassungen werden beim Start über den normalen Abgleich stillgelegt, nicht direkt am Server (Nutzer 1: 6, Nutzer 2: 1, Nutzer 5: 1).

## 2. Anleitung oben
Vor dem Training steht die Anleitung direkt unter dem Kopf, nach dem Training eingeklappt als „Anleitung“ über dem Ablauf. Im Heute-Tab führt „Anleitung ›“ mit einem Tipp dorthin.

## 3. Kopf aufgeräumt
Kurzer Titel (z. B. „Rad 3 × 10 min Sweet Spot“), Schwimmsätze immer mit Lage, Sportart einmal, „Geplant“ einmal (mit Grund), ein Abzeichen („✓ erledigt · anders als geplant“). Bei erledigten Einheiten steht „Als nicht erledigt markieren“ statt „Fällt aus“.

## 4. Tests verschwinden nicht mehr still
- **Ursache Lauftest 25.10. (Nutzer 1):** Beim Bearbeiten war „Locker“ vorausgewählt. Speichern ohne Änderung machte aus dem Test einen lockeren Lauf. Dazu verschob die Wochenauswertung auch Tests.
- **Jetzt:** Das Bearbeiten wählt die echte Art vor und baut nur bei echter Änderung um. Die Wochenauswertung fasst Tests nicht an. Ein umgewandelter oder gestrichener Test wird neu eingeplant, mit Mitteilung („… entfällt als Test → neuer Termin“).

## 5. Wiederholungs-Prüfer
Er läuft dauerhaft im großen Test über Heute, Plan, Einheiten (vor und nach dem Abhaken), Coach, Fortschritt und Mehr, für 8 Testnutzer und die Demo. Gefunden und behoben: doppelte „Woche“-Angaben im Wochenkopf (jetzt „Woche 12 · 3. Woche im Block 2“) und ein doppelter Name in der Diagramm-Legende.

## 6. Weitere Ideen
In VORSCHLAEGE.md (A–H), mit Aufwand für Englisch und Einheiten.

## 7. Weitere Fehler
- **Verbindung abgelaufen:** Hinweis auf Heute mit „Neu verbinden“; dazu ehrlich „keine aktuellen Daten seit …“.
- **Plan folgt dem echten Training:** Wochenumfang nach den letzten 4 Wochen, lange Einheiten höchstens etwa 10 min über der längsten echten, jeweils mit Begründung. Trainierst du mehr, steigt der Plan wieder. Eine schon geplante Woche wird einmal nachgeholt. Kopie der echten Daten: Nutzer 1 von 7,6 auf 5,5 h, längster Lauf höchstens 50 min; Nutzer 2 von 3,8 auf 3 h; Nutzer 5 unverändert (zu wenig Einträge, um es zu beurteilen).
- **Offene Einheiten ohne Eintrag:** einmal pro Woche auf Heute „Hast du diese Woche trainiert?“ zum schnellen Abhaken. Nach 21 Tagen gilt eine Einheit als „ohne Eintrag“.
- **Mitteilungen:** Heute bietet sie an; auf dem iPhone mit Hinweis auf den Home-Bildschirm.
- **Fehlerbericht:** hängt nur Fehler seit dem letzten Bericht an (höchstens 7 Tage).
- **Test nach Wettkampf:** Der nächtliche Daten-Check führt jetzt erst die Plan-Pflege aus. Vorher lief er vor ihr und meldete Tests, die gleich danach verschoben wurden.
- **Umwandeln in Ketten:** Es wird immer vom Original aus umgewandelt, ohne „Locker statt: Tempo statt: …“.

## Daten-Check je Nutzer
| Nutzer | Vorher (Fehlerprotokoll) | Nachher (frische Sicherung 23.11.) |
|---|---|---|
| 1 | 22.11. Test nach Wettkampf 3×; 18.11. Wert „Intervall: m“ (Schwimmen); 11.11. Erholung nach Wettkampf, langer Tag; 8.11. Erholungswoche 3×, langer Schritt | 0 Befunde, 0 Regel-Verstöße |
| 2 | 8.11. Wert „cad“ (Schwimmen), Erholungswoche 4×; 31.10. mehrere Regeln | 0 Befunde; 6 bekannte Lücken im Plan (Entscheidung 538, unverändert) |
| 5 | 8.11. Erholungswoche 5×; 31.10. Wettkampfwoche | 0 Befunde, 0 Regel-Verstöße |

Alle drei starten fehlerfrei, auch mit dem lokalen Stand der Vorversion.

## Tests
- Release-Lauf: Unit 3.396 grün, Browser 861 grün, 0 rot (WebKit iPhone und Chromium, inkl. neuem Wiederholungs-Prüfer).
- Großer Test 34 min: Simulation (36 Nutzer, 19.292 Tage) 0 Fehler. Gefunden und behoben: „Grund“ fehlte im Kopf, „nur hart gesetzt“ galt als ohne Unterschied (Entscheidung 658).
- Release: zwei Läufe wegen Tests angehalten, die nur unter voller Last rot waren (Tab-Leiste, Service Worker), einzeln grün. Die Grenzen sind jetzt an der echten Größe festgemacht (Entscheidungen 659–660).
- Entscheidungen 641–660.

# Auftrag 40: alle 15 Vorschläge eingebaut (22.11.)

**Stand:** Version **3.28.0** – veröffentlicht am 22.11. (erst Test-App, dann echte App mit Sicherung; Kopie der echten Daten aller Nutzer geprüft, Start-Test aller Nutzer ok, 10 Minuten ohne Startfehler).

## Was neu ist
| Nr. | Vorschlag | Jetzt |
|---|---|---|
| 1 | Lauf-Geh-Wechsel | Laufteile werden getrennt gewertet (Pace und Puls nur der Laufrunden, Gehpausen herausgerechnet). Ohne Runden: Hinweis statt falscher Pace. |
| 2 | Teamsport | Belastung aus der Zeit in den Pulszonen statt aus dem Ø Puls (Halbzeit und Bank drücken den Schnitt nicht mehr). |
| 3 | Intensitätsverteilung | Aus der Zeit in den Zonen, notfalls aus den Runden; nicht mehr die ganze Einheit nach Ø Puls. |
| 4 | 5-km-/10-km-Bestwert | Auch der schnellste zusammenhängende Abschnitt aus km-Zeiten oder Runden. |
| 5 | Coach: „Wie fit bin ich?“, „Bin ich übertrainiert?“ | Eigene Antworten mit Form, Fitness, Ampel, Ruhepuls und Belastung, immer mit Arzt-Hinweis. |
| 6 | Coach: Zonen | Je Sportart: Laufen Puls, Rad Watt und/oder Puls, Schwimmen Tempo pro 100 m. |
| 7 | Tests ohne Wettkampfziel | Coach schlägt einen Test vor (mit „Übernehmen“), wenn der letzte über 8 Wochen her ist. |
| 8 | Verschobener Test passt nicht mehr | Coach nennt einen neuen Termin (oder „frühestens ab …“). |
| 9 | Zonen aus Wettkämpfen | Auch aus Rad- und Laufteil im Triathlon und aus Freiwasser. |
| 10 | Dauer überall gleich | „45 min 30 s“, „1 h 10 min“ statt „45′“, „1:10“ oder „45,5 min“. |
| 11 | „kürzer“ bei roter Ampel | Coach bietet stattdessen Pause an. |
| 12 | Hinweis „Neue Version“ | Verdeckt kein offenes Fenster mehr. |
| 13 | Ladezeit | App-Code in 4 Teile zerlegt (vorher 1,5 MB in einer Datei); nach Updates lädt nur, was sich geändert hat. **Abweichung:** nicht erst bei Bedarf nachgeladen, weil die App offline sicher starten muss (Entscheidung 635). |
| 14 | „= 45 min 30 s“ unter Zeitfeldern | Steht dauerhaft da, auch nach dem Öffnen. |
| 15 | Dauer-Feld | Zeigt gespeicherte Werte als Zeit („45:30“ statt „45,5“). |

## Beim Release gefunden
- **Echter Fehler (nie live):** Durch die Aufteilung (13) kam der Coach-Teil erst nach dem Laden der Seite. Ging das Netz genau dann weg, startete die App nicht. Jetzt kommen alle Teile mit der Seite (Entscheidung 638, neuer Test).
- Drei Tests angepasst (alte Schreibweise „1:10“, Zeitablauf im Test, Dateiname) – Entscheidungen 638–640.

## Tests
- Unit: 3.386 grün. Browser: 846 grün (WebKit iPhone und Chromium).
- Großer Test 26 min: 9 Abläufe nur unter Last rot, einzeln alle 189 grün (Entscheidung 637).
- Echte Daten (Kopie): alle 3 Nutzer laden und starten fehlerfrei, auch mit dem Stand der Vorversion.

# Auftrag 39: Zeiteingabe ohne Doppelpunkt, Wettkampf zählt als Test, große Fehlersuche (21.11.)

**Stand:** Version **3.27.0** – veröffentlicht am 21.11. (erst Test-App, dann echte App mit Sicherung; Kopie der echten Daten aller Nutzer geprüft, Start-Test aller Nutzer ok, 10 Minuten ohne Startfehler).

## 1. Zeit und Pace ohne Doppelpunkt
- **Vorher:** fünf verschiedene Leser für Zeiten, getrennte Kästchen (Std/Min/Sek) neben Feldern mit Komma-Tastatur; „5,3“ als Pace nicht erkannt; „45,30“ in Minuten-Feldern = 45,3 min; km-Abschnitte mit Tastatur ohne Komma; Haltezeit „1:30“ = 1 Wiederholung.
- **Jetzt (alle Zeitfelder, eine Regel):** nur Ziffern tippen, der Doppelpunkt kommt von selbst (530 → 5:30, 14530 → 1:45:30). Komma, Punkt und Doppelpunkt gehen auch. **Zwei Ziffern nach dem Trenner = Sekunden** („45,30“ = 45 min 30 s), **eine Ziffer = Zehntel-Minute** („45,5“ = 45 min 30 s). Unter dem Feld steht „= 45 min 30 s“. Unklar („5,3“, „5:3“, Wettkampf „9:30“) → Nachfrage mit zwei Knöpfen, gespeichert wird erst danach.
- Gilt für: Einheiten-Werte, Testfelder, km-Abschnitte, Ablauf (Wiederholung, ganzer Satz, Pause, Abschnitte), Kraft (Haltezeit, Pause), Schwellen, Ziele (Wunsch- und Ergebniszeit), Wettkampf (Zeit, Teilzeiten), Fragebogen, Können/Teamsport, Plan bearbeiten, Morgenwerte.
- Entscheidungen 608–610.

## 2. Wettkampf zählt als Test
- **Ursache (Nutzer 1, Lauftest 18.4. nach Halbmarathon 4.4., dazu Schwimm-/Radtest 13./14.4.):** Der Plan kannte ein gemeinsames Testdatum für alle Sportarten, Wettkämpfe zählten nicht, die Sperre danach galt 7 Tage und nur für A/B.
- **Jetzt (alle Nutzer, alle Sportarten):** Rhythmus je Sportart; ein A/B-Wettkampf zählt als Test seiner Sportarten; 14 Tage nach jedem Wettkampf kein Test (fällige werden dahinter verschoben). Zonen aus dem Ergebnis: Laufrennen → Schwellen-Pace (VDOT) und -Puls, Schwimmen im Becken → CSS, Rad-Event mit Watt → FTP. Bestehende Pläne repariert die Plan-Pflege (mit Kopie der Daten von Nutzer 1 geprüft: 3 Tests → 0). Entscheidungen 612–615.

## 3. Gefundene Fehler (alle behoben, jeder mit Test, der vorher scheiterte)
| Nr. | Fehler | Schwere | Ursache |
|---|---|---|---|
| 1 | Tests 9–14 Tage nach einem Wettkampf, Wettkampf zählte nicht als Test | mittel | ein Testdatum für alle Sportarten, Sperre nur 7 Tage |
| 2 | Verschobener Test → 2 Wochen später schon der nächste (Schwimm-/Radtest doppelt) | mittel | Rhythmus nach Verschieben auf alten Termin zurückgesetzt |
| 3 | Teamsport-Training bearbeitet → still zum Lauf umgebaut | hoch | Sportart-Auswahl kannte keinen Teamsport, „Laufen“ vorgewählt |
| 4 | Plan-Änderung stürzte ab bei einer Einheit nur mit Übungsliste | mittel | Plan-Prüfung erwartete immer Bausteine |
| 5 | Zeit mit automatischem Doppelpunkt wurde beim Verlassen nicht gespeichert | hoch (neu, vor Release gefunden) | Browser lösen nach Skript-Änderung kein „change“ aus |
| 6 | Coach-Woche: abgehakt ohne Werte zählte 0 h („−100 %“) | mittel | Woche ignorierte „wie geplant“ (Belastung/Scores nicht) |
| 7 | „Fast alles geschafft (1 von 1)“ | klein | fehlender Fall „alles“ |
| 8 | Ruhetag-Begründung: „morgen steht …“ meinte übermorgen | klein | „morgen/gestern“ vom Ruhetag statt von heute aus |
| 9 | „Wie viele Stunden … diese Woche?“ → Antwort zum heutigen Tag | mittel | „wie viele“ galt als Tagesfrage |
| 10 | „Wann ist der nächste Test?“ → „geschätzt: 5.“, kein Termin, fremde Sportarten | mittel | Anzahl statt Namen, Plan nicht gelesen |
| 11 | „Was mache ich heute?“ → Antwort beginnt mit „Ja:“ | klein | Ja/Nein-Antwort für jede Tagesfrage |
| 12 | Plan-Dashboard „0,0 min“, „405,0 Minuten“ | klein | feste Kommastelle |
| 13 | Daten-Check und Plan-Pflege stürzten bei gespeicherter Dauer mit Kommastelle ab (83,7 min) | hoch (neu, beim Release mit Kopie der echten Daten gefunden, nie live) | gespeicherte Zahl lief durch die neue Zeit-Lesart |

## Tests
- Neu: Unit `auftrag39-zeit` (Regel), `auftrag39-wettkampftest` (Plan, Pflege, Zonen; vorher rot), `auftrag39-fehler` (Coach; vorher rot). Browser (WebKit iPhone + Chromium, echte Eingabe): `auftrag39-zeit` (jedes Zeitfeld, Nachfrage, Überlauf 320 px/28 px, hell/dunkel), `auftrag39-rundgang` (19 Nutzer: alle Tabs und Unterseiten, Einheiten abhaken/ändern/Rückgängig, Umwandeln, Coach mit Folgefrage, Score, Ziel, dunkel, große Schrift, 320 px, Querformat, App-Wechsel), `auftrag39-knoepfe` (jeder sichtbare Knopf jedes Bildschirms und seiner Fenster, 648 Klicks). Coach-Fragen: 16 Nutzer × 20 Fragen.
- Alte Tests angepasst (getrennte Zeitkästchen → ein Feld).
- **Großer Test: 36:31 min** (Unit 3352 grün, Simulation 36 Nutzer / 19.292 Tage / 0 Fehler, Browser 408 Läufe; 5 rot nur durch die Test-Umgebung: fester Port, Zeitlimit, Last – behoben, einzeln grün).
- **Release:** 3354 Unit-Tests und 842 Browser-Tests grün. Zwei Läufe angehalten: Bildrate-Test unter Last (kein App-Fehler, Test misst neu) und Fehler 13 (behoben).
- **Vorschläge:** 15 Stück in VORSCHLAEGE.md (dabei die 4 offenen aus Auftrag 35), nichts davon eingebaut.

# Auftrag 38: Ablauf vollständig, Gemachtes gilt überall, einfacher eintragen, Umwandeln mit Vorschau (19.11.)

**Stand:** Version **3.26.0**, veröffentlicht am 19.11. (erst Test-App, dann echte App mit Sicherung; 3326 Unit-Tests und 788 Browser-Tests grün, Start-Test aller Nutzer ok, 10 Minuten ohne Startfehler).

## Was war falsch (Ursachen, gelten für alle Nutzer)
- **Ablauf unvollständig:** `isIvStep` nahm nur Hauptteil-Schritte ab Zone 3. Lockere Hauptteile (z. B. 20 min locker vor Hügelsprints, Lauf-ABC, Erholungsblöcke) fehlten, die Summe stimmte nicht.
- **Gemachtes nicht überall:** Zahlen wurden übernommen, aber Titel, Liste und Coach blieben beim Plan; nicht Eingetragenes zählte in der Summe gar nicht.
- **Kurze Stücke:** Hügelsprints über 10 s bekamen Puls- und Pace-Ziel (betraf alle Bibliotheks-Einheiten mit Stücken unter 1 min bzw. bergauf).

## Jetzt
- **Ganze Einheit im Ablauf** (alle Sportarten): Aufwärmen, alle Hauptteile (auch Zone 1-2), Technik, Sätze, Ausklang; darunter „Summe: geplant 41 min · gemacht 41 min“. Lockere Teile werden gegen ihre Zone bewertet, zählen aber nicht als Intervall. Gespeicherte Daten bleiben gültig (ältere Listen werden beim Lesen ergänzt).
- **Gemacht gilt überall:** z. B. Titel „Rad 3 × 10 min Sweet Spot, statt 2 × 8 min“, Kopf „Geplant 45 min · Gemacht 58 min · Anders als geplant: 3 × 10 min statt 2 × 8 min; Aufwärmen 10 statt 15 min“. Coach-Bewertung: „3 × 10 min statt 2 × 8 min – mehr Sweet-Spot-Zeit (30 min statt 16 min), gut.“ Chat, KI-Kontext, Belastung, Woche, Scores nutzen dasselbe.
- **Einfacher eintragen:** Satz-Fenster oben Wiederholungen [−] n [+], Dauer, Pause, dann Werte. Neuer gleicher Satz → „Zu Satz 1 hinzufügen?“, gleiche Sätze zusammenführen. Knöpfe „Wie geplant gemacht“/„Anders gemacht“ entfernt; abgehakt ohne Werte gilt still „wie geplant“. Frühere Änderungen bleiben als Hinweis.
- **Minuten und km zusammen** („41 min · ca. 6 km“, „4×3 min (ca. 650 m)“), Umschalter entfernt.
- **Kurze Wiederholungen/bergauf:** ohne Puls bzw. Tempo, dafür „kräftig, fast maximal (Gefühl 9/10), langsam zurückgehen“; Bewertung danach.
- **Umwandeln:** Vorschau Vorher → Nachher (Titel, Dauer, Ablauf, Belastung, Woche, Bedenken), andere Vorschläge, „Rückgängig“ im Hinweis, „Original wiederherstellen“ an der Einheit (auch nach Neuladen).
- Entscheidungen 600–607.

## Tests
- Neuer Browser-Test `auftrag38` (WebKit iPhone + Chromium, echte Eingabe): Lauf mit Hügelsprints (10 + 20 + 6 × 10 s + 5 min, Summe 41 min, Sprints ohne Puls/Pace), Rad 2 × 8 → 3 × 10 mit [+] und Aufwärmen 10 (Titel, Geplant/Gemacht, Coach, Chat, KI-Kontext, Belastung steigt), „Zu Satz 1 hinzufügen?“, Umwandeln (Vorschau, andere Vorschläge, Rückgängig, Original nach Neuladen), Heute ohne Umschalter bei 320–430 px. Überlauf-Test für die neuen Fenster (320 px, 28 px Schrift, hell/dunkel).
- Unit `auftrag38` (10), u. a. **alle Bibliotheks-Einheiten**: keine Puls-Ziele unter 1 min, kein Tempo bergauf, Ablauf-Summe = Dauer.
- **Simulation:** 30 Testnutzer, je 6 Wochen, 259 geänderte Einheiten (Wiederholungen, Dauer, Sätze, Aufwärmen): Titel, Coach, KI-Kontext, Belastung, Woche, Scores und Summe überall das Gemachte, 0 Fehler.
- Alte Tests angepasst statt doppelt (Intervalle, km, Umwandeln, Auftrag 29/37).
- **Großer Test: 15 min**: Typprüfung, alle Unit-Tests, Simulation 36 Nutzer (19.292 Tage, 0 Fehler) + 30 Nutzer, 144 Browser-Abläufe. 3 rot (alte Erwartung „nicht gemacht“, WebKit-Timing) → angepasst, einzeln grün.

---

# Auftrag 37: Einheiten übersichtlich – ein Ablauf, Bearbeiten im Fenster, Nachtragen mit Datum (17.11.)

**Stand:** Version **3.25.0**, **veröffentlicht am 18.11.** (alle Tests grün: 3.316 Unit, 796 Browser; erst Test-App, dann echte App; beide vorher gesichert; alle 3 Nutzer laden und starten fehlerfrei; 10 Minuten ohne Startfehler). Beim 1. Release-Lauf gefunden und behoben: Die Uhr meldete eine Schwimm-Bahn mit 0 m als Wiederholung, jetzt zählt sie als Pause (Nr. 599). Die Daten auf dem Server sind dabei unverändert geblieben.

## Was war vorhanden, was war falsch
- Zwei Listen für dasselbe: „Abschnitte“ (Auftrag 35) und „Intervalle“ (Auftrag 36), dazu oben noch einmal die Schritte. Bearbeiten in drei Ebenen (Wiederholung → „Lage, Hilfsmittel …“ → „Satz bearbeiten“).
- **Fehler „alles klappt auf“, Ursache gefunden:** `refreshSheet` (kit.ts) merkte sich offene Bereiche über den Text der Überschrift. Alle gleich lautenden Bereiche gingen nach jeder Änderung auf (nachgestellt: 7 statt 3 offen). Behoben über feste Kennungen – gilt für alle Fenster der App.
- Nachtragen-Liste ohne Datum. Gesamtwerte bei Intervall-Einheiten nur aus Aufwärmen + Ausklang.

## Jetzt
- **Ein Ablauf** je Einheit (alle Sportarten): Aufwärmen → Sätze mit Wiederholungen → Ausklang; Schwimmen mit Einschwimmen/Technik/Ausschwimmen; Kraft: Übungen. Jede Zeile: Ist fett, Soll grau, Urteil (✓, zu hart, zu locker, kürzer, anders, wie geplant). Abweichung sichtbar: „1:41 · 1:41/100 m · Kraul (statt Brust)“, Satz-Kopf „3 × 100 m (2 Brust, 1 Kraul) · 2/3 im Ziel“.
- **Antippen → Fenster nur für diesen Teil** (Satz, Wiederholung, Abschnitt, Übung) mit allen Feldern und Knöpfen; in der Liste klappt nichts mehr auf. Das Diagramm oben öffnet dasselbe Fenster. „+ Abschnitt / Satz hinzufügen“; Aufwärmen/Ausklang ändern, löschen, wieder hinzufügen.
- **Wie geplant gemacht:** füllt den ganzen Ablauf (markiert „wie geplant“, nicht gemessen – zählt nie für Tempo, Scores, Kraul-Tempo). Uhrdaten haben Vorrang.
- **Rückgängig:** nach Löschen, „wie geplant“ und jedem Fenster ein Hinweis mit „Rückgängig“; mehrere Schritte nacheinander (auch „↶ Rückgängig (n)“ oben).
- **Seite:** Kopf (Wochentag + Datum, Geplant/Gemacht, Urteil) → Ablauf → Gesamtwerte (eingeklappt bei Uhr-Daten, jetzt aus dem ganzen Ablauf) → Coach-Bewertung → Gefühl/Notiz → „Mehr“.
- **Nachtragen:** „Mo, 12.10. · Rad locker 60 min“, nach Datum sortiert, je Einheit „Nachtragen“ oder „Nicht gemacht“.
- Gespeichert wird in den bisherigen Feldern: keine Umstellung deiner Daten (Entscheidungen 590–598).

## Bilder (Schwimm-Einheit, iPhone-Breite)
| Vorher (3.24.0) | Nachher (3.25.0) | Fenster einer Wiederholung |
|---|---|---|
| ![vorher](docs/auftrag37-vorher.png) | ![nachher](docs/auftrag37-nachher.png) | ![Fenster](docs/auftrag37-fenster.png) |

## Tests
- **Fehler nachgestellt, bevor er behoben wurde:** 1 Wiederholung geändert → 7 Bereiche offen statt 3. Jetzt prüft der Test, dass beim Ändern nichts aufklappt.
- **Neuer Test `auftrag37`** (WebKit iPhone + Chromium, echte Eingabe): Schwimmen 3 × 100 m Brust → 2. auf Kraul → Bewertung gegen das Kraul-Ziel; Pull Buoy und Titel für den Satz; Einschwimmen/Ausschwimmen ändern, löschen, wieder hinzufügen; Gesamtwerte passen zum Ablauf; „Wie geplant gemacht“ + eine Abweichung; Rückgängig (einzeln und mehrere Schritte); Diagramm öffnet dasselbe Fenster; Nachtragen zeigt Datum und öffnet den richtigen Tag; dasselbe für Laufen, Rad, Koppel (Rad + Lauf) und Kraft; Überlauf 320/375/430 px mit großer Schrift für Liste und Fenster.
- **Unit-Tests `ablauf37`** (7): Reihenfolge, Soll/Ist/Urteil, wie geplant zählt nie als Messwert, Uhr hat Vorrang, Gesamtwerte mit Pause, Löschen/Hinzufügen, Kraft.
- **Alte Tests angepasst statt doppelt:** Intervalle (22, 36), Abschnitte (35), km-Ansicht, Kraft, Vorlagen, Extra-Einheiten – gleiche Prüfungen, neuer Weg über das Fenster.
- **Alle Browser-Tests** (~940, beide Browser): grün. 4 Teile parallel (50 min); 69 dort rote Tests waren Überlast bzw. fest eingestellter Port – die 25 Dateien nacheinander wiederholt: 442 grün (28 min).
- **Großer Test: 18:26 min** (Ziel unter 45 min). Simulation 36 Nutzer, 19.292 Tage, 33.703 Aktionen, 0 Fehler; 134 Browser-Abläufe; Typprüfung; alle Unit-Tests. Rot nur unter Last: 3 Push-Server-Tests und 2 WebKit-Starts – einzeln wiederholt grün.

---

# Auftrag 36: Intervalle bearbeiten, Scores, Prognose, große Simulation (16.11.)

**Stand:** Version **3.24.0**, **veröffentlicht am 16.11.** (alle Tests grün; erst Test-App, dann echte App; beide vorher gesichert; alle 3 Nutzer starten fehlerfrei, auch vom alten Stand aus). Beobachtung danach am 17.11. nachgeholt: keine Startfehler seit dem Hochladen (ganze Nacht). Beim 1. Release-Lauf gefunden und behoben: „zusätzlich“ fehlte in der Intervall-Liste, Enter verlor unter Last den Fokus (Nr. 589).

## 1. Intervalle nach dem Training
- **Vorher:** jede Wiederholung eine große Karte (7 Felder + 5 Knöpfe); Titel, Lage, Hilfsmittel nicht änderbar; „4 × 100 m in 1:55“ ohne Pace bekam kein Urteil.
- **Jetzt:** Sätze gruppiert („4 × 100 m Kraul · Pull Buoy“), eine Zeile je Wiederholung (Werte + Urteil), Antippen öffnet die Details. „Ganzer Satz gleich“ (Dauer, Pace/Watt, Puls), einzelne Wiederholungen abweichend. Je Satz bzw. Wiederholung: Titel, Lage (Kraul, Brust, Rücken, Delfin, Lagen, Technikübung, Beine), Hilfsmittel (Pull Buoy, Kickboard, Paddles, Flossen, keine), Zone; Laufen/Rad: Art (bergauf, Fahrtspiel, Steigerung …) und Untergrund. Sätze hinzufügen, löschen, verschieben, Wiederholung hinzufügen.
- **Das Programm versteht es:** Bewertung gegen das tatsächlich Gemachte (Pull-Tempo, Brust-Tempo, andere Zone; bergauf ohne Tempo-Ziel). Kraul mit Pull Buoy zählt nicht als „Kraul am Stück ohne Hilfsmittel“, sondern als „mit Pull Buoy am Stück“ und nur abgeschwächt für die CSS; Kickboard/Beine = Beinarbeit; Flossen nie fürs Kraul-Tempo. Schwimm-Stufen und Bestwerte nutzen das. Coach (Bewertung und KI-Kontext): „Die 4 × 100 m Kraul hast du mit Pull Buoy statt ohne Hilfsmittel geschwommen – zählt nicht als Kraul am Stück …“.
- **Kraft:** „Wie letztes Mal (Datum: 5 Übungen mit Gewichten)“ übernimmt Übungen und Gewichte; Ändern, Tauschen, Hinzufügen gab es schon.

## 2. Scores
**Kraft-Score neu** (vorher nur Regelmäßigkeit; die „Steigerung“ las ein Feld, das nie gefüllt wurde): Regelmäßigkeit 30 %, Umfang je Bereich 20 %, Abdeckung Triathlon 15 % (Beine/Hüfte, einbeinig/Stabilität, Rumpf, Zug, Druck), Steigerung 20 % (Epley, bester Satz, Körpergewicht bei Übungen ohne Gewicht, unter 18 nur ab 6 Wdh., kein Maximaltest), Dauer 15 %. Ohne Übungen: „Nur Regelmäßigkeit bekannt“ + Hinweis (Vorlage oder „Wie letztes Mal“).

| Wert | Ergebnis | Grund |
|---|---|---|
| Effizienz locker | nicht (bleibt angezeigt, 0 %) | hängt stark an Hitze, Müdigkeit, Strecke, Uhr; fließt schon gedämpft in die Schwellen-Schätzung |
| Puls-Erholung in Intervallpausen | nicht | hängt an Pausenlänge und Puls-Verzögerung der Uhr; steht in der Bewertung |
| Umfang/Regelmäßigkeit (Ausdauer) | nicht | steckt in der Gesamt-Form (CTL), sonst doppelt; bei Kraft ja |
| Schritt-/Trittfrequenz | nicht | Stil, kein Leistungsmaß |
| Laufleistung (Watt) | nicht | je Uhr/Sensor anders gerechnet, nicht vergleichbar |
| NP | **aufgenommen** (kein neues Gewicht) | ersetzt Ø-Watt bei harten welligen Fahrten (VI 1,02–1,15) in der FTP-Schätzung; bildet die Belastung besser ab; sehr unruhige Fahrten mit mehr Unsicherheit |
| Höhenmeter-Leistung | nicht | geländeabhängig; Hügel werden schon herausgerechnet |
| Schwimmen mit/ohne Hilfsmittel | **aufgenommen** | Kraul ohne Hilfsmittel voll, Pull Buoy abgeschwächt (+5 s, 4-fache Unsicherheit), Beine/Flossen nie |
| Schwimm-Puls | nicht | Handgelenk-Puls im Wasser unzuverlässig |
| SWOLF | nicht | Mischung aus Zeit und Zügen, doppelt zu CSS und Meter pro Zug |
| Freiwasser | nicht im Score | Bedingungen (Strömung, Neo) zu verschieden; in der Prognose ja |

**Gesamt-Form geprüft:** bleibt Trainingsbelastung (CTL) zum Ziel. Frische (TSB) schwankt täglich und ist je Phase gewollt hoch oder niedrig; Leistungs-Scores stehen getrennt und fließen in die Prognose – beides würde täuschen bzw. doppelt zählen. Neu: „Warum?“ mit CTL je Sportart, TSB und dieser Erklärung.

## 3. Prognose
Geprüft (Test `auftrag36-prognose`, 18 Fälle): Daniels-VDOT-Tabelle (VDOT 30–70, 5 km–Marathon) ±1 %, Riegel 1,06, Schwellen-Pace ≈ T-Pace (±3 %), Rad-Physik (200 W Rennrad 32–35 km/h, 250 W Zeitfahrrad 39–42 km/h), Wechselzeiten, Freiwasser +3 %, Neo −4 bis −6 %, 6 Alters-/Geschlechtsgruppen × 3 Niveaus × 8 Ziele (realistische Bereiche, stärker = schneller, länger = länger). Keine Rechenfehler gefunden. Erklärte Abweichungen:
- Ohne lange Läufe ist der Marathon > 5 % langsamer als Daniels (Riegel-Exponent bis 1,15) – gewollt, Daniels setzt Ausdauer voraus.
- Die Schwelle aus VO2max liegt ~3 % schneller als Daniels' T-Pace (App: Tempo für ~60 min) – innerhalb der Unsicherheit.
- Sprung/Pause/Krankheit: Training mit eigenem Trend ≤ typische Entwicklung < nach 6 Wochen Pause; krank nie schneller; gleiche Werte = gleiche Zeit.

**Dein Fall:** 5:39/km kommt aus lockeren Läufen hochgerechnet („Trend“), nicht gemessen (≈ VDOT 35); VO2max 57 der Uhr passt zu ca. 3:48/km. Jetzt: ehrlicher Hinweis in der Prognose, breiterer Bereich, Lauftest als erster Tipp, und der Coach schlägt vor, eine passende Laufeinheit durch den 30-min-Lauftest zu ersetzen (bei dir: 22.11. statt des langen Laufs). Allgemein für alle Nutzer: über 15 % Abstand oder nur hochgerechnet → Hinweis + Test.

## 4. Plan-Regeln (Daten-Check)
Die gemeldeten Fälle sind behoben, Ursachen im allgemeinen Code:
| Fund | Ursache | Fix |
|---|---|---|
| „Locker nach dem Wettkampf“ (Nutzer 1, 10.11.) | Neu-Planen nach einem Rennen kannte nur künftige Ziele; „Lauf-Qualität vor dem Laufziel“ setzte Intervalle direkt danach | Rennen der letzten 14 Tage zählen; Qualität nie in die lockeren Tage nach einem Rennen |
| „Erholungswoche zu niedrig/hoch“ (Nutzer 2, 5) und „lange Einheit +10 min“ | Bezug war eine gekürzte Woche (Coach, Ampel, Tagesanpassung) oder fiel ganz weg → Rückkehr zum Plan = „Sprung“ | Bezug = geplanter Wert; geplante reduzierte Wochen weiter ohne Bezug |
| Erholungswoche über 78 % | „Stufe wiederholen“ (Kraul lernen) und Schwimm-Stufen-Update setzten in der Erholungswoche wieder die volle Einheit ein | kürzere Dauer bleibt (zwei Stellen) |
| Erholungswoche „32 %“ nach dem Hauptrennen | Vergleich mit einer Aufbauwoche vor dem Rennen | kein Vergleich über ein A/B-Rennen |
| Wettkampfwoche: Intervalle am Montag | „Nachholen“ prüfte die Woche nicht | gleiche Sperre wie der Generator |
| „Nach langem Tag …“, harte Tage | entstanden in der Simulation nur durch eigene Änderungen mit „Trotzdem übernehmen“ | gelten nicht mehr als Plan-Fehler (die Pflege ließ sie schon) |

Echte Daten (Kopie vom 14.11., Stand 16.11.): alle 3 Nutzer laden fehlerfrei, **Daten-Check grün** (0 Befunde). Bei Nutzer 2 meldet die Plan-Pflege 6 Wochen ohne Tempolauf vor dem HM – ehrlich als Lücke markiert (kein freier Lauftag neben Spielen), kein Fehler.

## 5. Großer Test
Ein Aufruf: `node scripts/grosser-test.mjs` (16 Kerne, alles parallel).

| Teil | Dauer |
|---|---|
| Build (einmal) | 0:03 min |
| Typprüfung | 0:13 min |
| Unit-Tests (3 Worker) | 11:53 min |
| Simulation (18 Teile) | 15:07 min |
| Browser (3 Teile, je eigener Server) | 2:38 / 3:41 / 3:54 min |
| **Gesamt** | **15:11 min** (Ziel < 45) |

- **Simulation:** 36 erfundene Nutzer (10 Test-Personen + 26 Daten-Fälle: alle Sportarten und Ziele, 16–64 Jahre, w/m, Teamsport, Uhr bzw. Handeingabe, fleißig bis faul), 12–24 Monate = **19 292 Tage, 33 703 Aktionen** (10 678 erledigt, 4 072 ausgelassen, 806 verschoben, 720 umgewandelt, 1 293 gekürzt, 1 148 anders gemacht, 977 Intervall-Einheiten, davon 285 mit Pull Buoy und 337 mit eigenem Titel, 1 056 Krafteinheiten mit Übungen, 641 mit Abschnitten, 152× krank, 73× verletzt, 41 Wettkämpfe, 12 Tests, 3 306 Coach-Fragen). Ergebnis im letzten Lauf: **0 Fehler, Daten-Check jede Nacht grün**.
- **Browser:** 37 Abläufe × WebKit/iPhone + Chromium (Intervalle mit Pull Buoy/Titel/Satz gleich, Satz hinzufügen/verschieben/löschen, Laufen bergauf, Kraft „Wie letztes Mal“, Kraft-Score, Gesamt-Form „Warum?“, Prognose-Hinweis, Umwandeln, km-Ansicht, Abschnitte, Coach schreiben, Plan bearbeiten, Grundabläufe); 74 Läufe. Im letzten Lauf 2 Zeitüberschreitungen beim Seitenaufruf unter Volllast (app „Einheit abhaken“, Plan-Übersicht 28 px) – einzeln wiederholt grün (34/34). Danach Runner entlastet (Simulation 8 Worker, Zeitlimit 90 s).
- **KI:** im großen Test keine KI-Aufrufe (eingebaute Coach-Engine + Zahlen-Prüfer auf jeder Antwort). Ein voller KI-Lauf nur bei Coach-Änderung und Schlüssel – lokal kein Schlüssel, darum übersprungen.
- **Beschleunigt:** Build nur einmal; Simulation in 18 Teilen statt einer Datei (Vitest verteilt nur Dateien); Browser in 3 Teilen mit je eigenem Server statt 1 Worker. Langsamste Teile: Simulation „erfahren-md-marathon“ 460 s (78 Wochen), Unit „longterm30 olympisch-erfahren“ 44 s, Browser „Umwandeln“ 70 s unter Last.

**Gefundene Fehler (vorher → nachher)**, jeder als dauerhafter Test (`auftrag36-regeln`, `auftrag36-kraft`, Simulation):
| Fund | vorher | nachher |
|---|---|---|
| nächtlicher Daten-Check (Simulation, alle Nutzer) | ein Testnutzer allein 95 Befunde/Jahr; erster Gesamtlauf: lange Einheit, Erholungswoche, Wettkampfwoche, harte Einheiten | 0 |
| Locker nach dem Wettkampf (frischer Plan nach Rennen) | Intervalle 3 Tage nach dem 10-km-Rennen | locker |
| Nachholen in der Wettkampfwoche | Schwellen-Intervalle am Montag vor dem Sprint | nicht mehr |
| Erholungswoche durch Lernstufen | 16 → 28 min, 79–82 % | kürzere Dauer bleibt |
| Kraft-Score | sprang 30 → 2 bzw. 8 → 31 | gleitend, eingeblendet |
| Kraft-Score ignorierte Einheiten ohne RPE | nur Regelmäßigkeit | zählt |
| Score-Obergrenze ohne Test | Sprung +13 bei der 15. Einheit | stufenlos |
| Lauftest-Vorschlag | blockiert durch geplanten Schwimm-Test | nur Lauftest blockiert |
| Nach dem Verschieben eines Satzes | falscher Satz aufgeklappt | wandert mit |
| Intervall „4 × 100 m in 1:55“ | kein Urteil (nur mit Pace) | Pace aus Zeit und Strecke |


## Tests während der Arbeit
Neu: `auftrag36-intervalle` (8), `auftrag36-kraft` (4), `auftrag36-prognose` (18), `auftrag36-regeln` (9) Unit-Tests; Browser `auftrag36-intervalle` (5) und `auftrag36-ablaeufe` (5) je WebKit + Chromium; Simulation `tests/sim` (36 Nutzer). Angepasst: `auftrag22.spec` (neue Intervall-Anzeige).

---

# Fix 3.23.1: Heute-Karte zu schmal und riesig hoch (14.11.)

**Stand:** veröffentlicht als 3.23.1 (14.11.): alle Tests grün (750), Sicherungen von Test- und echter App, erst stamio-test, dann echte App; Start-Test im Browser ok, 10 Minuten ohne Startfehler.

- **Fehler:** In der Heute-Karte rutschte der Umschalter „Minuten | km“ mit dem Haken in die Titelzeile. Der Titel schrumpfte auf 21–38 px, die Karte wurde 700–1100 px hoch.
- **Fix:** Titel (mit Symbol) füllt immer die erste Zeile, nur der Haken daneben, Umschalter darunter. Plan-Zeile und geöffnete Einheit hatten das Problem nicht (Umschalter steht dort schon unter dem Text) – jetzt dauerhaft mitgeprüft.
- **Warum die Überlauf-Tests es nicht fanden:** 1. Sie prüften nur, ob etwas über einen Rand ragt. Ein zu schmaler Titel ragt nirgends heraus, er wird nur schmal und hoch. 2. Ihre Testdaten hatten keine einzige Lauf-/Radeinheit mit Aufbau – der Umschalter erschien dort nie. 3. Der Test zum Umschalter (Auftrag 35) prüfte nur „ragt nichts heraus“ und nutzte einen kurzen Titel.
- **Neue Tests:** `auftrag35-umschalter-breite.spec.ts` (WebKit + Chromium, 320/375/390 px, Schrift normal und groß, Minuten und km, 4 der längsten und 2 häufige Titel aus echten Plänen): Titelbereich ≥ 60 % der Kartenbreite, Umschalter unter dem Titel, Karte nur eine Zeile höher, höchstens ca. 160 px (mittellange Titel) bzw. 210 px (längste). Mit altem Stand: 9 von 12 rot. Alle Überlauf-Tests prüfen jetzt zusätzlich „Text in zu schmalem Bereich“, und ihre Daten enthalten die lange Radeinheit.
- **Dabei gefunden und behoben (gleiche Ursache):** Datum auf Heute neben langem Zielnamen (12 px breit), Verbindungen und Notizen bei 130 % Zoom (≈ 40 px), Prognosen, Plan-Zeilen und -Kennzahlen, Wochenstunden, Fragebogen bei sehr großer Schrift. Bei normaler Größe sieht alles gleich aus wie vorher (Bildvergleich).

# Auftrag 35: Abschnitte, Kontraste, km-Ansicht, Einheit umwandeln, Puls-Zonen (13.11.)

**Stand:** Version **3.23.0**, **veröffentlicht am 14.11.** (erst Test-App, dann echte App; beide vorher gesichert, alle 3 Nutzer starten fehlerfrei, auch vom alten Stand aus; 10 Minuten ohne Startfehler). Gilt für alle Nutzer und alle Sportarten. Was du am iPhone tun kannst: FUER-JONAH.md.

## Was jetzt neu ist
| # | Punkt | Was vorher da war | Was jetzt geht |
|---|---|---|---|
| 1 | Abschnitte | nur Werte für die ganze Einheit; Aufwärmen drückte den Ø-Puls, Coach sagte „locker“ bzw. „eher locker“ falsch | Aufwärmen / Hauptteil / Ausklang (Schwimmen: Einschwimmen / Technik / Hauptserie / Ausschwimmen) je mit Dauer, Strecke, Ø/max. Puls, Pace bzw. Watt/Tempo bzw. Pace/100 m. Gesamtwerte rechnen sich daraus (Σ), einfache Eingabe bleibt. Bei Intervallen zusätzlich Aufwärmen und Ausklang. |
| 1 | Uhrdaten | Pulsverlauf nur auf dem Server | Neue Aufzeichnungen speichern einen kleinen Minuten-Verlauf. Die App erkennt den Hauptteil („Hauptteil 45 min, Ø Puls 147 (Zone 2), 100 % der Zeit in Zone 2“), Grenze korrigierbar („Aufwärmen bis Minute 15“). Ältere: aus Runden der Uhr bzw. km-Splits. |
| 1 | Coach | Zone am Ø der ganzen Einheit | Zone, Zeit in der Zielzone, Pace/Watt-Vorgabe nur am Hauptteil; Aufwärmen nie „zu locker“. Auch Scores, Prognose und Effizienz-Trends (Puls-basiert). Entkopplung unverändert. |
| 2 | Haken | Haken in Hintergrundfarbe – im Glas-Design sogar auf weißem Glas statt Grün (Ursache: Glas-Regel überschrieb das Grün) | weißer, kräftiger Haken auf vollem Grün, hell und dunkel |
| 2 | Kontraste | nur die Farb-Token geprüft | neuer Test misst jeden Bildschirm wie gezeichnet (WebKit + Chromium, hell + dunkel). Behoben: alle Platzhalter in Feldern (2,3:1 → AA), Anheften-Symbol im Coach, „Z1“ in der Zonen-Tabelle, „Aktiv geplant“ |
| 3 | Minuten / km | nur Minuten | Umschalter in Heute, Plan und Einheit, Wahl wird gemerkt (alle Geräte). Intervalle: „4 × 600 m an der Schwelle in ca. 3:00 (4:55–5:15/km), dazwischen 300 m traben“. Gesamt in beiden Ansichten dieselbe Strecke. Ohne gemessene Schwelle: „geschätzt – nach Gefühl 5-6/10“. |
| 4 | Umwandeln | nur „Plan bearbeiten“ | an jeder Einheit „Lieber Intervalle / locker / länger / kürzer“: Vorschlag mit Ablauf und Tempo, Prüfung (eigene Regeln, harte Tage nebeneinander, zu viele harte Einheiten, Spiel morgen, Ampel heute, Erholungswoche). Bei Bedenken ehrlich + leichtere Variante, „Trotzdem übernehmen“ geht immer. Coach, Woche und Chat kennen danach die neue Einheit. |
| 5 | Puls-Zonen | nur nach Tests | Vorschlag aus Uhrdaten (Maximalpuls mehrmals höher bzw. Schwellenpuls aus harten 20–30-min-Abschnitten) mit vorher/nachher und „Übernehmen“, Schutz gegen Messfehler und Fußball-Spitzen. Zonen-Seite zeigt je Wert Herkunft und Datum. |

## Selbst gefunden und behoben
- Tab-Leiste: Wer „Mehr“ antippte und gleich danach eine Unterseite, wurde manchmal wieder auf „Mehr“ zurückgeworfen (verspäteter Tab-Tipp; schon in 3.22.0, fiel beim Release-Test auf). Jetzt verfällt der verspätete Tipp; bei zwei schnellen Tipps gewinnt immer der letzte, und eine gleich danach geöffnete Einheit bleibt offen (beim zweiten Release-Versuch gefunden und behoben).
- Plan bearbeiten: Ein schon bestehender Hinweis galt als „neu“, wenn sich nur eine Zahl darin änderte (z. B. nach dem Kürzen einer Einheit „Woche 5: 102 % mehr“). Jetzt ohne Zahlen verglichen.

## Weitere Stellen mit demselben Problem (ein Wert für die ganze Einheit)
| Stelle | Problem | Lösung / Stand |
|---|---|---|
| Intervall-Einheiten | Ø Puls mit Pausen | **schon gelöst** (Ø nur der Belastungen, seit Auftrag 22) |
| Schwellentests | Aufwärmen im Ø | **schon gelöst** (Testteil 20–35 min bzw. Testfelder) |
| Schwimmen | Ø Pace aus Gesamtzeit mit Pausen und Technik | Technik-Einheiten zählen schon nicht; **neu**: Hauptserie eintragbar. Vorschlag: Schwimm-Score aus der Hauptserie, wenn eingetragen |
| Koppellauf nach dem Rad | erste km langsamer, Puls höher | **neu**: Abschnitte decken das ab (Übergang als Aufwärmen) |
| Lauf-Geh-Wechsel | Ø Pace mit Gehpausen | offen; Lösung: Laufanteile aus den Runden der Uhr getrennt werten |
| Teamsport | Ø Puls mit Halbzeit und Bank | offen; Lösung: Zeit in Zonen statt Ø (liefert die Uhr schon) |
| Intensitätsverteilung (Fortschritt) | ganze Einheit nach Ø Puls in eine Zone | offen; Lösung: Zeit in Zonen, wo vorhanden |
| Bestwert 5 km | Zeit aus ganzen Läufen mit Ein-/Auslaufen | offen; Lösung: schnellster 5-km-Abschnitt aus den Splits |
| Rad-Kadenz | Ø mit Rollphasen | klein; Lösung: nur Tretphasen |
| Rad-Tempo | Ø mit Hügeln/Wind | **schon gelöst** (Tempo-Trend nur aus flachen Fahrten) |
| Lange Einheiten mit Pausen | Pausen in der Dauer | **schon gelöst** (Bewegungszeit) |

## Tests
Alle grün im Release-Lauf: 3268 Unit-Tests, 738 Browser-Tests (WebKit/iPhone und Chromium), Plan-Check und Start-Test mit Kopien der echten Daten aller Nutzer. Neu: Kontrast-Test für jeden Bildschirm, Eingabe-/Anzeige-/Überlauf-Tests für Abschnitte, km-Ansicht, Umwandeln, Puls-Zonen und 3 Tests für die Tab-Leiste (langsames Gerät).

## Grenzen (ehrlich)
- Erkennung aus dem Pulsverlauf nur für Aufzeichnungen ab 3.23.0; ältere Rad-Aufzeichnungen ohne Runden bleiben ohne Abschnitte.
- Niedrigere Puls-Zonen schlägt die App nie automatisch vor (Training ist selten ganz ausbelastet) – dafür gibt es den Test.

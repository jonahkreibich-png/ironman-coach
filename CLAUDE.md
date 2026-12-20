# Feste Regeln (Jonah)

- **Autonom arbeiten, keine Fragen stellen.** Entscheidungen selbst treffen und mit Begründung in `ENTSCHEIDUNGEN.md` eintragen (fortlaufende Nummer).
- **Nichts kaufen.** Keine kostenpflichtigen Dienste, Domains, Abos oder Upgrades. Nur kostenlose Kontingente nutzen.
- **Keine Prüflisten für Jonah.** Selbst testen; Jonah bekommt nur, was er wirklich selbst tun muss (in `FUER-JONAH.md`).
- **Kurz und einfach auf Deutsch antworten.** Auch Dokumente (ERGEBNIS.md, FUER-JONAH.md) kurz und verständlich.
- **Immer erst in der Test-Umgebung testen** (`stamio-test`, https://stamio-test.pages.dev, `node scripts/deploy.mjs test`). Die echte App (`coach-app-efc7`, Worker `coach-api-efc7`, D1 `coach-db-efc7`) nur nach [scripts/release.md](scripts/release.md) ändern.
- **`ZUGANG.local.md` und Schlüssel nie committen.** Vor jedem Commit `node scripts/check-secrets.mjs`.

## Arbeitsweise
- Branch `entwicklung`; `main` nur nach scripts/release.md.
- Vor jeder Übergabe: `npm run typecheck && npm test && npm run build && npm run e2e`.
- Echte Daten nie verändern ohne vorheriges Backup (`wrangler d1 export … --remote` nach `data-export/`).
- Nutzerdaten auf dem Server nie direkt in der Datenbank ändern. Korrekturen nur mit `node scripts/korrektur.mjs` (Sicherung + normale Änderung mit Zeitstempel über den Sync, mit Ausgangsstand `base`), damit die Geräte sie sauber übernehmen (Auftrag 28).
- Veröffentlichen mit `node scripts/veroeffentlichen.mjs`: enthält Start-Test aller echten Nutzer im Browser (auch mit lokalem Stand der Vorversion) und die Prüfung danach mit automatischem Zurückrollen.
- Ergebnis eines Auftrags kurz in `ERGEBNIS.md`.
- **Jedes neue Feld bzw. jeder neue Bildschirm bekommt sofort Eingabe-, Anzeige- und Überlauf-Tests, sonst gilt die Aufgabe als nicht fertig** (Auftrag 29). Felder: Eintrag in `tests/e2e/auftrag29-felder.spec.ts` (VALUES; eintippen wie ein Mensch, neu laden, gleiche Zahl in Liste und Coach-Kontext), Zahlen nur über `parseInput`/`checkField` (`shared/validate.ts`) mit Einheit und Grenzen. Bildschirme laufen automatisch in `layout.spec.ts` und `auftrag29-ueberlauf.spec.ts` mit. Coach-Texte mit Zahlen laufen durch `verifyCoachText`/`checkValueClaims`, Plan-Änderungen über `applyAdjustments` (Dauer aus den Bausteinen).
- **Fehlerarten (Auftrag 51):** Jeder gefundene Fehler bekommt eine Fehlerart in `docs/fehlerarten.md` und möglichst einen automatischen Prüfer für die ganze Art (nicht nur für den einen Fall). Feste Prüfer: Feld-Prüfer, Anzeige-Prüfer, Zufalls-Tester (gefundene Abläufe bleiben als Tests), Mutationstests (`node scripts/mutation.mjs`, einmal je Auftrag; Erkennungsrate darf nicht sinken).
- **Neue Funktionen kommen in die Langzeit-Simulation** (Auftrag 54): Aktion in `tests/helpers/sim54.ts` bzw. `sim36.ts`, Prüfung gegen die Wahrheit, Eintrag in `docs/simulation-abdeckung.md`. Befunde der Simulation (auch Fehlalarme) sind Fehler.
- **Ehrliche Berichte** (Auftrag 56): In ERGEBNIS.md und FUER-JONAH.md nur Dateien nennen, die es wirklich gibt, und nur „ja“ schreiben, wenn ein echter Prüfer-Lauf es zeigt (Bild oder Test als Beleg dabei). Sichtbar Kaputtes ist „nein“, auch wenn ein Prüfer grün ist. Automatisch geprüft mit `node scripts/bericht-pruefen.mjs` (steckt im Pflichtlauf).
- Testläufe: `node scripts/pflichtlauf.mjs --schnell` während der Arbeit (alle Logik-Tests + Browser-Tests der geänderten Teile), `node scripts/pflichtlauf.mjs` voll vor jeder Veröffentlichung. Kein Test wird ohne Ersatz gelöscht; Zahl der Prüfungen darf nicht sinken.
- Pflicht vor jedem Release (Rot = kein Release, steckt in `node scripts/veroeffentlichen.mjs`): alle Tests inkl. Felder, Coach-Prüfer (300 Fälle), Überlauf, Abgleich; Plan-Check und Start-Test mit Kopien der echten Daten aller Nutzer.

## Text-Regeln (Auftrag 46)
- Nur das Wichtigste. **Nicht kürzen, sondern umschreiben.** Eine Stelle: `shared/texttidy.ts` (`shortTitle`, `plainText`, `splitMsg`, Prüfer `textIssues`).
- Titel höchstens etwa 40 Zeichen. Der Titel steht nicht noch einmal im Text, jede Zahl nur einmal pro Karte.
- Keine internen Wörter: „Nachweis“, „Kraulnachweis“, „Stufe 5“ im Fließtext, „Reiz“, „Plan-Pflege“, „Upkeep“, „Trainingsregeln abgeglichen“.
- Coach-Nachricht: eine Kernaussage + höchstens 2 kurze Sätze, Details erst beim Antippen. Anleitung: pro Teil ein Fokus.
- Texte nach Geschlecht (kein „Frauen“ bei Männern). Keine Widersprüche („wird länger“ und „so gut wie dein Bestwert“).
- Hintergrund-Änderungen leise: im Coach nur die nächsten 14 Tage oder Deutliches, sonst nur unter Plan → Änderungen.
- Mitteilungen: nur mit echter Trainingszeit eine Uhrzeit nennen, kein gleicher Text innerhalb von 7 Tagen, nichts doppelt.
- Neue Texte kommen in den Text-Prüfer-Test (`tests/unit/auftrag46-texte.test.ts`); Rot = nicht fertig.

## Bestehende Implementierung zuerst pruefen

- Jede Entwicklungsphase beginnt mit einer gruendlichen Untersuchung der zugehoerigen bestehenden Implementierung, bevor neue Funktionen, Berechnungen, Datenstrukturen, Tabellen, APIs oder Algorithmen entstehen.
- Vorhandene Komponenten, Berechnungen, Datenbankabfragen, Schnittstellen, Aufrufstellen und ihre Verbindungen suchen. Datenfluss, Aktualitaet der verwendeten Daten, Berechnungen, Zuordnungen, doppelte Implementierungen und fehlende/falsche Aufrufe pruefen.
- Fehlerursachen zuerst im bestehenden Code beheben. Geeignete Komponenten und Datenmodelle weiterverwenden; Kompatibilitaet und vorhandene Nutzerdaten schuetzen. Doppelte Logik nur bei sicherer Abloesung entfernen.
- Neue Funktionen, Dateien, Tabellen oder Abhaengigkeiten nur bei tatsaechlich fehlender Funktion oder ungeeigneter Architektur; Bedarf begruenden und in die bestehende Architektur integrieren. Kein paralleles System fuer dieselbe Aufgabe.
- Bei einschlaegigen Aenderungen ausdruecklich vorhandene Hintergrundanalyse, automatische Plananpassung, Fitness-Scores, Schwimmstufen und Rekorde, SOLL-/IST-Auswertung, Trainingsampel, Coach-Kontext und Benachrichtigungen, automatische Neuberechnung, Trainingshistorie und Speicherung, CTL/ATL/TSB, Trainingsvorlagen und Synchronisierung zwischen Tabs untersuchen.
- Vor Aenderungen nach Moeglichkeit den konkreten Fehler durch einen Test reproduzieren; vorhandene Tests erweitern statt parallele Testsuiten aufzubauen. Nach dem Fix erfolgreiche Regression und betroffene Nachbarfunktionen pruefen.
- Bericht bei groesseren Aenderungen: Was war vorhanden? Welcher Fehler wurde gefunden? Welche bestehende Funktion wurde verbessert? Welche Erweiterung war wirklich notwendig und warum? Welche tatsaechlich ausgefuehrten Tests bestaetigen die Korrektur?
- Oberste Prioritaet: Ursachen beseitigen, vorhandene Architektur sinnvoll nutzen und Stabilitaet verbessern; nicht moeglichst viel neuen Code erzeugen.

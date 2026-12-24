/* „Neu in dieser Version“ (Auftrag 5 E6): nach einem Update einmal 2-3 Punkte, damit Tester wissen, was sie ausprobieren sollen. */
export const WHATS_NEW: { version: string; items: string[] }[] = [
  { version: '3.47.0', items: [
    'Intervalle wachsen mit deiner Leistung: Vor der Einheit steht, was du letztes Mal geschafft hast, danach, was nächstes Mal kommt.',
    'Pro Sportart gibt es nur noch eine Schwelle. Wo sie herkommt, steht dabei.',
    'Fällt dein Teamtraining länger aus (z. B. Winterpause), plant die App Ersatz ein. Du siehst die Änderung vorher und kannst sie zurücknehmen.',
    'Erledigte Einheiten zeigen deine Dauer und klein darunter die geplante.'
  ] },
  { version: '3.46.0', items: [
    'Fortschritt: Tippst du eine Kurve an, öffnet sich ein großes Blatt mit Zeitraum, Werten und „Was hilft“. Fährst du mit dem Finger darüber, siehst du Datum und Wert.',
    'Prognosen sind alle gleich aufgebaut: oben Zeit, Ziel, Basis und Sicherheit, der Rest unter „Details“. Die Cardiofitness der Uhr zählt nicht mehr wie ein Lauftest.',
    'Schwimmen: Unter „Weitere Werte“ stehen die Werte je Lage (Kraul, Brust …), auch von der Uhr. Weitere Lagen nimmst du mit „+ Lage“ dazu.',
    'Coach: versteht „doch nicht“, fragt nicht doppelt nach und hält ein Datum nicht mehr für ein Ziel.'
  ] },
  { version: '3.45.0', items: [
    'Einheiten mit Abschnitten: Dauer und Strecke sind immer deren Summe. Zeiten stehen überall als Minuten:Sekunden.',
    'Belastung zählt jetzt nach dem Puls in jedem Abschnitt. Eine Karte zeigt die letzten 7 Tage gegen das Gewohnte.',
    'Cardiofitness und Cardio-Erholung aus Apple Health haben eigene Karten. Neu unter Trends: „Ziel und Plan“ und Atemfrequenz.',
    'Plan: Ausgefallenes steht nur noch als eine graue Zeile da.'
  ] },
  { version: '3.44.0', items: [
    'Ausgelassenes verschwindet überall. Lässt du etwas öfter aus, fragt die App einmal, ob du es verschieben oder pausieren willst.',
    'Einfache Wörter: zum Beispiel „Fitness“ und „Müdigkeit“ statt Abkürzungen. Fachwörter stehen nur noch mit Erklärung da.',
    'Plan: Vor Marathon und Halbmarathon schlägt die App bei Bedarf einen 4. lockeren Lauf vor. Der Umfang steigt höchstens etwa 10 % pro Jahr.',
    'Morgens fragt der Coach nach Werten, wenn eine Woche lang keine kamen. „Was steht heute an?“ zeigt den Ablauf.'
  ] },
  { version: '3.43.0', items: [
    'Plan: Er richtet sich nach deinem nächsten Ziel. Passt etwas nicht, zeigt Heute einen Vorschlag mit Vorschau. Ohne dein Okay ändert sich nichts.',
    'Widersprechen sich deine Angaben, fragt die App einmal nach (zum Beispiel Räder oder wie oft pro Woche).',
    'Tests: Bei Zeit oder Pace fragt die App nach, wenn ein Wert nicht passt. Teile „so weit wie möglich“ haben keine feste Zahl mehr.',
    'Scores: Das Fenster zeigt oben nur das Wichtigste, der Rest steht unter „Details“.'
  ] },
  { version: '3.42.0', items: [
    'Coach: Ein fälliger Test kommt jetzt mit Vorschlag. Mit „Übernehmen“ wird eine passende Einheit zum Test.',
    'Testverlauf: Ab vier Tests siehst du unter Zonen und Tests eine kleine Kurve (oben = besser).',
    'Rampentest: Der Wattwert kommt aus der besten Minute deiner Uhrdatei.',
    'Schwimmen: Lädst du eine Datei noch einmal, werden fehlende Bahnen und Lagen ergänzt.',
    'Coach: Morgen-Nachricht, Mitteilung und Antworten im Chat sind klarer und vollständig.'
  ] },
  { version: '3.41.0', items: [
    'Watt: Unter Ausrüstung wählst du je Rad und Rolle, wie genau deine Watt sind: genau, ungenau oder keine. Gilt ab heute.',
    'Frühere Fahrten kannst du danach neu bewerten lassen. Vorher siehst du, was sich ändert.'
  ] },
  { version: '3.40.0', items: [
    'Minuswerte: Neben Feldern, die unter null gehen können (zum Beispiel Temperatur), gibt es einen ±-Knopf. Die iPhone-Tastatur hat kein Minus.',
    'Ungültige Eingaben sind jetzt rot markiert. Datum mit Komma (15,12) geht auch.'
  ] },
  { version: '3.39.0', items: [
    'Tests: Nach dem Einlesen schlägt die App die Test-Werte aus deiner Uhr vor (zum Beispiel die Zeit der 400 m). Mit „Passt“ stehen sie in den Feldern.',
    'Unter Zonen und Tests siehst du alle Tests derselben Art mit dem Unterschied zum letzten Mal. Ist dein letzter Test länger als 8 Wochen her, erinnert dich der Coach.'
  ] },
  { version: '3.38.0', items: [
    'Schwimmen: Lage und Übung sind getrennt. Du wählst die Lage (Kraul, Brust, Rücken, Delfin, Lagen) und die Übung (normal, Technik, Beine, Arme).',
    'Brust-Beine zählt als Beinarbeit, Technik nie als Kraul. Die Lagen, die du schwimmst, stehen in der Auswahl oben.'
  ] },
  { version: '3.37.0', items: [
    'Uhrdaten im Ablauf: Die App legt die Runden deiner Uhr auf den geplanten Ablauf, vom Einschwimmen bis zum Ausschwimmen. 50 + 25 + 25 m mit kurzer Pause zählen als eine 100-m-Wiederholung.',
    'Nach dem Einlesen zeigt die Einheit „So habe ich deine Uhrdaten zugeordnet“ mit „Passt“ oder „Anpassen“. Deine eigenen Einträge bleiben; neu zuordnen nur mit dem Knopf, mit Rückgängig.'
  ] },
  { version: '3.36.0', items: [
    'Heutige und vergangene Einheiten bleiben, wie sie am Trainingstag geplant waren. Anpassungen an Tempo, Zonen oder Stufen gelten nur für kommende Einheiten.',
    'Eine heutige Einheit änderst nur du (Umwandeln, Verschieben, mit Rückgängig). Nur bei roter Ampel oder Schmerz passt der Coach sie morgens noch an.'
  ] },
  { version: '3.35.0', items: [
    'Tests verständlich: oben „So läuft der Test“ mit Teil A, B, C. Im Ablauf hat jeder Test-Teil eigene Felder (z. B. „Wie weit am Stück?“). Danach zeigt eine Karte deine Werte, den Vergleich mit dem letzten Test und was sich ändert, mit „Rückgängig“.',
    'Coach: Hinweise ohne Einheit kommen gesammelt in einer Nachricht pro Tag. Etappenziele gelten erst als erreicht, wenn auch deine Zonen so weit sind. Anleitungen ohne doppelte Klammern.',
    'Extra-Einheiten zeigen im Plan, was du gemacht hast (Dauer, Strecke, Pace). Am 1. steht der Monatsrückblick in der Morgen-Mitteilung.'
  ] },
  { version: '3.34.0', items: [
    'Die App startet wie eine echte App: nach einem Neustart oder langer Pause auf Heute, der Plan auf dieser Woche. Angefangene Eingaben bleiben erhalten.',
    'Extra-Einheiten sehen aus wie geplante und zählen überall gleich, mit Ablauf, Bewertung und Uhrzeit. In jedem Teil gibt es „Weitere Werte“, zum Beispiel Schrittfrequenz, Höhenmeter und Hilfsmittel.',
    'Strecke, Pace, Dauer: Zwei Werte eintragen, die Dauer rechnet die App. Neu sind auch das Tempo je Lage unter Zonen und Tests und ein Monatsrückblick.'
  ] },
  { version: '3.33.0', items: [
    'Coach: eine Nachricht pro Einheit mit dem Wichtigsten in einem Satz, Details beim Antippen. Änderst du Werte, steht nur klein „aktualisiert“ dabei. Beim Hochscrollen verschwinden die Schnellantworten und machen Platz.',
    'Wochenrückblick, Fortschritt und Coach sagen, was die Zahlen bedeuten und wie sie sich verändert haben. Morgens kommt höchstens eine Mitteilung, erst wenn die Werte vom Ring oder der Uhr da sind.',
    'Intervalle heißen nach der Strecke, wenn du nach Strecke trainierst (4 × 600 m). Rad-Wiederholungen in km. Neu: eigenes Ziel mit Pull Buoy aus deinen Werten.'
  ] },
  { version: '3.32.0', items: [
    'Ablauf versteht, was du gemacht hast: getauschte Sätze zählen wie geplant, leere heißen „nicht eingetragen“ (ein Tipp auf „gemacht“ oder „ausgelassen“). Zwei Werte eingeben, den dritten rechnet die App (Strecke, Zeit, Pace).',
    'Weniger Text: kurze Titel, Coach-Nachrichten mit Details zum Aufklappen. Mitteilungen nur mit echter Trainingszeit, abwechslungsreich und nichts doppelt.',
    'Verbindungen (z. B. Oura) bleiben verbunden, auch wenn der Anbieter kurz gestört ist. Neu: Frag den Coach nach dem Wetter; Teamsport mit mehreren Saison-Zeiträumen.'
  ] },
  { version: '3.31.0', items: [
    'Teamsport mit Saison und Pausen, die jedes Jahr gelten (z. B. Winterpause 15.12.–31.1.), „endet am …“, mehrere Teams oder Gruppentermine (z. B. Fußball und Lauftreff). An Feiertagen keine Termine. Ändern unter Mehr → Berücksichtigungen, der Plan passt sich an.',
    'Fragebogen kürzer: am Anfang nur das Nötigste mit kurzem Gesundheits-Check, der Rest später als kleine „Ergänzen“-Karte. Jeden Teil einzeln ändern unter Profil → Deine Angaben. Neu: Trainingszeit (für Erinnerungen), Ort (Feiertage, Wetter-Hinweise bei Hitze, Gewitter, Glätte, Sturm), Kraft nach Ort und Erfahrung, Ernährungsziel.',
    'Essen: Ernährungsziel wählbar, die Foto-Schätzung ist weg. Neue Test-Art gilt auf Wunsch auch für schon geplante Tests. App fühlt sich beim langen Drücken wie eine echte App an.'
  ] },
  { version: '3.30.0', items: [
    'Mitteilungen passen zu deinem Training: Erinnerungen nur, wenn die Uhrzeit bekannt ist (eingetragen oder aus deinen Aufzeichnungen gelernt), am Vorabend früher Einheiten mit Packliste und Bettzeit, höchstens 3 pro Tag, nie zweimal derselbe Text. Neu: Test-Vortag mit Ablauf, Wettkampfwoche, „Inhalte auf dem Sperrbildschirm ausblenden“.',
    'Steigerung nach echten Ergebnissen jetzt auch beim Schwimmen und bei Kraft (mehr Gewicht nach geschafften Sätzen), nach Pausen eine Stufe zurück. Die Warum-Zeile nennt Stufe und nächste Stufe. Neue Test-Arten (5 km, 2 × 8 min, Rampe, T30) unter Zonen und Tests.',
    'Übersichtlicher: Heute höchstens 2 Hinweise, „Zuletzt“ zeigt auch Extra-Einheiten, Plan-Änderungen je Einheit mit dem Unterschied unterm Strich, Plan-Nachrichten im Coach pro Woche zusammengefasst, Einheiten ohne Eintrag mit „?“.'
  ] },
  { version: '3.29.0', items: [
    'Einheiten aufgeräumt: Die Anleitung steht vor dem Training wieder oben (nach dem Training eingeklappt über dem Ablauf, im Heute-Tab „Anleitung ›“). Kurzer Titel, ein Abzeichen („✓ erledigt · anders als geplant“), „Geplant“ nur einmal. Die Box „verschoben/angepasst“ zeigt nur noch, was sich wirklich geändert hat – ohne Wiederholungen.',
    'Der Plan richtet sich nach deinem echten Training der letzten 4 Wochen: weniger Stunden, lange Einheiten höchstens etwa 10 min über deiner längsten, mit Begründung – trainierst du mehr, steigt er wieder. Tests verschwinden nicht mehr still, sondern werden neu eingeplant.',
    'Heute: deutlicher Hinweis, wenn eine Verbindung (z. B. Oura) neu angemeldet werden muss, einmal pro Woche „Hast du diese Woche trainiert?“ zum schnellen Abhaken und ein Angebot für Erinnerungen.'
  ] },
  { version: '3.28.0', items: [
    'Coach: versteht „Wie fit bin ich?“ und „Bin ich übertrainiert?“, nennt deine Zonen für Laufen, Rad und Schwimmen und bietet bei roter Ampel eine Pause statt nur „kürzer“ an. Fitness-Ziel ohne Wettkampf: alle 8 Wochen ein Test als Vorschlag.',
    'Auswertung genauer: Lauf-Geh-Wechsel zählt nur die Laufteile, Teamsport und die Verteilung locker/mittel/hart rechnen mit der Zeit in den Zonen, 5 und 10 km auch aus dem schnellsten Abschnitt eines längeren Laufs. Triathlon-Teilzeiten und Freiwasser aktualisieren die Zonen.',
    'Dauern überall gleich geschrieben (z. B. „1 h 30 min“, „45 min 30 s“), unter Zeitfeldern steht immer, was gespeichert ist. Der Hinweis „Neue Version“ verdeckt kein offenes Fenster mehr, und die App lädt in Teilen.'
  ] },
  { version: '3.27.0', items: [
    'Zeiten ohne Doppelpunkt: einfach Ziffern tippen, der Doppelpunkt kommt von selbst (530 → 5:30, 14530 → 1:45:30). Komma und Punkt gehen auch. Unter dem Feld steht, was die App verstanden hat; ist es unklar (z. B. 5,3), fragt sie kurz nach.',
    'Ein Wettkampf zählt als Test: Er aktualisiert deine Zonen (z. B. Halbmarathon → Schwellen-Pace), und der nächste Test seiner Sportart kommt erst 8 Wochen später. In den 2 Wochen nach einem Wettkampf gibt es keinen Test.',
    'Viele kleine Fehler behoben, u. a.: Teamsport bleibt beim Bearbeiten Teamsport, der Coach zählt „wie geplant“ abgehakte Einheiten in der Woche und beantwortet „Wie viele Stunden diese Woche?“ und „Wann ist der nächste Test?“ richtig.'
  ] },
  { version: '3.26.0', items: [
    'Der Ablauf zeigt jetzt die ganze Einheit, auch lockere Teile (z. B. 20 min locker vor den Hügelsprints), mit Summe geplant und gemacht. Was du einträgst (z. B. 3 × 10 statt 2 × 8 min), steht danach überall: Titel, Coach, Belastung, Woche.',
    'Einfacher eintragen: im Satz oben Wiederholungen [−] [+], Dauer und Pause. Gleicher Satz neu? Die App fragt „Zu Satz 1 hinzufügen?“. Abgehakt ohne Werte gilt wie geplant. Minuten und km stehen jetzt immer zusammen.',
    'Kurze Sprints und Hügel: Gefühl statt Puls bzw. Tempo. Umwandeln zeigt vorher eine Vorschau (Vorher → Nachher, Woche) und andere Vorschläge; „Original wiederherstellen“ geht auch später.'
  ] },
  { version: '3.25.0', items: [
    'Einheiten übersichtlich: ein „Ablauf“ von oben nach unten (Aufwärmen → Sätze → Ausklang; Kraft: Übungen), je Zeile Soll, Ist und Urteil. Antippen öffnet ein Fenster nur für diesen Teil – auch über das Bild oben. Nichts klappt mehr auf.',
    "„Wie geplant gemacht“ füllt den ganzen Ablauf, danach änderst du nur, was anders war. Nach Löschen oder Ändern kannst du alles rückgängig machen, auch mehrere Schritte.",
    'Nachtragen mit Datum: offene Einheiten mit Wochentag und Datum, je Einheit „Nachtragen“ oder „Nicht gemacht“.'
  ] },
  { version: '3.24.0', items: [
    'Intervalle nach Sätzen: „4 × 100 m Kraul“ als kurze Liste, eine Zeile je Wiederholung, Antippen öffnet die Details. „Ganzer Satz gleich“ (z. B. alle in 1:55), einzelne Wiederholungen abweichend. Je Satz: Titel, Lage, Hilfsmittel (Pull Buoy, Kickboard, Paddles, Flossen), Zone; Laufen/Rad: Art (bergauf, Fahrtspiel …) und Untergrund. Coach, Kraul am Stück und Scores nutzen, was du wirklich gemacht hast.',
    'Kraft: „Wie letztes Mal“ übernimmt Übungen und Gewichte. Der Kraft-Score zählt jetzt auch Umfang je Bereich, Abdeckung (Beine, einbeinig, Rumpf, Zug, Druck) und Steigerung der Gewichte.',
    'Prognose: Passen Schwelle und VO2max deiner Uhr nicht zusammen, sagt die App das ehrlich und schlägt einen Lauftest vor. Gesamt-Form hat ein „Warum?“.'
  ] },
  { version: '3.23.1', items: [
    'Heute: Einheiten mit Umschalter „Minuten | km“ sind wieder gut lesbar. Der Titel nutzt die ganze Breite, der Umschalter steht darunter (vorher brach der Titel nach fast jedem Buchstaben um).',
    'Bei großer Schrift oder Zoom werden Listen, Plan-Zeilen und die Prognose-Tabelle nicht mehr zu schmal: Was daneben steht, rutscht in die nächste Zeile.'
  ] },
  { version: '3.23.0', items: [
    'Einheiten nach Abschnitten: Aufwärmen, Hauptteil und Ausklang (Schwimmen auch Technik) mit eigenen Werten. Von der Uhr erkennt die App den Hauptteil selbst („Hauptteil 40 min, Ø Puls 147 (Zone 2)“), die Grenze kannst du korrigieren. Der Coach bewertet die Zone nur noch am Hauptteil.',
    'Lauf und Rad in Minuten oder km: umschalten in Heute, Plan und Einheit, auch Intervalle („4 × 600 m in ca. 3:00, 300 m traben“). Und an jeder Einheit: „Lieber Intervalle / locker / länger / kürzer“ mit Prüfung der Woche.',
    'Puls-Zonen: Zeigen deine Uhrdaten mehrmals einen höheren Maximal- oder Schwellenpuls, schlägt die App neue Zonen vor (vorher/nachher). Unter Zonen steht jetzt, woher jeder Wert stammt. Dazu: kräftiger weißer Haken bei erledigten Einheiten und bessere Kontraste.'
  ] },
  { version: '3.22.0', items: [
    'Tab-Leiste noch näher an iOS 26: gefüllte, kräftige Symbole, breite dunkle Markierung, und beim Wechsel eine flache Glas-Kapsel, die sich über beide Tabs spannt, den Inhalt darunter vergrößert und die Farbe mitnimmt.',
    'Coach: Hinweise kommen nur noch bei neuer Erkenntnis, nicht jede Woche fast gleich. Bewertungen nennen deine Morgenwerte nur noch, wenn sie für die Einheit wichtig sind. Keine doppelten Angaben mehr wie „60 min (60 min)“.',
    'Plan: ältere Pläne werden an die Trainingsregeln angepasst (z. B. Erholungswoche bei etwa 60–70 %), mit Mitteilung und Rückgängig. Watt von einer Rolle ohne Wattmessung gelten als Schätzung und zählen nicht für Bestwerte und Trends.'
  ] },
  { version: '3.21.0', items: [
    'Mitteilungen: Unter Mehr steht jetzt der richtige Stand („An“ statt fälschlich „Aus“). „Test senden“ wartet, bis die Mitteilung wirklich auf deinem Gerät angekommen ist, und sagt es ehrlich. Unter Mehr → Mitteilungen siehst du die letzten 7 Tage: gesendet, angenommen, angekommen.',
    'Tab-Leiste wie in Apples Fitness-App: Ein Tipp wechselt immer sofort den Tab, die Auswahl hebt sich als Glastropfen ab und gleitet hinüber, die Leiste gibt elastisch nach. Sie schrumpft beim Scrollen nicht mehr und zeigt nie mehr eine Beschriftung doppelt.'
  ] },
  { version: '3.20.0', items: [
    'Coach: pro Frage eine klare Antwort. Fällt Training aus oder willst du heute noch etwas machen, schlägt er einen passenden Ersatz mit Dauer vor (z. B. 40 min locker Rad) – mit „Übernehmen“. Er weiß, was du heute schon gemacht hast, und bleibt bei seinem Angebot.',
    'Tab-Leiste wie in iOS 26: Halten macht die ganze Leiste größer und sie federt zurück, die Auswahl gleitet wie ein Tropfen, beim Runterscrollen wird die Leiste kleiner, beim Hochscrollen wieder groß.'
  ] },
  { version: '3.19.0', items: [
    'Coach öffnet sofort, auch mit langem Verlauf: gezeigt werden die letzten 30 Nachrichten, ältere kommen beim Hochscrollen. Alle Tabs wechseln schneller.',
    'Mitteilungen: Unter Mehr → Mitteilungen siehst du ehrlich, ob sie auf diesem Gerät aktiv sind und wann die letzte ankam. Mit „Test senden“ und neuer Ruhezeit für die Schule. Die App meldet das Gerät selbst neu an, wenn nötig.'
  ] },
  { version: '3.18.0', items: [
    '„Anders gemacht“ vollständig: lockerer/härter mit Zone, kürzer/länger/abgebrochen mit Dauer und Distanz, eigene Intervalle, andere Sportart mit ihren Feldern, drinnen/draußen, aufgeteilt in Teile, ohne Teil (z. B. ohne Koppel, nur Brust). Titel, Belastung und Coach nutzen das Gemachte.',
    'Plan-Übersicht: kleine Symbole (⚡ hart, 🎯 Test, 🏁 Wettkampf, 🔗 Koppel, 🌙 Erholung, 🛠 Technik, ↔ lang, ✎ angepasst), Farbstreifen je Intensität, Tests als eigene Karte und oben eine Zeile je Woche. Legende im Lexikon.',
    'Coach unterscheidet Bestwert, Tageswert und Trend („Heute 75 m am Stück, dein Bestwert sind 100 m“). Ruhiger nach dem App-Wechsel, Tab-Leiste sitzt nach dem Drehen richtig.'
  ] },
  { version: '3.17.0', items: [
    '„Anders gemacht“: Beim Abhaken wählst du „So wie geplant“ oder „Anders gemacht“ (z. B. locker statt Intervalle, kürzer, andere Sportart, mit Grund). Der Titel zeigt dann, was du wirklich gemacht hast, der Coach bewertet genau das.',
    'Plan: Mit dem „+“ an jedem Tag legst du dort sofort eine Extra-Einheit an. Titel, Dauer und Beschreibung stimmen jetzt immer überein.',
    'Eingaben verstehen Einheiten (102 cm oder 1,02 m, 1:30 h, 1.500 m). Der Abgleich holt kurze Aussetzer still nach und meldet sich nur, wenn wirklich etwas nicht gesichert ist – mit „Erneut versuchen“.'
  ] },
  { version: '3.16.0', items: [
    'Die App startet wieder bei allen. Ein Fehler in einem Bereich zeigt jetzt nur dort „konnte nicht geladen werden“, der Rest funktioniert weiter. Startet die App doch einmal nicht, gibt es „Erneut versuchen“ (holt auch eine neue Version).',
    'Startbildschirm: „Ich habe schon ein Konto“ nimmt Wiederherstellungscode und Kopplungscode im selben Feld. Auf Heute erinnert eine Karte daran, deinen Wiederherstellungscode zu sichern.'
  ] },
  { version: '3.15.0', items: [
    'Neue Farben passend zum Icon: ruhiges Dunkel mit dezentem Petrol oben, Akzente in Petrol, Orange nur für Wichtiges.',
    '„Ich bin wieder gesund“ funktioniert wieder zuverlässig: Wiedereinstieg ab heute, auf allen Geräten gleich, mit Rückgängig. Nach Schmerzen gibt es jetzt „Wieder schmerzfrei“ (auf Heute oder im Coach).'
  ] },
  { version: '3.14.0', items: [
    'Die App öffnet ruhiger: kein heller Blitz mehr, nichts springt, sie zeigt sofort deinen letzten Stand. Was der Abgleich Neues bringt, gleitet sanft an seinen Platz statt die Seite neu aufzubauen.',
    'Ein neuer Plan von einem anderen Gerät lädt die App nicht mehr neu, er erscheint einfach.'
  ] },
  { version: '3.13.2', items: [
    'Neues App-Icon: eine Welle, die in einen Bogen nach oben übergeht, mit dem Ziel als orangem Punkt. Das iPhone zeigt es erst, wenn du die App neu zum Home-Bildschirm hinzufügst. So geht nichts verloren: neue App in Safari hinzufügen, dort mit deinem Konto verbinden (in der alten App Mehr → Konto → „Gerät hinzufügen“, Code in der neuen eingeben), erst dann das alte Icon löschen.'
  ] },
  { version: '3.13.1', items: [
    'Mitteilungen gehen jetzt: Mehr → Einstellungen → Mitteilungen → „Mitteilungen erlauben“ (auf dem iPhone in der App vom Home-Bildschirm). Ein Fehler hatte das bisher verhindert.',
    'Die App startet jetzt auch ohne Internet vom Home-Bildschirm und zeigt „Neue Version“, wenn es ein Update gibt.',
    'Verbindungen stehen jetzt unter Einstellungen. Der alte Plan-Generator ist weg: Den Plan erstellt der Fragebogen, Änderungen am Profil planen automatisch neu.'
  ] },
  { version: '3.13.0', items: [
    'Mehr ist neu sortiert wie die iPhone-Einstellungen: Suche oben, deine Profilkarte mit Bild, dann Konto, Training, Verbindungen, Einstellungen, Daten und Datenschutz, Hilfe und Über. Nichts ist weggefallen, nur besser einsortiert. Zurück-Wischen bringt dich zur Liste.',
    'Der KI-Coach bekommt nur noch die Daten, die zur Frage passen: schnellere und genauere Antworten. Er beachtet eine eingetragene Krankheit, ändert nur das Training und den Tag, die du nennst, und schreibt nichts als erledigt, was erst ein Vorschlag ist.',
    'Der Regel-Coach versteht Daten wie „auf den 3.11“ und „den Lauftest“ und schreibt ohne doppelte Punkte und Floskeln.'
  ] },
  { version: '3.12.0', items: [
    'Tab-Leiste wie in iOS 26: eine einzige Glas-Linse, die mit Feder gleitet, sich beim schnellen Ziehen dehnt und weich am nächsten Tab einrastet. Antippen gleitet ebenso, ohne Ruckeln beim Wechsel.',
    'Prognose: „Erwartet am Wettkampftag“ rechnet jetzt immer mit deiner Entwicklung bis dahin – ohne viele eigene Daten mit typischen Fortschritten (nach Niveau, Alter, Sportart, Umfang), mit mehr Daten zählt dein eigener Trend mehr. „Warum?“ sagt, woraus die Hochrechnung stammt.',
    'Prognosen nur für deine Sportarten: Passt ein Ziel nicht dazu (z. B. Triathlon ohne Laufen), steht beim Ziel ein kurzer Hinweis statt einer Prognose.'
  ] },
  { version: '3.11.0', items: [
    'Fortschritt: eine eigene Prognose für jedes Ziel (das nächste zuerst, Platzhalter-Termine gekennzeichnet), heute und am Wettkampftag, mit „Zuletzt aktualisiert“ und „Warum?“. Ziele in über einem Jahr zeigen einen ehrlichen Bereich (z. B. „ca. 11–13 h, wenn du den Plan durchziehst“); Einsteiger, Schwimm-Technik und Jugendliche entwickeln sich in der Rechnung jetzt realistisch schneller.',
    'Wunschzeit: je Disziplin, was nötig wäre und was die Prognose sagt, ob sie realistisch, ambitioniert oder sehr unwahrscheinlich ist, der größte Hebel und Pacing passend zur Wunschzeit. Der Plan ändert sich dadurch nicht – nur wenn du „Plan auf Wunschzeit ausrichten“ (mit Vorschau) bestätigst.',
    'Alle Bereiche im Fortschritt lassen sich einklappen (die App merkt es sich). Tab-Leiste: gedrückt halten oder über die Leiste wischen zeigt eine Glas-Linse, die dem Finger folgt; loslassen öffnet den Tab.'
  ] },
  { version: '3.10.0', items: [
    'Neu: Intervalle eintragen und auswerten. Unter den Werten jeder Intervall-Einheit steht die geplante Liste (z. B. 2×10 min Sweet Spot) mit Dauer, Puls, Pace oder Watt, Kadenz, RPE und Pause. Werte der Uhr (Runden, intervals.icu oder der Puls-Verlauf) stehen automatisch drin, von Hand Eingetragenes gilt. Kleine Balken zeigen je Intervall: im Ziel, zu hart oder zu locker.',
    'Der Coach bewertet die Intervalle (gleichmäßig, Pulsanstieg, Erholung in den Pausen, Vergleich mit derselben Einheit vor 2-4 Wochen) und gibt die nächste Stufe nur frei, wenn die Ist-Werte passen. Unmögliche Werte (z. B. Puls 300 oder 200 km in 30 min) werden freundlich abgelehnt oder hinterfragt.',
    'Mehr Sicherheit: Änderungen am iPhone und am PC an derselben Einheit gehen nicht mehr verloren, die App rechnet in deiner Zeitzone (auch auf Reisen), größere Schrift aus den iPhone-Einstellungen wirkt jetzt, und Farben haben mehr Kontrast.'
  ] },
  { version: '3.9.0', items: [
    'Neu: „Jetzt abrufen“ bei jeder Verbindung und in jeder Einheit – mit klarer Rückmeldung, ob eine Aufzeichnung gefunden und eingetragen wurde. Frühere Workouts (bis 12 Monate) kommen einmalig dazu und machen die Scores genauer.',
    'Mehr Werte unter „Weitere Werte“ (z. B. Höhenmeter, Temperatur, Schuh, Normalized Power, Verpflegung, Puls und Brust-Tempo beim Schwimmen, Sprints). Scores zählen jetzt alle Einheiten des letzten Jahres, ältere mit weniger Gewicht; von Hand Eingetragenes zählt wie von der Uhr.',
    'Schwimmen: Hilfsmittel stehen an jeder Einheit, Kickbrett und Pull Buoy im Wechsel, Tempo-Vorgaben aus deinem echten Tempo je Lage. Kraul und Pull Buoy werden gleich bewertet, jede Coach-Meldung kommt nur noch einmal, und Vorschläge zeigen klar, was von wann nach wann geht.'
  ] },
  { version: '3.8.0', items: [
    'Plan mit Trainingsdashboard zum Einklappen. Einheiten bleiben direkt abhakbar; Verschieben und Tauschen funktionieren über mehrere Wochen.',
    'Trainingsvorlagen für Schwimmen, Rad, Laufen und Kraft: Vorschau, Ersetzen oder Ergänzen bestehender Einheiten und neue Einheiten aus Vorlagen.',
    'Extraeinheiten direkt mit allen Werten erfassen, Kraft ohne Kilometer. Wiederholen fehlgeschlagener Speicherungen behält neue Einträge.'
  ] },
  { version: '3.7.2', items: [
    'Speichern wird erst nach bestätigtem Browserspeicher abgeschlossen. Nicht gespeicherte Änderungen bleiben sichtbar; fehlgeschlagene Lesevorgänge ersetzen keine vorhandenen Daten.',
    'Backups werden vor dem Wiederherstellen geprueft. Der vorherige Stand bleibt als Rueckfallkopie erhalten.',
    'Verschobene Einheiten behalten Beschreibung und Werte. Veraltete Tagesverweise werden entfernt; absolvierte Einheiten bleiben geschuetzt.'
  ] },
  { version: '3.7.1', items: [
    'Heute und Coach verwenden dieselbe aktuelle Trainingsampel. Vor einer KI-Frage werden neue Einträge synchronisiert; ohne Verbindung antwortet der Regel-Coach mit den Daten auf deinem Gerät.',
    'Neuplanung schützt vergangene und bereits erledigte Einheiten. Beim Verlängern des Plans werden auch die Abstände zur vorherigen Woche berücksichtigt.',
    'Manuelle Messkorrekturen werden vollständiger übernommen. Die Auswertung großer Trainingshistorien ist schneller.'
  ] },
  { version: '3.7.0', items: [
    'Scores zuverlässiger: Watt zählen nur von Wattmesser oder Smart-Trainer, die Geschwindigkeit von der Rolle zählt nie, Laufband weniger, GPS-Fehler gar nicht. Jeder Score startet vorsichtig, steht als „vorläufig“ da, bis 5 brauchbare Einheiten oder ein Test da sind, und bewegt sich ohne Test höchstens etwa 3 Punkte pro Woche. „Warum?“ zeigt je Einheit, ob sie gezählt hat.',
    'Neue Frage unter Mehr → Berücksichtigungen: Rolle mit Watt (Smart-Trainer) oder einfache Rolle.',
    'Schwimmen dauert im Plan so lange wie bei dir wirklich (dein Tempo, Pausen, Technik). In der Grundlage wechseln sich Steigerungen und Hügelsprints ab, Koppelläufe sind kurz (10-15 min) und Teamsport wie Fußball zählt bei den Läufen halb.'
  ] },
  { version: '3.6.1', items: [
    'Plan-Tab neu: oben ein Balken pro Tag, darunter jeder Tag als Zeile. Heute ist aufgeklappt, andere Tage klappst du mit einem Tipp auf; unter jeder Einheit steht kurz, was du machen sollst.',
    'Auf Heute: „Ich bin krank“ und „Schmerzen / verletzt“ direkt sichtbar. Krank pausiert den Plan sofort, bei Schmerzen fragt der Coach wo und wie stark und plant danach schonender.'
  ] },
  { version: '3.6.0', items: [
    'Scores neu: Jeder Wert ist jetzt eine laufende Schätzung mit Bereich (z. B. ± 3). Tests und harte Einheiten zählen am meisten, fehlende Werte sind unbekannt statt schlecht, und nach einer Pause sinkt der Wert nur langsam. „Warum?“ zeigt die letzten Einheiten mit + und −.',
    'Mehr Abwechslung und Steigerung: Einheiten kommen aus einer Bibliothek (Mehr → Lexikon → Einheiten, mit Bild), werden nur schwerer, wenn die letzte geklappt hat, und jede Sportart bekommt regelmäßig Qualität – auch Schwimmen.',
    'Plan nach neuen Regeln: genug Läufe vor Laufzielen, Ruhetage auch mit Teamsport (mindestens alle 2 Wochen), Tempo im langen Lauf nur jede 2. Woche. Neue Frage: Hügel oder Laufbahn in der Nähe?'
  ] },
  { version: '3.5.0', items: [
    'Plan nach festen Trainingsregeln: mindestens ein Ruhetag pro Woche, nach einem langen Tag kein langer oder harter Lauf, vor einem Laufziel jede Woche ein Lauf im Wettkampftempo, in der Wettkampfwoche keine Kraft und nach dem Wettkampf erst mal locker. Frag den Coach „Warum habe ich heute frei?“.',
    'Plan-Tab aufgeräumt: Die Wochenleiste bleibt bei der gewählten Woche, „Heute“ springt zurück. Jede Woche zeigt eine Zeile (Phase, Ziel, Stunden) und die 7 Tage mit Ruhetagen; Details beim Antippen.',
    'Der Coach nennt Ursachen nur noch, wenn deine Daten sie zeigen. Neu im Lexikon: „Training verstehen“ (Schmerz, Pause, Krankheit, Schlaf, Hitze, Technik-Übungen).'
  ] },
  { version: '3.4.0', items: [
    'Ehrlich gezählt: Fortschritt, Bestwerte und Schwimm-Stufen kommen nur noch aus dem, was du eingetragen hast oder die Uhr gemessen hat, nie aus dem Plan. Korrigierst du einen Wert, rechnet die App alles neu und sagt „Korrigiert: …“. Die nächste Kraul-Stufe kommt, wenn du sie in 2 Einheiten geschafft hast.',
    'Plan in Balance: höchstens 2 harte Einheiten pro Woche plus Spiel, keine drei Termine an einem Tag, der lange Lauf bleibt locker und wächst von dem, was du wirklich gemacht hast. Einheiten haben klare Namen (z. B. „Lauf-Intervalle 6×1 min zügig“).',
    'Alle Fachbegriffe stehen jetzt unter Mehr → Lexikon, nach Themen und mit Suche. In den Ansichten führt ein unterstrichener Begriff direkt dorthin.'
  ] },
  { version: '3.3.0', items: [
    'Neu: Der Coach kann deine Fragen mit einer KI beantworten, kostenlos. Einmal kurz zustimmen (unter 16 mit Eltern), abschaltbar unter Einstellungen. Zahlen und Planänderungen kommen weiter aus der App, Änderungen gelten erst nach deinem OK. Werte von Oura bekommt die KI nie.',
    "Trainingsbewertung: Automatische Runden der Uhr (z. B. jeder Kilometer) zählen nicht mehr als Intervalle. Die App erkennt Dauerlauf, Intervalle, Fahrtspiel, Hügel und „ab km 8 schneller geworden“ und vergleicht mit dem Plan."
  ] },
  { version: '3.2.0', items: [
    'Dein Plan enthält nur noch die Sportarten, die du gewählt hast. Dieselbe Sportart liegt nicht mehr an zwei Tagen hintereinander; geht es nicht anders, ist eine Einheit locker und kurz und sagt, warum.',
    'Verbinden geht jetzt für alle: Tipp bei Oura, Dropbox oder intervals.icu auf „Verbinden“, die App legt dabei ein privates Konto für dich an. Erholungswochen sind spürbar leichter.',
    'Fachbegriffe wie Schwelle, Sweet Spot oder HFV sind kurz erklärt.'
  ] },
  { version: '3.1.0', items: [
    'Die Ampel auf „Heute“ zeigt jetzt einen klaren Wert: Ring, Wort, Farbe und Satz passen immer zusammen. Unter „Warum?“ hat jeder Einzelwert seine eigene Farbe. Fehlen die Morgenwerte, steht dort „Ampel unsicher“. Neu: Gefühl und Muskelkater am Morgen eintragen.',
    'Schwimmen ehrlich gerechnet: Meter und Dauer passen zu deinem Tempo, mit Pausen. Jede Einheit als Liste (Einschwimmen, Technik, Hauptteil, Ausschwimmen) mit erklärten Übungen. Trag unter Berücksichtigungen deine Hilfsmittel ein (Kickbrett, Pull Buoy …).',
    'Der Plan hat jetzt feste Regeln für harte Einheiten: passend zu Ziel, Phase, Niveau und Alter, nie zwei harte Tage hintereinander, Intervalle steigen von Woche zu Woche.'
  ] },
  { version: '3.0.0', items: [
    'Neues Design „Glas“: Karten wie Glas über einem weichen Farbverlauf, die Tab-Leiste schwebt unten, große Zahlen, Knöpfe, die beim Drücken federn. Hell und dunkel, mit „Bewegung reduzieren“ und „Transparenz reduzieren“ aus den iPhone-Einstellungen.',
    'Unter Fortschritt gibt es jetzt Trends (Erholung, Fitness, Effizienz, locker/hart, Schwimmen, Bestwerte), je mit einem Satz, was sie bedeuten.',
    'Selbst hinzugefügte Einheiten bekommen die Daten deiner Uhr automatisch, und Verbindungen zeigen klar, was los ist.'
  ] },
  { version: '2.9.0', items: [
    'Neue Trends unter Fortschritt: Erholung (HFV, Ruhepuls, Schlaf), Fitness und Belastung, Effizienz (Pace bzw. Watt bei gleichem Puls), locker/hart, Schwimmen, Bestwerte und lange Einheiten. Zeitraum 4 Wochen, 3 Monate oder 1 Jahr, jeder Trend mit einem Satz, was er bedeutet.',
    'Selbst hinzugefügte Einheiten bekommen die Daten deiner Uhr (HealthFit, intervals.icu) automatisch, ohne doppelte Einheiten. Eine harte Extra-Einheit prüft den nächsten harten Tag, eine zu volle Woche bekommt einen Entlastungs-Vorschlag.',
    'Verbindungen zeigen jetzt klar: verbunden oder Fehler mit Grund, letzte Datei, letzter Abruf und „Jetzt abrufen“.'
  ] },
  { version: '2.8.0', items: [
    'Neue Score-Skala: 20 Einsteiger, 50 solider Hobbysportler, 70 stark, 85 Spitzenamateur, 100 Elite (nach Alter und Geschlecht bereinigt). Statt „Ziel“ siehst du „Für dein Ziel nötig“, dein nächstes Etappenziel und die Wunschzeit. Antippen zeigt, was zählt und was am meisten bringt.',
    'Prognose für heute und für den Wettkampftag, mit Ausdauer, Rad-Physik, Strecke und Pacing-Plan. Nach einem Rennen Ergebnis eintragen, dann lernt sie dazu. Rad-Zonen gibt es jetzt auch in km/h.',
    'Frag den Coach „Wie war mein Lauf?“ oder „Wie war meine Woche?“: Er sagt, was gut war, was besser geht und was das für die nächsten Tage heißt, auch automatisch nach jeder Einheit.'
  ] },
  { version: '2.7.0', items: [
    'Änderungen gelten sofort: Fragebogen, Profil, Berücksichtigungen und Coach passen den Plan ab heute an (ab 18 Uhr ab morgen). Erledigtes und Vergangenes bleibt.',
    'Ein Wochenraster für die Zeit: pro Tag die Zeit und welche Sportart geht. Stunden, längster Tag und Häufigkeit rechnet die App daraus.',
    'Schwimmen passt besser: wer kraulen kann, trainiert normal (Stücke nach der Strecke am Stück), dazu Beckenlänge und Freiwasser. Teamsport ohne Spiele hat keine Spieltage mehr.'
  ] },
  { version: '2.6.0', items: [
    'Mehr Abwechslung: Die Schlüsseleinheiten steigern sich (Sweet Spot, Kraftausdauer, Schwelle, Over-Unders, VO2max), die lange Ausfahrt und das Schwimmen haben jede Woche einen anderen Schwerpunkt.',
    'Laufen mit Qualität: in der Grundlage Hügelsprints und Fahrtspiel, im Aufbau Schwelle, vor dem Wettkampf Wettkampftempo.',
    'Nach jedem Wettkampf erst ein paar lockere Tage, je nach Distanz. Im Plan ragt der Wochenkopf nicht mehr heraus.'
  ] },
  { version: '2.5.0', items: [
    'Oben im Plan siehst du jetzt deine Zeitleiste: Phasen und Ziele bis zum Hauptziel. Ziele ohne Datum bekommen einen Platzhalter-Termin.',
    'Der Plan arbeitet in Zyklen auf deine Zwischenziele hin: Grundlage, Aufbau, wettkampfspezifisch, Tapering, Wettkampf, Erholung.',
    'Schwimmen: Trag nach jeder Einheit die längste Strecke Kraul am Stück ein (oder sag dem Coach „ich schaffe jetzt 100 m Kraul am Stück“). Alle kommenden Schwimmeinheiten passen sich an.'
  ] },
  { version: '2.4.0', items: [
    'Unter jeder Woche im Plan steht jetzt der Umfang und die Steigerung zur letzten Aufbauwoche.',
    'Neue Tests: Radtest (20 min, drinnen oder draußen) und Schwimmtest (Kraul-Check). Die App übernimmt die Werte automatisch in Zonen, Watt und Technik-Stufe.',
    'Der Plan knüpft an deine letzte Aufbauwoche an und steigt danach Woche für Woche.'
  ] },
  { version: '2.3.0', items: [
    'Felder statt Notizfeld: Bei jeder Einheit trägst du Werte direkt ein (Pace, Puls, Kadenz, Watt, Schwimm-Technik …). Uhr und intervals.icu füllen sie automatisch, alte Notizen sind schon übertragen.',
    'Frag den Coach „Was genau soll ich heute machen?“: Er erklärt die Einheit Schritt für Schritt mit deinen Pulswerten. Unter Coach siehst du außerdem, was der Coach gerade in deinen Daten sieht.',
    'Dein Plan geht weiter, auch nach dem Fragebogen: Wochen, Scores und Verlauf bleiben.'
  ] },
  { version: '2.2.0', items: [
    'Dein Plan hält sich an deine Tage: Unter Mehr → Berücksichtigungen gibt es ein Wochenraster (geht / lieber nicht / geht nicht). Sätze wie „mittwochs kein Laufen, nur Sa oder So“ versteht die App und zeigt dir, was sie verstanden hat.',
    'Der Coach-Chat versteht mehr und ändert den Plan auf Zuruf: „Ich hab Mittwoch keine Zeit“, „Mach den Lauf kürzer“, „Ich bin krank“, „Urlaub vom 20.12. bis 6.1.“ – mit Vorschau und Rückgängig.',
    '„Fehler melden / Idee“ kommt jetzt sicher an, auch ohne Verbindung. Du siehst, wenn Jonah antwortet.'
  ] }
];
/* Punkte für ein Update von `seen` auf `current` (nur Versionen dazwischen) */
export function newsSince(seen: string | null | undefined, current: string): { version: string; items: string[] } | null {
  if (!seen || seen === current) return null;
  const cmp = (a: string, b: string) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); return 0; };
  const list = WHATS_NEW.filter(w => cmp(w.version, seen) > 0 && cmp(w.version, current) <= 0).sort((a, b) => cmp(b.version, a.version));
  return list.length ? { version: list[0].version, items: list.flatMap(w => w.items).slice(0, 3) } : null;
}

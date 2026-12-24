/* Auftrag 18: Trainingswissen der App an einer Stelle. Daraus entstehen docs/TRAININGSREGELN.md (scripts/trainingsregeln.ts), der kurze
   Kontext für den KI-Coach (rulesForAi) und die Lexikon-Artikel „Training verstehen“. Jede Regel: was gilt, warum (Quelle), wo sie
   umgesetzt ist und ob sie schon da war, verbessert wurde oder neu ist. Gilt für alle Nutzer. */
export type Status = 'war schon da' | 'verbessert' | 'neu';
/** Auftrag 52 (Nachtrag 3): maschinenlesbares „gilt nur, wenn“. Alle Angaben müssen passen; fehlt eine Angabe, gilt die Regel dafür immer.
    goal: Zielarten des nächsten A/B-Ziels (Präfix, z. B. 'run_' oder 'tri_'), sport: diese Sportart wird trainiert, team: Teamsport im Profil. */
export interface When { goal?: string[]; /** A-Ziel der Saison (Präfix) */ season?: string[]; /** nicht im Zyklus dieser Zielarten */ notGoal?: string[]; minAge?: number; maxAge?: number; sex?: 'f' | 'm'; sport?: string; team?: boolean; priority?: ('A' | 'B' | 'C')[] }
export interface Knowledge { id: string; topic: string; title: string; rule: string; why: string; source: string; status: Status; where: string; /** Plan-Check-Regel (shared/trainingrules.ts) */ check?: string;
  /** Prüfer der Ziel-Abdeckung (shared/goalcover.ts) */ cover?: string; when?: When;
  /** Spur im Plan: gilt die Regel nicht, darf keine Einheit so heißen (Titel-Muster) bzw. diese Art haben */ trace?: { title?: string; kind?: string } }

export const TOPICS = ['Belastung und Erholung', 'Wettkämpfe und Saison', 'Pausen, Krankheit, verpasste Einheiten', 'Schmerzen und Überlastung', 'Essen und Trinken', 'Schlaf und Alltag', 'Wetter und Umgebung', 'Kraft', 'Alter und Geschlecht', 'Technik', 'Coach'] as const;

export const KNOWLEDGE: Knowledge[] = [
  // ---------- Belastung und Erholung ----------
  { id: 'rest', topic: 'Belastung und Erholung', title: 'Ruhetage', check: 'restDay', status: 'verbessert',
    rule: 'Mindestens 1 echter Ruhetag pro Woche (kein Training, höchstens Mobility). Unter 18 und Einsteiger 2, wenn die festen Termine es zulassen. Teamsport-Tage zählen als Trainingstage. Der Ruhetag liegt möglichst jede Woche am selben Tag, gern zwischen harten Tagen oder vor einem Spiel. Auftrag 19: Geht mit Teamsport ein Ruhetag pro Woche nicht ohne Schlüsseleinheiten zu verlieren, dann mindestens alle 2 Wochen einer und in jeder Erholungswoche zwei; der Coach erklärt das einmal.',
    why: 'Im Ruhetag passt sich der Körper an; ohne ihn steigt das Risiko für Überlastung. Für Jugendliche empfiehlt die AAP 1-2 freie Tage pro Woche.', source: 'American Academy of Pediatrics (AAP), Bericht zu Überlastungsverletzungen bei Jugendlichen; ACSM-Empfehlungen', where: 'Plan-Check (Ruhetag-Korrektur): lockere Einheit verschieben, sonst weglassen' },
  { id: 'teen-hours', topic: 'Belastung und Erholung', title: 'Jugendliche: Stunden pro Woche', check: 'teenHours', status: 'neu',
    rule: 'Unter 18 nie mehr Stunden Training pro Woche als das Alter in Jahren (Teamsport zählt mit). Die Kürzung wird so oft wiederholt, bis die Grenze hält, auch am Ende aller Plan-Korrekturen; lässt sich nichts mehr kürzen, fällt eine Kraft-Einheit weg, nie eine Ausdauer-Einheit.', why: 'Faustregel gegen Überlastung im Wachstum.', source: 'AAP (Brenner u. a.), Sport-Spezialisierung bei Jugendlichen', where: 'Plan-Check kürzt die eigenen Einheiten' },
  { id: 'long-days', topic: 'Belastung und Erholung', title: 'Lange Tage nicht hintereinander', check: 'bigDayNext', status: 'neu',
    rule: 'Zwei lange Tage nicht hintereinander. Nach einem Tag mit langer Einheit plus Koppellauf oder mit über 2,5 h Training folgt kein langer oder harter Lauf, sondern Ruhe, Lockeres und Kurzes oder Schwimmen. Lange Ausfahrt am Samstag und langer Lauf am Sonntag ist erlaubt – dann ohne Koppel am Samstag und ohne Tempo am Sonntag. In Koppel-Wochen ist der Sonntag locker und kürzer (etwa 2/3 des langen Laufs). Koppellauf bei Triathlon-Zielen ab dem Aufbau etwa jede 3. Woche, 10-15 min (Auftrag 20). Steht am Tag danach ein Test oder der Qualitätslauf vor dem Laufziel, wird der große Tag kleiner.',
    why: 'Zwei lange oder harte Tage hintereinander summieren die Ermüdung; der Lauf am zweiten Tag hat das höchste Verletzungsrisiko.', source: 'Trainingslehre Ausdauer (Belastung–Erholung), Triathlon-Trainingspraxis', where: 'Plan-Check (Tag danach locker und kürzer)' },
  { id: 'max-sports', topic: 'Belastung und Erholung', title: 'Höchstens 2 Sportarten pro Tag', check: 'maxSports', status: 'verbessert',
    rule: 'Höchstens 2 Sportarten an einem Tag; ein Koppellauf zählt als Laufen. Dreifach-Tage nur als Wettkampf-Simulation (spezifische Phase, höchstens 2-3 pro Saison, ab 16).',
    why: 'Mehr als zwei Einheiten an einem Tag lassen kaum Erholung und passen selten in den Alltag.', source: 'Trainingspraxis Triathlon', where: 'Plan-Check (Einheit an einen anderen Tag, sonst Koppellauf weg)' },
  { id: 'hard', topic: 'Belastung und Erholung', title: 'Harte Einheiten', check: 'hardCount', status: 'war schon da',
    rule: 'Höchstens 2 eigene harte Einheiten pro Woche plus Teamsport-Spiel (Einsteiger 0-1, sehr Erfahrene bis 3). Nie zwei harte Tage hintereinander, nichts Hartes am Tag vor einem Spiel oder Wettkampf. Tests zählen als hart und liegen nie direkt neben einem Spiel oder Wettkampf.',
    why: 'Etwa 75-80 % locker, der Rest mittel bis hart, bringt die meisten Fortschritte bei wenig Risiko (polarisiertes Training).', source: 'Seiler 2010 (polarisiertes Training), Stöggl & Sperlich 2014, Auftrag 14/17', where: 'Generator, Intensitäts- und Plan-Check' },
  { id: 'min-freq', topic: 'Belastung und Erholung', title: 'Mindest-Häufigkeit je Sportart', check: 'minFreq', status: 'neu',
    rule: 'Jede Sportart oft genug pro Woche. Laufziel ab 10 km: mindestens 3 Läufe pro Woche (wenig Zeit: 2; ein Koppellauf zählt halb; Teamsport mit viel Laufen wie Fußball oder Handball zählt je Termin halb, höchstens ein Lauf pro Woche, Auftrag 20; vor einem Laufziel mit Zielzeit zählt Teamsport nicht, Auftrag 52). Triathlon: jede Sportart mindestens 2× pro Woche. Muss für den Ruhetag etwas weg, fällt zuerst eine Nebeneinheit (zweite Kraft, kurzes Rad), nie die Hauptsportart des nächsten Ziels. Passt es nicht, steht es ehrlich in der Woche. Eine weitere Einheit gibt es erst, wenn der Wochenumfang der Sportart sie mit sinnvoller Länge trägt (Laufen/Schwimmen 25 min, Rad 30 min, plus 5 min Puffer, damit eine kleine automatische Anpassung die Regel nicht umkippt).',
    why: 'Für Anpassungen von Sehnen, Laufökonomie und Technik zählt die Häufigkeit mehr als einzelne lange Einheiten.', source: 'Trainingspraxis Lauf und Triathlon (Daniels, Friel); Auftrag 19', where: 'Generator und Plan-Check (Nebeneinheit tauschen oder ergänzen)' },
  { id: 'long-tempo', topic: 'Belastung und Erholung', title: 'Tempo im langen Lauf', check: 'longRunTempo', status: 'neu',
    rule: 'Tempo im langen Lauf nur kurz vor einem Laufziel. Das heißt in den letzten 7 Wochen vor einem Laufziel (Marathon, Mittel- und Langdistanz 10), höchstens jede 2. Woche und nie in einer Woche mit einem harten Qualitätslauf.',
    why: 'Ein langer Lauf mit Tempo ist eine der härtesten Einheiten; zweimal pro Woche oder jede Woche kostet mehr Erholung als er bringt.', source: 'Pfitzinger/Douglas (Advanced Marathoning); Auftrag 19', where: 'Generator und Plan-Check' },
  { id: 'threshold-up', topic: 'Belastung und Erholung', title: 'Schwelle regelmäßig anheben', status: 'verbessert',
    rule: 'Qualität aus der Einheiten-Bibliothek, Stufe für Stufe. Jede Sportart bekommt ihre Qualität aus der Einheiten-Bibliothek: Laufen Grundlage Steigerungen/Hügelsprints/Tempowechsel, Aufbau Schwelle (3×8 → 3×10 → 2×15 → 20-25 min am Stück) mit kurzen Intervallen (VO2max) alle 2-3 Wochen, spezifisch Wettkampftempo; Rad im Wechsel Sweet Spot, Schwelle, Over-Unders, VO2max, niedrige Kadenz; Schwimmen in einer von zwei Einheiten ein kurzer harter Teil (Lernende kurze schnelle 25er). Höchstens 2 harte Einheiten plus Spiel pro Woche; die Sportart mit dem größten Rückstand bekommt öfter Qualität. Eine Stufe höher nur, wenn die letzte laut Messdaten geklappt hat; zweimal nicht geschafft: eine Stufe zurück. Geplante Intervall-Werte zählen nie als geschafft: die nächste Stufe nur, wenn die eingetragenen oder gemessenen Intervalle passen (alle gemacht, keines abgebrochen, mehrheitlich im Zielbereich, Abfall unter 5 %, Erholung in den Pausen mindestens 12 Schläge), und auch dann höchstens eine Stufe weiter. Eine Form bleibt 3–4 Wochen, nur die Aufteilung wechselt bei gleicher oder steigender Zeit, keine völlig neuen Einheiten jede Woche. Alle 4–6 Wochen dieselbe Vergleichs-Einheit (z. B. 3×10 min Schwelle): gleicher Puls bei schnellerem Tempo zeigt den Fortschritt.',
    why: 'Ohne steigende Belastung bleibt die Schwelle stehen; Abwechslung mit Maß und Steigerung nach echten Ergebnissen verhindern Überforderung, wiederholbare Einheiten machen Fortschritt messbar.', source: 'Seiler, Coggan/Allen (Training and Racing with a Power Meter), Swim Smooth (CSS); Seiler 2016, Sylta u. a. 2016; Auftrag 19, 43, 57', where: 'shared/workoutlib.ts, Generator, Wochenanpassung und Daten-Check (core.libStatus, eine Regel), Warum-Zeile (workoutbuild.chainLine)' },
  { id: 'progress-results', topic: 'Belastung und Erholung', title: 'Steigerung nach echten Ergebnissen', check: 'famStep', status: 'verbessert',
    rule: 'Stufen steigen nach Leistung, nicht nach Kalender. Jede Form (Laufen Tempo, Schwelle, VO2max, Renntempo, langer Lauf mit Tempo-Teil; Rad Sweet Spot, Schwelle, VO2max, Renntempo; Schwimmen CSS, Technik, Ausdauer; Kraft je Übung) hat einen Stand aus allen gemachten Einheiten der letzten 6 Wochen, auch Extra-Einheiten. Geschafft heißt: eingetragene oder gemessene Intervalle im Ziel, keine abgebrochen, Anstrengung bis 7, kein deutlicher Abfall – dann eine Stufe weiter; knapp: wiederholen (höchstens zweimal ohne Grund); nicht geschafft, krank oder Ampel rot: zurück. Es ändert sich immer nur eine Größe: erst die Zeit im Zielbereich (+10–20 %), das Tempo erst nach einem Test. Ohne Intervalle gemacht zählt als lockere Einheit und hebt den Stand nicht. Eine Neuplanung setzt den Stand nicht zurück. Grundlage ist die letzte erledigte Einheit der Form, eine später ausgelassene höhere Stufe zählt nicht. Pause von 3 Wochen in der Sportart: eine Stufe zurück, ab 6 Wochen zwei. Niveau: Einsteiger steigen halb so schnell (höchstens Stufe 3), Erfahrene jede Einheit; harte Einheiten pro Woche wie unter „Harte Einheiten“. Kraft: je Übung aus den eingetragenen Sätzen – alles geschafft und Anstrengung bis 8: mehr Gewicht (Beine ab 40 kg +5 kg, sonst +2,5 kg), Einsteiger und Jugendliche erst eine Wiederholung mehr; nicht geschafft: gleich; zweimal nicht geschafft: etwa 10 % leichter. Die Warum-Zeile der Einheit nennt Stufe und nächste Stufe.',
    why: 'Steigern nach echten Ergebnissen statt nach Kalender verhindert Überforderung und Stillstand; Fortschritt kommt aus Belastung knapp über dem, was schon geht. Nach Pausen sinkt die Leistung, ein Wiedereinstieg eine Stufe tiefer schützt vor Verletzungen.', source: 'Progressive Überlastung (ACSM), Mujika/Padilla (Detraining), Coggan/Allen; Seiler (2010, 2016) zu Intervall-Dosis; Daniels, Running Formula; Sylta u. a. 2016 (Intervall-Progression)', where: 'shared/familystand.ts (Stand je Form, keyCheck), core.libStatus, standPlan und weeklyAdjustments (Plan, Daten-Check), strength.strengthProgress (Krafteinheit vor dem Training), workoutbuild.chainLine (Warum-Zeile); Tests tests/unit/auftrag57.test.ts' },
  { id: 'monotony', topic: 'Belastung und Erholung', title: 'Monotonie und Strain', status: 'neu',
    rule: 'Warnung bei sehr gleichförmigem Training. Neben dem Verhältnis akut zu chronisch (ACWR) prüft die App: Monotonie = Ø Tagesbelastung / Streuung der letzten 7 Tage (Ruhetage zählen mit 0), Strain = Wochenbelastung × Monotonie. Ab Monotonie 2 und Strain mindestens 30 % über dem Schnitt der 4 Wochen davor: Hinweis „Training sehr gleichförmig“, Ruhetag einplanen und harte und lockere Tage deutlicher trennen; zählt als Müdigkeitszeichen für den Vorschlag „Woche leichter“.',
    why: 'Hohe Monotonie bei hoher Belastung ging in Studien Infekten und Übertraining voraus, auch wenn die Wochensumme normal stieg.', source: 'Foster (1998, Monitoring training in athletes with reference to overtraining syndrome)', where: 'shared/coach/analysis.ts (monotonyStrain), Coach' },
  { id: 'form-loss', topic: 'Pausen, Krankheit, verpasste Einheiten', title: 'Formverlust und Wiederaufbau erklären', status: 'neu',
    rule: 'Der Coach erklärt Formverlust mit den eigenen Daten. Bei „Warum bin ich unfitter geworden?“ nennt er Fitness (CTL) jetzt und vor 4 bzw. 8 Wochen, echtes Training pro Woche, Krankheit und die aktuelle Prognose. Dazu der Wiederaufbau: Grundlage kommt schneller zurück als Tempohärte, der Plan steigert höchstens etwa 10 % pro Woche, nach einer Pause beginnen Intervalle eine Stufe tiefer.',
    why: 'Wer versteht, warum die Form sinkt und wie sie zurückkommt, steigt geduldiger wieder ein und überlastet sich seltener.', source: 'Mujika/Padilla (Detraining), Banister (Fitness-Ermüdungs-Modell)', where: 'Coach (intents form-loss)' },
  { id: 'goal-quality', topic: 'Belastung und Erholung', title: 'Qualität passend zum Ziel', check: 'goalQuality', cover: 'goalKey', status: 'verbessert',
    rule: 'Vor einem Laufziel (z. B. Halbmarathon) in den letzten 7 Wochen jede normale Woche ein Schwellen- oder Wettkampftempo-Lauf, dann ist der Sonntag locker. Ist unter der Woche kein Lauftag ohne harten Nachbartag frei, zieht ein lockerer Lauf auf einen freien Tag (Kraft tauscht oder fällt diese Woche weg); erst wenn das nicht geht, kommt die Qualität in den langen Lauf (höchstens jede 2. Woche), und der Tag davor bleibt ohne lange Ausfahrt. Unter 18 statt Tempowechsel kontrollierte Schwelle. Für Triathlon passende Qualität je Sportart und Phase. Auftrag 52: Schlüsseleinheit des Ziels in jeder normalen Woche des Aufbaus und der wettkampfnahen Phase; fehlt sie, wird eine harte Einheit einer anderen Sportart locker und ein lockerer Lauf zur Qualität. Feste Daten im Wochenaufbau („Qualität ab …“) ersetzen die Phasen nicht mehr, sie werden mit Vorschau entfernt.',
    why: 'Wettkampftempo muss man üben; ohne regelmäßige Qualität bleibt die Form unter den Möglichkeiten.', source: 'Daniels’ Running Formula, Pfitzinger; Auftrag 14', where: 'Generator und Plan-Check' },
  { id: 'long', topic: 'Belastung und Erholung', title: 'Lange Einheiten', check: 'longCap', status: 'verbessert',
    rule: 'Lange Einheiten passend zum nächsten Ziel (Halbmarathon höchstens etwa 105 min, später mehr). Der lange Lauf wächst höchstens 10 min pro Woche, die lange Ausfahrt höchstens 15 min, jeweils vom wirklich Gemachten aus.',
    why: 'Zu schnelle Steigerung der langen Einheit ist ein häufiger Grund für Überlastung. Rad belastet Sehnen und Gelenke weniger als Laufen, deshalb dort 15 min.', source: 'Trainingslehre (10-%-Regel), Auftrag 15/17', where: 'Generator und Plan-Check' },
  { id: 'same-sport', topic: 'Belastung und Erholung', title: 'Gleiche Sportart nicht an Folgetagen', status: 'war schon da',
    rule: 'Dieselbe Sportart nicht an zwei Tagen hintereinander. Sonst wird eine Einheit locker und kurz, mit Begründung. Kraft für die Beine nie am Tag vor oder an einem Spiel, Wettkampf oder langen Lauf. Kraft und Ausdauer am selben Tag: die wichtigere Einheit zuerst, möglichst einige Stunden Abstand (Auftrag 52 geprüft).',
    why: 'Gleiche Muskeln und Sehnen brauchen 48 h; frische Beine am wichtigen Tag.', source: 'Auftrag 15/18', where: 'Plan-Regeln (planrules.ts) und Plan-Check', check: 'legsStrength' },
  { id: 'game-strength', topic: 'Belastung und Erholung', title: 'Kraft am Spieltag', check: 'strengthGameDay', status: 'neu',
    rule: 'Am Spieltag nur kurze Oberkörper-Kraft. Höchstens 30 min und nicht direkt vor dem Spiel. In der Wettkampfwoche keine Kraft.',
    why: 'Das Spiel ist die harte Einheit des Tages.', source: 'Auftrag 18, Punkt 5', where: 'Plan-Check' },
  { id: 'recovery-week', topic: 'Belastung und Erholung', title: 'Erholungswochen ohne Intervalle', check: 'recoveryIntervals', status: 'verbessert',
    rule: 'Alle 3-4 Wochen eine Erholungswoche mit etwa 2/3 des Umfangs. Darin keine Intervalle, nur Tests (höchstens ein harter Test), und kein Test direkt neben einem Spiel.',
    why: 'Die Anpassung an das Training passiert in der Erholung; Tests brauchen frische Beine.', source: 'Periodisierung (Bompa), Auftrag 17', where: 'Generator und Plan-Check' },
  { id: 'warmup', topic: 'Belastung und Erholung', title: 'Aufwärmen und Auslaufen', check: 'warmup', status: 'war schon da',
    rule: 'Jede harte Einheit mit mindestens 10-15 min Aufwärmen (mit Steigerungen) und 5-10 min Auslaufen. Lockere Einheiten starten sanft.',
    why: 'Bereitet Herz, Muskeln und Sehnen vor und senkt das Verletzungsrisiko.', source: 'Trainingslehre', where: 'Einheiten-Bausteine (workouts.ts), Plan-Check' },
  // ---------- Wettkämpfe und Saison ----------
  { id: 'after-race', topic: 'Wettkämpfe und Saison', title: 'Nach dem Wettkampf', check: 'afterRace', status: 'verbessert',
    rule: 'Nach dem Wettkampf erst locker. Nach 5 km/10 km 3 Tage, nach Halbmarathon und Olympischer Distanz 7 Tage, nach Mittel- und Langdistanz bzw. Marathon 10-14 Tage nur locker und kurz (die ersten 2 Tage höchstens 45 min, danach 60 min), keine lange Ausfahrt direkt danach.',
    why: 'Muskeln und Sehnen brauchen nach dem Wettkampf Tage bis Wochen; sonst steigt das Verletzungsrisiko.', source: 'Trainingspraxis Lauf/Triathlon', where: 'Generator und Plan-Check' },
  { id: 'race-week', topic: 'Wettkämpfe und Saison', title: 'Wettkampfwoche', check: 'raceWeek', status: 'neu',
    rule: 'In der Wettkampfwoche keine Kraft und nichts Hartes außer kurzen Aktivierungen (Steigerungen). Ist 1-2 Tage vorher ein festes Teamsport-Spiel, wird die ganze Woche leichter, und der Coach rät, nur kurz zu spielen.',
    why: 'Frisch an den Start; ein Spiel kurz davor kostet viel Frische.', source: 'Tapering-Forschung (Mujika), Auftrag 18', where: 'Plan-Check' },
  { id: 'taper', topic: 'Wettkämpfe und Saison', title: 'Tapering vor dem Wettkampf', status: 'verbessert', cover: 'taperLen',
    rule: 'Tapering nach Distanz und Priorität. Umfang um 41-60 % senken, kurze Intensität bleibt. Länge: 5 km, 10 km und Sprint 5-7 Tage, Halbmarathon, Olympisch und Rad-Event 7-10 Tage, Marathon und Mitteldistanz 10-14 Tage, Langdistanz 10-21 Tage. A-Ziel die volle Spanne, B-Ziel das kurze Ende, C-Ziel kein Tapering (als Training). Plan und Anzeige unter Wettkampf rechnen gleich (Auftrag 52; vorher 1 Woche für fast alles).',
    why: 'Weniger Umfang bei kurzer Intensität bringt die beste Form am Wettkampftag.', source: 'Bosquet u. a. 2007 (Meta-Analyse Tapering), Mujika & Padilla (Tapering)', where: 'Phasen im Generator (periodize.taperDays), Wettkampf-Seite (race.taperPlan)' },
  { id: 'a-races', topic: 'Wettkämpfe und Saison', title: 'Wenige Hauptwettkämpfe', status: 'neu',
    rule: 'Höchstens 2-3 A-Wettkämpfe pro Jahr mit genug Abstand. Weitere Rennen als B (kurzes Tapering) oder C (Training).',
    why: 'Jede echte Form-Spitze braucht Vorbereitung, Tapering und Erholung.', source: 'Periodisierung', where: 'Hinweis bei den Zielen (goalcheck.ts)' },
  { id: 'rehearsal', topic: 'Wettkämpfe und Saison', title: 'Generalprobe und Wechsel', status: 'neu', check: 'raceSim',
    rule: 'Generalprobe und Wechsel üben. Vor einem Triathlon 1-2 Wettkampf-Generalproben in der spezifischen Phase (Schwimmen, Rad und Koppellauf an einem Tag, ab 16) und den Wechsel üben (Wechselzone, Neopren aus, Schuhe).',
    why: 'Wechsel und Verpflegung sind Übungssache.', source: 'Triathlon-Trainingspraxis', where: 'Generator (Generalprobe), Einheiten-Text' },
  { id: 'race-plan', topic: 'Wettkämpfe und Saison', title: 'Rennplan und Auswertung', status: 'verbessert',
    rule: 'Vor jedem Wettkampf ein Rennplan. Tempo je Disziplin (Puls, Watt, Pace), gleichmäßig oder leicht steigernd, nicht zu schnell starten; Verpflegung, Aufwärmen. Danach kurze Auswertung mit dem Coach.',
    why: 'Ein Plan verhindert zu schnelles Anlaufen; die Auswertung macht das nächste Rennen besser.', source: 'Abbiss & Laursen 2008 (Pacing-Strategien), Trainingspraxis', where: 'Mehr → Wettkampf, Coach nach dem Wettkampf' },
  // ---------- Pausen, Krankheit, verpasste Einheiten ----------
  { id: 'pause', topic: 'Pausen, Krankheit, verpasste Einheiten', title: 'Wiedereinstieg nach Pausen', status: 'neu',
    rule: 'Nach Pausen langsam zurück. Ohne Krankheit (Urlaub, Prüfungen, Verletzung): bis 1 Woche etwa 90 % Umfang, 2-4 Wochen 60-75 %, über 4 Wochen ein neuer Grundlagenblock. Intensität erst nach 1-2 Wochen. Nach Verletzungen zuerst schmerzfreie Sportarten, Laufen erst wieder, wenn es schmerzfrei geht.',
    why: 'Ausdauer und Sehnen bauen in Pausen ab; ein zu schneller Wiedereinstieg überlastet.', source: 'Detraining-Forschung (Mujika & Padilla)', where: 'Generator (Wiedereinstieg nach Trainingspause)' },
  { id: 'neck', topic: 'Pausen, Krankheit, verpasste Einheiten', title: 'Krankheit: Hals-Regel', status: 'verbessert',
    rule: 'Beschwerden nur über dem Hals (Schnupfen) ohne Fieber: höchstens locker und kurz. Unter dem Hals (Husten, Gliederschmerzen) oder Fieber: kein Training, danach Wiedereinstieg in Stufen.',
    why: 'Bei Infekten im Körper kann Training das Herz belasten (Herzmuskelentzündung).', source: 'Sportmedizinische Empfehlung („Neck-Check“)', where: 'Coach (krank melden), Krankheits-Stufenplan' },
  { id: 'missed', topic: 'Pausen, Krankheit, verpasste Einheiten', title: 'Verpasste Einheiten', status: 'verbessert',
    rule: 'Nie durch Stapeln nachholen. Lockere Einheiten verfallen. Eine Schlüsseleinheit darf innerhalb von 48 h verschoben werden, aber nie neben eine andere harte. Fehlt der Großteil einer Woche, wird die nächste Woche wiederholt statt gesteigert.',
    why: 'Nachholen auf einen Schlag bringt mehr Ermüdung als Nutzen.', source: 'Trainingspraxis', where: 'Tägliche und wöchentliche Anpassung (core.ts)' },
  // ---------- Schmerzen und Überlastung ----------
  { id: 'pain', topic: 'Schmerzen und Überlastung', title: 'Schmerzen', status: 'verbessert',
    rule: 'Schmerz 0-3 von 10, gleichbleibend, kein Hinken: weiter, aber beobachten. Ab 4, zunehmend oder mit verändertem Laufbild: abbrechen, Laufen durch Rad oder Schwimmen ersetzen (gleiche Dauer, locker), bei Bedarf Arzt oder Physio.',
    why: 'Die Schmerzskala trennt harmlose Beschwerden von beginnenden Verletzungen.', source: 'Schmerz-Monitoring-Modell (Silbernagel)', where: 'Tägliche Anpassung, Coach' },
  { id: 'run-volume', topic: 'Schmerzen und Überlastung', title: 'Laufumfang vorsichtig', status: 'war schon da',
    rule: 'Laufen belastet am meisten: Laufumfang separat und vorsichtiger steigern als den Gesamtumfang. Bei Laufbeschwerden mehr Rad und Schwimmen statt Laufen.',
    why: 'Die meisten Überlastungsverletzungen im Ausdauersport kommen vom Laufen.', source: 'Nielsen u. a. (Laufverletzungen)', where: 'Generator (Laufumfang), Regeln bei Beschwerden' },
  { id: 'overreach', topic: 'Schmerzen und Überlastung', title: 'Überlastung früh erkennen', status: 'war schon da',
    rule: 'Überlastung an mehreren Zeichen früh erkennen. Mehrere Zeichen über mindestens 3 Tage (HFV runter, Ruhepuls hoch, schlechter Schlaf, Leistung schlechter bei gleichem Puls, Gefühl schlechter): Entlastungstage oder eine leichtere Woche. Ohne Puls schätzt die App die Belastung aus Anstrengung × Dauer.',
    why: 'Früh reagieren verhindert Übertraining.', source: 'Meeusen u. a. (Overtraining-Konsens), Foster (Session-RPE)', where: 'Analyse und Vorschlag „Woche leichter“' },
  { id: 'easy-easy', topic: 'Schmerzen und Überlastung', title: 'Locker heißt locker', status: 'war schon da',
    rule: 'Lockere Einheiten bleiben locker. Sind sie regelmäßig zu hart (Puls über Zone 2), sagt der Coach es und nennt eine Puls-Grenze für die kommenden lockeren Einheiten.',
    why: 'Zu schnelle lockere Einheiten machen müde, ohne die Grundlage besser zu trainieren.', source: 'Seiler (polarisiertes Training)', where: 'Analyse, Bewertung nach der Einheit' },
  // ---------- Essen und Trinken ----------
  { id: 'fuel', topic: 'Essen und Trinken', title: 'Verpflegung beim Training', status: 'verbessert',
    rule: 'Ab etwa 75-90 min unterwegs Kohlenhydrate (30-60 g pro Stunde), trinken nach Durst und Hitze. Bei langen Einheiten in der spezifischen Phase die Wettkampf-Verpflegung üben.',
    why: 'Volle Speicher halten Tempo und Konzentration; der Magen muss Wettkampf-Verpflegung lernen.', source: 'ACSM/IOC-Ernährungsempfehlungen, Jeukendrup', where: 'Text der langen Einheiten' },
  { id: 'gut-training', topic: 'Essen und Trinken', title: 'Magen-Training', status: 'neu',
    rule: 'Verpflegung im Training üben. In langen Einheiten mit etwa 30 g Kohlenhydraten pro Stunde beginnen und über einige Wochen bis zur geplanten Wettkampfmenge steigern (lange Rennen 60-90 g), mit denselben Produkten wie im Rennen, auch im Renntempo. Nichts Neues am Renntag.',
    why: 'Der Magen-Darm-Trakt passt sich an: trainierte Athleten vertragen mehr Kohlenhydrate mit weniger Beschwerden.', source: 'Jeukendrup (Training the gut for athletes, 2017)', where: 'Coach (intents gut), Text der langen Einheiten (Verpflegung)' },
  { id: 'sweat-rate', topic: 'Essen und Trinken', title: 'Schweißrate messen', status: 'neu',
    rule: 'Wiegen vor und nach dem Training. Vor und nach einer etwa einstündigen Einheit nackt wiegen, getrunkene Menge dazuzählen = Schweiß pro Stunde. Im Wettkampf etwa 60-80 % ersetzen, bei Hitze mit Salz; nie mehr trinken, als man verliert.',
    why: 'Der Bedarf schwankt zwischen Menschen um das Mehrfache; zu wenig kostet Leistung, zu viel ist gefährlich (Hyponatriämie).', source: 'ACSM (Exercise and Fluid Replacement), Sawka u. a.', where: 'Coach (intents sweat)' },
  { id: 'caffeine', topic: 'Essen und Trinken', title: 'Koffein', status: 'neu',
    rule: 'Erwachsene etwa 3 mg pro kg vor Wettkampf, unter 18 nicht. Nur Bekanntes, 45-60 min vorher, nicht am späten Nachmittag.',
    why: 'Koffein verbessert Ausdauerleistung leicht; bei Jugendlichen überwiegen Nachteile (Schlaf, Herz).', source: 'IOC-Konsens Nahrungsergänzung (Maughan u. a. 2018), ISSN-Positionspapier Koffein (2021)', where: 'Coach (intents caffeine, unter 18 ohne Empfehlung)' },
  { id: 'iron-vitd', topic: 'Essen und Trinken', title: 'Eisen und Vitamin D bei anhaltender Müdigkeit', status: 'neu',
    rule: 'Anhaltend müde: Blutwerte ärztlich prüfen. Ist die Ampel an mindestens 10 von 14 Tagen gelb oder rot, rät die App, beim Arzt Eisen (Ferritin) und Vitamin D prüfen zu lassen (Jugendliche mit den Eltern) – nichts auf eigene Faust einnehmen.',
    why: 'Eisenmangel und Vitamin-D-Mangel sind im Ausdauersport häufig (Frauen, vegetarisch, Winter) und machen müde.', source: 'IOC-Konsens (Maughan u. a. 2018), Sim u. a. (Eisen im Ausdauersport, 2019)', where: 'shared/coach/analysis.ts (fatigue-long), Coach (intents iron)' },
  { id: 'recover-food', topic: 'Essen und Trinken', title: 'Essen nach dem Training', status: 'verbessert',
    rule: 'Nach harten oder langen Einheiten innerhalb von 1-2 h eine Mahlzeit mit Kohlenhydraten und Eiweiß. Unter 18 normale Lebensmittel statt Nahrungsergänzung, keine Gewichtsziele.',
    why: 'Schnellere Erholung; Jugendliche brauchen Energie zum Wachsen.', source: 'ISSN/IOC-Empfehlungen', where: 'Text der harten und langen Einheiten, Essen-Bereich' },
  { id: 'reds', topic: 'Essen und Trinken', title: 'Zu wenig Energie (RED-S)', status: 'verbessert',
    rule: 'Warnzeichen für Energiemangel ernst nehmen. Warnzeichen (dauernd müde, häufige Verletzungen oder Infekte, Leistungseinbruch, bei Frauen Zyklus-Veränderungen): vorsichtiger Hinweis des Coachs und Rat zum Arzt, keine Diagnose.',
    why: 'Zu wenig Energie schadet Knochen, Hormonen und Leistung.', source: 'IOC-Konsens RED-S (Mountjoy u. a.)', where: 'Essen-Bereich, Analyse' },
  // ---------- Schlaf und Alltag ----------
  { id: 'sleep', topic: 'Schlaf und Alltag', title: 'Schlaf', status: 'verbessert',
    rule: 'Jugendliche brauchen etwa 8-10 h, Erwachsene 7-9 h. Kurzer Schlaf (unter 6 h oder deutlich unter dem Bedarf): Intensität raus, aber nicht automatisch absagen.',
    why: 'Schlaf ist die wichtigste Erholung.', source: 'American Academy of Sleep Medicine', where: 'Ampel und tägliche Anpassung' },
  { id: 'exams', topic: 'Schlaf und Alltag', title: 'Prüfungs- und Stresswochen', status: 'war schon da',
    rule: 'Stress- und Prüfungswochen leichter. Eingetragen unter Berücksichtigungen oder im Coach gesagt: Umfang 20-40 % runter, Intensität kurz halten.',
    why: 'Stress und Training belasten denselben Körper.', source: 'Trainingspraxis', where: 'Berücksichtigungen („wenig Training“ im Zeitraum)' },
  // ---------- Wetter und Umgebung ----------
  { id: 'heat', topic: 'Wetter und Umgebung', title: 'Hitze, Kälte, Regen', status: 'neu',
    rule: 'Hitze (über etwa 25 °C): nach Puls statt Pace, Intensität runter, mehr trinken, lieber früh oder spät. Kälte: länger aufwärmen. Regen oder Glätte: Rad nach drinnen.',
    why: 'Bei Hitze steigt der Puls bei gleichem Tempo; bei Kälte sind Muskeln langsamer bereit.', source: 'ACSM (Hitze), Trainingspraxis', where: 'Hinweis in den Einheiten (Sommer/Winter), Coach' },
  { id: 'indoor', topic: 'Wetter und Umgebung', title: 'Rad drinnen', status: 'verbessert',
    rule: 'Drinnen ist Rad intensiver (kein Rollen): für den gleichen Reiz etwa 20-25 % kürzer. Lange Rad-Einheiten drinnen höchstens etwa 2 h.',
    why: 'Auf der Rolle tritt man ohne Pause.', source: 'Trainingspraxis Rad', where: 'Obergrenzen der langen Einheiten (periodize.ts)' },
  // ---------- Kraft ----------
  { id: 'strength', topic: 'Kraft', title: 'Kraft über die Saison', status: 'verbessert',
    rule: 'Grundlage: Technik und mehr Kraft. Aufbau und spezifisch: Erhaltung (kurz, 2 × 25-30 min). Wettkampfwoche: keine. Schwerpunkte: Waden, Hüfte/Gesäß, Rumpf, Adduktoren, Rücken und Schulter (Schwimmen). Sprünge nur dosiert und mit Grundlage; Erwachsene auch schwer (wenige Wiederholungen), das verbessert die Laufökonomie; Jugendliche mit sauberer Technik und ohne Maximalgewichte.',
    why: 'Kraft schützt vor Verletzungen und macht ökonomischer, darf aber die Ausdauer-Einheiten nicht stören.', source: 'Rønnestad & Mujika 2014 (Krafttraining für Ausdauersportler), Balsalobre-Fernández u. a. 2016, NSCA (Jugendliche)', where: 'Generator (Kraft je Phase)' },
  // ---------- Alter und Geschlecht ----------
  { id: 'age50', topic: 'Alter und Geschlecht', title: 'Ab 50 Jahren', status: 'war schon da',
    rule: 'Mehr Erholung (2 Wochen Aufbau, 1 Woche Erholung), mehr Kraft und Mobility, längeres Aufwärmen.',
    why: 'Erholung dauert länger, Muskelmasse nimmt ab.', source: 'ACSM (ältere Sportler)', where: 'Generator (Rhythmus, Hinweise)' },
  { id: 'cycle', topic: 'Alter und Geschlecht', title: 'Zyklus (freiwillig)', status: 'neu',
    rule: 'Wer möchte, trägt den Zyklus ein; die App gibt Hinweise statt starrer Regeln (z. B. an schweren Tagen lieber locker).',
    why: 'Viele Frauen merken Unterschiede, die Forschung zeigt aber keine allgemeingültigen Regeln.', source: 'McNulty u. a. (Zyklus und Leistung, Meta-Analyse)', where: 'Einstellungen, Heute' },
  { id: 'menopause', topic: 'Alter und Geschlecht', title: 'Wechseljahre (freiwillig)', status: 'neu',
    rule: 'Freiwillige Angabe, Plan wie ab 50. Wer möchte, trägt unter Berücksichtigungen „Wechseljahre“ ein; der Plan rechnet dann wie ab 50 (Kraft öfter, vorsichtigerer Rhythmus), montags kommt ein Hinweis (Kraft 2× pro Woche, eiweißreich, bei Hitzewallungen oder schlechtem Schlaf lieber locker).',
    why: 'Mit sinkendem Östrogen nehmen Muskel- und Knochenmasse schneller ab, Erholung und Schlaf werden oft schlechter; Krafttraining wirkt dagegen.', source: 'ACSM, Sims (ROAR/Next Level), IOC-Konsens', where: 'Profil (menopause), Generator (wie ab 50), Heute (Hinweis)' },
  // ---------- Technik ----------
  { id: 'tech-run', topic: 'Technik', title: 'Lauftechnik', status: 'verbessert',
    rule: 'Lauf-ABC und Steigerungen regelmäßig. Schrittfrequenz etwa 165-180 als Richtung, nicht als Zwang. Laufschuhe nach etwa 600-800 km prüfen.',
    why: 'Bessere Technik spart Kraft; abgelaufene Schuhe dämpfen weniger.', source: 'Heiderscheit (Schrittfrequenz), Trainingspraxis', where: 'Lockere Läufe, Bewertung, Schuh-Kilometer in den Einstellungen' },
  { id: 'tech-bike', topic: 'Technik', title: 'Radtechnik', status: 'verbessert',
    rule: 'Kadenz-Übungen, drinnen auch Einbein-Fahren. Bei Knie- oder Rückenbeschwerden auf dem Rad die Rad-Einstellung (Bike-Fit) prüfen lassen.',
    why: 'Runder Tritt spart Kraft; eine falsche Sitzposition ist oft Ursache von Beschwerden.', source: 'Trainingspraxis Rad', where: 'Rad-Einheiten, Coach' },
  { id: 'tech-swim', topic: 'Technik', title: 'Schwimmtechnik', status: 'verbessert',
    rule: 'Technik vor Umfang. Übungen mit kurzer Erklärung (Abschlag, Catch-up, Seitlage, 6-3-6, Faustschwimmen …) im Lexikon. Vor Triathlons Freiwasser-Fähigkeiten (Orientieren, Start im Feld).',
    why: 'Im Wasser entscheidet die Technik mehr als die Kraft.', source: 'Schwimm-Trainingslehre', where: 'Schwimmeinheiten, Lexikon' },
  // ---------- Coach ----------
  { id: 'test-variants', topic: 'Technik', title: 'Test-Varianten mit gleichen Bedingungen', status: 'neu',
    rule: 'Mehrere Tests, immer dieselbe Art. Je Sportart: Laufen 30 min am Stück oder 5 km, Rad 20 min, 2 × 8 min oder Rampentest (nur mit Watt), Schwimmen 400/200 m oder T30. Die gewählte Art kommt jedes Mal wieder; gleiche Strecke bzw. Rolle oder Becken, ähnliche Tageszeit, ausgeruht und gleiches Aufwärmen, damit die Werte vergleichbar sind. Auswertung: 5 km wie ein 5-km-Wettkampf, 2 × 8 min FTP 90 %, Rampe FTP 75 % der besten Minute, T30 Tempo pro 100 m = CSS.',
    why: 'Verschiedene Tests passen zu verschiedenen Menschen und Geräten; vergleichbar sind sie nur unter gleichen Bedingungen.', source: 'Coggan/Allen (FTP-Tests), Daniels (Lauftests), Swim Smooth (CSS/T30)', where: 'workouts.testFor, fields.runTestUpdate, Mehr → Zonen und Tests' },
  { id: 'shoe-km', topic: 'Schmerzen und Überlastung', title: 'Laufschuh-Kilometer', status: 'verbessert',
    rule: 'Hinweis ab etwa 600-800 km je Schuh. Die App zählt die Laufkilometer je Schuh aus dem Feld „Schuh“ der Einheiten (zusätzlich zum eingerichteten Schuh) und gibt ab etwa 600-800 km einen Hinweis, wenn der Schuh in den letzten 60 Tagen benutzt wurde.',
    why: 'Die Dämpfung lässt mit der Laufleistung nach; ein Wechsel rechtzeitig kann Beschwerden vorbeugen (Richtwert, kein Grenzwert).', source: 'Laufpraxis, Herstellerangaben', where: 'shared/care.ts (shoeTotals, shoeHint), Heute' },
  { id: 'goal-path', topic: 'Wettkämpfe und Saison', title: 'Mehrjahres-Weg zum Hauptziel', status: 'neu',
    rule: 'Stufen über Jahre bis zum großen Ziel. Triathlon: Sprint → Olympisch (ab etwa 1 Jahr) → 70.3 (ab etwa 2 Jahren) → Ironman (ab etwa 3 Jahren Ausdauersport, 70.3 gefinisht). Laufen: 5 km → 10 km → Halbmarathon (ab 1 Jahr) → Marathon (ab 2 Jahren). Liegt die Erfahrung darunter, zeigt die App den Weg als Hinweis; das Ziel bleibt, der Plan startet vorsichtig.',
    why: 'Sehnen, Knochen und Erfahrung brauchen Jahre; Stufen dazwischen senken das Verletzungsrisiko und machen das große Ziel realistischer.', source: 'Friel (Triathlon-Bibel), Trainingspraxis der Verbände', where: 'goals.goalPath/pathHint, Fragebogen (Hinweis), Coach (intents goal-path)' },
  { id: 'scores', topic: 'Technik', title: 'Scores als laufende Schätzung', status: 'neu',
    rule: 'Der Score je Sportart ist eine laufende Schätzung mit Bereich (±). Tests und Wettkämpfe zählen am meisten, dann harte Einheiten mit Puls oder Watt, dann lockere Einheiten mit Puls (Hitze und Höhenmeter herausgerechnet), dann Tempo nach Gefühl. Fehlende Werte sind unbekannt, nicht schlecht. Ohne Training sinkt der Wert langsam (ab 10 Tagen etwa 1 % pro Woche, mit anderem Ausdauertraining halb so viel), Krankheit macht Messungen unsicherer. „Warum?“ zeigt die letzten Einheiten mit +/− und Grund.',
    why: 'Ein einzelner Lauf sagt wenig; viele Messungen mit ihrer Genauigkeit gewichtet ergeben ein ehrliches Bild (Prinzip des Kalman-Filters).', source: 'Kalman-Filter (Schätzung mit Unsicherheit); Mujika/Padilla (Formverlust bei Pausen); Auftrag 19', where: 'shared/scorefilter.ts, shared/scores.ts' },
  { id: 'causes', topic: 'Coach', title: 'Keine Ursache ohne Daten', status: 'neu',
    rule: 'Der Coach nennt Ursachen (z. B. Schlaf → Puls) nur, wenn beide Werte für genau diesen Tag da sind und die Abweichung zur eigenen Basis wirklich besteht (Puls bei gleicher Pace mindestens 5 Schläge über dem 6-Wochen-Schnitt). Sonst bleibt er neutral.',
    why: 'Erfundene Zusammenhänge führen zu falschen Entscheidungen.', source: 'Auftrag 18, Punkt 1', where: 'Prüfer vor jeder Coach-Antwort (claims.ts)' },
  { id: 'coach-rules', topic: 'Coach', title: 'Der Coach kennt die Regeln', status: 'neu',
    rule: 'Der KI-Coach bekommt diese Regeln als kurzen Kontext; der Regel-Coach erklärt sie (z. B. „Warum habe ich heute frei?“).',
    why: 'Erklärte Regeln werden besser eingehalten.', source: 'Auftrag 18, Punkt 6', where: 'KI-Anweisung, Regel-Coach (dialog.ts), Lexikon „Training verstehen“' },
  // ---------- Auftrag 30: ergänzt ----------
  { id: 'response', topic: 'Belastung und Erholung', title: 'Persönliche Reaktion', status: 'neu',
    rule: 'HFV, Ruhepuls und RPE nach harten Wochen steuern Rhythmus und Erholung. Harte Woche = Belastung mindestens 10 % über dem 4-Wochen-Schnitt. Wer sich langsam erholt (HFV deutlich unter der eigenen Basis, Ruhepuls +3 oder mehr, nach der lockeren Woche nicht wieder normal, lockere Einheiten mit hoher RPE), bekommt den Rhythmus 2+1, tiefere Erholungswochen (55–65 %), höchstens 6 % Steigerung und ein eher längeres Tapering. Wer sich schnell erholt, behält 3+1 mit 65–72 %. Ab 2 ausgewerteten harten Wochen; vorher gelten die Regeln nach Alter und Erfahrung.',
    why: 'Menschen reagieren sehr unterschiedlich auf dieselbe Belastung; HFV und Ruhepuls zeigen das früher als die Leistung.', source: 'Plews u. a. (HFV-gesteuertes Training), Kiviniemi u. a.; Mann u. a. (individuelle Trainingsreaktion)', where: 'shared/response.ts → Neu-Planen (Rhythmus, Erholungstiefe, Steigerung) und Coach-Kontext' },
  { id: 'rhythm', topic: 'Belastung und Erholung', title: 'Rhythmus und Erholungswoche', status: 'verbessert',
    rule: '3+1; 2+1 für Jugendliche, ab 50, Einsteiger, bei Stress, langsamer Erholung. Stress = Prüfungs-/Stresszeit in den nächsten 6 Wochen. Die Erholungswoche hat etwa 60–70 % des eigenen Umfangs der letzten Aufbauwoche (vorher waren bis 82 % erlaubt, mit festen Ruhetagen im Wochenraster wurden es nur ~50 %). Zu viel wird gekürzt, zu wenig wird über lockere Einheiten aufgefüllt.',
    why: 'Zu flache Erholungswochen erholen nicht, zu tiefe kosten Form. 60–70 % ist die übliche Spanne.', source: 'Bompa/Haff (Periodisierung), Friel (Triathlon-Bibel), ACSM', where: 'Generator (Rhythmus, enforceRecovery, Wochenraster)', check: 'recoveryDepth' },
  { id: 'team-load', topic: 'Belastung und Erholung', title: 'Teamsport-Belastung', status: 'verbessert',
    rule: 'Teamsport nach Dauer und Intensität. Mit Puls über die Puls-Belastung, mit RPE über die Anstrengung, sonst geschätzt – Spiel höher als Training, Turnier oder zwei Spiele noch höher.',
    why: 'Ein Turniertag belastet deutlich mehr als ein lockeres Training gleicher Länge.', source: 'Foster (Session-RPE), Banister (TRIMP)', where: 'Belastung (core.sessionLoad/plannedIF)' },
  { id: 'strength-phase', topic: 'Kraft', title: 'Kraft je Phase und Alter', status: 'verbessert',
    rule: 'Grundlage 2×, Aufbau 1–2×, spezifisch 1× kurz, Rennwoche keine. In Erholungswochen 1×. Ab 50 mehr: Grundlage 3×, Aufbau und spezifisch 2×. Innerhalb der eigenen Häufigkeit; hat das Wochenraster nur eine Kraft-Einheit, kommt in der Grundlage eine kurze zweite dazu (Rumpf und Oberkörper, 25 min) an einem lockeren Tag – nur, wo das eigene Raster Kraft erlaubt. Rumpf zählt nicht als Beinkraft (darf vor einem Spiel liegen).',
    why: 'Kraft schützt vor Verletzungen und macht ökonomischer; ab 50 geht Muskelmasse schneller verloren.', source: 'Rønnestad & Mujika, ACSM (ältere Sportler)', where: 'Generator (Kraft je Phase, Wochenraster)' },
  { id: 'swim-intensity', topic: 'Technik', title: 'Schwimm-Intensität sichtbar', status: 'verbessert',
    rule: '1× pro Woche schnelle Stücke (⚡). Passend zur Stufe: Lernende 25-m-Stücke zügig, ab 200 m Schwellen-Sets, ab 400 m CSS-Intervalle.',
    why: 'Auch im Wasser braucht es Tempo-Reize; markiert sieht man, wo die harte Einheit der Woche liegt.', source: 'Swim Smooth (CSS), Trainingspraxis', where: 'Generator (Schwimm-Qualität), Übersicht (Symbole)' },
  { id: 'race-conditions', topic: 'Wettkämpfe und Saison', title: 'Wettkampf-Bedingungen', status: 'neu',
    rule: 'Hitze, Freiwasser, Höhenmeter und Startzeit fließen ein. Warmes Rennen → in den letzten gut 2 Wochen Hitze-Gewöhnung bei lockeren Einheiten; Freiwasser-Triathlon → in den 6 Wochen davor (Mai–September) eine Schwimmeinheit pro Woche im Freiwasser, mit Neopren wenn erlaubt, nie allein; hügelige Strecke → lange Ausfahrten bzw. ein Lauf pro Woche hügelig; Startzeit → Generalprobe und lange Einheiten am Wochenende zur Wettkampf-Uhrzeit.',
    why: 'Hitze, Freiwasser, Höhenmeter und Uhrzeit entscheiden am Renntag oft mehr als ein paar Prozent Fitness.', source: 'Racinais u. a. (Hitze-Akklimatisation), Triathlon-Trainingspraxis', where: 'Generator (addRaceConditions)' },
  { id: 'changed-carry', topic: 'Pausen, Krankheit, verpasste Einheiten', title: 'Anders gemacht: nächste Tage', status: 'neu',
    rule: 'Fehlende Härte wird nur nachgeholt, wenn Platz ist (nie stapeln). Locker statt hart, andere Sportart oder abgebrochen: die Schlüsseleinheit wird nachgeholt, wenn innerhalb von 2 Tagen ein Tag ohne harte Einheit daneben frei ist (höchstens eine pro Woche, nie stapeln). Härter als geplant (Zone 4–5): eine harte Einheit am nächsten Tag wird locker. Aufgeteilt, nur Brust oder andere Intervalle zählen nicht als Nachweis für Stufen.',
    why: 'Verpasste Härte nachzuholen, wenn kein Platz ist, stapelt Ermüdung; zwei harte Tage hintereinander erhöhen das Verletzungsrisiko.', source: 'Trainingslehre (Belastung–Erholung)', where: 'Tägliche Anpassung (core.dailyAdjustments), Stufen' },
  // ---------- Auftrag 52: Plan richtet sich nach den Zielen ----------
  { id: 'goal-priority', topic: 'Wettkämpfe und Saison', title: 'Vorrang für das nächste Ziel', cover: 'goalPriority', status: 'neu',
    rule: 'Die Sportart des nächsten Ziels geht vor. Sie bekommt die meisten harten Einheiten (nächstes A- oder B-Ziel). Andere Sportarten bekommen die Erhaltungsdosis: weniger Umfang, aber weiter etwas Intensität (etwa 1 harte Einheit alle 1-2 Wochen). Bei Konflikten (Tag, Platz für harte Einheiten) gewinnt die Zielsportart.',
    why: 'Ausdauer bleibt mit etwa einem Drittel des Umfangs erhalten, solange die Intensität bleibt; so passt mehr Zielsportart in dieselbe Zeit.', source: 'Spiering u. a. 2021 (Maintaining physical performance: the minimal dose of exercise needed), Bickel u. a. 2011', where: 'Generator (Reihenfolge je Ziel, Qualität für die Zielsportart), Ziel-Abdeckung (goalcover.ts)' },
  { id: 'goal-focus', topic: 'Wettkämpfe und Saison', title: 'Wochen-Schwerpunkt passend zum Ziel', cover: 'focusGoal', status: 'verbessert',
    rule: 'Schwerpunkt der Woche passt zum Ziel. Er nennt, was für das nächste Ziel zählt: vor einem Halbmarathon „Halbmarathon-Tempo und langer Lauf“, vor einem Triathlon „Koppeltraining und Renntempo“. Kein „Koppeltraining“ vor einem reinen Laufziel.',
    why: 'Der Schwerpunkt erklärt die Woche; passt er nicht zum Ziel, verwirrt er.', source: 'Auftrag 52 (Plan von Nutzer 1)', where: 'Generator (plangen.focusText)' },
  { id: 'brick', topic: 'Wettkämpfe und Saison', title: 'Koppellauf vor dem Triathlon', cover: 'brick', status: 'verbessert',
    rule: 'Vor dem Triathlon mindestens ein Koppellauf. Gemeint ist die wettkampfnahe Phase vor einem Triathlon oder Duathlon. Passt er zeitlich nicht, wird die lange Ausfahrt davor gekürzt (höchstens auf 70 %). Nur mit einem Triathlon- oder Duathlon-Ziel in der Saison; im Zyklus eines Laufziels kein Koppellauf (der Lauf geht vor), vor einem Schwimm- oder Rad-Ziel ab und zu kurz als Erhaltung.',
    why: 'Laufen nach dem Rad fühlt sich anders an; der Körper muss den Wechsel üben.', source: 'Triathlon-Trainingspraxis (Friel)', where: 'Generator (Koppellauf), Ziel-Abdeckung' },
  { id: 'long-share', topic: 'Belastung und Erholung', title: 'Langer Lauf höchstens 40 % des Laufens', check: 'longShare', cover: 'longShare', status: 'neu',
    rule: 'Langer Lauf höchstens 35-40 % des Laufens. Das gilt vor einem Laufziel ab 3 Läufen und 150 min Laufen pro Woche. Ist er größer, werden lockere Läufe ohne Lauf am Tag davor oder danach länger (je höchstens 15 min, bis 75 min). Mit nur 2 Läufen pro Woche geht das nicht: dann schlägt die App einen 3. Lauf vor.',
    why: 'Ein langer Lauf, der den Großteil der Woche ausmacht, belastet Sehnen und Knochen stark auf einmal; mehr gleichmäßig verteilte Läufe sind verträglicher.', source: 'Daniels’ Running Formula (langer Lauf höchstens 25-30 % des Wochenumfangs), Pfitzinger/Douglas', where: 'Generator und Plan-Check (trainingrules.repairLongShare), Vorschlag „3. Lauf“' },
  { id: 'race-pace', topic: 'Wettkämpfe und Saison', title: 'Wettkampftempo aus der Zieldistanz', cover: 'racePace', status: 'verbessert',
    rule: 'Wettkampftempo aus Schwelle und Distanz. Die Teile kommen über die VDOT-Tabelle, mit ±1,5 % Spanne: Halbmarathon etwa Schwelle × 1,02-1,05, Marathon × 1,07-1,08, 10 km etwa Schwelle, 5 km etwa 4-6 % schneller. Vorher immer Schwelle × 1,09 (zu langsam für den Halbmarathon).',
    why: 'Wer im falschen Tempo übt, lernt das falsche Rennen.', source: 'Daniels’ Running Formula (VDOT)', where: 'workouts.racePaceSec/racePaceRange, intervals.ts' },
  // ---------- Auftrag 52 (Nachtrag 2): geprüft und ergänzt ----------
  { id: 'carb-load', topic: 'Essen und Trinken', title: 'Kohlenhydrate laden vor langen Rennen', status: 'neu',
    rule: 'Vor Rennen über 90 min Kohlenhydrate laden. 1-2 Tage vorher etwa 10-12 g pro kg am Tag, weniger Ballaststoffe und Fett. Unter 18 ohne Grammzahlen: zu jeder Mahlzeit reichlich Nudeln, Reis, Brot oder Kartoffeln. Im Rennen 30-90 g pro Stunde je nach Dauer.',
    why: 'Volle Glykogenspeicher verzögern den Einbruch in Rennen über 90 min.', source: 'Thomas, Erdman & Burke 2016 (ACSM/AND/DC Position Stand), Burke u. a. 2011', where: 'Wettkampf-Seite (nutrition.raceFuelPlan)' },
  { id: 'weight-loss', topic: 'Essen und Trinken', title: 'Abnehmen nur langsam', status: 'verbessert',
    rule: 'Abnehmen nur langsam und ab 18. Ohne Untergewicht höchstens etwa 0,5 kg pro Woche (höchstens 10 % bzw. 400 kcal unter dem Verbrauch), Eiweiß 1,8-2,2 g pro kg. Kein Defizit an langen oder harten Tagen, an Spiel- und Wettkampftagen und in der Tapering- und Wettkampfwoche (Auftrag 52). Unter 18 keine Gewichtsziele.',
    why: 'Ein kleines Defizit schont Leistung und Muskeln; zu wenig Energie schadet Knochen und Hormonen (RED-S).', source: 'Thomas u. a. 2016, Mountjoy u. a. (IOC RED-S), Helms u. a. (Eiweiß im Defizit)', where: 'nutrition.nutritionTargets, Essen' , when: { minAge: 18 } },
  { id: 'transition', topic: 'Wettkämpfe und Saison', title: 'Übergangsphase nach der Saison', status: 'war schon da',
    rule: 'Nach der Saison 2-4 Wochen locker. Nach dem letzten Hauptwettkampf abwechslungsreich, ohne Plan-Druck. Danach beginnt eine neue Grundlage.',
    why: 'Körper und Kopf erholen sich; danach wächst die Form wieder.', source: 'Bompa/Haff (Periodisierung)', where: 'Generator (Erholung nach dem Wettkampf, neue Saison)' },
  { id: 'interval-eval', topic: 'Technik', title: 'Kurze Intervalle nach Tempo, Watt und Gefühl', status: 'war schon da',
    rule: 'Kurze Intervalle ohne Puls bewerten. Stücke unter etwa 2 min zählen nach Pace, Watt und Anstrengung, der Puls kommt zu spät.',
    why: 'Der Puls braucht 1-2 min, bis er steigt.', source: 'Trainingslehre (Puls-Verzögerung), Auftrag 38', where: 'intervals.ts (Bewertung)' },
  { id: 'tri-safety', topic: 'Wetter und Umgebung', title: 'Sicherheit im Freiwasser', status: 'war schon da',
    rule: 'Freiwasser nie allein. Mit Begleitung, auffälliger Badekappe und Schwimmboje. Bei kühlem Wasser Neopren. Freiwasser-Einheiten erst ab 200 m Kraul am Stück.',
    why: 'Die meisten Todesfälle im Triathlon passieren beim Schwimmen.', source: 'Harris u. a. 2010 (Todesfälle im Triathlon), Verbands-Empfehlungen', where: 'workouts.swimOpenWater (Hinweis)' , when: { sport: 'swim' } },
  { id: 'year-volume', topic: 'Wettkämpfe und Saison', title: 'Jahresumfang langsam steigern', status: 'neu',
    rule: 'Pro Jahr höchstens 10-20 % mehr. Gemeint sind die Trainingsstunden. Noch ohne eigene Prüfung im Plan (siehe Vorschläge); der Mehrjahres-Weg zum Ziel hält die Stufen ein.',
    why: 'Sehnen und Knochen passen sich langsamer an als Herz und Lunge.', source: 'Friel (Triathlon-Bibel), Trainingspraxis', where: 'Mehrjahres-Weg (goals.goalPath); Prüfung im Plan offen' },
  // ---------- Auftrag 57 (Steigerung je Form: unter progress-results, Abwechslung: unter threshold-up) ----------
  { id: 'thr-share', topic: 'Belastung und Erholung', title: 'Schwelle Laufen begrenzt', check: 'thrShare', status: 'neu',
    rule: 'Pro Einheit 20–30 min, höchstens etwa 10 % des Wochen-Laufumfangs. Schwellen-Stücke mit kurzen Pausen und kontrolliert. VO2max-Zeit 12–20 min.',
    why: 'Mehr Schwelle bringt nicht mehr, kostet aber Erholung; kontrollierte Schwelle mit kurzen Pausen bringt viel Zeit im Zielbereich bei wenig Ermüdung.', source: 'Daniels, Running Formula (T-Pace ≤ 10 % des Wochenumfangs); Tønnessen u. a. 2024 und Sandbakk u. a. 2024 (Doppel-Schwelle, kontrolliert)', where: 'shared/familystand.ts (famCap, Stufen je Form), core.capThrShare (Plan), Plan-Check thrShare' },
  { id: 'pause-fill', topic: 'Pausen, Krankheit, verpasste Einheiten', title: 'Pausen des Teams ersetzen', status: 'neu',
    rule: 'In langen Teampausen wird etwa ein Drittel der Zeit ersetzt. Fällt der Teamsport länger aus (Winter- oder Sommerpause), bekommt der frei gewordene Tag eine lockere Einheit, der Tag vor dem Spiel ist wieder frei für eine harte Einheit. Laufen steigt dabei höchstens um die übliche Steigerung, sonst wird es eine lockere Ausfahrt. Nach der Pause wieder wie vorher; bei bestehenden Plänen nur mit Vorschau.',
    why: 'Sonst sinkt die Belastung in der Pause deutlich und die Fitness fällt, obwohl Zeit da wäre.', source: 'Gabbett 2016 (Belastungssprünge vermeiden); Friel (Wochenumfang)', where: 'shared/teamseason.ts (teamBreakWeek), shared/plangen.ts und shared/weekpattern.ts (breakFree), Frage auf Heute (shared/skiprepeat.ts)' },
];

/* kurzer Kontext für den KI-Coach (eine Zeile je Regel) */
export function rulesForAi(): string {
  // kurz: je Regel der erste Satz (die App setzt die Regeln selbst durch, die KI soll sie kennen und erklären können)
  const first = (t: string) => (t.match(/^.*?[.!](?=\s|$)/) || [t])[0];
  return 'Trainingsregeln der App (gelten für jeden Plan; erkläre sie bei Fragen wie „Warum habe ich heute frei?“ mit den Daten des Plans):\n' + KNOWLEDGE.filter(k => k.topic !== 'Coach').map(k => `- ${k.title}: ${first(k.rule)}`).join('\n');
}
/* Auftrag 52 (Nachtrag 3): „gilt nur, wenn“ für bestehende Regeln (eine Stelle) */
const WHEN: Record<string, When> = {
  'teen-hours': { maxAge: 17 }, age50: { minAge: 50 }, cycle: { sex: 'f' }, menopause: { sex: 'f', minAge: 40 }, caffeine: { minAge: 18 },
  'game-strength': { team: true }, 'team-load': { team: true }, 'long-tempo': { goal: ['run_', 'tri_', 'duathlon'] }, 'goal-quality': { priority: ['A', 'B'] },
  rehearsal: { goal: ['tri_'] }, brick: { season: ['tri_', 'duathlon'], notGoal: ['run_'] }, 'long-share': { goal: ['run_'] }, 'race-pace': { goal: ['run_'] },
  'goal-priority': { priority: ['A', 'B'] }, taper: { priority: ['A', 'B'] }, 'tech-swim': { sport: 'swim' }, 'swim-intensity': { sport: 'swim' }, 'tech-bike': { sport: 'bike' }, 'tech-run': { sport: 'run' }, 'shoe-km': { sport: 'run' }
};
const TRACE: Record<string, Knowledge['trace']> = { brick: { title: '^(Koppellauf|Wechsel-Lauf)' }, rehearsal: { title: 'Generalprobe' }, 'long-tempo': { kind: 'longq' } };
for (const k of KNOWLEDGE) { if (WHEN[k.id] && !k.when) k.when = WHEN[k.id]; if (TRACE[k.id] && !k.trace) k.trace = TRACE[k.id]; }
export interface WhoCtx { goalType?: string | null; /** A-Ziel der Saison */ season?: string | null; priority?: 'A' | 'B' | 'C' | null; age?: number | null; sex?: string | null; sports?: string[]; team?: boolean }
/* gilt die Regel für diese Person und dieses Ziel? */
export function appliesTo(k: Knowledge, c: WhoCtx): boolean {
  const w = k.when; if (!w) return true;
  const m = (t: string | null | undefined, list: string[]) => !!t && list.some(g => g.endsWith('_') ? t.startsWith(g) : t === g);
  if (w.goal && !m(c.goalType, w.goal)) return false;
  if (w.season && !m(c.season || c.goalType, w.season) && !m(c.goalType, w.season)) return false;
  if (w.notGoal && m(c.goalType, w.notGoal)) return false;
  if (w.priority && !(c.priority && w.priority.includes(c.priority))) return false;
  if (w.minAge != null && !(c.age != null && c.age >= w.minAge)) return false;
  if (w.maxAge != null && !(c.age != null && c.age <= w.maxAge)) return false;
  if (w.sex && c.sex !== w.sex) return false;
  if (w.sport && !(c.sports || []).includes(w.sport)) return false;
  if (w.team != null && !!c.team !== w.team) return false;
  return true;
}
export const whenText = (w?: When): string => !w ? 'immer' : [w.goal && `Ziel ${w.goal.map(g => g.replace(/_$/, '…')).join('/')}`, w.season && `Saisonziel ${w.season.map(g => g.replace(/_$/, '…')).join('/')}`, w.notGoal && `nicht vor ${w.notGoal.map(g => g.replace(/_$/, '…')).join('/')}`, w.priority && `Priorität ${w.priority.join('/')}`, w.minAge != null && `ab ${w.minAge}`, w.maxAge != null && `bis ${w.maxAge}`, w.sex && (w.sex === 'f' ? 'Frauen' : 'Männer'), w.sport && `Sportart ${w.sport}`, w.team != null && (w.team ? 'mit Teamsport' : 'ohne Teamsport')].filter(Boolean).join(', ');
export const byId = (id: string) => KNOWLEDGE.find(k => k.id === id) || null;

/* docs/TRAININGSREGELN.md */
export function rulesMarkdown(): string {
  const L: string[] = ['# Trainingsregeln', '', 'Diese Regeln gelten für jeden Plan und alle Nutzer. Der Generator hält sie ein, der Plan-Check korrigiert jeden neuen oder geänderten Plan, bevor man ihn sieht, und der Coach kennt sie. Die Datei entsteht aus `shared/trainingknowledge.ts` (`npx vite-node scripts/trainingsregeln.ts`).', '', 'Markierung: **war schon da** / **verbessert** / **neu** (Stand Auftrag 18).', ''];
  for (const t of TOPICS) {
    const ks = KNOWLEDGE.filter(k => k.topic === t); if (!ks.length) continue;
    L.push(`## ${t}`, '');
    for (const k of ks) {
      L.push(`### ${k.title} (${k.status})`, '', k.rule, '', `- Warum: ${k.why}`, `- Quelle: ${k.source}`, `- Umgesetzt: ${k.where}${k.check ? ` (Prüfung „${k.check}“)` : ''}${k.cover ? ` (Ziel-Abdeckung „${k.cover}“)` : ''}`, `- Gilt: ${whenText(k.when)}`, '');
    }
  }
  return L.join('\n');
}

/* Auftrag 46, Punkt 5: Text-Prüfer über Coach-Nachrichten, Plan-Titel (Anzeige) und Mitteilungen vieler Test-Personen; dauerhaft.
   Geprüft wie angezeigt: Coach-Texte laufen durch plainText, Titel durch shortTitle. */
import { describe, test, expect } from 'vitest';
import * as C from '../../shared/core';
import { manyUsers, MANY_TODAY } from '../../fixtures/manyusers';
import { simulate } from '../helpers/many-sim';
import { shortTitle, plainText, splitMsg, textIssues, TITLE_MAX, cardTitle } from '../../shared/texttidy';
import { swimRateNotice } from '../../shared/swimskill';
import { ironWho } from '../../shared/coach/analysis';
import { storyText, STORY_METRICS } from '../../shared/valuestory';
import { briefLabel, monthlyReview } from '../../shared/coach/engine';
import { world } from '../helpers/chat-world';
import { converse } from '../../shared/coach/dialog';
import { doneItems, intervalReview, withWeeks } from '../../shared/coach/review';
import { verifyCoachText, valueFacts, claimFacts } from '../../shared/coach/claims';
import { valueStories } from '../../shared/coach/analysis';
import { buildJobs, prefsOf } from '../../server/src/notify';
import * as W from '../../shared/workouts';
import { structureOf } from '../../shared/coach/explain';
import { de as DE } from '../../shared/lang/de';
import { BLOCKS } from '../../shared/onboarding';
import { jargonIssues, plainWords, plainWordsSeq } from '../../shared/plainwords';
import { lineRepeats } from '../../shared/repeatcheck';

const PICK = ['n20-run-5k', 'n31-bike-event', 'n32-swim-goal', 'n26-tri-olympic', 'n28-tri-long', 'n25-tri-sprint', 'n23-run-marathon', 'n21-run-10k', 'n08-fitness', 'n57-mama', 'n60-team-tri', 'n45-swim-goal'];
describe('Text-Prüfer', () => {
  const all = manyUsers();
  for (const id of PICK) test(`${id}: Coach-Nachrichten, Titel und Mitteilungen`, () => {
    const u = all.find(x => x.id === id)!; const r: any = simulate(u, MANY_TODAY); const st = r.state; const T = C.addDays(MANY_TODAY, 21); const sex = u.answers.sex; const bad: string[] = []; let n = 0;
    // Auftrag 51: wie bei den echten Nachrichten – Kartentitel wie in der App (auch bei Bewertungen), der Zahlen-Prüfer darf erzeugte
    // Texte nicht ändern (Fehlerart C2: „10 Schläge höher“ wurde „67“), kein gleicher Text innerhalb von 7 Tagen (Fehlerart C4)
    const ctx: any = withWeeks({ today: r.today, now: Date.parse(r.today + 'T20:00:00Z'), state: st, baseWeeks: r.plan.weeks, planMeta: r.plan.meta, profile: r.profile, goals: r.goals || [] } as any);
    const values = valueFacts(ctx, 60), stories = valueStories(ctx, r.today); const seen: { date: string; t: string; id: string }[] = [];
    for (const m of (Object.values(st.coachMsgs || {}) as any[]).sort((x, y) => (x?.at || 0) - (y?.at || 0))) {
      if (!m || m.from === 'user' || m.kind === 'answer' || m.deleted) continue;
      const shown = plainText(verifyCoachText(m.text, ctx, m.date, { values, claims: claimFacts(ctx, m.date), stories }), sex);
      if (shown !== plainText(m.text, sex)) bad.push(`Prüfer ändert ${m.id}: ${String(m.text).slice(0, 160)} → ${shown.slice(0, 160)}`);
      const dup = seen.find(x => x.t === shown && x.date !== m.date && C.addDays(x.date, 7) > m.date);
      // Briefing ist der tägliche Stand: an zwei Ruhetagen mit gleichen Werten darf er gleich lauten (Entscheidung 810)
      if (dup && ['session', 'adjust', 'week', 'warning', 'info'].includes(m.kind)) bad.push(`${m.id}: gleicher Text wie ${dup.id}: ${shown.slice(0, 120)}`);
      seen.push({ date: m.date, t: shown, id: m.id });
      // Auftrag 47: erzeugte, noch nicht bereinigte Texte – die Quelle selbst muss sauber sein (plainText darf nichts mehr ändern)
      if (plainText(m.text, sex) !== String(m.text || '').trim() || plainText(m.title, sex) !== String(m.title || '').trim()) bad.push(`Quelle ${m.id}: ${String(m.title)} | ${String(m.text).slice(0, 200)}`);
      n++; const t = String(m.text || ''); const lead = splitMsg(t);
      // „Bewertung: “ ist ein festes Etikett; der Titel der Einheit selbst hält die 40 Zeichen (Entscheidung 810). Bewertungen als ganze Karte
      // (jede Zahl nur einmal mit dem Titel, Fehlerart C3)
      const ct = cardTitle(m.title || ''); const label = /^Bewertung: /.test(ct) ? 'Bewertung: '.length : 0;
      bad.push(...textIssues(m.kind === 'session' ? lead.lead : t, { title: ct, sex, maxTitle: TITLE_MAX + label, card: m.kind === 'session' }).map(x => `${m.id}: ${x} | ${t.slice(0, 90)}`));
      if (['briefing', 'adjust', 'warning', 'info'].includes(m.kind) && lead.lead.length > 330) bad.push(`${m.id}: Kernaussage ${lead.lead.length} Zeichen: ${lead.lead.slice(0, 120)}`);
    }
    // Anpassungen (Plan → Änderungen, Coach-Kontext): was und warum ohne interne Wörter
    for (const a of Object.values(st.adjustments || {}) as any[]) if (a) { const t = [a.what, a.reason].filter(Boolean).join('. '); n++; bad.push(...textIssues(t, { sex }).map(x => `Anpassung ${a.rule || a.type}: ${x} | ${t.slice(0, 160)}`)); if (plainText(t, sex) !== t.trim()) bad.push(`Quelle Anpassung ${a.rule || a.type}: ${t.slice(0, 160)}`); }
    const weeks = C.applyAdjustments(r.plan.weeks, st.adjustments || {});
    for (const d of C.planDays(weeks)) for (const s of d.sessions) if (s.sport !== 'rest') { const t = shortTitle(s.title); const mw = /,? mit (\S+)/.exec(s.title || ''); if (mw && t.includes(mw[1]) && !t.includes('mit ' + mw[1])) bad.push(`„mit“ verloren: ${s.title} → ${t}`); if (t.length > TITLE_MAX + 8) bad.push(`Titel ${t.length}: ${t}`); if (/Stufe \d/.test(t)) bad.push('Stufe im Titel: ' + t); }
    const L: any = { plan: {}, profile: r.profile, goals: r.goals || [], baseWeeks: weeks, state: { ...st, adjustments: {} } };
    for (let i = 0; i < 7; i++) { const date = C.addDays(T, i); const nDay = (C.planDays(weeks).find((d: any) => d.date === date)?.sessions || []).filter((x: any) => x.sport !== 'rest' && !x.skipped).length; for (const j of buildJobs(L, { date, dow: new Date(date + 'T12:00:00Z').getUTCDay(), hour: 23, minute: 59 }, prefsOf({}), -1) as any[]) { n++; if (j.key === 'morning' && nDay >= 2 && /^(?:Heute|Auf dem Plan): /.test(j.body) && !/ und /.test(j.body)) bad.push(`Push morning: Einheiten ohne „und“: ${j.body.slice(0, 100)}`); bad.push(...textIssues(j.body, { title: j.title, sex, maxTitle: 70 }).map(x => `Push ${j.key}: ${x} | ${j.body.slice(0, 80)}`)); } }
    expect(n, 'geprüfte Texte').toBeGreaterThan(15);
    expect([...new Set(bad)]).toEqual([]);
  });
});
describe('Beispiele aus dem Auftrag', () => {
  test('lange Titel und alte, schon gespeicherte Nachrichten', () => {
    expect(shortTitle('Schwimmen: Kraul lernen, Stufe 5: 100-m-Stücke Kraul · Beinschlag (1.250 m)')).toBe('Schwimmen: 100-m-Stücke Kraul, 1.250 m');
    expect(shortTitle('Lockerer Lauf 40 min')).toBe('Lockerer Lauf 40 min');
    // Auftrag 51 (Mitteilung vom 12.12.: „Lange Ausfahrt 75 min, Kadenz-Blöcken, Schwimmtest …“)
    expect(shortTitle('Lange Ausfahrt 75 min (Gravelbike), mit Kadenz-Blöcken')).toBe('Lange Ausfahrt 75 min mit Kadenz-Blöcken');
    const old = plainText('Korrigiert: neu bewertet mit deinen geänderten Werten. Die alte Bewertung gilt nicht mehr.\n\nSchwimmen (Di 01.12.): 42 min. 👍 150 m mit Pull Buoy am Stück (eigener Nachweis, kein Kraulnachweis ohne Hilfsmittel). 🔧 2 von 2 Intervallen zu hart. Im Ziel bringt es denselben Reiz bei weniger Müdigkeit.');
    expect(old).toMatch(/^Schwimmen/); expect(old).toContain('Neu: 150 m am Stück mit Pull Buoy.'); expect(textIssues(old)).toEqual([]);
  });
  test('Briefing: Sweet Spot einmal, Puls nur für den Teil, für den er gilt', () => {
    const ctx: any = { profile: { thresholds: { lthrRun: 170, lthrBike: 169 } } };
    expect(briefLabel(ctx, { sport: 'bike', title: 'Ausfahrt 55 min mit 15 min Sweet Spot (Gravelbike)', plannedMinutes: 55, zone: 'Zone 3' })).toMatch(/^Ausfahrt 55 min, davon 15 min Sweet Spot \(Puls \d+-\d+\)$/);
  });
  test('Eisen-Hinweis nach Geschlecht; „wird länger“ nie neben „so gut wie dein Bestwert“', () => {
    expect(ironWho({ sex: 'm' })).toBe('Ausdauersport und im Winter'); expect(ironWho({ sex: 'f', vegetarian: true })).toBe('Ausdauersport, Frauen, vegetarischer Ernährung und im Winter');
    const s: any = { day: { date: '2026-11-24', v: 100 }, best: { date: '2026-10-27', v: 100 }, prevBest: null, isNewBest: false, trend: 'up', n: 5, confirmed: 100 };
    expect(textIssues(storyText(s, { ...STORY_METRICS.crawl, today: '2026-11-29' }))).toEqual([]);
  });
  test('Anleitung: ein Fokus pro Teil, keine Erklärung doppelt', () => {
    const s: any = { id: 'x', sport: 'swim', ...W.build({ sport: 'swim', kind: 'swimlearn', ctx: { crawl100: 159, breast100: 169, pool: 25, gear: ['buoy', 'board'] }, steps: [{ part: 'warm', m: 200, zone: 1, mode: 'breast' }, { part: 'main', reps: 6, m: 25, zone: 1, mode: 'kick', restSec: 30, focus: 'Beine aus der Hüfte, Knie locker, Wasserlage ruhig halten', gear: ['board'] }, { part: 'main', reps: 4, m: 25, zone: 3, mode: 'crawl', restSec: 45, note: 'zügig, Technik sauber halten', focus: 'schnell, aber sauber' }, { part: 'cool', m: 100, zone: 1, mode: 'breast' }] } as any) };
    for (const l of s.description.split('\n')) expect((l.match(/Fokus:/g) || []).length).toBeLessThanOrEqual(1);
    expect(s.description).not.toContain('zügig, Technik sauber halten'); expect(s.description).not.toContain('Kraul-Beinschlag: Lockere'); void structureOf;
  });
});
/* Auftrag 48: neue Texte – Monatsrückblick (vieler Test-Personen), Schrittfrequenz in Intervallen, feste Texte der neuen Bildschirme */
describe('Auftrag 48: neue Texte', () => {
  const all = manyUsers();
  test('Monatsrückblick: Titel kurz, Kernaussage + Details ohne Fehler, jede Zahl mit Bedeutung', () => {
    const bad: string[] = []; let n = 0;
    for (const id of PICK) {
      const u = all.find(x => x.id === id)!; const r: any = simulate(u, MANY_TODAY); const T = C.addDays(MANY_TODAY, 21);
      const ctx: any = { today: T, now: Date.parse(T + 'T08:00:00Z'), state: r.state, baseWeeks: r.plan.weeks, planMeta: r.plan.meta || {}, profile: r.profile, goals: r.goals || [] };
      const m = monthlyReview(ctx, C.addDays(T.slice(0, 8) + '01', -1)); /* Vormonat */ if (!m) continue; n++;
      if (String(m.title).length > TITLE_MAX) bad.push(`${id}: Titel zu lang: ${m.title}`);
      bad.push(...textIssues(String(m.text), { title: String(m.title), sex: u.answers.sex }).map(x => `${id}: ${x} | ${String(m.text).slice(0, 120)}`));
      if (plainText(String(m.text), u.answers.sex) !== String(m.text).trim()) bad.push(`${id}: Quelle nicht sauber`);
      if (splitMsg(String(m.text)).lead.split(/(?<=[.!?])\s+/).length > 3) bad.push(`${id}: Kernaussage zu lang: ${splitMsg(String(m.text)).lead}`);
    }
    expect(n, 'Monatsrückblicke').toBeGreaterThan(5);
    expect(bad).toEqual([]);
  });
  test('Schrittfrequenz in Intervallen: Bewertung ohne Fehler', () => {
    for (const cad of [150, 172]) {
      const A = world('erfahren-md-marathon', '2026-10-21'); const D = '2026-10-20';
      const iv = [0, 1, 2, 3].map(k => ({ sec: 180, m: 600, pace: '5:00', hr: 160 + k * 2, cad, restSec: 90 }));
      A.state.customWorkouts[D] = [{ id: 'custom-' + D + '-x', sport: 'run', title: 'Extra', completed: true, source: 'manual', metrics: { intervals: iv }, metricsSrc: { intervals: 'manual' } }];
      const d = doneItems(A.ctx() as any, D, D).find((x: any) => x.sport === 'run')!;
      const R = intervalReview(A.ctx() as any, d); const t = [...R.good, ...R.better].join(' ');
      expect(t).toMatch(/Schrittfrequenz/);
      expect(textIssues(t)).toEqual([]);
    }
  });
  test('feste Texte der neuen Bildschirme', () => {
    for (const t of ['Dein Entwurf ist wieder da.', 'Ziel aus deinem Schwimmtest, gemessen aus den letzten 6 Wochen.', 'Weitere Werte', 'aus dem Plan', 'Tempo je Lage', 'Mehr: Titel, Uhrzeit, Entfernen', DE['err.badDate']])
      expect(textIssues(t), t).toEqual([]);
  });
  // Auftrag 51, Schritt 4: Watt-Messung (Ausrüstung, Vorschau, Fragebogen)
  test('Watt-Messung: alle Texte', () => {
    const keys = Object.keys(DE).filter(k => k.startsWith('gear.watt'));
    expect(keys.length).toBeGreaterThanOrEqual(14);
    const fill = (s: string) => s.replace('{n}', '3').replace('{kind}', DE['gear.watt.road']).replace('{mode}', DE['gear.wattExact']).replace('{a}', '62').replace('{b}', '66');
    for (const k of keys) expect(textIssues(fill(DE[k])), k).toEqual([]);
    for (const id of ['wattOut', 'wattIn']) {
      const q = BLOCKS.flatMap(b => b.questions).find(x => x.id === id)!;
      for (const s of [q.label, q.hint || '', ...(q.options || []).map(o => o[1])]) expect(textIssues(s), s).toEqual([]);
    }
    // keine internen Wörter, kein „geschätzt, ohne Wattmessung“ mehr doppelt neben „ungenau“
    expect(Object.values(DE).filter(v => /ohne Wattmessung\)/.test(v))).toEqual([]);
  });
});
test('Gegenprobe: der Prüfer findet die alten Texte', () => {
  expect(textIssues('150 m mit Pull Buoy am Stück (eigener Nachweis, kein Kraulnachweis ohne Hilfsmittel).').length).toBeGreaterThan(0);
  expect(textIssues('Heute: Lockerer Lauf 40 min. Puls für Lockerer Lauf 40 min: 138-151 bpm.', { title: 'Lockerer Lauf 40 min', card: true }).length).toBeGreaterThanOrEqual(2);
  expect(textIssues('häufig bei Ausdauersport, Frauen und im Winter', { sex: 'm' })).toEqual(['Hinweis für Frauen bei Männern']);
  // Auftrag 56: falscher Bezug (echter Coach-Text vom 25.10.)
  expect(textIssues('In den nächsten Tagen steht keine solche Einheit an, das ich ändern kann.')).toHaveLength(1);
  expect(textIssues('In den nächsten Tagen steht keine solche Einheit an, die ich ändern kann.')).toEqual([]);
  expect(textIssues('Heute steht nichts an, das ich ändern kann.')).toEqual([]);
  expect(textIssues('Am Di 100 m Kraul am Stück – so gut wie dein Bestwert (27.10.). Über die letzten Einheiten geht es nach oben.', { title: 'Kraul am Stück wird länger' })).toHaveLength(1);
});

/* Auftrag 49: alle Einheiten der Bibliothek (Pläne aller Test-Personen) und alle Test-Arten ohne Reste aus dem Zusammenbau:
   doppelte bzw. verschachtelte Klammern, Klammerhinweis wiederholt die Überschrift, abgehackte Sätze, „undefined“ */
describe('Auftrag 49: Anleitungen ohne Textreste', () => {
  test('alle Einheiten aller Test-Personen', async () => {
    const { applyOnboarding } = await import('../../shared/onboarding');
    const bad: string[] = []; let n = 0;
    for (const u of manyUsers()) {
      const r: any = applyOnboarding(u.answers, MANY_TODAY); if (!r.gen) continue;
      for (const d of C.planDays(r.gen.plan.weeks)) for (const s of d.sessions) {
        if (s.sport === 'rest') continue; n++;
        const x = structureOf(s, r.profile, MANY_TODAY);
        const lines: [string, string][] = [...(x ? x.parts.flatMap(p => p.lines.map((l: string) => [l, p.label] as [string, string])) : []), ...String(s.description || '').split('\n').map(l => [l, ''] as [string, string])];
        for (const [l, head] of lines) for (const i of textIssues(l, { head })) if (bad.length < 20) bad.push(`${u.id} ${s.title}: ${i}`);
      }
    }
    expect(n).toBeGreaterThan(3000);
    expect(bad).toEqual([]);
  }, 300000);
});

describe('Auftrag 50: Vorschläge AA bis AC', () => {
  test('Test aus der Uhr, Verlauf, Test fällig', () => {
    const texts = ['So habe ich deine Uhrdaten zugeordnet', 'Test A · Zeit 400 m: 7:52 min', 'Test B · Wie weit am Stück: 75 m', 'Test A · Ø Pace der 30 min: 5:00/km', 'Passt', 'Anpassen', 'Nicht übernehmen', 'Test-Werte übernommen.',
      'Verlauf: Schwimmtest 400/200 m', 'Zeit 400 m 7:52 min · Zeit 200 m 3:44 min', '18 s besser, 11 s besser', 'Lauftest fällig', 'Dein letzter Lauftest ist 11 Wochen her. Ein neuer Test hält deine Zonen aktuell.',
      'Dein letzter Schwimmtest ist 9 Wochen her. Ein neuer Test hält deine Zonen aktuell.'];
    for (const t of texts) expect(textIssues(t), t).toEqual([]);
  });
});
describe('Auftrag 50: Lage und Übung', () => {
  test('Namen, Erklärung „Lagen“, Abweichungen und Coach-Sätze', async () => {
    const I = await import('../../shared/intervals');
    const texts: string[] = [I.IM_HINT, ...I.IV_LAGEN.map(x => x[1]), ...I.IV_DRILLS.map(x => x[1])];
    for (const l of ['crawl', 'breast', 'back', 'fly', 'im']) for (const d of ['normal', 'tech', 'kick', 'arms'] as const) texts.push(I.artLabel(l, d), I.artLabel(l, d, ['buoy']));
    texts.push('Brust-Beine statt Kraul', 'Die 4 × 50 m Kraul hast du Brust-Beine statt Kraul geschwommen – zählt als Beinarbeit, nicht als Kraul.', 'Die 4 × 50 m Kraul hast du Rücken-Technik statt Kraul geschwommen – zählt nicht als Kraul.');
    for (const t of texts.filter(Boolean)) expect(textIssues(t), t).toEqual([]);
  });
});
describe('Auftrag 50: Uhr-Zuordnung', () => {
  test('Vorschau „So habe ich deine Uhrdaten zugeordnet“ (5.12. nachgebaut) und feste Texte', async () => {
    const { mapWatch } = await import('../../shared/watchmap');
    const { parseFit } = await import('../../shared/activity/fit');
    const { analyze } = await import('../../shared/activity/analyze');
    const { swimLapFit } = await import('../helpers/fit-encode');
    const plan: any = { sport: 'swim', spec: { sport: 'swim', kind: 'swimlearn', ctx: { css: 161, breast100: 169, pool: 25, gear: ['buoy'] }, steps: [{ part: 'warm', m: 200, zone: 1, mode: 'breast' }, { part: 'main', reps: 4, m: 25, zone: 1, mode: 'drill', restSec: 20 }, { part: 'main', reps: 4, m: 100, zone: 2, mode: 'crawl', restSec: 25 }, { part: 'main', reps: 4, m: 50, zone: 1, mode: 'kick', restSec: 20 }, { part: 'cool', m: 100, zone: 1, mode: 'breast' }] } };
    const a = analyze(parseFit(swimLapFit('2026-12-05T08:00:00Z', [{ m: 200, secPer25: 40, stroke: 2, rest: 30 }, { m: 25, secPer25: 40, stroke: 4, rest: 40 }, { m: 25, secPer25: 40, stroke: 4, rest: 40 }, { m: 100, secPer25: 40, rest: 30 }, { m: 50, secPer25: 40, rest: 12 }, { m: 50, secPer25: 40, rest: 30 }, { m: 100, secPer25: 40, rest: 30 }, { m: 100, secPer25: 45, stroke: 2 }])), { source: 'healthfit' });
    const r = mapWatch(plan, a, {});
    expect(r.ok).toBe(true);
    const texts = [...r.map!.lines.map(l => `${l.label} ${l.soll}: ${l.ist}${l.note ? ` (${l.note})` : ''}`), 'So habe ich deine Uhrdaten zugeordnet', 'Gesamt 1.000 von 1.050 m: zählt als wie geplant gemacht.', 'Uhrdaten neu zuordnen',
      'Deine Einträge im Ablauf werden ersetzt. Mit „Rückgängig“ kommen sie zurück.', 'Zuordnung nicht möglich (keine Pausen in der Aufzeichnung). Es bleibt alles, wie es ist.', 'Uhrdaten zugeordnet.', 'Zuordnung zurückgenommen.'];
    for (const t of texts) expect(textIssues(t), t).toEqual([]);
  });
});

// Auftrag 51: neue bzw. geänderte Texte aus der Prüfung der echten Coach-Nachrichten
describe('Auftrag 51: Coach-Texte', () => {
  test('Kartentitel wie in der App (eine Stelle für App und Prüfer)', () => {
    expect(cardTitle('Plan an die Trainingsregeln angepasst')).toBe('Plan angepasst');
    expect(cardTitle('Bewertung aktualisiert: Schwimmen: Kraul lernen, Stufe 5: 100-m-Stücke Kraul · zügige Bahnen (1.200 m)')).toBe('Bewertung: Schwimmen: 100-m-Stücke Kraul, 1.200 m');
    for (const t of ['Plan an die Trainingsregeln angepasst', 'Bewertung aktualisiert: Langer Lauf 70 min', 'Ampel ⚪', 'Schwimmen an dein Tempo angepasst', 'Etappenziel erreicht 🎉'])
      expect(textIssues('x', { title: cardTitle(t) }), t).toEqual([]);
  });
  test('Gegenprobe: der Prüfer findet die alten Texte aus den echten Daten', () => {
    const card = (title: string, text: string) => textIssues(splitMsg(text).lead, { title: cardTitle(title), card: true, maxTitle: TITLE_MAX + 11 });
    expect(card('Bewertung: Langer Lauf 70 min', 'Mo 23.11.: 70 min, 10 km, 7:02/km, Puls 149. Dauer passt: 70 von 70 min.').join()).toMatch(/70min steht/);
    expect(card('Bewertung: Lockerer Lauf 60 min mit Steigerungen', 'Mi 21.10.: 55 min. Dauer passt: 55 von 60 min.').join()).toMatch(/steht 2×/);
    expect(card('Etappenziel erreicht 🎉', 'Laufen: Etappenziel erreicht, Schwellen-Pace 5:29/km (Ziel war 5:29/km).').join()).toMatch(/Titel im Text wiederholt/);
    expect(card('Guten Morgen', 'Guten Morgen! Ampel unsicher – noch keine Morgenwerte.').join()).toMatch(/Titel im Text wiederholt/);
    expect(card('Schwimmen an dein Tempo angepasst', 'Dein Schwimmtempo: Brust etwa 3:00 min pro 100 m (vorher 3:10), ohne Pausen etwa 2:30 min pro 100 m.').join()).toMatch(/100m steht 2×/);
    // Auftrag 51: Pace-Einheit „/100 m“ und Zahlen im Namen der Einheit sind keine Wiederholung; echte Wiederholung bleibt ein Befund
    expect(card('Bewertung: Schwimmen 3 × 100 m + 4 × 100 m Kraul', 'So 22.11.: 50 min, 1250 m, Puls 133. 6 von 7 Intervallen im Ziel, z. B. 2:59/100 m.')).toEqual([]);
    expect(card('Bewertung: Schwimmen: 100-m-Stücke Kraul, 1.200 m', 'So 15.11.: 48 min, 1020 m. Neuer Bestwert: 150 m am Stück (vorher 100 m), Ziel 2:41/100 m.')).toEqual([]);
    expect(card('Bewertung: Schwimmen 3 × 100 m', 'So 22.11.: 100 m am Stück.').join()).toMatch(/100m steht 2×/);
    // die neuen Texte derselben Fälle ohne Befund
    expect(card('Bewertung: Langer Lauf 70 min', 'Mo 23.11.: 10 km, 7:02/km, Puls 149. Dauer genau wie geplant.')).toEqual([]);
    expect(card('Bewertung: Lockerer Lauf 60 min mit Steigerungen', 'Mi 21.10.: 55 min. Dauer passt (5 min kürzer als geplant).')).toEqual([]);
    expect(card('Etappenziel erreicht 🎉', 'Laufen: Schwellen-Pace 5:29/km. Nächstes Etappenziel: 5:19/km.')).toEqual([]);
    expect(card('Ampel ⚪', 'Guten Morgen! Ampel unsicher – noch keine Morgenwerte.')).toEqual([]);
  });
  test('Lage je Bahn (AD): Meldung und Hinweis ohne Befund', async () => {
    const src = (await import('node:fs')).readFileSync('web/src/views/ablaufui.ts', 'utf8');
    const hint = /data-wm-nolens>([^<]+)</.exec(src)![1];
    for (const t of [DE['conn.importedLengths'].replace('{l}', '1'), hint]) expect(textIssues(t), t).toEqual([]);
  });
  test('Schwimm-Tempo-Hinweis: alle Fälle ohne Befund', () => {
    const cases: [any, any][] = [[{}, { swimPace100: 157, swimMPerMin: 35.4 }], [{ swimMPerMin: 22.4, swimPaceCrawl: 170 }, { swimMPerMin: 22.4, swimPaceCrawl: 160 }],
      [{ swimMPerMin: 22.4 }, { swimMPerMin: 22.4, swimPacePull: 155 }], [{ swimPacePull: 155 }, { swimPacePull: 162 }], [{ swimPaceBreast: 190 }, { swimPaceBreast: 180, swimPace100: 150 }]];
    for (const [a, b] of cases) { const n = swimRateNotice(a, b, {}, '2026-12-05')!; expect(textIssues(n.text, { title: n.title, card: true }), n.text).toEqual([]); expect(splitMsg(n.text).more || '').toBe(''); }
  });
});

// Auftrag 51 (echte Chat-Fragen): „Heute (Sa 12.12., Woche 13 (Block 3, Woche 4), …):“ – Klammer in Klammer, Kopfzeile mit „:“ am Ende
// und „Was steht heute an?“ endete bei Schwimmen mit der Überschrift „Einschwimmen:“ (erste Zeile der Anleitung)
describe('Auftrag 51: Chat-Antwort zum Tag', () => {
  test('Kopfzeile ohne Klammer in Klammer, Antwort ohne Befund des Text-Prüfers', () => {
    let withBlock = 0;
    for (const id of ['jugend-langdistanz', 'vater-rad-lauf', 'laeuferin-hm', 'einsteiger-sprint', 'erfahren-md-marathon']) {
      const w: any = world(id); const ctx = w.ctx(); ctx.baseWeeks = ctx.baseWeeks.map((x: any) => ({ ...x, block: 3, blockWeek: 4 })); // Block wie im echten Plan
      for (const q of ['was genau soll ich heute machen', 'was genau soll ich morgen machen', 'Was steht heute an?', 'Was steht morgen an?']) {
        const a = plainText(String(converse(ctx, {} as any, q).reply.text || ''));
        if (/Woche im Block/.test(a)) withBlock++;
        expect(a, id + ': ' + q).not.toMatch(/\([^()]*\(/);
        expect(textIssues(a).filter(x => /Klammer|abgehackt/.test(x)), id + ': ' + q).toEqual([]);
      }
    }
    expect(withBlock).toBeGreaterThan(0);
  });
});

// Auftrag 52 (Teil 2): Karte „Plan auf … ausrichten“ (Titel, Grund, Vorschau-Zeilen, 3. Lauf, Hinweis ohne freien Tag) und Wochen-Schwerpunkte je Ziel
import { goalPlanOffer } from '../../shared/replan';
import { generatePlan, focusText } from '../../shared/plangen';
import { defaultProfile } from '../../shared/profile';
import { WHATS_NEW } from '../../shared/whatsnew';
describe('Auftrag 52: Ziel-Vorschlag und Wochen-Schwerpunkt', () => {
  const T0 = '2026-10-14';
  const base: any = { ...defaultProfile(), sex: 'm', weightKg: 72, birthYear: 2008, experienceYears: 11, weeklyHours: 15, sports: ['swim', 'bike', 'run', 'strength', 'football'],
    teamSport: { name: 'Fußball', trainingDays: [1], trainingMinutes: 90, gameDays: [5], gameMinutes: 90, seasonFrom: null, seasonTo: '2027-10-31' },
    thresholds: { ...defaultProfile().thresholds, thresholdPaceRunSec: 300, lthrRun: 172, ftp: 230, cssSec: 105 } };
  const slots = (strengthTue: boolean) => [{ dow: 2, sport: 'swim', role: 'swim' }, ...(strengthTue ? [{ dow: 2, sport: 'strength', role: 'full', min: [30, 30] }] : []),
    { dow: 3, sport: 'bike', role: 'key', min: [60, 90], restEvery: 2, pin: true }, { dow: 4, sport: 'run', role: 'easy', min: [40, 50], pin: true, qualityFrom: '2027-01-11' },
    { dow: 6, sport: 'swim', role: 'swim' }, { dow: 6, sport: 'bike', role: 'long' }, { dow: 0, sport: 'run', role: 'long', tempoFrom: '2027-01-11', pin: true }];
  const goals: any = [{ id: 'hm', type: 'run_half', name: 'Halbmarathon', date: '2027-02-07', priority: 'B', targetTimeSec: 6600 }, { id: 'im', type: 'tri_long', name: 'Ironman', date: '2027-08-01', priority: 'A' }];
  test('Karte: alle Texte ohne Befund, Titel kurz, Teamsport-Name statt „Fußball“ fest', () => {
    let seen3 = 0, seenHint = 0;
    for (const strengthTue of [false, true]) for (const team of ['Fußball', 'Handball']) {
      const p = { ...base, teamSport: { ...base.teamSport, name: team }, weekPattern: { slots: slots(strengthTue), targets: [], hoursByPhase: { base: [6.5, 8], build: [8, 9], specific: [8, 9] }, recoveryRest: [3, 0], longRunStep: 10 } };
      const o = goalPlanOffer(generatePlan({ profile: p, goals, today: T0, currentWeeklyHours: 12 }).plan, p, goals, T0, {})!;
      expect(o).not.toBeNull();
      const title = `Plan auf ${o.goalName} ausrichten`; expect(shortTitle(title)).toBe(title);
      const texts = [`Bisher: ${o.why.slice(0, 2).join(', ')}.`, ...o.variants.flatMap(v => [v.label, ...(v.extra ? [v.extra] : []), ...v.lines]), ...(o.hint3 ? [o.hint3] : [])];
      for (const x of texts) expect(textIssues(x), x).toEqual([]);
      for (const v of o.variants) if (v.extra) { seen3++; expect(v.extra).toContain(team); expect(v.extra).not.toContain(team === 'Fußball' ? 'Handball' : 'Fußball'); }
      if (o.hint3) { seenHint++; expect(o.hint3).toContain(team); }
    }
    expect(seen3).toBeGreaterThan(0); expect(seenHint).toBeGreaterThan(0);
  });
  // Schwerpunkt ist eine Unterzeile der Woche (kein Kartentitel), bisherige Texte bis 42 Zeichen
  test('Wochen-Schwerpunkt je Ziel und Phase ohne Befund und höchstens 50 Zeichen', () => {
    for (const t of ['run_5k', 'run_10k', 'run_half', 'run_marathon', 'tri_sprint', 'tri_olympic', 'tri_middle', 'tri_long', 'swim_goal', 'bike_event', 'duathlon'] as any[])
      for (const ph of ['base', 'build', 'specific', 'taper', 'race', 'recovery'] as any[]) {
        const f = focusText(ph, t); if (!f) continue;
        expect(textIssues(f), `${t}/${ph}: ${f}`).toEqual([]);
        expect(f.length, `${t}/${ph}: ${f}`).toBeLessThanOrEqual(50);
      }
  });  // Auftrag 52: „Neu in dieser Version“ und neue Beschriftungen im Scores-Fenster
  test('Neu in 3.43.0 und Scores-Fenster: ohne Befund', () => {
    const wn = WHATS_NEW.find(x => x.version === '3.43.0')!;
    expect(wn).toBeTruthy();
    for (const x of [...wn.items, DE['prog.gainsMore'], DE['prog.gains']]) expect(textIssues(x), x).toEqual([]);
  });
  test('Neu in 3.47.0 (Auftrag 57): ohne Befund', () => {
    const wn = WHATS_NEW.find(x => x.version === '3.47.0')!;
    expect(wn).toBeTruthy();
    for (const x of wn.items) expect(textIssues(x), x).toEqual([]);
  });
  test('Kraft-Grund bei verschobenen Gewichten (Auftrag 57): ohne Befund', () => {
    for (const x of ['Kraft: mehr Einheiten mit eingetragenen Übungen, Umfang und Abdeckung zählen jetzt mehr', 'Kraft: weniger Einheiten mit eingetragenen Übungen, Umfang und Abdeckung zählen jetzt weniger']) expect(textIssues(x), x).toEqual([]);
  });
});
describe('Auftrag 53: neue Texte', () => {
  test('Erklärung des Plans (je Zielart und Person): ohne Befund', () => {
    const bad: string[] = [];
    for (const [who, p] of Object.entries(GP)) for (const t of ['run_5k', 'run_half', 'run_marathon', 'tri_sprint', 'tri_olympic', 'tri_long', 'swim_goal', 'bike_event'] as any[]) {
      if (t === 'swim_goal' && !(p as any).sports.includes('swim')) continue;
      const g = generatePlan({ profile: p as any, goals: [gGoal(t, 16, 'A')], today: GT, currentWeeklyHours: Math.max(3, (p as any).weeklyHours - 2) });
      for (const line of [...g.summary, ...((g.plan.meta && g.plan.meta.explain) || [])]) for (const i of textIssues(line)) bad.push(`${who}/${t}: ${i}`);
    }
    expect([...new Set(bad)]).toEqual([]);
  }, 120000);
  // Fehlerart W5 (Veröffentlichung 3.44.0): die Kurzzeile einer Einheit fasst jede Serie zu einem Wort zusammen; zwei verschiedene
  // Technik-Serien hießen beide „2×50 m Technik-Übungen“ und standen doppelt nebeneinander (Browser-Prüfer, n28 am 18.12.).
  test('Kurzzeile jeder Einheit (alle Wochen, je Zielart und Person): kein Satzteil doppelt', () => {
    const bad: string[] = [];
    for (const [who, p] of Object.entries(GP)) for (const t of ['run_5k', 'run_half', 'run_marathon', 'tri_sprint', 'tri_olympic', 'tri_long', 'swim_goal', 'bike_event'] as any[]) {
      if (t === 'swim_goal' && !(p as any).sports.includes('swim')) continue;
      const g = generatePlan({ profile: p as any, goals: [gGoal(t, 16, 'A')], today: GT, currentWeeklyHours: Math.max(3, (p as any).weeklyHours - 2) });
      for (const w of g.plan.weeks) for (const d of w.days) for (const s of d.sessions as any[]) if (s.spec) for (const i of [...textIssues(W.shortPlan(s.spec)), ...lineRepeats(W.shortPlan(s.spec))]) bad.push(`${who}/${t}: ${i}`);
    }
    expect([...new Set(bad)].slice(0, 10)).toEqual([]);
  }, 180000);
  test('Kurzzeile: gleiche Serien direkt hintereinander werden zusammengezählt', () => {
    const d = (drill: string) => ({ part: 'main', reps: 2, m: 50, zone: 1, mode: 'drill', drill }) as any;
    const spec: any = { sport: 'swim', ctx: {}, steps: [{ part: 'warm', m: 200, zone: 1 }, d('catchup'), d('fingertip'), { part: 'main', reps: 3, m: 50, zone: 3, mode: 'crawl' }, d('count')] };
    expect(W.shortPlan(spec)).toBe('650 m · 4×50 m Technik-Übungen · 3×50 m Kraul zügig · 2×50 m Technik-Übungen');
  });
  test('Neu in 3.44.0: ohne Befund und ohne Fachwort', () => {
    const wn = WHATS_NEW.find(x => x.version === '3.44.0')!;
    expect(wn).toBeTruthy(); expect(wn.items.length).toBeLessThanOrEqual(4);
    for (const x of wn.items) { expect(textIssues(x), x).toEqual([]); expect(jargonIssues(x), x).toEqual([]); }
  });
  test('Ausgelassen-Zeile, freier Tag, Design-Schalter, Diagramm-Zeilen: ohne Befund', () => {
    const xs = [DE['heute.skippedLine'].replace('{t}', 'Kraft 30 min'), DE['heute.freeNow'], DE['heute.freeNowLine'],
      'Neues Design ausprobieren', 'Nur in der Test-Umgebung. Alt und neu jederzeit wechselbar.', 'Antippen zeigt Datum und Wert',
      'Gestiegen um 4 in 5 Wochen (gut)', 'Gesunken um 0,3 in 9 Tagen', 'Etwa gleich geblieben in 3 Wochen'];
    for (const x of xs) expect(textIssues(x), x).toEqual([]);
    expect(textIssues(DE['heute.freeNowLine'], { title: DE['heute.freeNow'], card: true })).toEqual([]);
  });
});
// Auftrag 53, Fehlerart W1: Fachwörter nur erklärt (shared/plainwords.ts) – so wie angezeigt: Coach-Texte (coachText: plainText + plainWords),
// Kartentitel, Einheiten-Titel (shortTitle), Anleitung (structureOf, plainWordsSeq wie structureHtml) und Mitteilungen
describe('Auftrag 53: Fachwörter erklärt (W1)', () => {
  const all = manyUsers();
  for (const id of PICK) test(`${id}: Coach, Titel, Anleitung, Mitteilungen`, () => {
    const u = all.find(x => x.id === id)!; const r: any = simulate(u, MANY_TODAY); const st = r.state; const sex = u.answers.sex; const bad: string[] = []; let n = 0;
    for (const m of Object.values(st.coachMsgs || {}) as any[]) {
      if (!m || m.from === 'user' || m.deleted) continue; n++;
      for (const x of jargonIssues(cardTitle(m.title || ''))) bad.push(`Titel ${m.id}: ${x} | ${cardTitle(m.title)}`);
      for (const x of jargonIssues(plainWords(plainText(m.text, sex)))) bad.push(`${m.id}: ${x}`);
    }
    const weeks = C.applyAdjustments(r.plan.weeks, st.adjustments || {});
    for (const d of C.planDays(weeks).slice(-21)) for (const s of d.sessions) if (s.sport !== 'rest') {
      n++; for (const x of jargonIssues(shortTitle(s.title))) bad.push(`Titel: ${x} | ${shortTitle(s.title)}`);
      const sx = structureOf(s, r.profile, MANY_TODAY); if (!sx) continue; const pw = plainWordsSeq();
      const shown = [...sx.parts.flatMap((p: any) => [pw(p.label), ...p.lines.map((l: string) => pw(l))]), ...(sx.drills || []).map((x: string) => pw(x)), pw(sx.how || ''), pw(sx.tip || ''), pw(sx.why || ''), pw(s.description || '')].join('\n');
      for (const x of jargonIssues(shown)) bad.push(`Anleitung ${shortTitle(s.title)}: ${x}`);
    }
    const L: any = { plan: {}, profile: r.profile, goals: r.goals || [], baseWeeks: weeks, state: { ...st, adjustments: {} } };
    for (let i = 0; i < 7; i++) { const date = C.addDays(MANY_TODAY, 21 + i); for (const j of buildJobs(L, { date, dow: new Date(date + 'T12:00:00Z').getUTCDay(), hour: 23, minute: 59 }, prefsOf({}), -1) as any[]) { n++; for (const x of jargonIssues(j.title + '\n' + j.body)) bad.push(`Mitteilung ${j.key}: ${x} | ${j.body.slice(0, 80)}`); } }
    expect(n).toBeGreaterThan(15);
    expect([...new Set(bad)].slice(0, 20)).toEqual([]);
  });
  test('Prüfer erkennt Fachwörter und lässt Erklärtes durch (Gegenprobe)', () => {
    expect(jargonIssues('CTL 51 · ATL 38 · TSB +13').length).toBe(3);
    // Auftrag 55: Rechengrößen auch in Klammern nicht (nur im Lexikon); die Anzeige-Hilfe lässt sie weg
    expect(jargonIssues('Fitness (CTL) 51, Müdigkeit (ATL) 38, Form (TSB) +13').length).toBe(3);
    expect(plainWords('Fitness (CTL) 51, Müdigkeit (ATL) 38, Form (TSB) +13, Belastung (CTL 40)')).toBe('Fitness 51, Müdigkeit 38, Form +13, Belastung (40)');
    expect(jargonIssues('Erholung (HFV) 46 ms')).toEqual([]);
    expect(jargonIssues('3×10 min Sweet Spot (Puls 150–155)').length).toBe(1);
    expect(jargonIssues('HFV (ms)').length).toBe(1); expect(jargonIssues('FTP (Watt)').length).toBe(1); expect(jargonIssues('Erholung (HFV, ms)')).toEqual([]);
    expect(jargonIssues(plainWords('3×10 min Sweet Spot (Puls 150–155)'))).toEqual([]);
    expect(plainWords('3×10 min Sweet Spot (Puls 150–155)')).toBe('3×10 min Sweet Spot (knapp unter der Schwelle, Puls 150–155)');
    expect(plainWords('Rad-Intervalle 3×10 min Sweet Spot', 'title')).toBe('Rad-Intervalle 3×10 min zügig');
    expect(shortTitle('Rad-Intervalle 1×6 min Over-Unders')).toBe('Rad-Intervalle 1×6 min Schwellen-Wechsel');
    const pw = plainWordsSeq(); expect(pw('Deine HFV liegt tief.')).toBe('Deine HFV (Erholungswert) liegt tief.'); expect(pw('HFV wieder normal.')).toBe('HFV wieder normal.');
  });
});

/* Auftrag 53, Punkt 6: neue Texte der Vorschläge (AH Morgenwerte, AL 4. Lauf, AM Jahresumfang, AN Grund beim Kürzen) im Text-Prüfer */
import { morningBriefing } from '../../shared/coach/engine';
import { checkTrainingRules } from '../../shared/trainingrules';
import { PEOPLE as GP, TODAY as GT, goal as gGoal } from '../helpers/goal-people';
describe('Auftrag 53: Texte der Vorschläge AH, AL, AM', () => {
  test('AH: Hinweis ohne Morgenwerte und stille Morgenkarte ohne Befund', () => {
    const plan = generatePlan({ profile: GP.erfahren, goals: [gGoal('run_10k', 12, 'A')], today: GT, currentWeeklyHours: 8 }).plan;
    const msgs: any = {}; const seen = new Set<string>();
    const first = C.planDays(plan.weeks)[0].date; // Plan beginnt mit der nächsten Woche
    for (let i = 0; i < 10; i++) {
      const date = C.addDays(first, i);
      const ctx: any = { today: date, now: Date.parse(date + 'T06:00:00Z'), baseWeeks: plan.weeks, planMeta: plan.meta || {}, profile: { ...GP.erfahren, name: 'Alex' }, goals: [],
        state: { sessions: {}, customWorkouts: {}, trend: [], illnessPeriods: [], weekNotes: {}, adjustments: {}, nutrition: {}, settings: {}, coachMsgs: msgs } };
      const m = morningBriefing(ctx, date, []); msgs[m.id] = m; seen.add(m.noValuesHint ? 'hint' : m.title);
      // zwei verschiedene Einheiten mit gleicher Dauer sind keine doppelte Zahl
      expect(textIssues(m.text, { title: cardTitle(m.title), card: true }).filter(x => !/^Zahl /.test(x)), `${date}: ${m.text}`).toEqual([]);
      expect(jargonIssues(plainText(m.text)), m.text).toEqual([]);
    }
    expect(seen.has('hint') || seen.has('Dein Tag'), [...seen].join(' / ')).toBe(true);
  });
  test('AL: Vorschlag 4. Lauf (Text der Variante) und AM: Meldung Jahresumfang ohne Befund', () => {
    const p = GP.jugend_fussball; const goals = [gGoal('run_half', 16, 'A')];
    const plan = generatePlan({ profile: p, goals, today: GT, currentWeeklyHours: Math.max(3, p.weeklyHours - 2) }).plan;
    const o = goalPlanOffer(plan, p, goals, GT, {});
    const v = o && o.variants.find(x => x.key === 'run4');
    expect(v, 'Vorschlag 4. Lauf erwartet').toBeTruthy();
    for (const t of [v!.label, v!.extra || '', ...v!.lines]) { expect(textIssues(t).filter(x => !/Zahl/.test(x)), t).toEqual([]); expect(jargonIssues(t), t).toEqual([]); }
    const am = checkTrainingRules(plan.weeks, p, { from: GT, today: GT, goals, prevWeekHours: 3 }).filter(i => i.rule === 'yearVolume');
    expect(am).toHaveLength(1);
    expect(textIssues(am[0].msg).filter(x => !/Zahl/.test(x)), am[0].msg).toEqual([]);
  }, 120000);
});

// Auftrag 55 (Design B neu): neue Texte auf Heute, Einheit, Baukasten und Design-Schalter
describe('Auftrag 55: neue Texte', () => {
  test('Heute (Etwas nicht okay?, Als Nächstes, Hinweise), Einheit (Details), Design-Schalter: ohne Befund und ohne Fachwort', () => {
    const xs = [DE['heute.notOk'], DE['heute.notOkSick'], DE['heute.notOkPain'], DE['heute.notOkValues'], DE['heute.next'], DE['heute.hintsN'].replace('{n}', '3'), DE['sess.details'], DE['sub.design'],
      'Eintragen', 'Erledigt', 'Geplant', 'Gemacht', 'Dauer', 'Dauer, ungefähr', 'Strecke', 'Strecke, ungefähr', 'Bereich', 'Bisher', 'B neu',
      'Nur in der Test-Umgebung.', 'Alle Bausteine ansehen', 'Alle Bausteine von „B neu“, hell und dunkel.',
      // Auftrag 55: Gründe der Ampel und Abschnitt anders als geplant
      '▲ +1 in 6 Wo.', '▼ −2 in 6 Wo.', 'gleich in 6 Wo.', 'Temperatur erhöht – wirst du krank?', 'nur 6,4 h geschlafen (du brauchst 7-9 h)', 'du fühlst dich sehr müde', 'Aufwärmen 10:30 statt 15 min'];
    for (const x of xs) { expect(textIssues(x), x).toEqual([]); expect(jargonIssues(x), x).toEqual([]); }
    for (const k of ['heute.notOk', 'heute.next', 'sess.details', 'sub.design']) expect(DE[k].length, k).toBeLessThanOrEqual(TITLE_MAX);
    // Erklärzeilen unter einem Titel wiederholen den Titel nicht
    for (const [t, l] of [['heute.imSick', 'heute.notOkSick'], ['heute.pain', 'heute.notOkPain'], ['heute.enterValues', 'heute.notOkValues']]) expect(textIssues(DE[l], { title: DE[t], card: true }), l).toEqual([]);
  });
});

describe('Auftrag 55: Titel ohne doppelte Dauer (withoutDur)', () => {
  test('nur die Gesamtdauer als eigenes Wort fällt weg', async () => {
    const { withoutDur } = await import('../../shared/texttidy');
    expect(withoutDur('Lockere Ausfahrt 40 min (Gravelbike)', 40)).toBe('Lockere Ausfahrt (Gravelbike)');
    expect(withoutDur('Langer Lauf 105 min', 105)).toBe('Langer Lauf');
    expect(withoutDur('Lauf 3×10 min zügig', 30)).toBe('Lauf 3×10 min zügig');
    expect(withoutDur('Rad 2×40 min Schwelle', 40)).toBe('Rad 2×40 min Schwelle');
    expect(withoutDur('Rad 2× 40 min Schwelle', 40)).toBe('Rad 2× 40 min Schwelle');
    expect(withoutDur('Lockere Ausfahrt 45 min', 40)).toBe('Lockere Ausfahrt 45 min');  // andere Zahl: bleibt
    expect(withoutDur('40 min', 40)).toBe('40 min');                                   // nichts übrig: bleibt
    expect(withoutDur('Schwimmen Technik', 40)).toBe('Schwimmen Technik');
    expect(withoutDur('Lockere Ausfahrt 40 min', null)).toBe('Lockere Ausfahrt 40 min');
  });
});

describe('Auftrag 56: neue Texte', () => {
  test('Coach-Rücknahme, Abbruch, unpassende Antwort, Lauf-Schwelle mit Grundlage', async () => {
    const { RETRACT_DONE } = await import('../../shared/coach/dialog');
    const { fresh, say } = await import('../helpers/dialog56');
    const { runSourceCheck } = await import('../../shared/prognosis');
    const texts: string[] = [RETRACT_DONE, 'Okay, abgebrochen. Dein Plan bleibt wie er war.', 'Okay, dann bleibt alles eingetragen.', 'Kein Problem – es ist nichts eingetragen. Dein Plan bleibt wie er war.',
      'Gut zu hören! Dann bleibt alles, wie es ist.', 'Schön zu hören! Dein Plan läuft normal weiter.', 'Das passt nicht zu meiner Frage. Tipp auf eine Antwort, schreib es anders oder „abbrechen“.',
      'Ich lasse die Frage offen – dein Plan bleibt wie er war. Schreib mir einfach, wenn du etwas ändern willst.', DE['chat.mistake']];
    // echte Antworten aus den Abläufen (Vorschau der Rücknahme mit Krankheitsphase und Schmerz-Notiz)
    const W = fresh(); say(W, 'Ich bin krank'); say(W, 'ja'); texts.push(say(W, 'war ein versehen').text);
    const W2 = fresh(); say(W2, 'Mein Knie tut weh'); say(W2, 'mittel'); say(W2, 'ja'); texts.push(say(W2, 'ich hab doch keine schmerzen').text);
    for (const basis of [{ testLast: { date: '2026-11-20', title: 'Lauftest' }, hardN: 2, hardLast: null }, { testLast: null, hardN: 3, hardLast: { date: '2026-12-15', title: 'Tempolauf', kind: 'effort' } }, { testLast: null, hardN: 1, hardLast: { date: '2026-12-15', title: 'Intervalle', kind: 'laps' } }, { testLast: null, hardN: 0, hardLast: null }]) {
      const c = runSourceCheck({ sports: ['run'], thresholds: {} } as any, { runThrSpeed: 1000 / 324, nRun: 6, runBasis: basis as any }, '2026-12-20');
      if (c) texts.push(c.text, c.test || '', c.reason || '');
    }
    for (const t of texts.filter(Boolean)) expect(textIssues(t), t).toEqual([]);
  });
  test('Trend-Blatt: „Was hilft“, Markierungen, Änderung, Leer-Hinweise', async () => {
    const { HELPS, chartMarks, sheetStats } = await import('../../shared/trendsheet');
    const texts: string[] = Object.values(HELPS).flat();
    for (const k of ['trend.helps', 'trend.values', 'trend.sheetEmpty', 'trend.sheetFew']) texts.push(String((DE as any)[k]).replace('{n}', '12'));
    for (const m of chartMarks({ activities: [{ date: '2026-10-01' }, { date: '2026-11-01' }], illness: [{ start: '2026-11-05', end: '2026-11-09' }] }, '2026-09-01', '2026-12-20')) texts.push(m.label);
    const pts = Array.from({ length: 56 }, (_, i) => ({ date: new Date(Date.UTC(2026, 9, 25 + i)).toISOString().slice(0, 10), v: i < 28 ? 52 : 49 }));
    for (const p of ['4w', '3m', '1y'] as const) { const s = sheetStats(pts, 'v', '2026-12-19', p, { unit: 'bpm' }); if (s.changeT) texts.push(s.changeT); }
    expect(texts.length).toBeGreaterThan(40);
    for (const t of texts.filter(Boolean)) expect(textIssues(t), t).toEqual([]);
  });
  test('Schwimmen je Lage: Blöcke, Hinweis, Coach-Bewertung', async () => {
    const { STROKES, STROKE_PARTS } = await import('../../shared/strokes');
    const texts: string[] = [DE['fd.crawlTotal'], DE['fd.crawlPaceTop'], ...STROKES.map(([, n]) => `+ ${n}`), ...STROKES.flatMap(([, n]) => STROKE_PARTS.map(p => `${n}: ${p.label}`))];
    const A = world('einsteiger-sprint', '2026-10-21'); const D = '2026-10-20';
    A.state.customWorkouts[D] = [{ id: 'custom-' + D + '-s', sport: 'swim', title: 'Extra', completed: true, source: 'manual',
      metrics: { min: '40', meters: '1200', crawlM: '800', pace100: '2:05', spl: '17', dps: '1,47', paceBreast: '2:40', breastM: '400', breastSpl: '9' }, metricsSrc: {} }];
    const d = doneItems(A.ctx() as any, D, D).find((x: any) => x.sport === 'swim')!;
    const { reviewItem } = await import('../../shared/coach/review');
    const R = reviewItem(A.ctx() as any, d);
    expect(R.good.join(' ')).toContain('Pace je Lage: Kraul 2:05, Brust 2:40 pro 100 m.');
    expect(R.good.join(' ')).toContain('Kraul: 17 Züge pro Bahn');
    texts.push(...R.good, ...R.better); // Gesamttext hat Überschriften („👍 Gut:“), geprüft werden die Punkte wie bei den anderen Bewertungen
    for (const t of texts.filter(Boolean)) expect(textIssues(t), t).toEqual([]);
  });
});

// Auftrag 57: neue Texte (Stand je Familie, locker statt Intervallen, Pause des Teams, Zähler, fehlende Angaben, Schwimm-Versuch)
describe('Auftrag 57: neue Texte', () => {
  test('Nächstes Mal, locker statt Intervallen, Pausen-Frage, Ersatz-Grund, Zähler, fehlende Angaben, Schwimm-Versuch', async () => {
    const { keyCheck } = await import('../../shared/familystand');
    const { easyLine, missingLine } = await import('../../shared/coach/review');
    const { breakFillWhy } = await import('../../shared/weekpattern');
    const { skipAsks } = await import('../../shared/skiprepeat');
    const thr = { runThrSec: 330, lthrRun: 172, lthrBike: 165, ftp: 220, css: 120 };
    const spec: any = { sport: 'run', kind: 'tempo', lib: { key: 'run.cruise', stage: 0 }, steps: [{ part: 'warm', min: 15, zone: 1 }, { part: 'main', reps: 2, min: 8, zone: 3, restMin: 2 }, { part: 'cool', min: 10, zone: 1 }] };
    const rows = (l: [number, string, number][]) => ({ completed: true, rpe: 6, metrics: { intervals: l.map(([min, pace, hr]) => ({ sec: min * 60, pace, hr })) }, metricsManual: { intervals: true } });
    const texts: string[] = [];
    for (const st of [rows([[8, '5:25', 160], [8, '5:27', 162]]), rows([[8, '5:25', 165], [8, '5:50', 170]]), rows([[8, '5:28', 170], [3, '6:10', 172]]), rows([[5.5, '5:22', 157], [5.5, '5:30', 159], [5.5, '5:29', 162]])]) {
      const k = keyCheck({ date: '2026-12-21', sport: 'run', spec, st }, thr); if (k && k.next) texts.push(k.next);
    }
    expect(texts.length).toBeGreaterThanOrEqual(2);
    for (const sp of ['run', 'bike', 'swim']) texts.push(easyLine(sp, true), easyLine(sp, false));
    texts.push(breakFillWhy('Winterpause'), missingLine(['was du trainiert hast (z. B. Beine oder Rumpf)', 'welche Übungen du gemacht hast', 'wie anstrengend es war (1–10)']), 'erledigt, aber locker (ohne Intervalle)', 'Fitness gesunken, weil du etwas weniger trainiert hast.');
    for (const [n, d, s, x] of [[6, 6, 0, 0], [6, 1, 2, 0], [6, 1, 2, 3], [0, 0, 0, 2]]) texts.push(C.weekCountText({ nPlanned: n, nDone: d, nSkipped: s, nExtra: x }));
    const p: any = { teamSport: { name: 'Fußball', trainingDays: [1], trainingMinutes: 90, gameDays: [5], gameMinutes: 90, season: [{ from: '01-01', to: '10-31' }], breaks: [{ from: '12-19', to: '01-31', label: 'Winterpause' }] } };
    const q = skipAsks({ sessions: {}, adjustments: {} }, [], p, '2026-12-22').find(x => x.kind === 'pause')!;
    texts.push(q.title, q.text, ...q.options.flatMap(o => [o.label, ...o.preview]));
    const sw = W.swimLearn({ gear: ['buoy', 'board'] } as any, { ladder: 'swim', n: 4, breast: true, probe: 150 } as any);
    texts.push(...sw.steps.map((x: any) => x.note).filter((n: any) => /Versuch/.test(n || '')));
    texts.push(...Object.values(C.WEEK_RULE_WHY)); // Gründe der Wochenanpassung nach den Plan-Regeln (Entscheidung 970)
    for (const t of texts.filter(Boolean)) expect(textIssues(t), t).toEqual([]);
  });
});

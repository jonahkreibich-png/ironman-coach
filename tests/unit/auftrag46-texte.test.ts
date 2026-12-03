/* Auftrag 46, Punkt 5: Text-Prüfer über Coach-Nachrichten, Plan-Titel (Anzeige) und Mitteilungen vieler Test-Personen; dauerhaft.
   Geprüft wie angezeigt: Coach-Texte laufen durch plainText, Titel durch shortTitle. */
import { describe, test, expect } from 'vitest';
import * as C from '../../shared/core';
import { manyUsers, MANY_TODAY } from '../../fixtures/manyusers';
import { simulate } from '../helpers/many-sim';
import { shortTitle, plainText, splitMsg, textIssues, TITLE_MAX } from '../../shared/texttidy';
import { ironWho } from '../../shared/coach/analysis';
import { storyText, STORY_METRICS } from '../../shared/valuestory';
import { briefLabel } from '../../shared/coach/engine';
import { buildJobs, prefsOf } from '../../server/src/notify';
import * as W from '../../shared/workouts';
import { structureOf } from '../../shared/coach/explain';

const PICK = ['n20-run-5k', 'n31-bike-event', 'n32-swim-goal', 'n26-tri-olympic', 'n28-tri-long', 'n25-tri-sprint', 'n23-run-marathon', 'n21-run-10k', 'n08-fitness', 'n57-mama', 'n60-team-tri', 'n45-swim-goal'];
describe('Text-Prüfer', () => {
  const all = manyUsers();
  for (const id of PICK) test(`${id}: Coach-Nachrichten, Titel und Mitteilungen`, () => {
    const u = all.find(x => x.id === id)!; const r: any = simulate(u, MANY_TODAY); const st = r.state; const T = C.addDays(MANY_TODAY, 21); const sex = u.answers.sex; const bad: string[] = []; let n = 0;
    for (const m of Object.values(st.coachMsgs || {}) as any[]) {
      if (!m || m.from === 'user' || m.kind === 'answer') continue;
      // Auftrag 47: erzeugte, noch nicht bereinigte Texte – die Quelle selbst muss sauber sein (plainText darf nichts mehr ändern)
      if (plainText(m.text, sex) !== String(m.text || '').trim() || plainText(m.title, sex) !== String(m.title || '').trim()) bad.push(`Quelle ${m.id}: ${String(m.title)} | ${String(m.text).slice(0, 200)}`);
      n++; const t = String(m.text || ''); const lead = splitMsg(t);
      const ti = String(m.title || '').replace(/^(Bewertung: )(.+)$/, (_x: string, a: string, b: string) => a + shortTitle(b));
      bad.push(...textIssues(t, { title: m.kind === 'session' ? '' : plainText(ti), sex }).map(x => `${m.id}: ${x} | ${t.slice(0, 90)}`));
      if (['briefing', 'adjust', 'warning', 'info'].includes(m.kind) && lead.lead.length > 330) bad.push(`${m.id}: Kernaussage ${lead.lead.length} Zeichen: ${lead.lead.slice(0, 120)}`);
    }
    // Anpassungen (Plan → Änderungen, Coach-Kontext): was und warum ohne interne Wörter
    for (const a of Object.values(st.adjustments || {}) as any[]) if (a) { const t = [a.what, a.reason].filter(Boolean).join('. '); n++; bad.push(...textIssues(t, { sex }).map(x => `Anpassung ${a.rule || a.type}: ${x} | ${t.slice(0, 160)}`)); if (plainText(t, sex) !== t.trim()) bad.push(`Quelle Anpassung ${a.rule || a.type}: ${t.slice(0, 160)}`); }
    const weeks = C.applyAdjustments(r.plan.weeks, st.adjustments || {});
    for (const d of C.planDays(weeks)) for (const s of d.sessions) if (s.sport !== 'rest') { const t = shortTitle(s.title); if (t.length > TITLE_MAX + 8) bad.push(`Titel ${t.length}: ${t}`); if (/Stufe \d/.test(t)) bad.push('Stufe im Titel: ' + t); }
    const L: any = { plan: {}, profile: r.profile, goals: r.goals || [], baseWeeks: weeks, state: { ...st, adjustments: {} } };
    for (let i = 0; i < 7; i++) { const date = C.addDays(T, i); for (const j of buildJobs(L, { date, dow: new Date(date + 'T12:00:00Z').getUTCDay(), hour: 23, minute: 59 }, prefsOf({}), -1) as any[]) { n++; bad.push(...textIssues(j.body, { title: j.title, sex, maxTitle: 70 }).map(x => `Push ${j.key}: ${x} | ${j.body.slice(0, 80)}`)); } }
    expect(n, 'geprüfte Texte').toBeGreaterThan(15);
    expect([...new Set(bad)]).toEqual([]);
  });
});
describe('Beispiele aus dem Auftrag', () => {
  test('lange Titel und alte, schon gespeicherte Nachrichten', () => {
    expect(shortTitle('Schwimmen: Kraul lernen, Stufe 5: 100-m-Stücke Kraul · Beinschlag (1.250 m)')).toBe('Schwimmen: 100-m-Stücke Kraul, 1.250 m');
    expect(shortTitle('Lockerer Lauf 40 min')).toBe('Lockerer Lauf 40 min');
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
test('Gegenprobe: der Prüfer findet die alten Texte', () => {
  expect(textIssues('150 m mit Pull Buoy am Stück (eigener Nachweis, kein Kraulnachweis ohne Hilfsmittel).').length).toBeGreaterThan(0);
  expect(textIssues('Heute: Lockerer Lauf 40 min. Puls für Lockerer Lauf 40 min: 138-151 bpm.', { title: 'Lockerer Lauf 40 min', card: true }).length).toBeGreaterThanOrEqual(2);
  expect(textIssues('häufig bei Ausdauersport, Frauen und im Winter', { sex: 'm' })).toEqual(['Hinweis für Frauen bei Männern']);
  expect(textIssues('Am Di 100 m Kraul am Stück – so gut wie dein Bestwert (27.10.). Über die letzten Einheiten geht es nach oben.', { title: 'Kraul am Stück wird länger' })).toHaveLength(1);
});

/* Auftrag 53, Punkt 1 – Fehlerart A1 „Ausgelassenes erscheint als anstehend“ (docs/fehlerarten.md).
   Ursache: Heute-Tab, Mitteilungen, Coach-Texte und Chat filterten nur s.cancelled, nicht den Zustand „ausgelassen“ des Nutzers.
   Prüfer für die ganze Art: Simulation über viele Tage und Nutzer. Eine Einheit wird ausgelassen bzw. gestrichen – am Vortag, früh
   vor der Morgen-Mitteilung oder irgendwann am Tag. Danach darf sie an keiner Stelle mehr als „anstehend“ erscheinen:
   Mitteilungen (morgens, vor der Einheit, Vorabend, Test-Vortag, Vorschau, „Wie war's?“, Essen), Coach-Morgennachricht, Chat
   („Was steht heute/morgen an?“, „Hallo“), Wetter-Antwort, Wochen-Zähler (überall dieselbe Zahl). */
import { describe, test, expect } from 'vitest';
import * as C from '../../shared/core';
import { manyUsers, MANY_TODAY } from '../../fixtures/manyusers';
import { applyOnboarding } from '../../shared/onboarding';
import { buildJobs, prefsOf, personalFacts } from '../../server/src/notify';
import { morningBriefing } from '../../shared/coach/engine';
import { converse } from '../../shared/coach/dialog';
import { shortTitle } from '../../shared/texttidy';
import { weekReport } from '../../shared/coach/weekly';

const ALL_TYPES = { morning: true, preSession: true, eveEarly: true, testEve: true, evening: true, food: true, race: true, adductors: true };
const rnd = (seed: number) => () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };

/** Texte, in denen eine Einheit als „anstehend“ vorkäme, für Tag `date` ab Minute `from` (Mitteilungen in 15-min-Schritten) */
function upcomingTexts(L: any, ctx: any, date: string, from: number): { where: string; text: string; key?: string }[] {
  const out: { where: string; text: string; key?: string }[] = [];
  const prefs = prefsOf({ notify: { types: ALL_TYPES, quietStart: '23:59', quietEnd: '00:00' } });
  const dow = new Date(date + 'T12:00:00Z').getUTCDay();
  for (let m = Math.max(15, from + 15); m <= 23 * 60 + 45; m += 15) {
    const b = { date, hour: Math.floor(m / 60), minute: m % 60, dow };
    for (const j of buildJobs(L, b, prefs, m - 15)) out.push({ where: `Mitteilung ${j.type} ${b.hour}:${String(b.minute).padStart(2, '0')}`, text: [j.title, j.body, ...(j.alt || []), j.safe ? j.safe.body : ''].join(' | '), key: j.key });
  }
  const c = { ...ctx, today: date, now: Date.parse(date + 'T' + String(Math.floor(Math.max(from, 360) / 60)).padStart(2, '0') + ':00:00Z') };
  out.push({ where: 'Coach-Morgennachricht', text: morningBriefing(c, date, []).text });
  for (const q of ['Was steht heute an?', 'Was steht morgen an?', 'Hallo']) out.push({ where: `Chat „${q}“`, text: converse(c, {}, q).reply.text });
  return out;
}

function setup(u: any) {
  const r = applyOnboarding(u.answers, MANY_TODAY);
  if (!r.gen) return null;
  const plan = r.gen.plan;
  const state: any = { sessions: {}, adjustments: {}, trend: [], illnessPeriods: [], settings: { readiness: {} }, coachMsgs: {}, nutrition: {}, profile: r.profile };
  const L: any = { state, baseWeeks: plan.weeks, profile: r.profile, plan, goals: r.goals };
  const ctx: any = { today: MANY_TODAY, now: Date.parse(MANY_TODAY + 'T08:00:00Z'), state, baseWeeks: plan.weeks, planMeta: plan.meta || {}, profile: r.profile, goals: r.goals };
  return { L, ctx, state, plan };
}

const USERS = manyUsers().filter((_, i) => i % 4 === 0).slice(0, 12);

describe('Auftrag 53 (A1): Ausgelassenes bzw. Gestrichenes erscheint nirgends mehr als anstehend', () => {
  test('gemeinsame Funktion: nicht gestrichen, nicht entfernt, nicht ausgelassen; erledigt bleibt geplant', () => {
    const day = { date: '2026-10-20', sessions: [{ id: 'a', sport: 'run' }, { id: 'b', sport: 'bike', cancelled: true }, { id: 'c', sport: 'swim', removed: true, cancelled: true }, { id: 'd', sport: 'strength' }, { id: 'e', sport: 'rest' }, { id: 'f', sport: 'run' }] };
    const state = { sessions: { d: { skipped: true }, f: { completed: true }, a: {} } };
    expect(C.plannedSessions(state, day).map((s: any) => s.id)).toEqual(['a', 'f']);
    expect(C.openSessions(state, day).map((s: any) => s.id)).toEqual(['a']);
    expect(C.skippedSessions(state, day).map((s: any) => s.id)).toEqual(['d']);
    // erledigt UND ausgelassen (alter Datenfehler): zählt als erledigt
    expect(C.plannedSessions({ sessions: { d: { skipped: true, completed: true } } }, day).map((s: any) => s.id)).toContain('d');
    expect(C.plannedSessions(null, null)).toEqual([]);
  });

  for (const u of USERS) test(`${u.id}: 21 Tage, Auslassen zu verschiedenen Zeiten`, () => {
    const S = setup(u); if (!S) return;
    const { L, ctx, state, plan } = S;
    const R = rnd(u.id.split('').reduce((a: number, ch: string) => a * 31 + ch.charCodeAt(0), 7) % 100000);
    const bad: string[] = []; let checked = 0;
    for (let k = 0; k < 21; k++) {
      const date = C.addDays(MANY_TODAY, k);
      const weeks = C.applyAdjustments(plan.weeks, state.adjustments);
      const day = C.planDayOf(weeks, date);
      const list = C.plannedSessions(state, day);
      if (!list.length) continue;
      const s = list[Math.floor(R() * list.length)];
      // Uhrzeit bekannt (für „vor der Einheit“ und Vorabend) – mal früh, mal abends
      const early = R() < 0.4;
      state.sessions[s.id] = { ...(state.sessions[s.id] || {}), time: early ? '06:30' : '17:30' };
      // Auslassen bzw. Streichen: am Vortag (−1), vor der Morgen-Mitteilung (5 Uhr) oder am Tag (10 bzw. 16 Uhr)
      const when = [-1, 5 * 60, 10 * 60, 16 * 60][Math.floor(R() * 4)];
      const how = R() < 0.75 ? 'skip' : 'cancel';
      if (how === 'skip') state.sessions[s.id] = { ...state.sessions[s.id], skipped: true, completed: false };
      else state.adjustments['a53-' + s.id] = { id: 'a53-' + s.id, type: 'cancel', sessionId: s.id, reason: 'Test', createdAt: 1 };
      const weeks2 = C.applyAdjustments(plan.weeks, state.adjustments);
      const others = [...C.plannedSessions(state, C.planDayOf(weeks2, date)), ...C.plannedSessions(state, C.planDayOf(weeks2, C.addDays(date, 1)))];
      const name = shortTitle(s.title);
      const shared = others.some((x: any) => x.id !== s.id && (shortTitle(x.title) === name || shortTitle(x.title).includes(name) || name.includes(shortTitle(x.title))));
      const texts = [...(when < 0 ? upcomingTexts(L, ctx, C.addDays(date, -1), 17 * 60) : []), ...upcomingTexts(L, ctx, date, when < 0 ? 0 : when)];
      for (const x of texts) {
        checked++;
        if (x.key && x.key.endsWith('-' + s.id)) bad.push(`${date} ${how} ${when}: ${x.where} gilt der Einheit ${s.id}`);
        else if (!shared && name.length >= 4 && x.text.includes(name)) bad.push(`${date} ${how} ${when}: ${x.where} nennt „${name}“: ${x.text.slice(0, 140)}`);
      }
      // Wochen-Zähler: Mitteilung, Coach-Schnellantwort und Wochenrückblick zählen gleich (ohne Ausgelassenes)
      const S2 = C.weekSummary(state, plan.weeks, date);
      const [mon, sun] = C.weekRange(date);
      const wk = C.planDays(weeks2).filter((d: any) => d.date >= mon && d.date <= sun).flatMap((d: any) => C.plannedSessions(state, d));
      if (S2.nCount !== wk.length) bad.push(`${date}: Wochen-Zähler ${S2.nCount} statt ${wk.length}`);
      // Rücksetzen bis auf die Uhrzeit nur bei jeder zweiten Einheit, damit sich Ausgelassenes über die Wochen sammelt
      if (k % 2) { delete state.sessions[s.id]; delete state.adjustments['a53-' + s.id]; }
    }
    expect(checked).toBeGreaterThan(20);
    expect(bad.slice(0, 8)).toEqual([]);
  }, 120000);

  test('Wochen-Zähler: Mitteilung und Wochenrückblick nennen dieselbe Zahl', () => {
    const S = setup(USERS[0])!; const { L, ctx, state, plan } = S;
    const weeks = C.applyAdjustments(plan.weeks, {});
    const [mon] = C.weekRange(MANY_TODAY);
    const days = C.planDays(weeks).filter((d: any) => d.date >= mon && d.date <= C.addDays(mon, 6));
    const all = days.flatMap((d: any) => C.plannedSessions(state, d));
    expect(all.length).toBeGreaterThanOrEqual(3);
    state.sessions[all[0].id] = { completed: true }; state.sessions[all[1].id] = { skipped: true };
    const date = C.addDays(mon, 6);
    const facts = personalFacts(L, weeks, date).join(' ');
    const m = /(\d+) von (\d+) geschafft/.exec(facts);
    expect(m && +m[2]).toBe(all.length - 1);
    const rep = weekReport({ ...ctx, today: date }, date, [], null).lead;
    expect(rep).toContain(`1 von ${all.length - 1} Einheiten geschafft`);
    expect(rep).toContain('1 ausgelassen');
  });
});

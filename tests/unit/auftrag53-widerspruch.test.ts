/* Auftrag 53, Punkt 4 – Fehlerart W2 „Widerspruch zwischen Bildschirmen“ (docs/fehlerarten.md).
   Dieselbe Woche wird an drei Stellen gezählt: Plan-Kopf „1/8“ (shared/plan-summary26.ts), Coach-Wochenrückblick, Chat und Mitteilungen
   („3 von 4 geschafft“, core.weekSummary) und die Liste im Heute-Tab bzw. Coach (core.plannedSessions). Für viele Nutzer und zufällige
   Zustände (erledigt, ausgelassen, gestrichen, Extra-Einheit) müssen alle drei dasselbe sagen. */
import { describe, test, expect } from 'vitest';
import * as C from '../../shared/core';
import { manyUsers, MANY_TODAY } from '../../fixtures/manyusers';
import { applyOnboarding } from '../../shared/onboarding';
import { weekSummary as planWeek } from '../../shared/plan-summary26';

const rnd = (seed: number) => () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };

describe('Auftrag 53: Wochen-Zähler überall gleich (W2)', () => {
  test('Plan-Kopf, Wochenrückblick und Tagesliste zählen gleich', () => {
    const bad: string[] = []; let n = 0;
    for (const u of manyUsers().slice(0, 40)) {
      const r = applyOnboarding(u.answers, MANY_TODAY); if (!r.gen) continue;
      const base = r.gen.plan.weeks; const R = rnd(u.id.length * 7919 + n);
      for (const off of [0, 3, 6, 9]) {
        const date = C.addDays(MANY_TODAY, off); n++;
        const state: any = { sessions: {}, adjustments: {}, trend: [], illnessPeriods: [], settings: {}, customWorkouts: {} };
        const weeks = C.applyAdjustments(base, {});
        const [mon, sun] = [C.addDays(date, -((new Date(date + 'T12:00:00Z').getUTCDay() + 6) % 7)), ''];
        const days = C.planDays(weeks).filter((d: any) => d.date >= mon && d.date <= C.addDays(mon, 6));
        for (const d of days) for (const s of d.sessions) if (s.sport !== 'rest' && d.date <= date) {
          const x = R(); if (x < 0.5) state.sessions[s.id] = { completed: true }; else if (x < 0.75) state.sessions[s.id] = { skipped: true };
          else if (x < 0.8) state.adjustments['x-' + s.id] = { id: 'x-' + s.id, type: 'cancel', sessionId: s.id, date: d.date, createdAt: 1 };
        }
        if (R() < 0.4) state.customWorkouts[mon] = [{ id: 'cw-' + mon, sport: 'run', title: 'Extra-Lauf', plannedMinutes: 30, completed: true, minutes: 30 }];
        void sun;
        const S = C.weekSummary(state, base, date);
        const wk = C.applyAdjustments(base, state.adjustments).find((w: any) => w.days.some((d: any) => d.date === date));
        const P = planWeek(wk, state);
        const planOnly = P.active.filter((x: any) => x.source === 'planned');
        const list = C.planDays(C.applyAdjustments(base, state.adjustments)).filter((d: any) => d.date >= mon && d.date <= C.addDays(mon, 6)).flatMap((d: any) => C.plannedSessions(state, d));
        const tag = `${u.id} ${date}`;
        if (S.nCount !== planOnly.length) bad.push(`${tag}: Rückblick zählt ${S.nCount} Einheiten, Plan-Kopf ${planOnly.length}`);
        if (S.nCount !== list.length) bad.push(`${tag}: Rückblick zählt ${S.nCount}, Tagesliste ${list.length}`);
        if (S.nDone !== planOnly.filter((x: any) => x.completed).length) bad.push(`${tag}: erledigt ${S.nDone} im Rückblick, ${planOnly.filter((x: any) => x.completed).length} im Plan-Kopf`);
        if (P.total !== planOnly.length + P.active.filter((x: any) => x.source === 'custom').length) bad.push(`${tag}: Plan-Kopf rechnet Extra-Einheiten anders`);
      }
    }
    expect(n).toBeGreaterThan(60);
    expect(bad.slice(0, 15)).toEqual([]);
  });
});

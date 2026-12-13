/* Auftrag 52 (Nachtrag 1 und 3): jede Regel aus shared/trainingknowledge.ts mit Prüfer, „gilt nur, wenn“ und Passt-zum-Nutzer-Prüfer.
   Über dieselben Testnutzer wie die Ziel-Abdeckung (tests/helpers/goal-people.ts): je Regel mit Prüfer der Anteil der Pläne ohne Fund
   (nur Pläne, für die die Regel gilt), Liste im Log „REGELN“. Untergrenzen je Prüfer dürfen nicht sinken.
   Passt zum Nutzer: gilt eine Regel nach „gilt nur, wenn“ nicht, darf ihre Spur nicht im Plan stehen (z. B. kein Koppellauf vor einem Laufziel). */
import { describe, expect, test } from 'vitest';
import { KNOWLEDGE, appliesTo, whenText, type WhoCtx } from '../../shared/trainingknowledge';
import { checkTrainingRules, TRULE_LABEL, type TRuleId } from '../../shared/trainingrules';
import { COVER_RULES } from '../../shared/goalcover';
import { mainGoal } from '../../shared/goals';
import { simulate, TODAY, type Res } from '../helpers/goal-people';

const ageOf = (p: any) => p.birthYear ? +TODAY.slice(0, 4) - p.birthYear : null;
const whoOf = (r: Res, goalType?: string | null): WhoCtx => {
  const g = r.goals.find(x => x.priority !== 'C' && x.date! >= TODAY);
  const a = r.goals.find(x => x.priority === 'A');
  return { goalType: goalType ?? (g ? g.type : null), season: a ? a.type : null, priority: g ? g.priority : null, age: ageOf(r.p), sex: r.p.sex, sports: r.p.sports, team: !!r.p.teamSport };
};

describe('Auftrag 52: Regeln mit Prüfer, „gilt nur, wenn“, passt zum Nutzer', () => {
  let res: Res[] = [];
  test('Pläne der Testnutzer', () => { res = simulate(); expect(res.length).toBeGreaterThan(60); });

  test('jede Regel: Bedingung maschinenlesbar, Prüfer bekannt', () => {
    const ids = new Set(Object.keys(TRULE_LABEL)); const covers = new Set(Object.keys(COVER_RULES));
    for (const k of KNOWLEDGE) {
      if (k.check) expect(ids.has(k.check), `${k.id}: Prüfer ${k.check}`).toBe(true);
      if (k.cover) expect(covers.has(k.cover), `${k.id}: Ziel-Abdeckung ${k.cover}`).toBe(true);
      if (k.when) for (const g of [...(k.when.goal || []), ...(k.when.season || []), ...(k.when.notGoal || [])]) expect(g, k.id).toMatch(/^(run_|tri_|swim_goal|bike_event|duathlon|fitness)$/);
      expect(whenText(k.when).length).toBeGreaterThan(0);
    }
    // die neuen Regeln aus Auftrag 52 haben alle einen Prüfer oder sagen ehrlich, wo er fehlt
    for (const id of ['goal-priority', 'goal-focus', 'brick', 'long-share', 'race-pace', 'taper']) expect(!!(KNOWLEDGE.find(k => k.id === id)!.check || KNOWLEDGE.find(k => k.id === id)!.cover), id).toBe(true);
  });

  test('Anteil bestanden je Regel mit Prüfer (Liste im Log), Untergrenzen', () => {
    const rows: string[] = []; const rate: Record<string, number> = {};
    for (const k of KNOWLEDGE) {
      if (!k.check && !k.cover) { rows.push(`${k.title} | Prüfer: nein | – | gilt: ${whenText(k.when)}`); continue; }
      const appl = res.filter(r => appliesTo(k, whoOf(r)));
      let bad = 0; const ex: string[] = [];
      for (const r of appl) {
        const g = mainGoal(r.goals, TODAY);
        const tr = k.check ? checkTrainingRules(r.plan, r.p, { goals: r.goals, today: TODAY, from: TODAY, goalType: (g || {} as any).type || null }).filter(i => i.rule === k.check as TRuleId) : [];
        const cv = k.cover ? r.issues.filter(i => i.rule === k.cover) : [];
        if (tr.length || cv.length) { bad++; if (ex.length < 2) ex.push(`${r.who}/${r.goal}/${r.prio}: ${(tr[0] || cv[0]).msg}`); }
      }
      const pct = appl.length ? Math.round((1 - bad / appl.length) * 100) : 100; rate[k.id] = pct;
      rows.push(`${k.title} | Prüfer: ja (${[k.check, k.cover].filter(Boolean).join(', ')}) | ${pct} % bestanden (${appl.length - bad}/${appl.length}) | gilt: ${whenText(k.when)}${ex.length ? ' | Fehler z. B. ' + ex.join(' ; ') : ''}`);
    }
    // eslint-disable-next-line no-console
    console.log('REGELN\n' + rows.join('\n'));
    // Untergrenzen (Stand Auftrag 52): alles ab 97 % bleibt; darunter die gemessenen Werte – sie dürfen nicht sinken
    // Langer Lauf: 59 % – mit 3 Läufen pro Woche vor Halbmarathon/Marathon nicht einzuhalten (siehe ERGEBNIS, Vorschlag 4. Lauf)
    const FLOOR: Record<string, number> = { 'long-share': 59, 'goal-quality': 97, brick: 95 };
    for (const [id, pct] of Object.entries(rate)) expect(pct, id).toBeGreaterThanOrEqual(FLOOR[id] ?? 95);
  });

  test('passt zum Nutzer: Regeln, die nicht gelten, hinterlassen keine Spur im Plan (je Woche nach dem Ziel des Zyklus)', () => {
    const fails: string[] = []; let checked = 0;
    for (const r of res) for (const w of r.plan) {
      if (w.startDate < TODAY) continue;
      const who = whoOf(r, w.cycleGoalType || null);
      for (const k of KNOWLEDGE.filter(x => x.trace && x.when)) {
        if (appliesTo(k, who)) continue; checked++;
        for (const d of w.days || []) for (const s of d.sessions || []) {
          if (!s || s.cancelled) continue;
          const hit = (k.trace!.title && new RegExp(k.trace!.title).test(s.title || '')) || (k.trace!.kind && s.spec && s.spec.kind === k.trace!.kind);
          if (hit) fails.push(`${r.who}/${r.goal}/${r.prio} Woche ${w.weekNumber} (${w.cycleGoalType}): „${s.title}“ obwohl ${k.title} nur gilt bei ${whenText(k.when)}`);
        }
      }
    }
    if (fails.length) console.log('PASST NICHT\n' + fails.slice(0, 20).join('\n'));
    expect(checked).toBeGreaterThan(100);
    expect(fails).toEqual([]);
  });

  test('Gegenprobe: der Passt-Prüfer findet einen Koppellauf vor einem reinen Laufziel', () => {
    const k = KNOWLEDGE.find(x => x.id === 'brick')!;
    expect(appliesTo(k, { goalType: 'run_half', season: 'tri_long' })).toBe(false);
    expect(appliesTo(k, { goalType: 'run_half', season: 'run_marathon' })).toBe(false);
    expect(appliesTo(k, { goalType: 'tri_olympic' })).toBe(true);
    expect(appliesTo(k, { goalType: 'bike_event', season: 'tri_long' })).toBe(true);
    expect(new RegExp(k.trace!.title!).test('Koppellauf 15 min')).toBe(true);
    expect(appliesTo(KNOWLEDGE.find(x => x.id === 'teen-hours')!, { age: 18 })).toBe(false);
    expect(appliesTo(KNOWLEDGE.find(x => x.id === 'weight-loss')!, { age: 16 })).toBe(false);
  });
});

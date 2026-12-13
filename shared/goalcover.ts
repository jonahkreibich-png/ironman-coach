/* Auftrag 52: Ziel-Abdeckungs-Prüfer. Passt der Plan zum nächsten A/B-Ziel? Je Woche und Phase:
   - Schlüsseleinheit der Zielsportart in jeder normalen Aufbau- und wettkampfnahen Woche (Laufziel: Lauf-Qualität, Rad-Event: Rad-Qualität,
     Schwimmziel: Schwimm-Qualität, Triathlon: Qualität in einer Disziplin, wettkampfnah alle 3 Wochen ein Koppellauf),
   - Vorrang: über Aufbau und wettkampfnahe Phase hat die Zielsportart mindestens so viele Schlüsseleinheiten wie jede andere Sportart,
   - Wochen-Schwerpunkt passt zum Ziel (kein „Koppeltraining“ vor einem Laufziel),
   - Tapering so lang wie für Distanz und Priorität vorgesehen (shared/periodize.ts taperWeeksFor),
   - langer Lauf höchstens 40 % des Wochen-Laufumfangs (ab 3 Läufen; mit 2 Läufen sagt der Plan ehrlich, dass ein Lauf fehlt),
   - Wettkampftempo-Stücke mit dem Tempo der Zieldistanz (VDOT).
   Er ändert nichts. Er läuft in der Simulation vieler Testnutzer (tests/unit/auftrag52-zielabdeckung.test.ts, im vollen Pflichtlauf)
   und liefert die Begründung für den Vorschlag „Plan auf dein Ziel ausrichten“. Bausteine aus shared/trainingrules.ts. */
import type { Goal, GoalType } from './goals';
import { GOALS } from './goals';
import { live, isBrick, isLongS, longShareOf } from './trainingrules';
import { isHardSession } from './intensity';
import { isTestS } from './planrules';
import { taperWeeksFor } from './periodize';
import { GOAL_NAMES } from './onboarding';
import * as W from './workouts';

export type CoverRule = 'goalKey' | 'goalPriority' | 'brick' | 'focusGoal' | 'taperLen' | 'longShare' | 'racePace';
export interface CoverIssue { rule: CoverRule; week?: number; date?: string; phase?: string; goalType?: GoalType; msg: string }
export const COVER_RULES: Record<CoverRule, string> = {
  goalKey: 'Schlüsseleinheit der Zielsportart in jeder normalen Aufbau- und Wettkampfwoche',
  goalPriority: 'Zielsportart hat Vorrang (mindestens so viele Schlüsseleinheiten wie jede andere Sportart)',
  brick: 'Triathlon wettkampfnah: Koppellauf in der wettkampfnahen Phase',
  focusGoal: 'Wochen-Schwerpunkt passt zum Ziel',
  taperLen: 'Tapering nach Distanz und Priorität',
  longShare: 'Langer Lauf höchstens 40 % des Wochen-Laufumfangs',
  racePace: 'Wettkampftempo aus der Zieldistanz (VDOT)'
};

const sportOfGoal = (t: GoalType): 'run' | 'bike' | 'swim' | 'tri' | null => /^run_/.test(t) ? 'run' : t === 'bike_event' ? 'bike' : t === 'swim_goal' ? 'swim' : GOALS[t] && (GOALS[t].group === 'tri' || t === 'duathlon' || t === 'aquathlon') ? 'tri' : null;
/* Schlüsseleinheit: harte Einheit (auch Test, außer Kraul-Check), kein Wettkampf, kein Spiel */
export const isKey = (s: any) => !!s && !s.race && s.sport !== 'football' && s.sport !== 'strength' && !isBrick(s) && ((isHardSession(s) && !(isTestS(s) && /Kraul-Check/.test(s.title || ''))) || swimQ(s));
/* Schwimm-Qualität: harte Sets oder eine Qualitätsform der Bibliothek (Lernende: kurze schnelle Stücke zählen nur halb als hart, sind aber
   ihre Qualität) */
export const swimQ = (s: any) => s.sport === 'swim' && !!s.spec && !!s.spec.lib && /^swim\.(fast|css|threshold|pyramid|descend|broken|racestart|sprint)/.test(s.spec.lib.key || '');
/* im Aufbau zählt ein Tempowechsel- oder Progressionslauf als Lauf-Qualität (ab 60 und unter 18 statt VO2max, alle 2-3 Wochen) */
const lightRunQ = (w: any) => (w.days || []).some((d: any) => live(d).some((s: any) => s.sport === 'run' && s.spec && /^(fartlek|progression)$/.test(s.spec.kind || '')));
const minOf = (s: any) => (s && s.plannedMinutes) || 0;
const normal = (w: any) => !w.isRecoveryWeek && !w.entry && !w.partial && !w.returnWeek && !w.reduced && (w.phase === 'build' || w.phase === 'specific');

export function checkGoalCoverage(weeks: any[], goals: Goal[], o: { from?: string | null } = {}): CoverIssue[] {
  const out: CoverIssue[] = [];
  const ws = (weeks || []).filter((w: any) => !o.from || w.startDate >= o.from);
  const add = (rule: CoverRule, w: any, msg: string, date?: string) => out.push({ rule, week: w && w.weekNumber, phase: w && w.phase, goalType: w && w.cycleGoalType, msg, ...(date ? { date } : {}) });
  const keysOf = (w: any) => (w.days || []).flatMap((d: any) => live(d).filter(isKey).map((s: any) => ({ s, d })));
  // je Zyklus-Ziel: Schlüsseleinheiten je Sportart über Aufbau und wettkampfnahe Phase
  const perCycle: Record<string, Record<string, number>> = {};
  const bricks: Record<string, { n: number; b: number; w: any }> = {};
  for (const w of ws) {
    const t: GoalType | undefined = w.cycleGoalType; if (!t || t === 'fitness') continue;
    const gs = sportOfGoal(t); const keys = keysOf(w);
    // Schwerpunkt-Text
    if (gs !== 'tri' && /Koppel/i.test(w.focus || '')) add('focusGoal', w, `Woche ${w.weekNumber}: Schwerpunkt „${w.focus}“ passt nicht zum Ziel ${GOAL_NAMES[t] || t}.`);
    if (!normal(w)) { continue; }
    const cyc = (perCycle[t] = perCycle[t] || {});
    // Vorrang: andere Sportarten zählen nur mit harten Einheiten (kurze schnelle Schwimm-Stücke sind kein Wettbewerb um die harten Tage)
    keys.forEach(({ s }: any) => { if (s.sport === gs || !swimQ(s) || isHardSession(s)) cyc[s.sport] = (cyc[s.sport] || 0) + 1; });
    if (gs === 'run' && w.phase === 'build' && !keys.some(({ s }: any) => s.sport === 'run') && lightRunQ(w)) cyc.run = (cyc.run || 0) + 1;
    if (gs === 'tri') {
      if (!keys.some(({ s }: any) => s.sport === 'run' || s.sport === 'bike' || s.sport === 'swim')) add('goalKey', w, `Woche ${w.weekNumber}: keine Schlüsseleinheit für den Triathlon.`);
      const hasBrick = (w.days || []).some((d: any) => live(d).some(isBrick));
      // der Koppellauf ist kurz und fällt bei wenig Zeit als Erstes weg (Generator): je wettkampfnaher Phase mindestens einer
      if (w.phase === 'specific' && t !== 'aquathlon') { const b = (bricks[t] = bricks[t] || { n: 0, b: 0, w }); b.n++; if (hasBrick) b.b++; b.w = w; }
    } else if (gs && !keys.some(({ s }: any) => s.sport === gs) && !(gs === 'run' && w.phase === 'build' && lightRunQ(w))) {
      add('goalKey', w, `Woche ${w.weekNumber} (${w.phase === 'build' ? 'Aufbau' : 'wettkampfnah'}): keine ${gs === 'run' ? 'Lauf' : gs === 'bike' ? 'Rad' : 'Schwimm'}-Qualität vor dem ${gs === 'run' ? 'Laufziel' : 'Ziel'}.`);
    }
    // langer Lauf höchstens 40 % des Laufumfangs (ab 3 Läufen)
    const runs = (w.days || []).flatMap((d: any) => live(d).filter((s: any) => s.sport === 'run' && !s.race && !isBrick(s)).map((s: any) => ({ s, d })));
    const ls = longShareOf(w);
    if (ls && ls.share > 0.45) add('longShare', w, `Woche ${w.weekNumber}: langer Lauf ${minOf(ls.long)} min von ${ls.total} min Laufen (${Math.round(ls.share * 100)} %, Ziel höchstens 40 %, Prüfer ab 45 %).`, ls.day.date);
    // Wettkampftempo vor einem Laufziel: Tempo der Zieldistanz
    if (gs === 'run') for (const { s, d } of runs) {
      const st = ((s.spec && s.spec.steps) || []).find((x: any) => W.raceMetersOf(x.note));
      if (st && s.spec.ctx && s.spec.ctx.runThrSec && !W.racePaceRange(s.spec, st)) add('racePace', w, `${d.date}: ${s.title} ohne Tempo der Zieldistanz.`, d.date);
    }
  }
  for (const [t, b] of Object.entries(bricks)) if (b.n >= 3 && !b.b) add('brick', b.w, `Vor ${GOAL_NAMES[t as GoalType] || t}: in der wettkampfnahen Phase kein Koppellauf.`);
  // Vorrang der Zielsportart je Zyklus
  for (const [t, cyc] of Object.entries(perCycle)) {
    const gs = sportOfGoal(t as GoalType); if (!gs || gs === 'tri') continue;
    const mine = cyc[gs] || 0; const other = Object.entries(cyc).filter(([sp]) => sp !== gs).sort((a, b) => b[1] - a[1])[0];
    if (other && other[1] > mine) out.push({ rule: 'goalPriority', goalType: t as GoalType, msg: `Vor ${GOAL_NAMES[t as GoalType] || t}: ${mine} Schlüsseleinheiten ${gs === 'run' ? 'Laufen' : gs === 'bike' ? 'Rad' : 'Schwimmen'}, aber ${other[1]} ${other[0] === 'bike' ? 'Rad' : other[0] === 'run' ? 'Laufen' : 'Schwimmen'}.` });
  }
  // Tapering: Wochen mit Phase „taper“ direkt vor der Wettkampfwoche eines A/B-Ziels
  for (let i = 0; i < ws.length; i++) {
    const w = ws[i]; if (w.phase !== 'race') continue;
    const g = (goals || []).find(x => x && x.date && x.date >= w.startDate && x.date <= w.endDate && x.priority !== 'C' && x.type === w.cycleGoalType);
    if (!g) continue;
    let n = 0; for (let j = i - 1; j >= 0 && ws[j].phase === 'taper'; j--) n++;
    const want = taperWeeksFor(g.type, g.priority as any);
    // nur prüfen, wenn der Plan davor lang genug ist (sonst kürzt der Generator ehrlich)
    if (i >= want + 2 && n !== want) add('taperLen', w, `${g.name}: ${n} Tapering-Woche(n) vor der Wettkampfwoche, vorgesehen ${want} (${g.priority}-Ziel).`, g.date!);
  }
  return out;
}

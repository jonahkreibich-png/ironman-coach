/* Plausibilitäts-Prüfung eines Plans gegen die Angaben der Person (Auftrag 4 C4). Wird in den Tests für alle
   Test-Personen benutzt und beim Bearbeiten des Plans (C5) für freundliche Warnungen.
   Regeln: kein Training über dem Können, Häufigkeit je Sportart wie gewünscht, Tagesdauer innerhalb der Angabe,
   Teamsport-Tage berücksichtigt, Kraft vorhanden wenn gewählt, alle Ziele berücksichtigt, Distanz passt zur
   Beschreibung, höchstens +10 % pro Woche (unter 18 +8 %), keine zwei harten Tage hintereinander. */
import type { Profile, SportKey } from './profile';
import { isMinor, progressionOf } from './profile';
import type { Goal } from './goals';
import { mainGoal } from './goals';
import { addDays, sessionTitleIssue } from './core';
import { validateWeeks, isIntense } from './rules';
import * as W from './workouts';
import { abilityCap, dayCapOn, freqOf } from './plangen';
import { teamDay, teamsOf, isTeamGame } from './teamseason';
import { rulesOf, effectsOf, hardViolations, allowedHard, dayLimit } from './constraints';
import { parseFor } from './ruleparse';
import { checkPlanRules } from './planrules';
import { nameIssues } from './sessiontypes';
import { testGuide } from './testguide';
import { checkTrainingRules, type TRuleId } from './trainingrules';
import { mmss as mmssI } from './i18n'; // Auftrag 54: eine Stelle für Minuten:Sekunden (vorher „1:60“)

export type CheckRule = 'ability' | 'frequency' | 'dayTime' | 'teamSport' | 'strength' | 'goals' | 'distance' | 'volume' | 'hardDays' | 'runVolume' | 'hardCount' | 'illness' | 'age' | 'format' | 'constraint' | 'sport' | 'sameSport' | 'strengthGroup' | 'names' | 'tripleDay' | TRuleId;
export interface CheckIssue { rule: CheckRule; week?: number; date?: string; msg: string }

const dowOf = (d: string) => new Date(d + 'T12:00:00Z').getUTCDay();
const pace = (s: number) => mmssI(s);

export function checkPlan(weeks: any[], profile: Profile, goals: Goal[], today: string, o: { from?: number; fromDate?: string | null } = {}): CheckIssue[] {
  const out: CheckIssue[] = [];
  const minor = isMinor(profile, today);
  const rules = rulesOf(profile, parseFor(today));
  const eff = effectsOf(rules);
  const sk = profile.skills || {};
  const swimStart = W.swimLadderStart(sk);
  const runStart = W.runLadderStart(sk.runContinuousMin);
  const strengthWanted = profile.sports.includes('strength') || freqOf(profile, 'strength')[0] > 0;
  const ts = profile.teamSport;
  const first = o.from || 0;

  weeks.forEach((w, wi) => {
    // angebrochene Woche (Plan ab heute, Auftrag 11): keine Mindest-Häufigkeit, Tage davor gehören nicht zum Plan
    const normal = !w.isRecoveryWeek && !w.partial && w.phase !== 'race' && w.phase !== 'taper' && !(w.races || []).length;
    const count: Partial<Record<SportKey, number>> = {};
    for (const d of w.days || []) {
      if (w.partial && w.from && d.date < w.from) continue;
      const dow = dowOf(d.date);
      const list = (d.sessions || []).filter((s: any) => s && s.sport !== 'rest' && !s.cancelled);
      // Tagesdauer (Teamsport und Wettkampf sind feste Termine)
      const own = list.filter((s: any) => !s.fixed && !s.race).reduce((a: number, s: any) => a + (s.plannedMinutes || 0), 0);
      const cap = dayCapOn(profile, d.date);
      if (own > cap + 5 && !list.some((s: any) => s.race)) out.push({ rule: 'dayTime', week: w.weekNumber, date: d.date, msg: `${d.date}: ${own} min geplant, angegeben sind höchstens ${cap} min.` });
      for (const s of list) {
        // Koppellauf gehört zur Radeinheit und zählt nicht als eigener Lauf
        if (!s.race && !s.replaces && !/^(Koppellauf|Wechsel-Lauf)/.test(s.title || '')) count[s.sport as SportKey] = (count[s.sport as SportKey] || 0) + 1;
        // Können
        const spec: W.Spec | undefined = s.spec;
        if (s.sport === 'swim' && spec) {
          const crawl = spec.steps.filter(st => st.mode === 'crawl').map(st => st.m || 0);
          const maxCrawl = crawl.length ? Math.max(...crawl) : 0;
          if (sk.swimCrawl === 'no' && maxCrawl > 25 && !(swimStart && swimStart.n >= 3)) out.push({ rule: 'ability', week: w.weekNumber, date: d.date, msg: `${s.title}: ${maxCrawl} m Kraul am Stück, obwohl noch nicht gekrault werden kann.` });
          if (sk.swimCrawl === 'no' && swimStart && swimStart.n < 2 && maxCrawl > 0) out.push({ rule: 'ability', week: w.weekNumber, date: d.date, msg: `${s.title}: Kraul-Strecken vor Wassergewöhnung und Technik.` });
          if ((sk.swimCrawl === 'some' || (sk.swimCrawl === 'yes' && sk.swimCrawlM)) && sk.swimCrawlM != null && maxCrawl > Math.max(25, sk.swimCrawlM) * 1.0 + 1 && wi < 2) out.push({ rule: 'ability', week: w.weekNumber, date: d.date, msg: `${s.title}: ${maxCrawl} m Kraul am Stück, geschafft werden bisher ${sk.swimCrawlM} m.` });
        }
        if (s.sport === 'run' && spec && !s.race) {
          const cont = Math.max(0, ...spec.steps.filter(st => st.part === 'main').map(st => st.min || 0));
          const cap2 = abilityCap(profile, 'run', wi + first);
          if (runStart != null && spec.steps.some(st => st.part === 'main' && !st.walkMin && (st.min || 0) > W.RUNWALK_LADDER[runStart].run + 0.1)) out.push({ rule: 'ability', week: w.weekNumber, date: d.date, msg: `${s.title}: ${cont} min am Stück, möglich sind bisher ${sk.runContinuousMin} min.` });
          else if (cap2 != null && !s.stage && s.plannedMinutes > cap2 + 5) out.push({ rule: 'ability', week: w.weekNumber, date: d.date, msg: `${s.title}: ${s.plannedMinutes} min, passend wären höchstens etwa ${cap2} min.` });
          if (eff.runEasyOnly && isIntense(s) && !s.race && !/test/i.test(s.title)) out.push({ rule: 'ability', week: w.weekNumber, date: d.date, msg: `${s.title}: Lauf-Intensität trotz Beschwerden.` });
        }
        if (s.sport === 'bike' && !s.race) {
          const cap2 = abilityCap(profile, 'bike', wi + first);
          if (cap2 != null && s.plannedMinutes > cap2 + 5) out.push({ rule: 'ability', week: w.weekNumber, date: d.date, msg: `${s.title}: ${s.plannedMinutes} min Rad, längste Fahrt bisher ${sk.bikeLongestMin} min.` });
        }
        // Distanz passt zur Beschreibung (A6)
        out.push(...checkSession(s, w.weekNumber, d.date));
      }
      // Teamsport
      // Auftrag 44: alle Teams mit Saison, Pausen, Ende und Feiertagen (dieselbe Stelle wie der Generator)
      { const td = teamDay(profile, d.date);
        if (td.trainings.some(isTeamGame) && !list.some((s: any) => s.sport === 'football') && !list.some((s: any) => s.race)) out.push({ rule: 'teamSport', week: w.weekNumber, date: d.date, msg: `${d.date}: ${td.trainings.find(isTeamGame)!.name || 'Teamsport'}-Training fehlt.` });
        if (td.games.some(isTeamGame)) {
          const prev = (w.days || []).find((x: any) => x.date === addDays(d.date, -1));
          if (prev && prev.sessions.some((s: any) => s && !s.cancelled && isIntense(s) && s.sport !== 'football' && !s.fixed)) out.push({ rule: 'teamSport', week: w.weekNumber, date: prev.date, msg: `${prev.date}: harte Einheit am Tag vor dem Spiel.` });
        } }
      if (!teamsOf(profile).some(isTeamGame) && !ts && list.some((s: any) => s.sport === 'football')) out.push({ rule: 'teamSport', week: w.weekNumber, date: d.date, msg: `${d.date}: Teamsport im Plan, obwohl keiner angegeben ist.` });
      // Kraft nicht direkt vor harten Tagen
      // Auftrag 17: bewusst leichte Kraft (2 Sätze, nichts Explosives) vor dem harten Tag ist erlaubt
      const lightStrength = (s: any) => !!s.spec && Array.isArray(s.spec.exercises) && s.spec.exercises.length > 0 && s.spec.exercises.every((e: any) => /leicht/.test(e.note || ''));
      if (list.some((s: any) => s.sport === 'strength' && !lightStrength(s))) {
        const next = (w.days || []).find((x: any) => x.date === addDays(d.date, 1)) || (weeks[wi + 1] && weeks[wi + 1].days[0].date === addDays(d.date, 1) ? weeks[wi + 1].days[0] : null);
        if (next && next.sessions.some((s: any) => s && !s.cancelled && (s.race || (s.sport === 'football' && /spiel/i.test(s.title || '')) || isIntense(s)))) out.push({ rule: 'strength', week: w.weekNumber, date: d.date, msg: `${d.date}: Kraft direkt vor einem harten Tag.` });
      }
    }
    // Häufigkeit je Sportart
    for (const sp of ['run', 'bike', 'swim', 'strength'] as SportKey[]) {
      const f = (profile.freq || {})[sp]; if (!f) continue;
      const n = count[sp] || 0;
      if (n > f[1]) out.push({ rule: 'frequency', week: w.weekNumber, msg: `Woche ${w.weekNumber}: ${n}× ${sp}, gewünscht höchstens ${f[1]}×.` });
      const blocked = sp === 'swim' && (eff.noSwim || (eff.noSwimMonths && eff.noSwimMonths.includes(+w.startDate.slice(5, 7))));
      // Wunsch-Häufigkeit nur so weit, wie die harten Regeln Tage erlauben (sonst meldet der Plan einen Konflikt)
      const can = (w.days || []).filter((d: any) => dayCapOn(profile, d.date) > 0 && dayLimit(rules, d.date).cap > 0 && !d.sessions.some((s: any) => s.race) && allowedHard(rules, { sport: sp, place: sp === 'swim' ? 'pool' : undefined }, d.date)).length;
      // Auftrag 18: fällt eine Einheit für den Ruhetag weg (Woche sonst ohne freien Tag), ist das kein Fehler
      if (normal && n < Math.min(f[0], can) && !blocked && !(w.restDropped || []).includes(sp)) out.push({ rule: 'frequency', week: w.weekNumber, msg: `Woche ${w.weekNumber}: ${n}× ${sp}, gewünscht mindestens ${f[0]}×.` });
    }
    if (strengthWanted && w.phase !== 'race' && !(count.strength) && !(w.restDropped || []).includes('strength')) out.push({ rule: 'strength', week: w.weekNumber, msg: `Woche ${w.weekNumber}: keine Krafteinheit, obwohl Kraft gewählt ist.` });
    if (!w.headline && !w.target) out.push({ rule: 'goals', week: w.weekNumber, msg: `Woche ${w.weekNumber}: kein Ziel angegeben.` });
  });
  // Alle Ziele im Zeitraum stehen als Wettkampf im Plan
  const lastDate = weeks.length ? weeks[weeks.length - 1].endDate : today;
  const firstDate = weeks.length ? weeks[0].startDate : today;
  for (const g of goals) {
    if (!g.date || g.result || g.date < firstDate || g.date > lastDate || g.type === 'fitness') continue;
    const day = weeks.flatMap(w => w.days).find((d: any) => d.date === g.date);
    if (!day || !day.sessions.some((s: any) => s.race && s.goalId === g.id)) out.push({ rule: 'goals', date: g.date, msg: `${g.name} am ${g.date} fehlt im Plan.` });
  }
  // Harte Regeln der Person (Tage, Orte, Zeiträume, Tagesgrenzen)
  hardViolations(weeks, rules).forEach(v => out.push({ rule: 'constraint', date: v.date, msg: v.msg }));
  // Auftrag 15: nur gewählte Sportarten, gleiche Sportart nicht an zwei Tagen hintereinander (auch So → Mo)
  checkPlanRules(weeks, profile, { from: o.fromDate || null }).forEach(v => out.push({ rule: v.rule, week: v.week, date: v.date, msg: v.msg }));
  // Auftrag 18: Trainingsregeln (Ruhetage, lange Tage, Wettkampfwoche, nach dem Wettkampf, Lauf-Qualität vor dem Laufziel …)
  checkTrainingRules(weeks, profile, { from: o.fromDate || null, goals, today, goalType: (mainGoal(goals, today) || {} as any).type || null }).forEach(v => out.push({ rule: v.rule, week: v.week, date: v.date, msg: v.msg }));
  // Umfang und harte Tage
  validateWeeks(weeks, { minor, maxIncPct: progressionOf(profile, today).incPct }).forEach(v => out.push({ rule: v.rule as CheckRule, week: v.week, date: v.date, msg: v.msg }));
  return out;
}

/* Eine Einheit: Titel, Dauer, Distanz und Beschreibung aus denselben Zahlen? Pace × Distanz ≈ Dauer? */
/* Auftrag 29: Titel, Beschreibung, Dauer, Distanz und Summe der Bausteine einer Einheit müssen übereinstimmen.
   Gilt für den wirksamen Plan (nach allen Anpassungen). Pflicht vor jedem Release für alle Einheiten aller Nutzer. */
export function consistencyIssues(s: any): string[] {
  const out: string[] = [];
  if (!s || s.sport === 'rest' || s.race || s.cancelled || s.removed) return out;
  const min = typeof s.plannedMinutes === 'number' ? s.plannedMinutes : null;
  const spec: W.Spec | undefined = s.spec && Array.isArray(s.spec.steps) && s.spec.steps.length ? s.spec : undefined;
  const desc = String(s.description || '');
  if (spec && spec.sport === s.sport && !['team', 'game', 'race'].includes(spec.kind)) {
    const t = W.totals(spec);
    if (min == null || Math.abs(t.min - min) > 1) out.push(`Dauer ${min ?? '–'} min, Bausteine ergeben ${t.min} min.`);
    if (t.km != null && t.km > 0 && s.plannedKm != null && Math.abs(t.km - s.plannedKm) > 0.051) out.push(`Distanz ${s.plannedKm} km, Bausteine ergeben ${t.km} km.`);
    if (['run', 'bike'].includes(s.sport) && spec.kind !== 'test') {
      const g = /\bGesamt: (?:ca\. )?(\d+) min/.exec(desc);
      if (!g) out.push('Beschreibung ohne Bausteine und Gesamtdauer.');
      else if (min != null && +g[1] !== min) out.push(`Beschreibung sagt ${g[1]} min, geplant sind ${min} min.`);
      // Bausteine in der Beschreibung (Aufwärmen + Hauptteil + Auslaufen) zusammenzählen
      const sum = W.totals({ ...spec, steps: spec.steps }).min;
      if (g && Math.abs(sum - +g[1]) > 1) out.push(`Bausteine ergeben ${sum} min, Beschreibung sagt ${g[1]} min.`);
    }
    if (s.sport === 'swim') {
      const sm = /\bSumme: (?:ca\. )?([\d.]+) m · ca\. (\d+) min/.exec(desc);
      if (!sm) out.push('Beschreibung ohne Summe.');
      else {
        if (min != null && Math.abs(+sm[2] - min) > 1) out.push(`Beschreibung sagt ${sm[2]} min, geplant sind ${min} min.`);
        if (s.plannedKm != null && Math.abs(+sm[1].replace(/\./g, '') - s.plannedKm * 1000) > 1) out.push(`Beschreibung sagt ${sm[1]} m, geplant sind ${Math.round(s.plannedKm * 1000)} m.`);
      }
    }
  }
  const ti = sessionTitleIssue(s, spec || null); if (ti) out.push(ti);
  return out;
}

export function checkSession(s: any, week?: number, date?: string): CheckIssue[] {
  const out: CheckIssue[] = [];
  const bad = (msg: string) => out.push({ rule: 'distance', week, date, msg: `${s.title}: ${msg}` });
  if (!s || s.sport === 'rest' || s.race || s.sport === 'football') return out;
  // Auftrag 17: klare Namen, kein Widerspruch zwischen Titel und Zone, Aufbau und „Warum“
  for (const m of nameIssues(s)) out.push({ rule: 'names', week, date, msg: m });
  const spec: W.Spec | undefined = s.spec;
  // nur Bausteine prüfen, wenn es welche gibt (eine Einheit nur mit Übungsliste ließ vorher jede Plan-Änderung abstürzen)
  if (spec && Array.isArray(spec.steps)) {
    const t = W.totals(spec);
    if (Math.abs(t.min - (s.plannedMinutes || 0)) > 1) bad(`Dauer ${s.plannedMinutes} min, aus den Bausteinen ${t.min} min.`);
    if (t.km != null && s.plannedKm != null && Math.abs(t.km - s.plannedKm) > 0.051) bad(`Distanz ${s.plannedKm} km, aus den Bausteinen ${t.km} km.`);
  }
  const desc = String(s.description || '');
  const total = /Gesamt: (?:ca\. )?(\d+) min(?:, (?:ca\. )?([\d.,]+) (km|m))?/.exec(desc);
  if (total) {
    if (+total[1] !== s.plannedMinutes) bad(`Beschreibung sagt ${total[1]} min, geplant sind ${s.plannedMinutes} min.`);
    if (total[2]) {
      const v = total[3] === 'm' ? +total[2].replace(/\./g, '') / 1000 : +total[2].replace(',', '.');
      if (s.plannedKm == null || Math.abs(v - s.plannedKm) > 0.051) bad(`Beschreibung sagt ${total[2]} ${total[3]}, geplant sind ${s.plannedKm ?? '–'} km.`);
    }
  }
  // „8×50 m“ usw.: Summe der Serien höchstens die Gesamtdistanz
  if (s.sport === 'swim' && s.plannedKm) {
    let sum = 0; const re = /(\d+)×(\d+) m|(?:^|[^×\d])(\d{2,4}) m (?:Kraul|Brust|locker|Lage|Technik|Beinschlag)/g; let m;
    // Auftrag 15: Hinweise in Klammern („25 m Kraul, den Rest der Bahn Brust“) und die Begriffe-Zeile zählen nicht als Serien
    // Auftrag 49: Test-Teile („Test A · max. am Stück: …“) nennen die Aufgabe statt der Meter – ihre Meter kommen aus den Bausteinen
    const tg = testGuide(s);
    if (tg) for (const p of tg.parts) { const st = (s as any).spec.steps[p.step]; sum += (st && st.m ? st.m * (st.reps || 1) : 0); }
    let flat = desc.split('\n').filter(l => !/^Begriffe:/.test(l) && !(tg && /Test [A-Z] · /.test(l))).join('\n'); for (let k = 0; k < 4; k++) flat = flat.replace(/\([^()]*\)/g, '');
    while ((m = re.exec(flat))) sum += m[1] ? +m[1] * +m[2] : +m[3];
    if (sum > s.plannedKm * 1000 + 1) bad(`Serien ergeben ${sum} m, geplant sind ${Math.round(s.plannedKm * 1000)} m.`);
    if (sum && sum < s.plannedKm * 1000 - 1) bad(`Serien ergeben ${sum} m, geplant sind ${Math.round(s.plannedKm * 1000)} m.`);
  }
  // Titel mit Minuten
  const tm = /(?<![×\d])(\d+) min\b(?!\))/.exec(String(s.title || '').replace(/\d+×\d+ min/g, ''));
  // Auftrag 54: auch Generalproben („Schwimmen 25 min (Generalprobe)“ mit 24 min fiel nicht auf). Bei Qualitäts-Einheiten meint die Zahl im
  // Titel den Hauptteil („Tempodauerlauf 20 min an der Schwelle“), bei Tests die Testdauer – dort gilt die Regel nicht.
  if (tm && spec && (['easy', 'long', 'recovery', 'strength', 'brick'].includes(spec.kind) || (s as any).raceSim) && !/Wechsel-Lauf/.test(s.title) && +tm[1] !== s.plannedMinutes) bad(`Titel sagt ${tm[1]} min, geplant sind ${s.plannedMinutes} min.`);
  // Pace × Distanz ≈ Dauer
  if (s.plannedKm && s.plannedMinutes) {
    const secPerKm = s.plannedMinutes * 60 / s.plannedKm;
    if (s.sport === 'run' && (secPerKm < 150 || secPerKm > 720)) bad(`${pace(secPerKm)}/km passt nicht zu Laufen.`);
    if (s.sport === 'bike') { const kmh = s.plannedKm / (s.plannedMinutes / 60); if (kmh < 10 || kmh > 45) bad(`${Math.round(kmh)} km/h passt nicht zu Rad.`); }
    if (s.sport === 'swim') { const per100 = s.plannedMinutes * 60 / (s.plannedKm * 10); if (per100 < 70 || per100 > 420) bad(`${pace(per100)}/100 m passt nicht.`); }
    if (spec && s.sport === 'run' && spec.ctx.runThrSec) {
      const work = spec.steps.filter(st => st.part === 'main' && !st.walkMin);
      if (work.length && work.every(st => (st.reps || 1) === 1)) {
        const expect = W.totals(spec).km!; if (Math.abs(expect - s.plannedKm) > Math.max(0.2, expect * 0.05)) bad('Pace × Distanz ergibt nicht die Dauer.');
      }
    }
  }
  return out;
}

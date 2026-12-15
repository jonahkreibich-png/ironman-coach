/* Auftrag 22: Vor jedem Release mit einer Kopie ALLER echten Daten prüfen, ob die Datenbank-Umstellung klappt und alle Nutzer danach
   fehlerfrei laden. Die echte Datenbank wird nur gelesen (Sicherung), geprüft wird eine lokale Kopie.
   Je Nutzer laufen die echten Server-Wege: Zustand laden, Coach-Engine (Morgen- und Wochenlauf), Scores, Bewertung der letzten 14 Tage,
   Intervalle jeder erledigten Einheit, Daten-Check. Jeder Absturz hält das Release an.
   Aufruf: npx vite-node scripts/release-check-cli.ts <sicherung.sql|kopie.sqlite> [JJJJ-MM-TT]   (Exit 1 bei Fehlern) */
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
// @ts-ignore reines JS
import { upgradeCopy } from './lib/upgrade-copy.mjs';
// @ts-ignore reines JS
import { D1Shim } from '../server/test/d1-shim.mjs';
import { loadState, engineCtx } from '../server/src/coach';
import { withTz, userTz } from '../server/src/tz';
import { runEngine } from '../shared/coach/engine';
import { doneItems, reviewItem } from '../shared/coach/review';
import { sportScores, legacyActivities, namedFromPlan, estimatesAt } from '../shared/scores';
import { goalPrognoses, planFactsOf, correctionFromGoals, fmtDuration, trendHistory, watchVo2max } from '../shared/prognosis';
import { evaluateIntervals } from '../shared/intervals';
import { dataCheck } from '../shared/datacheck';
import { planUpkeep } from '../shared/replan';
import { mainGoal } from '../shared/goals';
import { localDate } from '../shared/tz';
import * as C from '../shared/core';
import { consistencyIssues } from '../shared/plancheck';
import { yearVolumeOf, YEAR_INC } from '../shared/trainingrules';
import { refreshFuture, refreshAdjustments } from '../shared/refresh';
import { checkValueClaims, valueFacts } from '../shared/coach/claims';

export async function releaseDataCheck(src: string, today = localDate()): Promise<{ ok: boolean; users: any[]; migrated: string[]; counts: { before: number; after: number } }> {
  const file = src.endsWith('.sqlite') ? src : src.replace(/\.sql$/, '') + '-releasecheck.sqlite';
  if (!src.endsWith('.sqlite')) { if (fs.existsSync(file)) fs.unlinkSync(file); const db = new DatabaseSync(file); db.exec(fs.readFileSync(src, 'utf8')); db.close(); }
  const shim = new D1Shim(file);
  const count = () => (shim.db.prepare('SELECT COUNT(*) AS n FROM records WHERE deleted = 0').get() as any).n;
  const before = count();
  const migrated: string[] = upgradeCopy(shim.db, 'server/migrations');
  const after = count();
  const env: any = { DB: shim };
  const ids = (shim.db.prepare('SELECT DISTINCT user_id AS id FROM records WHERE deleted = 0 ORDER BY user_id').all() as any[]).map(r => r.id);
  const users: any[] = [];
  for (const uid of ids) {
    const errors: string[] = []; const stats: any = { uid };
    const step = async (name: string, fn: () => any) => { try { return await fn(); } catch (e: any) { if (process.env.DC_STACK) console.error(name, e && e.stack); errors.push(`${name}: ${String(e && e.message || e).slice(0, 200)}`); return null; } };
    await withTz(await userTz(env, uid), async () => {
      const L: any = await step('Zustand laden', () => loadState(env, uid));
      if (!L) return;
      stats.sessions = Object.keys(L.state.sessions || {}).length; stats.plan = !!L.plan;
      if (L.plan) {
        const ctx = engineCtx(L, today);
        await step('Coach-Engine (Morgen)', () => runEngine(ctx, { type: 'daily' } as any));
        await step('Coach-Engine (Woche)', () => runEngine(ctx, { type: 'weekly' } as any));
        await step('Wochenübersicht', () => C.weekSummary(L.state, L.baseWeeks, today));
        const items = await step('Bewertungen', () => doneItems(ctx, C.addDays(today, -14), today)) || [];
        for (const d of items) await step('Bewertung ' + d.date, () => reviewItem(ctx, d));
        stats.reviews = items.length;
        let iv = 0;
        for (const d of C.planDays(C.applyAdjustments(L.baseWeeks, L.state.adjustments || {}))) for (const s of d.sessions) {
          const st = (L.state.sessions || {})[s.id]; if (!st || !st.completed) continue;
          const e = await step('Intervalle ' + d.date, () => evaluateIntervals(s, st, st.activityId ? (L.state.activities || {})[st.activityId] : null, (L.profile && L.profile.thresholds) || {}, s.sport));
          if (e) iv++;
        }
        stats.intervalSessions = iv;
        // Auftrag 29: Plan-Check – Titel, Beschreibung, Dauer, Distanz und Summe der Bausteine jeder Einheit stimmen überein (Pflicht)
        // Auftrag 52 (Fehlerart P5): geprüft wird der Plan, wie ihn der Server nach seinem nächsten Analyse-Lauf ausliefert
        // (runAnalysis: refreshFuture + refreshAdjustments rechnen kommende Einheiten mit veralteter Distanz neu). Vergangenes bleibt streng.
        await step('Plan-Check', () => {
          const bad: string[] = []; let n = 0;
          const rf = refreshFuture(L.baseWeeks, L.profile, today, L.state);
          const adj = { ...(L.state.adjustments || {}) }; refreshAdjustments(rf.weeks, adj, L.profile, today).forEach((x: any) => { adj[x.id] = x; });
          stats.refreshed = rf.changed;
          for (const d of C.planDays(C.applyAdjustments(rf.weeks, adj))) for (const s of d.sessions) { if (s.sport === 'rest' || s.cancelled) continue; n++; const is = consistencyIssues(s); if (is.length) bad.push(d.date + ' ' + s.title + ': ' + is.join(' / ')); }
          stats.planSessions = n;
          if (bad.length) throw new Error(bad.length + ' Einheit(en) widersprüchlich: ' + bad.slice(0, 3).join(' | '));
        });
        // Auftrag 29: Coach-Prüfer gegen die echten Daten – jede gespeicherte Coach-Nachricht wird geprüft (Zählung, kein Abbruch: die App berichtigt beim Anzeigen)
        await step('Coach-Prüfer', () => {
          const f = valueFacts(ctx, 60); let fixed = 0;
          for (const m of Object.values(L.state.coachMsgs || {}) as any[]) { if (!m || m.from === 'user' || !m.text) continue; const r = checkValueClaims(m.text, f, m.date || today); fixed += r.corrected.length + r.dropped.length; }
          stats.coachFixed = fixed;
        });
        await step('Daten-Check', () => { const r = dataCheck({ state: L.state, baseWeeks: L.baseWeeks, profile: L.profile, goals: L.goals, today }); stats.findings = r.findings.length; if (process.env.DC_STACK) console.error('Befunde', uid, JSON.stringify(r.findings.map((f: any) => f.group + ': ' + f.text))); stats.safeFixes = r.fixes.length; });
        // Auftrag 34 (Pflicht): Plan-Pflege wie auf dem Server am Morgen, danach darf der Daten-Check keine Regel-Verstöße und keine
        // widersprüchlichen Werte mehr melden (sicher behobene Befunde wie verwaiste Anpassungen zählen nicht)
        await step('Plan-Pflege', () => {
          const up = planUpkeep(L.baseWeeks, L.state, L.profile, L.goals || [], today, Date.now(), L.planMeta);
          const st = { ...L.state, adjustments: { ...(L.state.adjustments || {}) } }; up.adjustments.forEach((a: any) => { st.adjustments[a.id] = a; });
          const r = dataCheck({ state: st, baseWeeks: L.baseWeeks, profile: L.profile, goals: L.goals, today });
          const open = r.findings.filter(x => !x.fixed && (x.group === 'rules' || x.group === 'values'));
          stats.upkeep = `${up.before} → ${up.after} Verstöße, ${up.adjustments.length} Anpassungen`;
          if (open.length) throw new Error('nach der Pflege noch: ' + open.map(x => x.text).join(' | ').slice(0, 300));
        });
      }
      // Auftrag 53 (Vorschlag AM): Jahresumfang – eigene Stunden pro Woche im Plan gegen das Vorjahr (eingetragenes Training der letzten bis zu
      // 52 Wochen, ohne Teamsport; erst ab 8 Wochen Daten). Nur gemessen und im Protokoll, kein Release-Stopp (keine automatische Korrektur).
      await step('Jahresumfang', () => {
        const mon = C.weekRange(today)[0]; const first = (C.planDays(L.baseWeeks)[0] || {} as any).date || today; const mins: number[] = [];
        for (let k = 1; k <= 52; k++) { const m = C.addDays(mon, -7 * k); if (m < first) break; mins.push(C.ownDoneMinutes(L.state, L.baseWeeks, m, C.addDays(m, 6)).min); }
        if (mins.length < 8) { stats.jahresumfang = `zu wenig Daten (${mins.length} Wochen)`; return; }
        const prev = mins.reduce((a, b) => a + b, 0) / mins.length / 60;
        const yv = yearVolumeOf(C.applyAdjustments(L.baseWeeks, L.state.adjustments || {}), today, prev);
        stats.jahresumfang = yv ? `Plan ${yv.plan.toFixed(1)} h/W, vorher ${prev.toFixed(1)} h/W (${mins.length} Wochen), ${yv.inc >= 0 ? '+' : ''}${Math.round(yv.inc * 100)} %${yv.inc > YEAR_INC + 0.05 && yv.plan - yv.prev > 1 ? ' – über dem Ziel' : ''}` : 'Plan zu kurz';
      });
      await step('Scores', () => { const acts = [...namedFromPlan(L.state, L.baseWeeks, C.recordedActivities(L.state)), ...legacyActivities(L.state, L.baseWeeks, L.profile)] as any[]; const chosen = ['swim', 'bike', 'run', 'strength'].filter(x => ((L.profile && L.profile.sports) || []).includes(x)); // wie die App (Auftrag 24): nur gewählte Sportarten
        const sc = sportScores({ today, activities: acts, trend: L.state.trend, illness: L.state.illnessPeriods, profile: L.profile, goal: mainGoal(L.goals, today) } as any, chosen.length ? chosen as any : undefined); stats.scores = sc.map(x => `${x.sport} ${x.score}`).join(', '); for (const x of sc) if (!Number.isFinite(x.score)) throw new Error(`${x.sport}: ungültig`); });
      // Auftrag 23: Prognose für jedes Ziel (mit Platzhalter-Terminen) muss für jeden Nutzer rechnen und plausible Zeiten liefern
      await step('Prognosen', () => {
        const acts = [...namedFromPlan(L.state, L.baseWeeks, C.recordedActivities(L.state)), ...legacyActivities(L.state, L.baseWeeks, L.profile)] as any[];
        const inp: any = { today, activities: acts, trend: L.state.trend, illness: L.state.illnessPeriods, profile: L.profile, goal: mainGoal(L.goals, today) };
        const sessions = C.planDays(C.applyAdjustments(L.baseWeeks, L.state.adjustments || {})).flatMap((d: any) => (d.sessions || []).map((x: any) => ({ ...x, date: d.date })));
        const list = goalPrognoses(L.goals, L.planMeta, today, estimatesAt(inp, today), { profile: L.profile, history: trendHistory(x => estimatesAt(inp, x), today), ill: (C.illnessAt(L.state.illnessPeriods, today) || {}).start || null, correction: correctionFromGoals(L.goals), vo2max: watchVo2max(L.state, L.profile, today), planFor: g => planFactsOf(sessions, (x: any) => !!((L.state.sessions || {})[x.id] || {}).completed, L.state.customWorkouts || {}, g, today, C.isTestOrRace) });
        for (const x of list) { const r = x.p.race ? x.p.race.total : x.p.total!; if (!Number.isFinite(r.best) || r.best <= 0 || r.low > r.best || r.high < r.best) throw new Error(`${x.goal.name}: ungültig`); }
        stats.prognoses = list.map(x => `${x.goal.name} ${x.p.race && x.p.race.approx ? 'ca. ' + x.p.race.approx : fmtDuration((x.p.race ? x.p.race.total : x.p.total!).best)}${x.placeholder ? ' (Platzhalter)' : ''}`).join(', ');
      });
    });
    users.push({ ...stats, errors });
  }
  shim.db.close();
  return { ok: before === after && users.every(u => !u.errors.length), users, migrated, counts: { before, after } };
}


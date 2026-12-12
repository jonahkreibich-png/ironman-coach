/* Auftrag 50: Vergleichslauf – ein Durchlauf mit dem Code aus <root> (alter oder neuer Stand) über eine Kopie der echten Daten.
   Je Nutzer und jede Einheit bis heute: Soll (Titel, Dauer, Strecke, Zone, Anleitung, Ablauf), Uhr-Zuordnung und Bewertung der Intervalle,
   Coach-Bewertung, dazu Scores, Prognosen, Stufen und Bestwerte. Ergebnis als JSON für scripts/vergleichslauf.mjs.
   Aufruf: npx vite-node scripts/vergleichslauf-run.ts <root> <kopie.sqlite> <JJJJ-MM-TT> <aus.json> */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';

const [root, file, today, outFile] = process.argv.slice(2);
const imp = (p: string) => import(pathToFileURL(path.join(root, p)).href);
const h = (v: any) => createHash('sha256').update(JSON.stringify(v ?? null)).digest('hex').slice(0, 12);
const safe = async (fn: () => any) => { try { return await fn(); } catch (e: any) { return 'FEHLER ' + String(e && e.message || e).slice(0, 120); } };

const [{ D1Shim }, coach, tzm, C, review, iv, scores, prog, goals, swim] = await Promise.all([
  imp('server/test/d1-shim.mjs'), imp('server/src/coach.ts'), imp('server/src/tz.ts'), imp('shared/core.ts'), imp('shared/coach/review.ts'),
  imp('shared/intervals.ts'), imp('shared/scores.ts'), imp('shared/prognosis.ts'), imp('shared/goals.ts'), imp('shared/swimskill.ts')]);
const shim = new D1Shim(file); const env: any = { DB: shim };
const ids = (shim.db.prepare('SELECT DISTINCT user_id AS id FROM records WHERE deleted = 0 ORDER BY user_id').all() as any[]).map(r => r.id);
const out: Record<string, Record<string, any>> = {};
for (const uid of ids) {
  const u: Record<string, any> = {}; out[uid] = u;
  await tzm.withTz(await tzm.userTz(env, uid), async () => {
    const L: any = await coach.loadState(env, uid);
    if (!L || !L.plan) { u['plan'] = 'ohne Plan'; return; }
    const ctx = coach.engineCtx(L, today);
    const thr = (L.profile && L.profile.thresholds) || {};
    for (const d of C.planDays(C.applyAdjustments(L.baseWeeks, L.state.adjustments || {}))) {
      if (d.date > today) continue;
      for (const s of d.sessions || []) {
        if (!s || s.sport === 'rest') continue;
        const k = `${d.date} ${s.id}`;
        u[k + ' | Soll'] = [s.title, s.plannedMinutes ?? null, s.plannedKm ?? null, s.zone ?? null, s.cancelled ? 'fällt aus' : '', s.stage ? `${s.stage.ladder} ${s.stage.n}` : ''].join(' · ');
        u[k + ' | Anleitung'] = h(s.description);
        u[k + ' | Ablauf'] = h(s.spec && s.spec.steps);
        const st = (L.state.sessions || {})[s.id];
        if (st && st.completed) {
          const e: any = await safe(() => iv.evaluateIntervals(s, st, st.activityId ? (L.state.activities || {})[st.activityId] : null, thr, s.sport));
          u[k + ' | Zuordnung/Bewertung Intervalle'] = typeof e === 'string' ? e : e ? h(e) : 'keine';
        }
      }
    }
    const items: any[] = (await safe(() => review.doneItems(ctx, C.addDays(today, -60), today))) as any[] || [];
    if (Array.isArray(items)) for (const d of items) {
      const r: any = await safe(() => review.reviewItem(ctx, d)); const key = `${d.date} ${d.key} | `;
      u[key + 'Coach-Bewertung'] = typeof r === 'string' ? r : `${h(r && r.text)} ${String((r && r.text) || '').replace(/\s+/g, ' ')}`; // ganzer Text (Auftrag 51: Erklärung mit genauer Ersetzung prüfbar)
      u[key + 'Gemacht gegenüber Soll'] = d.done ? `${h(d.done)} ${String(d.done.title || '')} ${JSON.stringify(d.done.changes || d.done.diff || '').slice(0, 110)}` : 'ohne';
    }
    const acts = [...scores.namedFromPlan(L.state, L.baseWeeks, C.recordedActivities(L.state)), ...scores.legacyActivities(L.state, L.baseWeeks, L.profile)];
    const chosen = ['swim', 'bike', 'run', 'strength'].filter(x => ((L.profile && L.profile.sports) || []).includes(x));
    const inp: any = { today, activities: acts, trend: L.state.trend, illness: L.state.illnessPeriods, profile: L.profile, goal: goals.mainGoal(L.goals, today) };
    u['Scores'] = await safe(() => scores.sportScores(inp, chosen.length ? chosen : undefined).map((x: any) => `${x.sport} ${x.score}`).join(', '));
    u['Prognosen'] = await safe(() => {
      const sessions = C.planDays(C.applyAdjustments(L.baseWeeks, L.state.adjustments || {})).flatMap((d: any) => (d.sessions || []).map((x: any) => ({ ...x, date: d.date })));
      return prog.goalPrognoses(L.goals, L.planMeta, today, scores.estimatesAt(inp, today), { profile: L.profile, history: prog.trendHistory((x: string) => scores.estimatesAt(inp, x), today), ill: (C.illnessAt(L.state.illnessPeriods, today) || {}).start || null, correction: prog.correctionFromGoals(L.goals), vo2max: prog.watchVo2max(L.state, L.profile, today), planFor: (g: any) => prog.planFactsOf(sessions, (x: any) => !!((L.state.sessions || {})[x.id] || {}).completed, L.state.customWorkouts || {}, g, today, C.isTestOrRace) })
        .map((x: any) => `${x.goal.name} ${prog.fmtDuration((x.p.race ? x.p.race.total : x.p.total).best)}`).join(', ');
    });
    u['Stufen (Profil)'] = JSON.stringify(((s: any) => ({ crawl: s.swimCrawlM ?? null, pull: s.swimPullM ?? null, mode: s.swimCrawl ?? null }))((L.profile && L.profile.skills) || {}));
    u['Schwimm-Bestwerte'] = await safe(() => JSON.stringify(swim.swimBests(L.state, L.baseWeeks, today)));
    u['Bestwerte'] = await safe(() => h(C.bests(C.perfEntries(L.state, C.applyAdjustments(L.baseWeeks, L.state.adjustments || {})))));
  });
}
shim.db.close();
fs.writeFileSync(outFile, JSON.stringify(out, null, 1));
console.log('Vergleichslauf ' + root + ': ' + ids.length + ' Nutzer');

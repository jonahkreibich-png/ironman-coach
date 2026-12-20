/* Kompakter Kontext: für „Mit Claude besprechen“ (Teilen-Menü in die Claude-App) und für den KI-Coach auf dem Server.
   Enthält Profil und Ziele, Plan der nächsten 14 Tage, Werte und Einheiten der letzten 28 Tage, Krankheiten,
   Ampel-Verlauf, letzte Anpassungen und Coach-Notizen. Nicht der ganze Datenbestand. */
import * as C from '../core';
import { readinessContextLine } from '../readiness';
import { doneItems, valsOf } from './review';
import { changeText, actualMetrics } from '../results';
import { strokeFacts } from '../strokes';
import { valueStories } from './analysis';
import { STORY_METRICS, dm } from '../valuestory';
import { personalResponse } from '../response';
import { readinessFallback, readinessOf, type EngineCtx } from './engine';
import { ageOf, sleepNeed } from '../profile';
import { mainGoal, GOALS } from '../goals';
import { PLAN_FORMAT_HINT } from './plancode';
import { mmss } from './texts';
import { plainText } from '../texttidy';
import { teamsOf, teamOffReason, isTeamGame, seasonText } from '../teamseason';
import { healthText } from '../health';

const SPORT: Record<string, string> = { swim: 'Schwimmen', bike: 'Rad', run: 'Laufen', strength: 'Kraft', football: 'Teamsport', rest: 'Ruhe' };
const d2 = (d: string) => d.slice(8) + '.' + d.slice(5, 7) + '.';
const DOW = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const dow = (d: string) => DOW[new Date(d + 'T12:00:00Z').getUTCDay()];

export function buildContext(ctx: EngineCtx, opts: { days?: number; question?: string; scores?: any[]; forShare?: boolean; appName?: string } = {}): string {
  const today = ctx.today, days = opts.days || 28;
  const json = (x: any) => JSON.stringify(x, (_key, value) => value == null ? 'unbekannt' : value);
  const p = ctx.profile; const L: string[] = [];
  const age = ageOf(p, today);
  L.push(`# ${opts.appName || 'Coach'}: Stand ${d2(today)}${today.slice(0, 4)}`);
  L.push('Datenregel: SOLL ist nur ein Plan, nie eine erbrachte Leistung. IST bezeichnet aktuell gespeicherte Ergebnisse. Fehlende Ergebnisse bleiben unbekannt. Frühere Chatantworten und Coach-Notizen sind keine verifizierten Leistungen; bei Widerspruch gelten diese aktuellen Ergebnisdaten.');
  L.push('## Profil');
  L.push('Schwimmausrüstung: ' + ((p.skills.swimGear || []).join(', ') || 'keine hinterlegt') + '. Kraul im Profil (eigene Angabe oder abgeleitet, nicht gemessen): ' + (p.skills.swimCrawlM ?? 'unbekannt') + ' m.');
  L.push([age != null ? `${age} Jahre` : null, p.sex ? ({ f: 'weiblich', m: 'männlich', d: 'divers' } as any)[p.sex] : null, p.heightCm ? `${p.heightCm} cm` : null, p.weightKg ? `${p.weightKg} kg` : null, `Sportarten: ${p.sports.map(s => s === 'football' ? p.teamSportName : SPORT[s]).join(', ')}`].filter(Boolean).join(', '));
  const t = p.thresholds;
  L.push(`Schwellen: Laufen ${t.lthrRun} bpm, ${mmss(t.thresholdPaceRunSec)}/km; Rad ${t.lthrBike} bpm${t.ftp ? `, FTP ${t.ftp} W` : `, ${t.thresholdSpeedBikeKmh} km/h`}${t.cssSec ? `; Schwimmen CSS ${mmss(t.cssSec)}/100 m` : ''}`);
  L.push(`Zeitbudget ${p.weeklyHours} h/Woche${p.fixed.length ? `; feste Termine: ${p.fixed.map(f => `${DOW[f.dow]} ${f.title}${f.time ? ' ' + f.time : ''}`).join(', ')}` : ''}; Schlafbedarf ${sleepNeed(p, today).join('-')} h`);
  if (t.aetHr || t.vo2max) L.push(`Weitere Werte: ${t.aetHr ? `aerobe Schwelle ${t.aetHr[0]}-${t.aetHr[1]} bpm` : ''}${t.aetHr && t.vo2max ? ', ' : ''}${t.vo2max ? `VO2max ${String(t.vo2max).replace('.', ',')}` : ''}${(t.estimated || []).length ? ` (geschätzt: ${(t.estimated || []).join(', ')})` : ''}`);
  if (p.progression) L.push(`Aufbau: ${p.progression.buildWeeks} Wochen steigern (+${p.progression.incPct} %), dann 1 Woche Erholung`);
  if (p.strengthPlan) L.push(`Kraft: ${(p.strengthPlan.lower || []).map(d => 'Unterkörper ' + DOW[d]).concat((p.strengthPlan.upper || []).map(d => 'Oberkörper ' + DOW[d])).join(', ')}; nie Beine am Spieltag`);
  if (p.morning) L.push(`Morgens ${p.morning.label || 'vor der Schule'} (${p.morning.days.map(d => DOW[d]).join(', ')}): höchstens ${p.morning.maxMin} min${p.morning.noPool ? ', kein Schwimmbad' : ''}`);
  if (p.runGoal) L.push(`Langfristiges Lauf-Ziel: ${mmss(p.runGoal.paceSec)}/km bei Puls ${p.runGoal.hr}`);
  // Auftrag 44: alle Teams bzw. Gruppentermine mit Saison, Pausen und heutigem Stand
  teamsOf(p).forEach(ts => { const off = teamOffReason(ts, today, p.region); L.push(`${isTeamGame(ts) ? 'Teamsport' : 'Gruppentermin'}: ${ts.name}, Training ${ts.trainingDays.map(d => DOW[d]).join(', ') || '–'}, ${ts.gameDays.length ? 'Spiel ' + ts.gameDays.map(d => DOW[d]).join(', ') : 'keine Spiele'}; ${seasonText(ts)}${off ? `; heute ${({ season: 'außerhalb der Saison', break: 'Pause', ended: 'beendet', holiday: 'Feiertag, frei' } as any)[off]}` : ''}`); });
  if (p.holidayMode && p.holidayMode !== 'normal') L.push(`Feiertage: ${p.holidayMode === 'off' ? 'trainingsfrei' : 'mehr Zeit'}${p.region && p.region.country ? ` (${p.region.country}${p.region.state ? '-' + p.region.state : ''})` : ''}`);
  if (p.strengthSetup && (p.strengthSetup.place || p.strengthSetup.exp)) L.push(`Kraft: ${({ gym: 'im Studio', home: 'mit Hanteln zu Hause', none: 'ohne Geräte' } as any)[p.strengthSetup.place || ''] || ''}${p.strengthSetup.exp ? `, Erfahrung ${({ new: 'neu', some: 'etwas', experienced: 'viel' } as any)[p.strengthSetup.exp]}` : ''}`);
  if (p.nutritionGoal && p.nutritionGoal !== 'perform') L.push(`Ernährungsziel: ${({ maintain: 'Gewicht halten', lose: 'langsam abnehmen (nie an harten Tagen, nie unter dem Grundbedarf)', gain: 'Muskelaufbau' } as any)[p.nutritionGoal]}`);
  (p.focus || []).forEach(f => L.push('- ' + f));
  if (p.injuries) L.push(`Beschwerden/Verletzungen: ${p.injuries}`);
  if (p.medicalCaution) L.push(`Gesundheit: ärztliche Freigabe empfohlen, vorsichtig planen${healthText(p.health) ? ` (Gesundheits-Check: ${healthText(p.health)})` : ''}.`);
  L.push('## Ziele');
  const goals = [...ctx.goals].sort((a, b) => String(a.date).localeCompare(String(b.date)));
  if (!goals.length) L.push('keins eingetragen');
  goals.forEach(g => L.push(`- ${g.priority}: ${g.name} (${GOALS[g.type] ? g.type : 'fitness'})${g.date ? ` am ${d2(g.date)}${g.date.slice(0, 4)}` : ''}${g.targetTimeSec ? `, Zielzeit ${Math.floor(g.targetTimeSec / 3600)}:${String(Math.floor(g.targetTimeSec % 3600 / 60)).padStart(2, '0')} h` : ''}${g.result ? ', erledigt' : ''}${g.why && !g.result ? ` – Warum (eigene Worte, zum Motivieren): ${String(g.why).slice(0, 140)}` : ''}`));
  const weeks = C.applyAdjustments(ctx.baseWeeks, ctx.state.adjustments || {});
  const all = C.planDays(weeks);
  L.push(`## Plan nächste 14 Tage (${(ctx.planMeta && ctx.planMeta.blockName) || 'aktueller Block'})`);
  all.filter((d: any) => d.date >= today && d.date < C.addDays(today, 14)).forEach((d: any) => {
    const list = d.sessions.filter((s: any) => s.sport !== 'rest');
    L.push(`${dow(d.date)} ${d2(d.date)}: ${list.length ? list.map((s: any) => `${SPORT[s.sport] || s.sport} ${s.title}${s.plannedMinutes ? ` ${s.plannedMinutes}′` : ''}${s.zone ? ` ${s.zone}` : ''}${s.cancelled ? ' [entfällt]' : ''}${s._adj ? ' [angepasst]' : ''}`).join('; ') : 'Ruhetag'}`);
  });
  L.push(`## Letzte ${days} Tage: Einheiten`);
  const from = C.addDays(today, -days);
  all.filter((d: any) => d.date >= from && d.date <= today).forEach((d: any) => d.sessions.filter((s: any) => s.sport !== 'rest').forEach((s: any) => {
    const st = ctx.state.sessions?.[s.id] || {};
    L.push(json({ date: d.date, SOLL: { title: s.title, min: s.plannedMinutes ?? null, km: s.plannedKm ?? null, ...(s.sport === 'strength' ? { area: s.area ?? s.spec?.area ?? null, exercises: s.spec?.exercises || [] } : {}) }, status: st.completed ? 'abgeschlossen' : st.skipped ? 'ausgefallen' : 'kein Ergebnis' }));
  }));
  doneItems(ctx, from, today).forEach(d => {
    const v = valsOf(d);
    L.push(json({ date: d.date, id: d.key, sport: d.sport, ...(d.change && d.changedFrom ? { gemacht: d.title, andersAlsGeplant: changeText(d.changedFrom, d.st, d.act), geplantWar: d.changedFrom.title } : {}), IST: { ...(d.sport === 'strength' ? { title: d.title, area: v.area, areaSource: v.areaSource, exercises: v.exercises } : {}), min: v.min, km: v.km, meters: v.meters, longestCrawlM: v.longest, longestPullM: v.longestPull, pace100Sec: v.pace100, hr: v.hr, paceSecKm: v.pace, power: v.power, rpe: v.rpe, feel: v.feel, technique: v.technique || null, deviation: v.deviation || null, ...(d.sport === 'swim' ? (() => { const x = strokeFacts(actualMetrics(d.st || {}, d.act) || {}, d.act); return x ? { lagen: x } : {}; })() : {}) }, notes: v.notes ? v.notes.slice(0, 120) : null, missing: 'unbekannt = nicht nachgewiesen; niemals durch SOLL ersetzen' }));
  });
  // Auftrag 30: Bestwert (bester Einzelwert), Tageswert (letzte Einheit) und Trend (mehrere Einheiten) getrennt – nie erster gegen letzter Wert
  try {
    const sv = valueStories(ctx, today); const rows: string[] = [];
    for (const [k, x] of Object.entries(sv)) {
      if (!x.day || !x.best) continue; const m = STORY_METRICS[k];
      rows.push(`${m.label}: Tageswert ${m.fmt(x.day.v)} (${dm(x.day.date)}), Bestwert ${m.fmt(x.best.v)} (${dm(x.best.date)})${m.stage && x.confirmed ? `, bestätigt (2×) ${m.fmt(x.confirmed)}` : ''}, Trend: ${x.trend === 'up' ? 'steigend' : x.trend === 'down' ? 'etwas schwächer' : x.trend === 'flat' ? 'stabil' : 'noch keiner (zu wenige Einheiten)'}`);
    }
    if (rows.length) { L.push('## Bestwert / Tageswert / Trend'); L.push('Regel: Bestwert = bester Einzelwert, Tageswert = letzte Einheit, Trend erst ab mehreren Einheiten. Ein schwächerer Tag ist kein Rückschritt, ein einzelner Spitzenwert noch kein neues Niveau.'); rows.forEach(r => L.push(r)); }
  } catch (e) { /* Kontext bleibt ohne diesen Teil */ }
  // Auftrag 30: persönliche Reaktion auf harte Wochen und Erholung (bestimmt Rhythmus 2+1/3+1 und Tiefe der Erholungswochen)
  try { const r = personalResponse(ctx.state, C.applyAdjustments(ctx.baseWeeks || [], ctx.state.adjustments || {}), today); L.push('PERSÖNLICHE REAKTION: ' + r.text); } catch (e) { /* ohne */ }
  L.push('## Werte (Schlaf h / HFV / Ruhepuls / Temp-Abw. / Ampel)');
  L.push('AMPEL HEUTE: ' + readinessContextLine(readinessOf(ctx)));
  const hist = ctx.readinessWithheld ? (ctx.state.trend || []).filter((p: any) => p && p.date <= today && p.date >= C.addDays(today, -Math.min(days, 21))).map((p: any) => ({ date: p.date, ill: false, level: null, score: null })) : C.readinessHistory(ctx.state.trend, ctx.state.illnessPeriods, today, Math.min(days, 21), readinessFallback(ctx));
  hist.forEach(h => {
    const v = (ctx.state.trend || []).find((x: any) => x && x.date === h.date);
    if (!v) return;
    const amp = h.ill ? 'krank' : h.level == null ? '–' : ['grün', 'gelb', 'rot', '–'][h.level];
    L.push(`${d2(h.date)}: ${v.sleepHours ?? '–'} / ${v.hrv ?? '–'} / ${v.restingHR ?? '–'} / ${v.bodyTemp ?? '–'} / ${amp}${h.score != null ? ' ' + h.score : ''}${v.illness ? ` („${String(v.illness).slice(0, 80)}“)` : ''}`);
  });
  const ill = (ctx.state.illnessPeriods || []).filter((x: any) => x && (!x.end || x.end >= C.addDays(today, -60)));
  if (ill.length) L.push('## Krankheiten: ' + ill.map((x: any) => `${d2(x.start)}-${x.end ? d2(x.end) : 'läuft'}${x.note ? ' ' + x.note : ''}`).join('; '));
  const adj = Object.values(ctx.state.adjustments || {}).filter((a: any) => a && a.date >= C.addDays(today, -14)).sort((a: any, b: any) => (a.createdAt || 0) - (b.createdAt || 0));
  if (adj.length) { L.push('## Anpassungen der App (14 Tage)'); adj.forEach((a: any) => L.push(`- ${d2(a.date)} ${a.what || ''}${a.reason ? ' (' + a.reason + ')' : ''}${a.undone ? ' [rückgängig]' : ''}`)); }
  if (opts.scores && opts.scores.length) L.push('## Leistungs-Scores (heuristische Orientierung von 0 bis 100; Datenbasis und Unsicherheit beachten): ' + opts.scores.map((s: any) => `${SPORT[s.sport]} ${s.measured == null ? 'noch keine gemessene Leistung; angezeigter Schätzwert ' : ''}${s.score}${s.provisional ? ' (vorläufig)' : ''}${s.rangeText ? ' (' + s.rangeText + ')' : ''}${s.confText ? '; ' + s.confText : ''}${s.why?.length ? '; Gründe: ' + s.why.slice(0, 3).join('; ') : ''}${s.counted ? '; berücksichtigte Einheiten: ' + s.counted.length : ''}${s.gains && s.gains[0] ? ` (am meisten bringt: ${s.gains[0].text})` : ''}`).join(', '));
  const notes = Object.values(ctx.state.coachNotes || {}).filter((n: any) => n && !n.deleted);
  if (notes.length) { L.push('## Coach-Notizen'); notes.forEach((n: any) => L.push('- ' + n.text)); }
  const mg = mainGoal(ctx.goals, today);
  if (opts.question) { L.push('## Meine Frage'); L.push(opts.question); }
  if (opts.forShare) { L.push(''); L.push(PLAN_FORMAT_HINT); }
  void mg;
  return plainText(L.join('\n')); // Auftrag 47: auch der KI-Kontext in einfacher Sprache
}

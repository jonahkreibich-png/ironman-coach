import { storage as localStorage } from "../persistence";
import { wattSetting } from '../../../shared/bikespeed';
/* Start ohne Daten und Fragebogen (Onboarding): Blöcke mit Fortschritt, überspringbar, Vorbefüllung aus verbundenen Daten,
   Pflichtfragen mit *. Am Ende „Das habe ich verstanden“ mit „Ändern“ (F2), erst dann wird der Plan gebaut.
   Auftrag 4: Zeit pro Tag statt Uhrzeiten, Häufigkeit je Sportart, Teamsport, Wunschzeit je Ziel mit Realismus-Check,
   Können, Fahrrad-Typen, Berücksichtigungen, Zeitfelder mit getrennten Min/Sek-Feldern. */
import { STATE, HAS_PLAN, PLAN_KEY, readPlan, saveState, profile, saveProfile } from '../store';
import { esc, todayStr, parseNum } from '../util';
import { t } from '../../../shared/i18n';
import { on, onChange, ic, field, select, armed, more, sportLabel, timeField, readTime, tfInvalid, tfData, tfHint, durHint, readNumberInput } from '../kit';
import { BLOCKS, visibleBlocks, visibleQuestions, missingRequired, progress, prefillFromData, applyOnboarding, profileFromAnswers, understood, availableDays, goalTarget, DAYLOAD_OPTIONS, TRAINTIME_OPTIONS, BLOCK_FIELDS, PLAN_BLOCKS, type Answers, type Question, type Block } from '../../../shared/onboarding';
import { registerTeamTarget, teamEditor, newTeam } from './teamui';
import { teamsOf, normTeam } from '../../../shared/teamseason';
import { HEALTH_KEYS } from '../../../shared/health';
import { COUNTRIES, DE_STATES } from '../../../shared/holidays';
import { geocodePlace } from '../weather';
import { isMinor } from '../../../shared/profile';
import { GOALS, type GoalType } from '../../../shared/goals';
import { currentStages, replanFuture, replanFrom } from '../replan';
import { goalAllowed } from '../../../shared/rules';
import { realism } from '../../../shared/goalcheck';
import { parseBackupText, isBackup, isPlan, applyBackup } from '../backup';
import { connectPanel, installSteps } from './daten';
import { connectList } from './verbindungen';
import { isSyncOn, syncNow, isAdmin } from '../sync';
import { isIOS, isStandalone } from './einstellungen';
import { goalLabel } from './profil';
import { D, invalidate } from '../data';
import { APP } from '../config';
import { nav } from '../nav';
import { toast } from '../toast';
import { gridHtml, listHtml, addHtml, registerTarget, conflictsHtml, weekHtml } from './rules';
import { recoveryBanner } from './intro';

const DOW = [1, 2, 3, 4, 5, 6, 0];
/* Regeln im Fragebogen: Wochenraster und Sätze landen in den Antworten (answers.rules, answers.notes) */
registerTarget('ob', {
  get: () => { const a = draft().answers; const notes = Array.isArray(a.notes) ? a.notes : String(a.notes || '').split(/\n+/).map((x: string) => x.trim()).filter(Boolean);
    const tl = a.teamYes ? obTeams(a) : [];
    return { notes, rules: Array.isArray(a.rules) ? a.rules : [], dayLoad: a.dayLoad || {}, sports: a.sports || [], team: tl.length ? { name: tl.map(x => x.name).join(' und '), trainingDays: [...new Set(tl.flatMap(x => x.trainingDays || []))], gameDays: [...new Set(tl.flatMap(x => x.gameDays || []))] } : null,
      weeklyHours: a.weeklyHours, weeklyHoursSet: a.weeklyHoursSet, maxDayHours: a.maxDayHours, freq: a.freq }; },
  setWeek: patch => { Object.assign(draft().answers, patch); saveState(); nav.rerender(); },
  set: next => { const a = draft().answers; a.notes = next.notes; a.rules = next.rules; saveState(); nav.rerender(); },
  setFreq: (sport, n) => { const a = draft().answers; a.freq = { ...(a.freq || {}), [sport]: [n, n] }; saveState(); nav.rerender(); }
});
/* Auftrag 44: full = auch die optionalen Blöcke; single = nur ein Block ändern (aus Profil, Mehr oder einer „Ergänzen“-Karte) */
type Draft = { answers: Answers; block: number; done?: boolean; confirmed?: boolean; full?: boolean; single?: string | null };
const draft = (): Draft => (STATE.onboarding = STATE.onboarding || { answers: {}, block: 0 });
const blocksOf = (d: Draft): Block[] => d.single ? BLOCKS.filter(b => b.id === d.single) : visibleBlocks(d.answers, !!d.full);
/* Teams im Fragebogen: neue Liste (a.teams) oder alte Einzel-Antworten */
function obTeams(a: Answers): any[] {
  if (Array.isArray(a.teams)) return a.teams;
  if (!a.teamYes) return [];
  const games = a.teamGames === false ? [] : (a.teamGameDays || []).map(Number);
  return [normTeam({ name: String(a.teamName || 'Teamsport'), trainingDays: (a.teamTrainingDays || []).map(Number), trainingMinutes: +a.teamTrainingMinutes || 90, gameDays: games, gameMinutes: games.length ? +a.teamGameMinutes || 90 : 0, seasonFrom: a.teamSeasonFrom || null, seasonTo: a.teamSeasonTo || null })];
}
registerTeamTarget('ob', { list: () => { const a = draft().answers; const l = obTeams(a); return l.length ? l : [newTeam()]; }, set: list => { const a = draft().answers; a.teams = list; saveState(); nav.rerender(); } });
/* Auftrag 44: einen einzelnen Block ändern (Profil → Angaben, Mehr, „Ergänzen“-Karte). Danach passt sich der Plan an, ohne alles neu zu erstellen. */
export function startSingle(blockId: string): void {
  STATE.onboarding = { answers: { ...fromProfile() }, block: 0, single: blockId, full: true };
  saveState(); nav.go('mehr:onboarding');
}

/* ---------- Start (noch kein Plan) ---------- */
export function renderWelcome(): string {
  const needInstall = isIOS() && !isStandalone();
  const d = STATE.onboarding;
  return `<div class="welcome stack">${recoveryBanner()}
    <div style="text-align:center;margin:var(--s4) 0 var(--s2)"><img src="icons/icon-192.png" alt="" draggable="false" width="72" height="72" style="border-radius:18px"><h1 style="margin:var(--s2) 0 4px">${esc(APP.name)}</h1><div class="muted">${esc(t('welcome.tagline'))}</div></div>
    ${needInstall ? `<div class="card stack"><div class="lbl">${esc(t('welcome.step1'))}</div><div class="hint">${esc(t('welcome.installFirst'))}</div>${installSteps()}</div>` : ''}
    <div class="card stack"><div class="lbl">${esc(t('welcome.newTitle'))}</div><div class="hint">${esc(t('welcome.newHint'))}</div><button class="btn block" data-act="ob-start">${ic('wand')} ${esc(t(d && Object.keys(d.answers || {}).length ? 'welcome.continue' : 'welcome.newBtn'))}</button></div>
    ${isSyncOn() ? `<div class="banner info"><b>${esc(t('welcome.connectedNoData'))}</b><br>${esc(t(isAdmin() ? 'welcome.connectedNoDataHint' : 'welcome.connectedNoDataUser'))}</div><button class="btn ghost" data-act="sync-recheck">${ic('sync')} ${esc(t('welcome.recheck'))}</button>` : `<div class="card stack"><div class="lbl">${esc(t('welcome.haveTitle'))}</div>${connectPanel()}</div>`}
    <div class="card">${more(t('welcome.backupTitle'), `<div class="hint">${esc(t('welcome.backupHint'))}</div><textarea class="inp" id="bk-in" rows="3" placeholder="${esc(t('data.restorePh'))}" style="font-family:ui-monospace,Menlo,monospace;font-size:11px"></textarea>
      <div class="row"><button class="btn" data-act="welcome-load">${esc(t('welcome.load'))}</button><label class="btn ghost" for="bk-file">${esc(t('data.pickFile'))}</label><input type="file" id="bk-file" data-ch="bk-file" accept="application/json,.json,.txt,text/plain" hidden></div>`)}</div>
    <div class="hint" style="text-align:center">${esc(t('welcome.privacy'))}</div>
    <button class="link" data-act="go-sub" data-sub="feedback" style="align-self:center">${esc(t('sub.feedback'))}</button></div>`;
}
on('welcome-load', async () => {
  const raw = ((document.getElementById('bk-in') as HTMLTextAreaElement)?.value || '').trim();
  if (!raw) { toast(t('data.restoreEmpty')); return; }
  let data: any; try { data = parseBackupText(raw); } catch (e) { toast(t('data.restoreInvalid')); return; }
  if (!isBackup(data)) { toast(t('data.restoreNoBackup')); return; }
  if (!isPlan(data.plan)) { toast(t('welcome.noPlanInBackup')); return; }
  await applyBackup(data);
});
on('ob-start', () => { const d = draft(); if (!Object.keys(d.answers).length) { d.answers = { ...prefillFromData(D().activities, STATE.trend, todayStr()), ...fromProfile() }; d.block = 0; d.done = false; } saveState(); nav.go('mehr:onboarding'); });

/* Bekanntes aus dem Profil übernehmen (beim erneuten Durchlaufen) */
function fromProfile(): Answers {
  if (!STATE.profile) return {};
  const p = profile(); const a: Answers = { ...(p.answers || {}) };
  if (p.birthYear) a.birthYear = p.birthYear; if (p.heightCm) a.heightCm = p.heightCm; if (p.weightKg) a.weightKg = p.weightKg;
  if (p.sex) a.sex = p.sex; a.sports = p.sports.filter(s => s !== 'football'); a.weeklyHours = p.weeklyHours; a.maxDayHours = p.maxDayHours;
  if (Object.keys(p.dayLoad || {}).length) a.dayLoad = p.dayLoad;
  if (Object.keys(p.freq || {}).length) a.freq = p.freq;
  // Auftrag 44: alle Teams bzw. Gruppentermine (mit Saison und Pausen); alte Einzel-Antworten weg, damit nichts doppelt gilt
  { const tl = teamsOf(p as any).map(normTeam); delete a.teamName; delete a.teamTrainingDays; delete a.teamTrainingMinutes; delete a.teamGames; delete a.teamGameDays; delete a.teamGameMinutes; delete a.teamSeasonFrom; delete a.teamSeasonTo;
    if (tl.length) { a.teamYes = true; a.teams = tl; } else { a.teams = []; a.teamYes = Object.keys(p.answers || {}).length ? false : undefined; } }
  // Auftrag 44: Gesundheits-Check, Trainingszeit, Ort, Feiertage, Kraft, Ernährung
  if (p.health) HEALTH_KEYS.forEach(k => { if (typeof (p.health as any)[k] === 'boolean') a['hq_' + k] = (p.health as any)[k]; });
  a.timeOfDay = p.timeOfDay || ''; if (p.timeOfDayAt) (a as any).timeOfDayAt = p.timeOfDayAt; if (p.trainTimes) a.trainTimes = { ...p.trainTimes };
  if (p.region) a.region = { ...p.region };
  if (p.holidayMode) a.holidayMode = p.holidayMode;
  if (p.strengthSetup) { a.strengthPlace = p.strengthSetup.place || undefined; a.strengthExp = p.strengthSetup.exp || undefined; }
  if (p.nutritionGoal) a.nutritionGoal = p.nutritionGoal;
  if (a.diet === undefined && p.vegetarian) a.diet = 'vegetarian';
  const sk = p.skills || {}; Object.assign(a, { swimCrawl: sk.swimCrawl ?? a.swimCrawl, swimCrawlM: sk.swimCrawlM ?? a.swimCrawlM, swimBreast: sk.swimBreast ?? a.swimBreast, swimGear: sk.swimGear ?? a.swimGear, runContinuousMin: sk.runContinuousMin ?? a.runContinuousMin, bikeLongestMin: sk.bikeLongestMin ?? a.bikeLongestMin });
  if (sk.poolM) a.poolM = String(sk.poolM); if (sk.openWater != null) { a.openWater = sk.openWater; a.openWaterFrom = sk.openWaterFrom != null ? String(sk.openWaterFrom) : a.openWaterFrom; a.openWaterTo = sk.openWaterTo != null ? String(sk.openWaterTo) : a.openWaterTo; }
  if ((p.bikes || []).length) a.bikes = p.bikes; a.powerMeter = p.powerMeter; if (p.trainerType) a.trainerType = p.trainerType;
  // Auftrag 51: Watt-Messung (heute gültiger Stand)
  a.wattOut = wattSetting(p, 'road').mode; if ((p.bikes || []).some(b => b === 'trainer' || b === 'spin')) a.wattIn = wattSetting(p, 'indoor').mode;
  if (Object.keys(p.bests || {}).length) a.bests = p.bests;
  if ((p.notes || []).length) a.notes = p.notes.join('\n');
  if (a.injuries == null) a.injuries = p.injuries || '';
  a.goals = D().goals.filter(g => !g.result).map(g => ({ id: g.id, type: g.type, name: g.name, date: g.date, priority: g.priority, targetTime: g.splits ? null : g.targetTimeSec || null, timeMode: g.splits ? 'split' : 'total', splits: g.splits || undefined }));
  return a;
}

/* ---------- Fragebogen ---------- */
export function renderOnboarding(): string {
  const d = draft();
  if (!Object.keys(d.answers).length) d.answers = { ...prefillFromData(D().activities, STATE.trend, todayStr()), ...fromProfile() };
  if (d.single && !BLOCKS.some(b => b.id === d.single)) d.single = null;
  if (d.done && !d.single) return d.confirmed ? preview() : understoodPage();
  const list = blocksOf(d);
  if (d.block >= list.length) d.block = Math.max(0, list.length - 1);
  const b = list[d.block];
  const a = d.answers;
  const pct = progress(a, !!d.full);
  // Auftrag 44: einen einzelnen Block ändern – ohne Fortschritt und Sprungleiste, mit „Übernehmen“
  if (d.single) return `<div class="stack ob" data-ob-single="${esc(b.id)}">
    <div class="ob-block" data-block="${esc(b.id)}"><h2 style="margin:var(--s3) 0 2px">${esc(b.title)}</h2><div class="hint">${esc(b.intro)}</div></div>
    <div class="card stack">${visibleQuestions(b, a).map(q => question(q, a)).join('')}</div>
    <div class="hint">${esc(t(PLAN_BLOCKS.includes(b.id) && HAS_PLAN ? 'ob.singlePlanHint' : 'ob.singleHint'))}</div>
    <div class="row" style="justify-content:space-between"><button class="btn ghost" data-act="ob-single-cancel">${esc(t('common.cancel'))}</button><button class="btn" data-act="ob-single-apply">${esc(t('ob.singleApply'))}</button></div></div>`;
  return `<div class="stack ob">
    <div class="spread"><span class="lbl">${esc(t('ob.block', { i: d.block + 1, n: list.length }))}</span><span class="xs muted">${esc(t('ob.progress', { p: pct }))}</span></div>
    <div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><i style="width:${pct}%"></i></div>
    <div class="ob-block" data-block="${esc(b.id)}"><h2 style="margin:var(--s3) 0 2px">${esc(b.title)}</h2><div class="hint">${esc(b.intro)}</div></div>
    <div class="card stack">${visibleQuestions(b, a).map(q => question(q, a)).join('')}</div>
    <div class="hint">${esc(t(b.optional ? 'ob.optionalHint' : 'ob.requiredHint'))}</div>
    <div class="row" style="justify-content:space-between">
      ${d.block > 0 ? `<button class="btn ghost" data-act="ob-back">${ic('back')} ${esc(t('common.back'))}</button>` : '<span></span>'}
      <span class="row" style="gap:8px"><button class="btn ghost" data-act="ob-skip">${esc(t('ob.skip'))}</button><button class="btn" data-act="ob-next">${esc(d.block === list.length - 1 ? t('ob.toSummary') : t('common.next'))}</button></span></div>
    <div class="row" style="justify-content:center;gap:6px;flex-wrap:wrap">${list.map((x, i) => `<button class="chip ${i === d.block ? 'on' : ''}" data-act="ob-jump" data-i="${i}" aria-label="${esc(x.title)}">${i + 1}</button>`).join('')}</div></div>`;
}
const star = (q: Question) => q.required ? ' *' : '';
const DAYS = (sel: number[], q: string) => `<div class="daychips">${DOW.map(d => { const on = sel.includes(d); return `<button class="chip ${on ? 'on' : ''}" aria-pressed="${on}" data-act="ob-day" data-q="${q}" data-d="${d}">${esc(t('dow.' + d))}</button>`; }).join('')}</div>`;
function question(q: Question, a: Answers): string {
  const v = a[q.id]; const lab = esc(q.label) + star(q) + (q.unit ? ` <span class="muted">(${esc(q.unit)})</span>` : '');
  const hint = q.hint ? `<div class="hint">${esc(q.hint)}</div>` : '';
  const pre = (D().activities.length && ['weeklyHoursNow', 'sports', 'runContinuousMin', 'bikeLongestMin', 'swimCrawlM', 'sleep'].includes(q.id) && v != null) ? ` <span class="pill">${esc(t('ob.prefilled'))}</span>` : '';
  switch (q.type) {
    case 'number': return `<div class="fld wide" data-qid="${q.id}"><label for="q-${q.id}">${lab}${pre}</label><input class="inp" id="q-${q.id}" inputmode="decimal" ${q.unit === 'min' ? tfData('min', [0, 86400]) : ''} data-ch="ob-q" data-q="${q.id}" data-t="number" value="${esc(v ?? '')}">${q.unit === 'min' ? tfHint(durHint(v)) : ''}</div>${hint}`;
    case 'text': return `<div class="fld wide" data-qid="${q.id}"><label for="q-${q.id}">${lab}${pre}</label><input class="inp" id="q-${q.id}" data-ch="ob-q" data-q="${q.id}" data-t="text" value="${esc(v ?? '')}"></div>${hint}`;
    case 'date': return `<div class="fld wide" data-qid="${q.id}"><label for="q-${q.id}">${lab}</label><input class="inp" type="date" id="q-${q.id}" data-ch="ob-q" data-q="${q.id}" data-t="text" value="${esc(v ?? '')}"></div>${hint}`;
    case 'notes': return `<div class="fld wide" data-qid="${q.id}"><span class="lab">${lab}</span>${hint}${listHtml('ob')}<div style="margin-top:var(--s2)">${addHtml('ob')}</div></div>`;
    case 'grid': return `<div class="fld wide" data-qid="${q.id}"><span class="lab">${lab}</span>${hint}${gridHtml('ob')}</div>`;
    case 'hoursnow': return hoursNowQ(q, a, lab, pre) + hint;
    case 'week': return `<div class="fld wide" data-qid="${q.id}"><span class="lab">${lab}</span>${hint}${weekHtml('ob')}</div>`;
    case 'select': { const opts = (q.options || []).filter(([k]) => !(q.id === 'nutritionGoal' && k === 'lose' && isMinor({ birthYear: +a.birthYear || null }, todayStr())));
      return `<div class="fld wide" data-qid="${q.id}"><label for="q-${q.id}">${lab}</label><select class="inp" id="q-${q.id}" data-ch="ob-q" data-q="${q.id}">${opts.some(o => o[0] === '') ? '' : `<option value="" ${v == null || v === '' ? 'selected' : ''} disabled>${esc(t('ob.pick'))}</option>`}${opts.map(([k, l]) => `<option value="${esc(k)}" ${String(v ?? '') === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>${hint}`; }
    case 'yesno': return `<div class="fld wide" data-qid="${q.id}"><span class="lab">${lab}</span><div class="seg">${[['1', t('common.yes')], ['0', t('common.no')]].map(([k, l]) => `<button class="${(v === true && k === '1') || (v === false && k === '0') ? 'on' : ''}" data-act="ob-yn" data-q="${q.id}" data-v="${k}">${esc(l)}</button>`).join('')}</div></div>${hint}`;
    case 'multi': return `<div class="fld wide" data-qid="${q.id}"><span class="lab">${lab}${pre}</span><div class="chips" style="flex-wrap:wrap">${(q.options || []).map(([k, l]) => { const on = Array.isArray(v) && v.includes(k); return `<button class="chip ${on ? 'on' : ''}" aria-pressed="${on}" data-act="ob-multi" data-q="${q.id}" data-v="${esc(k)}">${esc(l)}</button>`; }).join('')}</div></div>${hint}`;
    case 'days': return `<div class="fld wide" data-qid="${q.id}"><span class="lab">${lab}</span>${DAYS(Array.isArray(v) ? v.map(Number) : [], q.id)}</div>${hint}`;
    case 'dayload': return dayLoadQ(q, a) + hint;
    case 'freq': return freqQ(q, a) + hint;
    case 'bests': return bestsQ(q, a) + hint;
    case 'goals': return goalsQ(q, a) + hint;
    case 'connect': return `<div class="fld wide" data-qid="${q.id}"><span class="lab">${lab}</span>${connectList('onboarding')}</div>${hint}`;
    // Auftrag 44: Teams mit Saison und Pausen (derselbe Baustein wie in den Berücksichtigungen)
    case 'teams': return `<div class="fld wide" data-qid="${q.id}"><span class="lab">${lab}</span>${teamEditor('ob')}</div>${hint}`;
    case 'traintimes': return trainTimesQ(q, a, lab) + hint;
    case 'region': return regionQ(q, a, lab) + hint;
    default: return `<div class="hint">${lab}</div>`;
  }
}
/* Stunden bisher (Auftrag 11): Zahl, Rechner „Anzahl × Dauer“, „Weiß ich nicht“; aus Uhr/intervals.icu vorbefüllt */
function hoursNowQ(q: Question, a: Answers, lab: string, pre: string): string {
  const unknown = a.weeklyHoursNow === 'unknown';
  const c = a._calc || { n: 3, min: 45 };
  const h = Math.round(c.n * c.min / 60 * 10) / 10;
  return `<div class="fld wide" data-qid="${q.id}"><label for="q-${q.id}">${lab}${pre}</label>
    <div class="row" style="gap:8px;align-items:center"><input class="inp" id="q-${q.id}" inputmode="decimal" style="max-width:110px" data-ch="ob-q" data-q="${q.id}" data-t="number" value="${esc(unknown ? '' : a.weeklyHoursNow ?? '')}" placeholder="${esc(unknown ? t('ob.hnUnknownPh') : 'z. B. 3')}">
    <button class="chip ${unknown ? 'on' : ''}" aria-pressed="${unknown}" data-act="ob-hn-unknown">${esc(t('ob.hnUnknown'))}</button></div>
    <div class="card flat tight stack" data-hn-calc><div class="small">${esc(t('ob.hnCalc'))}</div>
      <div class="row" style="gap:6px;align-items:center;flex-wrap:wrap"><input class="inp" style="max-width:64px" inputmode="numeric" aria-label="${esc(t('ob.hnTimes'))}" data-ch="ob-hn" data-k="n" value="${c.n}"><span>× ${esc(t('ob.hnPerWeek'))}</span><input class="inp" style="max-width:72px" inputmode="numeric" aria-label="${esc(t('ob.hnMinutes'))}" data-ch="ob-hn" data-k="min" value="${c.min}"><span>min ≈ <b data-hn-result>${String(h).replace('.', ',')} h</b></span>
      <button class="btn ghost sm" data-act="ob-hn-take">${esc(t('ob.hnTake'))}</button></div></div></div>`;
}
/* Auftrag 44: übliche Trainingszeit – meistens … und je Wochentag anders (optional) */
function trainTimesQ(q: Question, a: Answers, lab: string): string {
  const tt = a.trainTimes || {};
  const per = Object.values(tt).some(Boolean);
  return `<div class="fld wide" data-qid="${q.id}"><label for="q-tod">${lab}</label><select class="inp" id="q-tod" data-ch="ob-tod">${TRAINTIME_OPTIONS.map(([k, l]) => `<option value="${k}" ${String(a.timeOfDay || '') === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
    ${more(t('ob.ttPerDay'), `<div class="fgrid" data-traintimes>${DOW.map(d => `<div class="fld"><label for="q-tt-${d}">${esc(t('dow.' + d))}</label><select class="inp" id="q-tt-${d}" data-ch="ob-ttd" data-d="${d}">${[['', t('ob.ttSame')], ...TRAINTIME_OPTIONS.slice(1)].map(([k, l]) => `<option value="${k}" ${String((tt as any)[d] || '') === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>`).join('')}</div>`, per)}</div>`;
}
/* Auftrag 44: Land, Bundesland (Feiertage) und grober Ort (Wetter) */
function regionQ(q: Question, a: Answers, lab: string): string {
  const r = a.region || {};
  return `<div class="fld wide" data-qid="${q.id}"><span class="lab">${lab}</span><div class="fgrid">
    ${select('q-country', t('cons.country'), r.country || '', [['', t('cons.countryNone')], ...COUNTRIES.map(([k, l]) => [k, l] as [string, string])], 'data-ch="ob-region" data-k="country"')}
    ${r.country === 'DE' ? select('q-state', t('cons.state'), r.state || '', [['', '–'], ...DE_STATES], 'data-ch="ob-region" data-k="state"') : ''}
    ${field('q-place', t('cons.place'), r.place || '', { placeholder: t('cons.placePh'), data: 'data-ch="ob-place"' })}</div>
    <div class="xs muted" data-place-status>${esc(r.place ? (r.lat != null ? t('cons.placeOk', { p: r.place }) : t('cons.placeUnknown')) : t('cons.placeHint'))}</div></div>`;
}
/* B1: pro Tag kurz/mittel/lang statt Uhrzeiten */
function dayLoadQ(q: Question, a: Answers): string {
  const dl = a.dayLoad || {};
  return `<div class="fld wide" data-qid="${q.id}"><span class="lab">${esc(q.label)}${star(q)}</span><div class="dl-grid">${DOW.map(d => `<b class="small">${esc(t('dow.' + d))}</b><div class="seg" role="group" aria-label="${esc(t('dow.' + d))}">${DAYLOAD_OPTIONS.map(([k]) => `<button class="${(+(dl[d] || 0)) === k ? 'on' : ''}" aria-pressed="${(+(dl[d] || 0)) === k}" data-act="ob-dl" data-d="${d}" data-v="${k}">${esc(t('ob.dl' + k))}</button>`).join('')}</div>`).join('')}</div>
    <div class="xs muted">${esc(t('ob.dlLegend'))}</div></div>`;
}
/* B2: wie oft pro Woche je Sportart, mit verfügbaren Tagen */
function freqQ(q: Question, a: Answers): string {
  const sports = (a.sports || []).filter((s: string) => ['swim', 'bike', 'run', 'strength'].includes(s));
  if (!sports.length) return `<div class="hint">${esc(t('ob.freqNoSports'))}</div>`;
  const days = availableDays(a);
  const f = a.freq || {};
  const def: Record<string, [number, number]> = { run: [2, 3], bike: [1, 2], swim: [1, 2], strength: [1, 2] };
  return `<div class="fld wide" data-qid="${q.id}"><span class="lab">${esc(q.label)}</span><div class="hint">${esc(t('ob.freqDays', { n: days }))}</div>${sports.map((s: string) => { const v = f[s] || def[s]; return `<div class="freq-row"><span>${esc(sportLabel(s))}</span><span class="stepper"><button class="btn ghost sm" data-act="ob-freq" data-s="${s}" data-d="-1" aria-label="${esc(t('ob.less'))}">−</button><b data-freq="${s}">${v[0] === v[1] ? v[0] : `${v[0]}-${v[1]}`}×</b><button class="btn ghost sm" data-act="ob-freq" data-s="${s}" data-d="1" aria-label="${esc(t('ob.more'))}">+</button></span></div>`; }).join('')}
    <div class="xs muted">${esc(t('ob.freqHint'))}</div></div>`;
}
const FREQ_STEPS: [number, number][] = [[0, 0], [1, 1], [1, 2], [2, 2], [2, 3], [3, 3], [3, 4], [4, 4], [4, 5], [5, 5], [5, 6], [6, 6], [7, 7]];
/* Bestzeiten (Auftrag 39: ein Feld, Ziffern ohne Doppelpunkt; Grenzen machen „1:45“ beim Halbmarathon eindeutig) */
const BEST_LIM: Record<string, [number, number]> = { run5k: [600, 7200], run10k: [1200, 14400], runHalf: [3000, 21600], runMarathon: [6000, 36000], swim400: [180, 1800] };
function bestsQ(q: Question, a: Answers): string {
  const b = a.bests || {};
  const rows: [string, string, 'ms' | 'hms'][] = [];
  if ((a.sports || []).includes('run')) rows.push(['run5k', '5 km', 'hms'], ['run10k', '10 km', 'hms'], ['runHalf', t('goal.run_half'), 'hms'], ['runMarathon', t('goal.run_marathon'), 'hms']);
  if ((a.sports || []).includes('swim')) rows.push(['swim400', '400 m ' + t('ob.crawl'), 'ms']);
  return `<div class="fld wide" data-qid="${q.id}"><span class="lab">${esc(q.label)}</span><div class="fgrid">${rows.map(([k, l, kind]) => timeField('qb-' + k, l, typeof b[k] === 'number' ? b[k] : null, kind, `data-ch="ob-best" data-k="${k}"`, { lim: BEST_LIM[k] })).join('')}</div></div>`;
}
/* B4: Ziele mit eigener Wunschzeit, Triathlon gesamt oder je Disziplin, Realismus direkt sichtbar */
function goalsQ(q: Question, a: Answers): string {
  const list: any[] = Array.isArray(a.goals) ? a.goals : [];
  const age = parseNum(a.birthYear) ? +todayStr().slice(0, 4) - +a.birthYear : null;
  const prof = obProfile(a);
  return `<div class="fld wide" data-qid="${q.id}"><span class="lab">${esc(q.label)}${star(q)}</span>${list.map((g, i) => {
    const al = goalAllowed(g.type, age);
    const tri = GOALS[g.type as GoalType] && GOALS[g.type as GoalType].group === 'tri' && g.type !== 'duathlon' && g.type !== 'aquathlon';
    const target = goalTarget(g);
    const r = g.date ? realism({ ...g, targetTimeSec: target }, prof, todayStr()) : null;
    const legs = tri ? ['swim', 'bike', 'run'] : [];
    return `<div class="card flat tight stack" data-gi="${i}">
      <div class="fgrid">${select('og-type-' + i, t('goal.type'), g.type, (Object.keys(GOALS) as GoalType[]).map(k => [k, goalLabel(k)] as [string, string]), `data-ch="ob-goal" data-k="type" data-i="${i}"`)}
      ${field('og-date-' + i, t('goal.date'), g.date || '', { type: 'date', data: `data-ch="ob-goal" data-k="date" data-i="${i}"` })}
      ${select('og-prio-' + i, t('goal.priority'), g.priority || (i ? 'B' : 'A'), [['A', t('goal.prioA')], ['B', t('goal.prioB')], ['C', t('goal.prioC')]], `data-ch="ob-goal" data-k="priority" data-i="${i}"`)}
      ${field('og-name-' + i, t('goal.name'), g.name || '', { placeholder: goalLabel(g.type), data: `data-ch="ob-goal" data-k="name" data-i="${i}"` })}</div>
      ${g.type !== 'fitness' ? `${tri ? `<div class="seg" role="group">${[['total', t('ob.timeTotal')], ['split', t('ob.timeSplit')]].map(([k, l]) => `<button class="${(g.timeMode || 'total') === k ? 'on' : ''}" data-act="ob-goal-mode" data-i="${i}" data-v="${k}">${esc(l)}</button>`).join('')}</div>` : ''}
        ${tri && g.timeMode === 'split' ? `<div class="fgrid">${legs.map(s => timeField(`og-sp-${i}-${s}`, sportLabel(s), (g.splits || {})[s], 'hms', `data-ch="ob-goal-split" data-i="${i}" data-s="${s}"`, { lim: [120, 48 * 3600] })).join('')}</div>`
          : timeField('og-time-' + i, t('ob.wishTime', { name: g.name || goalLabel(g.type) }), typeof g.targetTime === 'number' ? g.targetTime : target, 'hms', `data-ch="ob-goal-time" data-i="${i}"`, { wide: true, hint: t('ob.wishHint'), lim: [300, 48 * 3600] })}
        ${r ? `<div class="banner ${r.ok === false ? 'warn' : 'info'}" data-realism="${i}">${esc(r.text)}</div>` : ''}` : ''}
      ${!al.ok ? `<div class="banner warn">${esc(al.msg || '')}</div>` : ''}<button class="link" data-act="ob-goal-del" data-i="${i}">${esc(t('common.remove'))}</button></div>`; }).join('')}
    <button class="btn ghost" data-act="ob-goal-add">${ic('plus')} ${esc(t('ob.addGoal'))}</button></div>`;
}

/* ---------- F2: „Das habe ich verstanden“ ---------- */
function understoodPage(): string {
  const d = draft(); const a = d.answers;
  const list = blocksOf(d); const idx = (id: string) => { const i = list.findIndex(b => b.id === id); return i >= 0 ? i : 0; };
  const miss = missingRequired(a, !!d.full);
  // Auftrag 44: kurzer Anfang – die optionalen Teile kann man jetzt oder später ergänzen
  const opt = visibleBlocks(a, true).filter(b => b.optional);
  const moreCard = !d.full && opt.length ? `<div class="card stack" data-ob-more><div class="lbl">${esc(t('ob.moreTitle'))}</div><div class="hint">${esc(t('ob.moreHint', { list: opt.map(b => b.title).join(', ') }))}</div><button class="btn ghost" data-act="ob-full">${ic('plus')} ${esc(t('ob.moreBtn'))}</button></div>` : '';
  if (miss.length) return `<div class="stack"><div class="card stack"><div class="lbl">${esc(t('ob.missingTitle'))}</div><ul class="small" style="padding-left:18px;margin:0">${miss.map(m => `<li><button class="link" data-act="ob-jump" data-i="${idx(m.block)}">${esc(m.q.label)}</button></li>`).join('')}</ul></div>${moreCard}</div>`;
  const u = understood(a, todayStr());
  return `<div class="stack understood"><h2 style="margin:var(--s2) 0 0">${esc(t('ob.understoodTitle'))}</h2><div class="hint">${esc(t('ob.understoodHint'))}</div>
    <div class="list">${u.map(x => `<div class="li" data-u="${esc(x.label)}"><span class="grow"><span class="lbl">${esc(x.label)}</span><br><span class="t">${esc(x.text)}</span></span><button class="btn ghost sm" data-act="ob-jump-id" data-id="${esc(x.block)}">${esc(t('ob.change'))}</button></div>`).join('')}</div>
    ${moreCard}
    <button class="btn block" data-act="ob-confirm">${ic('wand')} ${esc(t('ob.buildPlan'))}</button></div>`;
}

/* ---------- Ende: Plan-Vorschau ---------- */
let RESULT: ReturnType<typeof applyOnboarding> | null = null;
function preview(): string {
  const a = draft().answers;
  // vorhandener Plan: fortsetzen statt neu beginnen (Auftrag 7)
  // gilt ab heute (ab 18 Uhr ab morgen), Auftrag 11
  const from = replanFrom();
  // Auftrag 44: wer den ganzen Fragebogen durchgegangen ist, bekommt keine „Ergänzen“-Karten für diese Teile
  if (draft().full) { a.alltagDone = true; a.foodDone = true; a.devicesDone = true; }
  RESULT = applyOnboarding(a, todayStr(), STATE.profile ? profile() : undefined, HAS_PLAN ? { old: readPlan(), state: STATE, adjustments: STATE.adjustments || {}, stages: currentStages(), from } : { from });
  const g = RESULT.gen;
  return `<div class="stack"><h2 style="margin:var(--s2) 0 0">${esc(t('ob.planTitle'))}</h2>
    ${RESULT.warnings.map(w => `<div class="banner warn">${esc(w)}</div>`).join('')}
    ${g ? conflictsHtml('ob', g.conflicts) : ''}
    ${g ? `<div class="card stack"><div class="lbl">${esc(t('ob.summary'))}</div>${g.summary.map(s => `<p class="small" style="margin:0">${esc(s)}</p>`).join('')}</div>
      <div class="card stack plan-explain"><div class="lbl">${esc(t('plan.explain'))}</div>${(g.plan.meta.explain || []).map((s: string) => `<p class="small">${esc(s)}</p>`).join('')}</div>
      ${RESULT.continued ? `<div class="banner good" data-continued>${esc(t('ob.continued'))}</div>` : ''}
      ${more(t(RESULT.continued ? 'ob.nextWeeks' : 'ob.firstWeeks'), g.plan.weeks.filter((w: any) => (w.endDate || w.startDate) >= from).slice(0, 2).map((w: any) => `<div class="lbl" style="margin-top:var(--s2)">${esc(w.headline || t('plan.weekShort', { n: w.weekNumber }))} · ${esc(w.focus || '')}</div>${w.days.filter((d: any) => d.date >= from).map((d: any) => `<div class="kv small"><span>${esc(t('dow.' + new Date(d.date + 'T12:00:00').getDay()))}</span><span style="text-align:right">${esc(d.sessions.filter((s: any) => s.sport !== 'rest').map((s: any) => s.title + (s.plannedMinutes && !/\d+ min/.test(s.title) ? ` (${s.plannedMinutes} min)` : '')).join(', ') || t('heute.restDay'))}</span></div>`).join('')}`).join(''))}
      ${g.dropped.length ? `<div class="hint">${esc(t('ob.dropped', { list: [...new Set(g.dropped.slice(0, 4))].join('; ') }))}</div>` : ''}
      ${g.violations.filter(v => v.rule !== 'age').length ? `<div class="hint">${esc(t('ob.checked', { n: g.violations.length }))}</div>` : `<div class="hint">${esc(t('ob.rulesOk'))}</div>`}`
      : `<div class="card"><div class="hint">${esc(t('ob.noGoal'))}</div></div>`}
    <button class="btn block" data-act="ob-apply">${esc(g ? (HAS_PLAN ? t('ob.applyReplace') : t('ob.apply')) : t('ob.saveProfile'))}</button>
    <button class="btn ghost" data-act="ob-edit">${esc(t('ob.edit'))}</button></div>`;
}

/* ---------- Aktionen ---------- */
const A = () => draft().answers;
const redraw = () => { saveState(); nav.rerender(); };
const top = () => window.scrollTo(0, 0);
const lastIdx = () => blocksOf(draft()).length - 1;
on('ob-next', () => { const d = draft(); if (d.block >= lastIdx()) { d.done = true; d.confirmed = false; } else d.block++; redraw(); top(); });
on('ob-skip', () => { const d = draft(); if (d.block >= lastIdx()) { d.done = true; d.confirmed = false; } else d.block++; redraw(); top(); });
on('ob-back', () => { const d = draft(); d.block = Math.max(0, d.block - 1); redraw(); top(); });
on('ob-jump', el => { const d = draft(); d.block = Math.max(0, +el.dataset.i!); d.done = false; d.confirmed = false; redraw(); top(); });
/* Auftrag 44: Sprung zu einem Block nach Name (aus der Zusammenfassung; optionaler Block → vollständiger Fragebogen) */
on('ob-jump-id', el => { const d = draft(); const id = el.dataset.id!; const b = BLOCKS.find(x => x.id === id); if (b && b.optional) d.full = true; const i = blocksOf(d).findIndex(x => x.id === id); d.block = Math.max(0, i); d.done = false; d.confirmed = false; redraw(); top(); });
on('ob-full', () => { const d = draft(); d.full = true; const i = blocksOf(d).findIndex(b => b.optional); d.block = Math.max(0, i); d.done = false; d.confirmed = false; redraw(); top(); });
on('ob-single-cancel', () => { delete STATE.onboarding; saveState(); nav.go(HAS_PLAN ? 'mehr:profil' : 'mehr'); });
/* Einzelnen Block übernehmen: nur die Felder dieses Blocks ins Profil, dann den Plan anpassen (nicht neu erstellen) */
on('ob-single-apply', () => {
  const d = draft(); const id = d.single; if (!id) return;
  const a = d.answers; const today = todayStr();
  const miss = missingRequired(a, true).filter(m => m.block === id);
  if (miss.length) { toast(t('ob.singleMissing', { q: miss[0].q.label })); return; }
  const cur = profile(); const r = profileFromAnswers(a, today, cur);
  const next: any = { ...cur, answers: { ...(cur.answers || {}), ...a, [id + 'Done']: true } };
  for (const k of BLOCK_FIELDS[id] || []) next[k] = (r.profile as any)[k];
  saveProfile(next);
  if (id === 'goal' && r.goals.length) { const g: any = {}; Object.values(STATE.goals || {}).forEach((x: any) => { if (x && x.result) g[x.id] = x; }); r.goals.forEach(x => { g[x.id] = { ...((STATE.goals || {})[x.id] || {}), ...x, createdAt: ((STATE.goals || {})[x.id] || {}).createdAt || Date.now() }; }); STATE.goals = g; }
  delete STATE.onboarding; saveState(); invalidate();
  const title = (BLOCKS.find(b => b.id === id) || { title: id }).title;
  if (HAS_PLAN && PLAN_BLOCKS.includes(id)) {
    const res = replanFuture(t('ob.singleReason', { b: title }), t('ob.singleWhy', { b: title }), id === 'test' && a.wantTests ? { needTests: { run: next.sports.includes('run'), bike: next.sports.includes('bike'), swim: next.sports.includes('swim') } } : undefined);
    toast(res.ok ? t('ob.singleDone') : res.msg);
  } else toast(t('common.saved'));
  r.warnings.filter(w => /ärztlich/.test(w)).forEach(w => toast(w));
  nav.go(HAS_PLAN ? 'mehr:profil' : 'mehr');
});
onChange('ob-tod', el => { A().timeOfDay = (el as HTMLSelectElement).value; (A() as any).timeOfDayAt = todayStr(); saveState(); });
onChange('ob-ttd', el => { const a = A(); const v = (el as HTMLSelectElement).value; const tt = { ...(a.trainTimes || {}) }; if (v) tt[el.dataset.d!] = v; else delete tt[el.dataset.d!]; a.trainTimes = tt; saveState(); });
onChange('ob-region', el => { const a = A(); const k = el.dataset.k!; const v = (el as HTMLSelectElement).value; const r = { ...(a.region || {}) }; r[k] = v || null; if (k === 'country' && v !== 'DE') r.state = null; a.region = r; redraw(); });
onChange('ob-place', async el => {
  const a = A(); const v = (el as HTMLInputElement).value.trim().slice(0, 60);
  if (!v) { a.region = { ...(a.region || {}), place: null, lat: null, lon: null }; redraw(); return; }
  const g = await geocodePlace(v, (a.region || {}).country || null);
  if (!g) toast(t('cons.placeNotFound'));
  a.region = { ...(a.region || {}), place: g ? g.name : v, lat: g ? g.lat : null, lon: g ? g.lon : null, ...(g && g.country && !(a.region || {}).country ? { country: g.country } : {}) };
  redraw();
});
on('ob-edit', () => { const d = draft(); d.done = false; d.confirmed = false; d.block = 0; redraw(); });
on('ob-confirm', () => { const d = draft(); d.confirmed = true; redraw(); top(); });
onChange('ob-q', el => {
  const v = (el as HTMLInputElement).value; const a = A(); const k = el.dataset.q!;
  // Zahlen nur im erlaubten Bereich (Auftrag 11: Geburtsjahr „197“ wurde angenommen)
  if (el.dataset.t === 'number') {
    // Auftrag 29: dieselbe Prüfung wie überall (Komma/Punkt, Einheit, Tausenderpunkt, verständliche Meldung)
    const q = BLOCKS.flatMap(b => b.questions).find(x => x.id === k);
    const n = readNumberInput(el, { label: q ? q.label.replace(/[?]$/, '') : 'Wert', unit: q && q.unit, min: q && q.min != null ? q.min : -1e9, max: q && q.max != null ? q.max : 1e9, ...(q && /min/.test(q.unit || '') ? { hm: 'min' as const, units: { h: 60 } } : {}), ...(q && q.unit === 'h' ? { hm: 'h' as const } : {}) });
    if (n === undefined) return;
    a[k] = n;
  } else a[k] = v;
  saveState(); if (el.tagName === 'SELECT') nav.rerender();
});
on('ob-hn-unknown', () => { const a = A(); a.weeklyHoursNow = a.weeklyHoursNow === 'unknown' ? null : 'unknown'; redraw(); });
onChange('ob-hn', el => { const a = A(); const v = parseInt((el as HTMLInputElement).value, 10); const c = { ...(a._calc || { n: 3, min: 45 }) }; if (el.dataset.k === 'n') c.n = Math.max(0, Math.min(21, v || 0)); else c.min = Math.max(0, Math.min(600, v || 0)); a._calc = c; saveState(); const r = document.querySelector('[data-hn-result]'); if (r) r.textContent = String(Math.round(c.n * c.min / 60 * 10) / 10).replace('.', ',') + ' h'; });
on('ob-hn-take', () => { const a = A(); const c = a._calc || { n: 3, min: 45 }; a.weeklyHoursNow = Math.round(c.n * c.min / 60 * 10) / 10; redraw(); });
on('ob-yn', el => { A()[el.dataset.q!] = el.dataset.v === '1'; redraw(); });
on('ob-multi', el => { const a = A(); const k = el.dataset.q!; const cur: string[] = Array.isArray(a[k]) ? a[k] : []; a[k] = cur.includes(el.dataset.v!) ? cur.filter(x => x !== el.dataset.v) : [...cur, el.dataset.v!]; redraw(); });
on('ob-day', el => { const a = A(); const k = el.dataset.q!; const d = +el.dataset.d!; const cur: number[] = Array.isArray(a[k]) ? a[k].map(Number) : []; a[k] = cur.includes(d) ? cur.filter(x => x !== d) : [...cur, d].sort(); redraw(); });
on('ob-dl', el => { const a = A(); a.dayLoad = { ...(a.dayLoad || {}), [el.dataset.d!]: +el.dataset.v! }; redraw(); });
on('ob-freq', el => {
  const a = A(); const s = el.dataset.s!; const f = { ...(a.freq || {}) };
  const def: Record<string, [number, number]> = { run: [2, 3], bike: [1, 2], swim: [1, 2], strength: [1, 2] };
  const cur = f[s] || def[s]; let i = FREQ_STEPS.findIndex(x => x[0] === cur[0] && x[1] === cur[1]); if (i < 0) i = 2;
  i = Math.max(0, Math.min(FREQ_STEPS.length - 1, i + +el.dataset.d!)); f[s] = FREQ_STEPS[i]; a.freq = f; redraw();
});
onChange('ob-best', el => { const a = A(); const sec = readTime(el); if (sec != null && isNaN(sec)) { tfInvalid(el); return; } a.bests = { ...(a.bests || {}), [el.dataset.k!]: sec }; saveState(); });
on('ob-goal-add', () => { const a = A(); a.goals = [...(a.goals || []), { id: 'goal-' + Date.now(), type: 'run_10k', name: '', date: '', priority: (a.goals || []).length ? 'B' : 'A', timeMode: 'total' }]; redraw(); });
on('ob-goal-del', el => { const a = A(); a.goals = (a.goals || []).filter((_: any, i: number) => i !== +el.dataset.i!); redraw(); });
on('ob-goal-mode', el => { const g = (A().goals || [])[+el.dataset.i!]; if (!g) return; g.timeMode = el.dataset.v; redraw(); });
onChange('ob-goal', el => { const a = A(); const g = (a.goals || [])[+el.dataset.i!]; if (!g) return; g[el.dataset.k!] = (el as HTMLInputElement).value; redraw(); });
onChange('ob-goal-time', el => { const g = (A().goals || [])[+el.dataset.i!]; if (!g) return; const sec = readTime(el); if (sec != null && isNaN(sec)) { tfInvalid(el); return; } g.targetTime = sec; saveState(); refreshRealism(+el.dataset.i!); });
onChange('ob-goal-split', el => { const g = (A().goals || [])[+el.dataset.i!]; if (!g) return; const sec = readTime(el); if (sec != null && isNaN(sec)) { tfInvalid(el); return; } g.splits = { ...(g.splits || {}), [el.dataset.s!]: sec }; saveState(); refreshRealism(+el.dataset.i!); });
/* Auftrag 24: Ziele kommen im Fragebogen vor den Sportarten. Solange keine gewählt sind, keine Prüfung „Ziel passt zu den Sportarten“
   (sonst fehlte die Einordnung, weil der Entwurf nur den Standard „Laufen“ kennt). */
function obProfile(a: any) { const p = profileFromAnswers(a, todayStr()).profile; return Array.isArray(a.sports) && a.sports.length ? p : { ...p, sports: [] as any }; }
/* Nur den Realismus-Hinweis neu schreiben, damit der Fokus im Zeitfeld bleibt */
function refreshRealism(i: number) {
  const a = A(); const g = (a.goals || [])[i]; const box = document.querySelector(`[data-realism="${i}"]`) as HTMLElement | null; if (!g || !g.date) return;
  const r = realism({ ...g, targetTimeSec: goalTarget(g) }, obProfile(a), todayStr());
  if (box && r) { box.textContent = r.text; box.className = `banner ${r.ok === false ? 'warn' : 'info'}`; }
}
on('ob-apply', el => {
  if (!RESULT) return;
  if (HAS_PLAN && RESULT.gen && !armed(el, t('ob.applySure'))) return;
  const r = RESULT;
  saveProfile({ ...r.profile });
  if (r.goals.length) { const next: any = {}; Object.values(STATE.goals || {}).forEach((g: any) => { if (g && g.result) next[g.id] = g; }); r.goals.forEach(g => { next[g.id] = { ...g, createdAt: Date.now() }; }); STATE.goals = next; }
  delete STATE.onboarding;
  saveState(); invalidate();
  if (!r.gen) { toast(t('common.saved')); nav.go('mehr:profil'); return; }
  const old = readPlan();
  // Vorhandener Plan: fortsetzen (gleicher Weg wie jede Profiländerung), nie neu beginnen. Scores, Verlauf und Erledigtes bleiben.
  if (old && Array.isArray(old.weeks) && old.weeks.length) {
    const res = replanFuture(t('ob.replanReason'), t('ob.replanWhy'), { needTests: r.needTests });
    toast(res.ok ? t('ob.applied') : res.msg);
    setTimeout(() => { location.href = location.pathname + '?go=plan'; }, 700);
    return;
  }
  try { localStorage.setItem(PLAN_KEY, JSON.stringify(r.gen.plan)); } catch (e) { toast(t('common.storageFull')); return; }
  toast(t('ob.applied'));
  setTimeout(() => { location.href = location.pathname + '?go=plan'; }, 700);
});
void saveProfile;

on('sync-recheck', async () => { await syncNow(); toast(t('welcome.stillNoData')); });

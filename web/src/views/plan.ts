import { shortTitle } from '../../../shared/texttidy';
import {renderPlanDashboard} from './plan-dashboard27';
/* Plan: Woche wählen, Tage mit Einheiten, Anpassungen mit Rückgängig. Hauptaktion: Einheit antippen. */
import { STATE, PLAN, UI, saveState, rebuildPlanIndex, currentWeekIdx, findDay, saveUi, effectiveCustomWorkouts, SESS_BY_ID } from '../store';
import { esc, fmtDate, dowShort, dowLong, addDays, todayStr } from '../util';
import { t, num, hours } from '../../../shared/i18n';
import { on, sec, ic, pill, empty, more, ring } from '../kit';
import { metaLine, statusIcon, sessionTitle, plannedHtml, adjLabel, doneLineOf } from './session';
import { editBar, editing, canUndoGroups } from './planedit';
import { sportIc, gearChips } from '../kit';
import { SPORT_COLOR, sportIcon } from '../icons';
import { whatText } from '../planview';
import { duration } from '../../../shared/i18n';
import { newLook } from '../look';
import { isHardSession, isTestSession, sessionMarks, intensityBand, weekLine, MARKS, type Mark } from '../../../shared/intensity';
import { changedOf, effectiveSession, actualSport , actualMetrics } from '../../../shared/results';
import { dayStats, sessState, effStatus } from '../domain';
import { nav } from '../nav';
import { toast } from '../toast';
import { weekMinutes, weekVolume } from '../../../shared/rules';
import { renderTimeline } from './timeline';
import { daySummary, weekSummary } from '../../../shared/plan-summary26';

export function adjustmentGroups() {
  const groups: Record<string, any> = {};
  Object.values(STATE.adjustments || {}).forEach((a: any) => {
    // Auftrag 34: nach dem Neu-Planen stillgelegte Anpassungen (Einheit gibt es nicht mehr) gehören nicht in die Liste
    if (!a || !a.id || a.retired) return;
    const g = a.group || a.id;
    (groups[g] = groups[g] || { id: g, items: [], createdAt: 0, date: a.date }).items.push(a);
    groups[g].createdAt = Math.max(groups[g].createdAt, a.createdAt || 0);
  });
  return Object.values(groups).sort((a: any, b: any) => b.createdAt - a.createdAt);
}

/* Auftrag 18, Punkt 3: Wochenleiste bleibt bei der gewählten Woche (mittig), öffnet bei der aktuellen Woche, Knopf „Heute“.
   Darunter eine Zeile zur Woche (Phase, Ziel, Stunden) und die 7 Tage als kurze Liste; Details beim Antippen der Einheit. */
const isTest = isTestSession;
const liveS = (d: any) => daySummary(d, { ...STATE, customWorkouts: effectiveCustomWorkouts() }).active.map(s => s.session);
function weekChip(x: any, i: number, sel: number, cw: number): string {
  const ss = x.days.flatMap(liveS);
  const test = ss.some(isTest), race = ss.some((s: any) => s.race);
  const sym = (x.isRecoveryWeek ? `<span class="wkc-s">${ic('moon')}</span>` : '') + (test ? `<span class="wkc-s">${ic('target')}</span>` : '') + (race ? `<span class="wkc-s race">${ic('flag')}</span>` : '');
  const lbl = [t('plan.weekShort', { n: x.weekNumber }), fmtDate(x.startDate), t('tl.' + (x.phase || 'base')), x.isRecoveryWeek ? t('plan.symRecovery') : '', test ? t('plan.symTest') : '', race ? t('plan.symRace') : ''].filter(Boolean).join(', ');
  return `<button class="wkc ${i === sel ? 'on' : ''} ${i === cw ? 'now' : ''}" data-act="plan-week" data-i="${i}" role="tab" aria-selected="${i === sel}" aria-label="${esc(lbl)}" title="${esc(lbl)}"><span class="wkc-t"><i class="wkc-dot tl-${esc(x.phase || 'base')}"></i>${esc(t('plan.weekShort', { n: x.weekNumber }))}</span><span class="wkc-d">${esc(shortDate(x.startDate))}</span><span class="wkc-sym">${sym}</span></button>`;
}
const shortDate = (d: string) => `${+d.slice(8)}.${+d.slice(5, 7)}.`;
/* Auftrag 30: kleine Symbole (einheitliche Icons) und Farbstreifen je Intensität – eine Stelle: shared/intensity.ts */
export function marksHtml(marks: Mark[], s: any = null): string {
  // Auftrag 41: Etikett aus dem Netto-Unterschied; ohne echten Unterschied kein Zeichen
  return marks.filter(k => k !== 'adjusted' || !s || !!adjLabel(s)).map(k => { const m = MARKS.find(x => x.key === k)!; const label = k === 'adjusted' && s ? adjLabel(s) || m.label : m.label;
    return `<span class="pr-mark mk-${k}" role="img" aria-label="${esc(label)}" title="${esc(label)}" data-mark="${k}">${ic(m.icon)}</span>`; }).join('');
}
/** Auftrag 54 (1d): Titel nur zwischen Wörtern umbrechen – „100-m-Stücke“ bleibt zusammen */
const keepWords = (t: string) => esc(t).replace(/(\S*\d\S*-\S+)/g, '<span class="nw">$1</span>');
/** Auftrag 54 (1d): ausgefallen (Plan) oder ausgelassen (Nutzer), nicht erledigt */
const isOff = (s: any) => { const x = String(effStatus(s)); return x === 'cancelled' || x === 'skipped'; };
function planRow(s: any): string {
  const st = sessState(s.id);
  const status = effStatus(s);
  // erledigt und anders gemacht: Symbole und Intensität des Gemachten
  const eff = st.completed && changedOf(st) ? effectiveSession(s, st) : s;
  const marks = sessionMarks(eff); const band = intensityBand(eff);
  // Auftrag 38: erledigt → die gemachte Dauer (aus dem Ablauf bzw. eingetragen), sonst die geplante
  // Auftrag 54 (W6): dieselbe Quelle wie Tageskopf, Einheit und Belastung (actualMetrics: Ablauf, Uhr, eingetragen)
  const doneMin = st.completed ? parseFloat(String(actualMetrics(st, st.activityId ? (STATE.activities || {})[st.activityId] : null).min ?? '').replace(',', '.')) : NaN;
  const dur = Number.isFinite(doneMin) && doneMin > 0 ? duration(doneMin) : s.plannedMinutes && !new RegExp('\\b' + s.plannedMinutes + ' min').test(s.title || '') ? duration(s.plannedMinutes) : '';
  // Auftrag 57 (Punkt 5): erledigt mit anderer Dauer – gemacht groß, geplant klein und grau („37 min von 43“)
  const planTxt = Number.isFinite(doneMin) && doneMin > 0 && s.plannedMinutes && duration(s.plannedMinutes) !== dur ? duration(s.plannedMinutes) : '';
  const of = planTxt ? ` <small class="pr-of" data-planned-min="${s.plannedMinutes}">von ${esc(/ min$/.test(dur) && / min$/.test(planTxt) ? planTxt.replace(/ min$/, '') : planTxt)}</small>` : '';
  const check = status === 'done' || status === 'open' || status === 'missed' || status === 'unknown'
    ? `<button class="check sm ${st.completed ? 'on' : ''}" data-act="sess-toggle" data-sid="${esc(s.id)}" aria-pressed="${!!st.completed}" aria-label="${esc(st.completed ? t('sess.undone') : t('sess.done'))}">${ic('check')}</button>` : statusIcon(status);
  const test = marks.includes('test') && !st.completed && status !== 'cancelled';
  // Auftrag 43 (Vorschlag H): ohne Eintrag (nach 3 Wochen unbekannt) grau mit „?“ statt ohne Zeichen
  const unknown = status === 'unknown';
  // Auftrag 54 (1d): ausgefallene bzw. ausgelassene Einheit einzeilig und grau – nur Titel und Dauer, Antippen öffnet die Einheit
  if (isOff(s)) return `<div class="pr wo cancelled pr-off" style="--c:${SPORT_COLOR[s.sport] || 'var(--rest)'}" data-off><button class="pr-b" data-act="sess-open" data-sid="${esc(s.id)}">${sportIc(s.sport)}<span class="pr-t"><span class="t">${esc(sessionTitle(s, st))}</span></span></button><span class="wo-status">${check}</span></div>`;
  return `<div class="pr wo ${unknown ? 'pr-unknown' : ''} ${status === 'cancelled' ? 'cancelled' : ''} ${band ? 'int-' + band : ''} ${test ? 'pr-test' : ''}" style="--c:${SPORT_COLOR[actualSport(s, st)] || 'var(--rest)'}" data-band="${band || ''}"><button class="pr-b" data-act="sess-open" data-sid="${esc(s.id)}">${sportIc(st.completed ? actualSport(s, st) : s.sport)}<span class="pr-t"><span class="t">${keepWords(sessionTitle(s, st))}</span>${plannedHtml(s, st)}${gearChips(s)}${marks.length ? ` <span class="pr-marks">${marksHtml(marks, s)}</span>` : ''}</span>${unknown ? `<span class="pr-q" role="img" aria-label="${esc(t('st.unknown'))}" title="${esc(t('st.unknown'))}" data-unknown>?</span>` : ''}${dur ? `<span class="pr-m">${esc(dur)}${of}</span>` : ''}</button><span class="wo-status">${check}</span></div>`;
}
/* Auftrag 30: Tests deutlich hervorgehoben – eigene Karte mit Ablauf und „frisch sein“ */
function testCard(s: any): string {
  const how = s.spec ? whatText(s) : '';
  return `<div class="pr-testcard" data-test-card><div class="pr-testhead">${ic('target')}<b>${esc(s.sport === 'swim' ? 'Schwimmtest' : s.sport === 'bike' ? 'Radtest' : s.sport === 'run' ? 'Lauftest' : 'Test')}</b></div>${how ? `<div class="xs"><b>Ablauf:</b> ${esc(how)}</div>` : ''}<div class="xs muted">Frisch sein: am Tag davor locker oder frei, gut schlafen, 2–3 h vorher essen. Danach passt die App deine Zonen an.</div></div>`;
}

export function renderPlan(): string {
  if (!PLAN.weeks.length) return empty(t('plan.none'));
  const today = todayStr();
  if (UI.planDate) { const d = findDay(UI.planDate); if (d) UI.planWeek = d.weekIdx; }
  if (UI.planWeek == null || !PLAN.weeks[UI.planWeek]) UI.planWeek = currentWeekIdx();
  const cw = currentWeekIdx();
  const w = PLAN.weeks[UI.planWeek];
  const effectiveState = { ...STATE, customWorkouts: effectiveCustomWorkouts() };
  const summaries = PLAN.weeks.map((week: any) => weekSummary(week, effectiveState));
  const currentSummary = summaries[UI.planWeek];
  const { done, total } = currentSummary;
  const explain: string[] = (PLAN.meta && PLAN.meta.explain) || [];
  // Umfang und Steigerung zur letzten Aufbauwoche (eigenes Training ohne Teamsport)
  const min = currentSummary.ownPlannedMinutes;
  let refIndex = UI.planWeek - 1;
  while (refIndex >= 0 && (PLAN.weeks[refIndex].isRecoveryWeek || summaries[refIndex].ownPlannedMinutes <= 0)) refIndex--;
  const refMin = refIndex >= 0 ? summaries[refIndex].ownPlannedMinutes : null;
  const vol = { min, pct: refMin ? Math.round((min / refMin - 1) * 100) : null };
  const volH = (Math.round(vol.min / 6) / 10).toString().replace('.', ',');
  const volTxt = vol.pct == null ? '' : t('plan.volumeVs', { h: volH, p: (vol.pct > 0 ? '+' : vol.pct < 0 ? '−' : '±') + Math.abs(vol.pct) });
  let h = renderTimeline(PLAN.meta && PLAN.meta.timeline, today, { from: w.startDate, to: w.endDate });
  h += explain.length ? `<div class="card plan-explain" style="margin-bottom:var(--s3)">${more(t('plan.explain'), explain.map(s => `<p class="small">${esc(s)}</p>`).join(''), false)}</div>` : '';
  // Wochenleiste: bleibt bei der gewählten Woche (centerWeekBar), „Heute“ springt zur aktuellen Woche
  h += `<div class="wkbar"><div class="wkbar-s" id="wkbar" role="tablist" aria-label="${esc(t('plan.weekBar'))}">${PLAN.weeks.map((x: any, i: number) => weekChip(x, i, UI.planWeek!, cw)).join('')}</div><button class="btn ghost sm wkbar-today" data-act="plan-today">${esc(t('plan.todayBtn'))}</button></div>`;
  // Auftrag 41: „Woche 4 · Block 1, Woche 4 · …“ → „Woche 4 · 4. Woche im Block 1 · …“ (Woche nicht doppelt; gilt auch für gespeicherte Pläne)
  const NL = newLook();
  const head = String(w.headline || [t('plan.weekShort', { n: w.weekNumber }), t('tl.' + (w.phase || 'base'))].join(' · ')).replace(/Block (\d+), Woche (\d+)/, '$2. Woche im Block $1');
  h += `<div class="card wk-sum"><div class="spread wk-head"><div class="wk-l"><div class="lbl"><i class="wkc-dot tl-${esc(w.phase || 'base')}"></i>${fmtDate(w.startDate)} – ${fmtDate(w.endDate)}${w.isRecoveryWeek ? ' · ' + esc(t('plan.recovery')) : ''}</div>${NL /* Auftrag 55: Titel eine Zeile („Woche 14“), Block und Ziel darunter klein */ ? (() => { const [h1, ...rest] = head.split(' · '); return `<div data-week-head><div class="week-head">${esc(h1)}</div>${rest.length ? `<div class="xs muted wk-sub">${esc(rest.join(' · '))}</div>` : ''}</div>`; })() : `<div class="week-head" data-week-head>${esc(head)}</div>`}${volTxt ? `<div class="xs muted" data-week-volume>${esc(volTxt)}</div>` : ''}
    <div class="xs wk-line" data-week-line>${esc(NL ? weekLine(w.days.flatMap(liveS), currentSummary.plannedMinutes).replace(/ · [\d,]+ h$/, '') : weekLine(w.days.flatMap(liveS), currentSummary.plannedMinutes))}</div></div>
    ${NL /* Auftrag 54 (6, Entwürfe): „3 von 7 Einheiten“, Stunden nur hier */ ? `<div class="wk-r" data-week-count>${ring(done, 0, t('plan.unitsShort'), true, { pct: total ? done / total * 100 : 0, sub: 'von ' + total })}<div class="xs muted">${esc(t('plan.unitsShort'))} · ${esc(hours(currentSummary.plannedMinutes / 60))}${currentSummary.unknownPlannedMinutes ? ' + ?' : ''}</div></div>` : `<div class="wk-r" data-week-count><div class="big">${done}/${total}</div><div class="xs muted">${esc(hours(currentSummary.plannedMinutes / 60))}${currentSummary.unknownPlannedMinutes ? ' + ?' : ''}</div></div>`}</div>
    ${w.important ? `<div class="hint" style="margin-top:6px"><b>${esc(t('plan.thisWeek'))}:</b> ${esc(w.important)}</div>` : ''}
    ${w.focus ? more(t('plan.weekMore'), `<p class="small">${esc(w.focus)}</p>`) : ''}</div>`;
  h += renderPlanDashboard(currentSummary, UI.planDashboardOpen !== false, NL);
  h += editBar(w);
  // Auftrag 19, Punkt 3 (Jonahs Wahl: C): Balken je Tag oben, darunter jeder Tag als Zeile, heute aufgeklappt
  h += weekMix(w, today);
  // Auftrag 30: Knopf „Extra-Einheit“ unten entfernt – das „+“ an jedem Tag macht dasselbe (dort auch „Aus Vorlage“)
  h += `<section class="sec" data-plan-adjustments><button class="btn ghost block spread" data-act="plan-adjustments" aria-expanded="${!!UI.planAdjustmentsOpen}" aria-controls="plan-adjustments-body" style="flex-wrap:wrap;row-gap:2px"><span>${esc(t("plan.adjustments"))}</span><span class="xs muted">${esc(t("plan.last30"))} ${ic("down")}</span></button><div id="plan-adjustments-body" ${UI.planAdjustmentsOpen ? "" : "hidden"}>${adjustmentsList()}</div></section>`;
  return '<div class="plan-c" data-plan-design="C">' + h + '</div>';
}
/* ---------- Auftrag 19, Punkt 3: Woche als Balken und aufklappbare Tage ---------- */
interface DayInfo { d: any; list: any[]; customs: any[]; summary: ReturnType<typeof daySummary>; rest: boolean; before: boolean; min: number; hard: boolean; race: boolean; marks: Mark[] }
/* Auftrag 30: Symbole eines Tages (wichtigste zuerst, höchstens 3) */
const DAY_ORDER: Mark[] = ['race', 'test', 'hard', 'brick', 'long', 'technique', 'recovery'];
function dayMarks(live: any[]): Mark[] {
  const all = new Set(live.flatMap((s: any) => { const st = sessState(s.id); return sessionMarks(st.completed && changedOf(st) ? effectiveSession(s, st) : s); }));
  return DAY_ORDER.filter(k => all.has(k)).slice(0, 3);
}
function dayInfo(d: any): DayInfo {
  const summary = daySummary(d, { ...STATE, customWorkouts: effectiveCustomWorkouts() });
  const list = summary.planned.map(s => s.session);
  const customs = summary.extras.map(s => s.session);
  const before = d.sessions.some((s: any) => s.sport === 'rest' && s.title === 'Vor dem Planstart');
  const live = summary.active.map(s => s.session);
  return { d, list, customs, summary, rest: !list.length && !customs.length, before, min: summary.plannedMinutes,
    hard: live.some((s: any) => isHardSession(s) && !s.race && s.sport !== 'football'), race: live.some((s: any) => s.race), marks: dayMarks(live) };
}
function dayRows(x: DayInfo, _today: string): string {
  const { d, list } = x;
  return list.map((s: any) => editing() && !sessState(s.id).completed && !s.race ? editRow(s) : planRow(s) + (isTestSession(s) && !sessState(s.id).completed && !isOff(s) ? testCard(s) : whatLine(s))).join('')
    + x.summary.extras.map(row => {
      const c = row.session;
      if (editing() && !row.completed && !row.cancelled) return editRow(c);
      const amount = row.completed ? row.actualMinutes : row.plannedMinutes;
      return `<div class="pr"><button class="pr-b" data-act="custom-open" data-cid="${esc(c.id)}" data-date="${d.date}">${sportIc(c.sport || 'multi')}<span class="pr-t"><span class="t">${esc(c.title)}</span> ${pill(t('plan.extra'), 'accent')} ${pill(row.completed ? t('sess.isDone') : 'Geplant', row.completed ? 'good' : '')}${row.completed && doneLineOf(c, c.sport, { noMin: amount != null }) ? `<span class="planned-was xs" data-extra-done><span class="muted">Gemacht:</span> ${esc(doneLineOf(c, c.sport, { noMin: amount != null }))}</span>` : ''}</span><span class="pr-m">${amount == null ? '?' : esc(duration(amount))}</span></button></div>`;
    }).join('');  // Auftrag 30: Knopf \u201eTrainingsvorlage einf\u00fcgen\u201c je Tag entfernt \u2013 das \u201e+\u201c am Tag bietet \u201eAus Vorlage\u201c
}
/* kurz, was man tun soll (aus dem Aufbau der Einheit; Teamsport und Wettkampf ohne) */
function whatLine(s: any): string {
  let w = s.spec && !s.race && !isOff(s) ? whatText(s) : ''; // Auftrag 54 (1d): ausgefallene und ausgelassene ohne Beschreibung
  // jede Zahl nur einmal: die Gesamtstrecke steht schon im Titel („…, 1.250 m“)
  { const first = w.split(' · ')[0]; if (first && /^\d[\d.]* (?:m|km)$/.test(first) && sessionTitle(s, sessState(s.id)).includes(first)) w = w.split(' · ').slice(1).join(' · '); }
  return w ? `<div class="pr-what" data-what>${esc(w)}</div>` : '';
}
const restRow = (x: DayInfo) => `<div class="pr pr-rest" data-rest-day><span class="ic" style="--c:var(--rest)">${ic('moon')}</span><span class="pr-t muted">${esc(x.before ? t('plan.beforeStart') : t('plan.restDay'))}</span></div>`;
/* aufgeklappter Tag: angetippt, sonst heute (in anderen Wochen keiner) */
function selDay(w: any, today: string): string | null {
  if (UI.planDate && w.days.some((d: any) => d.date === UI.planDate)) return UI.planDate;
  if (UI.planDate === '') return null;
  return w.days.some((d: any) => d.date === today) ? today : null;
}
const mins = (m: number) => duration(m); // Auftrag 40: wie überall („1 h 30 min“ statt „1:30“, „25 min“ statt „25′“)
/* C: Wochenüberblick (Balken je Tag) und aufklappbare Tage */
function weekMix(w: any, today: string): string {
  const sel = selDay(w, today);
  const infos = w.days.map(dayInfo);
  const max = Math.max(60, ...infos.map((x: DayInfo) => x.min));
  const bars = infos.map((x: DayInfo) => {
    const segs = x.summary.active.map(({ session: s, plannedMinutes }: any) => `<i style="height:${((plannedMinutes || 0) / max * 100).toFixed(1)}%;background:${SPORT_COLOR[s.sport] || 'var(--rest)'}"></i>`).join('');
    return `<button class="pm-c ${x.d.date === today ? 'today' : ''} ${x.d.date === sel ? 'on' : ''}" data-act="plan-pick" data-date="${x.d.date}" aria-label="${esc(dowLong(x.d.date) + ' ' + fmtDate(x.d.date))}"><span class="pm-b">${x.rest ? `<span class="pm-rest">${ic('moon')}</span>` : segs}</span>${x.marks.length && x.marks[0] !== 'recovery' ? `<span class="pm-hard mk-${x.marks[0]}" data-mark="${x.marks[0]}">${ic(MARKS.find(m => m.key === x.marks[0])!.icon)}</span>` : ''}<span class="pm-l">${esc(dowShort(x.d.date).slice(0, 2))}</span></button>`;
  }).join('');
  const days = infos.map((x: DayInfo) => {
    // beim Bearbeiten sind alle Tage offen (man will die ganze Woche sehen)
    const open = editing() || x.d.date === sel;
    const sum = x.rest ? `<span class="muted">${esc(x.before ? t('plan.beforeStart') : t('plan.restDay'))}</span>`
      : !x.summary.active.length ? `<span class="muted">${esc(t('st.cancelled'))}</span>` : x.summary.active.map(({ session: s, completed }: any) => `<span title="${esc(completed ? t('sess.isDone') : s.title)}" class="pm-si" style="--c:${SPORT_COLOR[s.sport] || 'var(--rest)'}">${sportIcon(s.sport)}</span>`).join('') + `<span class="pm-st">${esc(shortTitles(x))}</span>`;
    return `<div class="cday ${x.d.date === today ? 'today' : ''} ${open ? 'open' : ''} ${x.rest ? 'rest' : ''}" id="day-${x.d.date}" data-day="${x.d.date}">
      <div class="cday-hr"><button class="cday-h" data-act="plan-pick" data-date="${x.d.date}" aria-expanded="${open}"><span class="cday-d"><b>${esc(dowShort(x.d.date))}</b> ${esc(shortDate(x.d.date))}</span><span class="cday-s">${sum}</span><span class="cday-m" data-planned-minutes="${x.min}" aria-label="Soll ${x.min}${x.summary.unknownPlannedMinutes ? ' + ?' : ''} min; Ist ${x.summary.actualMinutes} min${x.summary.unknownActualMinutes ? '; Dauer offen bei weiteren Einheiten' : ''}">${x.min ? esc(mins(x.min)) : ''}${x.summary.unknownPlannedMinutes ? ' + ?' : ''}${x.marks.length && !x.rest ? `<i class="pg-hard pg-marks">${marksHtml(x.marks)}</i>` : ''}</span><span class="chev">${ic('down')}</span></button><button class="cday-add" data-act="custom-add" data-date="${x.d.date}" aria-label="${esc('Extra-Einheit am ' + dowShort(x.d.date) + ' ' + shortDate(x.d.date) + ' hinzufügen')}" title="Extra-Einheit hinzufügen">${ic('plus')}</button></div>
      ${open ? `<div class="cday-b">${x.rest ? restRow(x) : ''}${dayRows(x, today)}</div>` : ''}</div>`;
  }).join('');
  return `<div class="card pmix" data-plan-mix><div class="pm-bars">${bars}</div></div><div class="list cdays">${days}</div>`;
}
/* kurze Namen für die eingeklappte Zeile: „Lauf · Rad“ */
function shortTitles(x: DayInfo): string {
  const nm: Record<string, string> = { run: t('sport.run'), bike: t('sport.bike'), swim: t('sport.swim'), strength: t('sport.strength'), football: t('sport.football') };
  return x.summary.active.map(({ session: s, completed, source }) => (s.race || source === 'custom' ? s.title : (nm[s.sport] || s.title)) + (completed ? ' ✓' : '')).join(' · ');
}

/* gewählte Woche in der Leiste mittig halten, ohne die Seite zu bewegen */
export function centerWeekBar(): void {
  const bar = document.getElementById('wkbar'); if (!bar) return;
  const on = bar.querySelector('.wkc.on') as HTMLElement | null; if (!on) return;
  bar.scrollLeft = Math.max(0, on.offsetLeft - (bar.clientWidth - on.offsetWidth) / 2);
}

function editRow(s: any): string {
  return `<button class="li ${s.locked ? 'locked' : ''}" data-act="sess-edit" data-sid="${esc(s.id)}">${sportIc(s.sport)}<span class="grow"><span class="t">${esc(shortTitle(s.title))}</span><br><span class="s">${esc(metaLine(s))}</span></span><span class="pill">${esc(t('edit.short'))}</span></button>`;
}
/* Auftrag 43 (Vorschlag D): Plan-Änderungen je Einheit statt je Anlass, mit dem Netto-Unterschied wie in der Einheit („80 → 50 min“
   statt „80 → 60“ und „60 → 50“ einzeln). Wochen-Nachrichten ohne Einheit (z. B. „Woche leichter“) bleiben eigene Zeilen. */
export function netDiffText(s: any): string {
  const o = s && s._orig; if (!o) return '';
  const out: string[] = [];
  if (s.cancelled) out.push(t('plan.netCancelled'));
  if (o.date && s.date && o.date !== s.date) out.push(`${dowShort(o.date)} ${fmtDate(o.date)} → ${dowShort(s.date)} ${fmtDate(s.date)}`);
  if ((o.title || '') !== (s.title || '') && !s.cancelled) out.push(`${o.title} → ${s.title}`);
  else if (o.plannedMinutes && s.plannedMinutes && o.plannedMinutes !== s.plannedMinutes && !s.cancelled) out.push(`${o.plannedMinutes} → ${s.plannedMinutes} min`);
  if (o.zone && s.zone && o.zone !== s.zone && !s.cancelled) out.push(`${o.zone} → ${s.zone}`);
  return out.join('; ');
}
function adjustmentsList(): string {
  const from = addDays(todayStr(), -30);
  const groups = adjustmentGroups().filter((g: any) => !g.date || g.date >= from);
  if (!groups.length) return `<div class="card">${empty(t('plan.noAdj'))}</div>`;
  // je Einheit sammeln (Netto aus dem wirksamen Plan), Notizen ohne Einheit je Anlass
  const bySess = new Map<string, { sid: string; adj: any[]; groups: Set<string>; at: number; date: string }>();
  const notes: any[] = [];
  for (const g of groups) for (const x of g.items) {
    if (x.type === 'note' || !x.sessionId) { if (x.type === 'note' && !g.items.some((y: any) => y.type !== 'note')) notes.push({ g, x }); continue; }
    const e = bySess.get(x.sessionId) || { sid: x.sessionId, adj: [], groups: new Set<string>(), at: 0, date: g.date || '' };
    e.adj.push(x); e.groups.add(g.id); e.at = Math.max(e.at, x.createdAt || g.createdAt || 0); if (g.date && g.date > e.date) e.date = g.date;
    bySess.set(x.sessionId, e);
  }
  const rows: { at: number; html: string }[] = [];
  for (const e of bySess.values()) {
    const s = SESS_BY_ID[e.sid];
    const undone = e.adj.every((a: any) => a.undone);
    const net = s ? netDiffText(s) : '';
    const title = s ? ((s._orig && s._orig.title) || s.title) : t('plan.netGone');
    const reasons = [...new Set(e.adj.filter((a: any) => !a.undone).map((a: any) => String(a.reason || '').replace(/Trainingsangabe \(Begründung nicht für die KI freigegeben\)/g, 'Einheit')).filter(Boolean))];
    const what = undone ? t('plan.netUndone') : net || t('plan.netNone');
    rows.push({ at: e.at, html: `<div class="li" data-group="${esc([...e.groups].join(' '))}" data-adj-sess="${esc(e.sid)}" style="align-items:flex-start"><span class="grow"><span class="lbl">${e.date ? dowShort(e.date) + ' ' + fmtDate(e.date) : ''}${e.adj.some((a: any) => a.from_ai) ? ' · KI' : ''}</span><br>
      <span class="t">${esc(title)}</span><br><span class="${undone ? 'muted' : ''}" data-adj-net>${esc(what)}</span>${e.adj.length > 1 ? ` <span class="xs muted">(${esc(t('plan.netSteps', { n: e.adj.length }))})</span>` : ''}
      ${reasons.length && !undone ? `<br><span class="s">${esc(t('adj.why'))}: ${esc(reasons.slice(0, 2).join('; '))}</span>` : ''}</span><button class="btn ghost sm" data-act="adj-undo">${esc(undone ? t('plan.redo') : t('plan.undo'))}</button></div>` });
  }
  for (const { g, x } of notes) rows.push({ at: g.createdAt, html: `<div class="li" data-group="${esc(g.id)}" style="align-items:flex-start"><span class="grow"><span class="lbl">${g.date ? dowShort(g.date) + ' ' + fmtDate(g.date) : ''}</span><br><span class="t">${esc(x.what)}</span>${x.reason ? `<br><span class="s">${esc(t('adj.why'))}: ${esc(x.reason)}</span>` : ''}</span></div>` });
  return `<div class="list">${rows.sort((p, q) => q.at - p.at).slice(0, 15).map(r => r.html).join('')}</div>`;
}

// Tag antippen klappt ihn auf, nochmal antippen klappt zu
// Local accordion changes retain the app, week strip and focused control. A full
// nav.rerender destroys those nodes and forces global scroll restoration.
export function refreshPlanSelection(): void {
  const w = PLAN.weeks[UI.planWeek]; if (!w) return;
  const today = todayStr(), selected = selDay(w, today);
  w.days.forEach((d: any) => {
    const day = document.getElementById('day-' + d.date); if (!day) return;
    const open = editing() || d.date === selected;
    day.classList.toggle('open', open);
    day.querySelector('.cday-h')?.setAttribute('aria-expanded', String(open));
    const body = day.querySelector('.cday-b');
    if (open && !body) {
      const x = dayInfo(d);
      day.insertAdjacentHTML('beforeend', `<div class="cday-b">${x.rest ? restRow(x) : ''}${dayRows(x, today)}</div>`);
    } else if (!open) body?.remove();
  });
  document.querySelectorAll<HTMLElement>('.pm-c[data-date]').forEach(bar => bar.classList.toggle('on', bar.dataset.date === selected));
}
on('plan-pick', el => { const d = el.dataset.date!; UI.planDate = UI.planDate === d ? '' : d; saveUi(); refreshPlanSelection(); });
on('plan-adjustments', el => {
  UI.planAdjustmentsOpen = !UI.planAdjustmentsOpen; saveUi();
  el.setAttribute('aria-expanded', String(UI.planAdjustmentsOpen));
  const body = document.getElementById('plan-adjustments-body'); if (body) body.hidden = !UI.planAdjustmentsOpen;
});
on('plan-week', el => { UI.planWeek = +el.dataset.i!; UI.planDate = null; saveUi(); nav.rerender(); });
on('plan-today', () => { UI.planWeek = currentWeekIdx(); UI.planDate = todayStr(); saveUi(); nav.rerender(); scrollToPlanDay(); });
on('adj-undo', el => {
  // Auftrag 43: eine Zeile je Einheit kann mehrere Anlässe umfassen (data-group mit Leerzeichen getrennt)
  const row = el.closest('[data-group]') as HTMLElement; const ids = String(row.dataset.group || '').split(' ').filter(Boolean); const sid = row.dataset.adjSess;
  const gs: any[] = adjustmentGroups().filter((x: any) => ids.includes(x.id)); if (!gs.length) return;
  const items = gs.flatMap((g: any) => g.items).filter((a: any) => !sid || a.sessionId === sid);
  const undo = !items.every((a: any) => a.undone);
  if (!canUndoGroups(gs.map((g: any) => g.id))) return;
  items.forEach((a: any) => { STATE.adjustments[a.id] = { ...a, undone: undo }; });
  rebuildPlanIndex(); saveState(); nav.rerender(); toast(undo ? t('plan.undone') : t('plan.redone'));
});
export function scrollToPlanDay() {
  if (!UI.planDate) return;
  const el = document.getElementById('day-' + UI.planDate);
  if (el) { el.scrollIntoView({ block: 'start' }); window.scrollBy(0, -70); }
}
void num; void more; void dowLong; void weekMinutes;

on('plan-dashboard-toggle', el => {
 UI.planDashboardOpen = UI.planDashboardOpen === false; saveUi();
 el.setAttribute('aria-expanded', String(UI.planDashboardOpen));
 const body=document.getElementById('plan-dashboard-body'); if(body)body.hidden=!UI.planDashboardOpen;
});

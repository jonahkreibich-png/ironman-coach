import { cycleHint, shoeHint, menopauseHint } from '../../../shared/care';
/* Heute: das Zentrum der App. Oben die Antwort des Tages (Ampel + Einheit + ein Satz vom Coach), darunter Morgen,
   Zuletzt, Woche. Details erst beim Antippen. Zwei Entwürfe: A „Antwort“ (Standard) und B „Feed“ (siehe DESIGN.md). */
import * as C from '../../../shared/core';
import { STATE, UI, PLAN, findDay, BASE_WEEKS, profile, HAS_PLAN, effectiveCustomWorkouts } from '../store';
import { activeInjury } from '../../../shared/coach/ops';
import { lastDoneItem } from '../../../shared/coach/review';
import { esc, fmtDate, dowShort, dowLong, addDays, daysBetween, ymd } from '../util';
import { t, tn, num, duration } from '../../../shared/i18n';
import { D, RETURN_STAGES, coachText } from '../data';
import { on, ring, li, sec, srcBadge, sportIc, ic, pill, bar, openSheet, closeSheet, armed, safeBlock, refreshSheet, sportTile, metrics, sportLabel, ACTIONS } from '../kit';
import { sessState, effStatus, forgottenSessions, dayStats, ensureSess } from '../domain';
import { saveState } from '../store';
import { toast } from '../toast';
import { sessionRow, metaLine, doneLine, sessionTitle, plannedHtml, openSession, adjLabel, sessFigures, doneFigures } from './session';
import { changedOf } from '../../../shared/results';
import { openCheckin } from './werte';
import { nav } from '../nav';
import { SPORT_COLOR, sportIcon } from '../icons';
import { nutritionToday } from './essen';
import { daysUntil } from '../../../shared/race';
import { syncStatusLine, pushSupported, enablePush, ensurePush } from '../sync';
import { connIssues } from './verbindungen';
import { recoveryReminder } from './intro';
import { isOutdoor, weatherHints } from '../../../shared/weather';
import { weatherFor } from '../weather';
import { breakQuestion, teamsOf, normTeam, setTeams, fmtDayMonth } from '../../../shared/teamseason';
import { BLOCKS, OPTIONAL_BLOCKS, blockAnswered } from '../../../shared/onboarding';
import { startSingle } from './onboarding';
import { saveProfile } from '../store';
import { invalidate } from '../data';
import { timeQuestion, removeMorning } from '../../../shared/traintime';
import { replanFuture, goalOffer, applyGoalOffer, dismissGoalOffer } from '../replan';
import { shortTitle } from '../../../shared/texttidy';
import { profileDoubts, applyProfileDoubt } from '../../../shared/profiledoubts';
import { testFixOffers, applyTestFix } from '../../../shared/fields';
import { refreshFuture } from '../../../shared/refresh';
import { replacePlanInPlace, rebuildPlanIndex } from '../store';
import { skipAsks, applySkipAsk } from '../../../shared/skiprepeat';
import { newLook } from '../look';
import { lineChart } from '../charts';

const STATUS_KEY = ['heute.st.ready', 'heute.st.easy', 'heute.st.rest', 'heute.st.novalues'];

/* Auftrag 14: Ring, Wort, Farbe und Satz kommen alle aus demselben Bereitschafts-Wert (nie aus einer älteren Morgen-Nachricht). */
export function todayStatus() {
  const d = D(); const R = d.readiness;
  if (d.ill) return { level: 2, word: t('heute.st.sick'), line: t('heute.sickLine') };
  if (d.ret && d.ret.stage < 3) return { level: Math.max(1, R.level === 3 ? 1 : R.level), word: t('heute.st.return'), line: t(RETURN_STAGES[d.ret.stage]) };
  const level = R.level;
  const reasons = R.reasons.join(', ');
  let line: string;
  if (level === 3) {
    const few = R.uncertain === 'few' ? R.crits.filter((c: any) => ['HFV', 'Ruhepuls', 'Schlaf', 'Gefühl'].includes(c.k)).map((c: any) => t(CRIT_LABEL[c.k] || c.k)).join(', ') : '';
    // Auftrag 41: ehrlich sagen, seit wann keine Morgenwerte mehr kamen (z. B. abgelaufene Verbindung)
    const lastRec = [...(STATE.trend || [])].filter((p: any) => p && p.date < d.today && C.hasRecovery(p)).map((p: any) => p.date).sort().pop();
    const since = lastRec && lastRec < addDays(d.today, -1) ? t('heute.noDataSince', { d: `${dowShort(lastRec)} ${fmtDate(lastRec)}` }) : '';
    line = few ? t('heute.unsureFew', { v: few }) : (since || t('heute.unsureNone')) + (R.staleLevel != null ? ' ' + t('heute.unsureStale', { c: t(['heute.c.green', 'heute.c.yellow', 'heute.c.red'][R.staleLevel] || 'heute.c.green') }) : '');
  } else line = t(['heute.line.green', 'heute.line.yellow', 'heute.line.red'][level], { s: R.score }) + (level > 0 ? ' ' + (reasons || t('heute.yellowLine')) + '.' : '');
  return { level, word: t(STATUS_KEY[level] || STATUS_KEY[3]), line };
}

const CRIT_LABEL: Record<string, string> = { HFV: 'v.hrv', Ruhepuls: 'v.rhr', Schlaf: 'v.sleep', 'Gefühl': 'v.feel', Belastung: 'v.load', 'Temp.': 'v.tempShort', Krankheit: 'v.ill' };
const CRIT_FIELD: Record<string, string> = { HFV: 'hrv', Ruhepuls: 'restingHR', Schlaf: 'sleepHours', 'Gefühl': 'feel', 'Temp.': 'bodyTemp' };
/* Einzelwerte unter „Warum?“, jeder mit eigener Ampelfarbe (grau = fehlt oder wird noch gelernt) */
/** Auftrag 54 (6): die Zahl steht schon groß im Ring – im Text nicht noch einmal („68/100: lockerer …“ → „Lockerer …“) */
export function lineWithoutScore(line: string): string { const x = String(line || '').replace(/^\s*\d+\s*\/\s*100\s*[:·–-]\s*/, ''); return x.charAt(0).toUpperCase() + x.slice(1); }
function critTiles(): string {
  const d = D(); const R = d.readiness; const p = (R.stale ? null : R.point) || {};
  const list: any[] = [...R.crits];
  for (const k of ['HFV', 'Ruhepuls', 'Schlaf']) if (!list.some(c => c.k === k)) list.push({ k, v: '–', t: t('heute.critMissing'), st: 'none' });
  const order = ['Krankheit', 'HFV', 'Ruhepuls', 'Schlaf', 'Gefühl', 'Belastung', 'Temp.'];
  list.sort((a, b) => order.indexOf(a.k) - order.indexOf(b.k));
  const stWord: Record<string, string> = { ok: 'heute.c.green', warn: 'heute.c.yellow', bad: 'heute.c.red', none: 'heute.c.none' };
  return `<div class="crit-grid">${list.map(c => `<button class="crit ${c.st}" data-act="checkin-open" aria-label="${esc(t(CRIT_LABEL[c.k] || c.k) + ': ' + c.v + ', ' + t(stWord[c.st] || 'heute.c.none'))}"><div class="k"><i></i><span class="kl">${esc(t(CRIT_LABEL[c.k] || c.k))}</span> ${CRIT_FIELD[c.k] ? srcBadge((p._src || {})[CRIT_FIELD[c.k]]) : ''}</div><div class="v">${esc(c.v)}</div><div class="n">${esc(c.t || '')}</div></button>`).join('')}</div>`;
}

function historyBars(): string {
  const h = D().history;
  if (!h.some((x: any) => x.level != null)) return '';
  const col = (l: number | null) => l === 0 ? 'var(--good)' : l === 1 ? 'var(--warn)' : l === 2 ? 'var(--bad)' : 'var(--line)';
  return `<div><div class="row" style="align-items:flex-end;gap:3px;height:30px" role="img" aria-label="${esc(t('heute.history'))}">${h.map((x: any) => `<i style="flex:1;border-radius:3px;height:${x.score != null ? Math.max(15, x.score) : 15}%;background:${x.ill ? 'var(--rest)' : col(x.level)}${x.level == null ? ';opacity:.4' : ''}" title="${dowShort(x.date)} ${fmtDate(x.date)}${x.score != null ? ': ' + x.score : ''}"></i>`).join('')}</div>
    <div class="spread xs muted"><span>${esc(t('heute.14ago'))}</span><span>${esc(t('common.today'))}</span></div></div>`;
}

/* Auftrag 53: „Kraft 30 min“ – Dauer nur, wenn sie nicht schon im Titel steht */
export function skippedLabel(s: any): string { const tt = shortTitle(s.title); return s.plannedMinutes && !/\d\s*min/.test(tt) ? `${tt} ${s.plannedMinutes} min` : tt; }
/* Auftrag 53 (neues Design): Verlauf der Ampel als Diagramm wie alle anderen (Achse, grüner Bereich, aktueller Wert, Antippen) */
function historyChart(): string {
  const h = D().history.filter((x: any) => x.score != null && !x.ill);
  if (h.length < 2) return '';
  return lineChart(h.map((x: any) => ({ date: x.date, score: x.score })), [{ key: 'score', name: t('heute.readiness'), color: 'var(--good)' }], { h: 120, min: 0, max: 100, bands: [{ from: C.READY_GREEN, to: 100, color: 'var(--good)' }], label: t('heute.history'), fmt: (v: number) => String(Math.round(v)) });
}
function answerCard(): string {
  const d = D(); const s = todayStatus();
  const day = findDay(d.today);
  // Auftrag 53: Ausgelassenes verschwindet (eine Stelle: C.plannedSessions); es bleibt nur eine kleine Zeile mit „Rückgängig“
  const list = C.plannedSessions(STATE, day).map((x: any) => ({ ...x, date: d.today }));
  const skipped = C.skippedSessions(STATE, day);
  const beforeStart = !!day && day.sessions.some((x: any) => x.sport === 'rest' && x.title === 'Vor dem Planstart');
  const own = (STATE.trend || []).find((p: any) => p.date === d.today);
  const noValues = !C.hasRecovery(own);
  const sessions = list.length ? list.map((x: any) => {
    const st = sessState(x.id); const status = effStatus(x);
    return `<div class="session-hero ${st.completed ? 'done' : ''}" style="--c:${SPORT_COLOR[x.sport]}">
      <button class="row grow" data-act="sess-open" data-sid="${esc(x.id)}" style="border:0;background:none;padding:0;text-align:left;color:inherit;min-height:44px"><span class="ic">${sportIcon(x.sport)}</span>
      <span class="grow"><span class="t">${esc(newLook() ? shortTitle(sessionTitle(x, st)) : sessionTitle(x, st))}</span>${plannedHtml(x, st)}${adjLabel(x) ? ' ' + pill(adjLabel(x), 'warn') : ''}<br><span class="m">${esc(st.completed ? (doneLine(x) || metaLine(x)) : metaLine(x))}</span>${!st.completed && status !== 'cancelled' && (x.spec || x.description) ? `<br><span class="xs link" data-guide-link>${esc(t('sess.guide'))} ›</span>` : ''}</span></button>
      ${status === 'cancelled' || status === 'sick' ? '' : `<button class="check ${st.completed ? 'on' : ''}" data-act="sess-toggle" data-sid="${esc(x.id)}" aria-pressed="${!!st.completed}" aria-label="${esc(st.completed ? t('sess.undone') : t('sess.done'))}">${ic('check')}</button>`}</div>`;
  }).join('') : `<div class="session-hero" style="--c:var(--rest)"><span class="ic">${sportIcon('rest')}</span><span class="grow"><span class="t">${esc(t(beforeStart ? 'plan.beforeStart' : skipped.length ? 'heute.freeNow' : 'heute.restDay'))}</span><br><span class="m">${esc(t(beforeStart ? 'heute.startsSoon' : skipped.length ? 'heute.freeNowLine' : 'heute.restLine'))}</span></span></div>`;
  const skippedHtml = skipped.map((x: any) => `<div class="skipped-line xs muted" data-skipped-line="${esc(x.id)}"><span class="grow">${esc(t('heute.skippedLine', { t: skippedLabel(x) }))}</span><button class="link" data-act="sess-skip" data-sid="${esc(x.id)}">${esc(t('plan.undo'))}</button></div>`).join('');
  // Auftrag 55 (B neu, nur Test-Umgebung): großer Ring mit Zahl und Wort + ein Satz (antippen = „Warum?“), darunter die Einheit von heute
  // als große Karte (Sportfarbe nur in der Kachel, Titel einzeilig, 3 große Kennzahlen, Knopf „Eintragen“)
  if (newLook()) {
    const cards = list.length ? list.map((x: any) => {
      const st = sessState(x.id); const status = effStatus(x); const done = !!st.completed; const off = status === 'cancelled' || status === 'sick';
      const adj = adjLabel(x);
      return `<div class="card k-sess${done ? ' done' : ''}" data-sess-card="${esc(x.id)}">
        <button class="k-row-btn" data-act="sess-open" data-sid="${esc(x.id)}">${sportTile(x.sport)}<span class="grow" style="min-width:0"><span class="k-kicker">${esc(sportLabel(x.sport))}${adj ? ' · ' + esc(adj) : ''}${done ? ` <span class="k-done" data-done-mark role="img" aria-label="${esc(t('sess.isDone'))}">${ic('check')}</span>` : ''}</span><br><span class="k-title">${esc(shortTitle(sessionTitle(x, st, { noDur: true })))}</span></span><span class="chev">${ic('right')}</span></button>
        ${plannedHtml(x, st)}${done ? `<div data-done-line>${metrics(doneFigures(x, st)) || `<div class="k-line">${esc(doneLine(x) || metaLine(x))}</div>`}</div>` : metrics(sessFigures(x))}
        ${off || done /* Auftrag 57 (7): erledigt – kein Knopf mehr (zurücknehmen in der Einheit) */ ? '' : `<div class="k-actions"><button class="btn${done ? ' soft' : ''}" data-act="sess-toggle" data-sid="${esc(x.id)}" aria-pressed="${done}" aria-label="${esc(done ? t('sess.undone') : t('sess.done'))}">${ic('check')} ${esc(done ? 'Erledigt' : 'Eintragen')}</button></div>`}</div>`;
    }).join('') : `<div class="card k-sess" data-sess-card><div class="k-sess-h">${sportTile('rest')}<span class="grow" style="min-width:0"><span class="k-title">${esc(t(beforeStart ? 'plan.beforeStart' : skipped.length ? 'heute.freeNow' : 'heute.restDay'))}</span><br><span class="k-kicker">${esc(t(beforeStart ? 'heute.startsSoon' : skipped.length ? 'heute.freeNowLine' : 'heute.restLine'))}</span></span></div></div>`;
    return `<div class="k-today l${s.level}" data-look-today>
      <div class="card"><details class="k-ampel lv${d.ill ? 3 : s.level}" data-ampel-top><summary>${ring(d.ill ? null : d.readiness.score, s.level, t('heute.readiness'), false, { big: true })}<span class="grow" style="min-width:0"><span class="k-word">${esc(s.word)}</span></span><span class="chev">${ic('down')}</span><span class="k-line">${esc(lineWithoutScore(s.line))}</span></summary>
        <div class="body stack">${critTiles()}${historyChart()}${d.readiness.point && !d.readiness.personal ? `<div class="hint">${esc(t('heute.fixedLimits', { n: C.MIN_DAYS }))}</div>` : ''}</div></details>
        ${noValues && !d.ill ? `<button class="btn soft block" data-act="checkin-open">${ic('plus')} ${esc(t('heute.enterValues'))}</button>` : ''}</div>
      ${cards}${skippedHtml}</div>`;
  }
  return `<div class="answer l${s.level}">
    <div class="answer-top">${ring(d.ill ? null : d.readiness.score, s.level, t('heute.readiness'))}
      <div class="grow"><div class="status-word">${esc(s.word)}</div><div class="coach-line">${esc(s.line)}</div></div></div>
    <div class="stack" style="margin-top:var(--s4)">${sessions}</div>
    ${skippedHtml}
    ${noValues && !d.ill ? `<button class="btn soft block" data-act="checkin-open" style="margin-top:var(--s3)">${ic('plus')} ${esc(t('heute.enterValues'))}</button>` : ''}
    <details class="more" style="margin-top:var(--s3)"><summary>${esc(t('heute.why'))}<span class="chev">${ic('down')}</span></summary><div class="body">${critTiles()}${historyBars()}
      ${d.readiness.point && !d.readiness.personal ? `<div class="hint">${esc(t('heute.fixedLimits', { n: C.MIN_DAYS }))}</div>` : ''}
      ${/* Auftrag 30: „Werte ändern“ entfernt – die Kacheln darüber und das Herz oben öffnen dasselbe */ ''}</div></details>
  </div>`;
}

/* Auftrag 27: Beschwerden aus dem Schmerz-Ablauf sichtbar, mit „Wieder schmerzfrei“ (vorher gab es keinen Weg zurück) */
function injuryBlock(): string {
  const d = D();
  const inj = activeInjury(STATE, profile(), C.applyAdjustments(BASE_WEEKS, STATE.adjustments || {}), d.today);
  if (!inj) return '';
  const title = inj.since ? t('heute.injurySince', { part: inj.part, d: `${dowShort(inj.since)} ${fmtDate(inj.since)}` }) : t('heute.injury', { part: inj.part });
  return `<div class="card" style="margin-top:var(--s3)" data-injury><b>${esc(title)}${inj.level != null ? ` · ${esc(String(inj.level).replace('.', ','))}/10` : ''}</b><div class="hint">${esc(t('heute.injuryHint'))}</div><button class="btn block soft" data-act="inj-end">${esc(t('heute.painFree'))}</button></div>`;
}
function illnessBlock(): string {
  const d = D();
  const inj = injuryBlock();
  if (d.ill) {
    const n = daysBetween(d.ill.start, d.today) + 1;
    return `<div class="card" style="margin-top:var(--s3)"><div class="spread"><b>${esc(t('heute.sickSince', { d: `${dowShort(d.ill.start)} ${fmtDate(d.ill.start)}`, n }))}</b></div>
      <div class="hint">${esc(t('heute.sickHint'))}</div><div class="banner info">${esc(t('heute.doctor'))}</div>
      <button class="btn block" data-act="ill-end">${esc(t('heute.healthy'))}</button></div>` + inj;
  }
  if (d.ret) return `<div class="card" style="margin-top:var(--s3)"><b>${esc(t('heute.returnDay', { n: d.ret.day }))}</b><div class="hint">${esc(t(RETURN_STAGES[d.ret.stage]))}</div><button class="link" data-act="ill-reopen">${esc(t('heute.stillSick'))}</button></div>` + inj;
  if (inj) return inj;
  // Auftrag 19: sichtbar statt versteckt – krank (Plan pausiert, danach Wiedereinstieg in Stufen) oder Schmerzen (Coach fragt wo und wie stark)
  return `<div class="health-row" data-health><span class="xs muted">${esc(t('heute.sickOrHurt'))}</span><div class="row wrap"><button class="btn ghost sm" data-act="ill-start">${ic('sick')} ${esc(t('heute.imSick'))}</button><button class="btn ghost sm" data-act="coach-ask" data-text="${esc(t('heute.painSay'))}">${ic('pulse')} ${esc(t('heute.pain'))}</button></div></div>`;
}

function weekStrip(): string {
  const d = D(); const day = findDay(d.today);
  if (!day) return '';
  const week = PLAN.weeks[day.weekIdx];
  return `<div class="week">${week.days.map((x: any) => {
    const stt = dayStats({ ...x });
    const real = C.plannedSessions(STATE, x);
    const dots = real.map((s: any) => `<i class="${sessState(s.id).completed ? 'done' : ''}" style="--c:${SPORT_COLOR[s.sport]}"></i>`).join('');
    // Auftrag 43: Extra-Einheiten zählen auch in der Wochenleiste (als erledigte Punkte)
    const extras = ((effectiveCustomWorkouts() || {})[x.date] || []).filter((w: any) => w && w.completed !== false && !w.removed);
    const xdots = extras.map((w: any) => `<i class="done" data-extra style="--c:${SPORT_COLOR[w.sport] || 'var(--ink-2)'}"></i>`).join('');
    const cls = [x.date === d.today ? 'today' : '', stt.sick ? 'sick' : '', stt.missed ? 'missed' : ''].join(' ');
    return `<button class="wd ${cls}" data-act="plan-day" data-date="${x.date}" aria-label="${esc(dowLong(x.date))} ${fmtDate(x.date)}"><span class="d">${dowShort(x.date)}</span><span class="n">${x.date.slice(8)}</span><span class="dots">${dots}${xdots}</span></button>`;
  }).join('')}</div>`;
}

function nextRows(): string {
  const d = D(); const rows: string[] = [];
  const tm = addDays(d.today, 1);
  const tday = findDay(tm);
  const tl = C.plannedSessions(STATE, tday);
  rows.push(li({ act: 'plan-day', data: { date: tm }, icon: tl.length ? sportIcon(tl[0].sport) : ic('moon'), color: tl.length ? SPORT_COLOR[tl[0].sport] : 'var(--rest)', title: t('heute.tomorrow') + ': ' + (tl.length ? tl.map((s: any) => shortTitle(s.title)).join(', ') : t('heute.restDay')), sub: tl.length ? tl.map((s: any) => metaLine({ ...s, date: tm })).join(' · ') : '' }));
  // Auftrag 43: Zuletzt = zuletzt gemachte Einheit jeder Art (Plan, Extra, Aufzeichnung) nach Datum und Uhrzeit; mehrere am Tag: „+1“
  const last: any = lastDoneItem(d.engine, d.today);
  if (last) {
    const more = last.more > 0 ? ` +${last.more}` : '';
    const time = last.timeKnown ? ` · ${String(Math.floor(last.minute / 60)).padStart(2, '0')}:${String(last.minute % 60).padStart(2, '0')}` : '';
    if (!last.custom && last.planned) {
      const s0 = { ...last.planned, date: last.date };
      rows.push(li({ act: 'sess-open', data: { sid: s0.id }, icon: sportIcon(s0.sport), color: SPORT_COLOR[s0.sport], title: `${t('heute.last')}: ${changedOf(sessState(s0.id)) || sessionTitle(s0) !== s0.title ? sessionTitle(s0) : doneLine(s0) ? s0.title.replace(/ \d+ min\b/, '') : s0.title}${more}`, sub: `${dowShort(s0.date)} ${fmtDate(s0.date)}${time} · ${doneLine(s0) || metaLine(s0)}`, value: srcBadge(sessState(s0.id).source) }));
    } else {
      const isCustom = !!(last.st && last.st.id === last.key); const w = isCustom ? last.st : (last.act || {}); const min = isCustom ? (w.metrics && w.metrics.min) || w.plannedMinutes : w.min;
      const title = last.title || t('heute.extra');
      rows.push(li({ act: isCustom ? 'custom-open' : 'plan-day', data: isCustom ? { cid: w.id, date: last.date } : { date: last.date }, icon: sportIcon(last.sport), color: SPORT_COLOR[last.sport] || 'var(--ink-2)', title: `${t('heute.last')}: ${title}${more}`, sub: `${dowShort(last.date)} ${fmtDate(last.date)}${time}${min ? ' · ' + Math.round(+min) + ' min' : ''} · ${t('heute.extraTag')}`, value: srcBadge(w.source) }));
    }
  }
  const forgot = forgottenSessions();
  if (forgot.length) rows.push(li({ act: 'missed-open', icon: ic('info'), color: 'var(--warn)', title: tn('heute.open', forgot.length), sub: t('heute.openSub') }));
  return `<div class="list" style="margin-top:var(--s3)">${rows.join('')}</div>`;
}

function raceBanner(): string {
  const d = D();
  if (d.raceGoal) { const n = daysUntil(d.today, d.raceGoal.date!); return `<button class="banner good" data-act="go-sub" data-sub="wettkampf" style="width:100%;text-align:left;margin-top:var(--s3)">${ic('flag')} <b>${esc(n === 0 ? t('race.today', { name: d.raceGoal.name }) : t('race.inDays', { name: d.raceGoal.name, n }))}</b> · ${esc(t('race.open'))}</button>`; }
  if (d.recentRace && !d.recentRace.result) return `<button class="banner info" data-act="go-sub" data-sub="wettkampf" style="width:100%;text-align:left;margin-top:var(--s3)">${ic('trophy')} ${esc(t('race.enterResult', { name: d.recentRace.name }))}</button>`;
  return '';
}

function coachPreview(): string {
  const msgs = Object.values(STATE.coachMsgs || {}).filter((m: any) => m && !m.deleted && !m.folded && m.from !== 'user' && m.kind !== 'briefing').sort((a: any, b: any) => b.at - a.at);
  const m: any = msgs[0];
  if (!m || Date.now() - m.at > 3 * 86400000) return '';
  return sec(t('heute.coach'), `<button class="card" data-act="go-tab" data-tab="coach"><div class="lbl">${esc(m.title || t('coach.title'))}</div><div class="small" style="display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden">${esc(coachText(m))}</div></button>`);
}

function foodMini(): string {
  const n = nutritionToday();
  if (!n) return '';
  return sec(t('heute.food'), `<button class="card" data-act="go-sub" data-sub="essen"><div class="spread" style="flex-wrap:wrap;row-gap:2px"><b>${esc(n.typeLabel)}</b><span class="small muted num">${n.eaten != null ? `${n.eaten} / ` : ''}${n.low}-${n.high} kcal</span></div>${n.eaten != null ? bar(n.eaten / n.high * 100, n.eaten < n.low ? 'var(--warn)' : 'var(--good)') : `<div class="hint">${esc(t('heute.foodNone'))}</div>`}</button>`);
}

/* Entwurf B: Coach-Feed mit Zeitleiste */
function feedVariant(): string {
  const d = D(); const s = todayStatus();
  const day = findDay(d.today);
  const list = C.plannedSessions(STATE, day).map((x: any) => ({ ...x, date: d.today }));
  return `<div class="msg coach" style="max-width:100%"><div class="h">${ring(d.readiness.score, s.level, '', true)} <span style="color:${['var(--good)', 'var(--warn)', 'var(--bad)', 'var(--ink-2)'][s.level]}">${esc(s.word)}</span></div>${esc(s.line)}</div>
    ${sec(t('heute.timeline'), `<div class="list">${list.length ? list.map(x => sessionRow(x)).join('') : li({ icon: ic('moon'), title: t('heute.restDay') })}${nextRows().replace('<div class="list" style="margin-top:var(--s3)">', '').replace(/<\/div>$/, '')}</div>`)}
    ${sec(t('heute.values'), critTiles())}`;
}

/* Auftrag 18: freiwillige Hinweise (Laufschuhe, Zyklus) – nur wenn eingetragen */
function careHints(): string {
  const d = D(); const st = STATE.settings || {};
  // Auftrag 34: Zyklus nur, wenn das Profil nicht „männlich“ sagt (die Eingabe ist für Männer ohnehin ausgeblendet)
  const l = [(d.profile as any).sex !== 'm' ? cycleHint(st.cycle, d.today) : null, (d.profile as any).sex !== 'm' ? menopauseHint((d.profile as any).menopause, d.today) : null, shoeHint(STATE, PLAN.weeks || BASE_WEEKS, st.shoe, d.today)].filter(Boolean) as string[];
  return l.length ? `<div class="card stack" data-care-hints style="margin-top:var(--s3)">${l.map(x => `<div class="hint">${esc(x)}</div>`).join('')}</div>` : '';
}
/* Auftrag 41: abgelaufene bzw. fehlerhafte Verbindung deutlich im Heute-Tab (vorher nur unter Mehr bzw. im Fehlerprotokoll) */
function connBanner(): string {
  const list = connIssues(); if (!list.length) return '';
  return `<div class="banner warn stack" data-conn-issue style="margin-top:var(--s3)">${list.map(c => `<div class="spread" style="gap:8px;flex-wrap:wrap"><span class="small"><b>${esc(c.label)}:</b> ${esc(c.status === 'reauth' ? 'Anmeldung abgelaufen' : 'vorübergehend gestört, wir versuchen es weiter')}${c.since ? ` – keine neuen Daten seit ${esc(dowShort(ymd(new Date(c.since))))} ${esc(fmtDate(ymd(new Date(c.since))))}` : ''}.</span><button class="btn sm" data-act="conn-open" data-id="${esc(c.id)}">${esc(c.status === 'reauth' ? t('conn.reconnect') : 'Ansehen')}</button></div>`).join('')}</div>`;
}
/* Auftrag 41: einmal pro Woche kurz fragen, was mit offenen Einheiten der letzten 7 Tage ist (schnell abhaken bzw. „nicht gemacht“).
   Nach 3 Wochen ohne Eintrag gelten Einheiten als „ohne Eintrag“ (unbekannt) und tauchen hier nicht mehr auf. */
function weekAskList(): any[] { const d = D(); return forgottenSessions().filter((s: any) => s.date >= addDays(d.today, -7)).sort((a: any, b: any) => a.date.localeCompare(b.date)); }
function weekAskCard(): string {
  const d = D(); const wk = C.weekRange(d.today)[0];
  if ((STATE.settings || {}).weekAsk === wk) return '';
  const list = weekAskList(); if (list.length < 2) return '';
  return `<div class="card stack" data-week-ask style="margin-top:var(--s3)"><b>Hast du diese Woche trainiert?</b><div class="hint">${esc(`${list.length} Einheiten der letzten 7 Tage sind noch offen. Kurz abhaken hilft dem Plan – sonst rät er.`)}</div>
    <div class="list">${list.map((s: any) => `<div class="li" data-week-ask-row="${esc(s.id)}" style="--c:${SPORT_COLOR[s.sport] || 'var(--rest)'}"><span class="grow small">${esc(missedLabel(s))}</span><button class="btn sm" data-act="wa-done" data-sid="${esc(s.id)}" aria-label="${esc('Gemacht: ' + missedLabel(s))}">${ic('check')}</button><button class="btn ghost sm" data-act="wa-skip" data-sid="${esc(s.id)}">nicht gemacht</button></div>`).join('')}</div>
    <div class="row wrap"><button class="btn soft sm" data-act="wa-all" data-v="done">Alles gemacht</button><button class="btn ghost sm" data-act="wa-all" data-v="skip">Nichts davon gemacht</button><button class="btn ghost sm" data-act="wa-later">Später</button></div></div>`;
}
function weekAskClose(): void { const left = weekAskList(); if (!left.length) { STATE.settings = { ...(STATE.settings || {}), weekAsk: C.weekRange(D().today)[0] }; } }
on('wa-done', el => { const st = ensureSess(el.dataset.sid!); st.completed = true; st.skipped = false; weekAskClose(); saveState(); nav.rerender(); });
on('wa-skip', el => { const st = ensureSess(el.dataset.sid!); st.skipped = true; st.completed = false; weekAskClose(); saveState(); nav.rerender(); });
on('wa-all', el => { const done = el.dataset.v === 'done'; weekAskList().forEach((s: any) => { const st = ensureSess(s.id); st.completed = done; st.skipped = !done; }); weekAskClose(); saveState(); nav.rerender(); toast(done ? 'Als erledigt eingetragen' : 'Als nicht gemacht eingetragen'); });
on('wa-later', () => { STATE.settings = { ...(STATE.settings || {}), weekAsk: C.weekRange(D().today)[0] }; saveState(); nav.rerender(); });
/* Auftrag 41: Mitteilungen einmal freundlich anbieten (bisher hatte sie nur ein Nutzer an). iPhone: nur aus der App vom Home-Bildschirm. */
function notifyOffer(): string {
  const st = STATE.settings || {};
  if (st.notifyOffer || !HAS_PLAN) return '';
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent || '');
  const standalone = (navigator as any).standalone === true || (typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches);
  const supported = pushSupported();
  let granted = false; try { granted = typeof Notification !== 'undefined' && Notification.permission === 'granted'; } catch (e) { granted = false; }
  if (granted || (!supported && !ios)) return '';
  const home = ios && !standalone;
  return `<div class="card stack" data-notify-offer style="margin-top:var(--s3)"><b>Erinnerungen einschalten?</b><div class="hint">${esc('Die App erinnert dich an Einheiten und sagt Bescheid, wenn sich dein Plan ändert. Du kannst es jederzeit unter Mehr → Einstellungen ausschalten.')}</div>
    ${home ? `<div class="hint" data-notify-home>${esc('Auf dem iPhone geht das nur in der App vom Home-Bildschirm: in Safari unten auf „Teilen“ tippen → „Zum Home-Bildschirm“, dann die App von dort öffnen.')}</div>` : ''}
    <div class="row wrap">${home ? '' : `<button class="btn sm" data-act="notify-offer-on">Einschalten</button>`}<button class="btn ghost sm" data-act="notify-offer-no">${esc(home ? 'Verstanden' : 'Nein, danke')}</button></div></div>`;
}
on('notify-offer-no', () => { STATE.settings = { ...(STATE.settings || {}), notifyOffer: 'no' }; saveState(); nav.rerender(); });
on('notify-offer-on', async el => {
  (el as HTMLButtonElement).disabled = true;
  try { await enablePush(); await ensurePush(true); STATE.settings = { ...(STATE.settings || {}), notifyOffer: 'on' }; saveState(); toast(t('set.notifyOn')); }
  catch (e: any) { toast(e && e.message ? e.message : 'Mitteilungen konnten nicht eingeschaltet werden.'); (el as HTMLButtonElement).disabled = false; }
  nav.rerender();
});
/* Auftrag 44 (Vorschlag K): Wetter-Hinweise für Draußen-Einheiten heute und morgen (nur mit Ort im Profil) */
function weatherCard(): string {
  const d = D(); const r = (d.profile as any).region; if (!r || r.lat == null || r.lon == null) return '';
  const rows = [d.today, addDays(d.today, 1)].map((date, i) => {
    const day = findDay(date);
    const sports = [...new Set((i === 0 ? C.openSessions(STATE, day) : C.plannedSessions(STATE, day)).filter((s: any) => isOutdoor(s)).map((s: any) => s.sport as string))];
    if (!sports.length) return '';
    const hs = weatherHints(weatherFor(r, date, () => nav.rerender()), sports as string[]);
    return hs.length ? `<div class="small" data-weather-day="${i}"><b>${esc(t(i ? 'weather.tomorrow' : 'weather.today'))}:</b> ${hs.map(h => esc(h.text)).join(' ')}</div>` : '';
  }).filter(Boolean);
  return rows.length ? `<div class="banner warn stack" data-weather style="margin-top:var(--s3)"><b>${esc(t('weather.title'))}</b>${rows.join('')}</div>` : '';
}
/* Auftrag 44: vor einer möglichen Pause einmal freundlich fragen („Gibt es eine Winterpause?“) */
function breakAskCard(): string {
  const d = D(); const q = breakQuestion(d.profile, d.today); if (!q) return '';
  if (HAS_PLAN && skipAsks(STATE, BASE_WEEKS, profile(), d.today).some(x => x.kind === 'team')) return ''; // Auftrag 53: die Frage zum Ausgelassenen fragt schon nach der Pause
  const rng = `${fmtDayMonth(q.suggest.from)}–${fmtDayMonth(q.suggest.to)}`;
  return `<div class="card stack" data-break-ask style="margin-top:var(--s3)"><b>${esc(t(q.kind === 'winter' ? 'tm.askWinter' : 'tm.askSummer', { n: q.name }))}</b><div class="hint">${esc(t('tm.askHint'))}</div>
    <div class="row wrap"><button class="btn sm" data-act="ba-yes" data-k="${q.kind}" data-i="${q.team}">${esc(t('tm.askYes', { r: rng }))}</button><button class="btn ghost sm" data-act="ba-other" data-k="${q.kind}" data-i="${q.team}">${esc(t('tm.askOther'))}</button><button class="btn ghost sm" data-act="ba-no" data-k="${q.kind}" data-i="${q.team}">${esc(t('tm.askNo'))}</button></div></div>`;
}
/* Auftrag 52 (E1): übernommener Test mit verwechselter Einheit („2:31 für 200 m Brust“ war pro 100 m) – Korrektur mit Vorschau */
function testFixCard(): string {
  const d = D(); const o = testFixOffers(STATE, PLAN.weeks || [], profile(), d.today)[0]; if (!o) return '';
  return `<div class="card stack" data-test-fix="${esc(o.sid)}" style="margin-top:var(--s3)"><b>${esc(o.name)} vom ${esc(fmtDate(o.date))}: Wert prüfen</b>${o.doubts.map(x => `<div class="small">${esc(x.text)}</div>`).join('')}
    ${o.preview.length ? `<div class="small" data-test-fix-preview><b>Korrigiert ändert sich:</b><ul>${o.preview.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}
    <div class="row wrap"><button class="btn sm" data-act="tf-yes" data-sid="${esc(o.sid)}">Korrigieren</button><button class="btn ghost sm" data-act="tf-no" data-sid="${esc(o.sid)}">Stimmt so</button></div></div>`;
}
on('tf-yes', el => {
  const sid = el.dataset.sid!; const r = applyTestFix(STATE, PLAN.weeks || [], profile(), sid, D().today); if (!r) return;
  STATE.sessions[sid] = r.st; saveProfile(r.profile);
  const rf = refreshFuture(BASE_WEEKS, profile(), D().today, STATE); if (rf.changed) replacePlanInPlace({ ...PLAN, weeks: rf.weeks });
  saveState(); invalidate(); toast('Test-Werte korrigiert'); nav.rerender();
});
on('tf-no', el => {
  const sid = el.dataset.sid!; const st = STATE.sessions[sid]; const o = testFixOffers(STATE, PLAN.weeks || [], profile(), D().today).find(x => x.sid === sid);
  // „stimmt so“ gilt je Feld (st.testOk wie in der Einheit), damit dieselbe Rückfrage nicht wiederkommt
  if (st && o) STATE.sessions[sid] = { ...st, testOk: [...new Set([...(Array.isArray(st.testOk) ? st.testOk : []), ...o.doubts.map(x => x.key)])] };
  saveState(); invalidate(); nav.rerender();
});
/* Auftrag 52 (Teil 2): Plan passt nicht zum nächsten A/B-Ziel – neuer Plan als Vorschau, gilt erst nach „Übernehmen“ */
function goalOfferCard(): string {
  if (!HAS_PLAN) return '';
  const o = goalOffer(); if (!o) return '';
  const why = o.why.slice(0, 2).join(', ');
  const lines = (v: any) => v.lines.length ? `<ul>${v.lines.map((x: string) => `<li>${esc(x)}</li>`).join('')}</ul>` : '';
  const vs = o.variants.map(v => `<div class="small" data-goal-variant="${v.key}">${o.variants.length > 1 ? `<b>${esc(v.label)}:</b>` : ''}${v.extra ? ` ${esc(v.extra)}` : ''}${lines(v)}</div>`).join('');
  return `<div class="card stack" data-goal-offer style="margin-top:var(--s3)"><b>${esc(shortTitle(`Plan auf ${o.goalName} ausrichten`))}</b><div class="small">Bisher: ${esc(why)}.</div>
    <details class="more" data-goal-preview><summary>Vorschau<span class="chev">${ic('down')}</span></summary><div class="body stack">${vs}</div></details>
    ${o.hint3 ? `<div class="hint" data-goal-hint3>${esc(o.hint3)}</div>` : ''}
    <div class="row wrap">${o.variants.map(v => `<button class="btn sm" data-act="gp-yes" data-k="${v.key}">${esc(v.label)}</button>`).join('')}<button class="btn ghost sm" data-act="gp-no">Nicht jetzt</button></div></div>`;
}
on('gp-yes', el => { const r = applyGoalOffer(el.dataset.k!); invalidate(); toast(r.msg); nav.rerender(); });
on('gp-no', () => { dismissGoalOffer(); invalidate(); nav.rerender(); });
/* Auftrag 52 (Nachtrag 3): Widersprüche in den eigenen Angaben – fragen mit Vorschau, nie still ändern (eine Frage auf einmal) */
function doubtCard(): string {
  if (!HAS_PLAN) return '';
  const q = profileDoubts(profile())[0]; if (!q) return '';
  const pv = q.options.filter(o => o.preview.length).map(o => `<div class="small" data-doubt-preview="${o.key}"><b>${esc(o.label)}:</b><ul>${o.preview.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`).join('');
  return `<div class="card stack" data-doubt="${q.id}" style="margin-top:var(--s3)"><b>${esc(shortTitle(q.title))}</b><div class="small">${esc(q.text)}</div>${pv}
    <div class="row wrap">${q.options.map((o, i) => `<button class="btn ${i ? 'ghost ' : ''}sm" data-act="pd-opt" data-id="${q.id}" data-k="${o.key}">${esc(o.label)}</button>`).join('')}</div></div>`;
}
on('pd-opt', el => {
  const id = el.dataset.id!, k = el.dataset.k!; const q = profileDoubts(profile()).find(x => x.id === id); const o = q && q.options.find(x => x.key === k);
  const r = applyProfileDoubt(profile(), id, k); if (!r) return;
  saveProfile(r.profile);
  if (r.replan) { const rr = replanFuture('Angaben abgeglichen', o ? o.preview.join(' ') : 'Profil angepasst.'); toast(rr.ok ? 'Übernommen, Plan angepasst.' : rr.msg); }
  else if (o && o.preview.length) toast('Übernommen');
  invalidate();
  if (o && o.go) { nav.go(o.go); return; }
  nav.rerender();
});
/* Auftrag 53 (Punkt 2): wiederholt Ausgelassenes – einmal fragen „Verschieben, kürzer oder streichen?“ bzw. bei festen Terminen
   „Winterpause?“; Vorschau unter den Knöpfen, nach dem Übernehmen „Rückgängig“ (alter Stand von Profil und Änderungen zurück). */
function skipAskCard(): string {
  if (!HAS_PLAN) return '';
  const d = D(); const q = skipAsks(STATE, BASE_WEEKS, profile(), d.today)[0]; if (!q) return '';
  const pv = q.options.filter(o => o.preview.length).map(o => `<div class="small" data-skip-preview="${o.key}"><b>${esc(o.label)}:</b> ${esc(o.preview.join(' '))}</div>`).join('');
  return `<div class="card stack" data-skip-ask="${esc(q.sig)}" style="margin-top:var(--s3)"><b>${esc(q.title)}</b><div class="small">${esc(q.text)}</div>
    <details class="more" data-skip-details><summary>Vorschau<span class="chev">${ic('down')}</span></summary><div class="body stack">${pv}</div></details>
    <div class="row wrap">${q.options.map((o, i) => `<button class="btn ${i ? 'ghost ' : ''}sm" data-act="sk-opt" data-sig="${esc(q.sig)}" data-k="${o.key}">${esc(o.label)}</button>`).join('')}</div></div>`;
}
on('sk-opt', el => {
  const d = D(); const sig = el.dataset.sig!, k = el.dataset.k as any;
  const q = skipAsks(STATE, BASE_WEEKS, profile(), d.today).find(x => x.sig === sig); const o = q && q.options.find(x => x.key === k);
  const before = profile(); const r = applySkipAsk(STATE, BASE_WEEKS, before, d.today, sig, k, addDays(d.today, 1)); if (!r || !q || !o) return;
  saveProfile(r.profile);
  const now = Date.now(); const ids: string[] = [];
  r.adjustments.forEach((a, i) => { STATE.adjustments[a.id] = { ...a, createdAt: now + i, date: d.today }; ids.push(a.id); });
  if (ids.length) { rebuildPlanIndex(); saveState(); }
  let msg = o.preview.length ? 'Übernommen' : 'Gemerkt';
  if (r.replan) { const rr = replanFuture(q.kind === 'team' ? (q.brk ? q.brk.label : 'Pause') + ' eingetragen' : q.kind === 'pause' ? q.name + ': Ersatz' : 'Wiederholt ausgelassen', r.lines.join('. ') + '.'); msg = rr.ok ? 'Übernommen, Plan angepasst.' : rr.msg; }
  invalidate();
  if (o.go) { nav.go(o.go); return; }
  nav.rerender();
  if (!o.preview.length) { toast(msg); return; }
  toast(msg, { label: t('plan.undo'), run: () => {
    // Auftrag 57: Ersatz in der Pause zurücknehmen heißt ausdrücklich „nicht gewünscht“ (sonst baut die Neuplanung ihn wieder ein)
    saveProfile(q.kind === 'pause' ? { ...before, pauseFill: 'off', skipAsked: { ...(before.skipAsked || {}), [sig]: d.today } } : before);
    ids.forEach(id => { if (STATE.adjustments[id]) STATE.adjustments[id] = { ...STATE.adjustments[id], undone: true }; });
    if (ids.length) rebuildPlanIndex();
    if (r.replan) replanFuture('Rückgängig', 'Vorherigen Stand wiederhergestellt.'); else saveState();
    invalidate(); nav.rerender(); toast('Rückgängig gemacht');
  } });
});
/* Auftrag 46: einmal nachfragen, wenn Trainingszeit bzw. Morgen-Zeitfenster nicht zu den Aufzeichnungen passen */
function timeAskCard(): string {
  const d = D(); const q = timeQuestion(profile(), STATE, d.today); if (!q) return '';
  return `<div class="card stack" data-time-ask="${q.kind}" style="margin-top:var(--s3)"><div>${esc(q.text)}</div><div class="row wrap"><button class="btn sm" data-act="ta-yes" data-k="${q.kind}">${q.kind === 'morning' ? 'Entfernen' : 'Ändern'}</button><button class="btn ghost sm" data-act="ta-no" data-k="${q.kind}">Behalten</button></div></div>`;
}
on('ta-no', el => { const p: any = { ...profile() }; p.timeAsked = { ...(p.timeAsked || {}), [el.dataset.k!]: true }; saveProfile(p); invalidate(); nav.rerender(); });
on('ta-yes', el => {
  const p: any = profile();
  if (el.dataset.k === 'morning') { saveProfile(removeMorning(p)); const r = replanFuture('Morgen-Zeitfenster entfernt', 'Plan angepasst.'); invalidate(); toast(r.ok ? 'Morgen-Zeitfenster entfernt, Plan angepasst.' : r.msg); nav.rerender(); return; }
  saveProfile({ ...p, timeOfDay: '', timeOfDayAt: null, timeAsked: { ...(p.timeAsked || {}), slot: true } }); invalidate(); nav.go('mehr:profil');
});
function markAsked(p: any, i: number, kind: string, year: number, addBreak?: any): void {
  const list = teamsOf(p).map(normTeam);
  if (!list[i]) return;
  list[i] = { ...list[i], askedBreak: { ...(list[i].askedBreak || {}), [kind]: year }, ...(addBreak ? { breaks: [...(list[i].breaks || []), addBreak] } : {}) };
  setTeams(p, list);
}
on('ba-yes', el => { const d = D(); const q = breakQuestion(d.profile, d.today); if (!q) return; const p: any = profile(); markAsked(p, +el.dataset.i!, el.dataset.k!, +d.today.slice(0, 4), q.suggest); saveProfile(p); const r = replanFuture(t('ob.singleReason', { b: q.suggest.label || 'Pause' }), t('tm.askSaved')); invalidate(); toast(r.ok ? t('tm.askSaved') : r.msg); nav.rerender(); });
on('ba-no', el => { const d = D(); const p: any = profile(); markAsked(p, +el.dataset.i!, el.dataset.k!, +d.today.slice(0, 4)); saveProfile(p); invalidate(); nav.rerender(); });
on('ba-other', el => { const d = D(); const p: any = profile(); markAsked(p, +el.dataset.i!, el.dataset.k!, +d.today.slice(0, 4)); saveProfile(p); invalidate(); nav.go('mehr:beruecksichtigungen'); });
/* Auftrag 44: „Ergänzen“-Karte für freiwillige Teile des Fragebogens – höchstens eine pro Tag, derselbe Teil den ganzen Tag */
function ergaenzenCard(): string {
  if (!HAS_PLAN || !STATE.profile) return '';
  const d = D(); const st = STATE.settings || {}; const e = st.ergaenzen || {};
  const p = profile();
  let id: string | null = e.day === d.today ? e.block : null;
  if (id && blockAnswered(id, p)) return '';
  if (!id) {
    if (e.day === d.today) return '';
    // Uhr und Einstiegstest nur, solange noch keine Aufzeichnungen da sind (wer schon Daten hat, braucht beides nicht mehr)
    const hasData = (d.activities || []).length >= 3;
    id = OPTIONAL_BLOCKS.filter(b => !(hasData && (b === 'devices' || b === 'test'))).find(b => !blockAnswered(b, p) && !(e.later && e.later[b] && e.later[b] > addDays(d.today, -14))) || null;
    if (!id) return '';
    STATE.settings = { ...st, ergaenzen: { ...e, day: d.today, block: id } };
  }
  const b = BLOCKS.find(x => x.id === id)!;
  return `<div class="card stack" data-ergaenzen="${esc(id)}" style="margin-top:var(--s3)"><b>${esc(t('erg.title', { b: b.title }))}</b><div class="hint">${esc(b.intro)} ${esc(t('erg.hint'))}</div>
    <div class="row wrap"><button class="btn sm" data-act="erg-go" data-b="${esc(id)}">${esc(t('erg.go'))}</button><button class="btn ghost sm" data-act="erg-later" data-b="${esc(id)}">${esc(t('erg.later'))}</button></div></div>`;
}
on('erg-go', el => startSingle(el.dataset.b!));
on('erg-later', el => { const st = STATE.settings || {}; const e = st.ergaenzen || {}; STATE.settings = { ...st, ergaenzen: { ...e, later: { ...(e.later || {}), [el.dataset.b!]: D().today } } }; saveState(); nav.rerender(); });
/** Auftrag 55: Kernsatz eines Hinweises für das Banner – der fette Titel der Karte, sonst ihr erster Satz (umgeschrieben wird nichts) */
export function hintHeadline(html: string): string {
  const plain = (x: string) => x.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
  const b = /<b>([\s\S]*?)<\/b>/.exec(html); const bt = b ? plain(b[1]) : '';
  if (bt.length >= 12) return bt;
  const all = plain(html); const m = /^(.{8,}?[.?!])(\s|$)/.exec(all);
  return m ? m[1] : all;
}
const WARN_HINTS = new Set(['conn', 'weather', 'testfix']);
function hintBanner(shown: [string, string][]): string {
  if (!shown.length) return '';
  const kind = shown.some(([k]) => WARN_HINTS.has(k)) ? 'warn' : 'info';
  const first = shown.find(([k]) => WARN_HINTS.has(k)) || shown[0];
  return `<details class="k-hints" data-more-hints><summary class="banner ${kind}">${ic(kind === 'warn' ? 'info' : 'bell')}<span class="grow k-oneline">${esc(hintHeadline(first[1]))}</span>${shown.length > 1 ? `<span class="pill">${esc(t('heute.hintsN', { n: shown.length }))}</span>` : ''}<span class="chev">${ic('down')}</span></summary><div class="body stack">${shown.map(([, h]) => h).join('')}</div></details>`;
}
/* Auftrag 55: „Etwas nicht okay?“ – ein ruhiger Knopf statt zwei auffälliger (krank / Schmerzen), dieselben Abläufe dahinter */
on('not-ok', () => openSheet(t('heute.notOk'), () => `<div class="stack"><div class="small muted">${esc(t('heute.sickOrHurt'))}</div><div class="list">${li({ act: 'notok-pick', data: { to: 'ill-start' }, icon: ic('sick'), color: 'var(--rest)', title: t('heute.imSick'), sub: t('heute.notOkSick') })}${li({ act: 'notok-pick', data: { to: 'coach-ask', text: t('heute.painSay') }, icon: ic('pulse'), color: 'var(--rest)', title: t('heute.pain'), sub: t('heute.notOkPain') })}${li({ act: 'notok-pick', data: { to: 'checkin-open' }, icon: ic('heart'), color: 'var(--rest)', title: t('heute.enterValues'), sub: t('heute.notOkValues') })}</div></div>`));
on('notok-pick', (el, ev) => { const to = el.dataset.to || ''; closeSheet(); const fn = ACTIONS[to]; if (fn) fn(el, ev); });
export function renderHeute(): string {
  const d = D();
  // Fix 3.23.0: Datum schrumpft nicht (bei langem Zielnamen war es 12 px breit), die Ziel-Pille bricht in die nächste Zeile um
  const head = `<div class="spread heute-head" style="margin:var(--s1) 2px var(--s3)"><div><div class="lbl">${esc(dowLong(d.today))}, ${fmtDate(d.today)}</div></div>${d.goal && d.goal.date ? `<span class="pill hl">${esc(t('heute.goalIn', { name: d.goal.name, n: daysUntil(d.today, d.goal.date) }))}</span>` : ''}</div>${syncStatusLine()}`;
  // Auftrag 28: jede Karte für sich – ein Fehler in einer Karte zeigt nur dort „konnte nicht geladen werden“
  const b = (name: string, fn: () => string) => safeBlock('heute-' + name, fn);
  const week = () => sec(t('heute.week'), weekStrip());
  if (UI.heuteVariant === 'feed') return head + b('conn', connBanner) + b('feed', feedVariant) + b('illness', illnessBlock) + b('race', raceBanner) + b('week', week) + b('food', foodMini);
  // Auftrag 43 (Vorschlag C): höchstens 2 Hinweis-Karten gleichzeitig (Reihenfolge: Verbindung, offene Einheiten, Mitteilungen, Pflege-Hinweise),
  // der Rest eingeklappt unter „Weitere Hinweise“ – die Einheit des Tages rutscht nicht nach unten
  // Auftrag 44: Wetter (Sicherheit) direkt nach der Verbindung, Pausen-Frage und „Ergänzen“ zuletzt (höchstens eine pro Tag)
  const hints: [string, () => string][] = [['conn', connBanner], ['testfix', testFixCard], ['weather', weatherCard], ['goaloffer', goalOfferCard], ['weekask', weekAskCard], ['skipask', skipAskCard], ['breakask', breakAskCard], ['timeask', timeAskCard], ['doubt', doubtCard], ['notify', notifyOffer], ['care', careHints], ['erg', ergaenzenCard]];
  const shown = hints.map(([k, fn]) => [k, b(k, fn)] as [string, string]).filter(([, h]) => h && h.trim());
  const top = new Map(shown.slice(0, 2)); const rest = shown.slice(2);
  const hint = (k: string) => top.get(k) || '';
  // Auftrag 55 (B neu): Hauptsache oben (Ring, Einheit), alle Hinweise in einem schmalen Banner (antippen = alle Hinweise mit ihren Knöpfen)
  if (newLook()) {
    const headB = `${d.goal && d.goal.date ? `<div class="heute-head"><span class="pill hl">${esc(t('heute.goalIn', { name: d.goal.name, n: daysUntil(d.today, d.goal.date) }))}</span></div>` : ''}${syncStatusLine()}`;
    const ill = b('illness', illnessBlock);
    const nok = ill.includes('data-health') ? `<button class="btn ghost block k-notok" data-act="not-ok">${esc(t('heute.notOk'))}</button>` : ill;
    return headB + b('answer', answerCard) + hintBanner(shown) + b('race', raceBanner) + sec(t('heute.next'), b('next', nextRows)) + nok + b('week', week) + b('coach', coachPreview) + b('food', foodMini) + b('recovery', recoveryReminder);
  }
  const more = () => rest.length ? `<details class="more" data-more-hints style="margin-top:var(--s3)"><summary>${esc(t('heute.moreHints', { n: rest.length }))}<span class="chev">${ic('down')}</span></summary><div class="body stack">${rest.map(([, h]) => h).join('')}</div></details>` : '';
  return head + hint('conn') + hint('testfix') + hint('weather') + hint('goaloffer') + b('answer', answerCard) + b('illness', illnessBlock) + hint('weekask') + hint('skipask') + hint('breakask') + hint('timeask') + hint('doubt') + b('race', raceBanner) + hint('care') + b('next', nextRows) + hint('notify') + hint('erg') + more() + b('week', week) + b('coach', coachPreview) + b('food', foodMini) + b('recovery', recoveryReminder); // Auftrag 28: unten, damit nichts verrutscht
}

on('plan-day', el => { UI.planDate = el.dataset.date; nav.go('plan'); });
on('checkin-open', () => openCheckin(D().today));


/* Offene (vergessene) Einheiten. Auftrag 37: je Einheit Wochentag + Datum („Mi, 11.11. · Lockerer Lauf 40 min“), nach Datum sortiert;
   „Nachtragen“ öffnet die Einheit dieses Tages, „Nicht gemacht“ markiert nur diese; „Alle als nicht gemacht“ bleibt. */
export function missedLabel(s: any): string {
  const title = String(s.title || '');
  const min = s.plannedMinutes && !/\bmin\b/.test(title) ? ` ${duration(s.plannedMinutes)}` : '';
  return `${dowShort(s.date)}, ${fmtDate(s.date)} · ${title}${min}`;
}
function missedSheet(): string {
  const list = forgottenSessions().slice().sort((a: any, b: any) => a.date.localeCompare(b.date) || String(a.slot || '').localeCompare(String(b.slot || '')));
  if (!list.length) return `<div class="empty">${esc(t('heute.missedNone'))}</div>`;
  return `<div class="stack"><div class="hint">${esc(t('heute.missedHint'))}</div><div class="list" data-missed-list>${list.map((s: any) => `<div class="li missed-row" data-missed="${esc(s.id)}" data-date="${esc(s.date)}" style="--c:${SPORT_COLOR[s.sport] || 'var(--rest)'}">
      <div class="missed-main">${sportIc(s.sport)}<span class="grow"><span class="t" data-missed-label>${esc(missedLabel(s))}</span><br><span class="s">${esc(metaLine(s))}</span></span></div>
      <div class="row missed-btns"><button class="btn sm" data-act="missed-enter" data-sid="${esc(s.id)}">Nachtragen</button><button class="btn ghost sm" data-act="missed-skip" data-tk="session" data-tid="${esc(s.id)}" data-tdate="${esc(s.date)}" data-tsport="${esc(s.sport)}">Nicht gemacht</button></div></div>`).join('')}</div>
    <button class="btn ghost" data-act="missed-skip-all">${esc(t('heute.missedSkipAll'))}</button></div>`;
}
on('missed-open', () => openSheet(t('heute.missedTitle'), missedSheet));
on('missed-enter', el => { openSession(el.dataset.sid!); });
on('missed-skip', el => { const st = ensureSess(el.dataset.tid!); st.skipped = true; st.completed = false; saveState(); nav.rerender(); refreshSheet(); });
on('missed-skip-all', el => {
  if (!armed(el, t('common.sure'))) return;
  const list = forgottenSessions(); list.forEach((s: any) => { const st = ensureSess(s.id); st.skipped = true; st.completed = false; });
  saveState(); closeSheet(); nav.rerender(); toast(t('heute.missedSkipped', { n: list.length }));
});

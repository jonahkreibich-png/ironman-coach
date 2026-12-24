import { plainWordsSeq, plainWords } from '../../../shared/plainwords';
import { isSyncOn, apiCall, syncNow } from '../sync';
import { actualStrength, actualTitle, actualSport, plannedLine, changedOf, actualMetrics } from '../../../shared/results';
import {describeTrainingBlocks} from '../../../shared/training-templates26';
/* Einheit: Ansicht und Bearbeiten im Sheet, Abhaken. Werte von der Uhr tragen ihre Quelle,
   Korrekturen von Hand gelten ab dann, „Auf Original zurücksetzen“ holt die Werte der Uhr zurück. */
import * as C from '../../../shared/core';
import { intervalsOf } from '../../../shared/activity/structure';
import { reviewSoon } from '../review';
import { coachText } from '../data';
import { STATE, SESS_BY_ID, saveState, saveSoon, profile, saveProfile, PLAN, BASE_WEEKS, replacePlanInPlace } from '../store';
import { esc, fmtDate, dowShort, todayStr } from '../util';
import { t } from '../../../shared/i18n';
import { duration, dist, num, pace, swimPace, speed, mmss } from '../../../shared/i18n';
import { on, onChange, onInput, openSheet, refreshSheet, closeSheet, srcBadge, sportIc, gearChips, sportLabel, more, field, ic, pill, timeField, readTime, tfInvalid, secToMmss, splitUnit, type Metric, sportTile, metrics } from '../kit';
import { sessState, ensureSess, effStatus } from '../domain';
import { setSessionMetricManual, resetSessionMetrics } from '../../../shared/activity/merge';
import { diagramSvg } from '../../../shared/workoutdiagram';
import { nav } from '../nav';
import { changeBlock, ablaufPart, totalsBlock, feelBlock, zonePill, strengthHistory } from './fieldsui';
import { strengthProgress } from '../../../shared/strength';
import { isMinor } from '../../../shared/profile';
import { attrsOf } from './ablaufstate';
import { undoButton } from '../undo';
import { checkTestResult, checkSwimSkill } from '../testupdate';
import { structureOf, plannedSwimKm } from '../../../shared/coach/explain';
import { toast } from '../toast';
import { SPORT_COLOR } from '../icons';
import { newLook } from '../look';
import { kmOf, totalOf } from '../planview';
import { convertBlock } from './convertui';
import { doneSummary, type DoneSummary } from '../../../shared/ablauf';
import { shortPlan } from '../../../shared/workouts';
import { ivThr } from '../../../shared/coach/review';
import { shortTitle, plainText, withoutDur } from '../../../shared/texttidy';
import { isTestUnit, testGuide, openTotals } from '../../../shared/testguide';
import { testResult, undoTestUpdate, applyTestUpdate, testUpdateFor } from '../../../shared/fields';
import { refreshFuture } from '../../../shared/refresh';

export function zoneText(s: any): string {
  // Auftrag 49: ein Test hat keine Zone („Zone 3“ passte nicht zum Kraul-Check)
  if (isTestUnit(s)) return 'Test';
  const bpm = C.zoneBpm(s, profile().thresholds, null);
  return [s.zone, bpm].filter(Boolean).join(' · ');
}
export function metaLine(s: any): string {
  // Auftrag 35/38: Lauf/Rad mit Minuten und km (dieselben Zahlen wie die Gesamtzeile der Einheit)
  const k = kmOf(s);
  // Auftrag 52 (1b): offener Test-Teil → Dauer bzw. Strecke nur ungefähr
  const o = openTotals(s); const ca = (x: string, open: boolean) => (open ? 'ca. ' + x : x);
  if (k) return [ca(duration(s.plannedMinutes || k.min), o.time), `ca. ${dist(k.km)}`, zoneText(s) || null].filter(Boolean).join(' · ');
  return [s.plannedMinutes ? ca(duration(s.plannedMinutes), o.time) : null, (s.sport === 'swim' ? swimKm(s) : s.plannedKm) ? ca(s.sport === 'swim' ? swimM(s) : dist(s.plannedKm), o.dist) : null, zoneText(s) || null].filter(Boolean).join(' · ');
}
/** Auftrag 55 (B neu): dieselben Zahlen wie metaLine, als große Kennzahlen (Dauer, Strecke, Puls bzw. Bereich) – eine Quelle */
export function sessFigures(s: any): Metric[] {
  const k = kmOf(s); const o = openTotals(s); const out: Metric[] = [];
  const min = k ? s.plannedMinutes || k.min : s.plannedMinutes;
  if (min) { const d = splitUnit(duration(min)); out.push({ v: d.v, u: d.u, l: o.time ? 'Dauer, ungefähr' : 'Dauer' }); }
  const km = k ? k.km : s.sport === 'swim' ? swimKm(s) : s.plannedKm;
  if (km) { const d = splitUnit(s.sport === 'swim' ? swimM(s) : dist(km)); out.push({ v: d.v, u: d.u, l: k || o.dist ? 'Strecke, ungefähr' : 'Strecke' }); }
  if (isTestUnit(s)) out.push({ v: 'Test', l: 'Art' });
  else {
    const bpm = C.zoneBpm(s, profile().thresholds, null);
    if (bpm) { const d = splitUnit(String(bpm).replace(/^unter /, '<')); out.push({ v: d.v.replace('-', '–'), u: d.u, l: plainWords(String(s.zone || 'Puls'), 'title') }); }
    else if (s.zone) out.push({ v: plainWords(String(s.zone), 'title'), l: 'Bereich' });
  }
  return out.slice(0, 3);
}
const swimKm = (s: any) => plannedSwimKm(s, profile(), todayStr());
const swimM = (s: any) => `${Math.round((swimKm(s) || 0) * 1000).toLocaleString('de-DE')} m`;
/** Auftrag 38: was laut Ablauf wirklich gemacht wurde (Titel, Änderungen) – eine Quelle mit dem Coach (shared/ablauf doneSummary) */
export function doneOf(s: any, st: any = sessState(s.id)): DoneSummary | null {
  if (!s || !st || !st.completed || !s.spec || !['run', 'bike', 'swim'].includes(s.sport) || changedOf(st)) return null;
  try { return doneSummary(s, st, st.activityId ? STATE.activities?.[st.activityId] : null, ivThr(profile()), s.sport); } catch (_) { return null; }
}
/** Historical completed strength uses results; the sheet retains its original prescription. */
export function sessionTitle(s: any, st: any = sessState(s.id), o: { noDur?: boolean } = {}): string {
  // Auftrag 29: anders gemacht → der Titel zeigt, was wirklich gemacht wurde (eine Quelle: shared/results actualTitle)
  // Auftrag 53: auch das Gemachte mit dem einfachen Wort („zügig“ statt „Sweet Spot“), wie der geplante Titel (Fehlerart W4)
  if (st?.completed && changedOf(st)) return plainWords(actualTitle(s, st, st.activityId ? STATE.activities?.[st.activityId] : null, o), 'title');
  const d = doneOf(s, st); if (d && d.changed) return plainWords(d.title, 'title');
  const tt = s.sport === 'strength' && st?.completed ? actualStrength(st, st.activityId ? STATE.activities?.[st.activityId] : null).title : shortTitle(s.title);
  return o.noDur ? withoutDur(tt, s.plannedMinutes) : tt;
}
/** kleine Zeile „geplant: …“ unter dem Titel (nur wenn anders gemacht) */
/** Auftrag 57 (Punkt 2): Schlüsseleinheit erledigt, aber ohne den harten Hauptteil (Runden zeigen nur lockeres Tempo) */
export function easyInstead(s: any, st: any = sessState(s.id)): boolean { try { const k = st?.completed ? C.keyCheckOf({ ...STATE, profile: profile() }, s, '') : null; return !!(k && k.easy && k.measured); } catch (_) { return false; } }
export function plannedHtml(s: any, st: any = sessState(s.id)): string { const d = doneOf(s, st); const p = st?.completed ? (easyInstead(s, st) ? 'erledigt, aber locker (ohne Intervalle)' : '') || plannedLine(s, st) || (d && d.changed && d.title !== s.title ? `geplant: ${shortTitle(s.title)}` : '') : ''; return p ? `<span class="planned-was xs muted" data-planned-was>${esc(p)}</span>` : ''; }
export function doneLine(s: any): string { return doneLineOf(sessState(s.id), s.sport); }
/** Auftrag 55: dieselben Teile wie doneLineOf, mit Beschriftung (für große Kennzahlen und „Geplant / Gemacht“ nebeneinander) – eine Quelle */
export function doneParts(st: any, sport: string, o: { noMin?: boolean } = {}): { txt: string; l: string; v?: string; u?: string }[] {
  // Auftrag 54 (W6): dieselbe Quelle wie Plan-Zeile, Tageskopf und Belastung (actualMetrics), nicht das gespeicherte Feld allein
  const m: any = actualMetrics(st || {}, (st && st.activityId && STATE.activities?.[st.activityId]) || null); const s = { sport };
  const parts: { txt: string; l: string; v?: string; u?: string }[] = [];
  // o.noMin: die Dauer steht schon rechts in der Zeile (jede Zahl nur einmal)
  if (m.min && !o.noMin) parts.push({ txt: duration(+String(m.min).replace(',', '.')), l: 'Dauer' });
  if (s.sport === 'swim' && m.meters) parts.push({ txt: `${Number.isFinite(+m.meters) ? (+m.meters).toLocaleString('de-DE') : m.meters} m`, l: 'Strecke' }); else if (m.km) parts.push({ txt: dist(+String(m.km).replace(',', '.')), l: 'Strecke' });
  // Auftrag 49 (Vorschlag Y): Pace aus Dauer und Strecke, wenn sie nicht eingetragen ist
  const nm = (v: any) => { const x = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(x) && x > 0 ? x : null; };
  const pc = m.pace || (s.sport === 'run' && nm(m.min) && nm(m.km) ? secToMmss(Math.round(nm(m.min)! * 60 / nm(m.km)!)) : '');
  if (pc && s.sport === 'run') parts.push({ txt: `${pc}/km`, l: 'Tempo' });
  if (m.pace100 && s.sport === 'swim') parts.push({ txt: `${m.pace100}/100 m`, l: 'Tempo' });
  if (m.hr) parts.push({ txt: `${t('m.hr')} ${m.hr}`, l: t('m.hr'), v: String(m.hr), u: 'bpm' });
  if (s.sport === 'strength') parts.push(...actualStrength(st || {}, STATE.activities?.[(st || {}).activityId]).exercises.slice(0, 3).map((e: any) => ({ txt: String(e.name), l: '' })));
  return parts;
}
/** Auftrag 48: „Gemacht: …“ aus dem Datensatz – gleich für Plan-Einheiten (Zustand) und Extra-Einheiten (der Eintrag selbst) */
/** Auftrag 57 (7): Gemachtes als große Kennzahlen (höchstens 3, nur mit Zahl) – dieselben Teile wie die Zeile (eine Quelle) */
export function doneFigures(s: any, st: any = sessState(s.id)): Metric[] {
  return doneParts(st, s.sport).filter(p => p.l && /\d/.test(p.txt)).slice(0, 3).map(p => { if (p.v) return { v: p.v, u: p.u, l: p.l }; const d = splitUnit(p.txt); return { v: d.v, u: d.u, l: p.l }; });
}
export function doneLineOf(st: any, sport: string, o: { noMin?: boolean } = {}): string { return doneParts(st, sport, o).map(p => p.txt).join(' · '); }
/* ---------- Auftrag 41: Änderungs-Box ohne Wiederholungen ----------
   Netto-Unterschied Original → jetzt (nur Felder, die sich wirklich unterscheiden), darunter die Schritte ohne Doppelte, mit Datum.
   Ohne echten Unterschied keine Box und kein Abzeichen. Interne Platzhalter erscheinen nie (KI-Sperre bleibt auf dem Server). */
const INTERNAL_TXT = /Trainingsangabe \(Begründung nicht für die KI freigegeben\)/g;
const isTestLike = (x: any) => !!x && C.isTestOrRace(x) && !x.race && !/statt: /.test(String(x.title || ''));
/* Auftrag 50: heutige/vergangene Einheit – „Original“ ist der Stand zu Tagesbeginn (frühere automatische Änderungen gehören zum Soll) */
const dayView = (s: any) => (s && s._dayOrig && (s.date || '9') <= todayStr() ? { ...s, _orig: s._dayOrig, _adj: s._dayAdj } : s);
export function adjLabel(s: any): string {
  const nc = C.netChange(s, todayStr()); if (!nc) return '';
  s = dayView(s);
  if (nc.added) return t('st.added');
  const o0 = s._orig; if (o0 && isTestLike({ title: o0.title }) && !isTestLike(s) && !s.cancelled) return t('st.testChanged');
  return nc.moved && nc.adjusted ? t('st.movedAdjusted') : nc.moved ? t('st.moved') : t('st.adjusted');
}
const dayTxt = (d: string) => (d ? `${dowShort(d)} ${fmtDate(d)}` : '');
function cleanTxt(x: any, s: any): string { return String(x || '').replace(INTERNAL_TXT, (s._orig && s._orig.title) || s.title || 'Einheit').trim(); }
function stepText(a: any, s: any): string {
  let w = cleanTxt(a.what, s);
  const m = /^(.+?)\s+→\s+(.+)$/.exec(w); if (m && m[1].trim() === m[2].trim()) w = '';
  if (!w) w = a.type === 'move' && a.to ? `verschoben auf ${dayTxt(a.to)}` : a.type === 'cancel' ? 'entfällt' : 'angepasst';
  return w;
}
function amountTxt(x: any): string { return x.plannedKm ? (x.sport === 'swim' ? `${Math.round(x.plannedKm * 1000)} m` : dist(x.plannedKm)) : ''; }
export function adjBox(s: any): string {
  const nc = C.netChange(s, todayStr()); if (!nc) return '';
  s = dayView(s);
  const list = (s._adj || []).map((aid: string) => STATE.adjustments[aid]).filter(Boolean);
  const o = s._orig || {};
  const rows: [string, string, string, string][] = [];
  const add = (key: string, label: string, a: string, b: string) => { if (String(a) !== String(b)) rows.push([key, label, a || '–', b || '–']); };
  if (!nc.added) {
    if (nc.moved) add('date', 'Tag', dayTxt(o.date), dayTxt(s.date));
    if (nc.fields.includes('title')) add('title', 'Titel', shortTitle(o.title), shortTitle(s.title));
    if (nc.fields.includes('plannedMinutes')) add('min', 'Dauer', o.plannedMinutes ? duration(o.plannedMinutes) : '', s.plannedMinutes ? duration(s.plannedMinutes) : '');
    if (nc.fields.includes('plannedKm')) add('km', 'Strecke', amountTxt({ ...o, sport: s.sport }), amountTxt(s));
    if (nc.fields.includes('zone')) add('zone', 'Zone', o.zone, s.zone);
    if (nc.fields.includes('description')) {
      const pa = shortPlan(o.spec), pb = shortPlan(s.spec);
      if (pa && pb && pa !== pb) add('content', 'Inhalt', pa, pb);
      else if (!rows.some(r => r[0] !== 'date')) rows.push(['content', 'Inhalt', '', 'angepasst']);
    }
    if (s.cancelled) rows.push(['cancelled', '', '', 'fällt aus']);
    if (!rows.length) return '';
  }
  const why = [...new Set(list.map((a: any) => plainText(cleanTxt(a.reason, s)).replace(/^Trainingsregel: /, '')).filter(Boolean))].slice(-1).join('');
  const seen = new Set<string>();
  const steps = list.map((a: any) => { const txt = stepText(a, s); const d = a.date || (a.createdAt ? new Date(a.createdAt).toISOString().slice(0, 10) : ''); return { txt, d }; })
    .filter((x: any) => { if (seen.has(x.txt) || (rows.length && /→/.test(x.txt))) return false; seen.add(x.txt); return true; });
  const label = adjLabel(s);
  const rowHtml = rows.map(([k, l, a, b]) => `<div data-adj-row="${k}">${l ? `<span class="muted">${esc(l)}:</span> ` : ''}${a ? `${esc(a)} → ` : ''}<b>${esc(b)}</b></div>`).join('');
  const stepHtml = steps.length ? `<div class="adj-steps" data-adj-steps>${steps.map((x: any) => `<div class="muted" data-adj-step>${x.d ? esc(fmtDate(x.d)) + ': ' : ''}${esc(x.txt)}</div>`).join('')}</div>` : '';
  return `<details class="adj-info card flat tight" data-adj-info data-key="adj-info"><summary><span class="pill warn">${esc(label)}</span>${why ? ` <span class="small">${esc(why)}</span>` : ''}<span class="chev">${ic('down')}</span></summary><div class="body small">${rowHtml}${stepHtml}</div></details>`;
}
export function statusIcon(status: string): string {
  return ({ done: pill('✓ ' + t('st.done'), 'good'), skipped: pill(t('st.skipped')), sick: pill(t('st.sick'), 'bad'), missed: pill(t('st.missed'), 'warn'), unknown: pill(t('st.unknown')), cancelled: pill(t('st.cancelled')) } as any)[status] || '';
}
/* Kompakte Zeile für Listen */
export function sessionRow(s: any, opts: { check?: boolean } = {}): string {
  const st = sessState(s.id);
  const status = effStatus(s);
  const sub = status === 'done' ? (doneLine(s) || metaLine(s)) : metaLine(s);
  const al = adjLabel(s); const badges = (al ? pill(al, 'warn') : '') + (st.source ? ' ' + srcBadge(st.source) : '');
  const check = opts.check !== false && s.sport !== 'rest' && status !== 'cancelled' && status !== 'sick'
    ? `<button class="check ${st.completed ? 'on' : ''}" data-act="sess-toggle" data-sid="${esc(s.id)}" aria-pressed="${!!st.completed}" aria-label="${esc(st.completed ? t('sess.undone') : t('sess.done'))}">${ic('check')}</button>` : statusIcon(status);
  return `<div class="li wo ${status === 'cancelled' ? 'cancelled' : ''}" style="--c:${SPORT_COLOR[s.sport] || 'var(--rest)'}">
    <button class="row grow" data-act="sess-open" data-sid="${esc(s.id)}" style="border:0;background:none;text-align:left;padding:0;color:inherit;min-height:44px">
      ${sportIc(st.completed ? actualSport(s, st) : s.sport)}<span class="grow"><span class="t">${esc(sessionTitle(s, st))}</span> ${gearChips(s)}${badges}${plannedHtml(s, st) ? '<br>' + plannedHtml(s, st) : ''}<br><span class="s">${esc(sub)}</span></span></button>
    <span class="wo-status">${status === 'done' || status === 'open' || status === 'missed' || status === 'unknown' ? check : statusIcon(status)}</span></div>`;
}

/* Auftrag 21: Status des letzten Abrufs je Einheit */
const FETCH_TEXT: Record<string, string> = {};
on('fetch-now', async el => {
  const id = el.dataset.sid!; (el as HTMLButtonElement).disabled = true;
  try { const r = await apiCall('POST', '/api/fetch-now', { sessionId: id, sport: el.dataset.sport }); FETCH_TEXT[id] = r.text; await syncNow(); }
  catch (e: any) { FETCH_TEXT[id] = String(e && e.message || 'Abruf gerade nicht möglich. Bitte später noch einmal.'); }
  finally { refreshSheet(); toast(FETCH_TEXT[id]); }
});
/* ---------- Sheet ---------- */
export function openSession(id: string): boolean {
  const s = SESS_BY_ID[id]; if (!s) return false;
  // Auftrag 55: in „B neu“ steht die Dauer gleich darunter in „Geplant / Gemacht“ → nicht noch einmal im Titel
  openSheet(sessionTitle(s, sessState(s.id), { noDur: newLook() }), () => sessionSheet(id));
  return true;
}
/** Auftrag 48: Kopf einer Einheit (Wochentag + Datum, Abzeichen, Geplant / Gemacht, Urteil) – gleich für Plan- und Extra-Einheiten */
export function kopfHtml(o: { sport: string; date: string; shown: string; badge: string; planTxt?: string; planWas?: boolean; done?: string; changes?: string; order?: boolean; gear?: string; urteil?: string; figs?: Metric[]; doneP?: ReturnType<typeof doneParts> }): string {
  if (newLook()) return kopfB(o);
  const sp = String(sportLabel(o.sport) || '');
  const STEM: Record<string, RegExp> = { run: /lauf/i, bike: /rad|ausfahrt|rolle/i, swim: /schwimm|kraul/i, strength: /kraft/i, football: /fußball|spiel|training/i };
  const spInTitle = !!sp && (STEM[o.sport] ? STEM[o.sport].test(o.shown) : o.shown.toLowerCase().includes(sp.toLowerCase().slice(0, 5)));
  return `<div class="stack sess-kopf" data-kopf>
      <div class="row">${sportIc(o.sport)}<div class="lbl grow" data-kopf-date>${esc(dowShort(o.date))}, ${fmtDate(o.date)}${spInTitle ? '' : ` · ${esc(sp)}`}</div></div>
      ${o.badge ? `<div data-badge>${o.badge}</div>` : ''}<div class="kopf-txt">
        ${o.planTxt ? `<div class="small" data-kopf-plan${o.planWas ? ' data-planned-was' : ''}><span class="muted">Geplant:</span> ${esc(o.planTxt)}</div>` : ''}
        ${o.done ? `<div class="small" data-kopf-done><span class="muted">Gemacht:</span> <b>${esc(o.done)}</b></div>` : ''}${o.changes ? `<div class="small" data-kopf-changes><span class="muted">Anders als geplant:</span> ${esc(o.changes)}</div>` : ''}${o.order ? '<div class="small muted" data-kopf-order>Reihenfolge anders</div>' : ''}${o.gear || ''}</div>
      ${o.urteil ? `<div class="row pills" data-urteil>${o.urteil}</div>` : ''}`;
}
/** Auftrag 55 (B neu): Kopf mit Sport-Kachel und Datum, darunter 3 große Kennzahlen (vorher) bzw. Geplant und Gemacht nebeneinander
    (nachher) – jede Zahl einmal. Ohne Zahlen (Extra-Einheit, Kraft) wie bisher als Zeilen. */
function kopfB(o: Parameters<typeof kopfHtml>[0]): string {
  const sp = String(sportLabel(o.sport) || '');
  const head = `<div class="k-sess-h">${sportTile(o.sport)}<span class="grow" style="min-width:0"><span class="k-kicker" data-kopf-date>${esc(dowShort(o.date))}, ${fmtDate(o.date)} · ${esc(sp)}</span></span>${o.badge ? `<span data-badge>${o.badge}</span>` : ''}</div>`;
  const key = (l: string) => l.split(',')[0].trim();
  const done = (o.doneP || []).filter(p => /\d/.test(p.txt));
  let mid = '';
  if (done.length && o.figs) {
    const plan = new Map<string, Metric>(); for (const f of o.figs) plan.set(f.u === 'bpm' ? t('m.hr') : key(f.l), f);
    const rows = done.map(p => { const sp2 = p.v ? { v: p.v, u: p.u || '' } : splitUnit(p.txt); const pf = plan.get(p.l); plan.delete(p.l); return { l: p.l, plan: pf ? `${pf.v}${pf.u ? ' ' + pf.u : ''}` : '', v: sp2.v, u: sp2.u }; });
    for (const [l, pf] of plan) if (/\d/.test(pf.v)) rows.push({ l, plan: `${pf.v}${pf.u ? ' ' + pf.u : ''}`, v: '', u: '' });
    mid = `<div class="k-vs" data-vs><span></span><span class="lbl">Geplant</span><span class="lbl">Gemacht</span>${rows.map(r => `<span class="lbl">${esc(r.l)}</span><span class="small muted" data-vs-plan>${esc(r.plan)}</span><span class="k-mv" data-vs-done>${r.v ? `<b>${esc(r.v)}</b>${r.u ? ` <span class="k-unit">${esc(r.u)}</span>` : ''}` : ''}</span>`).join('')}</div>`;
  } else if (!o.done && o.figs && o.figs.length) mid = metrics(o.figs);
  else mid = `${o.planTxt ? `<div class="small" data-kopf-plan${o.planWas ? ' data-planned-was' : ''}><span class="muted">Geplant:</span> ${esc(o.planTxt)}</div>` : ''}${o.done ? `<div class="small" data-kopf-done><span class="muted">Gemacht:</span> <b>${esc(o.done)}</b></div>` : ''}`;
  return `<div class="stack sess-kopf k-kopf" data-kopf>${head}${mid}
    ${o.changes ? `<div class="small" data-kopf-changes><span class="muted">Anders als geplant:</span> ${esc(o.changes)}</div>` : ''}${o.order ? '<div class="small muted" data-kopf-order>Reihenfolge anders</div>' : ''}${o.gear || ''}
    ${o.urteil ? `<div class="row pills" data-urteil>${o.urteil}</div>` : ''}`;
}
/* Auftrag 37: aufgeräumte Einheiten-Seite in fester Reihenfolge:
   Kopf (Wochentag + Datum, Geplant vs. Gemacht, Urteil, abhaken, „Wie lief es?“) → Ablauf → Gesamtwerte (eingeklappt, wenn von der Uhr) →
   Coach-Bewertung → Gefühl und Notiz → „mehr“ (Anleitung, Uhrzeit, Vorlage, Umwandeln). Keine Angabe steht doppelt: der Ablauf ersetzt die
   Schrittliste und das Bild oben, die Intervall-Liste und die Abschnitte unten. */
function sessionSheet(id: string): string {
  const s = SESS_BY_ID[id]; if (!s) return '';
  const st = sessState(id);
  const status = effStatus(s);
  const act = st.activityId ? (STATE.activities || {})[st.activityId] : null;
  const real = s.sport !== 'rest';
  const editable = real && status !== 'cancelled' && status !== 'sick';
  const tg = { kind: 'session' as const, id, date: s.date, sport: actualSport(s, st), planned: s };
  const done = st.completed ? doneLine(s) : '';
  const ds = doneOf(s, st);
  const changed = st.completed && (changedOf(st) || (ds && ds.changed));
  // Auftrag 41: Status nur einmal – ein Abzeichen („✓ erledigt · anders als geplant“); die Zonen-Angabe ist eigene Information
  const badge = status === 'done' ? pill('✓ ' + t('st.done') + (changed ? ' · anders als geplant' : st.asPlanned ? ' · wie geplant' : ''), changed ? 'warn' : 'good') : statusIcon(status);
  const urteil = st.completed ? zonePill(tg) : '';
  // Auftrag 41: Sportart nur einmal (steht sie im Titel, nicht noch einmal in der Datumszeile); „Geplant“ nur einmal (mit Plan-Titel, wenn anders gemacht)
  const shown = sessionTitle(s, st);
  // frühere Änderung mit Grund („Rad-Intervalle … · Grund: müde“) steht in derselben Zeile
  const pl = st.completed ? String(plannedLine(s, st) || '').replace(/^geplant:\s*/i, '') : '';
  const planTxt = pl ? [pl, metaLine(s)].filter(Boolean).join(' · ') : metaLine(s) || (shown !== shortTitle(s.title) ? shortTitle(s.title) : '');  // Auftrag 46: nur die Zahlen, der lange Plan-Titel steht nicht noch einmal da
  // Kopf
  let h = `<div class="stack sess-page" style="--sport:${SPORT_COLOR[s.sport] || 'var(--accent)'}">
    ${kopfHtml({ sport: st.completed ? actualSport(s, st) : s.sport, date: s.date, shown, badge, planTxt, planWas: !!pl, done, changes: ds && ds.changed ? ds.short : '', order: !!(st.completed && ds && ds.order && !ds.changed), gear: gearChips(s), urteil, figs: sessFigures(s), doneP: st.completed ? doneParts(st, s.sport) : undefined })}`;
  h += adjBox(s);
  if (real && status !== 'cancelled') {
    // Auftrag 41: erledigt → nur „Als nicht erledigt markieren“ (kein „Fällt aus“)
    h += st.completed ? `<div class="row sess-actions"><button class="btn ghost grow" data-act="sess-toggle" data-sid="${esc(id)}">${esc(t('sess.markUndone'))}</button></div>`
      : `<div class="row sess-actions">
      <button class="btn ghost grow" data-act="sess-toggle" data-sid="${esc(id)}">${ic('check')} ${esc(t('sess.markDone'))}</button>
      <button class="btn ghost" data-act="sess-skip" data-sid="${esc(id)}" aria-pressed="${!!st.skipped}">${esc(st.skipped ? t('sess.unskip') : t('sess.skip'))}</button></div>`;
  }
  h += `<div data-undo-slot data-tk="session" data-tid="${esc(id)}" data-attrs="${esc(attrsOf(tg))}">${undoButton(tg, attrsOf(tg))}</div>`;
  if (st.skipped) h += field('f-skipReason', t('sess.skipReason'), st.skipReason || '', { data: `data-sf="skipReason" data-sid="${esc(id)}"`, wide: true });
  if (editable) h += changeBlock(tg);
  h += '</div>';
  // Auftrag 41: Anleitung (Schritte, Übungen, Wie hart, Achte auf, Warum) vor dem Training direkt unter dem Kopf, danach eingeklappt über dem Ablauf
  const guide = !Array.isArray(s.trainingBlocks) ? structureHtml(s, { noDiagram: true, noToggle: true }) : '';
  // Auftrag 49: Test-Einheit – vorher „So läuft der Test“, danach die Ergebnis-Karte
  if (real && !st.completed) h += testBoxHtml(s);
  if (real && st.completed) h += testCardHtml(s);
  if (guide && !st.completed) h += `<div data-guide data-guide-top>${guide}${s.sport === 'strength' ? strengthStepsHtml(s) : ''}</div>`;
  // vor dem Training: „Lieber kürzer / Lieber Intervalle …“ sichtbar (nach dem Abhaken leer)
  h += convertBlock(s, !!st.completed);
  // Ablauf (geplante Trainingsvorlage: Inhalt als Text, darunter die eingetragenen Teile)
  if (Array.isArray(s.trainingBlocks)) h += structureHtml(s);
  if (guide && st.completed) h += `<details class="more sess-guide" data-key="sess-guide"><summary>${esc(t('sess.guide'))}<span class="chev">${ic('down')}</span></summary><div class="body" data-guide>${guide}</div></details>`;
  if (real) h += ablaufPart(tg, editable);
  // Gesamtwerte (mit Aufzeichnung und „Jetzt abrufen“)
  if (editable) {
    // Auftrag 21: „Jetzt abrufen“ in jeder Einheit (heute oder früher, noch ohne Aufzeichnung): holt neue Daten aller Quellen und ordnet sie zu
    const fetch = isSyncOn() && s.date <= todayStr() && !st.activityId ? `<div class="stack" data-fetch-now><button class="btn ghost block" data-act="fetch-now" data-sid="${esc(id)}" data-sport="${esc(s.sport)}">${ic('sync')} ${esc(t('conn.syncNow'))}</button>${FETCH_TEXT[id] ? `<div class="hint" data-fetch-status>${esc(FETCH_TEXT[id])}</div>` : `<div class="xs muted">${esc('Holt neue Aufzeichnungen von deiner Uhr bzw. deinen Verbindungen und trägt sie hier ein.')}</div>`}</div>` : '';
    h += totalsBlock(tg, (act ? activityDetails(act) : '') + fetch);
  }
  // Coach-Bewertung
  h += coachReview(id);
  // Gefühl und Notiz
  if (editable) h += feelBlock(tg);
  // mehr: Uhrzeit, Vorlage
  const tpl = templateButtons(s, !!st.completed);
  const extra = [tpl, real ? `<div class="fgrid">${field('f-time', t('sess.time'), st.time || '', { type: 'time', data: `data-sf="time" data-sid="${esc(id)}"` })}</div>` : ''].filter(Boolean).join('');
  if (extra) h += `<details class="more sess-more" data-key="sess-more"><summary>${esc(tpl ? 'Mehr: Uhrzeit, Vorlage' : 'Mehr: Uhrzeit')}<span class="chev">${ic('down')}</span></summary><div class="body stack">${extra}</div></details>`;
  return h + '</div>';
}
/** Auftrag 49: Kasten „So läuft der Test“ – Teile A/B/C mit je einem Satz (aus shared/testguide.ts, dieselbe Beschreibung wie Ablauf und Mitteilung) */
export function testBoxHtml(s: any): string {
  const g = testGuide(s); if (!g) return '';
  return `<div class="card flat tight test-box" data-test-box><div class="lbl">So läuft der Test</div><ol class="small test-parts">${g.parts.map(p => `<li data-test-part="${p.letter}"><b>${esc(p.letter)} · ${esc(p.size)}:</b> ${esc(p.todo)} <span class="muted">${esc(p.note)}</span></li>`).join('')}</ol><div class="xs muted">${esc(g.after)}</div></div>`;
}
/** Auftrag 49: Ergebnis-Karte nach dem Test – gemessene Werte, Vergleich mit dem letzten Test, was sich ändert, „Übernehmen“ bzw. „Rückgängig“ */
export function testCardHtml(s: any): string {
  const r = testResult(STATE, PLAN.weeks, profile(), s, s.date); if (!r) return '';
  const rows = r.measured.map(m => `<div class="kv"><span class="muted">${esc(m.label)}</span><b class="num">${esc(m.value)}</b></div>`).join('');
  const cmp = r.compare.length ? `<div class="small" data-test-compare><b>Seit dem letzten Test${r.lastDate ? ` (${esc(fmtDate(r.lastDate))})` : ''}:</b><ul>${r.compare.map(c => `<li>${esc(c)}</li>`).join('')}</ul></div>` : '';
  const chg = r.changes.length ? `<div class="small" data-test-changes><b>${esc(r.status === 'applied' ? 'Übernommen:' : r.status === 'undone' ? 'Zurückgenommen:' : 'Ändert sich:')}</b><ul>${r.changes.map(c => `<li>${esc(c)}</li>`).join('')}</ul><div class="xs muted">${esc(r.note)}</div></div>` : '';
  const miss = r.missing.length ? `<div class="hint" data-test-missing>Noch eintragen: ${esc(r.missing.join(', '))}</div>` : '';
  const sid = esc(s.id);
  const btn = r.status === 'applied' && r.changes.length ? `<button class="btn ghost" data-act="test-undo" data-sid="${sid}">Rückgängig</button>`
    : r.status === 'offer' || r.status === 'undone' ? `${r.unusual ? `<div class="xs muted">Die Werte liegen weit neben den bisherigen. Nur übernehmen, wenn sie stimmen.</div>` : ''}<button class="btn primary" data-act="test-apply" data-sid="${sid}">Übernehmen</button>` : '';
  if (!rows && !miss) return '';
  return `<div class="card flat tight test-card" data-test-card data-status="${r.status}"><div class="lbl">Test-Ergebnis</div>${rows}${cmp}${chg}${miss}${btn ? `<div class="row">${btn}</div>` : ''}</div>`;
}
on('test-apply', el => {
  const s = SESS_BY_ID[el.dataset.sid!]; if (!s) return;
  let p = profile();
  // zurückgenommener Test: neu rechnen, dafür die Kennung kurz aus „übernommen“ nehmen
  if ((p.appliedTests || []).includes(s.id)) p = { ...p, appliedTests: p.appliedTests.filter((x: string) => x !== s.id) };
  const u = testUpdateFor(STATE, p, s, s.date, { force: true }); if (!u) { toast('Keine Werte zum Übernehmen'); return; }
  saveProfile(applyTestUpdate(p, u));
  const rf = refreshFuture(BASE_WEEKS, profile(), todayStr(), STATE); if (rf.changed) replacePlanInPlace({ ...PLAN, weeks: rf.weeks });
  saveState(); nav.rerender(); refreshSheet(); toast('Test-Werte übernommen');
});
on('test-undo', el => {
  const id = el.dataset.sid!;
  saveProfile(undoTestUpdate(profile(), id));
  const rf = refreshFuture(BASE_WEEKS, profile(), todayStr(), STATE); if (rf.changed) replacePlanInPlace({ ...PLAN, weeks: rf.weeks });
  saveState(); nav.rerender(); refreshSheet(); toast('Alte Werte wiederhergestellt');
});
/** Auftrag 43: Steigerung je Übung nach den eingetragenen Ergebnissen (shared/strength.ts strengthProgress) */
function strengthStepsHtml(s: any): string {
  const p = profile(); const steps = strengthProgress(strengthHistory(), s.date || todayStr(), s.id, (s.spec && s.spec.exercises) || null, { minor: isMinor(p, todayStr()), beginner: (p.experienceYears ?? 0) < 1 });
  if (!steps.length) return '';
  return `<div class="card flat tight" data-strength-steps><div class="lbl">Steigerung nach dem letzten Mal</div><ul class="small" style="margin:4px 0 0 18px">${steps.map(x => `<li data-dir="${x.dir}"><b>${esc(x.name)}:</b> ${esc(x.next === x.now ? x.now : `${x.next} (zuletzt ${x.now})`)} – ${esc(x.why)}</li>`).join('')}</ul></div>`;
}
/** Auftrag 37: die Bewertung des Coachs zu dieser Einheit (dieselbe Nachricht wie im Coach-Tab) */
export function coachReview(id: string): string {
  // Auftrag 48: auch die Bewertung einer Extra-Einheit (refs.customId)
  const m: any = Object.values(STATE.coachMsgs || {}).filter((x: any) => x && !x.deleted && x.kind === 'session' && ((x.refs && (x.refs.sessionId === id || x.refs.customId === id)) || x.id === 'msg-review-' + id)).sort((p: any, q: any) => (q.at || 0) - (p.at || 0))[0];
  if (!m) return '';
  const txt = coachText(m).trim(); if (!txt) return '';
  return `<details class="card flat tight coach-review" data-coach-review data-key="coach-review" open><summary class="spread"><span class="lbl">Coach-Bewertung</span><span class="chev">${ic('down')}</span></summary><div class="small" style="white-space:pre-line">${esc(txt)}</div></details>`;
}
/* Ablauf der Einheit in Schritten (Auftrag 7): Ein-/Aufwärmen, Hauptteil mit Wiederholungen, Pausen und Zonen, Ausklang */
export function structureHtml(s: any, o: { noDiagram?: boolean; noToggle?: boolean } = {}): string {
  if (Array.isArray(s.trainingBlocks)) return '<div class="card flat tight structure" data-training-blocks><b>Geplanter Trainingsinhalt</b><p style="white-space:pre-line">'+esc([s.trainingTemplateSnapshot?.description,describeTrainingBlocks(s.trainingBlocks,0,s.sport)].filter(Boolean).join('\n'))+'</p></div>';

  const x = s.sport !== 'rest' ? structureOf(s, profile(), todayStr()) : null;
  // Auftrag 53: Fachwörter beim ersten Vorkommen erklären (shared/plainwords.ts), einmal je Fenster
  const pw = plainWordsSeq();
  if (!x || !x.parts.length) return s.description ? `<div class="hint" style="white-space:pre-line">${esc(pw(s.description))}</div>` : '';
  const when = s.spec && s.spec.when ? `<div class="xs muted">${esc(s.spec.when)}</div>` : s.slot === 'am' ? `<div class="xs muted">${esc(t('sess.morning'))}</div>` : '';
  // Auftrag 19: Ablaufbild aus den Bausteinen (Höhe = Anstrengung)
  const dia = !o.noDiagram && s.spec && Array.isArray(s.spec.steps) && s.spec.steps.length > 1 && s.sport !== 'strength' ? `<div class="wo-diagram-wrap" data-diagram>${diagramSvg(s.spec, { label: t('sess.diagram') })}</div>` : '';
  // Auftrag 38: Minuten und km zusammen in jeder Zeile („4×3 min (ca. 600 m)“, shared/workouts stepText) – kein Umschalter mehr
  const lines = (p: any) => p.lines;
  const tot = totalOf(s); void o.noToggle;
  return `<div class="card flat tight structure" data-structure>${when}${dia}<ol class="steps">${x.parts.map(p => `<li data-part="${p.part}"><b>${esc(pw(p.label))}</b><ul>${lines(p).map((l: string) => `<li>${esc(pw(l))}</li>`).join('')}</ul></li>`).join('')}</ol>${tot ? `<div class="small" data-total><b>Gesamt: ${esc(tot)}</b></div>` : ''}
    ${x.drills && x.drills.length ? `<div class="small" data-drills><b>${esc(t('sess.drills'))}:</b><ul>${x.drills.map(d => `<li>${esc(pw(d))}</li>`).join('')}</ul></div>` : ''}${x.sum ? `<div class="small" data-swimsum><b>${esc(x.sum)}</b></div>` : ''}
    ${(() => { const hw = `${x.how ? `<div class="small"><b>${esc(t('sess.how'))}:</b> ${esc(pw(x.how))}</div>` : ''}${x.tip ? `<div class="small"><b>${esc(t('sess.tip'))}:</b> ${esc(pw(x.tip))}</div>` : ''}${x.why ? `<div class="small muted"><b>${esc(t('sess.why'))}:</b> ${esc(pw(x.why))}</div>` : ''}`; return hw && newLook() ? `<details class="more" data-sess-details><summary>${esc(t('sess.details'))}<span class="chev">${ic('down')}</span></summary><div class="body stack">${hw}</div></details>` : hw; })()}
    ${x.derived && s.description ? more(t('sess.original'), `<div class="hint" style="white-space:pre-line">${esc(pw(s.description))}</div>`) : ''}</div>`;
}
export function activityDetails(a: any): string {
  const rows: string[] = [];
  if (a.hrZones) { const tot = a.hrZones.reduce((x: number, y: number) => x + y, 0) || 1; rows.push(`<div class="lbl">${esc(t('act.zones'))}</div><div class="row" style="gap:3px;height:12px;border-radius:6px;overflow:hidden">${a.hrZones.map((sec: number, i: number) => `<i style="flex:${sec / tot};height:12px;background:${['var(--rest)', 'var(--info)', 'var(--good)', 'var(--warn)', 'var(--bad)'][i]}" title="Z${i + 1}: ${Math.round(sec / 60)} min"></i>`).join('')}</div><div class="xs muted">${a.hrZones.map((sec: number, i: number) => `Z${i + 1} ${Math.round(sec / 60)}′`).join(' · ')}</div>`); }
  const kv: [string, string][] = [];
  if (a.decouplingPct != null) kv.push([t('act.decoupling'), num(a.decouplingPct, 1) + ' %']);
  if (a.efficiency != null) kv.push([t('act.efficiency'), num(a.efficiency, 2) + (a.sport === 'bike' && a.avgPower ? ' W/' : ' m/') + t('act.beat')]);
  if (a.ascentM) kv.push([t('act.ascent'), Math.round(a.ascentM) + ' m']);
  if (a.tempC != null) kv.push([t('act.temp'), num(a.tempC, 0) + ' °C']);
  if (a.swim) {
    if (a.swim.pace100) kv.push([t('m.pace100'), swimPace(a.swim.pace100)]);
    if (a.swim.strokesPerLength) kv.push([t('m.spl'), num(a.swim.strokesPerLength, 1)]);
    if (a.swim.metersPerStroke) kv.push([t('m.dps'), num(a.swim.metersPerStroke, 2) + ' m']);
    if (a.swim.longestContinuousM) kv.push([t('act.longest'), a.swim.longestContinuousM + ' m']);
  }
  if (a.paceSecKm) kv.push([t('m.pace'), pace(a.paceSecKm)]);
  if (a.speedKmh && a.sport === 'bike') kv.push([t('m.speed'), speed(a.speedKmh)]);
  if (kv.length) rows.push(kv.map(([k, v]) => `<div class="kv"><span class="muted">${esc(k)}</span><b class="num">${esc(v)}</b></div>`).join(''));
  const iv0 = intervalsOf(a);
  if (iv0) {
    const iv = iv0;
    rows.push(`<div class="lbl">${esc(t('act.intervals'))}</div><div class="hint">${esc(t('act.ivLine', { n: iv.count, drift: iv.hrDriftPct != null ? num(iv.hrDriftPct, 1) : '–', drop: iv.dropPct != null ? num(iv.dropPct, 1) : '–', rec: iv.recoveryHrDrop ?? '–' }))}</div>`);
  }
  if (a.laps && a.laps.length > 1) {
    rows.push(`<div class="scroll-x"><table class="tbl"><thead><tr><th>#</th><th>${esc(t('act.lapKind'))}</th><th>${esc(t('m.min'))}</th><th>${esc(a.sport === 'swim' ? 'm' : 'km')}</th><th>${esc(t('m.hr'))}</th></tr></thead><tbody>${a.laps.slice(0, 30).map((l: any) => `<tr><td>${l.n}</td><td>${esc(t('lap.' + l.kind))}</td><td>${mmss(l.sec)}</td><td>${l.m != null ? (a.sport === 'swim' ? l.m : num(l.m / 1000, 2)) : '–'}</td><td>${l.avgHr ?? '–'}</td></tr>`).join('')}</tbody></table></div>`);
  }
  if (!rows.length) return '';
  return `<div class="card flat tight"><div class="spread"><div class="lbl">${esc(t('act.details'))}</div><span>${(a.sources || [a.source]).map((x: string) => srcBadge(x)).join(' ')}</span></div>${rows.join('')}</div>`;
}

/* ---------- Aktionen ---------- */
on('sess-open', el => { openSession(el.dataset.sid!); });
on('sess-toggle', el => {
  const st = ensureSess(el.dataset.sid!);
  st.completed = !st.completed;
  if (st.completed) st.skipped = false;
  saveState(); nav.rerender(); refreshSheet();
  if (st.completed) { toast(t('sess.toastDone')); const ss = SESS_BY_ID[el.dataset.sid!]; if (ss) reviewSoon(el.dataset.sid!, ss.date, 400); }
  // Auftrag 49: danach auch das Fenster neu zeichnen (sonst zeigte die Ergebnis-Karte den Stand vor der Übernahme)
  if (st.completed && checkTestResult()) { saveState(); nav.rerender(); refreshSheet(); }
  if (st.completed && checkSwimSkill()) { saveState(); nav.rerender(); refreshSheet(); }
});
on('sess-skip', el => {
  const st = ensureSess(el.dataset.sid!);
  st.skipped = !st.skipped; if (st.skipped) st.completed = false; else st.skipReason = '';
  saveState(); nav.rerender(); refreshSheet();
});
on('sess-reset', el => {
  const id = el.dataset.sid!;
  STATE.sessions[id] = resetSessionMetrics(sessState(id));
  saveState(); refreshSheet(); nav.rerender(); toast(t('common.resetDone'));
});
/* "5:30" oder Zahl → Sekunden (für die Min/Sek-Felder) */
function paceSecOf(v: any): number | null { if (v == null || v === '') return null; const m = /^(\d+)[:.,](\d{1,2})$/.exec(String(v).trim()); return m ? +m[1] * 60 + +m[2] : null; }
onInput('sess-metric', el => {
  let value=(el as HTMLInputElement).value.trim();
  if(el.dataset.tf){const sec=readTime(el);if(sec!=null && isNaN(sec))return;value=sec?secToMmss(sec):'';}
  STATE.sessions[el.dataset.sid!]=setSessionMetricManual(ensureSess(el.dataset.sid!),el.dataset.sm!,value);saveSoon();
});
onInput('sess-field', el=>{ensureSess(el.dataset.sid!)[el.dataset.sf!]=(el as HTMLInputElement).value;saveSoon();});
onChange('sess-metric', el => {
  const id = el.dataset.sid!; const k = el.dataset.sm!;
  let val = (el as HTMLInputElement).value.trim();
  if (el.dataset.tf) { const sec = readTime(el); if (sec != null && isNaN(sec)) { tfInvalid(el); return; } val = sec ? secToMmss(sec) : ''; }
  STATE.sessions[id] = setSessionMetricManual(ensureSess(id), k, val);
  saveSoon(); nav.rerender();
});
onChange('sess-field', el => {
  const st = ensureSess(el.dataset.sid!); const k = el.dataset.sf!;
  st[k] = (el as HTMLInputElement).value;
  saveSoon();
});
void todayStr;

export function templateButtons(s:any,completed=false):string {
 if(completed||!['swim','bike','run','strength'].includes(s.sport))return '';
 const data=' data-sid="'+esc(s.id)+'" data-date="'+esc(s.date)+'"';
 return '<div class="row" style="flex-wrap:wrap"><button class="btn ghost" data-act="template-insert"'+data+'>Vorlage einfügen</button>'+(s.trainingBlocks?'<button class="btn ghost" data-act="template-edit"'+data+'>Trainingsinhalt bearbeiten</button>':'')+'</div>';
}

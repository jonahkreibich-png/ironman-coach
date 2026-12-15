import { shortTitle } from '../../../shared/texttidy';
import { storage as localStorage } from "../persistence";
import { LOOK_ALLOWED, setLook, newLook } from '../look';
import { trendChart } from '../charts';
import { lookSwitch } from './mehr';
import { hasWattMeter } from '../../../shared/bikespeed';
/* Einstellungen: Darstellung, Heute-Ansicht, Zonen und Schwellen, Ampel-Rückfallwerte, Mitteilungen, Krankheitsphasen,
   KI-Coach (Schalter, Einwilligung, Budget, Kosten) und die manuelle Score-Korrektur. */
import { STATE, UI, saveState, saveUi, profile, saveProfile } from '../store';
import { esc, fmtDate, parseNum, paceToSec, secToPace, todayStr, addDays } from '../util';
import { INPUTS } from '../../../shared/validate';
import { readNumberInput, numAttrs } from '../kit';
import { t, num } from '../../../shared/i18n';
import { on, onChange, sec, ic, pill, field, select, toggle, armed, more, refreshSheet, openSheet, closeSheet, sportLabel, timeField, readTime, tfInvalid, sparkline } from '../kit';
import { hrZonesFor, powerZonesFor, swimZonesFor } from '../../../shared/sports';
import { bikeSpeedsOf, kindsOf, speedRange, mainKind, BIKE_KIND_LABEL, SPEED_HINT, type BikeKind } from '../../../shared/bikespeed';
import { setThreshold, isEstimated, estimateThresholds, swimBase, type ThresholdKey } from '../../../shared/profile';
import { swimPace } from '../../../shared/workouts';
import { aiState, loadAiState, isSyncOn, pushSupported, pushStatus, enablePush, disablePush, apiCall, ensurePush, pushView, pushIsChecking, pushReceipt, pushLog, ago } from '../sync';
import { freeSettingsHtml } from './freeai';
import { invalidate, D } from '../data';
import { needsParentConsent } from '../../../shared/features';
import { STORAGE, APP } from '../config';
import { nav } from '../nav';
import { toast } from '../toast';
import { keepDays } from './coach';
import { reviewMode } from '../review';
import { DAYS } from '../store';
import { TEST_VARIANT_LABEL, TEST_SAME, testVariantSwaps } from '../../../shared/workouts';
import * as C from '../../../shared/core';
import { effStatus } from '../domain';
import { isTestS } from '../../../shared/trainingrules';
import { testHistory } from '../../../shared/fields';
import { hrZoneSuggest, applyHrSuggestion, dismissHrSuggestion, originText, HR_LABEL, suggestVal } from '../../../shared/hrzones';
import { refreshFuture } from '../../../shared/refresh';
import { BASE_WEEKS, PLAN, replacePlanInPlace, rebuildPlanIndex } from '../store';

const NOTIFY_DEFAULTS = {
  types: { morning: true, preSession: true, eveEarly: true, evening: true, warnings: true, adductors: true, food: true, weekly: true, achievements: true, testEve: true, race: true },
  times: { morningSchool: '06:45', morningWeekend: '09:00', eveEarly: '21:00', evening: '20:30', adductors: '19:00', food: '18:00', weekly: '18:00', testEve: '19:00', race: '18:00' },
  quietStart: '22:30', quietEnd: '06:00', holidays: false, hideContent: false,
  // Auftrag 31: Ruhezeit in der Schule (Mo–Fr, nicht in den Ferien) – gleiche Standardwerte wie server/src/notify.ts
  schoolQuiet: false, schoolStart: '07:45', schoolEnd: '13:15'
};
const NOTIFY_ROWS: [string, string[]][] = [
  ['morning', ['morningSchool', 'morningWeekend']], ['preSession', []], ['eveEarly', ['eveEarly']], ['evening', ['evening']],
  ['warnings', []], ['adductors', ['adductors']], ['food', ['food']], ['weekly', ['weekly']], ['testEve', ['testEve']], ['race', ['race']], ['achievements', []]
];
function notifyPrefs() {
  const p = (STATE.settings && STATE.settings.notify) || {};
  return { ...NOTIFY_DEFAULTS, ...p, types: { ...NOTIFY_DEFAULTS.types, ...(p.types || {}) }, times: { ...NOTIFY_DEFAULTS.times, ...(p.times || {}) } };
}
export const isStandalone = () => (navigator as any).standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
export const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let PUSH: any = undefined;

const theme = () => { try { return localStorage.getItem(STORAGE.theme) || ''; } catch (e) { return ''; } };
export function applyTheme(v: string) {
  if (v) document.documentElement.setAttribute('data-theme', v); else document.documentElement.removeAttribute('data-theme');
  try { localStorage.setItem(STORAGE.theme, v); } catch (e) {}
}

/* Auftrag 25: Die frühere Seite „Einstellungen“ ist auf eigene Unterseiten im Mehr-Tab verteilt (nichts entfernt):
   Zonen und Tests, Mitteilungen, Darstellung, Coach und KI, Einheiten, Sprache. Krankheitsphasen und Zyklus stehen unter
   Berücksichtigungen, die Laufschuhe unter Ausrüstung. */
export const themeLabel = () => theme() === 'light' ? t('set.light') : theme() === 'dark' ? t('set.dark') : t('set.system');
/* Auftrag 33: Stand im Mehr-Tab aus der Prüfung beim Start (bzw. beim Öffnen des Mehr-Tabs), nicht aus dem Stand der Seite „Mitteilungen“
   (der war im Mehr-Tab nie geladen → immer „Aus“). Solange nichts Sicheres bekannt ist: „wird geprüft“, nie fälschlich „Aus“. */
export function notifySummary(): string {
  if (!isSyncOn()) return t('mehr.notifyNoAccount');
  const v = pushView();
  if (v === 'checking' && !pushIsChecking()) void ensurePush();
  if (v === 'unsupported') return isIOS() && !isStandalone() ? t('mehr.notifyInstall') : t('mehr.notifyOff');
  return v === 'blocked' ? t('mehr.notifyBlocked') : v === 'needs-tap' ? t('mehr.notifyInactive') : v === 'on' ? t('mehr.notifyOn') : v === 'checking' ? t('mehr.notifyChecking') : t('mehr.notifyOff');
}
export function renderDarstellung(): string {
  return (LOOK_ALLOWED ? lookSwitch() : '') + sec(t('set.look'), `<div class="card stack"><div class="seg" role="group" aria-label="${esc(t('set.theme'))}">${[['', t('set.system')], ['light', t('set.light')], ['dark', t('set.dark')]].map(([v, l]) => `<button class="${theme() === v ? 'on' : ''}" data-act="set-theme" data-v="${v}" aria-pressed="${theme() === v}">${esc(l)}</button>`).join('')}</div>
    <div class="lbl">${esc(t('set.heuteVariant'))}</div><div class="seg">${[['answer', t('set.variantA')], ['feed', t('set.variantB')]].map(([v, l]) => `<button class="${(UI.heuteVariant || 'answer') === v ? 'on' : ''}" data-act="set-variant" data-v="${v}">${esc(l)}</button>`).join('')}</div></div>`);
}
export function renderZonen(): string {
  return hrSuggestCard() + sec(t('set.zones'), zonesCard(), t('set.zonesAside')) + swimStrokeCard() + sec(t('set.tests'), testsCard()) + sec(t('set.ready'), readyCard(), t('set.readyAside')) + sec(t('set.score'), scoreCard(), t('set.scoreAside'));
}
export function renderMitteilungen(): string { return sec(t('set.notify'), notifyCard()); }
export function renderCoachSet(): string {
  return sec(t('set.ai'), aiCard()) + sec(t('set.chat'), `<div class="card stack"><span class="lab">${esc(t('set.chatKeep'))}</span><div class="seg" role="group" aria-label="${esc(t('set.chatKeep'))}">${[3, 7, 14].map(n => `<button class="${keepDays() === n ? 'on' : ''}" aria-pressed="${keepDays() === n}" data-act="set-chat-keep" data-v="${n}">${esc(t('set.chatDays', { n }))}</button>`).join('')}</div><div class="hint">${esc(t('set.chatKeepHint'))}</div>
    <span class="lab">${esc(t('set.review'))}</span><div class="seg" role="group" aria-label="${esc(t('set.review'))}" data-review-mode>${[['full', t('set.reviewFull')], ['short', t('set.reviewShort')], ['off', t('set.reviewOff')]].map(([v, l]) => `<button class="${reviewMode() === v ? 'on' : ''}" aria-pressed="${reviewMode() === v}" data-act="set-review" data-v="${v}">${esc(l)}</button>`).join('')}</div><div class="hint">${esc(t('set.reviewHint'))}</div></div>`);
}
/* Einheiten und Sprache: früher im Profil, jetzt je eine Auswahl-Liste */
function choiceList(k: 'units' | 'lang', label: string, opts: string[][]): string {
  const cur = (profile() as any)[k];
  return `<div class="list" role="radiogroup" aria-label="${esc(label)}">${opts.map(([v, l]) => `<button class="li" role="radio" aria-checked="${cur === v}" data-act="set-pf" data-k="${k}" data-v="${v}"><span class="grow"><span class="t">${esc(l)}</span></span>${cur === v ? `<span class="v" style="color:var(--accent)">${ic('check')}</span>` : ''}</button>`).join('')}</div>`;
}
export function renderEinheiten(): string { return sec(t('prof.units'), choiceList('units', t('prof.units'), [['metric', t('prof.metric')], ['imperial', t('prof.imperial')]])); }
export function renderSprache(): string { return sec(t('prof.language'), choiceList('lang', t('prof.language'), [['de', 'Deutsch'], ['en', 'English (beta)']])); }
on('set-pf', el => { const k = el.dataset.k!, v = el.dataset.v!; if (k !== 'units' && k !== 'lang') return; saveProfile({ ...profile(), [k]: v } as any); invalidate(); nav.rerender(); toast(t('common.saved')); });

/* Auftrag 48 (Vorschlag U): Tempo je Lage – Ziel aus derselben Quelle wie Plan und Anleitung (shared/profile swimBase, workouts swimPace),
   daneben gemessen aus den letzten 6 Wochen (shared/core swimStrokePaces: Plan, Extra-Einheiten, Aufzeichnungen) */
function swimStrokeCard(): string {
  const p = profile(); if (!(p.sports || []).includes('swim')) return '';
  const today = todayStr(); const base = swimBase(p, today);
  const ctx: any = { css: base.css, breast100: base.breast100, crawl100: base.crawl100, pull100: base.pull100 ?? null };
  let got: any = { crawl: null, breast: null, pull: null, n: { crawl: 0, breast: 0, pull: 0 } };
  try { got = C.swimStrokePaces(STATE, C.applyAdjustments(BASE_WEEKS, STATE.adjustments || {}), today); } catch (e) { /* ohne Messwerte */ }
  const rows: [string, string, number][] = [['crawl', 'Kraul', swimPace(ctx, 2, 'crawl')], ['breast', 'Brust', swimPace(ctx, 2, 'breast')], ['pull', 'Pull Buoy', swimPace(ctx, 2, 'pull')]];
  const cell = (v: number | null) => (v ? `${secToPace(v)}/100 m` : '–');
  return sec('Tempo je Lage', `<div class="card stack" data-swim-strokes><div class="scroll-x"><table class="tbl"><thead><tr><th>Lage</th><th>Ziel locker</th><th>gemessen</th></tr></thead><tbody>${rows.map(([k, l, z]) => `<tr data-stroke="${k}"><td>${esc(l)}</td><td class="num">${cell(z)}</td><td class="num">${cell(got[k])}${got[k] ? ` <span class="xs muted">(${got.n[k]}×)</span>` : ''}</td></tr>`).join('')}</tbody></table></div><div class="xs muted">Ziel aus deinem Schwimmtest, gemessen aus den letzten 6 Wochen.</div></div>`);
}
/* Auftrag 25: Tests aus dem Plan (nächste und erledigte), Antippen öffnet die Einheit */
function testsCard(): string {
  const today = todayStr();
  const all = DAYS.flatMap((d: any) => (d.sessions || []).filter((s: any) => isTestS(s) && !s.cancelled).map((s: any) => ({ ...s, date: d.date })));
  const next = all.filter((s: any) => s.date >= today && effStatus(s) !== 'done').slice(0, 3);
  const done = all.filter((s: any) => effStatus(s) === 'done').slice(-3).reverse();
  const row = (s: any, label: string) => `<button class="li" data-act="sess-open" data-sid="${esc(s.id)}"><span class="ic" style="--c:var(--${esc(s.sport)})">${ic(s.sport)}</span><span class="grow"><span class="t">${esc(shortTitle(s.title))}</span><br><span class="s">${esc(label)} · ${esc(fmtDate(s.date))}</span></span><span class="chev">${ic('right')}</span></button>`;
  const rows = [...next.map((s: any) => row(s, t('set.testNext'))), ...done.map((s: any) => row(s, t('set.testDone')))].join('');
  return `<div class="stack" data-tests>${rows ? `<div class="list">${rows}</div>` : `<div class="card"><div class="hint">${esc(t('set.testsNone'))}</div></div>`}<div class="hint">${esc(t('set.testsHint'))}</div>${testHistoryCard()}${testKindCard()}</div>`;
}
/* Auftrag 50, Vorschlag AB: Verlauf der Tests gleicher Art (neueste zuerst, mit Unterschied zum vorigen Test); Antippen öffnet den Test */
function testHistoryCard(): string {
  const h = testHistory(STATE, [{ days: DAYS }], todayStr());
  // Auftrag 51 (AG): ab 4 Tests eine kleine Kurve des Hauptwerts (oben = besser), darunter die Liste wie bisher
  return h.map(x => `<div class="card flat stack" data-test-history="${esc(x.key)}"><div class="lbl">Verlauf: ${esc(x.name)}</div>${x.curve ? `<div data-test-curve>${newLook() ? trendChart(x.curve.pts, { name: x.curve.label, invert: x.curve.lower, better: x.curve.lower ? 'down' : 'up', minSpan: 0 }) : `<div class="xs muted">${esc(x.curve.label)} (oben = besser)</div>${sparkline(x.curve.up)}`}</div>` : ''}<div class="list">${x.rows.map(r => `<button class="li" data-act="sess-open" data-sid="${esc(r.sid)}"><span class="grow"><span class="t">${esc(fmtDate(r.date))}</span><br><span class="s">${esc(r.values.map(v => `${v.label} ${v.value}`).join(' · '))}</span>${r.vs.length ? `<br><span class="xs muted" data-test-vs>${esc(r.vs.join(', '))}</span>` : ''}</span><span class="chev">${ic('right')}</span></button>`).join('')}</div></div>`).join('');
}
/* Auftrag 43: Test-Art je Sportart wählen; dieselbe Art kommt jedes Mal wieder (gleiche Bedingungen, vergleichbare Werte) */
function testKindCard(): string {
  const p: any = profile(); const v = p.testVariants || {}; const sp: string[] = p.sports || [];
  const watts = hasWattMeter(p);
  const opt: [string, string, string[]][] = [['run', t('set.testKindRun'), ['30min', '5k']], ['bike', t('set.testKindBike'), watts ? ['20min', '2x8', 'ramp'] : ['20min', '2x8']], ['swim', t('set.testKindSwim'), ['400-200', 't30']]];
  const rows = opt.filter(([k]) => sp.includes(k)).map(([k, label, list]) => select('tk-' + k, label, v[k] || list[0], list.map(x => [x, TEST_VARIANT_LABEL[x]]), `data-ch="test-kind" data-k="${k}"`)).join('');
  return rows ? `<div class="card stack" data-test-kind><div class="lbl">${esc(t('set.testKind'))}</div><div class="fgrid">${rows}</div><div class="xs muted">${esc(TEST_SAME)} ${esc(t('set.testKindHint'))}</div></div>` : '';
}
/* Auftrag 44 (Vorschlag L): neue Test-Art gilt auch für schon geplante Tests – erst Vorschau, dann übernehmen (rückgängig machbar) */
let TK: { sport: 'run' | 'bike' | 'swim'; swaps: ReturnType<typeof testVariantSwaps> } | null = null;
onChange('test-kind', el => {
  const k = el.dataset.k as 'run' | 'bike' | 'swim'; const v = (el as HTMLSelectElement).value; const p: any = profile();
  const tv = { ...(p.testVariants || {}), [k]: v };
  saveProfile({ ...p, testVariants: tv }); invalidate();
  const days = C.planDays(C.applyAdjustments(BASE_WEEKS, STATE.adjustments || {}));
  const swaps = testVariantSwaps(days, k, tv, todayStr(), STATE.sessions || {}, { watts: hasWattMeter(p) });
  if (!swaps.length) { toast(t('common.saved')); return; }
  TK = { sport: k, swaps };
  openSheet(t('set.tkTitle'), () => TK ? `<div class="stack" data-tk-preview><div class="hint">${esc(t('set.tkHint', { n: TK.swaps.length }))}</div><div class="list">${TK.swaps.map(x => `<div class="li"><span class="t">${esc(`${fmtDate(x.date)}: ${x.from} → ${x.to}`)}</span></div>`).join('')}</div>
    <div class="row wrap"><button class="btn" data-act="tk-apply">${esc(t('set.tkApply'))}</button><button class="btn ghost" data-act="tk-skip">${esc(t('set.tkSkip'))}</button></div></div>` : '');
});
on('tk-apply', () => {
  if (!TK) { closeSheet(); return; }
  const now = Date.now(); const today = todayStr();
  TK.swaps.forEach((x, i) => { STATE.adjustments[x.adj.id] = { ...x.adj, createdAt: now + i, date: today }; });
  rebuildPlanIndex(); saveState(); invalidate(); TK = null; closeSheet(); toast(t('set.tkDone')); nav.rerender();
});
on('tk-skip', () => { TK = null; closeSheet(); toast(t('common.saved')); });

/* ---------- Zonen ---------- */
function zonesCard(): string {
  const p = profile(); const th = p.thresholds;
  // Auftrag 35: Zone 1 als Schrift in --ink-2 (--rest erreicht als Text nur 4,3:1)
  const zc = ['var(--ink-2)', 'var(--info)', 'var(--good)', 'var(--warn)', 'var(--bad)'];
  const run = hrZonesFor(th.lthrRun), bike = hrZonesFor(th.lthrBike);
  const pace = (pct: number) => secToPace(th.thresholdPaceRunSec * 100 / pct);
  // Pace-Zonen: dieselben Prozent der Schwelle wie beim Puls (schneller = höherer Prozentwert)
  const PCT = [[0, 81], [81, 89], [90, 93], [94, 102], [102, 999]];
  const paceRange = (i: number) => { const [lo, hi] = PCT[i]; return lo === 0 ? '> ' + pace(hi) : hi >= 999 ? '< ' + pace(lo) : `${pace(hi)}–${pace(lo)}`; };
  const tbl = (rows: string[]) => `<div class="scroll-x"><table class="tbl"><tbody>${rows.join('')}</tbody></table></div>`;
  const hasRun = p.sports.includes('run'), hasBike = p.sports.includes('bike'), hasSwim = p.sports.includes('swim');
  const est = (k: ThresholdKey) => isEstimated(p, k) ? ' ' + t('set.estShort') : '';
  return `<div class="card stack">${estimatedNote(p)}<div class="fgrid">
    ${hasRun ? field('z-lr', t('set.lthrRun') + est('lthrRun'), th.lthrRun, { lim: INPUTS.thr.lthrRun, data: 'data-ch="thr" data-k="lthrRun"' }) + timeField('z-tp', t('set.paceRun') + est('thresholdPaceRunSec'), th.thresholdPaceRunSec, 'pace', 'data-ch="thr" data-k="thresholdPaceRunSec"', { lim: [150, 600], unit: 'pro km' }) : ''}
    ${hasBike ? field('z-lb', t('set.lthrBike') + est('lthrBike'), th.lthrBike, { lim: INPUTS.thr.lthrBike, data: 'data-ch="thr" data-k="lthrBike"' }) + field('z-ftp', t('set.ftp'), th.ftp ?? '', { lim: INPUTS.thr.ftp, data: 'data-ch="thr" data-k="ftp"' }) + bikeSpeedFields(p) : ''}
    ${hasSwim ? timeField('z-css', t('set.css') + est('cssSec'), th.cssSec, 'pace', 'data-ch="thr" data-k="cssSec"', { lim: [50, 240], unit: 'pro 100 m' }) : ''}
    ${field('z-max', t('set.maxHr') + est('maxHr'), th.maxHr ?? '', { lim: INPUTS.thr.maxHr, data: 'data-ch="thr" data-k="maxHr"' })}</div>
    ${hasRun ? `<div class="lbl">${esc(sportLabel('run'))}</div>` + tbl(run.map((z, i) => `<tr><td><b style="color:${zc[i]}">Z${z.zone}</b></td><td>${esc(z.label)}</td><td class="num">${z.lo}${z.hi ? '–' + z.hi : '+'} bpm</td><td class="num">${paceRange(i)}/km</td></tr>`)) : ''}
    ${hasBike ? `<div class="lbl">${esc(sportLabel('bike'))}</div>` + tbl(bike.map((z, i) => { const pw = th.ftp ? powerZonesFor(th.ftp)[i] : null; return `<tr><td><b style="color:${zc[i]}">Z${z.zone}</b></td><td>${esc(z.label)}</td><td class="num">${z.lo}${z.hi ? '–' + z.hi : '+'} bpm</td><td class="num">${pw ? `${pw.lo}${pw.hi ? '–' + pw.hi : '+'} W` : ''}</td></tr>`; })) + bikeSpeedTable(p) : ''}
    ${hasSwim && th.cssSec ? `<div class="lbl">${esc(sportLabel('swim'))}</div>` + tbl(swimZonesFor(th.cssSec).map((z, i) => `<tr><td><b style="color:${zc[i]}">Z${z.zone}</b></td><td>${esc(z.label)}</td><td class="num">${secToPace(z.fast)}–${secToPace(z.slow)} /100 m</td></tr>`)) : ''}
    ${originList(p)}
    <div class="hint">${esc(t('set.zonesHint'))}</div></div>`;
}
/* Auftrag 35: woher jeder Wert stammt und wann er zuletzt angepasst wurde */
function originList(p: any): string {
  const th = p.thresholds; const today = todayStr();
  const rows: [string, string, string][] = [];
  if (p.sports.includes('run')) rows.push(['lthrRun', t('set.lthrRun'), `${th.lthrRun} bpm`], ['thresholdPaceRunSec', t('set.paceRun'), `${secToPace(th.thresholdPaceRunSec)}/km`]);
  if (p.sports.includes('bike')) { rows.push(['lthrBike', t('set.lthrBike'), `${th.lthrBike} bpm`]); if (th.ftp) rows.push(['ftp', t('set.ftp'), `${th.ftp} W`]); }
  if (p.sports.includes('swim') && th.cssSec) rows.push(['cssSec', t('set.css'), `${secToPace(th.cssSec)}/100 m`]);
  rows.push(['maxHr', t('set.maxHr'), th.maxHr ? `${th.maxHr} bpm` : '–']);
  return `<div class="stack" data-origins><div class="lbl">Woher die Werte stammen</div><ul class="origin-list small">${rows.map(([k, l, v]) => `<li data-origin="${k}"><b>${esc(l)}</b> ${esc(v)}: <span class="muted">${esc(originText(p, k, today))}</span></li>`).join('')}</ul></div>`;
}
/* Auftrag 35: Vorschlag neuer Puls-Zonen aus den Uhrdaten (vorher/nachher, Übernehmen) */
function hrSuggestCard(): string {
  let s: any = null; try { s = hrZoneSuggest(STATE, BASE_WEEKS, profile(), todayStr()); } catch (_) { s = null; }
  if (!s) return '';
  const zoneRows = s.zones.map((z: any) => `<div class="lbl">${esc(sportLabel(z.sport))}</div><div class="scroll-x"><table class="tbl" data-hr-zones="${z.sport}"><thead><tr><th>Zone</th><th class="num">vorher</th><th class="num">nachher</th></tr></thead><tbody>${z.before.map((b: any, i: number) => { const a = z.after[i]; return `<tr><td>Z${b.zone} ${esc(b.label)}</td><td class="num">${b.lo}${b.hi ? '–' + b.hi : '+'}</td><td class="num"><b>${a.lo}${a.hi ? '–' + a.hi : '+'}</b></td></tr>`; }).join('')}</tbody></table></div>`).join('');
  return sec('Neue Zonen vorgeschlagen', `<div class="card stack" data-hr-suggest><ul class="small">${s.changes.map((c: any) => `<li data-hr-change="${c.key}"><b>${esc(HR_LABEL[c.key as 'maxHr'])} ${esc(suggestVal(c.key, c.from))} → ${esc(suggestVal(c.key, c.to))}</b><br><span class="muted">${esc(c.why)}</span></li>`).join('')}</ul>${zoneRows}<div class="hint">Einzelne Spitzen (Messfehler, Teamsport) zählen nicht. Übernehmen gilt ab morgen für alle kommenden Einheiten; du kannst die Werte jederzeit unten ändern.</div><div class="row" style="flex-wrap:wrap"><button class="btn" data-act="hr-suggest-apply">Übernehmen</button><button class="btn ghost" data-act="hr-suggest-dismiss">Nicht jetzt</button></div></div>`);
}
on('hr-suggest-apply', () => {
  const today = todayStr(); const s = hrZoneSuggest(STATE, BASE_WEEKS, profile(), today); if (!s) return;
  saveProfile(applyHrSuggestion(profile(), s, today));
  const rf = refreshFuture(BASE_WEEKS, profile(), today, STATE); if (rf.changed) replacePlanInPlace({ ...PLAN, weeks: rf.weeks });
  invalidate(); nav.rerender(); toast(`Neue Zonen übernommen${rf.changed ? `, ${rf.changed} kommende Einheiten angepasst` : ''}.`);
});
on('hr-suggest-dismiss', () => { const s = hrZoneSuggest(STATE, BASE_WEEKS, profile(), todayStr()); if (!s) return; saveProfile(dismissHrSuggestion(profile(), s)); nav.rerender(); toast('Vorschlag ausgeblendet. Bei neuen Werten melde ich mich wieder.'); });
/* Rad-Tempo je Rad (Auftrag 12): Schwellen-Geschwindigkeit flach als Feld, Zonen in km/h als Tabelle, Hinweis auf Wind und Steigung */
function bikeSpeedFields(p: any): string {
  const bs = bikeSpeedsOf(p);
  return kindsOf(p).map(k => field('z-bs-' + k, t('set.bikeSpeed', { bike: BIKE_KIND_LABEL[k] }) + (bs.measured[k] ? '' : ' ' + t('set.derivedShort')), num(bs[k], 1), { lim: INPUTS.thr.bikeSpeed, data: `data-ch="bspeed" data-k="${k}"` })).join('');
}
function bikeSpeedTable(p: any): string {
  const bs = bikeSpeedsOf(p); const kinds = kindsOf(p);
  // Auftrag 35: Zone 1 als Schrift in --ink-2 (--rest erreicht als Text nur 4,3:1)
  const zc = ['var(--ink-2)', 'var(--info)', 'var(--good)', 'var(--warn)', 'var(--bad)'];
  return `<div class="lbl" data-speed-zones>${esc(t('set.speedZones'))}</div><div class="scroll-x"><table class="tbl"><thead><tr><th></th>${kinds.map(k => `<th class="num">${esc(BIKE_KIND_LABEL[k])}</th>`).join('')}</tr></thead><tbody>${[1, 2, 3, 4, 5].map(z => `<tr><td><b style="color:${zc[z - 1]}">Z${z}</b></td>${kinds.map(k => `<td class="num">${esc(speedRange(bs[k], z))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    <div class="hint">${esc(SPEED_HINT)}${kinds.includes('indoor') ? ' ' + esc(t('set.speedIndoor')) : ''}</div>`;
}
onChange('bspeed', el => {
  const p = profile(); const k = el.dataset.k as BikeKind; const v = readNumberInput(el, INPUTS.thr.bikeSpeed);
  if (v == null) return;
  // Auftrag 29: kein stilles Runden mehr
  const th: any = { ...p.thresholds, bikeSpeeds: { ...(p.thresholds.bikeSpeeds || {}), [k]: v } };
  let np: any = { ...p, thresholds: th };
  if (k === mainKind(p)) np = setThreshold(np, 'thresholdSpeedBikeKmh', v);
  saveProfile(np); invalidate(); toast(t('common.saved'));
});
/* Geschätzte Werte: Hinweis mit Herkunft und Test-Vorschlag */
function estimatedNote(p: any): string {
  const est = (p.thresholds.estimated || []) as ThresholdKey[];
  if (!est.length) return '';
  const basis = estimateThresholds(p, todayStr()).basis;
  const names = est.map(k => `${t('set.thr.' + k)} (${basis[k] || t('set.estimated')})`).join(', ');
  return `<div class="banner info" data-estimated>${esc(t('set.estimatedNote', { list: names }))}</div>`;
}
onChange('thr', el => {
  const p = profile(); const k = el.dataset.k!; const raw = (el as HTMLInputElement).value.trim();
  if (!el.dataset.tf && INPUTS.thr[k]) { const n = readNumberInput(el, INPUTS.thr[k]); if (n === undefined) return; if (n == null && !(k === 'ftp' || k === 'maxHr')) { toast(t('common.invalidNumber')); return; } saveProfile(setThreshold(p, k as ThresholdKey, n, { src: 'von dir eingetragen', at: todayStr() })); invalidate(); nav.rerender(); toast(t('common.saved')); return; }
  let v: number | null = el.dataset.tf ? readTime(el) : (k === 'thresholdPaceRunSec' || k === 'cssSec') ? paceToSec(raw) : parseNum(raw);
  if (el.dataset.tf && v == null && k !== 'cssSec') return; // Feld wird gerade geleert
  if (v != null && isNaN(v)) { tfInvalid(el); return; }
  if ((raw === '' || v == null) && (k === 'ftp' || k === 'cssSec' || k === 'maxHr')) v = null;
  else if (v == null || v <= 0) { toast(t('common.invalidNumber')); return; }
  const lim: Record<string, [number, number]> = { lthrRun: [100, 215], lthrBike: [100, 215], maxHr: [120, 230], ftp: [50, 600], thresholdSpeedBikeKmh: [10, 60], thresholdPaceRunSec: [150, 600], cssSec: [50, 240] };
  if (v != null && lim[k] && (v < lim[k][0] || v > lim[k][1])) { toast(t('set.outOfRange')); return; }
  saveProfile(setThreshold(p, k as ThresholdKey, v, { src: 'von dir eingetragen', at: todayStr() })); invalidate(); if (!el.dataset.tf) nav.rerender(); toast(t('common.saved'));
});

/* ---------- Mitteilungen ---------- */
/* Auftrag 31: Stand ehrlich zeigen – nicht nur „erlaubt“ im Browser, sondern ob der Server eine gültige Anmeldung DIESES Geräts hat und
   ob die letzte Mitteilung beim Push-Dienst angekommen ist. Sonst „nicht aktiv – erneut erlauben“. */
function pushHead(perm: string): string {
  if (!pushSupported() || (isIOS() && !isStandalone())) return `<div class="banner info small" data-push-state="install">${esc(t('set.notifyInstall'))}</div>`;
  if (PUSH && PUSH.configured === false) return `<div class="hint" data-push-state="server">${esc(t('set.notifyServer'))}</div>`;
  if (perm === 'denied') return `<div class="hint" data-push-state="blocked">${esc(t('set.notifyBlocked', { app: APP.shortName }))}</div>`;
  if (perm !== 'granted') return `<div class="hint" data-push-state="ask">${esc(t('set.notifyAsk'))}</div><button class="btn" data-act="push-on">${ic('bell')} ${esc(t('set.notifyAllow'))}</button>`;
  // Auftrag 33: „Erneut erlauben“ nur, wenn iOS bzw. der Browser die Anmeldung wirklich verworfen hat (Prüfung: needs-tap)
  const v = pushView();
  if (v === 'needs-tap') {
    const why = PUSH && PUSH.expired ? t('set.notifyExpired') : t('set.notifyNotHere');
    return `<div class="spread"><span class="sync-st warn" data-push-state="inactive">${esc(t('set.notifyInactive'))}</span></div><div class="hint">${esc(why)}</div><button class="btn" data-act="push-on">${ic('bell')} ${esc(t('set.notifyAgain'))}</button>`;
  }
  if (v === 'checking' || PUSH === null) return `<div class="hint" data-push-state="loading">${esc(t('set.notifyChecking'))}</div>`;
  const P = PUSH && !PUSH.error ? PUSH : null;
  const failing = !!P && (P.fails || 0) > 0;
  const last = !P ? t('set.notifyUnreachable') : P.lastOkAt ? t('set.notifyLastOk', { when: ago(P.lastOkAt) }) : t('set.notifyNoneYet');
  const recv = P && P.lastReceivedAt ? t('set.notifyLastRecv', { when: ago(P.lastReceivedAt) }) : '';
  return `<div class="spread" style="flex-wrap:wrap;gap:6px"><span class="sync-st ${failing ? 'warn' : 'ok'}" data-push-state="${failing ? 'failing' : 'on'}">${esc(t(failing ? 'set.notifyFailing' : 'set.notifyActive'))}</span><button class="btn ghost sm" data-act="push-test" ${TEST.busy ? 'disabled' : ''}>${esc(t('set.notifyTest'))}</button></div>
    <div class="xs muted" data-push-last>${esc(last)}${recv ? ' · ' + esc(recv) : ''}${failing && P.lastError ? ' · ' + esc(t('set.notifyLastErr', { err: String(P.lastError) })) : ''}</div>
    ${TEST.text ? `<div class="hint" data-push-test role="status" aria-live="polite">${esc(TEST.text)}</div>` : ''}
    ${failing ? `<button class="btn ghost sm" data-act="push-on">${esc(t('set.notifyAgain'))}</button>` : ''}`;
}
/* Auftrag 33: Protokoll der letzten 7 Tage für dieses Gerät: gesendet / von Apple bzw. Google angenommen / auf dem Gerät angekommen */
let LOG: any = undefined;
function stepOf(x: any): string {
  if (x.skipped) return t(x.skipped === 'quiet' ? 'set.logQuiet' : 'set.logLimit');
  const me = (x.devices || []).find((d: any) => d.thisDevice);
  if (!me) return (x.devices || []).length ? t('set.logOther') : x.delivered == null ? t('set.logSent') : t('set.logNoDevice');
  return me.receivedAt ? t('set.logArrived') : me.accepted ? t('set.logAccepted') : t('set.logRejected', { s: String(me.status || '–') });
}
const typeName = (k: string) => { const v = t('notify.' + k); return v && v !== 'notify.' + k ? v : t('set.logType.' + k); };
function logCard(): string {
  if (LOG === undefined) { LOG = null; pushLog().then(r => { LOG = r || { items: [] }; nav.refresh(); }); }
  const items = ((LOG && LOG.items) || []).slice(0, 12);
  if (!items.length) return '';
  const rows = items.map((x: any) => `<div class="kv" data-push-log><span class="muted small">${esc(fmtDate(x.day))} ${esc(new Date(x.sentAt).toTimeString().slice(0, 5))} · ${esc(typeName(x.type))}</span><b class="small">${esc(stepOf(x))}</b></div>`).join('');
  return more(t('set.logTitle'), `<div class="stack" style="gap:4px">${rows}<div class="hint">${esc(t('set.logHint'))}</div></div>`);
}
const TEST: { busy: boolean; text: string } = { busy: false, text: '' };
function notifyCard(): string {
  if (!isSyncOn()) return `<div class="card"><div class="hint">${esc(t('set.notifyNeedSync'))}</div></div>`;
  // Auftrag 33: beim Öffnen gründlich prüfen (ohne 6-h-Abkürzung); Server nicht erreichbar → { error } statt „nicht eingerichtet“
  if (PUSH === undefined) { PUSH = null; ensurePush(true).then(() => pushStatus()).then(s => { PUSH = s || { error: true }; nav.refresh(); }); /* Auftrag 31: wartet, falls gerade eine Uhrzeit eingetippt wird */ }
  const P = notifyPrefs();
  const perm = typeof Notification !== 'undefined' ? Notification.permission : 'default';
  const head = pushHead(perm);
  const team = !!(profile().teamSport || profile().sports.includes('football'));
  const rows = NOTIFY_ROWS.filter(([k]) => k !== 'adductors' || team).map(([k, times]) => `<div>${toggle('np-' + k, t('notify.' + k), !!(P.types as any)[k], `data-ch="np" data-p="types.${k}"`)}${times.length ? `<div class="row" style="margin:4px 0 6px 44px;gap:8px;flex-wrap:wrap">${times.map(tk => `<label class="small muted">${esc(t('notify.t.' + tk))} <input class="inp sm" type="time" data-ch="np" data-p="times.${tk}" value="${esc((P.times as any)[tk])}"></label>`).join('')}</div>` : ''}</div>`).join('');
  const ios = isIOS() ? `<div class="hint" data-push-ios>${esc(t('set.notifyIosHint'))}</div>` : '';
  // Auftrag 33: Kopf in festem Behälter – wechselt er von „wird geprüft“ zu „aktiv“ (andere Anzahl Elemente), verschieben sich sonst beim
  // Angleichen die Uhrzeit-Felder darunter; ein gerade getipptes Feld konnte dabei ersetzt werden und die Eingabe ging verloren
  return `<div class="card stack" data-notify><div data-push-head style="display:contents">${head}</div>${ios}
    <div class="lbl" style="margin-top:var(--s2)">${esc(t('set.notifyQuiet'))}</div>
    <div class="row" style="gap:8px;flex-wrap:wrap"><label class="small muted">${esc(t('set.quietFrom'))} <input class="inp sm" type="time" data-ch="np" data-p="quietStart" value="${esc(P.quietStart)}"></label><label class="small muted">${esc(t('set.quietTo'))} <input class="inp sm" type="time" data-ch="np" data-p="quietEnd" value="${esc(P.quietEnd)}"></label></div>
    ${toggle('np-school', t('set.schoolQuiet'), !!P.schoolQuiet, 'data-ch="np" data-p="schoolQuiet"')}
    <div class="row" style="gap:8px;flex-wrap:wrap;margin-left:44px" data-school-times><label class="small muted">${esc(t('set.quietFrom'))} <input class="inp sm" type="time" data-ch="np" data-p="schoolStart" value="${esc(P.schoolStart)}"></label><label class="small muted">${esc(t('set.quietTo'))} <input class="inp sm" type="time" data-ch="np" data-p="schoolEnd" value="${esc(P.schoolEnd)}"></label></div>
    ${toggle('np-hol', t('set.holidays'), !!P.holidays, 'data-ch="np" data-p="holidays"')}
    ${toggle('np-hide', t('set.hideContent'), !!P.hideContent, 'data-ch="np" data-p="hideContent"')}<div class="xs muted" style="margin-left:44px">${esc(t('set.hideContentHint'))}</div>
    ${more(t('set.notifyWhich'), `<div class="stack">${rows}<div class="hint">${esc(t('set.notifyHint'))}</div></div>`)}
    ${logCard()}
    ${PUSH && PUSH.thisDevice ? `<button class="link" data-act="push-off">${esc(t('set.notifyOff'))}</button>` : ''}</div>`;
}
onChange('np', el => {
  STATE.settings.notify = notifyPrefs();
  const inp = el as HTMLInputElement; let val: any = inp.type === 'checkbox' ? inp.checked : inp.value;
  // Uhrzeiten nur vollständig übernehmen (leer oder halb eingetippt würde die Zeit auf dem Server ausschalten). Nach dem Attribut prüfen:
  // ältere Browser zeigen ein Textfeld (type meldet dann „text“); „7:45“ und „7.45“ werden zu „07:45“.
  if (inp.getAttribute('type') === 'time') {
    const m = /^\s*(\d{1,2})[:.](\d{2})\s*$/.exec(String(val));
    if (!m || +m[1] > 23 || +m[2] > 59) { toast(t('set.timeInvalid')); nav.rerender(); return; }
    val = m[1].padStart(2, '0') + ':' + m[2];
  }
  const parts = el.dataset.p!.split('.');
  if (parts.length === 2) STATE.settings.notify[parts[0]][parts[1]] = val; else STATE.settings.notify[parts[0]] = val;
  saveState(); toast(t('common.saved'));
});
on('push-on', async el => { (el as HTMLButtonElement).disabled = true; try { await enablePush(); await ensurePush(true); PUSH = (await pushStatus()) || { error: true }; toast(t('set.notifyOn')); } catch (e: any) { toast(e.message); } nav.rerender(); });
on('push-off', async () => { try { await disablePush(); PUSH = (await pushStatus()) || { error: true }; } catch (e: any) { toast(e.message); } nav.rerender(); });
/* Test: Ergebnis ehrlich melden. Auftrag 33: nicht nur „Apple hat angenommen“, sondern bis zu 30 s auf die Bestätigung des Service Workers
   warten („auf diesem Gerät angekommen“). Sonst klar sagen: angenommen, aber keine Bestätigung vom Gerät. */
export const TEST_WAIT_MS = 30000;
const waitMs = () => (window as any).__pushTestWait || TEST_WAIT_MS;   // Tests: kürzer
function swMessage(mid: string, ms: number): Promise<boolean> {
  return new Promise(res => {
    if (!('serviceWorker' in navigator)) { setTimeout(() => res(false), ms); return; }
    const fn = (e: MessageEvent) => { if (e.data && e.data.type === 'push-received' && e.data.mid === mid) { done(true); } };
    const timer = setTimeout(() => done(false), ms);
    const done = (v: boolean) => { clearTimeout(timer); navigator.serviceWorker.removeEventListener('message', fn); res(v); };
    navigator.serviceWorker.addEventListener('message', fn);
  });
}
async function waitArrived(mid: string): Promise<number | null> {
  const t0 = performance.now(); let viaSw = false;   // Laufzeit, nicht Uhrzeit (die kann springen)
  void swMessage(mid, waitMs()).then(v => { viaSw = v; });
  while (performance.now() - t0 < waitMs()) {
    try { const r = await pushReceipt(mid); const me = (r.devices || []).find((d: any) => d.thisDevice); if (me && me.receivedAt) return Math.max(0, me.receivedAt - (me.sentAt || me.receivedAt)); } catch (e) { /* weiter warten */ }
    await new Promise(r => setTimeout(r, viaSw ? 300 : 2000));
  }
  return null;
}
on('push-test', async () => {
  if (TEST.busy) return;
  TEST.busy = true; TEST.text = t('set.testWaiting'); nav.rerender();
  try {
    const r = await apiCall('POST', '/api/push/test');
    const mine = (r.results || []).find((x: any) => x.thisDevice);
    if (mine && mine.ok) {
      const ms = await waitArrived(r.mid);
      TEST.text = ms != null ? t('set.testArrived', { s: String(Math.max(1, Math.round(ms / 1000))) }) : t('set.testNoReceipt');
    } else if (mine && mine.gone) TEST.text = t('set.testGone');
    else if (mine) TEST.text = t('set.testRejected', { err: [mine.status, mine.reason].filter(Boolean).join(' ') });
    else TEST.text = r.delivered ? t('set.testOther', { n: r.delivered }) : t('set.testNone');
    PUSH = (await pushStatus()) || PUSH; LOG = undefined;
  } catch (e: any) { TEST.text = e.message; }
  TEST.busy = false; toast(TEST.text); nav.rerender();
});

/* ---------- KI-Coach ---------- */
function aiCard(): string {
  const A: any = aiState(); const S = STATE.settings.ai || {};
  // Auftrag 16: kostenlose KI-Antworten zuerst; Claude (Premium, kostet Geld) nur, wenn ein Schlüssel hinterlegt ist
  const free = freeSettingsHtml();
  if (!A.keyPresent) return `<div class="card stack">${free}</div>`;
  const minor = D().minor; const parent = needsParentConsent(D().age);
  let status: string;
  if (!isSyncOn()) status = t('ai.needSync');
  else if (A.entitled === false) status = t('ai.notEntitled');
  else if (!A.keyPresent) status = t('ai.noKey');
  else if (!S.consentAt) status = t('ai.noConsent');
  else if (!S.enabled) status = t('ai.off');
  else status = A.active ? t('ai.on') : t('ai.limit');
  return `<div class="card stack">${free}<div class="lbl" style="margin-top:var(--s3)">${esc(t('ai.premium'))}</div><div class="spread"><span>${esc(status)}</span>${pill(A.active ? t('ai.activePill') : t('ai.freePill'), A.active ? 'good' : '')}</div>
    <div class="hint">${esc(t('ai.freeExplain'))}</div>
    ${S.consentAt ? toggle('ai-on', t('ai.switch'), !!S.enabled, 'data-ch="ai-on"') : `<button class="btn ghost" data-act="ai-consent">${ic('lock')} ${esc(t('ai.consentOpen'))}</button>`}
    ${A.keyPresent ? `<div class="kv"><span class="muted">${esc(t('ai.costMonth'))}</span><b class="num">${num(A.monthUsd, 2)} $ / ${num(A.budgetUsd, 0)} $</b></div><div class="kv"><span class="muted">${esc(t('ai.today'))}</span><b class="num">${A.todayMessages} / ${A.maxPerDay}</b></div>
      <div class="fgrid">${select('ai-budget', t('ai.budget'), String(S.budgetUsd || A.budgetUsd || 5), [['2', '2 $'], ['5', '5 $'], ['10', '10 $'], ['20', '20 $']], 'data-ch="ai-set" data-k="budgetUsd"')}${select('ai-max', t('ai.maxDay'), String(S.maxPerDay || A.maxPerDay || 30), [['10', '10'], ['30', '30'], ['60', '60']], 'data-ch="ai-set" data-k="maxPerDay"')}</div>` : ''}
    ${parent ? `<div class="hint">${esc(t('ai.parentHint'))}</div>` : minor ? `<div class="hint">${esc(t('ai.minorHint'))}</div>` : ''}
    ${S.consentAt ? `<button class="link" data-act="ai-revoke">${esc(t('ai.revoke'))}</button>` : ''}</div>`;
}
function consentSheet(): string {
  const minor = needsParentConsent(D().age);
  return `<div class="stack"><div class="hint">${esc(t('ai.consentIntro'))}</div>
    <ul class="small" style="padding-left:18px;margin:0">${[1, 2, 3, 4, 5, 6].map(i => `<li>${esc(t('ai.c' + i))}</li>`).join('')}</ul>
    ${toggle('ai-c-read', t('ai.cAgree'), false)}
    ${minor ? toggle('ai-c-parent', t('ai.cParent'), false) : ''}
    <button class="btn block" data-act="ai-consent-ok">${esc(t('ai.cConfirm'))}</button></div>`;
}
on('ai-consent', () => openSheet(t('ai.consentTitle'), consentSheet));
on('ai-consent-ok', () => {
  const ok = (id: string) => !!(document.getElementById(id) as HTMLInputElement | null)?.checked;
  if (!ok('ai-c-read') || (needsParentConsent(D().age) && !ok('ai-c-parent'))) { toast(t('ai.cMissing')); return; }
  STATE.settings.ai = { ...(STATE.settings.ai || {}), consentAt: new Date().toISOString(), parentConsent: needsParentConsent(D().age) ? true : undefined, enabled: true };
  saveState(); closeSheet(); setTimeout(() => loadAiState().then(() => nav.rerender()), 1800); nav.rerender(); toast(t('ai.consentSaved'));
});
on('ai-revoke', el => {
  if (!armed(el, t('common.sure'))) return;
  STATE.settings.ai = { ...(STATE.settings.ai || {}), consentAt: null, enabled: false };
  saveState(); setTimeout(() => loadAiState().then(() => nav.rerender()), 1800); nav.rerender(); toast(t('ai.revoked'));
});
onChange('ai-on', el => { STATE.settings.ai = { ...(STATE.settings.ai || {}), enabled: (el as HTMLInputElement).checked }; saveState(); setTimeout(() => loadAiState().then(() => nav.rerender()), 1800); });
onChange('ai-set', el => { STATE.settings.ai = { ...(STATE.settings.ai || {}), [el.dataset.k!]: +(el as HTMLSelectElement).value }; saveState(); setTimeout(() => loadAiState().then(() => nav.rerender()), 1800); toast(t('common.saved')); });

/* ---------- Krankheitsphasen ---------- */
export function illnessCard(): string {
  const list = [...(STATE.illnessPeriods || [])].sort((a: any, b: any) => String(b.start).localeCompare(String(a.start)));
  return `<div class="card stack"><div class="hint">${esc(t('set.illnessHint'))}</div>
    ${list.map((p: any) => `<div class="fgrid" data-ill="${esc(p.id)}" style="padding-top:10px;border-top:1px solid var(--line)">
      <div class="fld"><label>${esc(t('common.from'))}</label><input class="inp" type="date" aria-label="${esc(t('set.illness') + ': ' + t('common.from'))}" data-ch="ill-f" data-f="start" value="${p.start || ''}"></div>
      <div class="fld"><label>${esc(t('common.to'))}</label><input class="inp" type="date" aria-label="${esc(t('set.illness') + ': ' + t('common.to'))}" data-ch="ill-f" data-f="end" value="${p.end || ''}"></div>
      <div class="fld wide"><label>${esc(t('common.note'))}</label><input class="inp" aria-label="${esc(t('set.illness') + ': ' + t('common.note'))}" data-ch="ill-f" data-f="note" value="${esc(p.note || '')}"></div>
      <div class="fld"><button class="btn danger sm" data-act="ill-del">${esc(t('common.delete'))}</button></div></div>`).join('') || `<div class="empty">${esc(t('set.noIllness'))}</div>`}
    <button class="btn ghost sm" data-act="ill-add">${ic('plus')} ${esc(t('set.addIllness'))}</button></div>`;
}
on('ill-add', () => { const d = todayStr(); STATE.illnessPeriods.push({ id: 'ill-' + Date.now(), start: addDays(d, -1), end: d, note: '' }); saveState(); invalidate(); nav.rerender(); });
on('ill-del', el => {
  if (!armed(el, t('common.reallyDelete'))) return;
  const id = (el.closest('[data-ill]') as HTMLElement).dataset.ill; STATE.illnessPeriods = STATE.illnessPeriods.filter((p: any) => p.id !== id); saveState(); invalidate(); nav.rerender();
});
onChange('ill-f', el => {
  const p = STATE.illnessPeriods.find((x: any) => x.id === (el.closest('[data-ill]') as HTMLElement).dataset.ill); if (!p) return;
  const f = el.dataset.f!; const v = (el as HTMLInputElement).value;
  p[f] = v || (f === 'end' ? null : f === 'note' ? '' : p.start);
  if (p.end && p.start && p.end < p.start) p.end = p.start;
  saveState(); invalidate(); nav.rerender();
});

/* ---------- Auftrag 18: freiwillig – Laufschuhe (Auftrag 25: unter Ausrüstung) und Zyklus (unter Berücksichtigungen) ---------- */
export function shoeCard(): string {
  const sh = STATE.settings.shoe || {};
  return `<div class="card stack" data-care><div class="hint">${esc(t('set.shoeHint'))}</div>
    <span class="lab">${esc(t('set.shoe'))}</span><div class="fgrid">
      <div class="fld"><label for="shoe-name">${esc(t('set.shoeName'))}</label><input id="shoe-name" class="inp" data-ch="care" data-g="shoe" data-k="name" value="${esc(sh.name || '')}"></div>
      <div class="fld"><label for="shoe-since">${esc(t('set.shoeSince'))}</label><input id="shoe-since" class="inp" type="date" data-ch="care" data-g="shoe" data-k="since" value="${esc(sh.since || '')}"></div>
      <div class="fld"><label for="shoe-km0">${esc(t('set.shoeKm0'))}</label><input id="shoe-km0" class="inp" ${numAttrs(INPUTS.care.km0)} data-ch="care" data-g="shoe" data-k="km0" value="${sh.km0 ?? ''}"></div></div></div>`;
}
export function cycleCard(): string {
  const cy = STATE.settings.cycle || {};
  return `<div class="card stack" data-cycle><div class="hint">${esc(t('set.cycleHint'))}</div><label class="row"><input type="checkbox" data-ch="care" data-g="cycle" data-k="on" ${cy.on ? 'checked' : ''}> ${esc(t('set.cycleOn'))}</label>
    ${cy.on ? `<div class="fgrid"><div class="fld"><label for="cy-start">${esc(t('set.cycleStart'))}</label><input id="cy-start" class="inp" type="date" data-ch="care" data-g="cycle" data-k="start" value="${esc(cy.start || '')}"></div>
      <div class="fld"><label for="cy-len">${esc(t('set.cycleLen'))}</label><input id="cy-len" class="inp" ${numAttrs(INPUTS.care.length)} data-ch="care" data-g="cycle" data-k="length" value="${cy.length ?? 28}"></div></div>` : ''}</div>`;
}
onChange('care', el => {
  const g = el.dataset.g!, k = el.dataset.k!; const inp = el as HTMLInputElement;
  // Auftrag 51: Zahlen mit Grenzen und Meldung aus shared/validate (INPUTS.care)
  let v: any = inp.type === 'checkbox' ? inp.checked : inp.value || null;
  if (inp.type !== 'checkbox' && INPUTS.care[k]) { const n = readNumberInput(el, INPUTS.care[k]); if (n === undefined) return; v = n; }
  STATE.settings[g] = { ...(STATE.settings[g] || {}), [k]: v }; saveState(); invalidate(); if (inp.type === 'checkbox') nav.rerender(); toast(t('common.saved'));
});

/* ---------- Ampel-Rückfallwerte ---------- */
function readyCard(): string {
  const R = STATE.settings.readiness || {};
  return `<div class="card stack"><div class="hint">${esc(t('set.readyHint'))}</div><div class="fgrid">
    ${field('r-rhr', t('set.rhrMax'), R.rhrMax ?? '', { lim: INPUTS.readiness.rhrMax, data: 'data-ch="rdy" data-k="rhrMax"' })}
    ${field('r-hrv', t('set.hrvMin'), R.hrvMin ?? '', { lim: INPUTS.readiness.hrvMin, data: 'data-ch="rdy" data-k="hrvMin"' })}
    ${field('r-temp', t('set.tempMax'), R.tempMax ?? '', { lim: INPUTS.readiness.tempMax, data: 'data-ch="rdy" data-k="tempMax"' })}</div>
    <div class="hint">${esc(t('set.sleepNeed', { a: num(D().fallback.sleepNeed[0], 1), b: num(D().fallback.sleepNeed[1], 1) }))}</div></div>`;
}
onChange('rdy', el => {
  // Auftrag 51: Grenzen und Meldung aus shared/validate (INPUTS.readiness); leer bleibt wie bisher nicht erlaubt
  const spec = INPUTS.readiness[el.dataset.k!]; const v = spec ? readNumberInput(el, spec) : parseNum((el as HTMLInputElement).value); if (v === undefined) return; if (v == null) { toast(t('common.invalidNumber')); return; }
  STATE.settings.readiness = { ...(STATE.settings.readiness || {}), [el.dataset.k!]: v }; saveState(); invalidate(); toast(t('common.saved'));
});

/* ---------- Manuelle Score-Korrektur (nur hier, sonst rechnen die Scores aus Messdaten) ---------- */
function scoreCard(): string {
  const sc = D().scores;
  return `<div class="card stack"><div class="hint">${esc(t('set.scoreHint'))}</div>
    ${sc.map(s => { const adj = (STATE.scoreAdjust || {})[s.sport] || 0; return `<div class="spread"><span>${esc(sportLabel(s.sport))} <b class="num">${s.score}</b>${adj ? ` <span class="xs muted">(${adj > 0 ? '+' : ''}${adj})</span>` : ''}</span><span class="row" style="gap:6px"><button class="btn ghost sm" data-act="score-adj" data-sport="${s.sport}" data-d="-1" aria-label="${esc(t('set.scoreDown'))}">−</button><button class="btn ghost sm" data-act="score-adj" data-sport="${s.sport}" data-d="1" aria-label="${esc(t('set.scoreUp'))}">+</button></span></div>`; }).join('')}
    <button class="link" data-act="score-reset">${esc(t('set.scoreReset'))}</button></div>`;
}
on('score-adj', el => { const s = el.dataset.sport!; STATE.scoreAdjust = { ...(STATE.scoreAdjust || {}), [s]: Math.max(-15, Math.min(15, ((STATE.scoreAdjust || {})[s] || 0) + +el.dataset.d!)) }; saveState(); invalidate(); nav.rerender(); });
on('score-reset', () => { STATE.scoreAdjust = {}; saveState(); invalidate(); nav.rerender(); toast(t('common.saved')); });

on('set-theme', el => { applyTheme(el.dataset.v || ''); nav.rerender(); });
on('set-look', el => { setLook(el.dataset.v === 'neu' ? 'neu' : 'alt'); nav.rerender(); });
on('set-variant', el => { UI.heuteVariant = el.dataset.v; saveUi(); nav.rerender(); });
void fmtDate; void refreshSheet; void saveProfile;

on('set-review', el => { STATE.settings.coachReview = el.dataset.v; saveState(); nav.rerender(); });
on('set-chat-keep', el => { STATE.settings.coachKeepDays = +el.dataset.v!; saveState(); nav.rerender(); });

/* Berücksichtigungen (Auftrag 4 C3, Auftrag 5 A2/A3): Wochenraster (welche Sportart an welchem Tag), Sätze in eigenen Worten mit
   „So habe ich es verstanden“, Können (Kraul, Laufen am Stück, längste Radfahrt), Krankheitsphasen und Zyklus. Räder, Hilfsmittel und Schuhe: Ausrüstung.
   Alles landet im Regel-Modell (shared/constraints.ts). Änderungen werden erst vorgemerkt (Auftrag 6): „X Änderungen übernehmen“
   zeigt, was sich im Plan ändert, dann werden die kommenden Wochen neu geplant und die laufende Woche an die Regeln angepasst. */
import { profile, saveProfile, HAS_PLAN, STATE } from '../store';
import { stage, draftProfile, stageBarHtml, lastApplied } from '../staged';
import { esc } from '../util';
import { t } from '../../../shared/i18n';
import { on, onChange, sec, field, select, toggle, readNumberInput } from '../kit';
import { INPUTS } from '../../../shared/validate';
import { BIKE_OPTIONS, SWIM_GEAR_OPTIONS } from '../../../shared/onboarding';
import { invalidate } from '../data';
import { replanFuture } from '../replan';
import { nav } from '../nav';
import { toast } from '../toast';
import { gridHtml, listHtml, registerTarget, weekHtml } from './rules';
import { weekSummary } from '../../../shared/weekgrid';
import { dayCap } from '../../../shared/plangen';
import { todayStr } from '../util';
import { illnessCard, cycleCard, shoeCard } from './einstellungen';
import { registerTeamTarget, teamEditor, newTeam } from './teamui';
import { teamsOf, setTeams } from '../../../shared/teamseason';
import { COUNTRIES, DE_STATES } from '../../../shared/holidays';
import { geocodePlace } from '../weather';
import * as C from '../../../shared/core';
import { bikePreview } from '../data';
import { kindOf, kindsOf, wattSetting, setWattMode, type BikeKind } from '../../../shared/bikespeed';
import type { Profile, WattMode } from '../../../shared/profile';

const SCREEN = 'beruecksichtigungen';
const MONTH_OPTS = (): [string, string][] => Array.from({ length: 12 }, (_, i) => [String(i + 1), t('month.' + (i + 1))]);
/* alte Profile ohne „Zeit pro Tag“: die Zeiten, mit denen der Plan rechnet (alte Zeitfenster oder Standard), als Raster zeigen */
const dayLoadOf = (p: any) => Object.keys(p.dayLoad || {}).length ? p.dayLoad : Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(d => { const m = dayCap(p, d); return [d, m <= 0 ? 0 : m <= 45 ? 1 : m <= 90 ? 2 : 3]; }));
const dataOf = (p: any) => ({ notes: [...(p.notes || [])], rules: [...(p.rules || [])], dayLoad: dayLoadOf(p), sports: p.sports, team: p.teamSport,
  weeklyHours: p.weeklyHours, weeklyHoursSet: p.weeklyHoursSet !== false, maxDayHours: p.maxDayHours, freq: p.freq });
registerTarget('cons', {
  get: () => dataOf(draftProfile(SCREEN)),
  base: () => dataOf(profile()),
  set: next => stage(SCREEN, p => { p.notes = next.notes; p.rules = next.rules; }),
  setFreq: (sport, n) => stage(SCREEN, p => { p.freq = { ...(p.freq || {}), [sport]: [n, n] }; }),
  // Wochenraster (Auftrag 11): Zeit pro Tag, Limit, längster Tag, Häufigkeit – Stunden nie über der Zeit im Raster
  setWeek: patch => stage(SCREEN, (p: any) => { if (patch.dayLoad && !Object.keys(p.dayLoad || {}).length) p.dayLoad = dayLoadOf(p); Object.assign(p, patch); const ws = weekSummary(dataOf(p), todayStr()); if (patch.dayLoad) { p.weeklyHours = ws.weeklyHours; p.maxDayHours = ws.maxDayHours; } })
});
/* Lösung aus einer Coach-Nachricht („Laufen auch am Mo erlauben?“): ein bewusster Tipp, gilt sofort */
registerTarget('now', {
  get: () => dataOf(profile()),
  set: (next, what) => { const p = profile(); p.notes = next.notes; p.rules = next.rules; saveProfile(p); replanFuture(t('cons.reason'), t('cons.why', { list: what })); invalidate(); nav.rerender(); },
  setFreq: (sport, n, what) => { const p = profile(); p.freq = { ...(p.freq || {}), [sport]: [n, n] }; saveProfile(p); replanFuture(t('cons.reason'), t('cons.why', { list: what })); invalidate(); nav.rerender(); }
});
export function renderBeruecksichtigungen(): string {
  const p = draftProfile(SCREEN); const sk = p.skills || {};
  const LAST = lastApplied(SCREEN);
  let h = `<div class="hint" style="margin:0 2px var(--s3)">${esc(t('cons.intro'))}</div>`;
  if (LAST) h += `<div class="banner good" data-replanned style="margin-bottom:var(--s3)">${esc(LAST)}</div>`;
  h += sec(t('rules.gridTitle'), `<div class="card stack"><div class="hint">${esc(t('week.hint'))}</div>${weekHtml('cons')}</div>`);
  h += sec(t('cons.team'), teamCard(p));
  // Auftrag 44: Feiertage und grober Ort (freiwillig): keine Teamsport-Termine an Feiertagen, eigene Zeit an Feiertagen, Wetter-Hinweise
  h += sec(t('cons.holidays'), regionCard(p));
  // Auftrag 44: Kraft (Ort/Ausrüstung, Erfahrung) – Übungen und Umfang richten sich danach
  if ((p.sports || []).includes('strength')) h += sec(t('cons.strengthSetup'), strengthCard(p));
  // Auftrag 30: „In eigenen Worten“ entfernt (Raster reicht, Sonderwünsche über den Coach). Bisherige Sätze und Regeln aus dem Chat bleiben
  // sichtbar und wirken weiter; nur wer welche hat, sieht den Abschnitt.
  { const cur = draftProfile(SCREEN);
    if ((cur.notes || []).length || (cur.rules || []).some((r: any) => r && r.source !== 'grid')) h += sec('Deine weiteren Regeln', `<div class="hint" style="margin:0 2px var(--s2)" data-rules-coach-hint>Neue Sonderwünsche (z. B. „mittwochs kein Laufen“) sagst du einfach dem Coach.</div>${listHtml('cons', { clarify: false })}`);
    else h += `<div class="hint" style="margin:var(--s3) 2px" data-rules-coach-hint>Sonderwünsche (z. B. „mittwochs kein Laufen“) sagst du einfach dem Coach.</div>`; }
  h += sec(t('cons.skills'), `<div class="card stack"><div class="fgrid">
    ${p.sports.includes('swim') ? select('cs-crawl', t('cons.crawl'), sk.swimCrawl || '', [['', '–'], ['yes', t('common.yes')], ['some', t('cons.some')], ['no', t('common.no')]], 'data-ch="cs" data-k="swimCrawl"') + field('cs-crawlm', t('cons.crawlM'), sk.swimCrawlM ?? '', { lim: INPUTS.skills.swimCrawlM, data: 'data-ch="cs" data-k="swimCrawlM" data-num="1"' }) : ''}
    ${p.sports.includes('run') ? field('cs-run', t('cons.runMin'), sk.runContinuousMin ?? '', { dur: true, data: 'data-ch="cs" data-k="runContinuousMin" data-num="1"' }) : ''}
    ${p.sports.includes('bike') ? field('cs-bike', t('cons.bikeMin'), sk.bikeLongestMin ?? '', { dur: true, data: 'data-ch="cs" data-k="bikeLongestMin" data-num="1"' }) : ''}</div>
    ${p.sports.includes('swim') ? `<div class="fgrid">${select('cs-pool', t('cons.pool'), String(sk.poolM || ''), [['', '–'], ['25', '25 m'], ['50', '50 m'], ['both', t('cons.poolBoth')]], 'data-ch="cs" data-k="poolM"')}</div>${toggle('cs-ow', t('cons.openWater'), !!sk.openWater, 'data-ch="cs" data-k="openWater" data-bool="1"')}${sk.openWater ? `<div class="fgrid">${select('cs-owf', t('cons.owFrom'), String(sk.openWaterFrom || 6), MONTH_OPTS(), 'data-ch="cs" data-k="openWaterFrom" data-num="1"')}${select('cs-owt', t('cons.owTo'), String(sk.openWaterTo || 9), MONTH_OPTS(), 'data-ch="cs" data-k="openWaterTo" data-num="1"')}</div>` : ''}` : ''}
    ${p.sports.includes('swim') && sk.swimCrawl !== 'yes' ? toggle('cs-breast', t('cons.breast'), !!sk.swimBreast, 'data-ch="cs" data-k="swimBreast" data-bool="1"') : ''}
    ${p.sports.includes('run') || p.sports.includes('bike') ? `<div class="lbl">${esc(t('cons.terrain'))}</div><div class="chips" style="flex-wrap:wrap" data-terrain>${[['hills', t('cons.terrainHills')], ['track', t('cons.terrainTrack')]].map(([k, l]) => { const on0 = !!(p.terrain && (p.terrain as any)[k]); return `<button class="chip ${on0 ? 'on' : ''}" aria-pressed="${on0}" data-act="cs-terrain" data-v="${k}">${esc(l)}</button>`; }).join('')}</div><div class="hint">${esc(t('cons.terrainHint'))}</div>` : ''}</div>`);
  if (!LAST && HAS_PLAN) h += `<div class="hint">${esc(t('cons.replanHint'))}</div>`;
  h += sec(t('set.illness'), illnessCard());
  if (p.sex !== 'm') h += sec(t('set.cycle'), cycleCard() + `<div class="card stack" data-menopause>${toggle('cs-meno', t('cons.menopause'), !!(p as any).menopause, 'data-ch="cs-meno" data-bool="1"')}<div class="xs muted">${esc(t('cons.menopauseHint'))}</div></div>`);
  return h + stageBarHtml(SCREEN);
}

/* Auftrag 25: Ausrüstung als eigene Seite (Räder, Wattmesser, Rolle, Schwimm-Hilfsmittel, Laufschuhe). Änderungen an Rad und Hilfsmitteln
   bestimmen den Plan und werden wie bisher erst vorgemerkt; die Laufschuhe gelten sofort. */
const GEAR = 'ausruestung';
export function renderAusruestung(): string {
  const p = draftProfile(GEAR); const sk = p.skills || {};
  const LAST = lastApplied(GEAR);
  let h = LAST ? `<div class="banner good" data-replanned style="margin-bottom:var(--s3)">${esc(LAST)}</div>` : '';
  const bike = p.sports.includes('bike') ? `<div class="card stack" data-gear-bike><div class="lbl">${esc(t('cons.bikes'))}</div><div class="chips" style="flex-wrap:wrap">${BIKE_OPTIONS.map(([k, l]) => `<button class="chip ${(p.bikes || []).includes(k) ? 'on' : ''}" aria-pressed="${(p.bikes || []).includes(k)}" data-act="cs-bike" data-v="${k}">${esc(l)}</button>`).join('')}</div>${wattCard(p)}</div>` : '';
  const swim = p.sports.includes('swim') ? `<div class="card stack" data-gear-swim><div class="lbl">${esc(t('cons.swimGear'))}</div><div class="chips" style="flex-wrap:wrap" data-swimgear>${SWIM_GEAR_OPTIONS.map(([k, l]) => `<button class="chip ${((sk.swimGear || []) as string[]).includes(k) ? 'on' : ''}" aria-pressed="${((sk.swimGear || []) as string[]).includes(k)}" data-act="cs-gear" data-v="${k}">${esc(l)}</button>`).join('')}</div><div class="hint">${esc(t(sk.swimGear == null ? 'cons.swimGearNone' : 'cons.swimGearHint'))}</div></div>` : '';
  if (bike) h += sec(t('gear.bike'), bike);
  if (swim) h += sec(t('gear.swim'), swim);
  if (p.sports.includes('run')) h += sec(t('gear.run'), shoeCard());
  if (!bike && !swim && !p.sports.includes('run')) h += `<div class="card"><div class="hint">${esc(t('gear.none'))}</div></div>`;
  return h + stageBarHtml(GEAR);
}
onChange('cs', el => {
  const k = el.dataset.k!; const inp = el as HTMLInputElement;
  let v: any = el.dataset.bool ? inp.checked : inp.value;
  if (el.dataset.num && INPUTS.skills[k]) { v = readNumberInput(el, INPUTS.skills[k]); if (v === undefined) return; }
  else if (el.dataset.num) v = v === '' ? null : +v;
  if (k === 'poolM') v = v === '50' ? 50 : v === '25' ? 25 : v === 'both' ? 'both' : null;
  if (k === 'openWater' && v) { stage(SCREEN, (p: any) => { p.skills = { ...(p.skills || {}), openWater: true, openWaterFrom: (p.skills || {}).openWaterFrom || 6, openWaterTo: (p.skills || {}).openWaterTo || 9 }; }); return; }
  stage(SCREEN, (p: any) => { p.skills = { ...(p.skills || {}), [k]: v || (v === 0 ? 0 : null) }; });
});
// Auftrag 43: Wechseljahre (freiwillig) – Plan wie ab 50 (mehr Kraft, mehr Erholung), wird wie andere Berücksichtigungen vorgemerkt
onChange('cs-meno', el => { const v = (el as HTMLInputElement).checked; stage(SCREEN, (p: any) => { p.menopause = v; }); });
on('cs-gear', el => { const v = el.dataset.v!; stage(GEAR, (p: any) => { const cur: string[] = (p.skills || {}).swimGear || []; p.skills = { ...(p.skills || {}), swimGear: cur.includes(v) ? cur.filter(x => x !== v) : [...cur, v] }; }); });
on('cs-terrain', el => { const v = el.dataset.v as 'hills' | 'track'; stage(SCREEN, (p: any) => { const cur = { ...(p.terrain || {}) }; cur[v] = !cur[v]; p.terrain = cur; }); });
/* ---------- Auftrag 51: Watt-Messung je Rad bzw. Rolle: genau / ungenau / keine (ersetzt „Wattmesser am Rad“ und „Rolle“) ----------
   Gilt ab heute (wird wie andere Ausrüstung vorgemerkt und übernommen). Frühere Fahrten nur nach Bestätigung mit Vorschau. */
// dieselbe Zuordnung wie die Rechnung (bikespeed.ts kindsOf; z. B. E-Bike zählt zum Hauptrad draußen)
export const wattKinds = (p: Pick<Profile, 'bikes'>): BikeKind[] => kindsOf(p);
// „Rennrad, Zeitfahrrad“ nur, wenn es eins gibt; sonst „Rad draußen“
const wattLabel = (p: Pick<Profile, 'bikes'>, k: BikeKind) => t(k === 'road' && !(p.bikes || []).some(b => b === 'road' || b === 'tt') ? 'gear.watt.out' : 'gear.watt.' + k);
export const WATT_OPTIONS = (): [WattMode, string][] => [['exact', t('gear.wattExact')], ['rough', t('gear.wattRough')], ['none', t('gear.wattNone')]];
let PW: BikeKind | null = null;
function wattCard(p: Profile): string {
  const today = todayStr(); const saved = profile();
  const rows = wattKinds(p).map(k => {
    const cur = (saved.power || {})[k] || []; const last = cur[cur.length - 1];
    // nach einer Umstellung (gilt ab einem Tag): frühere Fahrten auf Wunsch neu bewerten – erst Vorschau
    const past = last && !last.auto && last.from && last.from <= today && pastRides(saved, k, last.from).length ? (PW === k ? pastPreview(saved, k, last.mode, last.from) : `<button class="btn ghost sm" data-act="pw-past" data-k="${k}">${esc(t('gear.wattPast'))}</button>`) : '';
    return `<div data-watt="${k}">${select('cs-pw-' + k, wattLabel(p, k), wattSetting(p, k, today).mode, WATT_OPTIONS(), `data-ch="cs-pw" data-k="${k}"`)}${past}</div>`;
  }).join('');
  return `<div class="stack" data-watt-card><div class="lbl">${esc(t('gear.watt'))}</div>${rows}<div class="hint">${esc(t('gear.wattHint'))}</div></div>`;
}
function pastRides(p: Profile, k: BikeKind, before: string) {
  return C.recordedActivities(STATE).filter((a: any) => a && !a.mergedInto && a.sport === 'bike' && (a.avgPower || a.np) && a.date < before && kindOf(a, p) === k);
}
function pastPreview(p: Profile, k: BikeKind, mode: WattMode, from: string): string {
  const n = pastRides(p, k, from).length;
  const next = JSON.parse(JSON.stringify(p)); setWattMode(next, k, mode, todayStr(), true);
  const a = bikePreview(p), b = bikePreview(next);
  const lines = [t('gear.wattPastText', { n, kind: wattLabel(p, k), mode: (WATT_OPTIONS().find(x => x[0] === mode) || ['', ''])[1] })];
  if (a.score != null && b.score != null) lines.push(t('gear.wattPastScore', { a: a.score, b: b.score }));
  if (a.ftp !== b.ftp) lines.push(t('gear.wattPastFtp', { a: a.ftp ?? '–', b: b.ftp ?? '–' }));
  return `<div class="card flat stack" data-watt-preview>${lines.map(l => `<div>${esc(l)}</div>`).join('')}<div class="row" style="gap:var(--s2)"><button class="btn sm" data-act="pw-past-go" data-k="${k}">${esc(t('gear.wattPastGo'))}</button><button class="btn ghost sm" data-act="pw-past-no">${esc(t('common.cancel'))}</button></div></div>`;
}
onChange('cs-pw', el => { const k = el.dataset.k as BikeKind; const v = (el as HTMLSelectElement).value as WattMode; stage(GEAR, p => { setWattMode(p, k, v, todayStr()); }); });
on('pw-past', el => { PW = el.dataset.k as BikeKind; nav.rerender(); });
on('pw-past-no', () => { PW = null; nav.rerender(); });
on('pw-past-go', el => {
  const k = el.dataset.k as BikeKind; const p: Profile = JSON.parse(JSON.stringify(profile()));
  const cur = (p.power || {})[k] || []; const last = cur[cur.length - 1]; if (!last) return;
  setWattMode(p, k, last.mode, todayStr(), true);
  PW = null; saveProfile(p); invalidate(); toast(t('gear.wattPastDone')); nav.rerender();
});
on('cs-bike', el => { const v = el.dataset.v!; stage(GEAR, p => { p.bikes = (p.bikes || []).includes(v) ? p.bikes.filter(x => x !== v) : [...(p.bikes || []), v]; }); });

/* Auftrag 44: Teamsport und Gruppentermine über den gemeinsamen Baustein (web/src/views/teamui.ts): mehrere Teams, Saison und Pausen
   jedes Jahr, Ende, Feiertage. Änderungen werden wie alles hier vorgemerkt; „Übernehmen“ passt den Plan an (nicht neu). */
registerTeamTarget('cons', { list: () => teamsOf(draftProfile(SCREEN)), set: list => stage(SCREEN, (p: any) => setTeams(p, list)) });
function teamCard(p: any): string {
  const has = teamsOf(p).length > 0;
  const yn = `<div class="seg">${[['1', t('common.yes')], ['0', t('common.no')]].map(([k, l]) => `<button class="${(has && k === '1') || (!has && k === '0') ? 'on' : ''}" data-act="ct-yes" data-v="${k}">${esc(l)}</button>`).join('')}</div>`;
  return `<div class="card stack" data-team-card><div class="lab">${esc(t('cons.teamYes'))}</div>${yn}${has ? teamEditor('cons') : ''}</div>`;
}
on('ct-yes', el => stage(SCREEN, (p: any) => { const has = teamsOf(p).length > 0; if (el.dataset.v === '1' && !has) setTeams(p, [newTeam(p.teamSportName || 'Teamsport')]); else if (el.dataset.v === '0') setTeams(p, []); }));

/* Auftrag 44: Land/Bundesland (Feiertage), grober Ort (Wetter), eigene Zeit an Feiertagen */
function regionCard(p: any): string {
  const r = p.region || {};
  return `<div class="card stack" data-region-card><div class="fgrid">
    ${select('cs-country', t('cons.country'), r.country || '', [['', t('cons.countryNone')], ...COUNTRIES.map(([k, l]) => [k, l] as [string, string])], 'data-ch="cs-region" data-k="country"')}
    ${r.country === 'DE' ? select('cs-state', t('cons.state'), r.state || '', [['', '–'], ...DE_STATES], 'data-ch="cs-region" data-k="state"') : ''}
    ${select('cs-holmode', t('cons.holidayMode'), p.holidayMode || 'normal', [['normal', t('cons.holNormal')], ['off', t('cons.holOff')], ['more', t('cons.holMore')]], 'data-ch="cs-holmode"')}</div>
    <div class="hint">${esc(t('cons.holidayHint'))}</div>
    <div class="fgrid">${field('cs-place', t('cons.place'), r.place || '', { placeholder: t('cons.placePh'), data: 'data-ch="cs-place"' })}</div>
    <div class="xs muted" data-place-status>${esc(r.place ? (r.lat != null ? t('cons.placeOk', { p: r.place }) : t('cons.placeUnknown')) : t('cons.placeHint'))}</div></div>`;
}
onChange('cs-region', el => { const k = el.dataset.k!; const v = (el as HTMLSelectElement).value; stage(SCREEN, (p: any) => { const r = { ...(p.region || {}) }; r[k] = v || null; if (k === 'country' && v !== 'DE') r.state = null; p.region = r; }); });
onChange('cs-holmode', el => { const v = (el as HTMLSelectElement).value; stage(SCREEN, (p: any) => { p.holidayMode = v === 'off' || v === 'more' ? v : 'normal'; }); });
onChange('cs-place', async el => {
  const v = (el as HTMLInputElement).value.trim().slice(0, 60);
  if (!v) { stage(SCREEN, (p: any) => { p.region = { ...(p.region || {}), place: null, lat: null, lon: null }; }); return; }
  const g = await geocodePlace(v, (draftProfile(SCREEN) as any).region?.country || null);
  if (!g) toast(t('cons.placeNotFound'));
  stage(SCREEN, (p: any) => { p.region = { ...(p.region || {}), place: g ? g.name : v, lat: g ? g.lat : null, lon: g ? g.lon : null, ...(g && g.country && !(p.region || {}).country ? { country: g.country } : {}) }; });
});

/* Auftrag 44: Kraft – Ort/Ausrüstung und Erfahrung */
function strengthCard(p: any): string {
  const s = p.strengthSetup || {};
  return `<div class="card stack" data-strength-card><div class="fgrid">
    ${select('cs-splace', t('cons.strengthPlace'), s.place || '', [['', '–'], ['gym', t('cons.spGym')], ['home', t('cons.spHome')], ['none', t('cons.spNone')]], 'data-ch="cs-strength" data-k="place"')}
    ${select('cs-sexp', t('cons.strengthExp'), s.exp || '', [['', '–'], ['new', t('cons.seNew')], ['some', t('cons.seSome')], ['experienced', t('cons.seExp')]], 'data-ch="cs-strength" data-k="exp"')}</div>
    <div class="hint">${esc(t('cons.strengthHint'))}</div></div>`;
}
onChange('cs-strength', el => { const k = el.dataset.k!; const v = (el as HTMLSelectElement).value; stage(SCREEN, (p: any) => { p.strengthSetup = { ...(p.strengthSetup || {}), [k]: v || null }; }); });

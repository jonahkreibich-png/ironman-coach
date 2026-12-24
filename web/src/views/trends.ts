import { storage as localStorage } from "../persistence";
/* Auftrag 13, Punkt 3: Trends im Fortschritt. Rechnung in shared/trends.ts, hier nur Anzeige:
   Zeitraum wählen, je Gruppe Karten mit großer Zahl, Veränderung und einem Satz; Antippen zeigt den Verlauf. */
import { STATE, PLAN, BASE_WEEKS } from '../store';
import { esc, fmtDate } from '../util';
import { D, prognosisFor } from '../data';
import { on, sparkline, openSheet, fold, ic } from '../kit';
import { lineChart } from '../charts';
import { VALUE_FMT, DELTA_FMT } from '../../../shared/meaning';
import { trendCards, GROUPS, type Period, type TrendCard, type TrendGroup } from '../../../shared/trends';
import { t, mmss } from '../../../shared/i18n';
import { nav } from '../nav';
import { openDetail, type DetailSrc } from './trendsheet';
import { chartMarks, helpsFor, periodDays, type SheetPeriod } from '../../../shared/trendsheet';

const KEY = 'trendPeriod';
let PERIOD: Period = (() => { try { const v = localStorage.getItem(KEY); return v === '3m' || v === '1y' ? v : '4w'; } catch (e) { return '4w'; } })();
let CARDS: TrendCard[] = [];
let GROUP: TrendGroup | 'all' = 'all';

/* Auftrag 31: je Datenstand und Zeitraum einmal (D() bleibt beim Tab-Wechsel gleich) */
let MEMO: { d: any; p: Period; cards: TrendCard[] } | null = null;
export function currentTrends(): TrendCard[] {
  const d = D();
  if (MEMO && MEMO.d === d && MEMO.p === PERIOD) return MEMO.cards;
  const cards = computeTrends(d); MEMO = { d, p: PERIOD, cards }; return cards;
}
function computeTrends(d: ReturnType<typeof D>, period: Period = PERIOD, days?: number): TrendCard[] {
  const state = { ...STATE, profile: d.profile, settings: { ...STATE.settings, readiness: d.fallback } };
  // Auftrag 54 (4): Prognose an früheren Tagen – dieselbe Rechnung wie im Fortschritt (prognosisFor)
  const progAt = (g: any, date: string) => { const p = prognosisFor(g, date); const r = p && p.ok ? (p.race ? p.race.total : p.total) : null; return r ? { low: r.low, high: r.high, best: r.best } : null; };
  return trendCards({ today: d.today, period, days, activities: d.activities, trend: STATE.trend || [], illness: STATE.illnessPeriods || [], profile: d.profile, state, weeks: BASE_WEEKS.length ? PLAN.weeks : [], goals: d.goals, progAt });
}
const TONE: Record<string, string> = { good: 'var(--good)', warn: 'var(--warn)', info: 'var(--info)' };
/** Auftrag 54 (4): eine Stelle für die Diagramm-Optionen einer Karte (Vorschau und Detail gleich): Bereich als Fläche, feste Grenzen */
const chartOpts = (c: TrendCard) => { const ch = c.chart!; return { invert: ch.invert, fmt: ch.fmt && VALUE_FMT[ch.fmt] ? VALUE_FMT[ch.fmt] : undefined, fmtDelta: ch.fmt && DELTA_FMT[ch.fmt] ? DELTA_FMT[ch.fmt] : undefined, label: c.title, min: ch.min, max: ch.max, bands: ch.band ? [{ from: ch.band.lo ?? -1e9, to: ch.band.hi ?? 1e9, color: 'var(--good)', label: ch.band.label }] : undefined }; };
function card(c: TrendCard): string {
  if (c.locked) return `<div class="tcard locked" data-trend="${esc(c.id)}"><div class="tc-main"><div class="tc-t">${esc(c.title)}</div><div class="tc-s">${esc(c.locked)}</div></div></div>`;
  const preview = c.chart && c.chart.pts.length > 1 ? lineChart(c.chart.pts, c.chart.series, { ...chartOpts(c), h: 115, legend: c.chart.series.length > 1, endLabel: false }) : '';
  return `<div class="card tight trend-panel"><button class="tcard" data-act="trend-open" data-id="${esc(c.id)}" data-trend="${esc(c.id)}" style="--c:${TONE[c.tone]}">
    <div class="tc-main"><div class="tc-t"><i class="tc-dot"></i>${esc(c.title)}</div><div class="tc-s">${esc(c.text)}</div>${c.origin ? `<div class="tc-o xs muted" data-origin>${esc(c.origin)}</div>` : ''}</div>
    <div class="tc-val"><div class="tc-n num">${esc(c.value || '-')}${c.unit ? `<small> ${esc(c.unit)}</small>` : ''}</div>${c.delta ? `<div class="tc-d">${esc(c.delta)}</div>` : ''}</div></button>${preview}</div>`;
}
function lockedGroup(): string {
  const locked = CARDS.filter(c => c.locked && (GROUP === 'all' || c.group === GROUP));
  return locked.length ? `<details class="more tgroup" data-tgroup-locked><summary>${esc(t('trend.locked', { n: locked.length }))}<span class="chev">${ic('down')}</span></summary><div class="tlist">${locked.map(card).join('')}</div></details>` : '';
}
export function renderTrends(): string {
  CARDS = currentTrends();
  const seg = `<div class="seg" role="tablist" data-trend-period>${(['4w', '3m', '1y'] as Period[]).map(p => `<button role="tab" aria-selected="${p === PERIOD}" class="${p === PERIOD ? 'on' : ''}" data-act="trend-period" data-p="${p}">${esc(t('trend.p.' + p))}</button>`).join('')}</div>`;
  const groups = GROUPS.map(g => {
    if (GROUP !== 'all' && GROUP !== g) return '';
    const list = CARDS.filter(c => c.group === g);
    if (!list.length) return '';
    // Auftrag 43 (Vorschlag F): gesperrte Karten (noch zu wenig Messwerte) nicht zwischen den echten, sondern gesammelt unten
    const open = list.filter(c => !c.locked);
    if (!open.length) return '';
    return `<div class="tgroup" data-tgroup="${g}"><div class="lbl">${esc(t('trend.g.' + g))}</div><div class="tlist">${open.map(card).join('')}</div></div>`;
  }).join('') + lockedGroup();
  const filters = `<div class="chips trend-groups" role="group" aria-label="Trendgruppe">${(['all', ...GROUPS] as const).map(g => `<button class="chip ${GROUP === g ? 'on' : ''}" aria-pressed="${GROUP === g}" data-act="trend-group" data-group="${g}">${g === 'all' ? 'Alle' : esc(t('trend.g.' + g))}</button>`).join('')}</div>`;
  // Auftrag 23: einklappbar; eingeklappt: Anzahl und der erste Hinweis
  const open = CARDS.filter(c => !c.locked); const warn = open.find(c => c.tone === 'warn') || open[0];
  const sum = open.length ? t('trend.sum', { n: open.length }) + (warn ? ` · ${warn.title}${warn.value ? ': ' + warn.value + (warn.unit ? ' ' + warn.unit : '') : ''}` : '') : t('trend.sumNone');
  return fold('trends', t('trend.title'), sum, `<div class="stack">${seg}${filters}${groups}</div>`, { aside: esc(t('trend.aside')) });
}

/* Auftrag 56 (2): Detail-Blatt je Zeitraum. Die Karte im gewählten Zeitraum liefert Zahl und Satz, der Verlauf kommt aus dem nächst
   längeren Zeitraum (für den Vergleich mit davor); je Datenstand und Zeitraum einmal gerechnet. */
const WIDER: Record<SheetPeriod, SheetPeriod> = { '4w': '3m', '3m': '1y', '1y': 'all', all: 'all' };
let PC: { d: any; m: Map<string, TrendCard[]> } = { d: null, m: new Map() };
function firstDate(d: ReturnType<typeof D>): string | null {
  const ds = [...(d.activities || []).map((a: any) => a && a.date), ...(STATE.trend || []).map((p: any) => p && p.date)].filter(Boolean).sort();
  return ds[0] || null;
}
function cardsAt(p: SheetPeriod): TrendCard[] {
  const d = D(); if (PC.d !== d) PC = { d, m: new Map() };
  if (!PC.m.has(p)) PC.m.set(p, p === 'all' ? computeTrends(d, '1y', periodDays(d.today, 'all', firstDate(d))) : computeTrends(d, p));
  return PC.m.get(p)!;
}
function detailOf(id: string, p: SheetPeriod): DetailSrc | null {
  const c = cardsAt(p).find(x => x.id === id) || CARDS.find(x => x.id === id); if (!c) return null;
  const w = cardsAt(WIDER[p]).find(x => x.id === id);
  const ch = (w && w.chart) || c.chart;
  const d = D(); const first = firstDate(d);
  return { id, title: c.title, tone: c.tone, value: c.value, unit: c.unit, text: c.text, helps: helpsFor(id), origin: c.origin, originMore: c.originMore,
    pts: ch ? ch.pts : [], series: ch ? ch.series : [], fmt: ch && ch.fmt, invert: ch && ch.invert, min: ch && ch.min, max: ch && ch.max, band: ch && ch.band, lines: ch && ch.lines, rows: c.rows,
    marks: chartMarks({ weeks: BASE_WEEKS.length ? PLAN.weeks : [], state: STATE, activities: d.activities, illness: STATE.illnessPeriods || [], goals: d.goals }, '0000-01-01', d.today), today: d.today, first,
    // Auftrag 57 (7): Prognose, Tests und Bestwerte kommen aus Tests und harten Einheiten
    few: /^(prog-|tests|bests)/.test(id) ? t('trend.sheetFewTest') : undefined };
}
/* Auftrag 56 (2): das frühere kleine Blatt (Zahl, Satz, Diagramm) ist im Detail-Blatt aufgegangen (views/trendsheet.ts) */
on('trend-period', el => { PERIOD = el.dataset.p as Period; try { localStorage.setItem(KEY, PERIOD); } catch (e) { /* privat */ } nav.rerender(); });
on('trend-group', el => { const g = el.dataset.group as TrendGroup | 'all'; if (g === 'all' || GROUPS.includes(g)) { GROUP = g; nav.rerender(); } });
on('trend-open', el => { const id = el.dataset.id!; const c = CARDS.find(x => x.id === id); openDetail(c ? c.title : '', p => detailOf(id, p), PERIOD); });
export type { TrendGroup };

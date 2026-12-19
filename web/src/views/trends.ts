import { storage as localStorage } from "../persistence";
/* Auftrag 13, Punkt 3: Trends im Fortschritt. Rechnung in shared/trends.ts, hier nur Anzeige:
   Zeitraum wählen, je Gruppe Karten mit großer Zahl, Veränderung und einem Satz; Antippen zeigt den Verlauf. */
import { STATE, PLAN, BASE_WEEKS } from '../store';
import { esc, fmtDate } from '../util';
import { D, prognosisFor } from '../data';
import { on, sparkline, openSheet, fold, ic } from '../kit';
import { lineChart } from '../charts';
import { trendCards, GROUPS, type Period, type TrendCard, type TrendGroup } from '../../../shared/trends';
import { t, mmss } from '../../../shared/i18n';
import { nav } from '../nav';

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
function computeTrends(d: ReturnType<typeof D>): TrendCard[] {
  const state = { ...STATE, profile: d.profile, settings: { ...STATE.settings, readiness: d.fallback } };
  // Auftrag 54 (4): Prognose an früheren Tagen – dieselbe Rechnung wie im Fortschritt (prognosisFor)
  const progAt = (g: any, date: string) => { const p = prognosisFor(g, date); const r = p && p.ok ? (p.race ? p.race.total : p.total) : null; return r ? { low: r.low, high: r.high, best: r.best } : null; };
  return trendCards({ today: d.today, period: PERIOD, activities: d.activities, trend: STATE.trend || [], illness: STATE.illnessPeriods || [], profile: d.profile, state, weeks: BASE_WEEKS.length ? PLAN.weeks : [], goals: d.goals, progAt });
}
const TONE: Record<string, string> = { good: 'var(--good)', warn: 'var(--warn)', info: 'var(--info)' };
/** Auftrag 54 (4): eine Stelle für die Diagramm-Optionen einer Karte (Vorschau und Detail gleich): Bereich als Fläche, feste Grenzen */
const chartOpts = (c: TrendCard) => { const ch = c.chart!; return { invert: ch.invert, fmt: ch.fmt && FMT[ch.fmt] ? FMT[ch.fmt] : undefined, label: c.title, min: ch.min, max: ch.max, bands: ch.band ? [{ from: ch.band.lo ?? -1e9, to: ch.band.hi ?? 1e9, color: 'var(--good)', label: ch.band.label }] : undefined }; };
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

const FMT: Record<string, (v: number) => string> = {
  pace: v => mmss(v),
  pace100: v => mmss(v),
  pct: v => `${String(Math.round(v * 10) / 10).replace('.', ',')} %`,
  h: v => `${String(Math.round(v * 10) / 10).replace('.', ',')} h`,
  time: v => { v = Math.round(v); const h = Math.floor(v / 3600), m = Math.floor(v % 3600 / 60), s = v % 60; return h ? `${h}:${String(m).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`; }
};
function sheet(id: string): string {
  const c = CARDS.find(x => x.id === id); if (!c) return '';
  const ch = c.chart;
  return `<div class="stack" data-trend-sheet="${esc(c.id)}"><div class="spread"><span class="hero-num" style="color:${TONE[c.tone]}">${esc(c.value || '–')}<small class="xs muted"> ${esc(c.unit || '')}</small></span>${c.delta ? `<span class="small muted" style="text-align:right">${esc(c.delta)}</span>` : ''}</div>
    <div class="banner ${c.tone === 'warn' ? 'warn' : c.tone === 'good' ? 'good' : 'info'}">${esc(c.text)}</div>
    ${c.rows ? `<div class="list">${c.rows.map(r => `<div class="li"><span class="grow small">${esc(r.label)}${r.date ? `<br><span class="muted xs">${esc(fmtDate(r.date))}</span>` : ''}</span><span class="v small num">${esc(r.value)}${r.badge === 'neu' ? ` <span class="pill good">${esc(t('trend.new'))}</span>` : r.badge === 'best' ? ' ★' : ''}</span></div>`).join('')}</div>` : ''}
    ${ch && ch.pts.length > 1 ? lineChart(ch.pts, ch.series, { ...chartOpts(c), legend: ch.series.length > 1, lines: ch.lines }) : ''}
    ${c.origin ? `<div class="small muted" data-origin-more><b>${esc(c.origin)}.</b> ${esc(c.originMore || '')}</div>` : ''}
    <div class="hint">${esc(t('trend.period', { p: t('trend.p.' + PERIOD) }))}</div></div>`;
}
on('trend-period', el => { PERIOD = el.dataset.p as Period; try { localStorage.setItem(KEY, PERIOD); } catch (e) { /* privat */ } nav.rerender(); });
on('trend-group', el => { const g = el.dataset.group as TrendGroup | 'all'; if (g === 'all' || GROUPS.includes(g)) { GROUP = g; nav.rerender(); } });
on('trend-open', el => { const id = el.dataset.id!; const c = CARDS.find(x => x.id === id); openSheet(c ? c.title : '', () => sheet(id)); });
export type { TrendGroup };

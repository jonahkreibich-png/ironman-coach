/* Auftrag 56 (2): ein Detail-Blatt für jeden Verlauf (alle Trends, Scores im Fortschritt), in beiden Designs.
   Großes Diagramm über die ganze Breite (280 px, glatte Linie, feine Gitterlinien mit höchstens 3 Werten), Zeitraum 4 W / 3 M / 1 J / Alles,
   Finger ziehen zeigt Datum und Wert, Kennzahlen (aktuell, Ø, min, max, Änderung gegenüber davor), guter Bereich als Fläche, Ziel gestrichelt,
   7-Tage-Schnitt zuschaltbar, Markierungen (Test, Wettkampf, krank, Pause), mehrere Linien einzeln ein/aus, darunter Bedeutung und
   „Was hilft“, Werte-Liste zum Aufklappen. Rechnung in shared/trendsheet.ts. */
import { esc, fmtDate } from '../util';
import { on, openSheet, refreshSheet, more } from '../kit';
import { lineChart, illnessShades } from '../charts';
import { VALUE_FMT, DELTA_FMT } from '../../../shared/meaning';
import { SHEET_PERIODS, periodFrom, inWindow, sheetStats, statCells, headOnlyUnit, changeConflicts, FEW_VALUES, isDaily, withAvg7, fmtValue, type SheetPeriod, type Mark } from '../../../shared/trendsheet';
import type { TrendSeries } from '../../../shared/trends';
import { t } from '../../../shared/i18n';

export interface DetailSrc {
  id: string; title: string; tone: 'good' | 'warn' | 'info'; color?: string;
  value?: string | null; unit?: string; text: string; helps: string[];
  origin?: string; originMore?: string;
  pts: any[]; series: TrendSeries[]; fmt?: string; invert?: boolean; min?: number; max?: number; minSpan?: number; floor?: number;
  band?: { lo: number | null; hi: number | null; label: string }; lines?: { v: number; label: string; color?: string }[];
  rows?: { label: string; value: string; date?: string; badge?: 'neu' | 'best' }[];
  marks?: Mark[]; today: string; first?: string | null;
  /** zusätzlicher Inhalt unter dem Diagramm (Score: Teilwerte und Details) */
  extra?: string;
  /** rechts neben der großen Zahl (Score: Stufe und Bereich) und Merkmal des Blatts (Tests) */
  side?: string; attr?: string;
  /** Auftrag 57: Satz bei zu wenig Werten (z. B. „nach dem nächsten Test mehr“) */
  few?: string;
}
/** Breite des Diagramms = Innenbreite des Blatts (sonst wird das SVG hochskaliert und höher als gewollt) */
function sheetW(): number {
  const el = document.getElementById('sheetPanel'); const cs = el ? getComputedStyle(el) : null;
  const max = cs && parseFloat(cs.maxWidth) ? parseFloat(cs.maxWidth) : 640;
  const pad = cs ? (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0) : 32;
  return Math.max(260, Math.round(Math.min(window.innerWidth, max) - pad + 4));
}
const TONE: Record<string, string> = { good: 'var(--good)', warn: 'var(--warn)', info: 'var(--info)' };
const PLBL: Record<SheetPeriod, string> = { '4w': '4 W', '3m': '3 M', '1y': '1 J', all: 'Alles' };
let CUR: { get: (p: SheetPeriod) => DetailSrc | null; period: SheetPeriod; hidden: Set<string>; avg: boolean } | null = null;

/** Blatt öffnen; get(p) liefert den Verlauf für den Zeitraum p (Trends rechnen je Zeitraum, Scores filtern) */
export function openDetail(title: string, get: (p: SheetPeriod) => DetailSrc | null, period: SheetPeriod = '3m'): void {
  CUR = { get, period, hidden: new Set(), avg: false };
  openSheet(title, renderDetail);
}
export function renderDetail(): string {
  if (!CUR) return '';
  const c = CUR.get(CUR.period); if (!c) return `<div class="empty">${esc(t('trend.sheetEmpty'))}</div>`;
  const from = periodFrom(c.today, CUR.period, c.first);
  const main = c.series.find(s => !s.dashed) || c.series[0];
  const seg = `<div class="seg ts-period" role="tablist" data-ts-period>${SHEET_PERIODS.map(p => `<button role="tab" aria-selected="${p === CUR!.period}" class="${p === CUR!.period ? 'on' : ''}" data-act="ts-period" data-p="${p}">${PLBL[p]}</button>`).join('')}</div>`;
  const head = `<div class="spread ts-head"><span class="hero-num" style="color:${c.color || TONE[c.tone]}">${esc(c.value || '–')}${c.unit ? `<small class="xs muted"> ${esc(c.unit)}</small>` : ''}</span>${c.side || ''}</div>`;
  let pts = inWindow(c.pts || [], from, c.today);
  // 7-Tage-Schnitt nur bei (fast) täglichen Werten
  const daily = !!main && isDaily(pts, main.key) && !c.series.some(s => /7-Tage|avg7/.test(s.key + s.name));
  if (daily && CUR.avg) pts = withAvg7(pts, main.key);
  const series: TrendSeries[] = [...c.series.filter(s => !CUR!.hidden.has(s.key)), ...(daily && CUR.avg ? [{ key: main.key + '_avg7', name: 'Ø 7 Tage', color: 'var(--ink-2)', dashed: true }] : [])];
  const st = main ? sheetStats(c.pts || [], main.key, c.today, CUR.period, { fmt: c.fmt, unit: headOnlyUnit(c.unit) ? undefined : c.unit, first: c.first }) : null;
  const few = !!st && st.n < FEW_VALUES; const cells = st ? statCells(st) : [];
  const allN = main ? (c.pts || []).filter((p: any) => typeof p[main.key] === 'number').length : 0;
  const stat = (k: string, v: string) => `<div class="ts-stat"><b class="num">${esc(v)}</b><span class="xs muted">${esc(k)}</span></div>`;
  /* Auftrag 56: lange Werte („26 von 100“, „52 Schläge/min“) passen nicht in 4 Spalten → 2 Spalten statt Umbruch im Wert (A23) */
  const wide = cells.some(x => x[1].length > 7);
  // Auftrag 57 (7): nur Kennzahlen, die sich unterscheiden; Änderung nur, wenn kein eigener Satz dasselbe sagt (sonst „gleich wie davor“ neben „1 min langsamer“)
  const stats = st && st.n && !few ? `<div class="ts-stats${wide ? ' two' : ''}${cells.length < 4 ? ' n' + cells.length : ''}" data-ts-stats>${cells.map(([k, v]) => stat(k, v)).join('')}</div>${st.changeT && !changeConflicts(st.changeT, c.text) ? `<div class="small" data-ts-change>${esc(st.changeT)}</div>` : ''}` : '';
  const fmtF = c.fmt && VALUE_FMT[c.fmt] ? VALUE_FMT[c.fmt] : (v: number) => fmtValue(v, undefined, pts.map(p => p[main ? main.key : 'v']).filter((x: any) => typeof x === 'number'));
  const fewTxt = allN >= FEW_VALUES ? t('trend.sheetFew') : c.few || t('trend.sheetFew3');
  const chart = series.length && pts.length > 1 && !few ? lineChart(pts, series, { h: 280, w: sheetW(), smooth: true, fine: true, scrub: true, meaning: false, legend: false, invert: c.invert, min: c.min, max: c.max, minSpan: c.minSpan, floor: c.floor, fmt: fmtF, fmtDelta: c.fmt && DELTA_FMT[c.fmt] ? DELTA_FMT[c.fmt] : undefined, label: c.title, maxGapDays: 21,
    lines: c.lines, marks: (c.marks || []).filter(m => m.date >= from), shade: illnessShades(),
    bands: c.band ? [{ from: c.band.lo ?? -1e9, to: c.band.hi ?? 1e9, color: 'var(--good)', label: c.band.label }] : undefined }) : `<div class="empty" data-ts-few>${esc(fewTxt)}</div>`;
  // Linien ein/aus (mehrere Linien) und 7-Tage-Schnitt
  const chips = [...(c.series.length > 1 ? c.series.map(s => `<button class="chip ${CUR!.hidden.has(s.key) ? '' : 'on'}" aria-pressed="${!CUR!.hidden.has(s.key)}" data-act="ts-ser" data-key="${esc(s.key)}"><i class="dot" style="background:${s.color}"></i>${esc(s.name)}</button>`) : []),
    ...(daily ? [`<button class="chip ${CUR.avg ? 'on' : ''}" aria-pressed="${CUR.avg}" data-act="ts-avg">Ø 7 Tage</button>`] : [])];
  const MKL: Record<string, string> = { test: 'Test', race: 'Wettkampf', ill: 'krank', pause: 'Pause' };
  const kinds = [...new Set((c.marks || []).filter(m => m.date >= from).map(m => m.kind))];
  const legend = kinds.length ? `<div class="legend ts-marks xs muted">${kinds.map(k => `<span><i class="mk-dot mk-${k}"></i>${MKL[k]}</span>`).join('')}</div>` : '';
  const helps = c.helps.slice(0, 2);
  const meaning = !c.text && !helps.length ? '' : `<div class="ts-meaning" data-ts-meaning>${c.text ? `<p class="small">${esc(c.text)}</p>` : ''}${helps.length ? `<div class="lbl">${esc(t('trend.helps'))}</div><ul class="small ts-helps">${helps.map((h, i) => `<li${i ? '' : ' data-gain-top'}>${esc(h)}</li>`).join('')}</ul>` : ''}</div>`;
  const rows = c.rows ? `<div class="list">${c.rows.map(r => `<div class="li"><span class="grow small">${esc(r.label)}${r.date ? `<br><span class="muted xs">${esc(fmtDate(r.date))}</span>` : ''}</span><span class="v small num">${esc(r.value)}${r.badge === 'neu' ? ` <span class="pill good">${esc(t('trend.new'))}</span>` : r.badge === 'best' ? ' ★' : ''}</span></div>`).join('')}</div>` : '';
  const valFmt = (s: TrendSeries, v: number) => fmtF(v) + (c.unit && !(c.fmt && ['pct', 'h', 'time'].includes(c.fmt)) ? ' ' + c.unit : '');
  const list = pts.filter(p => c.series.some(s => typeof p[s.key] === 'number')).slice().reverse().slice(0, 200);
  const values = list.length ? more(t('trend.values', { n: list.length }), `<div class="list" data-ts-values>${list.map(p => `<div class="li"><span class="grow small">${esc(fmtDate(p.date))}</span><span class="v small num">${c.series.filter(s => typeof p[s.key] === 'number').map(s => (c.series.length > 1 ? esc(s.name) + ' ' : '') + esc(valFmt(s, p[s.key]))).join(' · ')}</span></div>`).join('')}</div>`) : '';
  const origin = c.origin ? `<div class="small muted" data-origin-more><b>${esc(c.origin)}.</b> ${esc(c.originMore || '')}</div>` : '';
  return `<div class="stack ts-sheet" data-trend-sheet="${esc(c.id)}" data-ts ${c.attr || ''}>${head}${seg}${stats}<div class="ts-chart">${chart}</div>${chips.length ? `<div class="chips ts-chips" role="group" aria-label="Linien">${chips.join('')}</div>` : ''}${legend}${meaning}${c.extra || ''}${rows}${values}${origin}</div>`;
}
on('ts-period', el => { if (!CUR) return; const p = el.dataset.p as SheetPeriod; if (SHEET_PERIODS.includes(p)) { CUR.period = p; refreshSheet(); } });
on('ts-ser', el => { if (!CUR) return; const k = el.dataset.key!; const c = CUR.get(CUR.period); const vis = c ? c.series.filter(s => !CUR!.hidden.has(s.key)).length : 0;
  if (CUR.hidden.has(k)) CUR.hidden.delete(k); else if (vis > 1) CUR.hidden.add(k); refreshSheet(); });
on('ts-avg', () => { if (!CUR) return; CUR.avg = !CUR.avg; refreshSheet(); });

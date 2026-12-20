/* Einfache SVG-Liniendiagramme mit Antippen für Einzelwerte. */
import { STATE } from './store';
import { chartSegments } from '../../shared/chartdata';
import { validDate } from '../../shared/load';
import { $, esc, de, daysBetween, addDays, fmtDate, dowShort, todayStr, smoothPath } from './util';
import { newLook } from './look';
import { meaningLine } from '../../shared/meaning';

export const CHARTS = {};
export let chartSeq = 0;
export function chartWidth() { const m = $('#app'); const w = m ? m.clientWidth - 32 - 30 : 320; return Math.max(260, Math.min(700, Math.round(w))); }
/** Schriftgrößen der Achsen- und Endbeschriftung in px (wie styles.css bzw. ds.css) */
function textPx(neu) { const root = typeof document !== 'undefined' ? parseFloat(getComputedStyle(document.documentElement).fontSize) || 17 : 17; return neu ? { tick: 12, end: 13 } : { tick: Math.min(root * 0.6471, 22), end: Math.min(root * 0.7059, 24) }; }
export function niceStep(range, target) {
  const raw = range / Math.max(1, target); const mag = Math.pow(10, Math.floor(Math.log10(raw))); const f = raw / mag;
  return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * mag;
}
/** Schritt der Achsenbeschriftung: der nächste runde Schritt mit höchstens max Werten zwischen lo und hi */
export function axisTick(lo, hi, step, max = 3) {
  let st = step;
  for (let k = 0; k < 12 && Math.floor(hi / st + 1e-9) - Math.ceil(lo / st - 1e-9) + 1 > max; k++) { const mag = Math.pow(10, Math.floor(Math.log10(st))); const f = st / mag; st = (f < 2 ? 2 : f < 5 ? 5 : 10) * mag; }
  return st;
}
export function fmtTick(v, step) { const dec = step < 1 ? (step < 0.1 ? 2 : 1) : 0; return de(v, dec); }
export function lineChart(pts, series, o) {
  o = o || {};
  // Auftrag 53/54: aktueller Wert immer beschriftet (Auftrag 54: in beiden Ansichten, gleiche Regeln für alle Diagramme)
  if (o.endLabel === false) o = { ...o, endLabel: true };
  pts = (pts || []).filter(p => p && validDate(p.date)).slice().sort((a, b) => a.date.localeCompare(b.date));
  const vals = [];
  series.forEach(s => pts.forEach(p => { if (typeof p[s.key] === 'number' && Number.isFinite(p[s.key])) vals.push(p[s.key]); }));
  if (pts.length < 2 || !vals.length) return `<div class="empty">${o.empty || 'Noch nicht genug Datenpunkte für einen Verlauf.'}</div>`;
  (o.lines || []).forEach(l => vals.push(l.v));
  const id = 'c' + (++chartSeq);
  const W = o.w || chartWidth(), H = o.h || 170, T = 12, B = 24; let R = o.endLabel === false ? 10 : 40;
  let lo = o.min != null ? o.min : Math.min(...vals), hi = o.max != null ? o.max : Math.max(...vals);
  // Auftrag 29: ein einzelner großer Wert (z. B. 19.999 m) bekam Achsen in 0,5er-Schritten (19997,5 …), die links herausragten
  if (lo === hi) { const pad = Math.max(1, Math.abs(lo) * 0.05); lo -= pad; hi += pad; }
  // Auftrag 53 (neues Design): Skala nicht übertreiben – kleine Änderungen sehen klein aus (Spanne mindestens minSpan, Standard 15 % des Werts)
  const NEW = newLook();
  if (o.min == null && o.max == null) { const want = o.minSpan != null ? o.minSpan : Math.max(1, Math.abs((lo + hi) / 2) * 0.15); if (hi - lo < want) { const m = (lo + hi) / 2; lo = m - want / 2; hi = m + want / 2; if (o.floor != null && lo < o.floor) { hi += o.floor - lo; lo = o.floor; } } }
  const step = niceStep(hi - lo, 3);
  if (o.min == null) lo = Math.floor((lo - (hi - lo) * 0.06) / step) * step;
  if (o.max == null) hi = Math.ceil((hi + (hi - lo) * 0.06) / step) * step;
  // Auftrag 54 (6): höchstens 3 Achsenwerte – nach dem Runden der Grenzen konnten es 7 werden (Score 10 … 40)
  const tick = axisTick(lo, hi, step);
  const n = pts.length;
  const span = Math.max(1, daysBetween(pts[0].date, pts[n - 1].date));
  const di = pts.map(p => daysBetween(pts[0].date, p.date));
  const xd = d => L + (d / span) * (W - L - R);
  const x = i => xd(di[i]);
  const y = v => { const r = (v - lo) / (hi - lo); return o.invert ? T + r * (H - T - B) : H - B - r * (H - T - B); };
  const fmt = o.fmt || (v => fmtTick(v, step));
  // linker Rand so breit wie die längste Achsenbeschriftung (große Zahlen ragten sonst heraus)
  let widest = 0; for (let t = Math.ceil(lo / tick) * tick; t <= hi + 1e-9; t += tick) widest = Math.max(widest, String(fmt(t)).length);
  // Auftrag 54 (A2): Ränder aus der echten Schriftgröße (große Schrift in den iPhone-Einstellungen) – vorher fest 6,6 px je Zeichen und 40 px rechts
  const px = textPx(NEW);
  const L = Math.max(36, Math.ceil(widest * px.tick * 0.6) + 10);
  if (o.endLabel !== false) { let endW = 0; series.forEach((ser, si) => { if (ser.dashed || si >= 3) return; const last = pts.filter(p => typeof p[ser.key] === 'number' && Number.isFinite(p[ser.key])).at(-1); if (last) endW = Math.max(endW, String((ser.fmt || fmt)(last[ser.key])).length); }); R = Math.max(R, Math.ceil(endW * px.end * 0.62) + 12); }
  let s = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(o.label || 'Verlauf')}">`;
  (o.shade || []).forEach(r => {
    const a = daysBetween(pts[0].date, r.from) - 0.5, b2 = daysBetween(pts[0].date, r.to) + 0.5;
    if (b2 < 0 || a > span) return;
    const x1 = xd(Math.max(0, a)), x2 = xd(Math.min(span, b2));
    s += `<rect x="${x1}" y="${T}" width="${Math.max(2, x2 - x1)}" height="${H - T - B}" style="fill:var(--bad);opacity:.09"/>`;
  });
  (o.bands || []).forEach(b => {
    const a = y(Math.min(Math.max(b.from, lo), hi)), c = y(Math.min(Math.max(b.to, lo), hi));
    s += `<rect x="${L}" y="${Math.min(a, c)}" width="${W - L - R}" height="${Math.abs(c - a)}" style="fill:${b.color};opacity:.10"/>`;
    // Auftrag 54 (4): Bereich benannt („gut“, „normal“), klein oben links in der Fläche
    if (b.label && Math.abs(c - a) >= 12) s += `<text class="band-l" x="${L + 4}" y="${Math.min(a, c) + 11}" style="fill:${b.color}">${esc(b.label)}</text>`;
  });
  for (let t = Math.ceil(lo / tick) * tick; t <= hi + 1e-9; t += tick) {
    s += `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}" style="stroke:var(--line);stroke-width:${o.fine ? '.6' : '1'}${NEW || o.fine ? ';opacity:.6' : ''}"/>`;
    s += `<text x="${L - 6}" y="${y(t) + 4}" text-anchor="end">${esc(fmt(t))}</text>`;
  }
  (o.lines || []).forEach(l => {
    s += `<line x1="${L}" x2="${W - R}" y1="${y(l.v)}" y2="${y(l.v)}" style="stroke:${l.color || 'var(--ink-2)'};stroke-width:1.5;stroke-dasharray:5 4"/>`;
    s += `<text x="${W - R - 2}" y="${y(l.v) - 5}" text-anchor="end" style="fill:${l.color || 'var(--ink-2)'}">${esc(l.label)}</text>`;
  });
  series.forEach((ser, si) => {
    const segments = chartSegments(pts, ser.key, o.maxGapDays ?? 7).map(indices => indices.map(i => [x(i), y(pts[i][ser.key]), pts[i][ser.key]]));
    const c = segments.flat();
    if (!c.length) return;
    segments.forEach(segment => {
    const c = segment;
    if (c.length === 1) s += `<circle cx="${c[0][0].toFixed(1)}" cy="${c[0][1].toFixed(1)}" r="2.6" style="fill:${ser.color}"/>`;
    const poly = c.map(q => q[0].toFixed(1) + ',' + q[1].toFixed(1)).join(' ');
    if (ser.area && c.length > 1) {
      const base = o.invert ? T : H - B;
      s += `<polygon points="${c[0][0].toFixed(1)},${base} ${poly} ${c[c.length - 1][0].toFixed(1)},${base}" style="fill:${ser.color};opacity:.12"/>`;
    }
    if (c.length > 1 && (NEW || o.smooth) && !ser.dashed) s += `<path d="${smoothPath(c)}" style="fill:none;stroke:${ser.color};stroke-width:2.4;stroke-linejoin:round;stroke-linecap:round"/>`;
    else if (c.length > 1 && ser.dashed && o.smooth) s += `<path d="${smoothPath(c)}" style="fill:none;stroke:${ser.color};stroke-width:1.8;stroke-linejoin:round;stroke-linecap:round;stroke-dasharray:5 4"/>`;
    else if (c.length > 1) s += `<polyline points="${poly}" style="fill:none;stroke:${ser.color};stroke-width:${ser.dashed ? 1.6 : 2.4};stroke-linejoin:round;stroke-linecap:round${ser.dashed ? ';stroke-dasharray:5 4' : ''}"/>`;
    });
    if (!ser.dashed) {
      if (n <= (NEW ? 12 : 45)) c.slice(0, -1).forEach(q => { s += `<circle cx="${q[0].toFixed(1)}" cy="${q[1].toFixed(1)}" r="2.6" style="fill:${ser.color}"/>`; });
      const e = c[c.length - 1];
      s += `<circle cx="${e[0].toFixed(1)}" cy="${e[1].toFixed(1)}" r="4.6" style="fill:${ser.color};stroke:var(--surface);stroke-width:2"/>`;
      if (o.endLabel !== false && si < 3) s += `<text class="end-l" x="${(e[0] + 8).toFixed(1)}" y="${(e[1] + 4).toFixed(1)}" style="fill:${ser.color}">${esc((ser.fmt || fmt)(e[2]))}</text>`;
    }
  });
  const want = NEW ? 2 : Math.min(span + 1, W < 400 ? 4 : 6); // neues Design: Datum am Anfang und am Ende
  const ds = [...new Set(Array.from({ length: want }, (_, k) => Math.round(k * span / Math.max(1, want - 1))))];
  ds.forEach(d => {
    const anchor = d === 0 ? 'start' : (d === span ? 'end' : 'middle');
    s += `<text x="${xd(d)}" y="${H - 6}" text-anchor="${anchor}">${fmtDate(addDays(pts[0].date, d))}</text>`;
  });
  s += `<line class="cursor" x1="0" x2="0" y1="${T}" y2="${H - B}" style="stroke:var(--ink-2);stroke-width:1;opacity:0"/>`;
  s += `<rect x="${L}" y="${T}" width="${W - L - R}" height="${H - T - B}" style="fill:transparent" data-chart-hit="${id}"${o.scrub ? ' data-chart-scrub' : ''}/>`;
  // Auftrag 56 (2): Markierungen (Test, Wettkampf, krank, Pause) klein am unteren Rand, antippbar
  const MK = { test: 'var(--accent)', race: 'var(--good)', ill: 'var(--bad)', pause: 'var(--ink-3, var(--ink-2))' };
  const marks = (o.marks || []).filter(m => m && m.date >= pts[0].date && m.date <= pts[n - 1].date);
  marks.forEach((m, k) => { const mx = xd(daysBetween(pts[0].date, m.date)); const my = H - B - 7; s += `<g class="mk mk-${m.kind}" data-chart-mark="${id}:${k}"><circle cx="${mx.toFixed(1)}" cy="${my}" r="12" style="fill:transparent"/><circle cx="${mx.toFixed(1)}" cy="${my}" r="${m.kind === 'pause' ? 3 : 4}" style="fill:${MK[m.kind] || 'var(--ink-2)'};stroke:var(--surface);stroke-width:1.5"/></g>`; });
  s += '</svg>';
  CHARTS[id] = { pts, series, fmt, x, W, L, R, n, span, di, marks };
  const legend = o.legend ? `<div class="legend">${series.map(se => `<span><i class="${se.dashed ? 'dash' : ''}" style="--c:${se.color}"></i>${esc(se.name)}</span>`).join('')}${(o.legendExtra || '')}</div>` : '';
  const mean = NEW && o.meaning !== false ? meaningLine(pts, series[0], o) : '';
  return `<div class="chart" data-chart="${id}">${mean ? `<div class="meaning" data-chart-meaning>${esc(mean)}</div>` : ''}${legend}${s}<div class="readout" id="ro-${id}" aria-live="polite"></div></div>`;
}
export function chartTap(e) {
  const mk = e.target && e.target.closest ? e.target.closest('[data-chart-mark]') : null;
  if (mk) { const [cid, k] = mk.getAttribute('data-chart-mark').split(':'); const C = CHARTS[cid]; const m = C && C.marks && C.marks[+k]; const ro = document.getElementById('ro-' + cid); if (m && ro) ro.innerHTML = `<b>${dowShort(m.date)} ${fmtDate(m.date)}</b> · ${esc(m.label)}`; return true; }
  const hit = e.target && e.target.closest ? e.target.closest('[data-chart-hit]') : null; if (!hit) return false;
  const id = hit.getAttribute('data-chart-hit'); const C = CHARTS[id]; if (!C) return true;
  const svg = hit.ownerSVGElement; const r = svg.getBoundingClientRect();
  const px = (e.clientX - r.left) / r.width * C.W;
  const d = (px - C.L) / (C.W - C.L - C.R) * C.span;
  let i = 0; C.di.forEach((v, k) => { if (Math.abs(v - d) < Math.abs(C.di[i] - d)) i = k; });
  const p = C.pts[i];
  const cur = svg.querySelector('.cursor'); cur.setAttribute('x1', C.x(i)); cur.setAttribute('x2', C.x(i)); cur.style.opacity = '.6';
  const parts = C.series.filter(se => p[se.key] != null).map(se => `${esc(se.name)} <b>${esc((se.fmt || C.fmt)(p[se.key]))}</b>`);
  const ro = document.getElementById('ro-' + id);
  if (ro) ro.innerHTML = `<b>${dowShort(p.date)} ${fmtDate(p.date)}</b> · ${parts.join(' · ') || 'kein Wert'}${p.note ? ' · ' + esc(p.note) : ''}`;
  return true;
}
export function illnessShades() { return STATE.illnessPeriods.filter(p => p.start).map(p => ({ from: p.start, to: p.end || todayStr() })); }

/* Auftrag 55: die Zeile über jedem Diagramm steht jetzt in shared/meaning.ts (ohne Browser testbar) */
export { meaningLine } from '../../shared/meaning';
/* Auftrag 53 (neues Design): kleiner Verlauf statt der Mini-Linie ohne Achse – gleicher Aufbau wie alle Diagramme
   (Achse mit Zahlen, Datum am Anfang und Ende, aktueller Wert beschriftet, Antippen zeigt Datum und Wert, Bedeutungs-Zeile). */
export function trendChart(pts: { date: string; v: number | null }[], o: { name: string; color?: string; band?: { from: number; to: number } | null; min?: number; max?: number; minSpan?: number; floor?: number; better?: 'up' | 'down'; fmt?: (v: number) => string; invert?: boolean } ): string {
  const p = (pts || []).filter(x => x && x.v != null).map(x => ({ date: x.date, v: x.v }));
  return lineChart(p, [{ key: 'v', name: o.name, color: o.color || 'var(--accent)', fmt: o.fmt }], { h: 120, invert: o.invert, minSpan: o.minSpan, floor: o.floor, min: o.min, max: o.max, better: o.better,
    bands: o.band ? [{ from: o.band.from, to: o.band.to, color: 'var(--good)' }] : [], label: o.name, maxGapDays: 60 });
}

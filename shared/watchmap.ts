/* Auftrag 50, Punkt 2: Uhrdaten in den Ablauf – der Plan ist die Vorlage, die Uhr der Beleg.
   Vorher wurden nur die harten Wiederholungen der Reihe nach den Runden zugeordnet (alignRows): 50 + 25 + 25 m mit kurzen Pausen waren drei
   „zusätzliche“ Stücke statt einer 100-m-Wiederholung, Einschwimmen und Technik blieben leer. Jetzt:
   - Stücke der Uhr (Runden; Pausen-Runden trennen) werden auf den ganzen geplanten Ablauf gelegt: Einschwimmen → Technik → Hauptteil →
     Ausschwimmen bzw. Aufwärmen → Hauptteil → Ausklang. Gleiche Kosten wie die Zuordnung nach Inhalt (Strecke bzw. Dauer, Lage).
   - Kurze Pausen (unter etwa 30 s oder unter der geplanten Pause) gehören zur geplanten Wiederholung: 50 + 25 + 25 = 100 m „mit kurzer Pause“.
   - Die Reihenfolge der Sätze im Hauptteil darf anders sein.
   - Was die Uhr nicht sieht (Beine mit Brett, Technikübungen), gilt ohne Stück als „wie geplant“.
   - Gesamtstrecke (bzw. -dauer) innerhalb ±10 % des Plans: die Einheit gilt als wie geplant gemacht.
   Gespeichert wird in den vorhandenen Feldern (metrics.intervals mit ti, metrics.sections) mit Quelle „watchmap“ und st.watchMap (Vorschau,
   Rückgängig). Eigene Einträge werden nie überschrieben. Hinter dem Schalter watchMapOn (Server-Einstellung): aus = alles wie vorher. */
import { plannedIntervals, detectedSegments, secToPace, strokeLabel, lageOf, legacyDrill, type IvRow, type IvThresholds, type IvTarget } from './intervals';
import type { SecRow } from './sections';
import { testGuide } from './testguide';
import { checkField } from './validate';
import { mmss as mmssI } from './i18n'; // Auftrag 54: eine Stelle für Minuten:Sekunden

export type WmSport = 'swim' | 'run' | 'bike';
export interface WmPiece { k: number; m: number | null; sec: number; rest: number; stroke: string | null; spl: number | null; hr: number | null; maxHr: number | null; restHr: number | null; power: number | null; speed: number | null; cad: number | null }
export interface WmItem { part: 'warm' | 'tech' | 'main' | 'cool'; set: number; rep: number; size: number | null; unit: 'm' | 'sec'; stroke: string | null; restSec: number | null; unseen: boolean; ti: number | null; label: string }
export interface WmMatch { item: WmItem; pieces: WmPiece[] }
export interface WatchMap {
  sport: WmSport; matches: WmMatch[]; extra: WmPiece[];
  /** Gesamt der Uhr und des Plans (Meter beim Schwimmen bzw. nach Strecke, sonst Sekunden) */ done: number; planned: number; unit: 'm' | 'sec';
  /** innerhalb ±10 % des Plans */ within10: boolean;
  rows: IvRow[]; sections: SecRow[];
  /** Vorschau „So habe ich deine Uhrdaten zugeordnet“: je Teil des Ablaufs eine Zeile */ lines: { label: string; soll: string; ist: string; note: string }[];
}
export type WmResult = { ok: true; map: WatchMap; reason?: undefined } | { ok: false; reason: string; map?: undefined };

const num = (v: any): number | null => { if (v == null || v === '') return null; const n = typeof v === 'number' ? v : parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) ? n : null; };
const PART_LABEL: Record<WmSport, Record<string, string>> = {
  swim: { warm: 'Einschwimmen', tech: 'Technik', main: 'Hauptteil', cool: 'Ausschwimmen' },
  run: { warm: 'Aufwärmen', tech: 'Technik', main: 'Hauptteil', cool: 'Ausklang' },
  bike: { warm: 'Aufwärmen', tech: 'Technik', main: 'Hauptteil', cool: 'Ausklang' }
};
/** kurze Pause innerhalb einer Wiederholung: unter 30 s oder unter der geplanten Pause */
export const SHORT_PAUSE = 30;

/* ---------- Stücke der Uhr ---------- */
export function watchPieces(act: any, sport: WmSport): { pieces: WmPiece[]; reason?: string } {
  const d = detectedSegments(act);
  // Laufen/Rad mit automatischen Runden (je km): die aus dem Verlauf erkannten Abschnitte; Schwimmen nur mit Runden der Uhr
  if (!d.segs.length || (d.from !== 'watch' && d.from !== 'laps' && d.from !== 'icu' && !(d.from === 'stream' && sport !== 'swim'))) return { pieces: [], reason: 'keine Runden der Uhr' };
  const pieces: WmPiece[] = [];
  let pausesSeen = false;
  d.segs.forEach((s: any, k) => {
    const rest = s.kind === 'rest' || (sport === 'swim' && !(num(s.m) || 0));
    if (rest) { pausesSeen = true; const p = pieces[pieces.length - 1]; if (p) { p.rest += Math.round(s.sec || 0); const h = num(s.endHr) ?? num(s.avgHr); if (h != null) p.restHr = p.restHr == null ? h : Math.min(p.restHr, h); } return; }
    pieces.push({ k, m: num(s.m), sec: Math.round(s.sec || 0), rest: 0, stroke: s.stroke || null, spl: num(s.spl), hr: num(s.avgHr), maxHr: num(s.maxHr), restHr: null, power: num(s.power), speed: num(s.speed), cad: num(s.cad) });
  });
  if (!pausesSeen) return { pieces, reason: 'keine Pausen in der Aufzeichnung' };
  return { pieces };
}

/* ---------- geplanter Ablauf als Liste ---------- */
export function planItems(planned: any, thr: IvThresholds, sport: WmSport): { items: WmItem[]; targets: IvTarget[] } {
  const spec = planned && planned.spec; const steps: any[] = (spec && spec.steps) || [];
  const targets = plannedIntervals(planned, thr);
  const items: WmItem[] = [];
  steps.forEach((s, si) => {
    const own = targets.filter(t => t.set === si);
    const swim = sport === 'swim';
    const unseen = swim && (s.mode === 'kick' || s.mode === 'drill');
    const stroke = swim && s.mode && s.mode !== 'easy' ? (s.mode === 'pull' ? 'crawl' : s.mode === 'mixed' ? 'im' : s.mode) : null;
    if (own.length) {
      own.forEach(t => items.push({ part: 'main', set: si, rep: t.rep, size: swim || t.m ? t.m : t.sec, unit: swim || (t.m && !t.sec) ? 'm' : 'sec', stroke: swim ? (t.drill === 'kick' || t.stroke === 'kick' ? 'kick' : t.drill === 'tech' || t.stroke === 'drill' ? 'drill' : stroke) : null, restSec: t.restSec, unseen, ti: t.i, label: t.label }));
      return;
    }
    const part: WmItem['part'] = s.part === 'warm' ? 'warm' : s.part === 'cool' ? 'cool' : swim ? 'tech' : 'main';
    const reps = Math.max(1, s.reps || 1);
    const size = swim ? s.m || null : s.m && !s.min ? s.m : s.min ? Math.round(s.min * 60) : null;
    const unit: 'm' | 'sec' = swim || (s.m && !s.min) ? 'm' : 'sec';
    for (let r = 0; r < reps; r++) items.push({ part, set: si, rep: r, size, unit, stroke, restSec: swim ? (r < reps - 1 ? s.restSec || null : null) : r < reps - 1 ? Math.round((s.restMin || 0) * 60) || null : null, unseen, ti: null, label: swim ? `${s.m} m` : '' });
  });
  return { items, targets };
}

/* ---------- Zuordnung ---------- */
const sizeOfPiece = (p: WmPiece, unit: 'm' | 'sec') => (unit === 'm' ? num(p.m) : p.sec || null);
function mainStroke(ps: WmPiece[]): string | null {
  const n = new Map<string, number>(); ps.forEach(p => { if (p.stroke) n.set(p.stroke, (n.get(p.stroke) || 0) + (num(p.m) || 1)); });
  let best: string | null = null, c = 0; n.forEach((v, k) => { if (v > c) { best = k; c = v; } }); return best;
}
function matchCost(it: WmItem, ps: WmPiece[]): number {
  // innere Pausen müssen kurz sein
  const lim = Math.max(SHORT_PAUSE, it.restSec || 0);
  for (let i = 0; i < ps.length - 1; i++) if (ps[i].rest > lim) return Infinity;
  const got = ps.reduce((a, p) => a + (sizeOfPiece(p, it.unit) || 0), 0);
  let c = it.size && got ? Math.min(1.5, Math.abs(Math.log(got / it.size))) : 0.4;
  const st = mainStroke(ps);
  if (st && it.stroke && it.stroke !== 'im' && st !== it.stroke && !(it.unseen && st === 'drill')) c += 0.6;
  return c + 0.04 * (ps.length - 1);
}
const SKIP_PIECE = 0.6;
// Einschwimmen/Aufwärmen und Ausklang macht man fast immer; gekürzt wird eher der Hauptteil (bei Gleichstand also eher dort „fehlt“)
const skipItem = (it: WmItem) => (it.unseen ? 0.35 : it.part === 'main' ? 0.8 : 0.9);
const maxRun = (it: WmItem) => (it.part === 'main' ? 4 : 6);
/** beste Zuordnung in Reihenfolge (jedes Soll 0 oder mehrere aufeinanderfolgende Stücke, jedes Stück höchstens einmal) */
function alignSeq(items: WmItem[], pieces: WmPiece[]): { cost: number; take: number[][] } {
  const n = items.length, m = pieces.length;
  const D: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(Infinity));
  const P: [number, number][][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(null));
  D[0][0] = 0;
  for (let j = 1; j <= m; j++) { D[0][j] = j * SKIP_PIECE; P[0][j] = [0, j - 1]; }
  for (let i = 1; i <= n; i++) {
    const it = items[i - 1];
    for (let j = 0; j <= m; j++) {
      let best = D[i - 1][j] + skipItem(it), from: [number, number] = [i - 1, j];
      if (j > 0 && D[i][j - 1] + SKIP_PIECE < best) { best = D[i][j - 1] + SKIP_PIECE; from = [i, j - 1]; }
      for (let L = 1; L <= Math.min(maxRun(it), j); L++) {
        const c = D[i - 1][j - L] + matchCost(it, pieces.slice(j - L, j));
        if (c < best) { best = c; from = [i - 1, j - L]; }
      }
      D[i][j] = best; P[i][j] = from;
    }
  }
  const take: number[][] = items.map(() => []);
  let i = n, j = m;
  while (i > 0 || j > 0) {
    const [pi, pj] = P[i][j];
    if (pi === i - 1 && pj < j) for (let k = pj; k < j; k++) take[i - 1].push(k);
    i = pi; j = pj;
  }
  return { cost: D[n][m], take };
}
/** Reihenfolge der Hauptteil-Sätze darf anders sein: alle Reihenfolgen der Sätze (bis 6) probieren, die geplante gewinnt bei Gleichstand */
function bestOrder(items: WmItem[], pieces: WmPiece[]): { order: WmItem[]; take: number[][] } {
  const groups: WmItem[][] = []; const shape: (WmItem | number)[] = [];
  items.forEach(it => {
    if (it.part !== 'main') { shape.push(it); return; }
    const g = groups.length ? groups[groups.length - 1] : null;
    if (g && g[0].set === it.set && shape[shape.length - 1] === groups.length - 1) { g.push(it); return; }
    groups.push([it]); shape.push(groups.length - 1);
  });
  const build = (perm: number[]) => shape.flatMap(x => (typeof x === 'number' ? groups[perm[x]] : [x]));
  const id = groups.map((_, k) => k);
  let best = { order: items, ...alignSeq(items, pieces) };
  if (groups.length < 2 || groups.length > 6) return { order: best.order, take: best.take };
  const perms = (a: number[]): number[][] => (a.length <= 1 ? [a] : a.flatMap((x, k) => perms([...a.slice(0, k), ...a.slice(k + 1)]).map(p => [x, ...p])));
  for (const p of perms(id)) {
    if (p.every((x, k) => x === k)) continue;
    const order = build(p); const r = alignSeq(order, pieces);
    if (r.cost + 0.05 < best.cost) best = { order, ...r };
  }
  return { order: best.order, take: best.take };
}

/* ---------- Ergebnis ---------- */
const wavg = (ps: WmPiece[], k: keyof WmPiece) => { const v = ps.filter(p => num(p[k]) != null && p.sec > 0); const w = v.reduce((a, p) => a + p.sec, 0); return w ? Math.round(v.reduce((a, p) => a + (num(p[k]) as number) * p.sec, 0) / w * 10) / 10 : null; };
function rowOf(it: WmItem, ps: WmPiece[], sport: WmSport, last: boolean): IvRow {
  const m = ps.reduce((a, p) => a + (num(p.m) || 0), 0) || null;
  const sec = ps.reduce((a, p) => a + p.sec, 0) || null;
  const inPause = ps.slice(0, -1).reduce((a, p) => a + p.rest, 0);
  const r: any = { ti: it.ti, set: it.set, m, sec };
  const hr = wavg(ps, 'hr'); if (hr != null) r.hr = Math.round(hr);
  const mx = Math.max(...ps.map(p => num(p.maxHr) || 0)); if (mx > 0) r.maxHr = mx;
  if (sport === 'swim') {
    if (m && sec) r.pace100 = secToPace(sec / (m / 100));
    const spl = wavg(ps, 'spl'); if (spl != null) r.spl = spl;
    // Auftrag 50: Lage von der Uhr, Übung aus dem Plan (Beine/Technik sieht die Uhr nicht); „drill“ der Uhr = Kraul-Technik
    const st = mainStroke(ps); const d = it.stroke === 'kick' ? 'kick' : it.stroke === 'drill' ? 'tech' : legacyDrill(st);
    if (st || d) { r.stroke = lageOf(st) || 'crawl'; if (d) r.drill = d; }
  } else {
    if (sport === 'run' && m && sec) r.pace = secToPace(sec / (m / 1000));
    const pw = wavg(ps, 'power'); if (pw != null) r.power = Math.round(pw);
    if (sport === 'bike') { const sp = wavg(ps, 'speed'); if (sp != null) r.speed = Math.round(sp * 36) / 10; }
    const cad = wavg(ps, 'cad'); if (cad != null) r.cad = Math.round(cad);
  }
  const rest = ps[ps.length - 1].rest; if (rest > 0 && !last) { r.restSec = rest; if (ps[ps.length - 1].restHr != null) r.restHr = ps[ps.length - 1].restHr; }
  if (ps.length > 1) { r.parts = ps.map(p => (sport === 'swim' ? num(p.m) : p.sec)); r.inPause = inPause; }
  return r;
}
const sizeTxt = (v: number | null, unit: 'm' | 'sec') => (v == null ? '' : unit === 'm' ? `${Math.round(v)} m` : v % 60 ? `${mmssI(v)} min` : `${v / 60} min`);

/** Uhrdaten auf den geplanten Ablauf legen. manual: Knopf „Uhrdaten neu zuordnen“ (auch ohne Lage je Bahn; Vorschau zeigt, was passiert). */
export function mapWatch(planned: any, act: any, thr: IvThresholds = {}, opts: { manual?: boolean; test?: boolean } = {}): WmResult {
  const sport = (planned && planned.sport) as WmSport;
  if (!act || !planned || !['swim', 'run', 'bike'].includes(sport) || act.sport !== sport) return { ok: false, reason: 'keine passende Aufzeichnung' };
  const { items, targets } = planItems(planned, thr, sport);
  if (!targets.length || items.length < 2) return { ok: false, reason: 'kein Ablauf mit Wiederholungen geplant' };
  const { pieces, reason } = watchPieces(act, sport);
  // Auftrag 50 (Vorschlag AA): ein Test hat oft keine Pausen (Runden-Taste bei Start und Ende) – Runden reichen
  if (reason && !(opts.test && pieces.length)) return { ok: false, reason };
  if (pieces.length < 2) return { ok: false, reason: 'zu wenige Runden' };
  // Datei ohne Züge bzw. Lage je Bahn: wie bisher übernehmen (nur der Knopf ordnet trotzdem zu, mit Vorschau)
  if (sport === 'swim' && !opts.manual && !opts.test && !(act.laps || []).some((l: any) => Array.isArray(l.lens) && l.lens.some((x: any) => x && (x[0] || x[1])))) return { ok: false, reason: 'keine Züge je Bahn in der Datei' };
  const { order, take } = bestOrder(items, pieces);
  const matches: WmMatch[] = order.map((it, k) => ({ item: it, pieces: take[k].map(j => pieces[j]) }));
  const used = new Set(take.flat());
  const extra = pieces.filter((_, j) => !used.has(j));
  const unit: 'm' | 'sec' = sport === 'swim' || items.every(i => i.unit === 'm') ? 'm' : 'sec';
  const done = pieces.reduce((a, p) => a + (sizeOfPiece(p, unit) || 0), 0);
  const plannedTotal = items.reduce((a, i) => a + (i.unit === unit ? i.size || 0 : 0), 0);
  const within10 = !!plannedTotal && Math.abs(done - plannedTotal) <= plannedTotal * 0.1;
  // Zeilen des Hauptteils in der geschwommenen bzw. gelaufenen Reihenfolge; zusätzliche Stücke an ihrer Stelle
  const lastPiece = pieces[pieces.length - 1];
  const timed: { at: number; row: IvRow }[] = [];
  matches.forEach(mt => {
    if (mt.item.ti == null) return;
    if (mt.pieces.length) timed.push({ at: mt.pieces[0].k, row: rowOf(mt.item, mt.pieces, sport, mt.pieces[mt.pieces.length - 1] === lastPiece) });
    else if (mt.item.unseen) timed.push({ at: Infinity, row: { ti: mt.item.ti, set: mt.item.set, plan: true, ...(sport === 'swim' ? { m: mt.item.size } : { sec: mt.item.size }) } as any });
  });
  const firstMain = Math.min(...matches.filter(x => x.item.part === 'main' && x.pieces.length).map(x => x.pieces[0].k));
  const lastMain = Math.max(...matches.filter(x => x.item.part === 'main' && x.pieces.length).map(x => x.pieces[x.pieces.length - 1].k));
  extra.forEach(p => { if (p.k > firstMain && p.k < lastMain) timed.push({ at: p.k, row: rowOf({ part: 'main', set: 1000 + p.k, rep: 0, size: null, unit, stroke: null, restSec: null, unseen: false, ti: null, label: '' }, [p], sport, p === lastPiece) }); });
  const rows = timed.sort((a, b) => a.at - b.at).map(x => x.row);
  // Abschnitte: Einschwimmen/Technik/Ausschwimmen bzw. Aufwärmen/Ausklang; Stücke vor bzw. nach dem Hauptteil ohne Soll gehören dazu
  const sections: SecRow[] = [];
  for (const part of ['warm', 'tech', 'cool'] as const) {
    const its = matches.filter(x => x.item.part === part); if (!its.length) continue;
    const ps = [...its.flatMap(x => x.pieces), ...(part === 'warm' ? extra.filter(p => p.k < firstMain) : part === 'cool' ? extra.filter(p => p.k > lastMain) : [])];
    if (!ps.length) {
      if (its.every(x => x.item.unseen)) sections.push(sport === 'swim' ? { part, plan: true, meters: String(its.reduce((a, x) => a + (x.item.size || 0), 0)) } : { part, plan: true, min: String(Math.round(its.reduce((a, x) => a + (x.item.size || 0), 0) / 60)) });
      continue;
    }
    const m = ps.reduce((a, p) => a + (num(p.m) || 0), 0), sec = ps.reduce((a, p) => a + p.sec, 0);
    const row: SecRow = sport === 'swim' ? { part, meters: String(m), min: String(Math.round(sec / 60)) } : { part, min: String(Math.round(sec / 60 * 10) / 10), ...(m ? { km: String(Math.round(m / 10) / 100) } : {}) };
    const hr = wavg(ps, 'hr'); if (hr != null) row.hr = String(Math.round(hr));
    if (sport === 'swim') { const st = mainStroke(ps); const d = part === 'tech' ? 'tech' : legacyDrill(st); if (st) row.stroke = lageOf(st) || 'crawl'; if (st && d) row.drill = d; }
    sections.push(row);
  }
  // Vorschau: je Teil eine Zeile (Soll → Uhr), zusammengefasste Stücke mit „mit kurzer Pause“
  const lines: WatchMap['lines'] = [];
  const pl = PART_LABEL[sport];
  const groups: WmMatch[][] = [];
  matches.forEach(mt => { const g = groups[groups.length - 1]; if (g && g[0].item.part === mt.item.part && g[0].item.set === mt.item.set) g.push(mt); else groups.push([mt]); });
  for (const g of groups) {
    const it = g[0].item; const n = g.length;
    const what = sport === 'swim' && it.stroke ? ` ${strokeLabel(it.stroke === 'kick' ? 'kick' : it.stroke) || ''}`.trimEnd() : '';
    const soll = `${n > 1 ? n + ' × ' : ''}${sizeTxt(it.size, it.unit)}${what}`;
    const got = g.map(mt => (mt.pieces.length ? (mt.pieces.length > 1 ? mt.pieces.map(p => sizeTxt(sizeOfPiece(p, it.unit), it.unit).replace(/ (m|min)$/, '')).join(' + ') + (it.unit === 'm' ? ' m' : ' min') : sizeTxt(sizeOfPiece(mt.pieces[0], it.unit), it.unit)) : mt.item.unseen ? 'wie geplant' : '–'));
    const merged = g.some(mt => mt.pieces.length > 1);
    const unseenOnly = g.every(mt => !mt.pieces.length && mt.item.unseen);
    lines.push({ label: pl[it.part], soll, ist: unseenOnly ? 'wie geplant' : got.join(' · '), note: unseenOnly ? 'sieht die Uhr nicht' : merged ? 'mit kurzer Pause' : '' });
  }
  if (extra.length) lines.push({ label: 'Zusätzlich', soll: '', ist: extra.map(p => sizeTxt(sizeOfPiece(p, unit), unit)).join(' · '), note: '' });
  return { ok: true, map: { sport, matches, extra, done, planned: plannedTotal, unit, within10, rows, sections, lines } };
}

/* ---------- Speichern und Rückgängig ---------- */
/** Eigene Einträge im Ablauf (von Hand bzw. „wie geplant“) – dann ordnet nur der Knopf neu zu, nie automatisch. */
export function ownAblauf(st: any): boolean {
  const src = (st && st.metricsSrc) || {}; const man = (st && st.metricsManual) || {};
  return src.intervals === 'manual' || src.intervals === 'plan' || src.sections === 'manual' || src.sections === 'plan' || !!man.intervals || !!man.sections;
}
const KEEP = ['intervals', 'sections'] as const;
/** Zuordnung in die Einheit schreiben; der vorige Stand bleibt für „Rückgängig“. pending: Vorschau „Passt / Anpassen“ steht noch aus. */
export function applyWatchMap(st0: any, map: WatchMap, activityId: string, now: number, pending = true): any {
  const st = { ...(st0 || {}), metrics: { ...((st0 && st0.metrics) || {}) }, metricsSrc: { ...((st0 && st0.metricsSrc) || {}) }, metricsManual: { ...((st0 && st0.metricsManual) || {}) } };
  const prev: any = { metrics: {}, metricsSrc: {}, metricsManual: {}, asPlanned: st0 ? st0.asPlanned ?? null : null };
  KEEP.forEach(k => { prev.metrics[k] = st.metrics[k] ?? null; prev.metricsSrc[k] = st.metricsSrc[k] ?? null; prev.metricsManual[k] = st.metricsManual[k] ?? null; });
  st.metrics.intervals = map.rows; st.metricsSrc.intervals = 'watchmap'; delete st.metricsManual.intervals;
  if (map.sections.length) { st.metrics.sections = map.sections; st.metricsSrc.sections = 'watchmap'; delete st.metricsManual.sections; }
  if (map.within10 && st.asPlanned == null) st.asPlanned = true;
  st.watchMap = { v: 1, activityId, at: now, pending, within10: map.within10, done: map.done, planned: map.planned, unit: map.unit, lines: map.lines, prev: st0 && st0.watchMap && st0.watchMap.prev && st0.watchMap.activityId === activityId ? st0.watchMap.prev : prev };
  return st;
}
/** „Passt“: Vorschau bestätigt */
export function confirmWatchMap(st: any): any { return st && st.watchMap ? { ...st, watchMap: { ...st.watchMap, pending: false } } : st; }
/** „Rückgängig“: voriger Stand des Ablaufs (eigene Einträge wieder da) */
export function undoWatchMap(st0: any): any {
  if (!st0 || !st0.watchMap || !st0.watchMap.prev) return st0;
  const p = st0.watchMap.prev;
  const st = { ...st0, metrics: { ...(st0.metrics || {}) }, metricsSrc: { ...(st0.metricsSrc || {}) }, metricsManual: { ...(st0.metricsManual || {}) } };
  KEEP.forEach(k => {
    if (p.metrics[k] == null) delete st.metrics[k]; else st.metrics[k] = p.metrics[k];
    if (p.metricsSrc[k] == null) delete st.metricsSrc[k]; else st.metricsSrc[k] = p.metricsSrc[k];
    if (p.metricsManual[k] == null) delete st.metricsManual[k]; else st.metricsManual[k] = p.metricsManual[k];
  });
  if (p.asPlanned == null) delete st.asPlanned; else st.asPlanned = p.asPlanned;
  st.watchMapOff = st0.watchMap.activityId; delete st.watchMap;
  return st;
}
/** Beim Einlesen (Server): nur neu verknüpfte Aufzeichnung, Schalter an, keine eigenen Einträge. Fehler: Einheit bleibt unverändert. */
export function autoWatchMap(planned: any, st: any, act: any, thr: IvThresholds, now: number, onError?: (e: unknown) => void): any {
  try {
    if (!st || !act || ownAblauf(st) || (st.watchMap && st.watchMap.activityId === act.id) || st.watchMapOff === act.id) return st;
    const r = mapWatch(planned, act, thr);
    return r.ok ? applyWatchMap(st, r.map, act.id, now, true) : st;
  } catch (e) { if (onError) onError(e); return st; }
}

/* ---------- Auftrag 50, Vorschlag AA: Test-Felder aus der Uhr ----------
   Dieselbe Zuordnung wie oben legt die Runden auf die Test-Teile (shared/testguide); je Ergebnis-Feld ein Wert aus den Stücken des Teils
   (Zeit der 400 m, Ø Zeit pro 25 m, Meter in 30 min, Ø Pace und Puls, Ø Watt …). Geprüft mit denselben Grenzen wie beim Eintippen
   (checkField); was die Datei nicht hergibt, bleibt leer. Gespeichert wird erst mit „Passt“ bzw. „Anpassen“, nie über eigene Werte. */
export interface TestFill { values: Record<string, string>; lines: { key: string; label: string; value: string }[] }
const clk = (sec: number) => { const r = Math.round(sec); return `${Math.floor(r / 60)}:${String(r % 60).padStart(2, '0')}`; };
const wsum = (ps: WmPiece[], k: 'hr' | 'power' | 'speed' | 'spl') => { let a = 0, w = 0; ps.forEach(p => { const v = num(p[k]); if (v != null && p.sec > 0) { a += v * p.sec; w += p.sec; } }); return w ? a / w : null; };
export function testFromWatch(planned: any, act: any, thr: IvThresholds = {}): { ok: true; fill: TestFill; reason?: undefined } | { ok: false; reason: string; fill?: undefined } {
  const g = testGuide(planned); if (!g) return { ok: false, reason: 'kein Test' };
  const r = mapWatch(planned, act, thr, { manual: true, test: true }); if (!r.ok) return { ok: false, reason: r.reason };
  const values: Record<string, string> = {}; const lines: TestFill['lines'] = [];
  for (const p of g.parts) {
    const ps = r.map.matches.filter(mt => mt.item.set === p.step).flatMap(mt => mt.pieces);
    if (!ps.length) continue;
    const m = ps.reduce((a, x) => a + (num(x.m) || 0), 0), sec = ps.reduce((a, x) => a + (x.sec || 0), 0);
    // fester Soll-Wert (z. B. 30 min, 400 m): die Stücke müssen ihn ungefähr treffen, sonst lieber leer lassen
    const items = r.map.matches.filter(mt => mt.item.set === p.step); const size = items.reduce((a, mt) => a + (mt.item.size || 0), 0); const unit = items[0] ? items[0].item.unit : 'm';
    const got = unit === 'm' ? m : sec;
    if (!p.open && size && got && Math.abs(got - size) > size * 0.2) continue;
    const v: Record<string, number | string | null> = {
      longestCrawl: Math.max(0, ...ps.filter(x => !x.stroke || x.stroke === 'crawl').map(x => num(x.m) || 0)) || null,
      crawl25: m && sec ? clk(sec / (m / 25)) : null,
      spl: wsum(ps, 'spl') != null ? Math.round(wsum(ps, 'spl')!) : null,
      breast200: sec ? clk(sec) : null, css400: sec ? clk(sec) : null, css200: sec ? clk(sec) : null,
      t30m: m || null,
      testPace: m && sec && g.sport === 'run' ? clk(sec / (m / 1000)) : null,
      testHr: (g.key === 'bike.2x8' ? wsum(ps.slice(-1), 'hr') : wsum(ps, 'hr')),
      // Auftrag 51 (AE): Rampentest – beste Minute aus dem Verlauf der Datei (beim Einlesen berechnet); ohne Verlauf bleibt das Feld leer
      testPower: g.key === 'bike.ramp' ? (num(act.best60W) || null) : wsum(ps, 'power'),
      testSpeed: wsum(ps, 'speed')
    };
    for (const f of p.fields) {
      const raw = v[f.key]; if (raw == null || raw === '' || raw === 0) continue;
      const val = typeof raw === 'number' ? String(f.key === 'testSpeed' ? Math.round(raw * 10) / 10 : Math.round(raw)).replace('.', ',') : raw;
      const c = checkField(g.sport, f.key, val); if (!c.ok || c.value === '') continue;
      values[f.key] = String(c.value);
      lines.push({ key: f.key, label: `Test ${p.letter} · ${f.label.replace(/[?:]\s*$/, '')}`, value: `${String(c.value).replace('.', ',')}${f.unit && f.unit !== 'bpm' ? (f.unit === '/km' ? '/km' : ' ' + f.unit) : ''}` });
    }
  }
  if (!lines.length) return { ok: false, reason: 'keine Werte für den Test in der Datei' };
  return { ok: true, fill: { values, lines } };
}
/** Werte des Tests übernehmen – nur leere Felder, als eigene Werte (bestätigt mit „Passt“); st.testWatch merkt sich die Herkunft */
export function applyTestFill(st0: any, fill: TestFill, activityId: string, now: number): any {
  const st = { ...(st0 || {}), metrics: { ...((st0 && st0.metrics) || {}) }, metricsSrc: { ...((st0 && st0.metricsSrc) || {}) }, metricsManual: { ...((st0 && st0.metricsManual) || {}) } };
  const keys: string[] = [];
  for (const [k, v] of Object.entries(fill.values)) { if (st.metrics[k] != null && st.metrics[k] !== '') continue; st.metrics[k] = v; st.metricsSrc[k] = 'manual'; if (st.metricsAuto) st.metricsManual[k] = true; keys.push(k); }
  st.testWatch = { activityId, at: now, keys };
  return st;
}

/* Auftrag 35/37: Abschnitte einer Einheit (Laufen, Rad, Schwimmen; Koppel = Rad + Lauf): Aufwärmen / Hauptteil / Ausklang
   (Schwimmen: Einschwimmen / Technik / Hauptserie / Ausschwimmen), je mit Dauer, Strecke, Ø Puls, max. Puls und Pace bzw. Watt/Tempo.
   Auftrag 37: angezeigt im „Ablauf“ (ablaufui.ts) zusammen mit den Sätzen; hier steht das Fenster für einen Abschnitt (Werte, bei Werten der Uhr
   die korrigierbare Grenze, Löschen). Gelöschte Abschnitte stehen als { part, off: true } in metrics.sections und lassen sich über
   „+ Abschnitt / Satz hinzufügen“ wieder anlegen. Gespeichert und geprüft wie alle Felder (shared/validate checkField); die Gesamtwerte zieht
   shared/sections applySections aus dem ganzen Ablauf nach. */
import { esc } from '../util';
import { on, onChange, srcBadge, tfData, tfHint, tfAsking, durHint, limData, type NumLim } from '../kit';
import { toast } from '../toast';
import { checkField, inputDisplay, timeSpecOf, sessionInputSpec } from '../../../shared/validate';
import { sectionsOf, applySections, setBounds, SEC_PARTS, SEC_FIELDS, partLabel, type SecRow, type SecPart } from '../../../shared/sections';
import { plannedPart, buildAblauf, type AbSec } from '../../../shared/ablauf';
import { plannedIntervals, lageOf, legacyDrill, lagenOrder, IM_HINT } from '../../../shared/intervals';
import { SEC_T, tripleSet, tripleResolve } from '../../../shared/triple';
import { poolOf, calcTag, conflictAsk, moreBox } from './intervalsui';
import { fieldsFor, readExtra, partNumLim } from '../../../shared/partfields';
import { HOST, tgOf, actOf, plannedIv, setSubKey, UIH, type Tg } from './ablaufstate';

const SRC: Record<string, string> = { manual: 'manual', watch: 'file', series: 'file', splits: 'file' };
const show = (sport: string, key: string, v: any) => (v == null || v === '' ? '' : key === 'pace' || key === 'pace100' ? String(v) : inputDisplay(sport, key, v));
const resOf = (tg: Tg, st: any) => sectionsOf(tg.planned || { sport: tg.sport }, st, actOf(st), HOST!.thresholds(), tg.sport);
const verdictPill = (v: { word: string; cls: string } | null) => (v ? `<span class="pill ${v.cls}">${esc(v.word)}</span>` : '');

/* Auftrag 39: Dauer eines Abschnitts wie eine Zeit („5:30“ = 5 min 30 s, „1230“ = 12:30), Pace wie überall */
const secTf = (k: string, sport?: string) => { if (k === 'min') return tfData('minShort', [6, 86400]); const ts = timeSpecOf(k); return ts ? tfData(ts.kind, ts.lim, k === 'pace100' ? 'pro 100 m' : 'pro km') : sport ? limData(secNum(sport, k)) : ''; };
/** Auftrag 51: Grenzen eines Zahlenfelds im Abschnitt – dieselben wie beim Lesen (Zusatzwert: readExtra, sonst checkField) */
function secNum(sport: string, k: string): NumLim | null {
  const pf = fieldsFor(sport, 'sec').find(x => x.sec === k);
  const extra = pf && !['dist', 'dur', 'pace', 'pace100', 'speed', 'hr', 'maxHr', 'power'].includes(pf.id);
  if (extra) return partNumLim(sport, pf!);
  const s = sessionInputSpec(sport, k); return s ? { min: s.min, max: s.max, int: s.int } : null;
}
export function secTitle(tg: Tg, p: SecPart): string { return partLabel(tg.sport, p); }
export function secSheet(tg: Tg, p: SecPart, attrs: string): string {
  if (!HOST || !['run', 'bike', 'swim'].includes(tg.sport)) return '';
  const st = HOST.rec(tg) || {}; const act = actOf(st);
  const ab = buildAblauf(plannedIv(tg), st, act, HOST.thresholds(), tg.sport, { done: !!st.completed, free: HOST.mode(tg) === 'free' });
  const item = ab.items.find(x => x.kind === 'sec' && x.part === p) as AbSec | undefined; if (!item) return '';
  const r = resOf(tg, st); const manual = r.source === 'manual' || r.source === 'plan';
  const row = manual ? r.rows.find(x => x.part === p) || null : null, au = !manual ? r.rows.find(x => x.part === p) || null : null;
  const pm = plannedPart(tg.planned, p);
  // Auftrag 48: gemeinsame Feldliste (shared/partfields): Strecke → Pace bzw. Tempo → Dauer, Puls; der Rest unter „Weitere Werte“
  const fields = (SEC_FIELDS as any)[tg.sport] as { key: keyof SecRow; label: string; unit?: string; pace?: boolean; more?: boolean; kind: string; total?: string; options?: [string, string][] }[];
  const one = (f: typeof fields[number]) => {
    const id = `sec-${p}-${String(f.key)}`;
    const own = row && !row.plan ? (row as any)[f.key] : row && row.plan ? (row as any)[f.key] : '';
    // Auftrag 50: Lage und Übung getrennt (alte Werte „Technikübung“/„Beine“ als Kraul + Übung), die selbst geschwommenen Lagen zuerst, „Lagen“ erklärt
    if (f.kind === 'select') { const sk = String(f.key); const ov = sk === 'stroke' ? lageOf(own) : sk === 'drill' ? (own || legacyDrill(row && row.stroke)) : own;
      const opts = sk === 'stroke' ? lagenOrder(HOST!.lagen ? HOST!.lagen() : null) : (f.options || []);
      return `<label class="fld" for="${id}"><span class="lab">${esc(f.label)}</span><select class="inp" id="${id}" data-ch="sec" data-p="${p}" data-f="${sk}" ${attrs} aria-label="${esc(item.label)}: ${esc(f.label)}"><option value="">–</option>${opts.map(([k, l]) => `<option value="${esc(k)}" ${String(ov ?? '') === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>${sk === 'stroke' && ov === 'im' ? `<p class="muted small wide" data-im-hint>${esc(IM_HINT)}</p>` : ''}`; }
    if (f.kind === 'text') return `<label class="fld wide" for="${id}"><span class="lab">${esc(f.label)}</span><input class="inp" id="${id}" data-ch="sec" data-p="${p}" data-f="${String(f.key)}" ${attrs} type="text" autocomplete="off" aria-label="${esc(item.label)}: ${esc(f.label)}" value="${esc(own ?? '')}"></label>`;
    const ph = au && (au as any)[f.key] != null ? show(tg.sport, String(f.key), (au as any)[f.key]) : f.key === 'min' && pm && tg.sport !== 'swim' ? String(pm) : f.key === 'meters' && pm && tg.sport === 'swim' ? String(pm) : f.pace ? (tg.sport === 'swim' ? '2:10' : '5:30') : '';
    return `<label class="fld" for="${id}"><span class="lab">${esc(f.label)}${f.unit ? ` <span class="muted">(${esc(f.unit)})</span>` : ''}${calcTag(row, String(f.key))}</span><input class="inp${calcTag(row, String(f.key)) ? ' calc' : ''}" id="${id}" data-ch="sec" data-p="${p}" data-f="${String(f.key)}" ${secTf(String(f.key), tg.sport)} ${attrs} type="text" inputmode="decimal" enterkeyhint="done" autocomplete="off" aria-label="${esc(item.label)}: ${esc(f.label)}" value="${esc(show(tg.sport, f.total && f.more ? f.total : String(f.key), own))}" placeholder="${esc(ph)}">${f.key === 'min' || f.pace ? tfHint(f.key === 'min' ? durHint(own) : '') : ''}</label>`;
  };
  const inputs = fields.filter(f => !f.more).map(one).join('');
  const moreHtml = moreBox('sec-more-' + p, fields.filter(f => f.more).map(one).join(''), fields.some(f => f.more && row && (row as any)[f.key] != null && (row as any)[f.key] !== ''));
  // Werte der Uhr: wo die Grenzen erkannt wurden, korrigierbar (Aufwärmen bis Minute X, Ausklang ab Minute Y)
  const auto = !manual && r.rows.length && r.source !== 'none';
  const bounds = auto && r.totalMin && r.source !== 'watch' && tg.sport !== 'swim' ? `<div class="xs muted" data-sec-bounds>${esc(`Erkannt aus ${r.source === 'splits' ? 'den km-Splits' : 'dem Pulsverlauf'}: Aufwärmen ${r.warmEnd ? `bis Minute ${Math.round(r.warmEnd)}` : 'keins'}, Ausklang ${r.coolStart != null ? `ab Minute ${Math.round(r.coolStart)}` : 'keiner'}.`)}</div>
    <div class="fgrid" data-sec-fix><label class="fld"><span class="lab">Aufwärmen bis Minute</span><input class="inp" id="sec-b-warm" type="text" inputmode="decimal" data-ch="sec-bound" data-b="warm" ${attrs} value="${r.corrected && r.warmEnd != null ? Math.round(r.warmEnd) : ''}" placeholder="${r.warmEnd != null ? Math.round(r.warmEnd) : ''}"></label><label class="fld"><span class="lab">Ausklang ab Minute</span><input class="inp" id="sec-b-cool" type="text" inputmode="decimal" data-ch="sec-bound" data-b="cool" ${attrs} value="${r.corrected && r.coolStart != null ? Math.round(r.coolStart) : ''}" placeholder="${r.coolStart != null ? Math.round(r.coolStart) : Math.round(r.totalMin)}"></label></div>
    ${r.corrected ? `<button class="link" data-act="sec-bound-reset" ${attrs}>Grenzen wieder automatisch erkennen</button>` : ''}` : auto && r.source === 'watch' ? '<div class="xs muted" data-sec-bounds>Aus den Runden deiner Uhr (Aufwärmen bzw. Ausklang).</div>' : '';
  return `<div class="stack ab-sheet" data-ab-sheet="sec" data-sec-part="${p}">
    <div class="spread ab-sheet-head"><span class="small muted">${item.soll ? `Geplant: ${esc(item.soll)}` : 'Nicht geplant'} ${r.source !== 'none' ? srcBadge(SRC[r.source] || null) : ''}</span>${verdictPill(item.verdict)}</div>
    ${row && row.plan ? '<div class="hint" data-plan-hint>Wie geplant eingetragen (nicht gemessen). Trag ein, was anders war.</div>' : ''}
    ${bounds}
    ${row ? conflictAsk(row, SEC_T[tg.sport], 'sec-conf', `data-p="${p}"`, attrs) : ''}
    ${!item.ist && ab.done && pm ? `<div class="row ab-btns" data-mark><button type="button" class="btn ghost sm" data-act="sec-mark" data-how="done" data-p="${p}" ${attrs}>gemacht</button><button type="button" class="btn ghost sm" data-act="sec-mark" data-how="skip" data-p="${p}" ${attrs}>ausgelassen</button></div>` : ''}
    <div class="fgrid" data-main-values>${inputs}</div>
    ${moreHtml}
    <div class="xs muted">${esc(p === 'warm' ? 'Beim Aufwärmen ist der Puls noch nicht in der Zielzone – der Coach bewertet die Zone am Hauptteil.' : 'Die Gesamtwerte der Einheit werden aus dem Ablauf berechnet, solange du sie nicht selbst einträgst.')}</div>
    <div class="row ab-btns"><button class="btn ghost sm danger" data-act="sec-del" data-p="${p}" ${attrs}>${esc(item.label)} löschen</button></div>
    <button class="btn block" data-act="sub-close">Speichern</button></div>`;
}

/* ---------- Ändern ---------- */
/** alle Abschnitte der Sportart (auch gelöschte), mit dem Teil p; von Hand bzw. „wie geplant“ wie gespeichert, sonst die erkannten Werte */
function rowsFor(tg: Tg, st: any, p?: string): SecRow[] {
  const r = resOf(tg, st);
  const all = ((SEC_PARTS as any)[tg.sport] as [SecPart, string][]).map(x => x[0]);
  const rows = r.rows.map(x => ({ ...x }));
  if (p && !rows.some(x => x.part === p)) rows.push({ part: p as SecPart });
  return rows.sort((a, b) => all.indexOf(a.part) - all.indexOf(b.part));
}
const asText = (rows: SecRow[]) => rows.map(r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === 'number' ? String(v) : v]))) as SecRow[];
const tgTargets = (tg: Tg) => plannedIntervals(plannedIv(tg), HOST!.thresholds());
const finish = (tg: Tg) => { HOST!.rev(tg); HOST!.redraw(); };
/** Wert eines Abschnitts lesen: dieselbe Prüfung wie das Feld der Einheit */
export function readSecValue(sport: string, f: string, raw: string): { ok: true; v: any } | { ok: false; msg: string } {
  const c = checkField(sport, f, raw.trim(), { short: f === 'min' });
  return c.ok ? { ok: true, v: c.value === '' ? null : c.value } : { ok: false, msg: c.msg! };
}
onChange('sec', el => {
  if (!HOST || tfAsking(el)) return; const tg = tgOf(el); const st = HOST.rec(tg); if (!st) return;
  // Auftrag 48: weitere Werte mit der Regel des gleichnamigen Gesamtfelds; Strecke, Pace, Dauer, Puls, Watt wie bisher
  const pf = fieldsFor(tg.sport, 'sec').find(x => x.sec === el.dataset.f);
  const extra = pf && !['dist', 'dur', 'pace', 'pace100', 'speed', 'hr', 'maxHr', 'power'].includes(pf.id);
  const res = extra ? readExtra(tg.sport, pf!, (el as HTMLInputElement).value) : readSecValue(tg.sport, el.dataset.f!, (el as HTMLInputElement).value);
  if (res.ok === false) { el.setAttribute('aria-invalid', 'true'); toast(res.msg); return; }
  el.removeAttribute('aria-invalid');
  const rows = rowsFor(tg, st, el.dataset.p); const row = rows.find(r => r.part === el.dataset.p) as any; if (!row) return;
  // Auftrag 37: ein eigener Wert ersetzt „wie geplant“ in diesem Abschnitt
  delete row.added;
  if (row.plan) { delete row.plan; if (el.dataset.f !== 'min') delete row.min; if (el.dataset.f !== 'meters') delete row.meters; }
  // Auftrag 50: alter Wert „Technikübung“/„Beine“ in der Lage → Kraul + Übung, bevor Lage oder Übung neu gesetzt wird
  if ((el.dataset.f === 'stroke' || el.dataset.f === 'drill') && row.stroke && lageOf(row.stroke) !== row.stroke) { if (!row.drill && legacyDrill(row.stroke)) row.drill = legacyDrill(row.stroke); row.stroke = lageOf(row.stroke); }
  if (res.v == null) delete row[el.dataset.f!]; else row[el.dataset.f!] = res.v;
  // Auftrag 48: nur Pace bzw. Tempo getippt → geplante Strecke (Schwimmen) bzw. Dauer des Abschnitts als Vorschlag, das Dritte rechnet sich
  { const T = SEC_T[tg.sport]; const pm = plannedPart(tg.planned, el.dataset.p as SecPart); const e = (k: string) => row[k] == null || row[k] === '';
    if (res.v != null && el.dataset.f === T.v && pm && e(T.d) && e(T.t)) { const k = tg.sport === 'swim' ? T.d : T.t; row[k] = String(pm); row.by = { ...(row.by || {}), [k]: 'p' }; } }
  { const n = tripleSet(row, SEC_T[tg.sport], el.dataset.f!, poolOf()); for (const k of Object.keys(row)) if (!(k in n)) delete row[k]; Object.assign(row, n); }
  if (row.hr != null && row.maxHr != null && +row.maxHr < +row.hr) toast(`Max. Puls ${row.maxHr} liegt unter dem Ø Puls ${row.hr}. Bitte prüfen.`);
  HOST.put(tg, applySections(st, asText(rows), tg.sport, undefined, 'manual', tgTargets(tg), plannedIv(tg)));
  finish(tg);
});
on('sec-conf', el => {
  if (!HOST) return; const tg = tgOf(el); const st = HOST.rec(tg); if (!st) return; const p = el.dataset.p!;
  const rows = rowsFor(tg, st, p).map(r => (r.part === p ? tripleResolve(r, SEC_T[tg.sport], el.dataset.how as any, poolOf()) : r));
  HOST.put(tg, applySections(st, asText(rows), tg.sport, undefined, 'manual', tgTargets(tg), plannedIv(tg))); finish(tg);
});
/* Auftrag 46: nicht eingetragener Abschnitt: gemacht (wie geplant, nicht gemessen) bzw. ausgelassen */
on('sec-mark', el => {
  if (!HOST) return; const tg = tgOf(el); const st = HOST.rec(tg); if (!st) return; const p = el.dataset.p as SecPart; const pm = plannedPart(tg.planned, p);
  const rows = rowsFor(tg, st, p).map(r => (r.part !== p ? r : el.dataset.how === 'skip' ? { part: p, off: true } : { part: p, plan: true, ...(tg.sport === 'swim' ? { meters: pm } : { min: pm }) } as SecRow));
  if (el.dataset.how === 'skip') setSubKey('');
  HOST.put(tg, applySections(st, asText(rows), tg.sport, undefined, 'manual', tgTargets(tg), plannedIv(tg))); finish(tg);
});
/* Abschnitt löschen (nicht gemacht) bzw. wieder hinzufügen */
on('sec-del', el => {
  if (!HOST) return; const tg = tgOf(el); const st = HOST.rec(tg); if (!st) return; const p = el.dataset.p!;
  const rows = rowsFor(tg, st, p).map(r => (r.part === p ? { part: r.part, off: true } : r));
  setSubKey(''); HOST.put(tg, applySections(st, asText(rows), tg.sport, undefined, 'manual', tgTargets(tg), plannedIv(tg))); finish(tg);
});
on('sec-add', el => {
  if (!HOST) return; const tg = tgOf(el); const st = HOST.rec(tg); if (!st) return; const p = el.dataset.p!;
  const rows = rowsFor(tg, st, p).map(r => (r.part === p ? { part: r.part, added: true } : r));
  // ohne eigene Werte ist ein Abschnitt einfach wieder sichtbar (noch nichts eingetragen)
  const next = applySections(st, asText(rows), tg.sport, undefined, 'manual', tgTargets(tg), plannedIv(tg));
  HOST.put(tg, next); HOST.redraw(); UIH.open(tg, 'sec:' + p);
});
onChange('sec-bound', el => {
  if (!HOST) return; const tg = tgOf(el); const st = HOST.rec(tg); if (!st) return;
  const raw = (el as HTMLInputElement).value.trim().replace(',', '.');
  const v = raw === '' ? null : Number(raw);
  const cur = (st.metrics && st.metrics.sectionBounds) || {};
  const r = resOf(tg, st);
  if (v != null && (!Number.isFinite(v) || v < 0 || (r.totalMin != null && v > r.totalMin))) { el.setAttribute('aria-invalid', 'true'); toast(`Bitte eine Minute zwischen 0 und ${r.totalMin != null ? Math.round(r.totalMin) : 'dem Ende'} eingeben.`); return; }
  const next = { warm: cur.warm ?? null, cool: cur.cool ?? null, [el.dataset.b!]: v } as any;
  if (next.warm != null && next.cool != null && next.cool <= next.warm) { toast('Der Ausklang muss nach dem Aufwärmen beginnen.'); return; }
  HOST.put(tg, setBounds(st, next.warm, next.cool)); finish(tg);
});
on('sec-bound-reset', el => { if (!HOST) return; const tg = tgOf(el); const st = HOST.rec(tg); if (!st) return; HOST.put(tg, setBounds(st, null, null)); finish(tg); toast('Grenzen werden wieder automatisch erkannt.'); });

import { swimAids, GEAR_TXT } from '../../shared/workouts';
/* UI-Bausteine nach DESIGN.md: Karten, Listen, Ring, Sparkline, Quellen-Symbol, Sheets, Aktionen. */
import { esc, $, nowrapRanges } from './util';
import { parseInput, readTimeInput, autoColon, timeWords, fmtTimeInput, fmtDurInput, parseNum, type InputSpec, type TimeKind, type TimeRead } from '../../shared/validate';
import { toast as showToast } from './toast';
import { ic, sportIcon, SPORT_COLOR, SPORT_LABEL_KEY } from './icons';
import { t } from '../../shared/i18n';
import { SOURCE_LABEL } from '../../shared/activity/merge';
import { storage } from './persistence';
import { logError } from './errlog';
import { nav } from './nav';
import { mmss as mmssI } from '../../shared/i18n'; // Auftrag 54: eine Stelle für Minuten:Sekunden (vorher „1:60“)

/* ---------- Aktionen ---------- */
export type ActFn = (el: HTMLElement, ev: Event) => void | Promise<void>;
export const ACTIONS: Record<string, ActFn> = {};
export function on(name: string, fn: ActFn) { ACTIONS[name] = fn; }
export const CHANGE: Record<string, ActFn> = {};
export function onChange(name: string, fn: ActFn) { CHANGE[name] = fn; }
export const INPUT: Record<string, ActFn> = {};
export function onInput(name: string, fn: ActFn) { INPUT[name] = fn; }

/* ---------- Auftrag 28: Fehler bleiben in ihrem Bereich ---------- */
/* Ein Fehler in einem Bereich (Karte, Ansicht) zeigt nur dort „konnte nicht geladen werden“, statt die ganze App zu blockieren.
   Gemeldet wird jeder Fehler einmal je Sitzung (Fehlerprotokoll, ohne Gesundheitsdaten). */
const reportedBlocks = new Set<string>();
export function failedBlock(name: string, retry = false): string {
  return `<div class="card stack" data-failed="${esc(name)}" role="status"><b>${esc(t('err.blockTitle'))}</b><div class="hint">${esc(t('err.blockHint'))}</div>${retry ? `<button class="btn ghost" data-act="view-retry">${esc(t('err.retry'))}</button>` : ''}</div>`;
}
export function safeBlock(name: string, fn: () => string, retry = false): string {
  try {
    // nur für Tests (tests/e2e/start28.spec.ts): einen Bereich gezielt scheitern lassen
    if ((globalThis as any).__stamioFailBlock === name) throw new Error('Testfehler in ' + name);
    return fn();
  }
  catch (e: any) {
    const msg = (e && e.message) || String(e);
    if (!reportedBlocks.has(name + msg)) { reportedBlocks.add(name + msg); try { logError(msg, 'view:' + name + ' ' + (String((e && e.stack) || '').split('\n')[1] || '')); } catch (_) { /* nie scheitern */ } }
    return failedBlock(name, retry);
  }
}
/* Für Teile ohne Ausgabe (Kopfzeile, Tab-Leiste, Abzeichen): Fehler melden, weiterlaufen */
export function safeRun(name: string, fn: () => void): void { safeBlock(name, () => { fn(); return ''; }); }

/* ---------- Text und Kleinteile ---------- */
export const sportLabel = (s: string) => t(SPORT_LABEL_KEY[s] || 'sport.other');
export function sec(title: string, body: string, aside = ''): string {
  return `<section class="sec"><div class="sec-h"><h2>${esc(title)}</h2>${aside ? `<span class="aside">${aside}</span>` : ''}</div>${body}</section>`;
}
export function li(o: { act?: string; data?: Record<string, string>; icon?: string; color?: string; title: string; sub?: string; value?: string; chevron?: boolean; cls?: string; html?: boolean }): string {
  const tag = o.act ? 'button' : 'div';
  const data = Object.entries(o.data || {}).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('');
  return `<${tag} class="li ${o.cls || ''}"${o.act ? ` data-act="${o.act}"` : ''}${data}>
    ${o.icon ? `<span class="ic" style="--c:${o.color || 'var(--ink-2)'}">${o.icon}</span>` : ''}
    <span class="grow"><span class="t">${o.html ? o.title : esc(o.title)}</span>${o.sub ? `<br><span class="s">${o.html ? o.sub : esc(o.sub)}</span>` : ''}</span>
    ${o.value ? `<span class="v">${o.value}</span>` : ''}${o.chevron !== false && o.act ? `<span class="chev">${ic('right')}</span>` : ''}</${tag}>`;
}
export function srcBadge(src?: string | null): string {
  if (!src) return '';
  if (src === 'calc') return '<span class="calc-tag" data-calc>berechnet</span>'; // Auftrag 48: zwei von drei bei den Gesamtwerten
  const label = SOURCE_LABEL[src] || src;
  const short = src === 'manual' ? '✎' : src === 'note' ? 'Notiz' : src === 'sections' ? 'Σ' : label.replace(/[^A-Za-zÄÖÜ]/g, '').slice(0, 2).toUpperCase();
  return `<span class="src ${src === 'manual' ? 'manual' : ''}" title="${esc(t('src.from', { s: label }))}" aria-label="${esc(t('src.from', { s: label }))}">${esc(short)}</span>`;
}
/* Auftrag 21: Hilfsmittel einer Schwimmeinheit als Symbol + Wort */
export function gearChips(s: any): string {
  const aids = swimAids(s); if (!aids.length) return '';
  return `<span class="gear-chips" data-gear>${aids.map(g => `<span class="gear-chip">${ic(g)}${esc(GEAR_TXT[g] || g)}</span>`).join('')}</span>`;
}
export function sportIc(sport: string): string { return `<span class="ic" style="--c:${SPORT_COLOR[sport] || 'var(--rest)'}">${sportIcon(sport)}</span>`; }
/** Ring mit Zahl. Auftrag 55: o.pct füllt unabhängig von der Zahl (Fortschritt „3 von 7“: Zahl 3, Füllung 43 %), o.sub ersetzt die Beschriftung, o.big = großer Ring */
export function ring(score: number | null, level: number, label: string, small = false, o: { pct?: number; sub?: string; big?: boolean } = {}): string {
  const r = 40, c = 2 * Math.PI * r, v = o.pct != null ? Math.max(0, Math.min(100, o.pct)) : score == null ? 0 : Math.max(0, Math.min(100, score));
  const col = ['var(--good)', 'var(--warn)', 'var(--bad)', 'var(--rest)'][level] || 'var(--rest)';
  return `<div class="ring ${small ? 'sm' : ''}${o.big ? ' k-big' : ''}" role="img" aria-label="${esc(label)} ${score ?? ''}${o.sub ? ' ' + esc(o.sub) : ''}"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="${r}" fill="none" stroke="var(--surface-2)" stroke-width="10"/><circle cx="50" cy="50" r="${r}" fill="none" stroke="${col}" stroke-width="10" stroke-linecap="round" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${(c - v / 100 * c).toFixed(1)}"/></svg>
    <div class="rv"><div><b>${score == null ? '–' : score}</b>${small && !o.sub ? '' : `<span>${esc(o.sub || label)}</span>`}</div></div></div>`;
}
export function sparkline(vals: (number | null)[], color = 'var(--accent)'): string {
  const v = vals.map(x => (x == null ? null : x));
  const nums = v.filter((x): x is number => x != null);
  if (nums.length < 2) return '';
  const lo = Math.min(...nums), hi = Math.max(...nums), span = hi - lo || 1;
  const W = 100, H = 30;
  const pts = v.map((x, i) => x == null ? null : [i / (v.length - 1) * W, H - 3 - (x - lo) / span * (H - 6)]).filter(Boolean) as number[][];
  const last = pts[pts.length - 1];
  // Auftrag 53 (Fehlerart A7): der Endpunkt lag im gestreckten SVG (preserveAspectRatio="none") und wurde zum Oval – jetzt ein runder Punkt darüber
  return `<span class="spark-w" aria-hidden="true"><svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><polyline points="${pts.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ')}" fill="none" stroke="${color}" stroke-width="2.2" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round"/></svg><i class="spark-dot" style="left:${(last[0] / W * 100).toFixed(1)}%;top:${(last[1] / H * 100).toFixed(1)}%;background:${color}"></i></span>`;
}
export function bar(pct: number, color = 'var(--accent)'): string { return `<div class="bar" style="--c:${color}"><i style="width:${Math.max(0, Math.min(100, pct)).toFixed(1)}%"></i></div>`; }
export function pill(text: string, kind = ''): string { return `<span class="pill ${kind}">${esc(text)}</span>`; }
export function empty(text: string): string { return `<div class="empty">${esc(text)}</div>`; }

/* ---------- Auftrag 55: Bausteine des Design-Systems „B neu“ (Regeln: docs/design/system.md, Aussehen: ds.css, alle auf #/design) ---------- */
export type Metric = { v: string; u?: string; l: string; c?: string; trend?: 'up' | 'down' | '' };
/** „1:30 h“ → { v: „1:30“, u: „h“ }; „ca. 8,2 km“ → { v: „8,2“, u: „km“, ca: true } – Zahl groß, Einheit klein dahinter */
export function splitUnit(s: string): { v: string; u: string; ca: boolean } {
  const ca = /^ca\.\s*/.test(s); const x = s.replace(/^ca\.\s*/, '');
  const m = /^(.*\d)\s*([^\d\s].*)$/.exec(x);
  return m ? { v: m[1], u: m[2], ca } : { v: x, u: '', ca };
}
/** große Kennzahl: Zahl (gerundete Schrift), Einheit klein und grau, Beschriftung darunter; size s = Abschnittsgröße (für Wörter) */
export function metric(m: Metric, size: '' | 's' | 'l' = ''): string {
  return `<div class="k-metric ${size}" data-metric><div class="k-mv"><b>${esc(m.v)}</b>${m.u ? ` <span class="k-unit">${esc(m.u)}</span>` : ''}</div><div class="k-ml">${esc(m.l)}</div>${m.c ? `<div class="k-mc ${m.trend || ''}">${esc(m.c)}</div>` : ''}</div>`;
}
export function metrics(list: Metric[], size: '' | 's' | 'l' = ''): string {
  // Auftrag 56: klein (Abschnittsgröße) nur Wörter ohne Zahl („locker“); jede Zahl – auch „142–147“ und „Zone 2“ – groß (A23)
  return list.length ? `<div class="k-metrics n${list.length}" style="--n:${list.length}">${list.map(m => metric(m, size || (/\d/.test(String(m.v)) ? '' : 's'))).join('')}</div>` : '';
}
/** schmales Hinweis-Banner: ein Satz, links ein Farbstreifen (Status), optional ein Knopf */
export function banner(text: string, o: { kind?: 'info' | 'warn' | 'bad' | 'good'; icon?: string; act?: string; data?: Record<string, string>; label?: string } = {}): string {
  const data = Object.entries(o.data || {}).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('');
  return `<div class="banner ${o.kind || 'info'}" data-banner>${o.icon ? ic(o.icon) : ''}<span class="grow">${esc(text)}</span>${o.act ? `<button class="btn sm soft" data-act="${o.act}"${data}>${esc(o.label || '')}</button>` : ''}</div>`;
}
/** Leerzustand: ein Satz und (wenn möglich) eine Handlung – nie nur „–“ */
export function emptyState(text: string, action?: { act: string; label: string; data?: Record<string, string> }): string {
  const data = Object.entries((action && action.data) || {}).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('');
  return `<div class="k-empty" data-empty><div>${esc(text)}</div>${action ? `<button class="btn soft" data-act="${action.act}"${data}>${esc(action.label)}</button>` : ''}</div>`;
}
/** Lade-Platzhalter in Kartenform (statt springender Inhalte) */
export function skeleton(lines = 3, big = false): string {
  return `<div class="k-skel" aria-busy="true" aria-label="${esc(t('common.loading'))}"><i></i>${big ? '<i class="k-skel-big"></i>' : ''}${Array.from({ length: Math.max(0, lines - 1) }, (_, i) => `<i style="width:${[92, 76, 60][i % 3]}%"></i>`).join('')}</div>`;
}
/** Sport-Kachel: Symbol der Sportart auf ihrer Farbe (das eine farbige Element einer Karte) */
export function sportTile(sport: string): string { return `<span class="k-tile" style="--c:${SPORT_COLOR[sport] || 'var(--rest)'}" aria-hidden="true">${sportIcon(sport)}</span>`; }
/* Auftrag 23: einklappbarer Bereich, Zustand je Gerät gemerkt. Eingeklappt zeigt die Kopfzeile das Wichtigste (sum).
   kind 'sec': Abschnitt mit Überschrift; 'card': Karte innerhalb eines Abschnitts (z. B. eine Prognose je Ziel). */
const FOLD_KEY = 'fold:';
export function foldOpen(id: string, def = true): boolean {
  try { const v = storage.getItem(FOLD_KEY + id); return v === '1' ? true : v === '0' ? false : def; } catch (e) { return def; }
}
export function fold(id: string, title: string, sum: string, body: string, o: { kind?: 'sec' | 'card'; aside?: string; def?: boolean; sub?: string; badge?: string } = {}): string {
  const open = foldOpen(id, o.def ?? true);
  if ((o.kind || 'sec') === 'card') return `<details class="fold fold-card card" data-fold="${esc(id)}" ${open ? 'open' : ''}><summary class="fold-h"><span class="fold-t"><b>${esc(title)}</b>${o.badge ? ` <span class="pill">${esc(o.badge)}</span>` : ''}${o.sub ? `<br><span class="xs muted">${esc(o.sub)}</span>` : ''}</span><span class="fold-sum num" data-fold-sum>${esc(sum)}</span><span class="chev" aria-hidden="true">${ic('down')}</span></summary><div class="fold-body">${body}</div></details>`;
  return `<section class="sec"><details class="fold fold-sec" data-fold="${esc(id)}" ${open ? 'open' : ''}><summary class="sec-h fold-h"><h2>${esc(title)}</h2><span class="fold-sum" data-fold-sum>${esc(sum)}</span>${o.aside ? `<span class="aside fold-aside">${o.aside}</span>` : ''}<span class="chev" aria-hidden="true">${ic('down')}</span></summary><div class="fold-body">${body}</div></details></section>`;
}
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') document.addEventListener('click', ev => {
  // sofort beim Antippen merken (das toggle-Ereignis kommt erst danach; wer gleich neu lädt oder die App schließt, verlöre es sonst)
  const sm = ev.target && (ev.target as HTMLElement).closest ? (ev.target as HTMLElement).closest('summary') : null;
  const det = sm && sm.parentElement && sm.parentElement.matches('details[data-fold]') ? sm.parentElement as HTMLDetailsElement : null;
  if (det && !ev.defaultPrevented) { try { storage.setItem(FOLD_KEY + det.dataset.fold, det.open ? '0' : '1'); } catch (e) { /* privat */ } }
}, true);
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') document.addEventListener('toggle', ev => {
  const el = ev.target as HTMLElement;
  if (el && el.matches && el.matches('details[data-fold]')) { try { storage.setItem(FOLD_KEY + el.dataset.fold, (el as HTMLDetailsElement).open ? '1' : '0'); } catch (e) { /* privat */ } }
}, true);
export function more(summary: string, body: string, open = false): string {
  return `<details class="more" ${open ? 'open' : ''}><summary>${esc(summary)}<span class="chev">${ic('down')}</span></summary><div class="body">${body}</div></details>`;
}
export function field(id: string, label: string, value: any, o: { type?: string; step?: string; placeholder?: string; wide?: boolean; inputmode?: string; data?: string; min?: string; max?: string; dur?: boolean; /** Auftrag 51: Grenzen aus shared/validate (Tastatur, ±) */ lim?: NumLim | null } = {}): string {
  // Auftrag 39: o.dur = Dauer in Minuten (90 = 90 min, 4530 = 45:30, 45,30 = 45 min 30 s), darunter die verstandene Dauer
  const dur = o.dur ? ` ${tfData('min', [0, 86400])}` : '';
  const im = o.dur ? 'inputmode="decimal"' : o.lim ? numAttrs(o.lim, o.inputmode) : o.inputmode ? `inputmode="${o.inputmode}"` : '';
  // Auftrag 40 (Vorschlag 15): gespeicherte Dauer als Zeit zeigen (45,25 → „45:15“), damit sie beim Ändern genauso gelesen wird
  const nv = o.dur && value !== '' && value != null ? parseNum(value) : null;
  // Auftrag 51: Kommazahlen deutsch zeigen (10,4 statt 10.4), so wie sie eingetippt werden
  const shown = nv != null && Number.isFinite(nv) ? fmtDurInput(nv) : typeof value === 'number' && o.lim ? String(value).replace('.', ',') : (value ?? '');
  const input = `<input class="inp" id="${id}" type="${o.type || 'text'}" ${o.step ? `step="${o.step}"` : ''} ${im} ${o.min ? `min="${o.min}"` : ''} ${o.max ? `max="${o.max}"` : ''}${dur} ${o.data || ''} value="${esc(shown)}" placeholder="${esc(o.placeholder || '')}">`;
  return `<div class="fld ${o.wide ? 'wide' : ''}"><label for="${id}">${esc(label)}</label>${withSign(input, o.lim)}${o.dur ? tfHint(durHint(value)) : ''}</div>`;
}
/* ---------- Auftrag 51: Tastatur passend zu den erlaubten Werten (eine Regel für alle Zahlenfelder) ----------
   iPhone: inputmode „decimal“ = Ziffern und Komma, „numeric“ = nur Ziffern – beide OHNE Minus. Deshalb bekommt jedes Feld, dessen
   Minimum unter 0 liegt (Grenzen aus shared/validate.ts), einen „±“-Knopf. Grenzen stehen als data-lo/data-hi am Feld, damit der
   Feld-Prüfer (tests/e2e/auftrag51-feldpruefer.spec.ts) jedes Zahlenfeld ohne eigene Liste findet und gegen die Tastatur prüft. */
export type NumLim = { min: number; max: number; int?: boolean };
/** inputmode und Grenzen als Attribute; Kommazahlen brauchen „decimal“ (numeric hat kein Komma) */
export function numAttrs(lim: NumLim | null | undefined, inputmode?: string): string {
  const im = lim && !lim.int ? 'decimal' : (inputmode || 'decimal');
  return `inputmode="${im}"${limData(lim)}`;
}
/** nur die Grenzen (für Felder, die ihr inputmode selbst setzen) */
export const limData = (lim: NumLim | null | undefined): string => (lim ? ` data-lo="${lim.min}" data-hi="${lim.max}"${lim.int ? ' data-int="1"' : ''}` : '');
/** Feld mit „±“-Knopf, wenn negative Werte erlaubt sind (sonst unverändert) */
export function withSign(inputHtml: string, lim: NumLim | null | undefined): string {
  if (!lim || !(lim.min < 0)) return inputHtml;
  return `<span class="sign-wrap">${inputHtml}<button type="button" class="btn ghost sm sign-btn" data-act="sign-flip" aria-label="${esc(t('common.signFlip'))}">±</button></span>`;
}
/** Vorzeichen umdrehen: leeres Feld → „-“ und Tastatur auf, sonst Wert umdrehen und wie eine Eingabe speichern */
export function flipSign(inp: HTMLInputElement) {
  const v = inp.value.trim();
  if (v === '' || v === '-') { inp.value = v === '-' ? '' : '-'; inp.focus(); return; }
  inp.value = v.startsWith('-') ? v.slice(1) : '-' + v;
  inp.dispatchEvent(new Event('input', { bubbles: true }));
  inp.dispatchEvent(new Event('change', { bubbles: true }));
}
/** „= 1 h 30 min“ unter einem Minuten-Feld, wenn die Zahl allein nicht klar ist */
export function durHint(v: any): string { const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(n) && n > 0 && (n >= 60 || !Number.isInteger(n)) ? '= ' + timeWords(n * 60) : ''; }
/* Zeit- und Pace-Felder. Auftrag 39: EIN Feld statt getrennter Kästchen. Nur Ziffern tippen, der Doppelpunkt kommt von selbst
   (530 → 5:30, 14530 → 1:45:30); Komma, Punkt, Doppelpunkt gehen auch. Unter dem Feld steht, was verstanden wurde („= 45 min 30 s“),
   bei unklarer Eingabe eine Nachfrage mit Knöpfen (gespeichert wird erst nach der Antwort). Regel: readTimeInput (shared/validate.ts).
   kind: 'ms' Min:Sek (Pace, Testzeiten), 'hms' Std:Min:Sek (Bestzeiten, Wunsch- und Wettkampfzeiten), dazu 'pace' und 'sec'. */
export type TfOpts = { wide?: boolean; hint?: string; lim?: [number, number] | null; unit?: string; /** Auftrag 57: Einheit rechts im Feld (z. B. „/100 m“) */ uIn?: string; /** Auftrag 48: berechnet (grau, mit Hinweis) */ calc?: boolean };
/** data-Attribute für ein Zeitfeld (Feldart, Grenzen in Sekunden, Einheit für die Anzeige darunter) */
export function tfData(kind: TimeKind, lim?: [number, number] | null, unit?: string): string {
  return `data-tfkind="${kind}"${lim ? ` data-tflo="${lim[0]}" data-tfhi="${lim[1]}"` : ''}${unit ? ` data-tfunit="${esc(unit)}"` : ''}`;
}
/** Zeile unter dem Feld („= 45 min 30 s“); leer bis zur ersten Eingabe */
export const tfHint = (text = '') => `<span class="tf-hint" data-tf-hint aria-live="polite">${esc(text)}</span>`;
export function timeField(id: string, label: string, sec: number | null | undefined, kind: TimeKind, data = '', o: TfOpts = {}): string {
  const s = sec != null && isFinite(sec) && sec > 0 ? Math.round(sec) : null;
  const lim = o.lim !== undefined ? o.lim : kind === 'hms' ? [60, 48 * 3600] as [number, number] : null;
  const ph = kind === 'hms' ? 'z. B. 14530 = 1:45:30' : kind === 'sec' ? 'z. B. 45 = 0:45' : 'z. B. 530 = 5:30';
  return `<div class="fld ${o.wide ? 'wide' : ''}"><label for="${id}">${esc(label)}${o.uIn ? ` <span class="u-sr">(${esc(o.uIn)})</span>` : ''}${o.calc ? ' ' + srcBadge('calc') : ''}</label>${o.uIn ? `<span class="inp-u" style="--uw:${o.uIn.length}ch"><span class="u" aria-hidden="true">${esc(o.uIn)}</span>` : ''}<input class="inp${o.calc ? ' calc' : ''}" id="${id}" type="text" inputmode="decimal" enterkeyhint="done" autocomplete="off" data-tf="1" ${tfData(kind, lim, o.unit)} ${data} value="${s == null ? '' : fmtTimeInput(s, kind)}" placeholder="${esc(ph)}">${tfHint(s == null ? '' : `= ${timeWords(s)}${o.unit ? ' ' + o.unit : ''}`)}${o.uIn ? '</span>' : ''}${o.hint ? `<div class="hint">${esc(o.hint)}</div>` : ''}</div>`;
}
const tfLim = (el: HTMLElement): [number, number] | null => (el.dataset.tflo != null && el.dataset.tfhi != null ? [+el.dataset.tflo, +el.dataset.tfhi] : null);
/** Eingabe eines Zeitfelds lesen (Regel und Grenzen aus den data-Attributen) */
export function tfRead(el: HTMLElement): TimeRead { return readTimeInput((el as HTMLInputElement).value, (el.dataset.tfkind || 'ms') as TimeKind, tfLim(el)); }
/* Sekunden aus einem Zeitfeld (null = leer, NaN = ungültig oder noch unklar – dann steht die Nachfrage unter dem Feld) */
export function readTime(el: HTMLElement): number | null {
  const r = tfRead(el);
  if (r.err || r.ask) return NaN;
  return r.sec;
}
/** true, solange unter dem Feld eine Nachfrage steht (dann nichts speichern und keine Fehlermeldung zeigen) */
export const tfAsking = (el: HTMLElement) => !!el && !!el.dataset && el.dataset.tfask === '1';
/** ungültige Zeit melden – außer es steht gerade die Nachfrage unter dem Feld */
export function tfInvalid(el: HTMLElement) { if (!tfAsking(el)) showToast(t('time.invalid')); }
function tfHintEl(el: HTMLElement): HTMLElement {
  let h = el.nextElementSibling as HTMLElement | null;
  if (!h || !h.matches('[data-tf-hint]')) { const tmp = document.createElement('span'); tmp.innerHTML = tfHint(); h = tmp.firstElementChild as HTMLElement; el.insertAdjacentElement('afterend', h); }
  return h;
}
function tfShow(el: HTMLElement, final: boolean) {
  const inp = el as HTMLInputElement; const kind = (el.dataset.tfkind || 'ms') as TimeKind;
  const raw = inp.value.trim(); const h = tfHintEl(el);
  if (!raw) { h.textContent = ''; delete el.dataset.tfask; return; }
  const r = tfRead(el);
  // Dauer-Feld mit Einheit („1,5 h“, „45 min“): das prüft parseInput beim Verlassen
  if (r.err === 'format' && (kind === 'min' || kind === 'minShort') && /[a-zäöü]/i.test(raw)) { h.textContent = ''; delete el.dataset.tfask; return; }
  if (r.ask && final) {
    el.dataset.tfask = '1';
    h.innerHTML = `<span>Meinst du</span> ${r.ask.map((s, i) => `${i ? '<span>oder</span> ' : ''}<button type="button" class="btn ghost sm" data-act="tf-pick" data-for="${esc(el.id)}" data-v="${esc(fmtTimeInput(s, kind))}">${esc(askLabel(s, kind, raw))}</button>`).join(' ')}<span>?</span>`;
    h.classList.add('ask'); return;
  }
  delete el.dataset.tfask; h.classList.remove('ask');
  if (r.ask) { h.textContent = '…'; return; }
  if (r.err) { h.textContent = final ? (r.err === 'sec' ? 'Sekunden bitte unter 60 (z. B. 5:30).' : 'Bitte nur Ziffern tippen, z. B. 530 für 5:30.') : ''; return; }
  if (r.sec == null) { h.textContent = ''; return; }
  h.textContent = `= ${timeWords(r.sec)}${el.dataset.tfunit ? ' ' + el.dataset.tfunit : ''}`;
}
/** Auftrag 40 (Vorschlag 14): „= 45 min 30 s“ steht dauerhaft unter jedem ausgefüllten Zeitfeld (nicht nur beim Tippen) – nach jedem
 *  Zeichnen von Ansicht, Fenster und Unterfenster. Ganze Minuten unter 60 brauchen keine Erklärung. Nachfragen bleiben stehen. */
export function tfFill(root: ParentNode | null | undefined): void {
  if (!root || typeof (root as any).querySelectorAll !== 'function') return;
  root.querySelectorAll<HTMLInputElement>('input[data-tfkind]').forEach(el => {
    try {
      const raw = el.value.trim(); if (!raw || el.dataset.tfask === '1') return;
      const nx = el.nextElementSibling as HTMLElement | null;
      if (nx && nx.matches('[data-tf-hint]') && nx.textContent) return;
      const kind = (el.dataset.tfkind || 'ms') as TimeKind; const r = tfRead(el);
      if (r.sec == null || r.ask || r.err || r.out) return;
      if ((kind === 'min' || kind === 'minShort') && r.sec % 60 === 0 && r.sec < 3600) return;
      tfHintEl(el).textContent = `= ${timeWords(r.sec)}${el.dataset.tfunit ? ' ' + el.dataset.tfunit : ''}`;
    } catch (e) { /* Anzeige darf nie scheitern */ }
  });
}
/* Knopf der Nachfrage: „5:30“ / „5:18 (5 min 18 s)“ – nie „5,3 min“ (Fehlerart A8, gefunden vom Zufalls-Tester) bzw. bei langen Zeiten in Worten („1 h 30 min“ / „1 min 30 s“) */
function askLabel(s: number, kind: TimeKind, raw: string): string {
  if (kind === 'min' || kind === 'minShort' || kind === 'hms') return timeWords(s);
  const clock = fmtTimeInput(s, kind);
  const m = /^(\d+)[,.](\d)$/.exec(raw.replace(/\s/g, ''));
  return m && s === +m[1] * 60 + +m[2] * 6 ? `${clock} (${timeWords(s)})` : clock;
}
const TF_LAST = new WeakMap<HTMLElement, string>();
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
  document.addEventListener('input', ev => {
    const el = ev.target as HTMLInputElement;
    if (!el || !el.dataset || !el.dataset.tfkind || el.tagName !== 'INPUT') return;
    const next = autoColon(el.value, el.dataset.tfkind as TimeKind);
    if (next !== el.value) { el.value = next; try { el.setSelectionRange(next.length, next.length); } catch (e) { /* nicht jedes Feld */ } }
    tfShow(el, false);
  }, true);
  // vor den Ansichten: bei unklarer Eingabe die Nachfrage setzen (die Ansicht sieht tfAsking und speichert nichts)
  document.addEventListener('change', ev => {
    const el = ev.target as HTMLInputElement;
    if (!el || !el.dataset || !el.dataset.tfkind || el.tagName !== 'INPUT') return;
    // eindeutig verstanden → im Feld so zeigen, wie es gespeichert wird („2,27“ → „2:27“, „5“ → „5:00“); Minuten-Felder zeigt die Ansicht
    const kind = el.dataset.tfkind as TimeKind; const r = tfRead(el);
    if (kind !== 'min' && kind !== 'minShort' && r.sec != null && !r.ask && !r.err && !r.out) el.value = fmtTimeInput(r.sec, kind);
    TF_LAST.set(el, el.value);
    tfShow(el, true);
  }, true);
  /* Setzt das Skript beim Tippen den Doppelpunkt (letzte Änderung „von uns“), lösen WebKit und Chromium beim Verlassen kein „change“
     aus – die Eingabe wäre nie gespeichert worden. Deshalb: Wert beim Antippen merken und beim Verlassen selbst „change“ auslösen. */
  document.addEventListener('focusin', ev => { const el = ev.target as HTMLInputElement; if (el && el.dataset && el.dataset.tfkind && el.tagName === 'INPUT') TF_LAST.set(el, el.value); }, true);
  document.addEventListener('focusout', ev => {
    const el = ev.target as HTMLInputElement;
    if (!el || !el.dataset || !el.dataset.tfkind || el.tagName !== 'INPUT' || !TF_LAST.has(el)) return;
    if (TF_LAST.get(el) !== el.value) el.dispatchEvent(new Event('change', { bubbles: true }));
  }, true);
}
on('sign-flip', el => { const inp = el.parentElement && el.parentElement.querySelector('input'); if (inp) flipSign(inp as HTMLInputElement); });
on('tf-pick', el => {
  const inp = document.getElementById(el.dataset.for || '') as HTMLInputElement | null; if (!inp) return;
  inp.value = el.dataset.v || ''; delete inp.dataset.tfask;
  inp.dispatchEvent(new Event('input', { bubbles: true }));
  inp.dispatchEvent(new Event('change', { bubbles: true }));
});
export const secToMmss = (sec: number) => mmssI(sec);
export function select(id: string, label: string, value: string, options: [string, string][], data = ''): string {
  return `<div class="fld"><label for="${id}">${esc(label)}</label><select class="inp" id="${id}" ${data}>${options.map(([v, l]) => `<option value="${esc(v)}" ${v === value ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>`;
}
export function toggle(id: string, label: string, on: boolean, data = ''): string {
  return `<label class="switch"><input type="checkbox" id="${id}" ${on ? 'checked' : ''} ${data}><span>${esc(label)}</span></label>`;
}

/* ---------- Sheet ---------- */
let sheetRender: (() => string) | null = null;
let sheetTitle = '';
/* Auftrag 17: an Fachbegriffen nur ein dezenter Link ins Lexikon (Mehr → Lexikon), keine Erklärtexte in den Ansichten */
export function termLink(term: string, label = term): string { return `<button type="button" class="term" data-act="lex" data-q="${esc(term)}" aria-label="${esc(t('lexicon.open', { term }))}">${esc(label)}</button>`; }
export function openSheet(title: string, render: () => string): void {
  nav.seq++; // Auftrag 35: neuere Handlung – ein noch ausstehender Tab-Tipp schließt das Blatt nicht mehr
  sheetRender = () => `<div class="sheet-grip"></div><div class="sheet-h"><h2>${esc(title)}</h2><button class="icon-btn" data-act="sheet-close" aria-label="${esc(t('common.close'))}">${ic('close')}</button></div>${render()}`;
  // Auftrag 48: ein neu geöffnetes Fenster beginnt oben (vorher blieb die Scroll-Position des vorigen Fensters, z. B. nach „Speichern“)
  const fresh = $('#sheet').hidden || sheetTitle !== title; sheetTitle = title;
  $('#sheetPanel').innerHTML = nowrapRanges(sheetRender()); tfFill($('#sheetPanel'));
  $('#sheet').hidden = false; document.body.style.overflow = 'hidden';
  if (fresh) { $('#sheetPanel').scrollTop = 0; $('#sheet').scrollTop = 0; }  // erst sichtbar, sonst wirkt es nicht
  fitSheetTitle();
}
/** Auftrag 55 („B neu“): Blatt-Titel einzeilig – passt er in 22 nicht, eine Stufe kleiner (17, system.md) */
function fitSheetTitle(): void {
  const h = document.querySelector('#sheetPanel .sheet-h h2') as HTMLElement | null; if (!h || document.documentElement?.dataset?.look !== 'neu') return;
  h.classList.remove('k-long'); if (h.scrollWidth > h.clientWidth + 1) h.classList.add('k-long');
}
/* Auftrag 37: aufgeklappte Bereiche nach dem Neuzeichnen wiederfinden. Vorher über den Text der Überschrift – gleich lautende Bereiche
   („Satz bearbeiten“, „Lage, Hilfsmittel …“) klappten dann alle auf, sobald man in einem etwas änderte. Jetzt über eine feste Kennung
   (data-key, data-fold, id); der Text gilt nur noch, wenn er im Fenster eindeutig ist. */
const ownKey = (d: Element) => d.getAttribute('data-key') || d.getAttribute('data-fold') || d.getAttribute('data-ivk') || d.id || '';
const sumText = (d: Element) => (d.querySelector(':scope > summary')?.textContent || '').trim();
function detailsKeys(list: Element[]): (string | null)[] {
  const cnt = new Map<string, number>();
  list.forEach(d => { if (!ownKey(d)) { const t0 = sumText(d); cnt.set(t0, (cnt.get(t0) || 0) + 1); } });
  return list.map(d => { const k = ownKey(d); if (k) return 'k:' + k; const t0 = sumText(d); return t0 && cnt.get(t0) === 1 ? 't:' + t0 : null; });
}
function redrawPanel(p: HTMLElement, html: string): void {
  const y = p.scrollTop;
  // Auftrag 29: aufgeklappte Abschnitte („Weitere Werte“, Notiz …) bleiben beim Neuzeichnen offen (vorher klappten sie nach jeder Eingabe zu)
  const before = Array.from(p.querySelectorAll('details')); const bk = detailsKeys(before);
  const open = new Set(before.map((d, i) => ((d as HTMLDetailsElement).open ? bk[i] : null)).filter(Boolean) as string[]);
  // Auftrag 29: tippt man schon im nächsten Feld, bleiben Fokus und angefangene Eingabe erhalten (vorher ersetzte das Neuzeichnen das Feld)
  const act = document.activeElement as HTMLInputElement | null;
  const keep = act && act.id && p.contains(act) && /^(INPUT|TEXTAREA)$/.test(act.tagName) ? { id: act.id, value: act.value, typed: act.value !== act.defaultValue, sel: (() => { try { return act.selectionStart; } catch (e) { return null; } })() } : null;
  p.innerHTML = nowrapRanges(html);
  const after = Array.from(p.querySelectorAll('details')); const ak = detailsKeys(after);
  after.forEach((d, i) => { if (ak[i] && open.has(ak[i]!)) (d as HTMLDetailsElement).open = true; });
  if (keep) { const el = document.getElementById(keep.id) as HTMLInputElement | null; if (el && p.contains(el)) { if (keep.typed) el.value = keep.value; el.focus({ preventScroll: true }); try { if (keep.sel != null) el.setSelectionRange(keep.sel, keep.sel); } catch (e) { /* Feldart ohne Auswahl */ } } }
  tfFill(p);
  p.scrollTop = y;
}
/* Auftrag 48: Neuzeichnen wartet, bis ein angefangenes Antippen fertig ist. Sonst ersetzt das Verlassen eines Felds (Strecke → Pace
   wird berechnet) den Knopf zwischen Drücken und Loslassen, und das Antippen (z. B. „Anstrengung 7“) geht verloren. */
let pressing = false, pendingRefresh = false, pressTimer: any = null;
const pressEnd = (ms: number) => { clearTimeout(pressTimer); pressTimer = setTimeout(() => { pressing = false; if (pendingRefresh) refreshSheet(); }, ms); };
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
  ['pointerdown', 'touchstart', 'mousedown'].forEach(n => document.addEventListener(n, () => { pressing = true; pressEnd(1500); }, true));
  ['pointerup', 'touchend', 'mouseup', 'pointercancel', 'touchcancel'].forEach(n => document.addEventListener(n, () => { if (pressing) pressEnd(400); }, true));
  // der Klick selbst zeichnet wie bisher sofort; ein zurückgestelltes Neuzeichnen folgt gleich danach
  document.addEventListener('click', () => { clearTimeout(pressTimer); pressing = false; if (pendingRefresh) setTimeout(() => { if (pendingRefresh) refreshSheet(); }, 0); }, true);
}
export function refreshSheet(): void {
  if (pressing) { pendingRefresh = true; return; }
  pendingRefresh = false;
  if (sheetRender && !$('#sheet').hidden) { redrawPanel($('#sheetPanel'), sheetRender()); fitSheetTitle(); }
  refreshSub();
}
const closeHooks: (() => void)[] = [];
export function onSheetClose(fn: () => void): void { closeHooks.push(fn); }
export function closeSheet(): void { closeSub(true); closeHooks.forEach(f => { try { f(); } catch (e) { /* nie scheitern */ } }); sheetRender = null; $('#sheet').hidden = true; $('#sheetPanel').innerHTML = ''; document.body.style.overflow = ''; }
export function sheetOpen(): boolean { return !$('#sheet').hidden; }

/* ---------- Auftrag 37: Fenster über dem Fenster – ein Teil der Einheit (Aufwärmen, Satz, Wiederholung, Übung) ----------
   render liefert '' → den Teil gibt es nicht mehr (z. B. gelöscht oder rückgängig gemacht): das Fenster schließt sich. */
let subRender: (() => string) | null = null;
let subTitle: () => string = () => '';
let subClosed: (() => void) | null = null;
const subEl = () => document.getElementById('sub');
function subHtml(): string {
  const body = subRender ? subRender() : ''; if (!body) return '';
  return `<div class="sheet-grip"></div><div class="sheet-h"><h2>${esc(subTitle())}</h2><button class="icon-btn" data-act="sub-close" aria-label="${esc(t('common.close'))}">${ic('close')}</button></div>${body}`;
}
export function openSub(title: string | (() => string), render: () => string, onClose?: () => void): void {
  const el = subEl(); if (!el) return;
  if (subRender) closeSub(true); // Wechsel zu einem anderen Teil: ohne Schließen-Hinweis
  subTitle = typeof title === 'function' ? title : () => title; subRender = render; subClosed = onClose || null;
  const html = subHtml(); if (!html) { subRender = null; subClosed = null; return; }
  $('#subPanel').innerHTML = nowrapRanges(html); tfFill($('#subPanel')); el.hidden = false; document.body.style.overflow = 'hidden'; $('#subPanel').scrollTop = 0;
}
export function refreshSub(): void {
  const el = subEl(); if (!subRender || !el || el.hidden) return;
  const html = subHtml(); if (!html) { closeSub(); return; }
  redrawPanel($('#subPanel'), html);
}
export function closeSub(silent = false): void {
  const el = subEl();
  if (!el || el.hidden) { subRender = null; subClosed = null; return; }
  // offenes Feld noch übernehmen (iPhone: „Fertig“ tippen, ohne das Feld vorher zu verlassen)
  const a = document.activeElement as HTMLElement | null;
  if (a && $('#subPanel').contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) a.blur();
  if (el.hidden) return; // das Verlassen des Felds hat das Fenster schon geschlossen
  const cb = subClosed; subRender = null; subClosed = null; el.hidden = true; $('#subPanel').innerHTML = '';
  document.body.style.overflow = sheetOpen() ? 'hidden' : '';
  if (cb && !silent) { try { cb(); } catch (e) { /* nie scheitern */ } }
}
export function subOpen(): boolean { const el = subEl(); return !!el && !el.hidden; }
on('sub-close', () => closeSub());
on('sheet-close', () => closeSheet());

/* Zweistufige Bestätigung für gefährliche Knöpfe */
export function armed(btn: HTMLElement, label?: string): boolean {
  if (btn.dataset.armed === '1') return true;
  btn.dataset.armed = '1'; const orig = btn.innerHTML;
  btn.textContent = label || t('common.sure'); btn.classList.add('armed');
  setTimeout(() => { if (btn.isConnected) { btn.dataset.armed = ''; btn.innerHTML = orig; btn.classList.remove('armed'); } }, 3200);
  return false;
}
export { ic, sportIcon, esc };
/* Auftrag 29: Zahl aus einem Eingabefeld lesen (shared/validate parseInput). Ungültig: Meldung, Feld zeigt wieder den gespeicherten Wert,
   nichts wird gespeichert. Umgerechnet (andere Einheit): Hinweis. Ergebnis undefined = nicht speichern, null = Feld geleert. */
export function readNumberInput(el: HTMLElement, spec: InputSpec): number | null | undefined {
  const inp = el as HTMLInputElement;
  const r = parseInput(spec, inp.value);
  // Auftrag 39: unklare Dauer → die Nachfrage steht unter dem Feld; nichts speichern, Eingabe stehen lassen
  if (!r.ok && (r.ask || tfAsking(el))) return undefined;
  if (!r.ok) { inp.setAttribute('aria-invalid', 'true'); inp.value = inp.defaultValue; showToast(r.msg!); return undefined; }
  inp.removeAttribute('aria-invalid');
  if (r.note) showToast(r.note);
  return r.value;
}

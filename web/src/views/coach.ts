/* Coach (Auftrag 5 D): oben „Gerade aktuell“ (heutige Lage, offene Vorschläge), darunter das Gespräch. Jede Nachricht bekommt eine
   Antwort; Rückfragen und Knöpfe statt Raten; Planänderungen mit Vorschau, Bestätigen und Rückgängig über dieselben Aktionen
   (shared/coach/ops.ts) und Regeln wie überall. Alte Briefings und Kommentare wandern nach 3/7/14 Tagen in den Verlauf,
   erledigte Gespräche werden nach 3 Tagen zu einer Zeile. Mit aktivem KI-Coach antwortet der Server, die Oberfläche bleibt gleich. */
import { newLook } from '../look';
import { STATE, saveState, UI, profile, saveProfile, rebuildPlanIndex, findDay } from '../store';
import { storage } from '../persistence';
import { esc, fmtDate, dowShort, todayStr, addDays, ymd, nowrapRanges } from '../util';
import { t } from '../../../shared/i18n';
import { D, invalidate, coachText } from '../data';
import { shortTitle, plainText, splitMsg, cardTitle } from '../../../shared/texttidy';
import { loadLines } from '../../../shared/meaning';
import { WEATHER_Q } from '../../../shared/weather';
import { weatherFor } from '../weather';
import { on, onChange, ic, openSheet, refreshSheet, empty, pill } from '../kit';
import { type ChatAction } from '../../../shared/coach/intents';
import { sameCount } from '../../../shared/coach/texts';
import { converse, quickOptions, retractTarget, type Opt } from '../../../shared/coach/dialog';
import { applyOps, undoOps, hasUndo, type Op } from '../../../shared/coach/ops';
import { arrangeFeed, searchMsgs, isOpen } from '../../../shared/coach/feed';
import { nav } from '../nav';
import { toast } from '../toast';
import { aiState, apiCall, apiStream, syncNow, isSyncOn, loadFreePublic, freePublicKnown, loadAiState } from '../sync';
import { freeOffer, freeConsentHtml } from './freeai';
import { propose } from './planedit';
import { replanFuture } from '../replan';
import { fixConflict } from './rules';
import * as C from '../../../shared/core';
import { analyze } from '../../../shared/coach/analysis';
import { openSession } from './session';
import { openCustomById } from './custom';
import { evidenceSignature } from '../../../shared/results';

const time = (ms: number) => { const d = new Date(ms); return `${dowShort(ymd(d))} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
export const keepDays = () => [3, 7, 14].includes(+((STATE.settings || {}).coachKeepDays)) ? +STATE.settings.coachKeepDays : 7;
const lastMsgId = () => { const l = Object.values(STATE.coachMsgs || {}).filter((m: any) => m && !m.deleted && !m.folded).sort((a: any, b: any) => a.at - b.at) as any[]; return l.length ? l[l.length - 1].id : null; };

/* ---------- Schreiben wie im echten Chat (Auftrag 12) ----------
   Erst kurz „Coach schreibt …“ mit drei Punkten, dann baut sich der Text Wort für Wort auf (30-60 Wörter pro Sekunde, lange Antworten
   schneller). Antippen zeigt sofort alles. Knöpfe und Vorschläge erst danach. Automatisch mitscrollen, außer man hat selbst hochgescrollt.
   „Bewegung reduzieren“: ohne Animation. Mit KI-Coach kommt der Text als echter Strom vom Server. */
interface Typing { words: string[]; ms: number; wps: number }
const TICK = 40;
const TYPING: Record<string, Typing> = {};
let STREAM: { text: string } | null = null;
let ticker: any = null;
const DOTS_MS = 550;
export const reducedMotion = () => { try { return !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; } };
const nearBottom = () => window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 140;
const toBottom = () => window.scrollTo(0, document.documentElement.scrollHeight);
export function typeMsg(id: string, text: string) {
  if (reducedMotion() || !text) return;
  const words = String(text).split(/(\s+)/);
  const n = words.filter(w => w.trim()).length;
  TYPING[id] = { words, ms: -DOTS_MS, wps: Math.min(60, 30 + n / 6) };
  if (!ticker) ticker = setInterval(tick, TICK);
}
const shownWords = (ty: Typing) => Math.max(0, Math.floor(ty.ms / 1000 * ty.wps));
function partial(ty: Typing): string { let k = shownWords(ty), out = ''; for (const w of ty.words) { if (w.trim()) { if (k <= 0) break; k--; } out += w; } return out; }
const isTyping = (id: string) => !!TYPING[id];
function finishTyping(id: string) { delete TYPING[id]; if (!Object.keys(TYPING).length && !STREAM && ticker) { clearInterval(ticker); ticker = null; } }
function tick() {
  const follow = nearBottom();
  let ended = false;
  for (const [id, ty] of Object.entries(TYPING)) {
    ty.ms += TICK;
    const el = document.querySelector(`[data-msg="${id}"]`) as HTMLElement | null;
    const total = ty.words.filter(w => w.trim()).length;
    if (shownWords(ty) >= total) { finishTyping(id); ended = true; continue; }
    if (!el) continue;
    const mt = el.querySelector('.mt') as HTMLElement | null; const dots = el.querySelector('.dots') as HTMLElement | null;
    if (ty.ms < 0) continue;
    if (dots) dots.remove();
    if (mt) mt.textContent = partial(ty);
  }
  if (ended) nav.rerender();
  if (follow) toBottom();
}
const dotsHtml = () => `<span class="dots" aria-label="${esc(t('chat.writing'))}"><span class="xs muted">${esc(t('chat.writing'))}</span> <i></i><i></i><i></i></span>`;
function streamHtml(): string {
  if (!STREAM) return '';
  return `<div class="msg coach typing" data-stream aria-live="polite">${STREAM.text ? '' : dotsHtml()}<span class="mt">${esc(STREAM.text)}</span></div>`;
}
function streamUpdate() {
  const follow = nearBottom();
  const el = document.querySelector('[data-stream]') as HTMLElement | null; if (!el || !STREAM) return;
  if (STREAM.text) { const d = el.querySelector('.dots'); if (d) d.remove(); }
  const mt = el.querySelector('.mt'); if (mt) mt.textContent = STREAM.text;
  if (follow) toBottom();
}
on('typing-skip', el => { const id = el.dataset.msg!; if (TYPING[id]) { finishTyping(id); nav.rerender(); } });

/* ältere Überschriften in einfacher Sprache */
const titleOf = cardTitle; // Auftrag 51: eine Stelle (shared/texttidy.ts)
const KIND_IC: Record<string, string> = { warning: 'info', adjust: 'calendar', week: 'calendar', briefing: 'sun', session: 'check', info: 'info', proposal: 'wand', answer: 'chat' };
function msgHtml(m: any, latest: boolean): string {
  if (isTyping(m.id)) {
    const ty = TYPING[m.id]; const before = ty.ms < 0;
    return `<div class="msg coach typing" data-msg="${esc(m.id)}" data-act="typing-skip" role="button" tabindex="0" aria-live="polite" title="${esc(t('chat.tapAll'))}">${before ? dotsHtml() : ''}<span class="mt">${esc(before ? '' : partial(ty))}</span></div>`;
  }
  const cls = m.from === 'user' ? 'user' : `coach ${m.kind === 'warning' ? 'warning' : m.kind === 'adjust' ? 'adjust' : m.kind === 'proposal' || m.kind === 'proposal-local' ? 'proposal' : ''}`;
  // Auftrag 55 (B neu): jede Art hat ihr Symbol (Karte erkennbar ohne zu lesen), Titel fett und einzeilig
  const kindIc = newLook() ? (KIND_IC[m.kind] || (m.from === 'ai' ? 'wand' : 'chat')) : m.kind === 'warning' ? 'info' : m.kind === 'adjust' ? 'calendar' : m.from === 'ai' ? 'wand' : '';
  const head = m.from !== 'user' && m.title ? `<div class="h">${kindIc ? (newLook() ? `<span class="k-msg-ic" data-kind="${esc(m.kind || '')}">${ic(kindIc)}</span>` : ic(kindIc)) : ''}<span class="k-msg-t">${esc(titleOf(m.title))}</span></div>` : '';
  // Auftrag 21: jeder Vorschlag zeigt klar, was sich ändert (Einheit, von wann, nach wann)
  // Auftrag 32: der Vorschlag hängt an der Antwort selbst (eine Nachricht, ein „Übernehmen“); alte Vorschlags-Karten bleiben lesbar
  const hasProp = (m.kind === 'proposal' || m.kind === 'answer') && m.proposal && Array.isArray(m.proposal.changes);
  const propLines = hasProp ? [...new Set(((m.proposal.changes || []) as any[]).filter(c => c && c.kind === 'adjust' && c.data && c.data.what).map(c => String(c.data.what)))] : [];
  const propHead = hasProp && m.kind === 'answer' && m.propTitle && !propLines.length ? `<div class="xs" data-prop-title style="margin-top:6px"><b>${esc(m.propTitle)}</b></div>` : '';
  const propList = propLines.length && !(propLines.length === 1 && String(m.title || '').includes(propLines[0])) ? `<ul class="prop-list" data-prop-lines>${propLines.map(l => `<li>${esc(l)}</li>`).join('')}</ul>` : '';
  const prop = hasProp ? propHead + propList + (m.proposal.status === 'open'
    ? `<div class="row" style="margin-top:8px"><button class="btn sm" data-act="prop" data-id="${esc(m.id)}" data-ok="1">${esc(t('coach.accept'))}</button><button class="btn ghost sm" data-act="prop" data-id="${esc(m.id)}" data-ok="0">${esc(t('coach.reject'))}</button></div>`
    : `<div class="xs muted" style="margin-top:6px">${esc(m.proposal.status === 'superseded' ? 'Durch aktuelle Daten überholt' : m.proposal.status === 'accepted' ? t('coach.accepted') : t('coach.rejected'))}</div>`) : '';
  const acts = (m.actions || []).length && !m.actionsDone ? `<div class="suggest">${m.actions.map((a: ChatAction, i: number) => `<button class="btn sm ${i ? 'ghost' : ''}" data-act="chat-action" data-id="${esc(m.id)}" data-i="${i}">${esc(a.label)}</button>`).join('')}</div>` : m.actionsDone ? `<div class="xs muted" style="margin-top:6px">${esc(m.actionsDone)}</div>` : '';
  // Knöpfe einer Rückfrage: nur bei der letzten Nachricht aktiv (sonst gehört die Antwort nicht mehr dazu)
  const opts = (m.options || []).length && latest && !m.answered ? `<div class="suggest" data-chat-options>${m.options.map((o: Opt, i: number) => `<button class="btn sm ${i ? 'ghost' : ''}" data-act="chat-opt" data-id="${esc(m.id)}" data-i="${i}">${esc(o.label)}</button>`).join('')}</div>` : '';
  // automatische Änderungen von Engine und Analyse-Coach: Rückgängig direkt an der Nachricht
  const adjIds: string[] = (m.refs && m.refs.adjustmentIds) || [];
  const adjUndo = !m.undo && m.from !== 'user' && adjIds.length && adjIds.some(id => STATE.adjustments[id]) ? `<div class="row" style="margin-top:6px"><button class="btn ghost sm" data-act="chat-adj-undo" data-id="${esc(m.id)}">${ic('back')} ${esc(adjIds.every(id => !STATE.adjustments[id] || STATE.adjustments[id].undone) ? t('plan.redo') : t('chat.undo'))}</button></div>` : '';
  const undo = m.undo && !m.undone ? `<div class="row" style="margin-top:6px"><button class="btn ghost sm" data-act="chat-undo" data-id="${esc(m.id)}">${ic('back')} ${esc(t('chat.undo'))}</button></div>` : m.undone ? `<div class="xs muted" style="margin-top:6px">${esc(t('chat.undone'))}</div>` : '';
  const sugg = (m.suggestions || []).length && latest ? `<div class="suggest">${m.suggestions.map((s: string) => `<button class="chip" data-act="chat-say" data-text="${esc(s)}">${esc(s)}</button>`).join('')}</div>` : '';
  const pin = m.from !== 'user' ? `<button class="msg-pin ${m.pinned ? 'on' : ''}" data-act="chat-pin" data-id="${esc(m.id)}" aria-label="${esc(m.pinned ? t('chat.unpin') : t('chat.pin'))}" title="${esc(m.pinned ? t('chat.unpin') : t('chat.pin'))}">${ic('flag')}</button>` : '';
  const by = m.from === 'ai' && !m.title && m.kind === 'answer' ? `<div class="xs muted" data-by-ai>${esc(t('coach.byAi'))}</div>` : '';
  // Auftrag 46: Nachrichten von selbst (nicht Antworten): Kernaussage und höchstens 2 Sätze, Rest beim Antippen
  const full = coachText(m); const auto = m.from !== 'user' && (['briefing', 'session', 'adjust', 'week', 'warning', 'info'].includes(m.kind) || (m.kind === 'answer' && m.intent === 'today')); /* Auftrag 53 (AJ): Ablauf beim Antippen */ const sp = auto ? splitMsg(full) : { lead: full, more: '' };
  // Auftrag 47: Korrektur = dieselbe Nachricht mit kleinem „aktualisiert“ (auch bei älteren Texten mit „Neu bewertet:“)
  const upd = m.kind === 'session' && (!!m.updated || /^(?:Neu bewertet|Korrigiert):/.test(m.text || ''));
  return `<div class="msg ${cls}${m.pinned ? ' pinned' : ''}" data-msg="${esc(m.id)}"${m.unread ? ' data-unread' : ''}>${pin}${head}<span class="mt">${esc(sp.lead)}</span>${sp.more ? `<details class="more msg-more" data-msg-more data-key="mm-${esc(m.id)}"><summary>Details<span class="chev">${ic('down')}</span></summary><span class="mt">${esc(sp.more)}</span></details>` : ''}${by}${prop}${m.details?.length ? '<details class="more"><summary>Details zu den betroffenen Einheiten</summary><div class="body">'+m.details.map((x:string)=>'<p>'+esc(x)+'</p>').join('')+'</div></details>' : ''}${acts}${opts}${undo}${adjUndo}${sugg}<div class="time">${time(m.at)}${upd ? ' · <span data-updated>aktualisiert</span>' : ''}</div></div>`;
}

/* Was der Coach gerade sieht (Auftrag 7): die 3 wichtigsten Erkenntnisse der Analyse mit Begründung und Tipp.
   Derselbe Code läuft auf dem Server (morgens, nach neuen Einheiten, sonntags); hier wird er frisch berechnet. */
/* Auftrag 31: Ergebnis je Datenstand gemerkt. Nach einer Datenänderung erscheint sofort der letzte Stand; die neue Analyse läuft in einer
   Leerlaufzeit und ersetzt nur diese Karte (kein Neuzeichnen des ganzen Coachs, kein Rechnen beim Tab-Wechsel). */
let SEES: { d: any; html: string } | null = null;
let seesPending = false;
function seesCard(): string {
  const d = D();
  if (!SEES) SEES = { d, html: seesHtml(d) };            // allererstes Öffnen: einmal direkt (sonst springt die Seite)
  else if (SEES.d !== d && !seesPending) {
    seesPending = true;
    const ric = (window as any).requestIdleCallback as ((cb: () => void, o?: any) => number) | undefined;
    const run = () => {
      seesPending = false;
      const cur = D(); if (SEES && SEES.d === cur) return;
      const html = seesHtml(cur); const changed = !SEES || SEES.html !== html; SEES = { d: cur, html };
      const el = document.querySelector('[data-sees-wrap]');
      if (changed && el) { const follow = nearBottom(); el.innerHTML = nowrapRanges(html); if (follow) toBottom(); }
    };
    if (ric) ric(run, { timeout: 1500 }); else setTimeout(run, 120);
  }
  return `<div data-sees-wrap>${SEES.html}</div>`;
}
function seesHtml(d: any): string {
  let a: any; try { a = analyze(d.engine, 'view'); } catch (e) { return ''; }
  if (!a || !a.top.length) return '';
  const L = a.load;
  return `<div class="card sees" data-sees style="margin-top:var(--s3)"><div class="lbl">${esc(t('ana.title'))}</div>
    <ol class="sees-list">${a.top.map((i: any) => `<li class="tone-${i.tone}" data-insight="${esc(i.id)}"><b>${esc(i.title)}</b><div class="small">${esc(i.why)}</div><div class="small"><b>${esc(t('ana.tip'))}:</b> ${esc(i.tip)}</div></li>`).join('')}</ol>
    ${L && L.ctl != null ? `<ul class="load-lines xs muted" data-load-lines>${loadLines({ ...L, before: L.ctl28, span: 'in 4 Wochen' }).map(x => `<li><b>${esc(x.name)} ${esc(x.value)}</b> – ${esc(x.text)}</li>`).join('')}</ul>` : ''}</div>`;
}
/* Gerade aktuell: heutige Lage und offene Punkte */
function nowCard(open: any[]): string {
  const d = D();
  const today = findDay(d.today); // Auftrag 31: vorhandener Plan-Index (gleicher Plan mit Anpassungen), nicht bei jedem Öffnen neu aufbauen
  const list = today ? today.sessions.filter((s: any) => s.sport !== 'rest' && !s.cancelled) : [];
  const done = list.filter((s: any) => ((STATE.sessions || {})[s.id] || {}).completed).length;
  const R = d.readiness; const lvl = d.ill ? t('chat.now.sick') : R && R.level < 3 ? [t('chat.now.green'), t('chat.now.yellow'), t('chat.now.red')][R.level] : '';
  const line = list.length ? `${t('chat.now.today')}: ${sameCount(list.map((s: any) => shortTitle(s.title))).join(', ')}${done ? ` (${done}/${list.length} ${t('chat.now.done')})` : ''}` : t('chat.now.rest');
  return `<div class="card now-card" data-now><div class="spread"><b>${esc(t('chat.now.title'))}</b>${lvl ? pill(lvl, R && R.level === 0 ? 'good' : R && R.level === 1 ? 'warn' : 'bad') : ''}</div>
    <div class="small">${esc(line)}</div>${open.length ? `<div class="small" data-now-open>${esc(t('chat.now.open', { n: open.length }))}: ${open.map(m => `<button class="link" data-act="chat-jump" data-id="${esc(m.id)}">${esc((m.title || coachText(m) || '').slice(0, 50))}</button>`).join(' · ')}</div>` : ''}</div>`;
}

/* Auftrag 31: Gezeichnet werden nur die letzten 30 Einträge; ältere kommen beim Hochscrollen (oder Antippen) dazu, je 30. */
export const FEED_PAGE = 30;
let SHOW = FEED_PAGE;
/* Auftrag 43 (Vorschlag E): Plan-Nachrichten (Anpassungen) einer Woche zusammengefasst – „3 Plan-Anpassungen diese Woche“ zum Aufklappen.
   Die Gruppe steht an der Stelle der neuesten; enthält sie die letzte Nachricht oder eine ungelesene, ist sie offen. */
const weekOf = (at: number) => { const d = new Date(at); const day = (d.getDay() + 6) % 7; d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - day); return d.getTime(); };
function feedHtml(feed: any[], last: string | null): string {
  const isPlan = (f: any) => f.type !== 'line' && f.msg && f.msg.kind === 'adjust' && f.msg.from !== 'user';
  const byWeek = new Map<number, any[]>();
  feed.forEach(f => { if (isPlan(f)) { const k = weekOf(f.msg.at || 0); byWeek.set(k, [...(byWeek.get(k) || []), f]); } });
  const thisWeek = weekOf(Date.now());
  const out: string[] = [];
  feed.forEach(f => {
    if (!isPlan(f)) { out.push(f.type === 'line' ? `<div class="msg-line" data-line>${esc(f.line!)}</div>` : msgHtml(f.msg, f.msg.id === last)); return; }
    const k = weekOf(f.msg.at || 0); const list = byWeek.get(k)!;
    if (list.length < 2) { out.push(msgHtml(f.msg, f.msg.id === last)); return; }
    if (list[list.length - 1] !== f) return;   // Gruppe an der Stelle der neuesten
    const open = list.some((x: any) => x.msg.id === last || x.msg.unread);
    const label = k === thisWeek ? t('coach.planWeekNow', { n: list.length }) : t('coach.planWeek', { n: list.length, d: fmtDate(ymd(new Date(k))) });
    out.push(`<details class="msg coach adjust plan-week" data-plan-week ${open ? 'open' : ''}><summary class="h">${ic('calendar')}${esc(label)}<span class="chev">${ic('down')}</span></summary><div class="stack">${list.map((x: any) => msgHtml(x.msg, x.msg.id === last)).join('')}</div></details>`);
  });
  return out.join('');
}
/* Auftrag 48: angefangener Coach-Text bleibt (Tab-Wechsel, App-Wechsel, Neustart, Zurücksetzen der Ansicht); gesendet wird er geleert */
const COACH_DRAFT_KEY = 'ec_coach_draft';
let coachDraft = (() => { try { return storage.getItem(COACH_DRAFT_KEY) || ''; } catch (e) { return ''; } })();
if (typeof document !== 'undefined') document.addEventListener('input', e => { const el = e.target as HTMLElement | null; if (el && el.id === 'coach-in') coachDraft = (el as HTMLTextAreaElement).value; });
export function parkCoachDraft(): void {
  const el = document.getElementById('coach-in') as HTMLTextAreaElement | null; if (el) coachDraft = el.value;
  try { if (coachDraft.trim()) { if (storage.getItem(COACH_DRAFT_KEY) !== coachDraft) storage.setItem(COACH_DRAFT_KEY, coachDraft); } else if (storage.getItem(COACH_DRAFT_KEY) != null) storage.removeItem(COACH_DRAFT_KEY); } catch (e) { /* egal */ }
}
export function renderCoach(): string {
  if (!UI.coachVisit) SHOW = FEED_PAGE;   // neu im Coach: wieder nur die letzten 30
  const all = Object.values(STATE.coachMsgs || {}).filter((m: any) => m && !m.deleted) as any[];
  const seen = UI.coachSeenPrev || UI.coachSeenAt || 0;
  const { feed: fullFeed, archived } = arrangeFeed(all, Date.now(), seen, keepDays());
  const hidden = Math.max(0, fullFeed.length - SHOW);
  const feed = hidden ? fullFeed.slice(hidden) : fullFeed;
  const ai = aiState();
  const last = lastMsgId();
  const open = all.filter(m => isOpen(m)).sort((a, b) => b.at - a.at).slice(0, 3);
  // einmal nachsehen, ob es kostenlose KI gibt (danach nicht erneut, sonst zeichnet sich der Coach endlos neu)
  if (!isSyncOn() && !freePublicKnown()) loadFreePublic().then(v => { if (v && freeOffer()) nav.rerender(); });
  let h = nowCard(open) + (freeOffer() ? freeConsentHtml('card') : '') + seesCard();
  h += `<div class="spread" style="margin:var(--s3) 0;flex-wrap:wrap;gap:6px"><span class="xs muted" style="flex:1 1 160px">${esc(ai.tier === 'claude' ? t('coach.aiMode') : ai.tier === 'free' ? t('coach.freeAiMode') : t('coach.freeMode2'))}</span><span class="row nowrap" style="gap:4px"><button class="btn ghost sm" data-act="chat-history" aria-label="${esc(t('chat.history'))}">${ic('doc')} ${esc(t('chat.history'))}${archived.length ? ` (${archived.length})` : ''}</button><button class="btn ghost sm" data-act="notes-open" aria-label="${esc(t('coach.notes'))}">${ic('user')} ${esc(t('coach.notesShort'))}</button></span></div>`;
  h += `<div class="feed">${hidden ? `<button class="btn ghost sm feed-more" data-act="feed-more" data-feed-more>${esc(t('chat.older', { n: hidden }))}</button>` : ''}${feed.length ? feedHtml(feed, last) : STREAM ? '' : empty(t('coach.empty'))}${streamHtml()}</div>`;
  const dlg = STATE.chatDialog || {};
  const quick = quickOptions(D().engine, dlg).slice(0, 5);
  h += `<div class="coach-dock" data-coach-dock><div class="chips quick scroll-x" data-quick>${quick.map(q => `<button class="chip" data-act="chat-say" data-text="${esc(q.say)}">${esc(q.label)}</button>`).join('')}</div>`;
  h += `<div class="composer"><textarea id="coach-in" rows="1" placeholder="${esc(t('coach.ask'))}" aria-label="${esc(t('coach.ask'))}">${esc(coachDraft)}</textarea><button class="btn" data-act="coach-send" aria-label="${esc(t('coach.send'))}">${ic('right')}</button></div>`;
  if (ai.tier === 'claude') h += `<div class="xs muted dock-note">${esc(t('coach.aiCost', { used: ai.monthUsd.toFixed(2), budget: ai.budgetUsd.toFixed(2) }))}</div>`;
  else if (ai.tier === 'free' && ai.free) h += `<div class="xs muted dock-note" data-free-count>${esc(t('coach.freeAiToday', { n: ai.free.todayQuestions || 0, max: ai.free.maxPerDay || 30 }))}</div>`;
  else h += `<div class="hint dock-note"><button class="link" data-act="go-sub" data-sub="coachset">${esc(t('coach.aiSettings'))}</button></div>`;
  return h + '</div>';
}
/* Ältere Nachrichten dazunehmen, ohne dass die gerade sichtbare Stelle springt (nur zeichnen, nichts neu rechnen) */
function showOlder(): void {
  const h0 = document.documentElement.scrollHeight, y0 = window.scrollY;
  SHOW += FEED_PAGE; nav.render();
  window.scrollTo(0, y0 + (document.documentElement.scrollHeight - h0));
}
on('feed-more', () => showOlder());
let userScrollAt = 0;
if (typeof window !== 'undefined') {
  const mark = () => { userScrollAt = performance.now(); };
  window.addEventListener('touchmove', mark, { passive: true }); window.addEventListener('wheel', mark, { passive: true });
  window.addEventListener('scroll', () => {
    if (UI.tab !== 'coach' || UI.sub || window.scrollY > 300 || performance.now() - userScrollAt > 800) return;
    if (document.querySelector('[data-feed-more]')) showOlder();
  }, { passive: true });
}
/* Auftrag 47 (6b): Schnellantworten beim Hochscrollen weg (mehr Platz zum Lesen), ganz unten oder beim Antippen des Eingabefelds wieder da.
   Das Eingabefeld und der Zähler bleiben. Auf sehr niedrigen Bildschirmen steht die Leiste im Text, dort bleibt alles wie es ist. */
let quickY = 0;
function showQuick(on: boolean): void {
  const root = document.documentElement; if (!root.classList || root.classList.contains('quick-off') === !on) return;
  const q = document.querySelector('[data-quick]') as HTMLElement | null;
  if (!on) { if (!q) return; root.style.setProperty('--qh', q.offsetHeight + (parseFloat(getComputedStyle(q).marginBottom) || 0) + 'px'); }
  root.classList.toggle('quick-off', !on);
}
if (typeof window !== 'undefined') {
  window.addEventListener('scroll', () => {
    const y = window.scrollY, up = y < quickY - 4, moved = Math.abs(y - quickY) > 4; if (moved) quickY = y;
    if (UI.tab !== 'coach' || UI.sub) return;
    const rest = document.documentElement.scrollHeight - y - window.innerHeight;
    if (rest < 60) showQuick(true); else if (up && rest > 100 && window.innerHeight > 520) showQuick(false);
  }, { passive: true });
  document.addEventListener('focusin', e => { if ((e.target as HTMLElement)?.id === 'coach-in') showQuick(true); });
  document.addEventListener('pointerdown', e => { if ((e.target as HTMLElement)?.id === 'coach-in') showQuick(true); });
}
/* Auftrag 31: in einer Leerlaufzeit vorrechnen, was der Coach beim Öffnen braucht (geprüfte Texte der sichtbaren Nachrichten,
   „Was der Coach gerade sieht“). Ändert nichts, füllt nur die Zwischenspeicher. */
export function warmCoach(): void {
  const d = D();
  if (!SEES || SEES.d !== d) SEES = { d, html: seesHtml(d) };
  const all = Object.values(STATE.coachMsgs || {}).filter((m: any) => m && !m.deleted) as any[];
  const { feed } = arrangeFeed(all, Date.now(), UI.coachSeenPrev || UI.coachSeenAt || 0, keepDays());
  feed.slice(-FEED_PAGE).forEach(f => { if (f.msg) coachText(f.msg); });
}
/* Auftrag 55 (Fehlerart A16): Beim Öffnen beginnt die erste ungelesene (sonst die neueste) Nachricht direkt unter dem Kopf –
   nie halb darunter. Darunter folgen die neueren bis zum Eingabefeld. */
export function scrollCoachOpen() {
  showQuick(true);
  const all = [...document.querySelectorAll('.feed [data-msg]')] as HTMLElement[]; if (!all.length) return;
  // neu = die ungelesenen am Ende des Verlaufs (nach der letzten gelesenen); keine → unten bei der neuesten
  let i = all.length; while (i > 0 && all[i - 1].hasAttribute('data-unread')) i--;
  const target = all[Math.min(i, all.length - 1)];
  const head = document.querySelector('.top') as HTMLElement | null; const hb = head ? head.getBoundingClientRect().bottom : 0;
  const max = document.documentElement.scrollHeight - window.innerHeight;
  window.scrollTo(0, Math.max(0, Math.min(max, target.getBoundingClientRect().top + window.scrollY - hb - 12)));
}
export function scrollCoachBottom() { showQuick(true); const f = document.querySelector('.feed'); if (f) window.scrollTo(0, document.body.scrollHeight); }

/* ---------- Ausführen und Rückgängig ---------- */
function store() { return { state: STATE, profile: profile(), goals: STATE.goals, saveProfile: (p: any) => saveProfile(p) }; }
export function runOps(ops: Op[]): { undo: any; summary: string[] } {
  const st = store();
  const res = applyOps(st, ops, Date.now(), todayStr());
  if (res.adjChanged) rebuildPlanIndex();
  saveState(); invalidate();
  if (res.replan) replanFuture(res.replan, t('chat.replanWhy'));
  return { undo: res.undo, summary: res.summary };
}
/* Auftrag 27: „Ich bin krank“, „Wieder gesund“, „Doch noch krank“, „Wieder schmerzfrei“ (Heute) laufen über denselben Weg wie der Coach:
   gemeinsame Aktion (shared/coach/ops), Coach-Nachricht mit Rückgängig (wird synchronisiert, auf allen Geräten gleich) und Bestätigung. */
export function healthAction(ops: Op[], text: string): void {
  const r = runOps(ops);
  const now = Date.now(); const id = `msg-h-${now}`;
  // Auftrag 56 (6): gleich darunter „War ein Versehen“ – nimmt nach kurzer Vorschau alles zurück
  STATE.coachMsgs[id] = { id, at: now, date: todayStr(), kind: 'answer', from: 'coach', intent: 'health', text, undo: r.undo, ...(hasUndo(r.undo) ? { options: [{ label: t('chat.mistake'), say: t('chat.mistake') }] } : {}) };
  saveState(); invalidate(); nav.rerender();
  toast(text, { label: t('chat.undo'), run: () => undoMsg(id) });
}
function undoMsg(id: string): void {
  const m = STATE.coachMsgs[id]; if (!m || !m.undo || m.undone) return;
  undoOps(store(), m.undo);
  rebuildPlanIndex(); STATE.coachMsgs[m.id] = { ...m, undone: true }; saveState(); invalidate();
  if ((m.undo.rules || []).length || m.undo.goal || (m.undo.injury && m.undo.injury.rules.length)) replanFuture(t('chat.undoneReplan'), t('chat.replanWhy'));
  nav.rerender(); toast(t('chat.undone'));
}
function addMsgs(list: any[]) { list.forEach(m => { STATE.coachMsgs[m.id] = m; }); saveState(); nav.rerender(); scrollCoachBottom(); }
/* Frage beantworten: mit aktivem KI-Coach über den Server, sonst lokal mit der Gesprächsführung */
let busy = false;
let FELL_BACK = false;
export async function ask(text: string, el?: HTMLButtonElement, o: { local?: boolean } = {}) {
  text = text.trim(); if (!text || busy) return;
  busy = true;
  try {
    const now = Date.now();
    // alte Knöpfe sind beantwortet
    const last = lastMsgId(); if (last && STATE.coachMsgs[last] && STATE.coachMsgs[last].options) STATE.coachMsgs[last] = { ...STATE.coachMsgs[last], answered: true, pendingOpen: false };
    const userMsg = { id: `msg-u-${now}`, at: now, date: todayStr(), kind: 'user', from: 'user', text };
    // Auftrag 46 (Vorschlag O): Wetter kennt nur die App (Vorhersage im Browser), die KI auf dem Server nicht
    const weatherQ = WEATHER_Q.test(text);
    // Auftrag 56 (6): Rücknahme einer Coach-Aktion („war ein Versehen“, „ich bin doch gesund“) übernimmt immer die App selbst
    if (!o.local && !weatherQ && aiState().chatActive && !(STATE.chatDialog && STATE.chatDialog.pending) && !retractTarget(STATE, now, text)) {
      if (el) el.disabled = true;
      // Frage sofort zeigen, Antwort als Strom (Auftrag 12); ohne Strom die bisherige Anfrage
      try {
        if (!await syncNow()) throw new Error('Aktuelle Daten noch nicht synchronisiert.');
      STATE.coachMsgs[userMsg.id] = userMsg; STREAM = { text: '' }; nav.rerender(); toBottom();
        let last: any = null;
        try { last = await apiStream('/api/coach/chat/stream', { text }, o => { if (!STREAM) return; if (o.t === 'delta') { STREAM.text += o.text; streamUpdate(); } else if (o.t === 'reset') { STREAM.text = ''; streamUpdate(); } }); }
        catch (e: any) { if (e && e.status && e.status !== 404) throw e; last = null; }
        if (!last) { const r = await apiCall('POST', '/api/coach/chat', { text }); last = { t: 'done', ...r }; }
        if (last.t !== 'done') throw new Error(last.error || 'Fehler');
        const streamed = !!(STREAM && STREAM.text); STREAM = null; delete STATE.coachMsgs[userMsg.id];
        const ms = (last.messages || []) as any[];
        // schon gestreamte KI-Antwort sofort ganz zeigen, alles andere (Hinweise, Vorschläge, Antwort ohne Strom) tippt sich auf
        ms.filter(m => m.from !== 'user').forEach(m => { if (!(streamed && /^msg-ai-/.test(m.id))) typeMsg(m.id, coachText(m)); });
        addMsgs(ms); if (last.applied) await syncNow(); loadAiState().then(() => nav.rerender()); return;
      }
      catch (e) { STREAM = null; delete STATE.coachMsgs[userMsg.id]; /* ohne Verbindung, Kontingent leer oder Fehler: der Regel-Coach antwortet */ if (!FELL_BACK) { FELL_BACK = true; toast(t('coach.freeFallback')); } loadAiState().then(() => nav.rerender()); } finally { if (el) el.disabled = false; }
    }
    invalidate(); const d = D();
    const reg = weatherQ && d.profile ? (d.profile as any).region : null; const ctx = weatherQ && reg ? { ...d.engine, weather: [d.today, addDays(d.today, 1)].map(x => weatherFor(reg, x)).filter(Boolean) as any[] } : d.engine;
    const { reply, dialog } = converse(ctx, STATE.chatDialog || {}, text, { scores: d.scores, prognosis: d.prognosis, form: d.form });
    STATE.chatDialog = dialog;
    const msg: any = { id: `msg-a-${now}`, at: now + 1, date: todayStr(), kind: reply.intent === 'safety' ? 'warning' : 'answer', from: 'coach', chat: true, intent: reply.intent, text: reply.text, options: reply.options || [], suggestions: reply.suggestions || [], pendingOpen: !!reply.pending,
      // Auftrag 32: Angebot der Tagesentscheidung bleibt an der Nachricht (gilt bis Ja/Nein; Folgefragen beziehen sich darauf)
      ...(reply.offer ? { offer: reply.offer } : {}), ...(reply.decision ? { decision: reply.decision } : {}) };
    if ((reply as any).go) msg.options = [{ label: t('chat.open'), say: '', go: (reply as any).go }, ...msg.options];
    if (reply.apply && reply.apply.length) { const r = runOps(reply.apply); if (hasUndo(r.undo)) msg.undo = r.undo; }
    typeMsg(msg.id, coachText(msg));
    addMsgs([userMsg, msg]);
  } finally { busy = false; }
}
on('coach-send', async el => {
  const ta = document.getElementById('coach-in') as HTMLTextAreaElement; const text = ta.value; ta.value = ''; coachDraft = ''; parkCoachDraft();
  await ask(text, el as HTMLButtonElement);
});
on('chat-say', el => ask(el.dataset.text || ''));
// Auftrag 19: von anderen Ansichten (z. B. „Schmerzen / verletzt“ auf Heute) direkt in den Coach, mit der Gesprächsführung der App
on('coach-ask', el => { const text = el.dataset.text || ''; nav.go('coach'); ask(text, undefined, { local: true }); });
on('chat-opt', el => {
  const m = STATE.coachMsgs[el.dataset.id!]; const o: any = m && (m.options || [])[+el.dataset.i!]; if (!o) return;
  if (o.go) { STATE.coachMsgs[m.id] = { ...m, answered: true }; saveState(); const g = String(o.go); if (g.startsWith('session:')) { if (!openSession(g.slice(8))) openCustomById(g.slice(8)); return; } nav.go(g); return; }
  ask(o.say || o.label);
});
on('chat-undo', el => undoMsg(el.dataset.id!));
on('chat-adj-undo', el => {
  const m = STATE.coachMsgs[el.dataset.id!]; if (!m) return; const ids: string[] = (m.refs && m.refs.adjustmentIds) || [];
  const undo = !ids.every(id => !STATE.adjustments[id] || STATE.adjustments[id].undone);
  ids.forEach(id => { if (STATE.adjustments[id]) STATE.adjustments[id] = { ...STATE.adjustments[id], undone: undo }; });
  rebuildPlanIndex(); saveState(); invalidate(); nav.rerender(); toast(undo ? t('plan.undone') : t('plan.redone'));
});
on('chat-pin', el => { const m = STATE.coachMsgs[el.dataset.id!]; if (!m) return; STATE.coachMsgs[m.id] = { ...m, pinned: !m.pinned }; saveState(); nav.rerender(); });
on('chat-jump', el => { const n = document.querySelector(`[data-msg="${el.dataset.id}"]`); if (n) { n.scrollIntoView({ block: 'center' }); n.classList.add('hl'); } else openHistory(); });

/* Aktion aus einer älteren Antwort (Krankheit, Notiz, Plan-Konflikt) */
on('chat-action', el => {
  const m = STATE.coachMsgs[el.dataset.id!]; if (!m || !m.actions) return;
  const a: ChatAction = m.actions[+el.dataset.i!]; if (!a) return;
  const done = (txt: string) => { STATE.coachMsgs[m.id] = { ...m, actionsDone: txt }; saveState(); invalidate(); nav.rerender(); };
  const today = todayStr();
  if (a.kind === 'illness-start') { runOps([{ op: 'illness-start', date: today }]); done(t('chat.illStarted')); toast(t('ill.started')); return; }
  if (a.kind === 'illness-end') { runOps([{ op: 'illness-end', date: addDays(today, -1) }]); done(t('chat.illEnded')); toast(t('ill.ended')); return; }
  if (a.kind === 'add-note') {
    const p = profile(); p.notes = [...(p.notes || []), String(a.payload || '').slice(0, 200)]; saveProfile(p);
    const r = replanFuture(t('cons.reason'), t('cons.why', { list: a.payload }));
    done(r.ok ? t('chat.noteAddedReplan') : t('chat.noteAdded')); return;
  }
  if (a.kind === 'adjust') { if (!(a.payload || []).length) { done(t('chat.nothing')); return; } propose(a.payload, t('chat.adjusted')); done(t('chat.adjustedShort')); return; }
  if (a.kind === 'go') { done(t('chat.opened')); nav.go(String(a.payload)); return; }
  if (a.kind === 'say') { done(''); ask(String(a.payload || '')); return; }
  if (a.kind === 'rule-fix') { const msg = fixConflict('now', a.payload || {}); done(msg || t('chat.nothing')); return; }
});
on('prop', async el => {
  if (!isSyncOn()) {
    const m = STATE.coachMsgs[el.dataset.id!]; const p = m?.proposal; if (!p || p.status !== 'open') return;
    const accept = el.dataset.ok === '1';
    if (accept && (p.changes || []).some((c:any) => c.kind === 'adjust' && STATE.sessions[c.data?.sessionId]?.completed)) { toast('Diese Einheit ist inzwischen absolviert. Bitte einen aktuellen Vorschlag anfordern.'); return; }
    if (accept && p.evidenceSignature && p.evidenceSignature !== evidenceSignature(STATE, D().engine.baseWeeks)) { toast('Trainingsdaten geändert. Bitte den aktuellen Vorschlag prüfen.'); return; }
    // Auftrag 41: Zeitpunkt der Annahme (sonst wirkte ein Vorschlag ohne Zeitstempel vor allen späteren Änderungen, z. B. Lauftest 25.10.)
    const acceptedAt = Date.now();
    if (accept) (p.changes || []).forEach((c: any, i: number) => { if (c.kind === 'adjust') STATE.adjustments[c.key] = { ...c.data, createdAt: acceptedAt + i, accepted: true /* Auftrag 50: angenommen = eigene Entscheidung (gilt auch heute) */ }; else if (p.skillsOnly && c.kind === 'profile') saveProfile({ ...profile(), skills: { ...profile().skills, ...c.data.skills } }); });
    p.status = accept ? 'accepted' : 'rejected'; rebuildPlanIndex(); saveState(); invalidate(); nav.rerender(); return;
  }
  // Auftrag 51 (AF): Vorschläge, die die App selbst erzeugt („Test fällig“ → Test einplanen), erst zum Server bringen
  try { if (/^msg-testdue-/.test(el.dataset.id || '')) await syncNow(); await apiCall('POST', '/api/coach/proposal/' + el.dataset.id, { accept: el.dataset.ok === '1' }); await syncNow(); toast(el.dataset.ok === '1' ? t('coach.accepted') : t('coach.rejected')); }
  catch (e) { toast((e as Error).message); }
});

/* ---------- Verlauf (alles, auch Archiviertes), durchsuchbar ---------- */
let Q = '';
function historySheet(): string {
  const list = searchMsgs(Object.values(STATE.coachMsgs || {}), Q).slice(0, 200);
  let lastDate = '';
  return `<div class="stack" data-history><input class="inp" id="hist-q" data-ch="hist-q" placeholder="${esc(t('chat.search'))}" value="${esc(Q)}" aria-label="${esc(t('chat.search'))}">
    ${list.length ? list.map(m => { const dt = ymd(new Date(m.at)); const head = dt !== lastDate ? `<div class="lbl" style="margin-top:var(--s2)">${esc(dowShort(dt))} ${esc(fmtDate(dt))}</div>` : ''; lastDate = dt; return `${head}<div class="hist-item ${m.from === 'user' ? 'user' : ''}"><b>${esc(m.from === 'user' ? t('chat.you') : m.title || t('coach.title'))}</b> ${esc(coachText(m))}</div>`; }).join('') : empty(t('chat.historyEmpty'))}</div>`;
}
function openHistory() { openSheet(t('chat.history'), historySheet); }
on('chat-history', () => { Q = ''; openHistory(); });
onChange('hist-q', el => { Q = (el as HTMLInputElement).value; refreshSheet(); });

/* Langzeit-Notizen des Coachs: sichtbar und löschbar */
function notesSheet(): string {
  const notes = Object.values(STATE.coachNotes || {}).filter((n: any) => n && !n.deleted) as any[];
  return `<div class="stack"><div class="hint">${esc(t('coach.notesHint'))}</div>${notes.length ? `<div class="list">${notes.map(n => `<div class="li"><span class="grow">${esc(n.text)}<br><span class="s">${fmtDate(ymd(new Date(n.createdAt)))}</span></span><button class="btn danger sm" data-act="note-del" data-id="${esc(n.id)}">${esc(t('common.delete'))}</button></div>`).join('')}</div>` : empty(t('coach.noNotes'))}
    <div class="row"><input class="inp grow" id="note-new" placeholder="${esc(t('coach.notePh'))}"><button class="btn" data-act="note-add">${ic('plus')}</button></div></div>`;
}
on('notes-open', () => openSheet(t('coach.notes'), notesSheet));
on('note-del', el => { const n = STATE.coachNotes[el.dataset.id!]; if (n) { STATE.coachNotes[n.id] = { ...n, deleted: true }; saveState(); refreshSheet(); } });
on('note-add', () => {
  const inp = document.getElementById('note-new') as HTMLInputElement; const text = inp.value.trim(); if (!text) return;
  const id = 'note-' + Date.now(); STATE.coachNotes[id] = { id, text: text.slice(0, 200), createdAt: Date.now(), from: 'user' }; saveState(); refreshSheet();
});

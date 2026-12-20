import { storage, storageMessage, STORAGE_TAB } from './persistence';
import { storage as localStorage } from "./persistence";
/* Einstieg: Tabs (Heute, Plan, Coach, Fortschritt, Mehr), Unterseiten unter „Mehr“, Aktionen, Deep Links. */
import { guardLeave, hasDraft } from './staged';
import { coldStartView, markLeft, shouldResetOnReturn, resetViewState, noteDeepLink } from './startview';
import { parkCustomDraft } from './views/custom';
import { parkCoachDraft } from './views/coach';
import { morph } from './morph';
import { STATE, UI, HAS_PLAN, findDay, saveState, saveUi, refreshStoredState, rebuildPlanIndex, readPlan, replacePlanInPlace, dataVersion } from './store';
import { esc, todayStr, addDays, nowrapRanges, dowLong, fmtDate } from './util';
import { validDate } from '../../shared/load';
import { t } from '../../shared/i18n';
import { ACTIONS, CHANGE, INPUT, on, ic, closeSheet, sheetOpen, subOpen, closeSub, safeBlock, safeRun, refreshSheet, onSheetClose, tfFill } from './kit';
import { undoBegin, undoEnd, undoToast, undoCount, clearUndo, updateUndoSlots, type UTg, type UToken } from './undo';
import { icFill } from './icons';
import { CHARTS, chartTap } from './charts';
import { applyLook, lookFromUrl, newLook, LOOK_ALLOWED, setLookPreview } from './look';
import { renderDesign } from './views/design';
import { effStatus } from './domain';
import { D, invalidate } from './data';
import './sync';
import { renderHeute } from './views/heute';
import { renderPlan, scrollToPlanDay, centerWeekBar } from './views/plan';
import { renderCoach, scrollCoachOpen, healthAction, warmCoach } from './views/coach';
import { currentTrends } from './views/trends';
import { renderFortschritt } from './views/fortschritt';
import { renderMehr, resetMehrSearch } from './views/mehr';
import { renderLexikon, setLexiconQuery } from './views/lexikon';
import { renderWerte, openCheckin } from './views/werte';
import { renderStrength } from './views/strength';
import {renderTrainingTemplates,openTemplatePicker,openSessionPrescriptionEditor} from './views/templates';
import { renderEssen } from './views/essen';
import { renderProfil } from './views/profil';
import { renderVerbindungen, handleOAuthReturn, loadConnections } from './views/verbindungen';
import { applyTheme, renderZonen, renderMitteilungen, renderDarstellung, renderCoachSet, renderEinheiten, renderSprache } from './views/einstellungen';
import { renderDaten, resetDatenCache, renderKonto, renderUeber, renderBetreiber } from './views/daten';
import { renderWettkampf } from './views/wettkampf';
import { renderBeruecksichtigungen, renderAusruestung } from './views/beruecksichtigungen';
import { focusFeedback } from './views/feedback';
import { takeInviteFromUrl, pendingInvite, inviteHtml, introStep, introHtml, maybeWhatsNew, loadRecoveryStatus } from './views/intro';
import { renderFeedback } from './views/feedback';
import { renderOnboarding, renderWelcome } from './views/onboarding';
import './views/session';
import './views/custom';
import './views/planedit';
import { checkForUpdate, startPwa } from './pwa';
import { initErrorLog } from './errlog';
import { nav } from './nav';
import { initTabLens } from './tablens';
import { calibrateIfDue, planRulesOnStart } from './replan';
import { toast } from './toast';
import { APP, FEATURES, STORAGE } from './config';
import { isSyncOn, loadAiState, loadMe, entitled, onSynced, me, aiState, retrySync, ensurePush, onPushChange } from './sync';
/* Auftrag 29: „Erneut versuchen“ in der Abgleich-Meldung */
on('sync-retry', () => { void retrySync().then(ok => toast(ok ? 'Alles gesichert.' : 'Noch nicht gesichert – ich versuche es automatisch weiter. Deine Einträge bleiben auf dem Gerät.')); });
import { checkSwimSkill, checkTestResult } from './testupdate';

initErrorLog();
const storageBanner = document.createElement('div');
storageBanner.id = 'storage-status'; storageBanner.setAttribute('role', 'status');
storageBanner.className = 'banner warn'; storageBanner.hidden = true; // Auftrag 26: versteckt starten, sonst erschien sie beim ersten Laden sofort
/* Auftrag 26: „Wird gespeichert“ erschien bei jedem Speichern für Sekundenbruchteile über dem Inhalt und schob ihn 46 px nach unten
   (Sprung beim Start). Jetzt erst, wenn das Speichern länger als 1,5 s dauert; Fehler und Sperre sofort. */
let pendingSince = 0, pendingTimer = 0;
const updateStorageBanner = () => {
  const st = storage.status;
  storageBanner.dataset.status = st; // für Tests und Hilfsmittel: genauer Speicherstand, auch während die Leiste noch wartet
  if (st === 'pending') {
    if (!pendingSince) { pendingSince = Date.now(); clearTimeout(pendingTimer); pendingTimer = window.setTimeout(updateStorageBanner, 1600); }
    if (Date.now() - pendingSince < 1500) { if (storageBanner.hidden) return; }
  } else { pendingSince = 0; clearTimeout(pendingTimer); }
  storageBanner.textContent = storageMessage(); storageBanner.hidden = st === 'saved';
  if (storage.status === 'error') {
    const button = document.createElement('button'); button.className = 'btn'; button.textContent = 'Backup exportieren';
    button.onclick = () => nav.go('daten'); storageBanner.appendChild(button);
  }
};
document.body.insertBefore(storageBanner, document.getElementById('app'));
const syncBanner = document.createElement('div'); syncBanner.id = 'global-sync-status'; syncBanner.className = 'banner warn'; syncBanner.hidden = true; syncBanner.setAttribute('role','status');
const syncLabel = document.createElement('span'); syncLabel.setAttribute('data-global-sync-label',''); syncBanner.appendChild(syncLabel); document.body.insertBefore(syncBanner, document.getElementById('app'));
storage.onChange = updateStorageBanner; updateStorageBanner();
let knownPlan = JSON.stringify(readPlan());
let otherTabRender = false;
const refreshFromOtherTab = async () => {
  try {
    await storage.refresh();
    if (refreshStoredState()) {
      const plan = readPlan(), raw = JSON.stringify(plan);
      if (plan && raw !== knownPlan) { knownPlan = raw; replacePlanInPlace(plan); }
      rebuildPlanIndex(); invalidate();
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '')) otherTabRender = true;
      else nav.rerender();
    }
  } catch (_) { storage.block('ec_state_v2'); }
};
window.addEventListener('storage', e => { if (e.key === STORAGE.state || e.key === STORAGE.plan) void refreshFromOtherTab(); });
if ('BroadcastChannel' in window) {
  const channel = new BroadcastChannel('stamio-storage');
  channel.onmessage = e => { if (e.data?.tab !== STORAGE_TAB) void refreshFromOtherTab(); };
}

document.addEventListener('focusout', () => { if (otherTabRender) { otherTabRender = false; setTimeout(() => nav.rerender(), 0); } });

type Tab = 'heute' | 'plan' | 'coach' | 'fortschritt' | 'mehr';
const TABS: { id: Tab; icon: string; render: () => string }[] = [
  { id: 'heute', icon: 'sun', render: renderHeute },
  { id: 'plan', icon: 'calendar', render: renderPlan },
  { id: 'coach', icon: 'chat', render: renderCoach },
  { id: 'fortschritt', icon: 'trend', render: renderFortschritt },
  { id: 'mehr', icon: 'grid', render: renderMehr }
];
const SUBS: Record<string, () => string> = {
  lexikon: renderLexikon, strength: renderStrength, vorlagen: renderTrainingTemplates, werte: renderWerte, essen: renderEssen, profil: renderProfil, verbindungen: renderVerbindungen,
  daten: renderDaten, konto: renderKonto, ueber: renderUeber, betreiber: renderBetreiber, zonen: renderZonen, ausruestung: renderAusruestung,
  mitteilungen: renderMitteilungen, darstellung: renderDarstellung, coachset: renderCoachSet, einheiten: renderEinheiten, sprache: renderSprache, wettkampf: renderWettkampf, onboarding: renderOnboarding, beruecksichtigungen: renderBeruecksichtigungen, feedback: renderFeedback,
  // Auftrag 55: Baukasten (#/design) nur in der Test-Umgebung
  ...(LOOK_ALLOWED ? { design: renderDesign } : {})
};
/* Unterseiten, die auch ohne Plan erreichbar sind (Start, Verbinden) */
const NO_PLAN_SUBS = new Set(['onboarding', 'daten', 'konto', 'ueber', 'verbindungen', 'feedback', 'lexikon', ...(LOOK_ALLOWED ? ['design'] : [])]);
/* Auftrag 25: alte Namen (Links aus Mitteilungen, gespeicherter Zustand) führen auf die neue Seite; „einstellungen“ ist jetzt die Gruppe im Mehr-Tab */
const SUB_ALIAS: Record<string, string | null> = { einstellungen: null, settings: null, generator: null, notify: 'mitteilungen', ki: 'coachset' };

/* Alter UI-Zustand: view = heute|plan|werte|fortschritt|essen */
if (!UI.tab) {
  const v = UI.view;
  if (v === 'werte' || v === 'essen') { UI.tab = 'mehr'; UI.sub = v; } else UI.tab = TABS.some(x => x.id === v) ? v : 'heute';
}
if (!TABS.some(x => x.id === UI.tab)) UI.tab = 'heute';
if (UI.sub && UI.sub in SUB_ALIAS) UI.sub = SUB_ALIAS[UI.sub];
if (UI.sub && !SUBS[UI.sub]) UI.sub = null;

const byId = (id: string) => document.getElementById(id)!;
/* Auftrag 18: mit Sync erst nach dem ersten Abgleich automatisch am Plan ändern (Schwimm-Stufe, Kalibrierung) */
let autoReady = !isSyncOn();

function coachUnread(): number {
  const seen = UI.coachSeenAt || 0;
  return Object.values(STATE.coachMsgs || {}).filter((m: any) => m && !m.deleted && !m.folded && m.from !== 'user' && (m.at || 0) > seen).length;
}

function topTitle(): { sub: string | null; title: string } {
  const sub = UI.tab === 'mehr' || !HAS_PLAN ? UI.sub : null;
  return { sub, title: sub === 'vorlagen' ? 'Trainingsvorlagen' : sub ? t('sub.' + sub, { app: APP.name }) : HAS_PLAN ? t('tab.' + UI.tab) : APP.name };
}
/* Auftrag 55 (B neu): großer Titel am Anfang der Seite (wie iOS); beim Scrollen erscheint er klein im Kopf (html[data-scrolled]).
   Für Vorlesen steht der Titel weiter als Überschrift im Kopf, der große ist nur Bild (aria-hidden). */
function largeTitle(): string {
  if (!newLook() || !HAS_PLAN) return '';
  const { sub, title } = topTitle();
  const kicker = !sub && UI.tab === 'heute' ? `${dowLong(D().today)}, ${fmtDate(D().today)}` : '';
  return `<div class="lt-wrap" data-lt aria-hidden="true">${kicker ? `<div class="lt-sub">${esc(kicker)}</div>` : ''}<div class="lt">${esc(title)}</div></div>`;
}
function markScrolled() { if (!newLook()) { delete document.documentElement.dataset.scrolled; return; } const lt = document.querySelector('[data-lt]') as HTMLElement | null; const on = !lt || window.scrollY > lt.offsetTop + lt.offsetHeight - 56; if (on) document.documentElement.dataset.scrolled = ''; else delete document.documentElement.dataset.scrolled; }
window.addEventListener('scroll', markScrolled, { passive: true });
function renderTop() {
  const { sub, title } = topTitle();
  morph(byId('top'), sub
    ? `<button class="icon-btn" data-act="back" aria-label="${esc(t('common.back'))}">${ic('back')}</button><h1 class="top-title">${esc(title)}</h1><span style="width:40px"></span>`
    : `<h1 class="top-title"><img class="mark" src="icons/icon-192.png" alt="" aria-hidden="true" draggable="false" width="26" height="26">${esc(title)}</h1>${HAS_PLAN && UI.tab === 'heute' ? `<button class="icon-btn" data-act="checkin-open" aria-label="${esc(t('heute.enterValues'))}">${ic('heart')}</button>` : '<span style="width:40px"></span>'}`);
  document.title = sub || UI.tab !== 'heute' ? `${title} · ${APP.name}` : APP.name;
}
function renderTabs() {
  if (!HAS_PLAN) { morph(byId('tabs'), ''); return; }
  const unread = coachUnread();
  morph(byId('tabs'), TABS.map(x => `<button class="tab ${UI.tab === x.id ? 'on' : ''}" data-act="go-tab" data-tab="${x.id}" ${UI.tab === x.id ? 'aria-current="page"' : ''}>${icFill(x.icon)}<span>${esc(t('tab.' + x.id))}</span>${x.id === 'coach' && unread && UI.tab !== 'coach' ? `<i class="dot" aria-label="${esc(t('tab.unread', { n: unread }))}">${unread > 9 ? '9+' : unread}</i>` : ''}</button>`).join(''));
}

let softInserted: Element[] | null = null;
function render() {
  // Auftrag 30: Zähler für die Messung „ruhig nach App-Wechsel“ (Tests lesen ihn; kostet nichts)
  (window as any).__renders = ((window as any).__renders || 0) + 1;
  // Auftrag 18: automatische Plan-Änderungen erst nach dem ersten Abgleich (sonst überschreibt ein alter Stand auf dem Gerät den neueren Plan vom Server)
  safeRun('swim-skill', () => { if (HAS_PLAN && autoReady && checkSwimSkill()) saveState(); });
  // Auftrag 31: kein invalidate() mehr bei jedem Zeichnen – D() rechnet von selbst neu, wenn sich die Daten geändert haben
  // (Datenstand in store.ts). Neuzeichnen nach Aktionen (rerender) leert den Zwischenspeicher weiterhin.
  for (const k in CHARTS) delete (CHARTS as any)[k];
  document.body.classList.toggle('no-plan', !HAS_PLAN);
  // Auftrag 26: gleiche Ansicht nur angleichen (kein Flackern, Bilder und offene Bereiche bleiben), neue Ansicht neu aufbauen
  const viewId = UI.sub && (UI.tab === 'mehr' || !HAS_PLAN) ? UI.sub : UI.tab;
  setLookPreview(LOOK_ALLOWED && viewId === 'design');
  // Auftrag 28: ein Fehler in einer Ansicht zeigt nur dort „konnte nicht geladen werden“ – Tab-Leiste, andere Tabs und Mehr bleiben bedienbar
  const html = nowrapRanges(safeBlock(viewId || 'start', () => {
    if (!HAS_PLAN) return UI.sub && NO_PLAN_SUBS.has(UI.sub) ? SUBS[UI.sub]() : pendingInvite() ? inviteHtml() : introStep() ? introHtml() : renderWelcome();
    if (UI.tab === 'mehr' && UI.sub && SUBS[UI.sub]) return SUBS[UI.sub]();
    return TABS.find(x => x.id === UI.tab)!.render();
  }, true));
  const lt = largeTitle();
  const app = byId('app'), cur = app.firstElementChild as HTMLElement | null;
  if (cur && app.childElementCount === 1 && cur.classList.contains('view') && cur.dataset.view === viewId) morph(cur, lt + html, softInserted || undefined);
  else app.innerHTML = `<div class="view" data-view="${esc(viewId)}">${lt}${html}</div>`;
  tfFill(app);
  document.getElementById('app-startup')?.setAttribute('hidden', '');
  if (HAS_PLAN && UI.tab === 'coach') { if (!UI.coachVisit) { UI.coachSeenPrev = UI.coachSeenAt || 0; UI.coachVisit = true; } UI.coachSeenAt = Date.now(); saveUi(); } else if (UI.coachVisit) { UI.coachVisit = false; saveUi(); }
  // Letzte Bildschirme (für „Fehler melden“)
  const here = UI.sub && (UI.tab === 'mehr' || !HAS_PLAN) ? UI.sub : (HAS_PLAN ? UI.tab : 'start');
  const trail: string[] = UI.trail || []; if (trail[trail.length - 1] !== here && here !== 'feedback') { UI.trail = [...trail, here].slice(-6); saveUi(); }
  if (HAS_PLAN && UI.tab === 'plan' && !UI.sub) safeRun('week-bar', centerWeekBar);
  safeRun('top', renderTop); safeRun('scrolled', markScrolled); safeRun('tabs', renderTabs); safeRun('badge', updateBadge);
  if (HAS_PLAN) safeRun('tab-lens', initTabLens);
  if (HAS_PLAN) warmSoon();
}
/* Auftrag 31: Nach dem Zeichnen in einer Leerlaufzeit die anderen Tabs vorrechnen (Coach, Trends), damit auch das erste Öffnen nach einer
   Datenänderung schnell ist. Läuft nur, wenn sich der Datenstand seitdem geändert hat. */
let warmedVer = -1, warmPending = false;
function warmSoon() {
  if (warmPending || warmedVer === dataVersion()) return;
  warmPending = true;
  const run = () => {
    // Safari kennt kein requestIdleCallback: nach einer Pause, und nur wenn gerade nicht getippt/gescrollt wird
    if (performance.now() - lastTouch < 800 || typing()) { setTimeout(run, 800); return; }
    warmPending = false; if (warmedVer === dataVersion()) return;
    warmedVer = dataVersion();
    if (UI.tab !== 'coach') safeRun('warm-coach', warmCoach);
    if (UI.tab !== 'fortschritt') safeRun('warm-trends', () => { currentTrends(); });
  };
  const ric = (window as any).requestIdleCallback as ((cb: () => void, o?: any) => number) | undefined;
  if (ric) ric(run, { timeout: 3000 }); else setTimeout(run, 1200);
}
on('view-retry', () => { invalidate(); rerender(); });
function go(target: string, scroll?: string | null) {
  nav.seq++;
  let [a, b] = target.split(':');
  if (a in SUB_ALIAS && !b) { const to = SUB_ALIAS[a]; if (to) a = to; else { a = 'mehr'; } }
  // offene, nicht übernommene Änderungen (Auftrag 6): vor dem Verlassen nachfragen
  if (guardLeave(SUBS[a] && !b ? a : b && SUBS[b] ? b : a, () => go(target, scroll))) return;
  if (SUBS[a] && !b) { UI.tab = 'mehr'; UI.sub = a; }
  else { UI.tab = (TABS.some(x => x.id === a) ? a : 'heute') as Tab; UI.sub = b && SUBS[b] ? b : null; }
  if (UI.sub === 'daten' || UI.sub === 'konto' || UI.sub === 'betreiber') resetDatenCache();
  if (UI.tab === 'mehr' && !UI.sub) resetMehrSearch();
  if (UI.sub) pushSub(); else leaveSubHistory();
  saveUi(); render();
  if (scroll) { const el = document.getElementById(scroll); if (el) { el.scrollIntoView({ block: 'start' }); window.scrollBy(0, -70); return; } }
  if (UI.tab === 'plan' && !UI.sub && UI.planDate) { scrollToPlanDay(); return; }
  if (UI.tab === 'coach' && !UI.sub) { scrollCoachOpen(); return; }
  window.scrollTo(0, 0);
}
function rerender() { const y = window.scrollY; invalidate(); render(); window.scrollTo(0, y); }
/* Auftrag 26: Aktualisierung aus dem Hintergrund – gebündelt (ein Neuzeichnen je Bild), nie mitten in einer Eingabe */
let refreshFrame = 0, refreshLater = false;
const typing = () => /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '');
/* Auftrag 30: Angleichen aus dem Hintergrund in einer Leerlaufzeit (nicht während der Finger scrollt oder gleich nach der Rückkehr in die
   App), danach im nächsten Bild. Nur Geändertes wird angeglichen (morph), kein Neuaufbau. */
let lastTouch = 0, refreshIdle = false;
document.addEventListener('pointerdown', () => { lastTouch = performance.now(); }, { capture: true, passive: true });
document.addEventListener('scroll', () => { lastTouch = performance.now(); }, { capture: true, passive: true });
function refresh() {
  if (typing()) { refreshLater = true; return; }
  if (refreshFrame || refreshIdle) return;
  refreshIdle = true;
  const ric = (window as any).requestIdleCallback as ((cb: () => void, o?: any) => number) | undefined;
  const go = () => {
    if (performance.now() - lastTouch < 250) { setTimeout(go, 250); return; }   // Finger/Scrollen noch aktiv: kurz warten
    refreshIdle = false;
    refreshFrame = requestAnimationFrame(() => { refreshFrame = 0; if (typing()) { refreshLater = true; return; } softRerender(); });
  };
  if (ric) ric(go, { timeout: 1200 }); else setTimeout(go, 50);
}
/* Neue Daten aus dem Hintergrund gleiten an ihren Platz (240 ms) statt zu springen: Bausteine, die sich verschieben, starten an ihrer
   alten Position (FLIP), neu eingefügte blenden ein. Mit „Bewegung reduzieren“ ohne Animation. */
function softRerender() {
  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const view = byId('app').firstElementChild as HTMLElement | null;
  const canAnimate = !reduce && !!view && typeof (view as any).animate === 'function';
  const level1 = canAnimate ? Array.from(view!.children) as HTMLElement[] : [];
  const tracked: [HTMLElement, HTMLElement | null, number][] = [];
  for (const a of level1) { tracked.push([a, null, a.getBoundingClientRect().top]); for (const b of Array.from(a.children).slice(0, 30) as HTMLElement[]) tracked.push([b, a, b.getBoundingClientRect().top]); }
  softInserted = [];
  const inserted = softInserted;
  try { rerender(); } finally { softInserted = null; }
  if (!canAnimate) return;
  const moved = new Map<HTMLElement, number>();
  for (const [el, , top] of tracked) if (el.isConnected) moved.set(el, top - el.getBoundingClientRect().top);
  for (const [el, parent] of tracked) {
    const dy = (moved.get(el) || 0) - (parent ? moved.get(parent) || 0 : 0);
    if (Math.abs(dy) > 1) el.animate([{ transform: `translateY(${Math.round(dy)}px)` }, { transform: 'none' }], { duration: 240, easing: 'cubic-bezier(.2,.7,.3,1)' });
  }
  for (const el of inserted) if ((el as HTMLElement).animate) (el as HTMLElement).animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, easing: 'ease-out' });
}
document.addEventListener('focusout', () => { if (refreshLater) setTimeout(() => { if (!refreshLater || typing()) return; refreshLater = false; refresh(); }, 300); });
/* Auftrag 25: Zurück-Wischen (iPhone, App auf dem Homescreen) und Browser-Zurück. Eine Unterseite legt einen Verlaufseintrag an;
   Zurück schließt zuerst ein offenes Blatt, sonst geht es zur Liste „Mehr“. Höchstens ein Eintrag (2 Ebenen). */
let subPushed = false, skipPop = false;
function pushSub() { if (subPushed) return; try { history.pushState({ stamio: 'sub' }, ''); subPushed = true; } catch (e) { /* ohne Verlauf */ } }
window.addEventListener('popstate', () => {
  if (skipPop) { skipPop = false; return; }
  if (!subPushed) return;
  subPushed = false;
  if (sheetOpen()) { closeSheet(); if (UI.sub) pushSub(); return; }
  if (!UI.sub) return;
  nav.seq++;
  if (guardLeave('mehr', () => { UI.sub = null; saveUi(); render(); window.scrollTo(0, 0); })) { pushSub(); return; }
  UI.sub = null; saveUi(); render(); window.scrollTo(0, 0);
});
function leaveSubHistory() { if (subPushed) { subPushed = false; skipPop = true; try { history.back(); } catch (e) { skipPop = false; } } }
nav.render = render; nav.rerender = rerender; nav.refresh = refresh; nav.go = go;

/* ---------- Aktionen ---------- */
on('go-tab', el => { if (sheetOpen()) closeSheet(); const tab = el.dataset.tab!; if (tab === UI.tab && !UI.sub) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; } if (tab === 'plan') UI.planDate = null; go(tab); });
on('lex', el => { if (sheetOpen()) closeSheet(); setLexiconQuery(el.dataset.q || ''); go('lexikon'); });
on('go-sub', el => { if (sheetOpen()) closeSheet(); go(el.dataset.sub!); });
on('back', () => { if (guardLeave('mehr', () => ACTIONS.back(document.body, new Event('click') as any))) return; nav.seq++; leaveSubHistory(); UI.sub = null; saveUi(); render(); window.scrollTo(0, 0); });
// Auftrag 27: Gesundheits-Knöpfe über den gemeinsamen Weg (views/coach.ts healthAction, shared/coach/ops): Phasen werden frisch aus STATE
// gesucht (nie aus dem Zwischenspeicher), alle laufenden Phasen enden, Rückgängig über Bestätigung und Coach-Nachricht.
on('ill-start', () => healthAction([{ op: 'illness-start', date: todayStr() }], t('ill.started')));
on('ill-end', () => healthAction([{ op: 'illness-end', date: addDays(todayStr(), -1) }], t('ill.ended')));
on('ill-reopen', () => healthAction([{ op: 'illness-reopen' }], t('ill.reopened')));
on('inj-end', () => healthAction([{ op: 'injury-end' }], t('inj.ended')));
on('reload', () => location.reload());

/* ---------- Auftrag 37: Rückgängig für jede Änderung an einer Einheit ----------
   Vor dem Handler den Stand der Einheit merken (Knöpfe/Felder mit data-tk/data-tid bzw. data-sid), danach vergleichen. Beim Tippen gilt der
   Stand vor dem ersten Zeichen (Werte werden schon beim Tippen gesichert). Löschen und „Wie geplant gemacht“: sofort Hinweis mit
   „Rückgängig“; im Fenster eines Teils: ein Hinweis beim Schließen (ablaufui.ts); sonst „Geändert“ bzw. die Meldung des Handlers mit „Rückgängig“. */
const NO_UNDO = new Set(['wm-redo', 'undo-one', 'sess-open', 'fetch-now', 'ab-open', 'ab-add', 'sub-close', 'sheet-close', 'missed-open', 'lex']);
const UNDO_LABEL: Record<string, string> = { 'iv-del': 'Wiederholung gelöscht', 'iv-set-del': 'Satz gelöscht', 'sec-del': 'Abschnitt gelöscht', 'fd-ex-del': 'Übung gelöscht', 'fd-split-del': 'Split gelöscht', 'fd-asplanned': 'Wie geplant eingetragen', 'iv-reset': 'Uhrwerte verwendet', 'fd-reset': 'Original zurückgesetzt', 'fd-ex-last': 'Übungen übernommen', 'fd-template-apply': 'Vorlage übernommen', 'sess-toggle': 'Abhaken geändert', 'sess-skip': 'Ausgefallen geändert', 'iv-add': 'Satz hinzugefügt', 'sec-add': 'Abschnitt hinzugefügt', 'fd-ex-add': 'Übung hinzugefügt', 'missed-skip': 'Als nicht gemacht markiert', 'wm-apply': 'Uhrdaten zugeordnet', 'wm-undo': 'Zuordnung zurückgenommen', 'wm-ok': 'Zuordnung bestätigt', 'tw-ok': 'Test-Werte übernommen', 'tw-edit': 'Test-Werte übernommen', 'tw-no': 'Test-Werte nicht übernommen', 'wm-edit': 'Zuordnung bestätigt' };
const UNDO_NOW = /-del$|^missed-skip$|^fd-asplanned$|^iv-reset$|^fd-reset$|^fd-ex-last$|^fd-template-apply$|^sess-skip$|^sess-toggle$/;
function undoTarget(el: HTMLElement, name: string): UTg | null {
  if (NO_UNDO.has(name)) return null;
  const ds = el.dataset || {};
  if (ds.tk && ds.tid) return { kind: ds.tk as any, id: ds.tid };
  if (ds.sid && (name.startsWith('sess-') || ds.sm || ds.sf)) return { kind: 'session', id: ds.sid };
  return null;
}
const PENDING = new WeakMap<HTMLElement, UToken>();
async function withUndo(el: HTMLElement, name: string, run: () => any, pending?: UToken | null) {
  const tg = undoTarget(el, name); if (!tg) return run();
  const tok = pending || undoBegin(tg);
  const tEl = document.getElementById('toast'); const before = tEl ? (tEl.hidden ? '' : tEl.textContent || '') : '';
  const had = undoCount(tg);
  try { await run(); }
  finally {
    const label = UNDO_LABEL[name] || 'Geändert';
    if (undoEnd(tok, label)) {
      const shown = tEl && !tEl.hidden ? tEl.textContent || '' : '';
      const own = shown && shown !== before && !tEl!.querySelector('.toast-act') ? shown : '';
      if (UNDO_NOW.test(name)) undoToast(tg, own || label);
      else if (!subOpen()) undoToast(tg, own || label);
      void had; updateUndoSlots(); // „↶ Rückgängig“ oben in der Einheit
    }
  }
}
/* Auftrag 44: kein Kontextmenü und kein Bild-Ziehen in der Oberfläche (wie eine echte App); in Eingabefeldern, Coach-Antworten,
   Codes und Links zum Weitergeben bleibt beides (gleiche Liste wie in styles.css) */
export const SELECTABLE = 'input, textarea, select, [contenteditable], .msg .mt, .pair-code, .invite-link, .selectable';
document.addEventListener('contextmenu', e => { const t = e.target as HTMLElement | null; if (!t || !t.closest || !t.closest(SELECTABLE)) e.preventDefault(); });
document.addEventListener('dragstart', e => { const t = e.target as HTMLElement | null; if (t && (t.tagName === 'IMG' || t.tagName === 'A' || (t.closest && t.closest('svg')))) e.preventDefault(); });
/* Auftrag 56 (2): Finger über das Diagramm ziehen zeigt Linie mit Datum und Wert (wie Apple Health) */
let SCRUB = false;
document.addEventListener('pointerdown', e => { const t = e.target as HTMLElement | null; if (t && t.closest && t.closest('[data-chart-scrub]')) { SCRUB = true; chartTap(e); } });
document.addEventListener('pointermove', e => { const t = e.target as HTMLElement | null; if (SCRUB || (e.pointerType === 'mouse' && t && t.closest && t.closest('[data-chart-scrub]'))) { const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null; if (el && el.closest && el.closest('[data-chart-scrub]')) chartTap({ target: el, clientX: e.clientX, clientY: e.clientY }); } });
for (const ev of ['pointerup', 'pointercancel']) document.addEventListener(ev, () => { SCRUB = false; });
document.addEventListener('click', async e => {
  if (chartTap(e)) return;
  const el = (e.target as HTMLElement).closest('[data-act]') as HTMLElement | null;
  if (!el) return;
  const fn = ACTIONS[el.dataset.act!];
  if (!fn) return;
  if (el.tagName === 'A') e.preventDefault();
  try { await withUndo(el, el.dataset.act!, () => fn(el, e)); } catch (err: any) { toast(err && err.message ? err.message : String(err)); throw err; }
});
document.addEventListener('input', async e => {
  const el = e.target as HTMLElement, ds = el.dataset || {};
  const name = ds.ch || (ds.sm ? 'sess-metric' : ds.sf ? 'sess-field' : '');
  if (!name || !INPUT[name]) return;
  // Stand vor dem ersten Zeichen merken (Rückgängig nach dem Verlassen des Felds)
  if (!PENDING.has(el)) { const tg = undoTarget(el, name); const tok = tg ? undoBegin(tg) : null; if (tok) PENDING.set(el, tok); }
  try { await INPUT[name](el, e); } catch (err: any) { toast(err?.message || String(err)); }
});

document.addEventListener('change', async e => {
  const el = e.target as HTMLElement;
  const ds = el.dataset || ({} as DOMStringMap);
  const name = ds.ch || (ds.sm ? 'sess-metric' : ds.sf ? 'sess-field' : '');
  if (!name || !CHANGE[name]) return;
  // Auftrag 51 (Zufalls-Tester, Fehlerart F5): ein Datumsfeld kann eingetippt Unsinn enthalten (z. B. „999999“; Browser ohne Datumswähler behandeln es als Textfeld, daher das Attribut) – nie an die Ansicht weitergeben
  if (el instanceof HTMLInputElement && el.getAttribute('type') === 'date' && el.value && !validDate(el.value)) { el.value = el.defaultValue; PENDING.delete(el); toast(t('err.badDate')); return; }
  const pend = PENDING.get(el) || null; PENDING.delete(el);
  try { await withUndo(el, name, () => CHANGE[name](el, e), pend); } catch (err: any) { toast(err && err.message ? err.message : String(err)); throw err; }
});
document.addEventListener('keydown', e => { if (e.key !== 'Escape') return; if (subOpen()) closeSub(); else if (sheetOpen()) closeSheet(); });
let lastW = window.innerWidth;
window.addEventListener('resize', () => { clearTimeout((window as any).__rz); (window as any).__rz = setTimeout(() => { if (Math.abs(window.innerWidth - lastW) > 40) { lastW = window.innerWidth; rerender(); } }, 250); });

/* ---------- Links aus Mitteilungen und Rückkehr von Diensten ---------- */
/* ?go=heute|plan|coach|fortschritt|mehr|werte|essen (+ alte Werte) und &open=checkin|export|week|settings|verbindungen|wettkampf */
function openFromUrl(href: string) {
  let u: URL; try { u = new URL(href, location.href); } catch (e) { return; }
  // Einladung als Link (Auftrag 5 E3)
  if (takeInviteFromUrl(u)) { UI.sub = null; render(); try { history.replaceState(null, '', location.pathname); } catch (e) {} return; }
  // Auftrag 55: #/design öffnet den Baukasten (nur Test-Umgebung)
  if (LOOK_ALLOWED && u.hash === '#/design') { go('design'); try { history.replaceState(null, '', location.pathname); } catch (e) {} return; }
  const view = u.searchParams.get('go'), open = u.searchParams.get('open');
  if (!view && !open && !u.searchParams.get('verbunden') && !u.searchParams.get('fehler')) return;
  noteDeepLink(); // Auftrag 48: der Link bestimmt die Ansicht, kein Zurücksetzen gleich danach
  if (sheetOpen()) { parkCustomDraft(true); closeSheet(); }
  const map: Record<string, string> = { settings: 'einstellungen', verbindungen: 'verbindungen', wettkampf: 'wettkampf', daten: 'daten', profil: 'profil', onboarding: 'onboarding' };
  if (open && map[open]) go(map[open]);
  else if (open === 'export' || open === 'week') go('coach');
  else if (view) { if (view === 'feedback' && u.searchParams.get('fb')) focusFeedback(u.searchParams.get('fb')!); go(view); }
  if (open === 'checkin' && HAS_PLAN) openCheckin(todayStr());
  if (u.searchParams.get('verbunden') || u.searchParams.get('fehler')) { if (!(open && map[open])) go('verbindungen'); handleOAuthReturn(u); }
  try { history.replaceState(null, '', location.pathname); } catch (e) {}
}
if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', e => { if (e.data && e.data.type === 'open') openFromUrl(e.data.url); });

function updateBadge() {
  if (!HAS_PLAN || !('setAppBadge' in navigator)) return;
  const day = findDay(todayStr());
  const n = day ? day.sessions.filter((s: any) => s.sport !== 'rest' && effStatus({ ...s, date: day.date }) === 'open').length : 0;
  ((n > 0 ? (navigator as any).setAppBadge(n) : (navigator as any).clearAppBadge()) as Promise<void>).catch(() => {});
}

/* ---------- Start ---------- */
try { const th = localStorage.getItem(STORAGE.theme); if (th) applyTheme(th); } catch (e) {}
// „Stunden bisher: weiß ich nicht“: nach 2 Wochen an die echten Daten anpassen (Auftrag 11)
// Auftrag 26: nach dem ersten Abgleich nur neu zeichnen, wenn eine Prüfung wirklich etwas geändert hat (vorher immer: ganzer Neuaufbau beim Start)
{ const cal = () => { try { return HAS_PLAN && calibrateIfDue(); } catch (e) { return false; /* nie den Start verhindern */ } };
  if (isSyncOn()) onSynced(() => {
    if (autoReady) return;
    autoReady = true;
    let changed = cal();
    try { if (HAS_PLAN && checkSwimSkill()) { saveState(); changed = true; } } catch (e) { /* nie den Start verhindern */ }
    // Auftrag 39: Wettkampf-Ergebnis (auch beim Ziel eingetragen) zählt als Test der Sportart
    try { if (HAS_PLAN && checkTestResult()) { saveState(); changed = true; } } catch (e) { /* nie den Start verhindern */ }
    if (changed) nav.refresh();
  });
  else { let ch = cal(); try { if (HAS_PLAN && checkTestResult()) { saveState(); ch = true; } } catch (e) { /* nie den Start verhindern */ } if (ch) rerender(); } }
// Auftrag 15: nur gewählte Sportarten, gleiche Sportart nicht an zwei Tagen hintereinander. Mit Sync erst nach dem ersten Abgleich
// (sonst könnte ein alter Stand auf diesem Gerät den neueren Plan vom Server überschreiben).
{ let ran = false; const check = () => { if (ran) return; ran = true; try { if (HAS_PLAN && planRulesOnStart()) nav.refresh(); } catch (e) { /* nie den Start verhindern */ } };
  if (isSyncOn()) onSynced(check); else check(); }
try { performance.mark('stamio:render-start'); } catch (e) { /* alte Browser */ }
// Auftrag 48: nach einem Neustart bzw. langer Pause beginnt die App auf „Heute“ (aktuelle Woche, oben); Links aus Mitteilungen folgen danach
coldStartView();
lookFromUrl(location.href); applyLook(); // Auftrag 53: Design-Vorschau (nur Test-Umgebung)
render();
try { performance.mark('stamio:first-render'); } catch (e) { /* alte Browser */ }
if (UI.sub) pushSub();
openFromUrl(location.href);
window.addEventListener('hashchange', () => openFromUrl(location.href));
startPwa();
setTimeout(maybeWhatsNew, 400);
// Auftrag 26: Konto und KI-Stand im Hintergrund; neu gezeichnet wird nur, wenn sie sich geändert haben und die Ansicht sie zeigt
if (isSyncOn()) {
  const meBefore = JSON.stringify(me()), aiBefore = JSON.stringify(aiState());
  loadMe().then(() => { if (UI.tab === 'mehr' && JSON.stringify(me()) !== meBefore) nav.refresh(); });
  loadAiState().then(() => { if ((UI.tab === 'coach' || UI.sub === 'coachset') && JSON.stringify(aiState()) !== aiBefore) nav.refresh(); });
  loadConnections();
  // Auftrag 31: Mitteilungs-Anmeldung dieses Geräts prüfen und bei Bedarf erneuern (neue Geräte-Kennung, Update, neuer Schlüssel)
  // Auftrag 33: geänderter Stand zeichnet Mehr-Tab und Seite „Mitteilungen“ neu (vorher zeigte der Mehr-Tab einen nie geladenen Stand → „Aus“)
  onPushChange(() => { if (UI.tab === 'mehr') nav.refresh(); });
  setTimeout(() => { void ensurePush(); }, 2500);
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('controllerchange', () => { setTimeout(() => void ensurePush(true), 1500); });
    navigator.serviceWorker.addEventListener('message', e => { if (e.data && e.data.type === 'push-renew') void ensurePush(true); });
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void ensurePush(); });
  void loadRecoveryStatus(); // Auftrag 28: Karte „Wiederherstellungscode sichern“
}
/* Auftrag 48: App-Wechsel. Beim Verlassen Entwürfe sichern und die Zeit merken; nach mehr als 30 min zurück auf den Anfang.
   Offene Eingaben werden vorher übernommen (Feld verlassen = speichern wie sonst); nur die Ansicht wird zurückgesetzt. */
function leaving() { try { parkCustomDraft(); parkCoachDraft(); } catch (e) { /* nie scheitern */ } markLeft(); }
function returnToStart() {
  if (hasDraft()) return; // nicht übernommene Änderungen (Profil, Ziele): Ansicht lassen, nichts verwerfen
  const a = document.activeElement as HTMLElement | null; if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) a.blur();
  parkCustomDraft(true); parkCoachDraft();
  if (subOpen()) closeSub(true);
  if (sheetOpen()) closeSheet();
  nav.seq++; leaveSubHistory(); resetViewState(); saveUi(); invalidate(); render(); window.scrollTo(0, 0);
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { leaving(); return; }
  if (shouldResetOnReturn()) safeRun('start-view', returnToStart);
  UI.leftAt = 0; saveUi();
});
window.addEventListener('pagehide', leaving);
let renderedDay = todayStr();
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && todayStr() !== renderedDay) { renderedDay = todayStr(); rerender(); } });
void checkForUpdate;

on('template-add',el=>openTemplatePicker({date:el.dataset.date||todayStr()}));
on('template-insert',el=>openTemplatePicker({date:el.dataset.date!,sessionId:el.dataset.sid!}));
on('template-edit',el=>openSessionPrescriptionEditor(el.dataset.sid!,el.dataset.date!));

// Auftrag 37: Rückgängig gilt, solange die Einheit offen ist
onSheetClose(() => clearUndo());

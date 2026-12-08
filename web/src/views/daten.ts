import { storage as localStorage } from '../persistence';
/* Konto, Daten und Datenschutz, Über, Betreiber (früher „Daten und Geräte“): Sync mit dem eigenen Server, Geräte koppeln, Server-Sicherungen, Datei-Backup,
   Einladungen (nur Admin), Fehlerprotokoll und App-Info. */
import { STATE, HAS_PLAN, hasLocalData } from '../store';
import { esc, fmtDate, dowShort, ymd, daysBetween, todayStr } from '../util';
import { t } from '../../../shared/i18n';
import { on, onChange, sec, ic, pill, field, armed, more, empty } from '../kit';
import { isSyncOn, syncNow, statusText, syncStatusBadge, apiCall, setupFirst, setupWithInvite, pair, stopSync, signOut, backupFromRecords, ago, syncInfo, syncNotify, deleteAccount, setupSignup, recoverWith } from '../sync';
import { profile, saveProfile } from '../store';
import { recoveryBanner } from './intro';
import { backupText, parseBackupText, isBackup, isPlan, applyBackup, markBackedUp, shareBackupFile } from '../backup';
import { readErrors } from '../errlog';
import { checkForUpdate } from '../pwa';
import { APP, APP_VERSION, APP_RELEASE } from '../config';
import { isIOS, isStandalone } from './einstellungen';
import { invalidate } from '../data';
import { FEATURE_KEYS } from '../../../shared/features';
import { nav } from '../nav';
import { toast } from '../toast';

let PAIR: { code: string; expiresAt: number } | null = null;
let DEVICES: any[] | null = null, BACKUPS: any[] | null = null, ME: any = null, INVITES: any[] | null = null, NEW_INVITE: string | null = null, SERVER_ERR: any[] | null = null;
let USERS: any[] | null = null;
let WAI: any = null;
let PUSHADM: any = null;
let loading = false;
async function loadLists() {
  if (!isSyncOn() || loading) return; loading = true;
  try {
    const [d, b, m] = await Promise.all([apiCall('GET', '/api/devices'), apiCall('GET', '/api/backups'), apiCall('GET', '/api/me')]);
    DEVICES = d.devices; BACKUPS = b.backups; ME = m;
    if (ME && ME.role === 'admin') { INVITES = (await apiCall('GET', '/api/invites')).invites; USERS = (await apiCall('GET', '/api/admin/users')).users; WAI = await apiCall('GET', '/api/admin/ai-usage').catch(() => null); PUSHADM = await apiCall('GET', '/api/admin/push').catch(() => null); }
  } catch (e) { DEVICES = DEVICES || []; BACKUPS = BACKUPS || []; }
  loading = false; nav.rerender();
}
/* Auftrag 31: Mitteilungen (nur Betreiber): wer hat aktive Anmeldungen, letzte Zustellung, Sendefehler, abgelaufene Anmeldungen */
const when = (ts: number | null) => ts ? ago(ts) : '–';
function pushAdminCard(): string {
  const P = PUSHADM;
  if (!P) return `<div class="card"><div class="hint">${esc(t('data.pushNone'))}</div></div>`;
  const rows = (P.list || []).map((x: any) => `<div class="li" data-push-sub="${esc(String(x.userId))}"><span class="grow"><span class="t small">${esc(x.user)} · ${esc(x.device)}</span><br><span class="s">${esc(t('data.pushRow', { ok: when(x.lastOkAt), since: when(x.since) }))}${x.lastReceivedAt ? ' · ' + esc(t('data.pushRecv', { when: when(x.lastReceivedAt) })) : ''}${x.fails ? ' · ' + esc(t('data.pushFails', { n: x.fails, err: x.lastError || String(x.lastStatus || '') })) : ''}</span></span>${x.fails ? pill(t('data.pushErr'), 'bad') : pill('OK', 'good')}<button class="btn ghost sm" data-act="push-adm-test" data-uid="${esc(String(x.userId))}">${esc(t('data.pushTest'))}</button></div>`).join('');
  const gone = (P.expired || []).map((x: any) => `<div class="li"><span class="grow small">${esc(x.user)} · ${esc(x.device)}<br><span class="s">${esc(t('data.pushGone', { when: when(x.at), status: [x.status, x.reason].filter(Boolean).join(' ') }))}</span></span></div>`).join('');
  const week = (P.week || []).map((x: any) => { const u = (P.list || []).find((y: any) => y.userId === x.userId) || (P.expired || []).find((y: any) => y.userId === x.userId); return `<span class="chip" data-push-week>${esc((u && u.user) || ('Nutzer ' + x.userId))}: ${x.planned ?? x.sent} · ${x.sent} · ${x.accepted ?? x.delivered} · ${x.received ?? 0}</span>`; }).join('');
  // Auftrag 33: letzte Mitteilungen je Nutzer: angenommen / angekommen
  const recent = (P.recent || []).slice(0, 10).map((x: any) => `<div class="li" data-push-recent><span class="grow small">${esc(x.user)}<br><span class="s">${esc(t('data.pushRecentRow', { when: when(x.sentAt), type: x.type, acc: x.accepted, n: x.devices, rec: x.received }))}</span></span>${x.received ? pill('✓', 'good') : x.accepted ? pill('?', '') : pill('✗', 'bad')}</div>`).join('');
  // Auftrag 49: Protokoll mit Titel, Text (ohne Gesundheitswerte) und Auslöser, eingeklappt
  const SKIP: Record<string, string> = { limit: 'Tageslimit', quiet: 'Ruhezeit', zusammen: 'zusammengefasst' };
  const logRows = (P.log || []).slice(0, 40).map((x: any) => `<div class="li" data-push-log><span class="grow small"><b>${esc(x.title || x.type)}</b>${x.body ? `<br>${esc(x.body)}` : ''}<br><span class="s">${esc([x.user, when(x.sentAt), x.reason ? 'Auslöser: ' + x.reason : '', x.skipped ? 'nicht gesendet (' + (SKIP[x.skipped] || x.skipped) + ')' : ''].filter(Boolean).join(' · '))}</span></span></div>`).join('');
  return `<div class="card stack" data-push-admin>
    <div class="kv"><span class="muted">${esc(t('data.pushUsers'))}</span><b class="num" data-push-users>${P.usersWithPush} / ${P.users}</b></div>
    <div class="kv"><span class="muted">${esc(t('data.pushSubs'))}</span><b class="num">${P.subs}${P.failing ? ' · ' + esc(t('data.pushFailing', { n: P.failing })) : ''}</b></div>
    ${P.configured ? '' : `<div class="banner warn small">${esc(t('data.pushNoKey'))}</div>`}
    ${rows ? `<div class="list">${rows}</div>` : `<div class="hint">${esc(t('data.pushEmpty'))}</div>`}
    ${week ? `<div class="lbl">${esc(t('data.pushWeek7'))}</div><div class="chips">${week}</div>` : ''}
    ${recent ? `<div class="lbl">${esc(t('data.pushRecent'))}</div><div class="list">${recent}</div>` : ''}
    ${gone ? `<div class="lbl">${esc(t('data.pushExpired'))}</div><div class="list">${gone}</div>` : ''}
    ${logRows ? `<details class="more" data-key="push-log"><summary>Protokoll (7 Tage)<span class="chev">${ic('down')}</span></summary><div class="body list">${logRows}</div></details>` : ''}</div>`;
}
on('push-adm-test', async el => {
  (el as HTMLButtonElement).disabled = true;
  try { const r = await apiCall('POST', '/api/admin/push/test/' + el.dataset.uid); toast(r.delivered ? t('data.pushTestOk', { n: r.delivered }) : t('data.pushTestFail', { err: (r.results || []).map((x: any) => [x.status, x.reason].filter(Boolean).join(' ')).join(', ') || '–' })); PUSHADM = await apiCall('GET', '/api/admin/push').catch(() => PUSHADM); }
  catch (e: any) { toast(e.message); }
  nav.rerender();
});
/* Auftrag 16: Verbrauch der kostenlosen KI (nur Betreiber): heute, je Person, 7 Tage */
function waiCard(): string {
  if (!WAI) return `<div class="card"><div class="hint">${esc(t('data.waiNone'))}</div></div>`;
  const pct = WAI.freeLimit ? Math.round(WAI.neuronsToday / WAI.freeLimit * 100) : 0;
  const perQ = WAI.perQuestion || 30;
  return `<div class="card stack" data-wai>
    <div class="kv"><span class="muted">${esc(t('data.waiToday'))}</span><b class="num">${WAI.neuronsToday} / ${WAI.freeLimit} (${pct} %)</b></div>
    <div class="kv"><span class="muted">${esc(t('data.waiQuestions'))}</span><b class="num">${WAI.questionsToday}${WAI.perQuestion ? ' · Ø ' + String(WAI.perQuestion).replace('.', ',') + ' Neurons' : ''}</b></div>
    <div class="hint">${esc(t('data.waiHint', { n: Math.floor(WAI.budget / perQ), per: WAI.perUser, model: WAI.model.split('/').pop() }))}</div>
    ${(WAI.users || []).length ? `<div class="list">${WAI.users.map((u: any) => `<div class="li"><span class="grow">${esc(u.name || t('data.userN', { n: u.id }))}</span><span class="num small">${u.questions} · ${u.neurons} N${u.fallbacks ? ' · ' + u.fallbacks + '× Regel' : ''}</span></div>`).join('')}</div>` : ''}
    ${(WAI.week || []).length > 1 ? `<div class="xs muted">${esc(t('data.waiWeek'))}: ${WAI.week.map((d: any) => `${d.day.slice(8)}.${d.day.slice(5, 7)}. ${d.questions}/${d.neurons}`).join(' · ')}</div>` : ''}</div>`;
}
export function resetDatenCache() { DEVICES = null; BACKUPS = null; ME = null; INVITES = null; USERS = null; WAI = null; }
const time = (ts: number) => new Date(ts).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });

/* Verbinden: Einrichtungscode, Kopplungscode, Einladung. Auch auf dem Start-Bildschirm. */
/* Liegen schon Daten auf dem Gerät, fragt die App, ob es die eigenen sind. Standard: nein (dann werden sie gelöscht). */
function keepLocalToggle(id: string): string { return hasLocalData() ? `<label class="switch"><input type="checkbox" id="${id}"><span>${esc(t('data.keepLocal'))}</span></label><div class="hint">${esc(t('data.keepLocalHint'))}</div>` : ''; }
export function connectPanel(): string {
  // Auftrag 28: ein Feld für beide Codes, immer offen. Vorher war nur „Koppeln“ (8 Zeichen) aufgeklappt; ein Wiederherstellungscode
  // (16 Zeichen) dort eingegeben wurde als „Code stimmt nicht“ abgelehnt. Jetzt erkennt die App die Art am Code.
  return `<div class="stack" data-account-login>
    <div class="hint">${esc(t('acc.loginHint'))}</div>
    <input class="inp" type="text" name="username" autocomplete="username" value="${esc(APP.name)}" hidden aria-hidden="true" tabindex="-1">
    <div class="row"><input class="inp grow" id="acc-code" autocomplete="current-password" autocapitalize="characters" autocorrect="off" spellcheck="false" placeholder="ABCD-EFGH-JKLM-NPQR" aria-label="${esc(t('acc.loginCode'))}"><button class="btn" data-act="acc-login">${esc(t('acc.loginBtn'))}</button></div>
    ${keepLocalToggle('keep-pair')}
    ${more(t('data.inviteTitle'), `<div class="hint">${esc(t('data.inviteHint'))}</div><div class="fgrid">${field('inv-code', t('data.inviteCode'), '', { placeholder: 'ABCD-EFGH' })}${field('inv-name', t('data.yourName'), '')}</div>${keepLocalToggle('keep-inv')}<button class="btn" data-act="sync-invite">${esc(t('data.inviteBtn'))}</button>`)}
    ${isStandalone() ? `<button class="btn ghost" data-act="intro-paste">${esc(t('data.pasteInvite'))}</button>` : ''}
    ${more(t('data.setupTitle'), `<div class="hint">${esc(t('data.setupHint'))}</div><div class="row"><input class="inp grow" id="setup-code" type="password" autocomplete="off" aria-label="${esc(t('data.setupCode'))}" placeholder="${esc(t('data.setupCode'))}"><button class="btn ghost" data-act="sync-setup">${esc(t('data.setupBtn'))}</button></div>`)}
  </div>`;
}

/* Auftrag 25: früher eine lange Seite „Daten und Geräte“, jetzt vier Unterseiten im Mehr-Tab:
   Konto (E-Mail, Anmeldung, Geräte, Wiederherstellung, Abmelden), Daten und Datenschutz (Backup, Export, Konto löschen),
   Über (App, Version, Fehlerprotokoll) und Betreiber (nur Admin: Einladungen, Nutzer, KI-Verbrauch, Serverfehler). */
export function renderKonto(): string {
  let h = sec(t('acc.email'), emailCard());
  // Auftrag 15: ein Konto ohne Einladung, mit einem Tipp; Codes (Kopplung, Einladung, Wiederherstellung, Einrichtung) darunter
  if (!isSyncOn()) h += sec(t('data.sync'), `<div class="card stack"><div class="hint">${esc(t('data.syncIntro'))}</div><div class="hint">${esc(t('data.signupHint'))}</div><button class="btn block" data-act="acc-signup">${esc(t('data.signup'))}</button>${more(t('data.haveCode'), connectPanel())}</div>`);
  else {
    if (DEVICES == null) loadLists();
    const S = syncInfo();
    h = recoveryBanner() + h;
    h += sec(t('data.sync'), `<div class="card stack"><div class="spread">${syncStatusBadge()}<button class="btn ghost sm" data-act="sync-now">${ic('sync')} ${esc(t('data.syncNow'))}</button></div>
      ${S.lastError && S.status !== 'ok' ? `<div class="hint">${esc(S.lastError)}</div>` : ''}</div>`);
    h += sec(t('data.devices'), `<div class="card stack">
      ${DEVICES == null ? `<div class="hint">${esc(t('common.loading'))}</div>` : `<div class="list">${DEVICES.map(d => `<div class="li" data-dev="${esc(d.id)}"><span class="ic">${ic('phone')}</span><span class="grow"><span class="t">${esc(d.name)}${d.self ? ' ' + pill(t('data.thisDevice')) : ''}</span><br><span class="s">${esc(t('data.lastSeen', { ago: d.lastSeen ? ago(d.lastSeen) : '–' }))}</span></span>${d.self ? '' : `<button class="btn danger sm" data-act="dev-del">${esc(t('common.remove'))}</button>`}</div>`).join('')}</div>`}
      ${PAIR && PAIR.expiresAt > Date.now() ? `<div class="pair-code num">${esc(PAIR.code)}</div><div class="hint">${esc(t('data.pairShow', { time: time(PAIR.expiresAt) }))}</div>` : `<button class="btn ghost" data-act="pair-create">${ic('plus')} ${esc(t('data.addDevice'))}</button>`}
      <button class="link" data-act="sync-off">${esc(t('data.syncOff'))}</button></div>`);
    h += sec(t('data.recovery'), `<div class="card stack"><div class="hint">${esc(t('data.recoveryHint'))}</div>${NEW_RC ? `<div class="pair-code num" data-new-rc>${esc(NEW_RC)}</div><div class="hint">${esc(t('intro.rcHint'))}</div>` : ''}<button class="btn ghost" data-act="rc-new">${esc(t('data.recoveryNew'))}</button></div>`);
  }
  if (isSyncOn() || hasLocalData()) h += sec(t('data.signOut'), `<div class="card stack"><div class="hint">${esc(t(isSyncOn() ? 'data.signOutHint' : 'data.wipeHint'))}</div><button class="btn danger" data-act="sign-out">${esc(t(isSyncOn() ? 'data.signOutBtn' : 'data.wipeBtn'))}</button></div>`);
  return h;
}
/* E-Mail (freiwillig): steht im Profil, wird mit dem Konto gesichert und nur für Rückfragen zu deinen Meldungen genutzt; die App verschickt nichts */
function emailCard(): string {
  const v = String((profile() as any).email || '');
  return `<div class="card stack"><div class="fld"><label for="acc-email">${esc(t('acc.emailLabel'))}</label><input class="inp" id="acc-email" type="email" inputmode="email" autocomplete="email" autocapitalize="off" spellcheck="false" data-ch="acc-email" value="${esc(v)}" placeholder="name@beispiel.de"></div><div class="hint">${esc(t('acc.emailHint'))}</div></div>`;
}
export const validEmail = (s: string) => s === '' || (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s) && s.length <= 120);
onChange('acc-email', el => {
  const v = (el as HTMLInputElement).value.trim();
  if (!validEmail(v)) { toast(t('acc.emailInvalid')); return; }
  const p: any = { ...profile() }; if (v) p.email = v; else delete p.email;
  saveProfile(p); toast(v ? t('common.saved') : t('acc.emailRemoved'));
});

export function renderDaten(): string {
  if (isSyncOn() && DEVICES == null) loadLists();
  let h = sec(t('data.backup'), backupCard(), STATE.lastBackupAt ? t('data.lastBackup', { d: fmtDate(STATE.lastBackupAt.slice(0, 10)) }) : '');
  if (isSyncOn()) h += sec(t('data.account'), `<div class="card stack"><div class="hint">${esc(t('data.exportHint'))}</div><button class="btn ghost" data-act="acc-export">${esc(t('data.export'))}</button>
    ${ME && ME.role === 'admin' ? '' : `<div class="lbl" style="margin-top:var(--s3)">${esc(t('data.deleteTitle'))}</div><div class="hint">${esc(t('data.deleteHint'))}</div><div class="fld"><label for="acc-confirm">${esc(t('data.deleteType'))}</label><input class="inp" id="acc-confirm" autocomplete="off" autocapitalize="characters"></div><button class="btn danger" data-act="acc-delete">${esc(t('data.deleteBtn'))}</button>`}</div>`);
  else h += sec(t('data.account'), `<div class="card stack"><div class="hint">${esc(t('data.localOnly'))}</div>${hasLocalData() ? `<button class="btn ghost" data-act="go-sub" data-sub="konto">${esc(t('data.toAccount'))}</button>` : ''}</div>`);
  h += sec(t('data.privacy'), `<div class="card"><div class="hint">${esc(t('data.privacyHint'))}</div></div>`);
  return h;
}
export function renderUeber(): string {
  return sec(t('data.app'), appCard(), t('data.version', { v: APP_RELEASE + ' (' + APP_VERSION + ')' })) + sec(t('data.errors'), errorsCard());
}
export function renderBetreiber(): string {
  if (!isSyncOn()) return `<div class="card"><div class="hint">${esc(t('data.operatorOnly'))}</div></div>`;
  if (DEVICES == null) loadLists();
  if (!ME) return `<div class="card">${empty(t('common.loading'))}</div>`;
  if (ME.role !== 'admin') return `<div class="card"><div class="hint">${esc(t('data.operatorOnly'))}</div></div>`;
  return sec(t('data.invites'), invitesCard(), t('data.invitesAside')) + sec(t('data.users'), usersCard(), t('data.usersAside')) + sec(t('data.wai'), waiCard(), t('data.usersAside')) + sec(t('data.push'), pushAdminCard(), t('data.pushAside'))
    + sec(t('data.serverErrors'), `<div class="card stack"><button class="btn ghost sm" data-act="err-server">${esc(t('data.errorsServer'))}</button>${SERVER_ERR ? `<div class="list">${SERVER_ERR.slice(0, 15).map(e => `<div class="li"><span class="grow"><span class="t small">${esc(e.msg || e.message || '')}</span><br><span class="s">${esc(new Date(e.at || e.ts || 0).toLocaleString('de-DE'))} · ${esc(e.source || '')} ${esc(e.place || '')}</span></span></div>`).join('') || empty(t('data.noErrors'))}</div>` : ''}</div>`);
}

on('acc-signup', el => busy(el, async () => { await setupSignup(String((profile() as any).name || '')); resetDatenCache(); nav.rerender(); toast(t('data.signupDone')); }));

function invitesCard(): string {
  return `<div class="card stack"><div class="hint">${esc(t('data.invitesHint'))}</div>
    ${NEW_INVITE ? `<div class="pair-code num">${esc(NEW_INVITE)}</div><div class="hint">${esc(t('data.inviteShowLink'))}</div><div class="small invite-link" data-invite-link>${esc(inviteLink(NEW_INVITE))}</div><div class="row"><button class="btn sm" data-act="invite-share">${esc(t('data.inviteShare'))}</button><button class="btn ghost sm" data-act="invite-copy">${esc(t('data.inviteCopyLink'))}</button></div>` : ''}
    <div class="row">${field('inv-note', t('data.inviteFor'), '', { placeholder: t('data.inviteForPh'), wide: true })}<button class="btn" data-act="invite-create" style="align-self:flex-end">${esc(t('data.inviteCreate'))}</button></div>
    <div class="list">${(INVITES || []).map(i => `<div class="li"><span class="grow"><span class="t">${esc(i.note || t('data.inviteNoNote'))}</span><br><span class="s">${esc(i.used ? t('data.inviteUsed', { d: fmtDate(ymd(new Date(i.usedAt))) }) : i.expiresAt < Date.now() ? t('data.inviteExpired') : t('data.inviteOpen', { d: fmtDate(ymd(new Date(i.expiresAt))) }))}</span></span></div>`).join('') || `<div class="li"><span class="muted">${esc(t('data.noInvites'))}</span></div>`}</div></div>`;
}

/* Nutzer und Freischaltungen (nur Admin). Der Admin selbst hat immer alles. */
function usersCard(): string {
  if (!USERS) return `<div class="card">${empty(t('common.loading'))}</div>`;
  return `<div class="card stack"><div class="hint">${esc(t('data.usersHint'))}</div>
    ${NEW_TEST ? `<div class="banner good" data-test-invite><b>${esc(t('data.testCode'))}</b><div class="pair-code num">${esc(NEW_TEST)}</div><div class="small invite-link">${esc(inviteLink(NEW_TEST))}</div>${esc(t('data.testCodeHint2'))}<div class="row"><button class="btn sm" data-act="invite-share" data-code="${esc(NEW_TEST)}">${esc(t('data.inviteShare'))}</button></div></div>` : ''}
    <div class="row">${field('tu-name', t('data.testName'), '', { placeholder: t('data.testNamePh'), wide: true })}<button class="btn" data-act="tu-create" style="align-self:flex-end">${esc(t('data.testCreate'))}</button></div>
    <div class="list">${USERS.map(u => `<div class="li" style="display:block" data-user="${u.id}">
    <div class="spread"><span class="t">${esc(u.name || t('data.userN', { n: u.id }))}${u.self ? ' ' + pill(t('data.you')) : ''}${u.test ? ' ' + pill(t('data.test')) : ''}</span>${u.role === 'admin' ? pill(t('data.admin'), 'accent') : ''}</div>
    ${u.role !== 'admin' ? `<div class="xs muted">${esc(t('data.userStats2', { d: u.devices ?? 0, v: u.version || '–', s: u.lastSeen ? ago(u.lastSeen) : '–', m: u.reports ?? 0 }))}</div>` : ''}
    <div class="chips" style="margin-top:6px">${FEATURE_KEYS.map(k => { const onK = !!u.entitlements[k]; return `<button class="chip ${onK ? 'on' : ''}" aria-pressed="${onK}" data-act="feat-toggle" data-uid="${u.id}" data-k="${k}" ${u.role === 'admin' ? 'disabled' : ''}>${esc(t('feature.' + k))}</button>`; }).join('')}</div>
    ${u.role !== 'admin' ? `<div class="row" style="margin-top:6px"><button class="btn ghost sm" data-act="tu-reset" data-uid="${u.id}">${esc(t('data.reset'))}</button><button class="btn danger sm" data-act="tu-del" data-uid="${u.id}">${esc(t('data.delUser'))}</button></div>` : ''}</div>`).join('')}</div></div>`;
}
let NEW_TEST: string | null = null;
on('tu-create', el => busy(el, async () => {
  const r = await apiCall('POST', '/api/admin/testusers', { note: 'Test: ' + (val('tu-name') || t('data.testDefault')) });
  NEW_TEST = r.code; USERS = (await apiCall('GET', '/api/admin/users')).users; INVITES = (await apiCall('GET', '/api/invites')).invites; nav.rerender();
}));
on('tu-reset', el => {
  if (!armed(el, t('data.resetSure'))) return;
  return busy(el, async () => { const r = await apiCall('POST', `/api/admin/users/${el.dataset.uid}/reset`); USERS = (await apiCall('GET', '/api/admin/users')).users; nav.rerender(); toast(t('data.resetDone', { n: r.removed })); });
});
on('tu-del', el => {
  if (!armed(el, t('data.delUserSure'))) return;
  return busy(el, async () => { await apiCall('DELETE', `/api/admin/users/${el.dataset.uid}`); USERS = (await apiCall('GET', '/api/admin/users')).users; nav.rerender(); toast(t('data.delUserDone')); });
});
on('feat-toggle', el => busy(el, async () => {
  const u = (USERS || []).find(x => String(x.id) === el.dataset.uid); if (!u || u.role === 'admin') return;
  const next = { ...(u.features || {}) }; const k = el.dataset.k!;
  if (next[k]) delete next[k]; else next[k] = true;
  await apiCall('POST', `/api/admin/users/${u.id}/features`, { features: next });
  USERS = (await apiCall('GET', '/api/admin/users')).users; nav.rerender(); toast(t('common.saved'));
}));

/* Auftrag 34: lesbar statt roher Daten (vorher JSON direkt sichtbar, Umlaute fehlten) */
const AREA: Record<string, string> = { settings: 'Einstellungen', session: 'Einheiten', custom: 'Extra-Einheiten', adjust: 'Plan-Änderungen', profile: 'Profil', goal: 'Ziele', trend: 'Morgenwerte', coachMsg: 'Coach-Nachrichten', plan: 'Plan', nutrition: 'Essen', activity: 'Aufzeichnungen', illness: 'Krankheitsphasen' };
function conflictAreas(list: any[]): string { const s = new Set<string>(); list.forEach((c: any) => (c && c.values || []).forEach((v: any) => { const k = String((v && v.path) || '').split(/[|.]/)[0]; s.add(AREA[k] || 'weitere Daten'); })); return [...s].join(', ') || 'einzelne Einträge'; }
function backupCard(): string {
  const recovery = localStorage.getItem('ec_restore_previous');
  const conflicts = STATE.storageConflicts || [];
  const recoveryInfo = (recovery ? '<button class="btn ghost" data-act="bk-previous">Stand vor letzter Wiederherstellung zurückholen</button>' : '')
    + (conflicts.length ? '<div class="banner warn">Zwei gespeicherte Stände unterschieden sich. Die App zeigt den aktuellen Stand; der andere steckt im persönlichen Backup. Betroffen: ' + esc(conflictAreas(conflicts)) + '.</div>' + more('Technische Details', '<pre class="small" style="white-space:pre-wrap;overflow-wrap:anywhere">' + esc(JSON.stringify(conflicts,null,2)) + '</pre>') : '');
  const srv = isSyncOn() && BACKUPS ? (BACKUPS.length ? `<div class="lbl">${esc(t('data.serverBackups'))}</div><div class="list">${BACKUPS.slice(0, 7).map(b => `<div class="li" data-bk="${esc(b.day)}"><span class="grow"><span class="t">${dowShort(b.day)} ${fmtDate(b.day)}</span></span><button class="btn ghost sm" data-act="bk-restore">${esc(t('data.restore'))}</button></div>`).join('')}</div>` : `<div class="hint">${esc(t('data.firstBackupTonight'))}</div>`) : '';
  return `<div class="card stack">${recoveryInfo}<div class="hint">${esc(isSyncOn() ? t('data.backupSync') : t('data.backupLocal'))}</div>
    <div class="row"><button class="btn" data-act="backup-file">${esc(t('data.backupFile'))}</button><button class="btn ghost" data-act="backup-copy">${esc(t('data.backupCopy'))}</button></div>
    ${srv}
    ${more(t('data.restoreTitle'), `<div class="fld"><label for="bk-in">${esc(t('data.restoreLabel'))}</label><textarea class="inp" id="bk-in" rows="3" placeholder="${esc(t('data.restorePh'))}" style="font-family:ui-monospace,Menlo,monospace;font-size:11px"></textarea></div>
      <div class="row"><label class="btn ghost sm" for="bk-file">${esc(t('data.pickFile'))}</label><input type="file" id="bk-file" data-ch="bk-file" accept="application/json,.json,.txt,text/plain" hidden><button class="btn danger sm" data-act="backup-load">${esc(t('data.restoreBtn'))}</button></div>
      <div class="hint">${esc(t('data.restoreWarn'))}</div>`)}</div>`;
}
/* Erinnerung, wenn ohne Sync lange kein Backup gemacht wurde (für „Mehr“) */
export function backupDue(): boolean {
  if (isSyncOn() || !HAS_PLAN) return false;
  const last = STATE.lastBackupAt ? STATE.lastBackupAt.slice(0, 10) : null;
  return !last || daysBetween(last, todayStr()) >= 7;
}

function errorsCard(): string {
  const local = readErrors().slice(-8).reverse();
  return `<div class="card stack"><div class="hint">${esc(t('data.errorsHint'))}</div>
    ${local.length ? `<div class="list">${local.map(e => `<div class="li"><span class="grow"><span class="t small">${esc(e.msg)}</span><br><span class="s">${esc(new Date(e.at).toLocaleString('de-DE'))} · ${esc(e.where)} · ${esc(e.version)}</span></span></div>`).join('')}</div>` : empty(t('data.noErrors'))}</div>`;
}

const DOTS = '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" style="vertical-align:-3px" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>';
export function installSteps(): string {
  return `<ol class="small" style="padding-left:18px;margin:0">
    <li>${t('install.s1', { dots: DOTS })}</li><li>${t('install.s2', { share: ic('share') })}</li><li>${esc(t('install.s3'))}</li><li>${esc(t('install.s4'))}</li></ol>`;
}
function appCard(): string {
  return `<div class="card stack">${isStandalone() ? `<div class="hint">${esc(t('data.installed'))}</div>` : isIOS() ? `<div class="hint">${esc(t('data.installHow'))}</div>${installSteps()}` : `<div class="hint">${esc(t('data.installOther'))}</div>`}
    <button class="btn ghost sm" data-act="app-update">${esc(t('data.update'))}</button>
    <div class="hint">${esc(t('data.about', { app: APP.name }))}</div></div>`;
}

/* ---------- Aktionen ---------- */
async function busy(el: HTMLElement, fn: () => Promise<void>) {
  (el as HTMLButtonElement).disabled = true;
  try { await fn(); } catch (e: any) { toast(e.status === 0 || e instanceof TypeError ? t('sync.offline') : e.message); }
  finally { if (el.isConnected) (el as HTMLButtonElement).disabled = false; }
}
const val = (id: string) => ((document.getElementById(id) as HTMLInputElement | null)?.value || '').trim();
on('sync-now', el => busy(el, async () => { await syncNow(); toast(statusText()); nav.rerender(); }));
on('sync-setup', el => {
  const code = val('setup-code');
  return busy(el, async () => { await setupFirst(code || undefined); resetDatenCache(); toast(t('data.setupDone')); afterConnect(); });
});
/* Auftrag 28: „Ich habe schon ein Konto“ – 16 Zeichen = Wiederherstellungscode, 8 Zeichen = Kopplungscode von einem anderen Gerät */
on('acc-login', el => {
  const raw = val('acc-code'), n = raw.replace(/[^A-Za-z0-9]/g, '').length;
  if (n !== 8 && n !== 16) { toast(t('acc.loginLen')); return; }
  const keep = !!(document.getElementById('keep-pair') as HTMLInputElement | null)?.checked;
  return busy(el, async () => {
    try {
      if (n === 16) { await recoverWith(raw); toast(t('intro.rcRecovered')); }
      else { await pair(raw, keep); resetDatenCache(); toast(t('data.paired')); afterConnect(); }
    } catch (e: any) {
      if (e && e.status === 403) throw new Error(t(n === 16 ? 'acc.loginBadRc' : 'acc.loginBadPair'));
      throw e;
    }
  });
});
on('sync-pair', el => {
  const code = val('sync-code'); if (code.replace(/[^A-Za-z0-9]/g, '').length !== 8) { toast(t('data.codeLen')); return; }
  const keep = !!(document.getElementById('keep-pair') as HTMLInputElement | null)?.checked;
  return busy(el, async () => { await pair(code, keep); resetDatenCache(); toast(t('data.paired')); afterConnect(); });
});
on('sync-invite', el => {
  const code = val('inv-code'); if (code.replace(/[^A-Za-z0-9]/g, '').length !== 8) { toast(t('data.codeLen')); return; }
  const keep = !!(document.getElementById('keep-inv') as HTMLInputElement | null)?.checked;
  return busy(el, async () => { await setupWithInvite(code, val('inv-name'), keep); resetDatenCache(); toast(t('data.inviteDone')); afterConnect(); });
});
function afterConnect() {
  // Neuer Plan vom Server → die App lädt in sync.ts selbst neu. Sonst neu zeichnen.
  invalidate(); nav.render();
}
on('sign-out', el => { if (!armed(el, t('data.signOutSure'))) return; return busy(el, async () => { await signOut(); }); });
on('sync-off', el => { if (!armed(el, t('data.syncOffSure'))) return; stopSync(); resetDatenCache(); nav.rerender(); });
on('pair-create', el => busy(el, async () => { PAIR = await apiCall('POST', '/api/pair/create'); nav.rerender(); }));
on('dev-del', el => {
  if (!armed(el, t('common.reallyRemove'))) return;
  const id = (el.closest('[data-dev]') as HTMLElement).dataset.dev!;
  return busy(el, async () => { await apiCall('DELETE', '/api/devices/' + encodeURIComponent(id)); toast(t('data.devRemoved')); DEVICES = null; loadLists(); });
});
on('invite-create', el => busy(el, async () => { const r = await apiCall('POST', '/api/invites', { note: val('inv-note') }); NEW_INVITE = r.code; INVITES = (await apiCall('GET', '/api/invites')).invites; nav.rerender(); }));
/* Einladung als Link (Auftrag 5 E3) */
export function inviteLink(code: string): string { return location.origin + location.pathname.replace(/[^/]*$/, '') + '?invite=' + encodeURIComponent(code); }
on('invite-copy', async () => { if (!NEW_INVITE) return; try { await navigator.clipboard.writeText(inviteLink(NEW_INVITE)); toast(t('common.copied')); } catch (e) { toast(t('common.copyManual')); } });
on('invite-share', async el => {
  const code = el.dataset.code || NEW_INVITE; if (!code) return;
  const text = t('data.inviteMessage', { app: APP.name, link: inviteLink(code) });
  try { if ((navigator as any).share) await (navigator as any).share({ title: APP.name, text }); else { await navigator.clipboard.writeText(text); toast(t('common.copied')); } } catch (e) { /* abgebrochen */ }
});
let NEW_RC: string | null = null;
on('rc-new', el => { if (!armed(el, t('data.recoveryNewSure'))) return; return busy(el, async () => { NEW_RC = (await apiCall('POST', '/api/recovery', {})).code; nav.rerender(); }); });
/* Meine Daten als Datei (Auftrag 5 E1) */
on('acc-export', el => busy(el, async () => {
  const data = await apiCall('GET', '/api/me/export');
  const name = `${APP.name.toLowerCase()}-daten-${todayStr()}.json`;
  const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
  const file = typeof File !== 'undefined' ? new File([blob], name, { type: 'application/json' }) : null;
  if (file && (navigator as any).canShare && (navigator as any).canShare({ files: [file] })) { try { await (navigator as any).share({ files: [file], title: name }); return; } catch (e) { /* weiter mit Download */ } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  toast(t('data.exported'));
}));
/* Konto löschen (Auftrag 5 E1): „LÖSCHEN“ eintippen und noch einmal tippen */
on('acc-delete', el => {
  const word = ((document.getElementById('acc-confirm') as HTMLInputElement)?.value || '').trim();
  if (word.toUpperCase() !== 'LÖSCHEN') { toast(t('data.deleteTypeFirst')); return; }
  if (!armed(el, t('data.deleteSure'))) return;
  return busy(el, async () => { await deleteAccount(word); toast(t('data.deleted')); });
});
on('err-server', el => busy(el, async () => { SERVER_ERR = (await apiCall('GET', '/api/log')).errors || []; nav.rerender(); }));
on('bk-restore', el => {
  if (!armed(el, t('data.replaceAll'))) return;
  const day = (el.closest('[data-bk]') as HTMLElement).dataset.bk!;
  return busy(el, async () => {
    const res = await apiCall('GET', '/api/backups/' + day);
    if (!Array.isArray(res.records) || !res.records.length) throw new Error('Server-Sicherung ist leer oder ungueltig. Es wurde nichts ersetzt.');
    if (await applyBackup(backupFromRecords(res.records))) return;
    invalidate(); nav.render(); toast(t('data.restoredServer', { d: fmtDate(day) })); syncNotify();
  });
});
on('backup-file', () => shareBackupFile(() => nav.rerender()));
on('backup-copy', async () => {
  const txt = backupText();
  try { await navigator.clipboard.writeText(txt); markBackedUp(); toast(t('data.backupCopied')); nav.rerender(); }
  catch (e) { const ta = document.getElementById('bk-in') as HTMLTextAreaElement | null; if (ta) { const details = ta.closest('details'); if (details) details.open = true; ta.value = txt; ta.focus(); ta.select(); } toast(t('common.copyManual')); }
});
on('backup-load', async el => {
  const raw = val('bk-in'); if (!raw) { toast(t('data.restoreEmpty')); return; }
  let data: any; try { data = parseBackupText(raw); } catch (e) { toast(t('data.restoreInvalid')); return; }
  if (!isBackup(data)) { toast(t('data.restoreNoBackup')); return; }
  if (!armed(el, t('data.replaceAll'))) return;
  if (await applyBackup(data)) return;
  invalidate(); nav.render(); toast(t('data.restored'));
});
onChange('bk-file', el => {
  const file = (el as HTMLInputElement).files && (el as HTMLInputElement).files![0]; if (!file) return;
  const r = new FileReader(); r.onload = () => { const ta = document.getElementById('bk-in') as HTMLTextAreaElement | null; if (ta) ta.value = String(r.result || ''); toast(t('data.fileRead')); }; r.readAsText(file);
});
on('app-update', () => checkForUpdate(true));
void isPlan;

on('bk-previous', async el => {
  const raw = localStorage.getItem('ec_restore_previous');
  if (!raw) { toast('Kein vorheriger Stand vorhanden.'); return; }
  if (!armed(el, 'Aktuellen Stand ersetzen? Nochmals tippen.')) return;
  const data = parseBackupText(raw);
  if (await applyBackup(data)) return;
  invalidate(); nav.render(); toast('Vorheriger Stand wiederhergestellt.');
});

/* Auftrag 44: Teamsport und feste Gruppentermine bearbeiten – ein Baustein für Berücksichtigungen und Fragebogen (vorher zwei
   getrennte Formulare mit nur einem Team und Saison als festes Datum). Je Team: Art, Tage, Dauer, Spiele, Saison (Monate, jedes Jahr),
   Pausen (jedes Jahr, z. B. Winterpause), „endet am …“ und Feiertage. Speichern über das Ziel (Berücksichtigungen: vormerken und Plan
   anpassen; Fragebogen: Antworten). Die Logik dahinter steht in shared/teamseason.ts. */
import type { TeamSport, DayRange } from '../../../shared/profile';
import { normTeam, parseDayMonth, fmtDayMonth, monthRange, rangeMonths, seasonText, isTeamGame } from '../../../shared/teamseason';
import { esc } from '../util';
import { t } from '../../../shared/i18n';
import { on, onChange, field, select, toggle, readNumberInput, ic } from '../kit';
import { toast } from '../toast';
import { INPUTS } from '../../../shared/validate';

export interface TeamTarget { list: () => TeamSport[]; set: (list: TeamSport[]) => void }
const TARGETS: Record<string, TeamTarget> = {};
export function registerTeamTarget(id: string, tg: TeamTarget): void { TARGETS[id] = tg; }

export const TEAM_KINDS: [string, string][] = [['football', 'Teamsport (z. B. Fußball, Handball)'], ['run', 'Lauftreff'], ['bike', 'Radtreff'], ['swim', 'Schwimmgruppe'], ['strength', 'Kraft- oder Fitnesskurs']];
const DOWS = [1, 2, 3, 4, 5, 6, 0];
const MONTHS = (): [string, string][] => Array.from({ length: 12 }, (_, i) => [String(i + 1), t('month.' + (i + 1))]);
export const newTeam = (name = 'Teamsport'): TeamSport => ({ name, trainingDays: [], trainingMinutes: 90, gameDays: [], gameMinutes: 0, season: [], breaks: [], endsAt: null, onHolidays: false });

function teamCardHtml(id: string, ts0: TeamSport, i: number, n: number): string {
  const ts = normTeam(ts0); const game = isTeamGame(ts);
  const d = `data-t="${id}" data-i="${i}"`;
  const days = (key: 'trainingDays' | 'gameDays', sel: number[]) => `<div class="daychips">${DOWS.map(w => `<button class="chip ${sel.includes(w) ? 'on' : ''}" aria-pressed="${sel.includes(w)}" data-act="tm-day" ${d} data-k="${key}" data-d="${w}">${esc(t('dow.' + w))}</button>`).join('')}</div>`;
  const yn = (act: string, v: boolean) => `<div class="seg">${[['1', t('common.yes')], ['0', t('common.no')]].map(([k, l]) => `<button class="${(v && k === '1') || (!v && k === '0') ? 'on' : ''}" data-act="${act}" ${d} data-v="${k}">${esc(l)}</button>`).join('')}</div>`;
  const games = (ts.gameDays || []).length > 0 || ts.gameMinutes > 0;
  const seasons = ts.season || []; const season = seasons[0] || null;
  return `<div class="card flat tight stack" data-team="${i}">
    <div class="fgrid">${field(`tm-name-${id}-${i}`, t('tm.name'), ts.name || '', { data: `data-ch="tm" ${d} data-k="name"` })}${select(`tm-kind-${id}-${i}`, t('tm.kind'), ts.sport || 'football', TEAM_KINDS, `data-ch="tm-kind" ${d}`)}</div>
    <div class="lab">${esc(t('cons.teamDays'))}</div>${days('trainingDays', ts.trainingDays || [])}
    <div class="fgrid">${field(`tm-tmin-${id}-${i}`, t('cons.teamMin'), ts.trainingMinutes || 90, { dur: true, data: `data-ch="tm-num" ${d} data-k="trainingMinutes"` })}</div>
    <div class="lab">${esc(t(game ? 'cons.teamGames' : 'tm.groupRaces'))}</div>${yn('tm-games', games)}
    ${games ? `<div class="lab">${esc(t('cons.gameDays'))}</div>${days('gameDays', ts.gameDays || [])}<div class="fgrid">${field(`tm-gmin-${id}-${i}`, t('cons.gameMin'), ts.gameMinutes || 90, { dur: true, data: `data-ch="tm-num" ${d} data-k="gameMinutes"` })}</div>` : `<div class="hint">${esc(t('cons.noGames'))}</div>`}
    <div class="lab">${esc(t('tm.season'))}</div>
    <div class="seg" role="group">${[['all', t('tm.allYear')], ['months', t('tm.months')]].map(([k, l]) => `<button class="${(season ? 'months' : 'all') === k ? 'on' : ''}" data-act="tm-season-mode" ${d} data-v="${k}">${esc(l)}</button>`).join('')}</div>
    ${season ? seasons.map((r, j) => { const [sf, st] = rangeMonths(r); const x = j ? '-' + j : ''; return `<div class="fgrid" data-team-season="${j}">${select(`tm-sf-${id}-${i}${x}`, t('tm.from'), String(sf), MONTHS(), `data-ch="tm-season" ${d} data-j="${j}" data-k="from"`)}${select(`tm-st-${id}-${i}${x}`, t('tm.to'), String(st), MONTHS(), `data-ch="tm-season" ${d} data-j="${j}" data-k="to"`)}</div>${j ? `<button class="link" data-act="tm-season-del" ${d} data-j="${j}">Zeitraum ${j + 1} entfernen</button>` : ''}`; }).join('') + (seasons.length < 4 ? `<button class="btn ghost sm" data-act="tm-season-add" ${d}>${ic('plus')} Weiterer Zeitraum</button>` : '') : ''}
    <div class="lab">${esc(t('tm.breaks'))}</div>
    ${(ts.breaks || []).length ? `<div class="list" data-team-breaks>${(ts.breaks || []).map((b, j) => `<div class="li"><span class="grow small">${esc(`${fmtDayMonth(b.from)}–${fmtDayMonth(b.to)}${b.label ? ` · ${b.label}` : ''}`)}</span><button class="btn ghost sm" data-act="tm-break-del" ${d} data-j="${j}" aria-label="${esc(t('tm.breakDel'))}">${ic('close')}</button></div>`).join('')}</div>` : `<div class="hint">${esc(t('tm.noBreaks'))}</div>`}
    <div class="fgrid">${field(`tm-bf-${id}-${i}`, t('tm.breakFrom'), '', { inputmode: 'decimal', placeholder: '15.12.', data: `data-kb="daymonth" data-bf="${id}-${i}"` })}${field(`tm-bt-${id}-${i}`, t('tm.breakTo'), '', { inputmode: 'decimal', placeholder: '31.1.', data: `data-kb="daymonth" data-bt="${id}-${i}"` })}</div>
    <div class="row wrap" style="gap:6px"><button class="btn ghost sm" data-act="tm-break-add" ${d}>${ic('plus')} ${esc(t('tm.breakAdd'))}</button><button class="btn ghost sm" data-act="tm-break-quick" ${d} data-v="winter">${esc(t('tm.winter'))}</button><button class="btn ghost sm" data-act="tm-break-quick" ${d} data-v="summer">${esc(t('tm.summer'))}</button></div>
    <div class="fgrid">${field(`tm-end-${id}-${i}`, t('tm.endsAt'), ts.endsAt || '', { type: 'date', data: `data-ch="tm-end" ${d}` })}</div>
    ${toggle(`tm-hol-${id}-${i}`, t('tm.onHolidays'), !!ts.onHolidays, `data-ch="tm-hol" ${d}`)}
    <div class="xs muted" data-team-summary>${esc(seasonText(ts))}</div>
    ${n > 0 ? `<button class="link" data-act="tm-del" ${d}>${esc(t('tm.remove'))}</button>` : ''}</div>`;
}
/* Editor für ein Ziel: alle Teams und „weiteres hinzufügen“ */
export function teamEditor(id: string): string {
  const tg = TARGETS[id]; if (!tg) return '';
  const list = tg.list();
  return `<div class="stack" data-team-editor="${id}">${list.map((ts, i) => teamCardHtml(id, ts, i, list.length)).join('')}
    <button class="btn ghost" data-act="tm-add" data-t="${id}">${ic('plus')} ${esc(t(list.length ? 'tm.addMore' : 'tm.add'))}</button></div>`;
}

const edit = (el: HTMLElement, fn: (ts: TeamSport, list: TeamSport[]) => TeamSport | null) => {
  const tg = TARGETS[el.dataset.t!]; if (!tg) return;
  const list = tg.list().map(x => normTeam(x)); const i = +el.dataset.i!;
  if (!list[i]) return;
  const next = fn({ ...list[i] }, list);
  if (next) list[i] = next;
  tg.set(list);
};
on('tm-add', el => { const tg = TARGETS[el.dataset.t!]; if (!tg) return; const list = tg.list(); tg.set([...list, newTeam(list.length ? 'Gruppentermin' : 'Teamsport')]); });
on('tm-del', el => { const tg = TARGETS[el.dataset.t!]; if (!tg) return; tg.set(tg.list().filter((_, i) => i !== +el.dataset.i!)); });
on('tm-day', el => edit(el, ts => { const k = el.dataset.k as 'trainingDays' | 'gameDays'; const w = +el.dataset.d!; const cur = ts[k] || []; return { ...ts, [k]: cur.includes(w) ? cur.filter(x => x !== w) : [...cur, w].sort() }; }));
on('tm-games', el => edit(el, ts => el.dataset.v === '1' ? { ...ts, gameMinutes: ts.gameMinutes || (isTeamGame(ts) ? 90 : 60) } : { ...ts, gameDays: [], gameMinutes: 0 }));
on('tm-season-mode', el => edit(el, ts => ({ ...ts, season: el.dataset.v === 'months' ? [monthRange(8, 5)] : [] })));
onChange('tm-season', el => edit(el, ts => { const j = +(el.dataset.j || 0); const all = [...(ts.season || [])]; const [f, to] = all[j] ? rangeMonths(all[j]) : [8, 5]; const v = +(el as HTMLSelectElement).value; all[j] = monthRange(el.dataset.k === 'from' ? v : f, el.dataset.k === 'to' ? v : to); return { ...ts, season: all }; }));
/* Auftrag 46 (Vorschlag Q): mehrere Zeiträume, z. B. Hallen- und Feldsaison (gespeichert wurde die Liste schon) */
on('tm-season-add', el => edit(el, ts => { const all = ts.season || []; const [, to] = all.length ? rangeMonths(all[all.length - 1]) : [8, 5]; const f = to % 12 + 1; return { ...ts, season: [...all, monthRange(f, (f + 1) % 12 + 1)] }; }));
on('tm-season-del', el => edit(el, ts => ({ ...ts, season: (ts.season || []).filter((_, j) => j !== +el.dataset.j!) })));
onChange('tm', el => edit(el, ts => { const v = (el as HTMLInputElement).value.trim().slice(0, 40); return { ...ts, name: v || (isTeamGame(ts) ? 'Teamsport' : 'Gruppentermin') }; }));
onChange('tm-kind', el => edit(el, ts => { const v = (el as HTMLSelectElement).value; return { ...ts, sport: v === 'football' ? undefined : v as any }; }));
onChange('tm-num', el => {
  const k = el.dataset.k as 'trainingMinutes' | 'gameMinutes';
  const v = readNumberInput(el, INPUTS.skills[k]);
  if (v == null) return;
  edit(el, ts => ({ ...ts, [k]: Math.round(v) }));
});
onChange('tm-end', el => edit(el, ts => { const v = (el as HTMLInputElement).value; return { ...ts, endsAt: /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null }; }));
onChange('tm-hol', el => edit(el, ts => ({ ...ts, onHolidays: (el as HTMLInputElement).checked })));
on('tm-break-del', el => edit(el, ts => ({ ...ts, breaks: (ts.breaks || []).filter((_, j) => j !== +el.dataset.j!) })));
const QUICK: Record<string, DayRange> = { winter: { from: '12-15', to: '01-31', label: 'Winterpause' }, summer: { from: '07-01', to: '08-15', label: 'Sommerpause' } };
on('tm-break-quick', el => edit(el, ts => { const q = QUICK[el.dataset.v!]; if ((ts.breaks || []).some(b => b.label === q.label)) { toast(t('tm.breakExists')); return null; } return { ...ts, breaks: [...(ts.breaks || []), q] }; }));
on('tm-break-add', el => {
  const key = `${el.dataset.t}-${el.dataset.i}`;
  const fIn = document.querySelector(`[data-bf="${key}"]`) as HTMLInputElement | null, tIn = document.querySelector(`[data-bt="${key}"]`) as HTMLInputElement | null;
  const f = parseDayMonth(fIn && fIn.value), to = parseDayMonth(tIn && tIn.value);
  if (!f || !to) { toast(t('tm.breakInvalid')); (f ? tIn : fIn)?.focus(); return; }
  edit(el, ts => ({ ...ts, breaks: [...(ts.breaks || []), { from: f, to }] }));
});

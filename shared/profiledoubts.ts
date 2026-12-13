/* Auftrag 52 (Nachtrag 3): Widersprüche in den eigenen Angaben erkennen und fragen – nie still ändern.
   Neu, weil es bisher nur die Rückfrage zur Trainingszeit gab (traintime.timeQuestion); dieselbe Form: eine Frage, Vorschau, „Passt so“.
   1) Räder: im Fragebogen genannt, im Profil fehlt es (z. B. Rennrad „kommt bald“).
   2) Häufigkeit: Profil (Berücksichtigungen) und fester Wochenaufbau sagen Verschiedenes; der Fragebogen steht zur Info dabei.
   3) Schwerpunkt-Sätze mit veralteten Zahlen („Kraul … aktuell 25 m am Stück“, gemessen 100 m).
   „Passt so“ merkt sich die Frage mit ihrem Stand (doubtsOk[id] = sig); ändert sich etwas, kommt sie wieder. */
import type { Profile } from './profile';
import { BIKE_OPTIONS } from './onboarding';

export interface DoubtOption { key: string; label: string; preview: string[]; /** öffnet einen Bildschirm statt zu ändern */ go?: string }
export interface ProfileDoubt { id: 'bikes' | 'freq' | 'focus'; sig: string; title: string; text: string; options: DoubtOption[] }

const BIKE = Object.fromEntries(BIKE_OPTIONS) as Record<string, string>;
const SPORT: Record<string, string> = { swim: 'Schwimmen', bike: 'Rad', run: 'Laufen', strength: 'Kraft' };
const bikeList = (xs: string[]) => xs.map(b => BIKE[b] || b).join(', ') || 'keine';
const n = (f: any) => Array.isArray(f) ? (f[0] === f[1] ? `${f[0]}×` : `${f[0]}-${f[1]}×`) : '–';

function wpCounts(p: any): Record<string, number> | null {
  const wp = p.weekPattern; if (!wp || !Array.isArray(wp.slots) || !wp.slots.length) return null;
  const c: Record<string, number> = {};
  for (const s of wp.slots) { if (s.role === 'brick') continue; c[s.sport] = (c[s.sport] || 0) + 1; }
  return c;
}

export function profileDoubts(p0: Profile | null | undefined): ProfileDoubt[] {
  const p: any = p0; if (!p) return [];
  const ok = p.doubtsOk || {}; const a = p.answers || {}; const out: ProfileDoubt[] = [];
  // 1) Räder aus dem Fragebogen, die im Profil fehlen
  const qa: string[] = Array.isArray(a.bikes) ? a.bikes : []; const pb: string[] = Array.isArray(p.bikes) ? p.bikes : [];
  const miss = qa.filter(b => !pb.includes(b));
  if (miss.length && (p.sports || []).includes('bike')) {
    const after = [...miss, ...pb];
    out.push({ id: 'bikes', sig: `${qa.join(',')}|${pb.join(',')}`, title: `${bikeList(miss)} schon da?`,
      text: `Im Fragebogen steht ${bikeList(qa)}, im Profil nur ${bikeList(pb)}.`,
      options: [{ key: 'add', label: `Ja, ${bikeList(miss)} ist da`, preview: [`Räder: ${bikeList(pb)} → ${bikeList(after)}`, 'Der Plan nimmt draußen das passende Rad.'] },
        { key: 'ok', label: 'Noch nicht', preview: [] }] });
  }
  // 2) Häufigkeit: Profil gegen festen Wochenaufbau (der Wochenaufbau bestimmt den Plan)
  const wc = wpCounts(p); const pf = p.freq || {};
  if (wc) {
    const diff = ['swim', 'bike', 'run', 'strength'].filter(s => (p.sports || []).includes(s) && Array.isArray(pf[s]) && (wc[s] || 0) !== pf[s][0] && (wc[s] || 0) !== pf[s][1]);
    if (diff.length) {
      const qf = a.freq || {};
      const row = (src: (s: string) => string) => diff.map(s => `${SPORT[s]} ${src(s)}`).join(', ');
      const qTxt = diff.some(s => Array.isArray(qf[s])) ? ` Im Fragebogen: ${row(s => n(qf[s]))}.` : '';
      out.push({ id: 'freq', sig: diff.map(s => `${s}:${n(pf[s])}/${wc[s] || 0}/${n(qf[s])}`).join(','), title: 'Wie oft pro Woche?',
        text: `Dein Wochenaufbau: ${row(s => `${wc[s] || 0}×`)}. Unter Berücksichtigungen: ${row(s => n(pf[s]))}.${qTxt}`,
        options: [{ key: 'wp', label: 'Wochenaufbau stimmt', preview: diff.map(s => `${SPORT[s]}: ${n(pf[s])} → ${wc[s] || 0}×`) },
          { key: 'edit', label: 'Ändern', preview: [], go: 'mehr:beruecksichtigungen' }] });
    }
  }
  // 3) Schwerpunkt-Sätze mit veralteten Zahlen: „Kraul … 25 m am Stück“, gemessen bzw. eingetragen sind mehr
  const crawl = Number(p.skills && p.skills.swimCrawlM) || 0;
  const focus: string[] = Array.isArray(p.focus) ? p.focus : [];
  const fixed = focus.map(f => /kraul/i.test(f) && crawl > 0 ? f.replace(/(\d+)\s*m am Stück/, (m, x) => +x !== crawl ? `${crawl} m am Stück` : m) : f);
  const changed = focus.map((f, i) => [f, fixed[i]] as const).filter(([x, y]) => x !== y);
  if (changed.length) out.push({ id: 'focus', sig: changed.map(([x]) => x).join('|'), title: 'Schwerpunkt noch aktuell?',
    text: `Im Schwerpunkt steht noch „${(changed[0][0].match(/\d+\s*m am Stück/) || [''])[0]}“, gemessen sind ${crawl} m.`,
    options: [{ key: 'fix', label: 'Anpassen', preview: changed.map(([, y]) => y) }, { key: 'ok', label: 'Passt so', preview: [] }] });
  return out.filter(d => ok[d.id] !== d.sig);
}

/* Antwort übernehmen: liefert das neue Profil (oder null, wenn sich nichts ändert außer „gefragt“); replan sagt, ob der Plan neu rechnen soll */
export function applyProfileDoubt(p0: Profile, id: string, key: string): { profile: Profile; replan: boolean } | null {
  const d = profileDoubts(p0).find(x => x.id === id); if (!d) return null;
  const p: any = { ...p0, doubtsOk: { ...((p0 as any).doubtsOk || {}), [id]: d.sig } };
  if (id === 'bikes' && key === 'add') { const qa: string[] = p.answers.bikes; p.bikes = [...qa.filter((b: string) => !(p0 as any).bikes || !(p0 as any).bikes.includes(b)), ...((p0 as any).bikes || [])]; return { profile: p, replan: true }; }
  if (id === 'freq' && key === 'wp') { const wc = wpCounts(p0)!; const f = { ...(p.freq || {}) }; for (const s of Object.keys(f)) if (s in SPORT && (p.sports || []).includes(s) && Array.isArray(f[s]) && (wc[s] || 0) !== f[s][0] && (wc[s] || 0) !== f[s][1]) f[s] = [wc[s] || 0, wc[s] || 0]; p.freq = f; return { profile: p, replan: false }; }
  if (id === 'focus' && key === 'fix') { const crawl = Number(p.skills && p.skills.swimCrawlM) || 0; p.focus = (p.focus || []).map((f: string) => /kraul/i.test(f) ? f.replace(/(\d+)\s*m am Stück/, `${crawl} m am Stück`) : f); return { profile: p, replan: false }; }
  return { profile: p, replan: false };
}

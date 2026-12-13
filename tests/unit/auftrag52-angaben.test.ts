/* Auftrag 52 (Nachtrag 3): Widersprüche in den eigenen Angaben (Fehlerart P4). Nutzer 1 nachgestellt: Fragebogen Rennrad + Gravelbike,
   Profil nur Gravelbike; Fragebogen Rad 3× / Kraft 3×, Berücksichtigungen 2× / 2×, Wochenaufbau 3× / 1×; Schwerpunkt „Kraul … aktuell 25 m
   am Stück“, gemessen 100 m. Nie still ändern: Frage mit Vorschau, „Passt so“ hält, bis sich etwas ändert. */
import { describe, test, expect } from 'vitest';
import { profileDoubts, applyProfileDoubt } from '../../shared/profiledoubts';
import { defaultProfile } from '../../shared/profile';
import { textIssues, shortTitle } from '../../shared/texttidy';

const P1: any = { ...defaultProfile(), sports: ['swim', 'bike', 'run', 'strength', 'football'], bikes: ['gravel', 'trainer'], freq: { swim: [2, 2], bike: [2, 2], run: [2, 3], strength: [2, 2] },
  answers: { bikes: ['road', 'gravel', 'trainer'], freq: { swim: [2, 2], bike: [3, 3], run: [2, 2], strength: [3, 3] } }, skills: { swimCrawl: 'some', swimCrawlM: 100 },
  focus: ['Schwimmen ist die Schwäche: Kraul wird neu gelernt (aktuell 25 m am Stück), sonst Brust. Viel Technik, kurze Kraul-Wiederholungen.', 'Langfristig sehr effizient laufen (z. B. 4:30/km bei Puls 120), deshalb viel Zone 2.'],
  weekPattern: { slots: [{ dow: 2, sport: 'swim', role: 'swim' }, { dow: 2, sport: 'strength', role: 'full' }, { dow: 3, sport: 'bike', role: 'key' }, { dow: 4, sport: 'run', role: 'easy' },
    { dow: 5, sport: 'bike', role: 'easy' }, { dow: 6, sport: 'swim', role: 'swim' }, { dow: 6, sport: 'bike', role: 'long' }, { dow: 6, sport: 'run', role: 'brick' }, { dow: 0, sport: 'run', role: 'long' }] } };

describe('P4: Widersprüche in den eigenen Angaben', () => {
  test('Nutzer 1: drei Rückfragen mit Vorschau, Texte ohne Befund', () => {
    const ds = profileDoubts(P1);
    expect(ds.map(d => d.id)).toEqual(['bikes', 'freq', 'focus']);
    const [b, f, fo] = ds;
    expect(b.title).toBe('Rennrad schon da?'); expect(b.options[0].preview[0]).toContain('→ Rennrad, Gravelbike');
    expect(f.text).toContain('Wochenaufbau: Rad 3×, Kraft 1×'); expect(f.text).toContain('Berücksichtigungen: Rad 2×, Kraft 2×'); expect(f.text).toContain('Fragebogen: Rad 3×, Kraft 3×');
    expect(f.options[0].preview).toEqual(['Rad: 2× → 3×', 'Kraft: 2× → 1×']); // Laufen (2-3× gegen 2×) passt, wird nicht gefragt
    expect(fo.options[0].preview[0]).toContain('aktuell 100 m am Stück');
    for (const d of ds) { expect(shortTitle(d.title)).toBe(d.title); for (const x of [d.text, ...d.options.flatMap(o => [o.label, ...o.preview])]) expect(textIssues(x), x).toEqual([]); }
  });
  test('Übernehmen ändert genau das Gezeigte, danach keine Frage mehr dazu', () => {
    let p: any = P1;
    const r1 = applyProfileDoubt(p, 'bikes', 'add')!; expect(r1.replan).toBe(true); expect(r1.profile.bikes).toEqual(['road', 'gravel', 'trainer']); p = r1.profile;
    const r2 = applyProfileDoubt(p, 'freq', 'wp')!; expect(r2.replan).toBe(false); expect(r2.profile.freq).toEqual({ swim: [2, 2], bike: [3, 3], run: [2, 3], strength: [1, 1] }); p = r2.profile;
    const r3 = applyProfileDoubt(p, 'focus', 'fix')!; expect(r3.profile.focus![0]).toContain('100 m am Stück'); expect(r3.profile.focus![1]).toBe(P1.focus[1]); p = r3.profile;
    expect(profileDoubts(p)).toEqual([]);
    expect(p.weekPattern).toBe(P1.weekPattern); // Wochenaufbau bleibt unberührt
  });
  test('„Noch nicht“ / „Passt so“ hält, bis sich die Angaben ändern', () => {
    const r = applyProfileDoubt(P1, 'bikes', 'ok')!; expect(r.profile.bikes).toEqual(P1.bikes);
    expect(profileDoubts(r.profile).map(d => d.id)).not.toContain('bikes');
    const p2: any = { ...r.profile, answers: { ...P1.answers, bikes: ['road', 'tt', 'gravel', 'trainer'] } };
    expect(profileDoubts(p2).map(d => d.id)).toContain('bikes');
  });
  test('Gegenproben: keine Frage bei passenden Angaben, ohne Rad, ohne Wochenaufbau, bei Spanne', () => {
    expect(profileDoubts({ ...P1, bikes: ['road', 'gravel', 'trainer'] }).map(d => d.id)).not.toContain('bikes');
    expect(profileDoubts({ ...P1, sports: ['swim', 'run', 'strength'] }).map(d => d.id)).not.toContain('bikes');
    expect(profileDoubts({ ...P1, weekPattern: null }).map(d => d.id)).not.toContain('freq');
    expect(profileDoubts({ ...P1, freq: { ...P1.freq, bike: [2, 3], strength: [1, 2] } }).map(d => d.id)).not.toContain('freq');
    expect(profileDoubts({ ...P1, skills: { swimCrawlM: 25 } }).map(d => d.id)).not.toContain('focus');
    expect(profileDoubts({ ...P1, focus: ['Laufen 10 m am Stück'] }).map(d => d.id)).not.toContain('focus'); // nur Kraul-Sätze
    expect(profileDoubts(null)).toEqual([]);
  });
});

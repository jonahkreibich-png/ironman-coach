/* Auftrag 53, Punkt 4: Verständlichkeit (Fehlerart W1, docs/fehlerarten.md). Fachwörter und Abkürzungen dürfen nur erklärt erscheinen:
   - in Klammern hinter dem einfachen Wort („Fitness (CTL)“) oder mit Erklärung in Klammern dahinter („Sweet Spot (knapp unter der Schwelle)“),
   - als Link ins Lexikon (`termLink`, im Bildschirm `.term`), oder
   - im Lexikon selbst.
   Eine Liste für Bildschirme (Anzeige-Prüfer), Coach-Texte und Mitteilungen (Text-Prüfer). Das Lexikon (shared/glossary.ts) erklärt jedes Wort. */

export interface Jargon { term: string; re: RegExp; plain: string; internal?: boolean }
export const JARGON: Jargon[] = [
  /* Auftrag 55 (Fehlerart W1): Rechengrößen der App (internal) stehen außerhalb des Lexikons gar nicht da, auch nicht in Klammern
     („Fitness (CTL)“ → „Fitness“) – sie bedeuten dir nichts. Gerätewörter (HFV, FTP …) dürfen hinter dem einfachen Wort stehen,
     damit du den Wert auf Uhr oder Ring wiederfindest. */
  { term: 'CTL', re: /\bCTL\b/, plain: 'Fitness', internal: true },
  { term: 'ATL', re: /\bATL\b/, plain: 'Müdigkeit', internal: true },
  { term: 'TSB', re: /\bTSB\b/, plain: 'Form', internal: true },
  { term: 'ACWR', re: /\bACWR\b/, plain: 'Belastung zuletzt im Vergleich', internal: true },
  { term: 'TSS', re: /\bTSS\b/, plain: 'Belastung', internal: true },
  { term: 'HFV', re: /\bHFV\b|\bHRV\b/, plain: 'Erholungswert' },
  { term: 'RPE', re: /\bRPE\b/, plain: 'Anstrengung 1–10' },
  { term: 'VDOT', re: /\bVDOT\b/, plain: 'Lauf-Leistungswert' },
  { term: 'CSS', re: /\bCSS\b/, plain: 'Schwimm-Schwelle' },
  { term: 'FTP', re: /\bFTP\b/, plain: 'Rad-Schwelle in Watt' },
  { term: 'LTHR', re: /\bLTHR\b/, plain: 'Schwellenpuls' },
  { term: 'Sweet Spot', re: /\bSweet[ -]?Spot\b/i, plain: 'knapp unter der Schwelle' },
  { term: 'Over-Unders', re: /\bOver[ -]?Unders?\b/i, plain: 'Wechsel knapp über und unter der Schwelle' },
  { term: 'Entkopplung', re: /\bEntkopplung\b/i, plain: 'Puls steigt bei gleichem Tempo' },
  { term: 'SWOLF', re: /\bSWOLF\b/, plain: 'Züge plus Sekunden je Bahn' }
];
/** Auftrag 54 (6): nur für den Prüfer (nicht automatisch erklärt) – Kennzahlen ohne Bedeutung („Belastung 0,74“) und Abkürzungen („14 Pkt.“);
    die Stelle muss umgeschrieben werden */
export const UNCLEAR: Jargon[] = [
  { term: 'Belastungs-Verhältnis', re: /\bBelastungs-?[Vv]erhältnis\b|\bBelastung:? \d,\d\d\b/, plain: 'so viel wie gewohnt (in %)' },
  { term: 'Pkt.', re: /\b\d+ Pkt\./, plain: 'Punkte' }
];

/* Titel: das einfache Wort statt des Fachworts (kurz, „Rad-Intervalle 3×10 min zügig“) */
const TITLE_WORD: [RegExp, string][] = [[/\bSweet[ -]?Spot\b/gi, 'zügig'], [/\bOver[ -]?Unders?\b/gi, 'Schwellen-Wechsel']];
/** Erklärung in Klammern beginnt mit einem Wort, nicht mit Zahl, Puls oder Zone („Sweet Spot (Puls 150)“ erklärt nichts) */
const EXPLAINS = /^\s?\((?!\s*(?:\d|ca\.|etwa|Puls|Z\d|Zone|±|\+|−|-))[^)]*[A-Za-zÄÖÜäöüß]{5}/;
/** steht das Wort an Stelle i erklärt? „Wort (TERM)“, „TERM (Erklärung)“ oder „TERM: …“ */
function explainedAt(text: string, i: number, len: number): boolean {
  const before = text.slice(Math.max(0, i - 2), i), after = text.slice(i + len, i + len + 60);
  if (/\(\s?$/.test(before)) return true;                              // Fitness (CTL) / Wert (CTL 51)
  if (EXPLAINS.test(after) || /^:\s/.test(after)) return true;         // Sweet Spot (knapp …) / CTL: Fitness …
  return false;
}
const reG = (j: Jargon) => new RegExp(j.re.source, j.re.flags.includes('g') ? j.re.flags : j.re.flags + 'g');
/** Fachwörter, die in einem Text ohne Erklärung stehen. Erklärt beim ersten Vorkommen reicht für den ganzen Text. */
export function jargonIssues(text: string): string[] {
  const s = String(text || ''); const out: string[] = [];
  for (const j of JARGON) { const m = reG(j).exec(s); if (m && (j.internal || !explainedAt(s, m.index, m[0].length))) out.push(`Fachwort ohne Erklärung: ${j.term} (einfacher: ${j.plain}) in „${s.slice(Math.max(0, m.index - 30), m.index + m[0].length + 30).replace(/\s+/g, ' ').trim()}“`); }
  for (const j of UNCLEAR) { const m = reG(j).exec(s); if (m) out.push(`Unklare Kennzahl: ${m[0]} (einfacher: ${j.plain}) in „${s.slice(Math.max(0, m.index - 30), m.index + m[0].length + 30).replace(/\s+/g, ' ').trim()}“`); }
  return out;
}
/** Anzeige (Auftrag 53): Titel bekommen das einfache Wort; in Texten wird das erste unerklärte Fachwort erklärt
    („Sweet Spot“ → „Sweet Spot (knapp unter der Schwelle)“, „… Sweet Spot (Puls 150)“ → „… (knapp unter der Schwelle, Puls 150)“). */
export function plainWords(text: any, mode: 'title' | 'text' = 'text'): string {
  let s = String(text == null ? '' : text);
  if (mode === 'title') { for (const [re, to] of TITLE_WORD) s = s.replace(re, to); return s; }
  return plainWordsSeq()(s);
}
/** wie plainWords, aber für mehrere Texte eines Fensters nacheinander: jedes Fachwort wird nur beim ersten Vorkommen erklärt */
export function plainWordsSeq(): (text: any) => string {
  const seen = new Set<string>();
  return (text: any) => {
    let s = String(text == null ? '' : text);
    // Auftrag 55: Rechengrößen nie zeigen – „Fitness (CTL)“ → „Fitness“, „(CTL 51)“ → „(51)“, sonst das einfache Wort
    for (const j of JARGON) if (j.internal) s = s.replace(new RegExp(`\\s?\\(\\s?${j.term}\\s?\\)`, 'g'), '').replace(new RegExp(`\\(${j.term}\\s+`, 'g'), '(').replace(reG(j), j.plain);
    for (const j of JARGON) {
      if (j.internal) continue;
      if (seen.has(j.term)) continue;
      const m = reG(j).exec(s); if (!m) continue; seen.add(j.term);
      if (explainedAt(s, m.index, m[0].length)) continue;
      const end = m.index + m[0].length; const rest = s.slice(end);
      s = /^\s?\(/.test(rest) ? s.slice(0, end) + rest.replace(/^\s?\(/, ` (${j.plain}, `) : s.slice(0, end) + ` (${j.plain})` + rest;
    }
    return s;
  };
}

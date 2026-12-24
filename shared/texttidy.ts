/* Auftrag 46, Punkt 5: kurze, einfache Texte an einer Stelle.
   - shortTitle: Einheiten-Titel für die Anzeige (höchstens etwa 40 Zeichen; gespeicherter Plan-Titel bleibt, daran hängen Stufen und Vergleiche)
   - plainText: interne Wörter und alte Formulierungen (auch in schon gespeicherten Nachrichten) in einfache Sprache
   - splitMsg: Kernaussage + höchstens 2 kurze Sätze, der Rest erst beim Antippen
   - textIssues: Text-Prüfer (Titel, Wiederholung des Titels, doppelte Zahlen, interne Wörter, Geschlecht, Widersprüche) für Tests über
     alle Bildschirme, Coach-Nachrichten und Mitteilungen. In sich geschlossen wie repeatcheck.ts (läuft per toString() auch im Browser). */
import { plainWords } from './plainwords';
export const TITLE_MAX = 40;
export function shortTitle(title: any): string {
  let t = plainWords(String(title == null ? '' : title), 'title').trim(); // Auftrag 53: einfache Wörter statt Fachwörter
  t = t.replace(/^Schwimmen: (?:Kraul|Schwimmen|Brust) lernen, Stufe \d+: ([^·(→;]+?)(?:\s*·[^(→;]*)?\s*(?:\(([\d.]+ m)\))?$/, (_m, a, m) => `Schwimmen: ${String(a).trim()}${m ? ', ' + m : ''}`);
  if (t.length <= TITLE_MAX) return t;
  t = t.replace(/\s*\((?:Gravelbike|Rennrad|Mountainbike|Zeitfahrrad|Trekkingrad|E-Bike)\)/g, '').replace(/ mit (\d+ min )/, ', $1').replace(/, mit /g, ' mit ').trim();
  // Auftrag 51 (Mitteilung vom 12.12.): „…, mit Kadenz-Blöcken“ wurde zu „…, Kadenz-Blöcken“ – ohne „mit“ falsch und wie eine eigene Einheit
  while (t.length > TITLE_MAX) { const i = Math.max(t.lastIndexOf(' · '), t.lastIndexOf(', '), t.lastIndexOf(' ('), t.lastIndexOf(' mit ')); if (i < 12) break; t = t.slice(0, i).trim(); }
  return t;
}
/* Auftrag 51: Titel einer Coach-Karte, wie die App ihn zeigt (vorher nur in web/src/views/coach.ts; der Coach-Prüfer prüfte deshalb den
   gespeicherten Titel „Plan an die Trainingsregeln angepasst“, den niemand sieht). Eine Stelle für App, Prüfer und Tests. */
export function cardTitle(title: any): string {
  const t0 = plainWords(plainText(title), 'title').replace(/^Bewertung aktualisiert: /, 'Bewertung: ').replace(/^Plan an die Trainingsregeln angepasst$/, 'Plan angepasst');
  const m = /^(Bewertung: )(.+)$/.exec(t0); return m ? m[1] + shortTitle(m[2]) : t0;
}
const SWAP: [RegExp, string | ((...a: any[]) => string)][] = [
  [/Schwimmen: (?:Kraul|Schwimmen|Brust) lernen, Stufe \d+: ([^·(→;.]+?)(?:\s*·[^(→;.]*)?\s*\(([\d.]+ m)\)/g, 'Schwimmen: $1, $2'],
  [/Korrigiert: neu bewertet mit deinen geänderten Werten\. Die alte Bewertung gilt nicht mehr\.\s*/g, ''], [/^Neu bewertet: /, ''],
  [/(\d+) m mit Pull Buoy am Stück \(eigener Nachweis, kein Kraulnachweis ohne Hilfsmittel\)/g, 'Neu: $1 m am Stück mit Pull Buoy'],
  [/Im Ziel bringt es denselben Reiz bei weniger Müdigkeit\./g, 'Im Ziel bringt es genauso viel und macht weniger müde.'],
  [/Ich habe deinen Plan mit den Trainingsregeln abgeglichen und (eine Einheit|\d+ Einheiten) angepasst(?:, zum Beispiel)?/g, 'Angepasst: $1'],
  [/Aktualisierte Schwimmnachweise[^;.]*/g, 'Stufe an deine Werte angepasst'],
  [/ ?\((\d+) m Kraul am Stück nachgewiesen\)/g, ' ($1 m Kraul am Stück geschafft)'], [/nachgewiesen sind/g, 'geschafft hast du'], [/am Stück nachgewiesen/g, 'am Stück geschafft'],
  [/ Puls für [^:]{3,120}: (\d+-\d+) bpm\./g, '']
];
export function plainText(text: any, sex?: string | null): string {
  let t = String(text == null ? '' : text); for (const [re, to] of SWAP) t = t.replace(re, to as any);
  if (sex === 'm') t = t.replace(/\s*Bei Frauen auch auf Zyklus-Veränderungen achten\./g, '').replace(/Ausdauersport, Frauen, /g, 'Ausdauersport, ').replace(/bei Frauen, /g, 'bei ');
  // älterer Widerspruch: „wird länger“ bzw. „nach oben“ neben „so gut wie dein Bestwert“
  if (/so gut wie dein Bestwert/.test(t)) t = t.replace(/\s*Über die letzten Einheiten geht es nach oben\./g, '').replace(/ am Stück wird länger/g, ' am Stück');
  return t.trim();
}
/* Auftrag 47, Punkt 5: schon beim Erzeugen sauber speichern (nicht erst bei der Anzeige) – Nachrichten des Coachs und Anpassungen */
export function cleanMsg<T extends any>(m0: T, sex?: string | null): T {
  const m: any = m0; if (!m || m.from === 'user' || m.deleted) return m0;
  const out: any = { ...m }; let ch = false;
  for (const k of ['title', 'text', 'resultText']) if (typeof m[k] === 'string' && m[k]) { const t = plainText(m[k], sex); if (t !== m[k]) { out[k] = t; ch = true; } }
  return ch ? out : m0;
}
export function cleanAdj<T extends any>(a0: T): T {
  const a: any = a0; if (!a) return a0; const out: any = { ...a }; let ch = false;
  for (const k of ['what', 'reason']) if (typeof a[k] === 'string' && a[k]) { const t = plainText(a[k]); if (t && t !== a[k]) { out[k] = t; ch = true; } }
  return ch ? out : a0;
}
/** Kernaussage und höchstens 2 kurze Sätze; Rest = Details */
/* Auftrag 51 (echte Daten): Sätze der Kernaussage zählen (Regel: eine Kernaussage + höchstens 2 kurze Sätze = 3).
   Ein Gruß am Anfang („Guten Morgen!“, „Moin Jonah!“) zählt nicht als Satz. */
const GREET = /^(?:Guten Morgen|Morgen|Moin|Hey|Hallo|Hi|Servus)\b[^.!?]{0,30}[!.,]\s*/;
export function leadSentences(s: string): number {
  return String(s || '').replace(GREET, '').split(/(?<=[.!?])\s+(?=[A-ZÄÖÜ„])/).filter(x => x.trim().length > 2).length;
}
export function splitMsg(text: string, max = 200): { lead: string; more: string } {
  const t = String(text || '').trim();
  // Auftrag 47: der erste Absatz ist schon die Kernaussage (Bewertung, Wochenrückblick) → Rest beim Antippen
  const p = t.indexOf('\n\n'); if (p > 0 && p <= 300 && t.length - p > 25) return { lead: t.slice(0, p).trim(), more: t.slice(p).trim() };
  if (t.length <= max) return { lead: t, more: '' };
  // Satzende: nicht nach Datum („1.12.“), Abkürzung („z. B.“) oder Nummerierung
  const cuts: number[] = []; const re = /[.!?](?=\s+[A-ZÄÖÜ„👍🔧➡]|\n)/gu; let m: RegExpExecArray | null;
  while ((m = re.exec(t))) { const before = t.slice(0, m.index + 1); if (/(?:\b\d{1,2}|\b[a-zA-Z]|\bbzw|\bca|\betwa|\bmind|\binkl)\.$/.test(before)) continue; cuts.push(m.index + 1); }
  let at = 0; for (const [i, c] of cuts.entries()) { if (i > 2 || (i > 0 && c > max)) break; at = c; }
  if (!at || t.length - at < 25) return { lead: t, more: '' };
  return { lead: t.slice(0, at).trim(), more: t.slice(at).trim() };
}
/** Befunde eines Textes; title = Überschrift dazu; kind: 'title' prüft nur die Länge */
export function textIssues(text: string, o: { title?: string; sex?: string | null; card?: boolean; maxTitle?: number; /** Überschrift des Teils (Einschwimmen, Hauptteil …) */ head?: string } = {}): string[] {
  const out: string[] = []; const t = String(text || ''); const title = String(o.title || '').trim(); const max = o.maxTitle || 45;
  const bad = /Kraulnachweis|Schwimmnachweis|\bNachweis|nachgewiesen|denselben Reiz|\bReize?\b|Plan-Pflege|Upkeep|Trainingsregeln? (?:abgeglichen|angepasst)|mit den Trainingsregeln|Kraul lernen, Stufe \d|\b(?:Daten-Check|plancheck|ladder|undefined|NaN)\b/;
  const hit = bad.exec(t) || bad.exec(title); if (hit) out.push(`internes Wort „${hit[0]}“`);
  if (title.length > max) out.push(`Titel ${title.length} Zeichen: ${title}`);
  const n = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim();
  if (title && n(title).length >= 12 && n(t).includes(n(title))) out.push(`Titel im Text wiederholt: ${title}`);
  if (o.sex === 'm' && /\bFrauen\b|\bZyklus\b(?! des Plans)|\bPeriode\b|Wechseljahre/.test(t)) out.push('Hinweis für Frauen bei Männern');
  if (o.sex === 'f' && /\bals Mann\b/.test(t)) out.push('Hinweis für Männer bei Frauen');
  if (/(wird|werden) länger|geht es nach oben/.test(t + ' ' + title) && /so gut wie dein Bestwert/.test(t)) out.push('widersprüchlich: „länger“ und „so gut wie dein Bestwert“');
  // Auftrag 57, Fehlerart E12: „ohne Intervalle“ neben gezählten Intervallen im Zielbereich (Vergleichslauf 3.47.0)
  if (/ohne Intervalle (?:gelaufen|gefahren|geschwommen)/.test(t) && /Intervall(?:e|en)? im Zielbereich/.test(t.replace(/(?:^|\s)0 von \d+ Intervallen im Zielbereich/g, ''))) out.push('widersprüchlich: „ohne Intervalle“ und Intervalle im Zielbereich');
  // Auftrag 56: Bezug auf weibliche Wörter mit „das“ („keine Einheit an, das ich ändern kann“ – echter Coach-Text)
  { const rp = /\b(?:Einheit|Woche|Regel|Frage|Änderung|Prognose|Krankheitsphase|Notiz)\b[^.,;:!?]{0,25}, das (?:ich|du|wir|sie|es)\b/.exec(t); if (rp) out.push(`Bezug falsch („das“ statt „die“): ${rp[0]}`); }
  // Auftrag 57: Vergleich mit sich selbst („16 min statt 16 min“, „mehr … (5 statt 5)“) – Rundung hat den Unterschied verschluckt
  { const ss = /(?<![\d:,.])(\d+(?:[:,.]\d+)?)( ?(?:min|km|m|W|s|%|\/km|\/100 m)?) statt \1\2(?![\d:,.])/.exec(t + ' ' + title); if (ss) out.push(`gleiche Zahl verglichen: ${ss[0]}`); }
  // ebenso „6:35/km (vor 3 Wochen 6:35/km)“ – Score-Gründe, nachdem die angezeigte Schwelle der Profil-Wert ist (eine Schwelle)
  { const sv = /(?<![\d:,.])(\d+(?:[:,.]\d+)?)( ?(?:min|km|m|W|s|%|\/km|\/100 m|km\/h)?) \((?:vor|seit) [^()]{1,20}? \1\2\)/.exec(t + ' ' + title); if (sv) out.push(`gleiche Zahl verglichen: ${sv[0]}`); }
  // Auftrag 54 (1b): Minuten nie mit Komma, sondern mm:ss („22:30 min“)
  { const dm = /(?<![\d:])\d+,\d+(?: (?:statt|von|bis|oder|und|[–-]) \d+(?::\d\d)?)? ?(?:min|Minuten)\b/.exec(t + ' ' + title); if (dm) out.push(`Minuten mit Komma: ${dm[0]}`); }
  // Auftrag 49: Reste aus dem Zusammenbau – doppelte bzw. verschachtelte Klammern, leere oder offene Klammern, Klammerhinweis, der ein Wort
  // davor bzw. der Überschrift wiederholt („einschwimmen … (einschwimmen)“), abgehackte Sätze („… und“, „danach Technik:“ am Ende)
  for (const line of t.split('\n')) {
    let depth = 0, maxDepth = 0; for (const ch of line) { if (ch === '(') { depth++; maxDepth = Math.max(maxDepth, depth); } else if (ch === ')') depth--; if (depth < 0) break; }
    if (/\(\s*\(|\)\s*\)/.test(line) || maxDepth > 1) out.push(`Klammern verschachtelt: ${line.slice(0, 80)}`);
    else if (depth !== 0) out.push(`Klammer nicht geschlossen: ${line.slice(0, 80)}`);
    if (/\(\s*[,.;:]?\s*\)/.test(line)) out.push(`leere Klammer: ${line.slice(0, 80)}`);
    for (const m of line.matchAll(/\(([^()\d]{3,40})\)/g)) {
      const inner = n(m[1]).split(' ').filter(w => w.length >= 5);
      // nur im selben Satz („…; am 14.10. 100 m (Bestwert)“ zweimal in einer Zeile mit Kraul und Pull Buoy ist kein Rest)
      // Auftrag 54: Aufzählung („Schwimmen (Generalprobe), Rad und Koppellauf (Generalprobe)“) – jede Einheit für sich
      const sentence = line.slice(0, m.index).split(/[.;!?]\s|\s–\s|,\s|\sund\s/).pop() || '';
      const before = new Set([...n(sentence).split(' '), ...n(o.head || '').split(' ')]);
      const rep = inner.find(w => before.has(w));
      if (rep) out.push(`Klammer wiederholt „${rep}“: ${line.slice(0, 80)}`);
    }
    // Überschriften („Hauptteil:“) sind kein abgehackter Satz; „dreht mit“ ist ein Verb
    if (/(?:\b(?:und|oder|danach|dann|bis|zum|zur|für|aber)|[,:;(–-])\s*$/i.test(line.trim()) && line.trim().length > 3 && !/^[\p{L} -]{2,30}:$/u.test(line.trim()) && !/\t\s*[–-]$/.test(line.trimEnd())) out.push(`abgehackt: ${line.slice(0, 80)}`);
    if (/\s[.,;:](?![0-9A-Za-z])|[.]{2}(?!\.)|[,;]\s*[.](?![0-9A-Za-z])|[?!][:;,]/.test(line.replace(/\.\.\./g, '…'))) out.push(`Satzzeichen doppelt: ${line.slice(0, 80)}`);
  }
  // Auftrag 51: der Titel gehört zur Karte (echte Daten: Titel „Langer Lauf 70 min“, Text „70 min … 70 von 70 min“)
  /* Auftrag 51 (echte Daten): „2:59/100 m“ ist eine Einheit (Pace), keine Zahl; im Titel zählt jede Zahl einmal („3 × 100 m + 4 × 100 m Kraul“ ist
     der Name der Einheit, keine Wiederholung) */
  if (o.card) { const NUM = /(?<![\d.,:/])\d{2,}(?:[.,:]\d+)?(?:\s?(?:min|m|km|W|bpm|%))(?![\p{L}\d])/gu; const key = (x: string) => x.replace(/[.\s]/g, ''); const seen = new Map<string, number>(); for (const k of new Set([...String(o.title || '').matchAll(NUM)].map(m => key(m[0])))) seen.set(k, 1); for (const m of t.matchAll(NUM)) { const k = key(m[0]); seen.set(k, (seen.get(k) || 0) + 1); } for (const [k, c] of seen) if (c > 1) out.push(`Zahl ${k} steht ${c}× auf der Karte`); }
  return out;
}

/** Auftrag 55: „Lockere Ausfahrt 40 min (Gravelbike)“ → „Lockere Ausfahrt (Gravelbike)“, wenn die 40 min gleich daneben als Zahl stehen
    (jede Zahl nur einmal pro Karte). Nur die Gesamtdauer als eigenes Wort – „3×10 min“, „2× 40 min“ oder „1:40 min“ bleiben. */
export function withoutDur(title: string, min: any): string {
  const m = Math.round(+min); if (!title || !Number.isFinite(m) || m <= 0) return title;
  const out = title.replace(new RegExp(`(?<![×x\\d:,.]\\s?)\\s*\\b${m}\\s?min\\b`), '').replace(/\s{2,}/g, ' ').replace(/\s+([),.])/g, '$1').trim();
  return out.length >= 3 ? out : title;
}

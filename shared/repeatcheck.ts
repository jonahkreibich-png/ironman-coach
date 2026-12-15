/* Auftrag 43 (Vorschlag G): Wiederholungs-Prüfer für Texte an einer Stelle. Vorher steckte er nur im Browser-Test (Auftrag 41) und prüfte
   nur, was in der App sichtbar ist. Jetzt prüft dieselbe Regel auch Mitteilungen, den Wochenrückblick und Coach-Texte.
   Gesucht: „X → X“ (vorher = nachher), leeres vorher/nachher, derselbe Satzteil mehrfach in einer Zeile, gleiche oder fast gleiche Zeilen
   in einem Text, interne Platzhalter.
   Wichtig: Die Funktionen sind in sich geschlossen (keine Variablen von außen), damit der Browser-Test sie per toString() im Browser
   ausführen kann (tests/e2e/auftrag41-wiederholung.spec.ts) – eine Regel, nicht zwei. */

export function normText(s: string): string {
  return String(s || '').toLowerCase().replace(/[›‹»«„“"'()]/g, '').replace(/\s+/g, ' ').trim();
}
/** fast gleich: gleich, oder ab 24 Zeichen höchstens 8 % anders (Levenshtein mit Abbruch) */
export function nearText(a: string, b: string): boolean {
  if (a === b) return true; if (Math.min(a.length, b.length) < 24) return false;
  if (Math.abs(a.length - b.length) > Math.max(a.length, b.length) * 0.1) return false;
  const lim = Math.floor(Math.max(a.length, b.length) * 0.08); let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const cur = [i]; let mn = i; for (let j = 1; j <= b.length; j++) { cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); mn = Math.min(mn, cur[j]); } if (mn > lim) return false; prev = cur; }
  return prev[b.length] <= lim;
}
/** Fehler in einem Text (eine Zeile je Fund). Selbstständig (siehe oben), deshalb mit eigenen Hilfen. */
export function lineRepeats(text: string): string[] {
  const out: string[] = [];
  const norm = (s: string) => String(s || '').toLowerCase().replace(/[›‹»«„“"'()]/g, '').replace(/\s+/g, ' ').trim();
  const t = String(text || '');
  if (/Begründung nicht für die KI freigegeben|Trainingsangabe \(|undefined|\bNaN\b|\[object Object\]/.test(t)) out.push('interner Platzhalter im Text');
  for (const raw of t.split('\n')) {
    const line = raw.trim();
    const m = /(?:^|[:\s])([^→\n:]{3,90}?)\s+→\s+([^→\n]{3,90})$/.exec(line);
    if (m && norm(m[1]) === norm(m[2])) out.push(`„X → X“: ${line.slice(0, 120)}`);
    if (/^(vorher|nachher):\s*(–|-)?\s*$/i.test(line)) out.push(`leeres vorher/nachher: ${line}`);
    const parts = line.split(/\s(?:\+|·|;|\|)\s|,\s/).map(norm).filter(p => p.length >= 6 && /\D/.test(p));
    const seen = new Set<string>();
    for (const p of parts) { if (seen.has(p)) { out.push(`Satzteil doppelt in einer Zeile: ${line.slice(0, 120)}`); break; } seen.add(p); }
  }
  return out;
}
/** Sätze bzw. Zeilen eines Textes, die (fast) gleich zweimal vorkommen */
export function sentenceRepeats(text: string): string[] {
  // Auftrag 53: kein Satzende nach Abkürzungen („ca. 1,3 km“) – sonst sahen „Einlaufen … (ca. 1,3 km) ganz locker“ und „Auslaufen … (ca. 600 m)
  // ganz locker“ wie derselbe Satz aus
  const parts = String(text || '').split(/\n|(?<=[.!?])(?<!\b(?:ca|bzw|etc|inkl|z\. B|u\. a|v\. a)\.)\s+/).map(normText).filter(l => l.length >= 8);
  for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) if (nearText(parts[i], parts[j])) return [`Satz doppelt: „${parts[i].slice(0, 80)}“`];
  return [];
}
/** alles zusammen für einen Text (Mitteilung: Titel + Text; Wochenrückblick; Coach-Antwort) */
export function textRepeats(text: string): string[] {
  return [...lineRepeats(text), ...sentenceRepeats(text)];
}
/** Mitteilung: Titel und Text dürfen nicht dasselbe sagen, der Text nichts doppelt */
export function pushRepeats(msg: { title?: string; body?: string }): string[] {
  const out = textRepeats(String(msg.body || ''));
  const t = normText(msg.title || ''), b = normText(msg.body || '');
  if (t.length >= 8 && (t === b || nearText(t, b))) out.push('Titel und Text gleich');
  if (/\b(\w{4,})\s+\1\b/i.test(String(msg.body || ''))) out.push('Wort doppelt hintereinander');
  return out;
}

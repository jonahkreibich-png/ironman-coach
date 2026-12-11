/* Auftrag 51, Anzeige-Prüfer: EINE Regel für kaputte Anzeigen – für Bildschirme (Browser), Simulationstage und Coach-Texte (Unit).
   Fehlerarten (docs/fehlerarten.md): A1 Platzhalter-Reste (undefined, NaN, null, Infinity, [object Object], {{…}}),
   A2 leere Einheit (Zahl fehlt vor „m“, „min“, „km“, „W“, „bpm“ …), A3 unmögliche Werte (negative Dauer/Strecke, Puls 0, 0 min als Dauer). */
const UNIT = '(?:min|Minuten|km|m|h|s|W|bpm|kcal|g|kg|km\\/h|°C|%|Schläge)';
export const BAD_TEXT: Array<[string, RegExp]> = [
  ['A1 Platzhalter-Rest', /\bNaN\b|\bundefined\b|\bnull\b|\bInfinity\b|\[object |\{\{|\}\}/],
  // Zahl fehlt: Zeile besteht nur aus der Einheit (Wert leer, z. B. „Dauer“ / „ min“) oder „Ø“ direkt vor der Einheit („Ø  W“)
  ['A2 leere Einheit', new RegExp(`^\\s*(?:Ø\\s*)?${UNIT}\\s*$|Ø\\s+${UNIT}(?![\\w/äöüÄÖÜß])`, 'm')],
  ['A3 negative Dauer oder Strecke', /(?<![\w\-+−±])-\d+(?:[.,]\d+)? ?(?:min|Minuten|km|m)\b(?![\wäöü])/],
  ['A3 Puls 0', /\b(?:Puls|Ø Puls|Ruhepuls|max\. Puls)\s*:?\s*0\b(?![,.]\d)/],
  ['A3 Dauer 0 min', /\b(?:Dauer|von)\s*:?\s*0 (?:min|km)\b/],
  ['A3 „,0 min“', /\d,0 (?:min|Minuten)\b/]
];
/** alle Verstöße in einem Text (Zeilen mit Fundstelle) */
export function badText(text: string): string[] {
  const out: string[] = [];
  for (const line of String(text || '').split(/\n+/)) for (const [name, re] of BAD_TEXT) { const m = re.exec(line); if (m) out.push(`${name}: „${line.trim().slice(Math.max(0, m.index - 30), m.index + 40)}“`); }
  return [...new Set(out)];
}

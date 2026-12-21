/* Auftrag 54 (Fehlerart A11): Zahlenbereiche brechen nicht am Strich um. Eine Stelle: nowrapRanges (web/src/util.ts) läuft auf dem
   fertigen HTML jeder Ansicht und jedes Fensters. Prüfer im Browser: brokenRanges (tests/e2e/pruefer.ts). */
import { describe, it, expect } from 'vitest';
import { nowrapRanges, smoothPath } from '../../web/src/util';

const text = (h: string) => h.replace(/<[^>]*>/g, '');

describe('Auftrag 54 – Zahlenbereiche ohne Umbruch (A11)', () => {
  it('fasst Bereiche im Text ein, der Text bleibt gleich', () => {
    for (const h of ['<div>Geplant: 40 min · Zone 2 · 137-150 bpm</div>', '<p>dein Bedarf ist 7,0-9,0 h: genug</p>', '<li>ca. 22–25 km/h flach</li>', '<b>4:30 – 4:45 /km</b>']) {
      const out = nowrapRanges(h);
      expect(out).toMatch(/<span class="nr">\d/);
      expect(text(out)).toBe(text(h));
    }
  });
  it('lässt Attribute, Eingabefelder, Auswahllisten und SVG unberührt', () => {
    const h = '<input value="137-150"><div data-date="2026-12-16" title="7-9">x</div><textarea>7-9 h</textarea><select><option>1-2</option></select><svg><text>10-20</text></svg>';
    expect(nowrapRanges(h)).toBe(h);
  });
  it('ohne Bereich und ohne Zahl mit Einheit bleibt das HTML genau gleich (kein Mehraufwand für morph)', () => {
    const h = '<div class="card"><b>47</b> · Woche 14 · 14.12. – 20.12. · 3 von 7</div>';
    expect(nowrapRanges(h)).toBe(h);
  });
  it('nach einer SVG-Grafik wird wieder eingefasst', () => {
    expect(nowrapRanges('<svg><path d="M0 0"/><text>1-2</text></svg><span>7-9 h</span>')).toContain('<span class="nr">7-9 h</span>');
  });
  it('Auftrag 55: die Einheit direkt dahinter bleibt am Bereich („7-9 / h“ brach vor dem h um), Wörter nicht', () => {
    expect(nowrapRanges('<p>(du brauchst 7-9 h).</p>')).toBe('<p>(du brauchst <span class="nr">7-9 h</span>).</p>');
    expect(nowrapRanges('<p>137–150 bpm, 22–25 km/h, 4:30–4:45 /km</p>')).toBe('<p><span class="nr">137–150 bpm</span>, <span class="nr">22–25 km/h</span>, <span class="nr">4:30–4:45 /km</span></p>');
    expect(nowrapRanges('<p>3-4 mal pro Woche, 2-3 Sätze</p>')).toBe('<p><span class="nr">3-4</span> mal pro Woche, <span class="nr">2-3</span> Sätze</p>');
  });
  it('Auftrag 55: auch eine einzelne Zahl bleibt bei ihrer Einheit („normal 67 / ms“ im Coach)', () => {
    expect(nowrapRanges('<p>deutlich unter normal (normal 67 ms). 47 min · 9,01 km · 18 % · 5 m Kraul</p>')).toBe('<p>deutlich unter normal (normal <span class="nr">67 ms</span>). <span class="nr">47 min</span> · <span class="nr">9,01 km</span> · <span class="nr">18 %</span> · <span class="nr">5 m</span> Kraul</p>');
    expect(nowrapRanges('<p>3 mal, 2 Sätze, 4 sind</p>')).toBe('<p>3 mal, 2 Sätze, 4 sind</p>');
    expect(nowrapRanges('<input value="67 ms"><svg><text>40 min</text></svg>')).toBe('<input value="67 ms"><svg><text>40 min</text></svg>');
  });
  it('Auftrag 56: auch Einheiten aus mehreren Teilen („68 von / 100“ brach im Fließtext um), „3 von 7“ und „1000“ nicht', () => {
    expect(nowrapRanges('<p>Zählt: deine Belastung, jetzt 68 von 100. Ruhepuls 52 Schläge/min, 14,3 Atemzüge/min, 4,1 h/Woche</p>')).toBe('<p>Zählt: deine Belastung, jetzt <span class="nr">68 von 100</span>. Ruhepuls <span class="nr">52 Schläge/min</span>, <span class="nr">14,3 Atemzüge/min</span>, <span class="nr">4,1 h/Woche</span></p>');
    expect(nowrapRanges('<p>3 von 7 Einheiten, 5 von 1000</p>')).toBe('<p>3 von 7 Einheiten, 5 von 1000</p>');
  });
  it('Zeiten mit Stunden ganz einfassen (Simulation, iPhone: vorher „3:<span>53:53 – 4:56</span>:50“, „3:“ brach allein um)', () => {
    expect(nowrapRanges('<div>3:53:53 – 4:56:50</div>')).toBe('<div><span class="nr">3:53:53 – 4:56:50</span></div>');
    expect(nowrapRanges('<i>1.234–1.500 m</i>')).toBe('<i><span class="nr">1.234–1.500 m</span></i>');
  });
});

// Auftrag 55, Teil 4: weiche Linie ohne Überschwingen – keine Spitze und kein Tal, die es in den Daten nicht gibt (keine übertriebene Skala)
describe('Auftrag 55 – weiche Diagrammlinie (smoothPath)', () => {
  const ctrl = (p: string) => [...p.matchAll(/C([\d.-]+),([\d.-]+) ([\d.-]+),([\d.-]+) ([\d.-]+),([\d.-]+)/g)].map(m => m.slice(1).map(Number));
  it('geht durch jeden Punkt und bleibt zwischen zwei Punkten in deren Spanne', () => {
    const pts = [[0, 50], [10, 20], [20, 22], [30, 80], [40, 80], [50, 10]];
    const p = smoothPath(pts); expect(p.startsWith('M0.0,50.0')).toBe(true);
    const cs = ctrl(p); expect(cs).toHaveLength(pts.length - 1);
    cs.forEach((c, i) => {
      expect([c[4], c[5]]).toEqual(pts[i + 1]);
      const lo = Math.min(pts[i][1], pts[i + 1][1]) - 1e-9, hi = Math.max(pts[i][1], pts[i + 1][1]) + 1e-9;
      for (const y of [c[1], c[3]]) { expect(y).toBeGreaterThanOrEqual(lo); expect(y).toBeLessThanOrEqual(hi); }
    });
  });
  it('gleiche Werte bleiben eine gerade Linie; zwei Punkte eine Strecke', () => {
    for (const c of ctrl(smoothPath([[0, 30], [10, 30], [20, 30]]))) expect([c[1], c[3], c[5]]).toEqual([30, 30, 30]);
    expect(smoothPath([[0, 1], [5, 9]])).toBe('M0.0,1.0 L5.0,9.0');
  });
});

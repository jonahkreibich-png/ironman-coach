/* Auftrag 55, Teil 2: Baukasten – versteckte Seite #/design (nur Test-Umgebung, LOOK_ALLOWED). Zeigt jeden Baustein des Design-Systems
   „B neu“ einmal hell und einmal dunkel nebeneinander (Regeln: docs/design/system.md, Aussehen: ds.css). Bildschirme benutzen nur diese. */
import { esc, addDays, todayStr } from '../util';
import { on, ring, bar, sparkline, li, metrics, banner, emptyState, skeleton, sportTile, toggle, openSheet, ic, field } from '../kit';
import { trendChart } from '../charts';
import { SPORT_COLOR, sportIcon } from '../icons';

const part = (name: string, body: string) => `<section class="sec" data-ds-part="${esc(name)}"><div class="sec-h"><h2>${esc(name)}</h2></div>${body}</section>`;

function panel(theme: 'light' | 'dark'): string {
  const d0 = todayStr(); const k = theme === 'light' ? 'h' : 'd';
  const pts = [52, 54, 53, 57, 58, 61, 60, 63].map((v, i) => ({ date: addDays(d0, (i - 7) * 7), v }));
  return `<div class="ds-panel ds-${theme}" data-ds-panel="${theme}"><div class="lbl">${theme === 'light' ? 'Hell' : 'Dunkel'}</div>
    ${part('Karte', `<div class="card"><div class="k-title">Lockerer Lauf</div><div class="small muted">Eine Aussage je Karte, Details erst beim Antippen.</div></div>`)}
    ${part('Kennzahl', `<div class="card">${metrics([{ v: '45', u: 'min', l: 'Dauer' }, { v: '8,2', u: 'km', l: 'Strecke' }, { v: '130–145', u: 'bpm', l: 'Puls' }])}</div>`)}
    ${part('Ring', `<div class="card row" style="gap:var(--sp-4)">${ring(78, 0, 'Bereitschaft', false, { big: true, sub: 'von 100' })}${ring(54, 1, 'Bereitschaft', true)}</div>`)}
    ${part('Balken', `<div class="card stack">${bar(70, SPORT_COLOR.run)}${bar(40, SPORT_COLOR.bike)}${bar(90, SPORT_COLOR.swim)}</div>`)}
    ${part('Mini-Diagramm', `<div class="card">${sparkline(pts.map(p => p.v), 'var(--good)')}</div>`)}
    ${part('Großes Diagramm', `<div class="card">${trendChart(pts, { name: 'Fitness', color: 'var(--accent)', better: 'up', minSpan: 20 })}</div>`)}
    ${part('Listenzeile', `<div class="list">${li({ act: 'ds-noop', icon: sportIcon('run'), color: SPORT_COLOR.run, title: 'Morgen: Lockerer Lauf', sub: '45 min · ca. 8 km' })}${li({ act: 'ds-noop', icon: ic('moon'), color: 'var(--rest)', title: 'Ruhetag', sub: 'Erholung zählt mit' })}</div>`)}
    ${part('Sport-Kachel', `<div class="row" style="gap:var(--sp-3)">${['run', 'bike', 'swim', 'strength'].map(s => sportTile(s)).join('')}</div>`)}
    ${part('Knopf', `<div class="stack"><button class="btn" data-act="ds-noop">Eintragen</button><button class="btn soft" data-act="ds-noop">Später</button></div>`)}
    ${part('Chip', `<div class="row wrap" style="gap:var(--sp-2)"><button class="chip on" data-act="ds-noop">4 Wochen</button><button class="chip" data-act="ds-noop">3 Monate</button><button class="chip" data-act="ds-noop">1 Jahr</button></div>`)}
    ${part('Umschalter', `<div class="card stack">${toggle('ds-sw-' + k, 'Erinnerungen', true)}<div class="seg" role="group"><button class="on" aria-pressed="true" data-act="ds-noop">Woche</button><button aria-pressed="false" data-act="ds-noop">Monat</button></div></div>`)}
    ${part('Blatt', `<button class="btn soft block" data-act="ds-sheet">Blatt öffnen</button>`)}
    ${part('Hinweis-Banner', banner('Garmin-Anmeldung abgelaufen', { kind: 'warn', icon: 'info', act: 'ds-noop', label: 'Neu verbinden' }))}
    ${part('Leerzustand', emptyState('Noch keine Einheit eingetragen.', { act: 'ds-noop', label: 'Einheit eintragen' }))}
    ${part('Lade-Platzhalter', skeleton(3, true))}
  </div>`;
}
export function renderDesign(): string {
  return `<div class="ds-page" data-ds-page><div class="small muted">Alle Bausteine von „B neu“, hell und dunkel. Regeln: docs/design/system.md.</div><div class="ds-cols">${panel('light')}${panel('dark')}</div></div>`;
}
on('ds-noop', () => {});
/* Beispiel-Blatt: Griff, großer Titel, Beschriftung über dem Feld, Hauptknopf unten fest (speichert nichts) */
on('ds-sheet', () => openSheet('Notiz zur Einheit', () => `<div class="stack">${field('ds-f1', 'Notiz', '', { placeholder: 'Wie lief es?', wide: true })}${field('ds-f2', 'Ort', '', { placeholder: 'z. B. Stadtpark', wide: true })}<button class="btn block" data-act="sheet-close">Fertig</button></div>`));

/* Auftrag 54 (5): Tage aus der Langzeit-Simulation in der echten iPhone-Oberfläche (WebKit).
   Die Simulation (tests/helpers/sim54.ts, Teil der großen Simulation tests/sim/sim36-*.test.ts) legt alle 8 Wochen und am letzten Tag
   einen Schnappschuss je Nutzer ab (test-results/sim54-snap). Hier wird jeder Tag wie auf dem iPhone geöffnet: Heute, Plan (mit Einheit),
   Fortschritt, Coach. Prüfer: Anzeige (nichts ragt heraus, nichts gequetscht, nichts überdeckt), Texte (BAD_TEXT), Verständlichkeit
   (Fachwörter ohne Erklärung), keine Fehler in der Konsole.
   Ohne Schnappschüsse der großen Simulation (normaler Pflichtlauf) simuliert der Test selbst jeden dritten Nutzer 8 Wochen lang
   (Schnappschuss jeden 7. Tag). SIM54_SNAPS=alle prüft alle vorhandenen Schnappschüsse (großer Test nach der Simulation). */
import { test, expect } from './storage-harness';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { overflow, overlaps, watchErrors, badText, screenText, jargon, brokenRanges } from './pruefer';
import { squeezedText } from './helpers';
import { users36 } from '../helpers/sim36';
import { simulate54 } from '../helpers/sim54';

const DIR = 'test-results/sim54-snap';
const ALL = process.env.SIM54_SNAPS === 'alle';
const USERS = users36().filter((_, i) => ALL || i % 3 === 0);
const snapsOf = (dir: string, id: string) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.startsWith(id + '-2') && f.endsWith('.json.gz')).sort().map(f => `${dir}/${f}`) : []);

for (const u of USERS) {
  test(`${u.id}: Simulations-Tage auf dem iPhone sauber`, { tag: '@nur-webkit' }, async ({ page }) => {
    test.setTimeout(ALL ? 1_800_000 : 300_000);
    let files = snapsOf(DIR, u.id);
    if (!files.length) {
      const own = `test-results/sim54-snap-kurz/${u.id}`;
      fs.rmSync(own, { recursive: true, force: true });
      await simulate54({ ...u, weeks: 8 }, { snapEvery: 7, snapDir: own });
      files = snapsOf(own, u.id);
    } else if (!ALL) files = [files[Math.floor(files.length / 2)], files[files.length - 1]];
    expect(files.length).toBeGreaterThan(0);
    const w = await watchErrors(page);
    const found: string[] = [];
    for (const f of files) {
      const snap = JSON.parse(zlib.gunzipSync(fs.readFileSync(f)).toString('utf8'));
      const day = snap.date as string;
      // je Tag frischer Speicher: auf einer Seite ohne App (gleiche Herkunft) IndexedDB und localStorage neu schreiben, dann die App öffnen
      await page.goto('/manifest.webmanifest');
      await page.evaluate(async ([p, st]) => {
        localStorage.clear(); localStorage.setItem('ec_ui', JSON.stringify({ seenRelease: '9.9.9' }));
        // lange Nutzer (2 Jahre) passen nicht in localStorage (5 MB): wie die App nur versuchen, maßgeblich ist IndexedDB
        try { localStorage.setItem('ec_plan', p); localStorage.setItem('ec_state_v2', st); } catch (e) { localStorage.removeItem('ec_plan'); localStorage.removeItem('ec_state_v2'); }
        const d = await new Promise<IDBDatabase>((res, rej) => { const r = indexedDB.open('stamio-durable-storage', 1); r.onupgradeneeded = () => r.result.createObjectStore('values'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
        await new Promise<void>((res, rej) => { const tx = d.transaction('values', 'readwrite'); const o = tx.objectStore('values'); o.clear(); o.put(p, 'ec_plan'); o.put(st, 'ec_state_v2'); tx.oncomplete = () => res(); tx.onabort = () => rej(tx.error); });
        d.close();
      }, [JSON.stringify(snap.plan), JSON.stringify({ ...snap.state, settings: { ...(snap.state.settings || {}), planRules15: 'x' } })]);
      await page.clock.setFixedTime(new Date(`${day}T18:30:00+01:00`));
      for (const sc of ['heute', 'plan', 'fortschritt', 'coach']) {
        await page.goto('/?go=' + sc);
        await expect(page.locator('#app')).not.toBeEmpty();
        await page.waitForTimeout(60);
        const at = `${day} ${sc}`;
        for (const x of [...await overflow(page), ...await squeezedText(page), ...await overlaps(page), ...await brokenRanges(page)]) found.push(`${at}: ${x}`);
        const text = await screenText(page);
        for (const x of [...badText(text), ...await jargon(page, sc)]) found.push(`${at}: ${x}`);
        if (sc === 'plan') {
          const b = page.locator('[data-act="sess-open"]').first();
          if (await b.count()) {
            await b.click(); await page.waitForTimeout(80);
            for (const x of [...await overflow(page), ...await squeezedText(page), ...await overlaps(page), ...await brokenRanges(page), ...badText(await screenText(page)), ...await jargon(page, 'einheit')]) found.push(`${day} Einheit: ${x}`);
            await page.keyboard.press('Escape');
          }
        }
      }
    }
    expect([...new Set(found)].slice(0, 30)).toEqual([]);
    expect(w.errors).toEqual([]);
  });
}

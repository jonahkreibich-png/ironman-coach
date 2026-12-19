/* Auftrag 53, Punkt 3: „Neues Design ausprobieren“ nur in der Test-Umgebung. In der echten App (APP_ENV production)
   bleibt alles beim alten, auch wenn ein gespeichertes UI.look = 'neu' oder ?look=neu in der Adresse steht. */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const H = vi.hoisted(() => ({ env: 'production' as string, ui: {} as any }));
vi.mock('../../web/src/config', () => ({ get APP_ENV() { return H.env; } }));
vi.mock('../../web/src/store', () => ({ UI: H.ui, saveUi: () => {} }));
vi.mock('../../web/src/look53.css', () => ({}));
vi.mock('../../web/src/look54.css', () => ({}));

async function load(env: string) {
  H.env = env; vi.resetModules();
  return import('../../web/src/look');
}

describe('Auftrag 53: Design-Vorschau nur in der Test-Umgebung', () => {
  beforeEach(() => { for (const k of Object.keys(H.ui)) delete H.ui[k]; });
  it('echte App: Schalter aus, gespeichertes „neu“ und ?look=neu wirken nicht', async () => {
    H.ui.look = 'neu';
    const L = await load('production');
    expect(L.LOOK_ALLOWED).toBe(false);
    expect(L.newLook()).toBe(false);
    L.setLook('neu'); L.lookFromUrl('https://coach-app-efc7.pages.dev/?look=neu');
    expect(L.newLook()).toBe(false);
  });
  it('Test-Umgebung: wechselbar, alt und neu', async () => {
    const L = await load('test');
    expect(L.LOOK_ALLOWED).toBe(true);
    expect(L.newLook()).toBe(false);
    L.lookFromUrl('https://stamio-test.pages.dev/?look=neu');
    expect(L.newLook()).toBe(true);
    L.setLook('alt');
    expect(L.newLook()).toBe(false);
  });
  // Auftrag 54 (6): drei Entwürfe A/B/C, „neu“ (gespeichert aus Auftrag 53) zeigt A; in der echten App nie
  it('Test-Umgebung: Entwürfe A, B, C; altes „neu“ = A', async () => {
    H.ui.look = 'neu';
    const L = await load('test');
    expect(L.variant()).toBe('a');
    for (const v of ['b', 'c', 'a'] as const) { L.lookFromUrl('https://stamio-test.pages.dev/?look=' + v); expect(L.variant()).toBe(v); expect(L.newLook()).toBe(true); }
    L.setLook('x'); expect(L.variant()).toBe(null);
    expect(L.LOOKS.map(x => x[1])).toEqual(['Bisher', 'A', 'B', 'C']);
  });
  it('echte App: auch gespeichertes „b“ wirkt nicht', async () => {
    H.ui.look = 'b';
    const L = await load('production');
    expect(L.variant()).toBe(null); expect(L.newLook()).toBe(false);
  });
});

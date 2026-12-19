/* Auftrag 53, Punkt 3: „Neues Design ausprobieren“ nur in der Test-Umgebung. In der echten App (APP_ENV production)
   bleibt alles beim alten, auch wenn ein gespeichertes UI.look = 'neu' oder ?look=neu in der Adresse steht. */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const H = vi.hoisted(() => ({ env: 'production' as string, ui: {} as any }));
vi.mock('../../web/src/config', () => ({ get APP_ENV() { return H.env; } }));
vi.mock('../../web/src/store', () => ({ UI: H.ui, saveUi: () => {} }));
vi.mock('../../web/src/ds.css', () => ({}));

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
  // Auftrag 54 (6): drei Entwürfe A/B/C; Auftrag 55: Jonah hat B gewählt – Schalter „Bisher / B neu“, frühere Werte (neu, a, b, c) zeigen B neu
  it('Test-Umgebung: Bisher / B neu; frühere Werte zeigen B neu', async () => {
    H.ui.look = 'neu';
    const L = await load('test');
    expect(L.variant()).toBe('b');
    for (const v of ['a', 'c', 'b', 'neu'] as const) { L.setLook('alt'); L.lookFromUrl('https://stamio-test.pages.dev/?look=' + v); expect(L.variant()).toBe('b'); expect(L.newLook()).toBe(true); }
    L.setLook('x'); expect(L.variant()).toBe(null);
    expect(L.LOOKS.map(x => x[1])).toEqual(['Bisher', 'B neu']);
  });
  it('echte App: auch gespeichertes „b“ wirkt nicht', async () => {
    H.ui.look = 'b';
    const L = await load('production');
    expect(L.variant()).toBe(null); expect(L.newLook()).toBe(false);
  });
});

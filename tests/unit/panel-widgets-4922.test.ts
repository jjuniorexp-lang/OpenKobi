// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../../src/shared/defaults';
import type { State } from '../../src/shared/types/state';

const mockApi = {
  isMac: false,
  action: vi.fn(),
  info: vi.fn(),
  setHotkey: vi.fn(),
  openExternal: vi.fn(),
  spotifyStatus: vi.fn(),
  spotifyConnect: vi.fn(),
  spotifyDisconnect: vi.fn(),
};

vi.mock('../../src/renderer/shared/api-client', () => ({ api: mockApi }));

function makeState(): State {
  const base = structuredClone(DEFAULT_SETTINGS);
  return {
    settings: base,
    chat: [],
    lists: [],
    focusLog: [],
    tasks: [],
    reminders: [],
    habits: [],
    widgets: [
      { id: 'w1', type: 'clock', size: 'medium', style: 'auto', x: 0, y: 0, data: { mode: 'digital' } },
      { id: 'w2', type: 'weather', size: 'small', style: 'glass', x: 0, y: 0, data: {} },
    ],
    timers: [],
    notes: [],
    memories: [],
    snippets: [],
    events: [],
    routines: [],
  };
}

describe('widgets dentro das Configurações 4.9.22 (T19.17)', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    document.body.innerHTML = '<div id="view"></div><div id="toast"></div>';
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    });
    mockApi.action.mockResolvedValue({ ok: true });
    mockApi.setHotkey.mockResolvedValue({ ok: true });
    mockApi.info.mockResolvedValue({
      sizes: { small: [170, 170], medium: [360, 170], large: [360, 360] },
      pad: 16,
      styles: [
        ['auto', 'Automático'],
        ['glass', 'Vidro'],
      ],
      types: { clock: 'Relógio', weather: 'Clima' },
      version: '4.9.22',
      dataPath: '',
      site: '',
    });
    mockApi.spotifyStatus.mockResolvedValue({
      connected: false,
      redirect: 'http://127.0.0.1:43821/callback',
      clientId: 'cid123',
    });
    mockApi.spotifyConnect.mockResolvedValue({ ok: true });
    mockApi.spotifyDisconnect.mockResolvedValue({ ok: true });

    const ctx = await import('../../src/renderer/pages/panel/ctx');
    ctx.P.S = makeState();
    ctx.P.tab = 'widgets';
    ctx.P.IDXING = false;
    ctx.setPanelActions({
      render: vi.fn(),
      softRender: vi.fn(),
      renderNav: vi.fn(),
      go: vi.fn(),
    });
    const { resetWidgetsState } = await import('../../src/renderer/pages/panel/tabs/widgets');
    resetWidgetsState();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  test('CSS/roteamento em panel/ctx/vFeats e 5 subabas de Widgets', async () => {
    const htmlFile = fs.readFileSync(path.resolve('src/renderer/pages/panel/index.html'), 'utf8');
    expect(htmlFile).toContain('../../shared/widgets.css');

    const ctx = await import('../../src/renderer/pages/panel/ctx');
    expect(ctx.TABS['widgets']).toEqual(['widgets', 'Widgets']);
    expect(ctx.PARENT['widgets']).toBe('feats');

    const { vFeats } = await import('../../src/renderer/pages/panel/tabs/routines');
    expect(vFeats()).toContain('data-tab="widgets"');

    const wMod = await import('../../src/renderer/pages/panel/tabs/widgets');
    const view = document.getElementById('view')!;

    // Carrega INFO e renderiza Galeria com prévia do shared/widget-renderer
    wMod.vWidgets();
    await new Promise((r) => setTimeout(r, 0));
    view.innerHTML = wMod.vWidgets();
    expect(view.innerHTML).toContain('Galeria');
    expect(view.innerHTML).toContain('Meus widgets');
    expect(view.innerHTML).toContain('Aparência');
    expect(view.innerHTML).toContain('Clima');
    expect(view.innerHTML).toContain('Geral');
    expect(view.innerHTML).toContain('class="card ');

    // Adicionar widget usa o tamanho escolhido na Galeria
    const gszBtn = view.querySelector('[data-pw-gsz="clock"][data-v="large"]')!;
    await wMod.handleWidgetsClick({ target: gszBtn, stopPropagation: vi.fn(), preventDefault: vi.fn() } as unknown as Event);
    const addBtn = view.querySelector('[data-pw-add="clock"]')!;
    await wMod.handleWidgetsClick({ target: addBtn, stopPropagation: vi.fn(), preventDefault: vi.fn() } as unknown as Event);
    expect(mockApi.action).toHaveBeenCalledWith('widget.add', { type: 'clock', size: 'large' });
  });

  test('Meus widgets (Organizar/front/reset/patch), Aparência, Geral (snapWidgets/atalho) e Clima', async () => {
    const wMod = await import('../../src/renderer/pages/panel/tabs/widgets');
    const view = document.getElementById('view')!;

    // Carrega INFO primeiro
    wMod.vWidgets();
    await new Promise((r) => setTimeout(r, 0));

    // Subaba Meus widgets + Organizar (widgets.arrange)
    wMod.setWidgetsSub('mine');
    view.innerHTML = wMod.vWidgets();
    const arrBtn = view.querySelector('[data-pw-act="arrange"]')!;
    await wMod.handleWidgetsClick({ target: arrBtn, stopPropagation: vi.fn(), preventDefault: vi.fn() } as unknown as Event);
    expect(mockApi.action).toHaveBeenCalledWith('widgets.arrange');

    const patchBtn = view.querySelector('[data-pw-wpatch="w1"][data-k="size"][data-v="large"]')!;
    await wMod.handleWidgetsClick({ target: patchBtn, stopPropagation: vi.fn(), preventDefault: vi.fn() } as unknown as Event);
    expect(mockApi.action).toHaveBeenCalledWith('widget.update', { id: 'w1', patch: { size: 'large' } });

    // Subaba Aparência: invert hour12
    wMod.setWidgetsSub('look');
    view.innerHTML = wMod.vWidgets();
    expect(view.innerHTML).toContain('id="pwlook"');
    const h24 = view.querySelector<HTMLInputElement>('[data-pw-switch="hour12"]')!;
    h24.checked = true;
    wMod.handleWidgetsChange({ target: h24, stopPropagation: vi.fn() } as unknown as Event);
    expect(mockApi.action).toHaveBeenCalledWith('settings', { hour12: false });

    // Subaba Geral: snapWidgets ("Grudar alinhado") e atalho via accelOf
    wMod.setWidgetsSub('general');
    view.innerHTML = wMod.vWidgets();
    expect(view.innerHTML).toContain('Grudar alinhado');
    const snap = view.querySelector<HTMLInputElement>('[data-pw-switch="snapWidgets"]')!;
    snap.checked = false;
    wMod.handleWidgetsChange({ target: snap, stopPropagation: vi.fn() } as unknown as Event);
    expect(mockApi.action).toHaveBeenCalledWith('settings', { snapWidgets: false });

    const hkBtn = view.querySelector('[data-pw-act="hotkey"]')!;
    await wMod.handleWidgetsClick({ target: hkBtn, stopPropagation: vi.fn(), preventDefault: vi.fn() } as unknown as Event);
    const handled = await wMod.handleWidgetsKeydown({
      key: 'F8',
      code: 'F8',
      ctrlKey: false,
      altKey: false,
      shiftKey: false,
      metaKey: false,
      target: document.body,
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
    } as unknown as KeyboardEvent);
    expect(handled).toBe(true);
    expect(mockApi.setHotkey).toHaveBeenCalledWith('F8');

    // Subaba Clima: busca cidade
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        json: async () => ({
          results: [{ name: 'Curitiba', admin1: 'Paraná', country: 'Brasil', latitude: -25.43, longitude: -49.27 }],
        }),
      }),
    );
    wMod.setWidgetsSub('weather');
    view.innerHTML = wMod.vWidgets();
    (document.getElementById('pwq') as HTMLInputElement).value = 'Curitiba';
    await wMod.citySearch();
    view.innerHTML = wMod.vWidgets();
    expect(view.innerHTML).toContain('Curitiba');
    const useCity = view.querySelector('[data-pw-city="0"]')!;
    await wMod.handleWidgetsClick({ target: useCity, stopPropagation: vi.fn(), preventDefault: vi.fn() } as unknown as Event);
    expect(mockApi.action).toHaveBeenCalledWith('settings', {
      city: { name: 'Curitiba', admin: 'Paraná, Brasil', lat: -25.43, lon: -49.27 },
    });
  });

  test('Conectar o Spotify em Música usa spotifyHTML()', async () => {
    const ctx = await import('../../src/renderer/pages/panel/ctx');
    const { vMusic } = await import('../../src/renderer/pages/panel/tabs/music');
    ctx.P.tab = 'music';
    ctx.P.S.settings.musicApp = 'spotify';

    const view = document.getElementById('view')!;
    expect(vMusic()).toContain('Carregando');
    await new Promise((r) => setTimeout(r, 0));

    view.innerHTML = vMusic();
    expect(view.innerHTML).toContain('http://127.0.0.1:43821/callback');
    expect(view.innerHTML).toContain('data-pw-act="sp-on"');
    const spInp = document.getElementById('pwspid') as HTMLInputElement;
    spInp.value = 'abc123def456';
    const spBtn = view.querySelector('[data-pw-act="sp-on"]')!;
    const { handleWidgetsClick } = await import('../../src/renderer/pages/panel/tabs/widgets');
    await handleWidgetsClick({ target: spBtn, stopPropagation: vi.fn(), preventDefault: vi.fn() } as unknown as Event);
    expect(mockApi.spotifyConnect).toHaveBeenCalledWith('abc123def456');
  });
});

// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

describe('welcome e memgraph 4.9.22 (T19.19)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.resetModules();
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
    document.head.innerHTML = '';
  });

  test('memgraph solta arrasto em trackpad (buttons=0, pointercancel, lostpointercapture, blur/pointerup globais)', async () => {
    const canvas = document.createElement('canvas');
    Object.defineProperty(canvas, 'getBoundingClientRect', {
      value: () => ({ left: 0, top: 0, width: 300, height: 200 }),
    });
    const listeners = new Map<string, (e: unknown) => void>();
    const origAdd = canvas.addEventListener.bind(canvas);
    vi.spyOn(canvas, 'addEventListener').mockImplementation((type, fn, opts) => {
      listeners.set(type, fn as (e: unknown) => void);
      origAdd(type, fn, opts);
    });
    canvas.setPointerCapture = vi.fn(() => {
      throw new Error('unsupported');
    });
    canvas.releasePointerCapture = vi.fn(() => {
      throw new Error('unsupported');
    });
    vi.stubGlobal('requestAnimationFrame', vi.fn());

    const { MemGraph } = await import('../../src/renderer/pages/notch/memgraph');
    const picked: string[] = [];
    const mg = MemGraph.create(canvas, {
      interactive: true,
      onPick: (n) => picked.push(n.id),
    });
    mg.set([{ id: 'n1', text: 'Ana' }]);
    const node = mg.nodes.find((n) => n.id === 'n1')!;
    const initX = node.x;
    const initY = node.y;

    // Segura sobre o nó
    listeners.get('pointerdown')?.({ clientX: initX, clientY: initY, pointerId: 1 });
    // Move sem botão pressionado (trackpad perdeu o pointerup): deve soltar
    listeners.get('pointermove')?.({ clientX: initX + 40, clientY: initY + 40, buttons: 0 });
    expect(node.x).toBe(initX);

    // Move com buttons=1 e depois dispara blur/pointercancel: deve soltar antes do pointerup no mesmo ponto
    listeners.get('pointerdown')?.({ clientX: initX, clientY: initY, pointerId: 2 });
    listeners.get('pointermove')?.({ clientX: initX + 20, clientY: initY, buttons: 1 });
    expect(node.x).toBe(initX + 20);
    window.dispatchEvent(new Event('blur'));
    listeners.get('pointerup')?.({ clientX: initX + 20, clientY: initY, pointerId: 2 });
    expect(picked).toEqual([]);

    // Clique normal sem blur/cancel chama onPick sem quebrar quando capture lança erro
    listeners.get('pointerdown')?.({ clientX: initX + 20, clientY: initY, pointerId: 3 });
    listeners.get('pointerup')?.({ clientX: initX + 20, clientY: initY, pointerId: 3 });
    expect(picked).toEqual(['n1']);
  });

  test('welcome.html CSP/layout e welcome/main.ts painel completo (Kobi, clima, agenda F16, fechar)', async () => {
    const html = fs.readFileSync(
      path.resolve('src/renderer/pages/welcome/index.html'),
      'utf8',
    );
    expect(html).toContain('connect-src https://api.open-meteo.com');
    expect(html).toContain('<div class="dash" id="dash"></div>');
    expect(html).not.toContain('<div class="blob');

    document.body.innerHTML = '<div class="wrap"><div class="dash" id="dash"></div></div>';
    const closeWelcome = vi.fn();
    const state = {
      settings: {
        hour12: false,
        userName: 'Maria Silva',
        city: { name: 'Curitiba', lat: -25.43, lon: -49.27 },
        kobi: {},
        notchCfg: { accent: '#5AD8FF' },
        gcal: { ics: '', configured: true },
      },
      reminders: [{ text: 'Remédio', when: new Date(Date.now() + 3600e3).toISOString() }],
      tasks: [{ text: 'Enviar PR', done: false }],
      events: [{ title: 'Daily', start: new Date(Date.now() + 7200e3).toISOString() }],
    };
    (window as unknown as { api: unknown }).api = {
      getState: vi.fn().mockResolvedValue(state),
      closeWelcome,
    };

    const today = new Date().toISOString().slice(0, 10);
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        json: async () => ({
          current: { temperature_2m: 22.6, weather_code: 0, is_day: 1 },
          daily: {
            time: [today, today, today, today, today],
            weather_code: [0, 1, 2, 3, 61],
            temperature_2m_max: [25, 24, 23, 22, 20],
            temperature_2m_min: [15, 14, 13, 12, 11],
            precipitation_probability_max: [10],
          },
        }),
      }),
    );

    await import('../../src/renderer/pages/welcome/main');
    await vi.waitFor(() => expect(document.getElementById('dash')?.innerHTML).toContain('Maria'));

    const dashHtml = document.getElementById('dash')!.innerHTML;
    expect(dashHtml).toContain('svg');
    expect(dashHtml).toContain('Remédio');
    expect(dashHtml).toContain('Enviar PR');
    expect(dashHtml).toContain('Daily');
    expect(dashHtml).toContain('23°');
    expect(dashHtml).toContain('10% de chuva');
    expect(document.documentElement.style.getPropertyValue('--acc')).toBe('#5AD8FF');

    // Testa Escape fechando a tela de boas-vindas
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    vi.advanceTimersByTime(600);
    expect(closeWelcome).toHaveBeenCalledTimes(1);
  });
});

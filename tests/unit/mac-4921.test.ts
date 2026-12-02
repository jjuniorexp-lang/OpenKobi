import { describe, expect, test } from 'vitest';
import { registerServicesIpc } from '../../src/main/ipc/kobi';
import { IpcRegistry, type IpcMainLike } from '../../src/main/ipc/register';
import { MAC_KEYS, macKeysOf, parseSayVoices } from '../../src/main/platform/mac/mac';
import { createHotkeys } from '../../src/main/services/hotkeys';

describe('mac.js 4.9.21 (T18.6)', () => {
  test('mapa de teclas e atalho → códigos', () => {
    expect(MAC_KEYS).toMatchObject({
      ctrl: 59,
      alt: 58,
      shift: 56,
      cmdorctrl: 55,
      space: 49,
      k: 40,
    });
    expect(Object.keys(MAC_KEYS).length).toBeGreaterThan(20);
    expect(macKeysOf('Ctrl+Alt+Space')).toEqual([59, 58, 49]);
    expect(macKeysOf('CmdOrCtrl + K')).toEqual([55, 40]);
    expect(macKeysOf('Ctrl+Nada')).toEqual([59]);
    expect(macKeysOf(undefined)).toEqual([]);
  });

  test('vozes do "say -v ?": português primeiro', () => {
    const out = [
      'Alex                en_US    # Most people recognize me by my voice.',
      'Luciana             pt_BR    # Olá, meu nome é Luciana.',
      'Joana (Enhanced)    pt_PT    # Olá, chamo-me Joana.',
      'lixo sem idioma',
    ].join('\n');
    expect(parseSayVoices(out)).toEqual([
      { name: 'Luciana', lang: 'pt-BR' },
      { name: 'Joana (Enhanced)', lang: 'pt-PT' },
      { name: 'Alex', lang: 'en-US' },
    ]);
  });

  test('mac:voices responde as vozes do Mac', async () => {
    const handlers = new Map<string, (e: { sender: unknown }, ...a: unknown[]) => unknown>();
    const ipcMain: IpcMainLike = { handle: (c, l) => void handlers.set(c, l), on: () => {} };
    registerServicesIpc(new IpcRegistry(ipcMain, { warn: () => {} }), {
      mac: {
        voices: async () => [{ name: 'Luciana', lang: 'pt-BR' }],
        say: async () => {},
        sayStop: () => {},
      },
    } as never);
    expect(await handlers.get('mac:voices')?.({ sender: null })).toEqual([
      { name: 'Luciana', lang: 'pt-BR' },
    ]);
  });
});

describe('segurar para falar no Mac (T18.6, main.js 4.9.21)', () => {
  function setup(o: { holdable: boolean; downs: boolean[] }) {
    const log: unknown[] = [];
    const ticks: (() => void)[] = [];
    let t = 0;
    let i = 0;
    const next = () => o.downs[Math.min(i++, o.downs.length - 1)] as boolean;
    const h = createHotkeys({
      globalShortcut: {
        register: () => true,
        unregister: () => {},
        isRegistered: () => false,
      } as never,
      desk: { available: () => false, isDown: () => false },
      mac: { IS_MAC: true, holdable: () => o.holdable, keysDown: next, mouseDown: next },
      settings: () => ({ talkMode: 'hold', talkKey: 'Ctrl+Space' }) as never,
      turnNotchOn: () => {},
      notch: (m: unknown) => void log.push(m),
      bringFront: () => {},
      hasWidgets: () => false,
      sendMods: () => {},
      saveFrontKey: () => {},
      now: () => t,
      setInterval: (fn: () => void) => (ticks.push(fn), ticks.length),
      clearInterval: () => {},
      setTimeout: () => 0,
    } as never);
    const tick = (ms: number) => {
      t += ms;
      ticks.at(-1)?.();
    };
    return { h, log, tick, ticks };
  }

  test('mouse: espera ver apertado e responde ao soltar', () => {
    const s = setup({ holdable: true, downs: [true, true, false] });
    s.h.holdMouse();
    s.tick(40);
    s.tick(40);
    expect(s.log).toEqual([]);
    s.tick(40);
    expect(s.log).toEqual([{ talkRelease: true }]);
  });

  test('sem permissão de leitura: em 0,5 s sem ver o botão apertado desiste, sem responder', () => {
    const s = setup({ holdable: true, downs: [false] });
    s.h.watchRelease('Ctrl+Space');
    s.tick(400);
    s.tick(200);
    s.tick(100);
    expect(s.log).toEqual([]);
  });

  test('sem CoreGraphics (holdable false) o mouse não arma o "segurar"', () => {
    const s = setup({ holdable: false, downs: [true] });
    s.h.holdMouse();
    expect(s.ticks).toHaveLength(0);
  });
});

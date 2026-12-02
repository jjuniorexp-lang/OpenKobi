import { describe, expect, test, vi } from 'vitest';
import { INVOKE_METHODS, SEND_METHODS } from '../../src/shared/ipc';
import { IpcRegistry, type IpcMainLike } from '../../src/main/ipc/register';
import { ARG_SCHEMAS } from '../../src/main/ipc/schemas';

type L = (e: { sender: unknown }, ...a: unknown[]) => unknown;

function fakeIpcMain() {
  const handlers = new Map<string, L>();
  const listeners = new Map<string, L>();
  const ipcMain: IpcMainLike = {
    handle: (c, l) => void handlers.set(c, l),
    on: (c, l) => void listeners.set(c, l),
  };
  return { ipcMain, handlers, listeners };
}

describe('IpcRegistry (T4.2)', () => {
  test('há um schema para cada canal do contrato (172)', () => {
    const channels = [...Object.keys(INVOKE_METHODS), ...Object.keys(SEND_METHODS)];
    expect(channels).toHaveLength(172);
    expect(Object.keys(ARG_SCHEMAS).sort()).toEqual([...channels].sort());
  });

  test('handle e on repassam evento e argumentos e devolvem o resultado do handler', async () => {
    const { ipcMain, handlers, listeners } = fakeIpcMain();
    const reg = new IpcRegistry(ipcMain, { warn: () => {} });
    reg.handle('ai:chat', async (_e, text, from, rid) => ({ text: `${text}|${from}|${rid}` }));
    reg.on('duck', (_e, on) => void got.push(on));
    const got: unknown[] = [];
    await expect(handlers.get('ai:chat')?.({ sender: 1 }, 'oi', 'pc', 3)).resolves.toEqual({
      text: 'oi|pc|3',
    });
    listeners.get('duck')?.({ sender: 1 }, true);
    expect(got).toEqual([true]);
  });

  test('T16.4: payload fora do formato zod é registrado no log e REJEITADO', async () => {
    const { ipcMain, handlers, listeners } = fakeIpcMain();
    const warn = vi.fn();
    const reg = new IpcRegistry(ipcMain, { warn });
    const seen: unknown[][] = [];
    reg.handle('pin:set', (_e, ...a) => (seen.push(a), true));
    reg.on('duck', (_e, on) => void seen.push([on]));
    const h = handlers.get('pin:set')!;
    expect(() => h({ sender: 1 }, 1234)).toThrow(/argumentos inválidos/);
    expect(() => h({ sender: 1 }, null)).toThrow(/argumentos inválidos/);
    listeners.get('duck')?.({ sender: 1 }, 'true');
    expect(seen).toEqual([]);
    expect(warn).toHaveBeenCalledTimes(3);
  });

  test('argumentos extras em canais 0-arg são rejeitados (sem .rest)', () => {
    const { ipcMain, handlers } = fakeIpcMain();
    const warn = vi.fn();
    const reg = new IpcRegistry(ipcMain, { warn });
    reg.handle('xp', () => ({ xp: 0 }));
    const h = handlers.get('xp')!;
    expect(() => h({ sender: 1 }, 'extra')).toThrow(/argumentos inválidos/);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  test('canal registrado duas vezes lança (como o ipcMain.handle do Electron)', () => {
    const reg = new IpcRegistry(fakeIpcMain().ipcMain, { warn: () => {} });
    reg.handle('state:get', () => ({}) as never);
    expect(() => reg.handle('state:get', () => ({}) as never)).toThrow(/já registrado/);
    reg.on('quit', () => {});
    expect(() => reg.on('quit', () => {})).toThrow(/já registrado/);
  });

  test('push ignora janela destruída e envia o payload às demais', () => {
    const reg = new IpcRegistry(fakeIpcMain().ipcMain);
    const sent: unknown[][] = [];
    reg.push({ isDestroyed: () => true, send: (...a) => void sent.push(a) }, 'mods', {
      down: true,
    });
    reg.push({ isDestroyed: () => false, send: (...a) => void sent.push(a) }, 'mods', {
      down: false,
    });
    expect(sent).toEqual([['mods', { down: false }]]);
  });

  test('registered lista os canais em ordem', () => {
    const reg = new IpcRegistry(fakeIpcMain().ipcMain);
    reg.handle('xp', () => ({ xp: 0 }));
    reg.handle('info', () => ({}) as never);
    reg.on('quit', () => {});
    expect(reg.registered()).toEqual({ invoke: ['info', 'xp'], send: ['quit'] });
  });
});

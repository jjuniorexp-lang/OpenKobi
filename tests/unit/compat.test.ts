import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { createCompat } from '../../src/main/compat';
import { registerCoreIpcB } from '../../src/main/ipc/core';
import { IpcRegistry, type IpcMainLike } from '../../src/main/ipc/register';

function setup(exists = false) {
  const log: unknown[][] = [];
  const files = new Set<string>(exists ? [path.join('/dados', 'modo-compativel')] : []);
  const compat = createCompat({
    userData: () => '/dados',
    app: { relaunch: () => log.push(['relaunch']), exit: (c) => log.push(['exit', c]) },
    fs: {
      existsSync: (f: string) => files.has(String(f)),
      writeFileSync: (f: string, s: string) => (
        log.push(['write', String(f), s]),
        void files.add(String(f))
      ),
      rmSync: (f: string, o: unknown) => (
        log.push(['rm', String(f), o]),
        void files.delete(String(f))
      ),
    } as never,
  });
  return { compat, log };
}

describe('modo de compatibilidade (T18.8, main.js 4.9.21:228-253)', () => {
  test('liga e desliga pelo arquivo modo-compativel e reinicia o Kobi', () => {
    const s = setup();
    expect(s.compat.on()).toBe(false);
    s.compat.set(true);
    expect(s.compat.on()).toBe(true);
    s.compat.set(false);
    expect(s.compat.on()).toBe(false);
    const f = path.join('/dados', 'modo-compativel');
    expect(s.log).toEqual([
      ['write', f, '1'],
      ['relaunch'],
      ['exit', 0],
      ['rm', f, { force: true }],
      ['relaunch'],
      ['exit', 0],
    ]);
  });

  test('compat:get / compat:set (marca o quitting antes de reiniciar)', async () => {
    const handlers = new Map<string, (e: { sender: unknown }, ...a: unknown[]) => unknown>();
    const ipcMain: IpcMainLike = {
      handle: (c, l) => void handlers.set(c, l),
      on: (c, l) => void handlers.set(c, l),
    };
    const s = setup(true);
    const order: string[] = [];
    registerCoreIpcB(new IpcRegistry(ipcMain, { warn: () => {} }), {
      compat: {
        on: () => s.compat.on(),
        set: (v: boolean) => (order.push('set:' + v), s.compat.set(v)),
      },
      markQuitting: () => order.push('quitting'),
    } as never);
    const e = { sender: null };
    expect(await handlers.get('compat:get')?.(e)).toBe(true);
    handlers.get('compat:set')?.(e, false);
    expect(order).toEqual(['quitting', 'set:false']);
    expect(await handlers.get('compat:get')?.(e)).toBe(false);
  });
});

import { describe, expect, test } from 'vitest';
import {
  ALL_CHANNELS,
  MIGRATION_PHASE,
  domainOf,
  migrationPhaseOf,
} from '../../src/main/ipc/domains';
import { IpcRegistry, type IpcMainLike } from '../../src/main/ipc/register';
import { registerStoreIpc } from '../../src/main/ipc/store';
import { migrate } from '../../src/main/state/migrations';
import { Store } from '../../src/main/state/store';
import { fixIds } from '../helpers/fixtures';

type L = (e: { sender: unknown }, ...a: unknown[]) => unknown;

function setup() {
  const handlers = new Map<string, L>();
  const ipcMain: IpcMainLike = { handle: (c, l) => void handlers.set(c, l), on: () => {} };
  const store = new Store({ dataFile: () => 'x', uid: fixIds('u'), platform: 'win32' });
  store.replace(migrate(null, { uid: fixIds('s'), platform: 'win32' }).s);
  const reg = new IpcRegistry(ipcMain, { warn: () => {} });
  registerStoreIpc(reg, store, {
    appVersion: () => '4.9.8',
    userDataPath: () => 'C:\\dados',
    site: () => 'https://s.test',
  });
  const call = (c: string, ...a: unknown[]) => handlers.get(c)?.({ sender: 1 }, ...a);
  return { store, call, reg };
}

describe('domínios (T4.3)', () => {
  test('todo canal tem domínio (sem domínio license)', () => {
    expect(ALL_CHANNELS).toHaveLength(172);
    const by = new Map<string, string[]>();
    for (const c of ALL_CHANNELS) by.set(domainOf(c), [...(by.get(domainOf(c)) ?? []), c]);
    expect([...by.keys()].sort()).toEqual(
      ['core', 'face', 'kobi', 'mail', 'music', 'notch-cmd', 'phone', 'store'].sort(),
    );
    expect(by.get('store')?.sort()).toEqual(
      ['action', 'chat:get', 'info', 'routine:save', 'state:get', 'stt:vocab', 'xp'].sort(),
    );
  });
});

describe('fase de migração dos handlers (T4.3 parcial)', () => {
  test('cada canal está em exatamente uma fase', () => {
    const listed = Object.values(MIGRATION_PHASE).flat();
    expect(new Set(listed).size).toBe(listed.length); // sem repetição entre fases
    for (const c of listed) expect(ALL_CHANNELS).toContain(c);
    const count: Record<string, number> = {};
    for (const c of ALL_CHANNELS)
      count[migrationPhaseOf(c)] = (count[migrationPhaseOf(c)] ?? 0) + 1;
    expect(count).toEqual({
      store: 7,
      F5: 11,
      F6: 10,
      F7: 19,
      F8: 17,
      F9: 9,
      F10: 42,
      F18: 41,
      F19: 11,
      F20: 5,
    });
  });
});

describe('handlers do domínio store em TS (T4.3)', () => {
  test('registra exatamente os 7 canais do domínio', () => {
    expect(setup().reg.registered().invoke).toEqual(
      ['action', 'chat:get', 'info', 'routine:save', 'state:get', 'stt:vocab', 'xp'].sort(),
    );
  });

  test('state:get, chat:get e info', () => {
    const { store, call } = setup();
    expect(call('state:get')).toMatchObject({
      tasks: store.state.tasks,
      settings: { theme: 'auto' },
    });
    expect(call('chat:get')).toBe(store.state.chat);
    expect(call('info')).toMatchObject({
      pad: 16,
      version: '4.9.8',
      dataPath: 'C:\\dados',
      site: 'https://s.test',
      sizes: { small: [170, 170] },
    });
  });

  test('action devolve undefined e muda o estado pelo dispatch', () => {
    const { store, call } = setup();
    const seen: string[] = [];
    store.dispatch = (t) => void seen.push(t);
    expect(call('action', 'task.add', { text: 'x' })).toBeUndefined();
    expect(seen).toEqual(['task.add']);
  });

  test('xp: sem pet, com pet e subindo de nível', () => {
    const { store, call } = setup();
    expect(call('xp')).toEqual({ xp: 0, level: 1, next: 50, base: 0 });
    store.state.pet = { xp: 60, level: 1 };
    expect(call('xp')).toEqual({ xp: 60, level: 2, next: 118, base: 50 });
  });

  test('T16.4: routine:save rejeita valor inválido; stt:vocab conta e limpa', () => {
    const { store, call } = setup();
    expect(() => call('routine:save', 'nada')).toThrow(/argumentos inválidos/);
    expect(call('routine:save', [{ id: 'r1', name: 'R', phrase: 'r', steps: [] }])).toBe(true);
    expect(store.state.routines).toHaveLength(1);
    store.state.settings.voice.vocab = { a: 1, b: 2 };
    expect(call('stt:vocab')).toBe(2);
    store.save = () => {};
    expect(call('stt:vocab', 'clear')).toBe(0);
    expect(store.state.settings.voice.vocab).toEqual({});
  });
});

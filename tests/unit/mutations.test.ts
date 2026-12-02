import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { migrate } from '../../src/main/state/migrations';
import { Store } from '../../src/main/state/store';
import type { State } from '../../src/shared/types/state';
import { fixIds } from '../helpers/fixtures';

let calls: string[] = [];
let store: Store;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime('2026-03-10T12:00:00-03:00');
  calls = [];
  store = new Store({ dataFile: () => 'x', uid: fixIds('u'), platform: 'win32' });
  store.replace(migrate(null, { uid: fixIds('s'), platform: 'win32' }).s);
  vi.spyOn(store, 'save').mockImplementation(() => calls.push('save'));
  vi.spyOn(store, 'writeNow').mockImplementation(() => calls.push('writeNow'));
  vi.spyOn(store, 'broadcast').mockImplementation(() => calls.push('broadcast'));
  store.attach({
    wins: new Map(),
    workArea: () => ({ x: 0, y: 0, width: 1920, height: 1040 }),
    defer: (f) => f(),
    registerKobiKeys: () => calls.push('registerKobiKeys'),
    openWidget: () => calls.push('openWidget'),
    resizeWidget: () => calls.push('resizeWidget'),
    moveWidget: () => calls.push('moveWidget'),
    applyPinning: () => calls.push('applyPinning'),
    applyFloat: () => calls.push('applyFloat'),
    setStartup: () => calls.push('setStartup'),
    bringFront: () => calls.push('bringFront'),
    notch: (m) => calls.push('notch:' + JSON.stringify(m)),
    afterApply: () => calls.push('afterApply'),
    updateTray: () => calls.push('updateTray'),
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const S = (): State => store.state;

describe('mutações fora do apply() (T3.6): mesma mutação e mesma persistência do original', () => {
  test('chat: mensagem do usuário não grava; resposta corta em 150 e grava; reset grava', () => {
    for (let i = 0; i < 160; i++) store.appendChat({ role: 'user', text: String(i), at: i });
    expect(calls).toEqual([]);
    store.appendChatReply({ role: 'kobi', text: 'r', at: 1 });
    expect(S().chat).toHaveLength(150);
    expect(S().chat.at(-1)?.text).toBe('r');
    expect(S().chat[0]?.text).toBe('11');
    store.clearChat();
    expect(S().chat).toEqual([]);
    expect(calls).toEqual(['save', 'save']);
  });

  test('addXp: não grava; subir de nível avisa no entalho', () => {
    store.addXp(10, 'x');
    expect(S().pet).toEqual({ xp: 10, level: 1 });
    expect(calls).toEqual([]);
    store.addXp(45, 'foco');
    expect(S().pet).toEqual({ xp: 55, level: 2 });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain('Subi para o nível 2');
    expect(calls[0]).toContain('(foco)');
  });

  test('setEvents grava e transmite', () => {
    store.setEvents([{ start: '2026-03-10' }]);
    expect(S().events).toEqual([{ start: '2026-03-10' }]);
    expect(calls).toEqual(['save', 'broadcast']);
  });

  test('setVocab troca o objeto voice e grava (sem broadcast)', () => {
    const before = S().settings.voice;
    store.setVocab({ kobe: { to: 'kobi' } });
    expect(S().settings.voice).not.toBe(before);
    expect(S().settings.voice.vocab).toEqual({ kobe: { to: 'kobi' } });
    expect(calls).toEqual(['save']);
  });

  test('setRoutines: só array, corta em 40, grava e transmite', () => {
    store.setRoutines('não é lista');
    expect(calls).toEqual([]);
    store.setRoutines(Array.from({ length: 45 }, (_, i) => ({ id: String(i) })));
    expect(S().routines).toHaveLength(40);
    expect(calls).toEqual(['save', 'broadcast']);
  });

  test('bumpMusicHist: conta e mantém os 80 mais ouvidos, grava', () => {
    for (let i = 0; i < 85; i++) store.bumpMusicHist('a' + i);
    store.bumpMusicHist('a3');
    const h = S().settings.musicHist ?? {};
    expect(Object.keys(h)).toHaveLength(80);
    expect(Object.keys(h)[0]).toBe('a3');
    expect(h['a3']).toBe(2);
    expect(calls.every((c) => c === 'save')).toBe(true);
  });

  test('setFocusUntil e markCacheCleaned não gravam', () => {
    store.setFocusUntil(0);
    store.markCacheCleaned();
    expect(S().settings.focusUntil).toBe(0);
    expect(S().settings.cacheLimpo358).toBe(true);
    expect(calls).toEqual([]);
  });

  test('upsertContactPhone: atualiza o achado ou cria com id de Date.now em base 36; grava e transmite', () => {
    const c = store.upsertContactPhone(undefined, 'Ana', '5511912345678');
    expect(c).toEqual({ id: Date.now().toString(36), name: 'Ana', phone: '5511912345678' });
    expect(S().contacts).toEqual([c]);
    const same = store.upsertContactPhone(c, 'Ana', '5511900000000');
    expect(same).toBe(c);
    expect(S().contacts?.[0]?.phone).toBe('5511900000000');
    expect(calls).toEqual(['save', 'broadcast', 'save', 'broadcast']);
  });

  test('setFrontKey: grava, transmite e atualiza a bandeja', () => {
    store.setFrontKey('');
    expect(S().settings.frontKey).toBe('');
    expect(calls).toEqual(['save', 'broadcast', 'updateTray']);
  });

  test('bootFill: nome, widgets padrão, events e motor de voz do Mac, sem gravar', () => {
    S().settings.voice.engine = 'windows';
    store.bootFill({ isMac: true, defaultName: () => 'Junior' });
    expect(S().settings.voice.engine).toBe('offline');
    expect(S().settings.userName).toBe('Junior');
    expect(S().widgets?.length).toBeGreaterThan(5);
    expect(S().events).toEqual([]);
    expect(calls).toEqual([]);
    S().settings.voice.engine = 'windows';
    store.bootFill({ isMac: false, defaultName: () => 'X' });
    expect(S().settings.voice.engine).toBe('windows');
    expect(S().settings.userName).toBe('Junior');
  });
});

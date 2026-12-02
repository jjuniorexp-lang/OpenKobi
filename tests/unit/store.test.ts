import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { SAVE_DEBOUNCE_MS, Store, type FsLike } from '../../src/main/state/store';
import { fixIds } from '../helpers/fixtures';

let dir = '';
let file = '';
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kobi-store-'));
  file = path.join(dir, 'sub', 'data.json');
});
afterEach(() => {
  vi.useRealTimers();
  fs.rmSync(dir, { recursive: true, force: true });
});

const make = (extra: Partial<ConstructorParameters<typeof Store>[0]> = {}) =>
  new Store({ dataFile: () => file, uid: fixIds('u'), platform: 'win32', ...extra });

describe('store (T3.3)', () => {
  test('load sem arquivo: primeira execução com sementes', () => {
    const s = make();
    expect(s.load().first).toBe(true);
    expect(s.state.tasks.map((t) => t.id)).toEqual(['u1', 'u2', 'u3']);
    expect(s.state.widgets).toBeNull();
  });

  test('load de data.json corrompido: primeira execução (§7.2 #8)', () => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, '{"settings":');
    expect(make().load().first).toBe(true);
  });

  test('writeNow: grava em .tmp e renomeia, indentação 1, cria a pasta', () => {
    const s = make();
    s.load();
    const calls: string[] = [];
    const spyFs: FsLike = {
      readFileSync: fs.readFileSync,
      mkdirSync: (...a: Parameters<typeof fs.mkdirSync>) => (
        calls.push('mkdir'),
        fs.mkdirSync(...a)
      ),
      writeFileSync: (...a: Parameters<typeof fs.writeFileSync>) => (
        calls.push('write'),
        fs.writeFileSync(...a)
      ),
      renameSync: (...a: Parameters<typeof fs.renameSync>) => (
        calls.push('rename'),
        fs.renameSync(...a)
      ),
      openSync: (...a: Parameters<typeof fs.openSync>) => (
        calls.push('open:' + path.basename(String(a[0]))),
        fs.openSync(...a)
      ),
      fsyncSync: (fd: number) => (calls.push('fsync'), fs.fsyncSync(fd)),
      closeSync: (fd: number) => (calls.push('close'), fs.closeSync(fd)),
      copyFileSync: (...a: Parameters<typeof fs.copyFileSync>) => (
        calls.push('copy:' + path.basename(String(a[1]))),
        fs.copyFileSync(...a)
      ),
    };
    const s2 = make({ fs: spyFs });
    s2.replace(s.state);
    s2.writeNow();
    expect(calls).toEqual([
      'mkdir',
      'open:data.json.tmp',
      'write',
      'fsync',
      'close',
      'rename',
      'copy:data.json.bak',
    ]);
    expect(fs.existsSync(file + '.tmp')).toBe(false);
    const text = fs.readFileSync(file, 'utf8');
    expect(text).toBe(JSON.stringify(s.state, null, 1));
    expect(text.split('\n')[1]).toMatch(/^ "settings"/);
  });

  test('BUGS #49: data.json estragado volta do .bak (ou do .tmp); sem cópia boa, começa do zero', () => {
    const boa = JSON.stringify({ settings: { userName: 'Ana' }, tasks: [] });
    const quieto = { logError: () => {} };
    fs.mkdirSync(path.dirname(file), { recursive: true });
    for (const alt of ['.bak', '.tmp']) {
      fs.rmSync(file + '.bak', { force: true });
      fs.rmSync(file + '.tmp', { force: true });
      fs.writeFileSync(file, ''); // vazio, como num desligamento no meio
      fs.writeFileSync(file + alt, boa);
      const s = make(quieto);
      expect(s.load().first).toBe(false);
      expect(s.state.settings.userName).toBe('Ana');
    }
    fs.writeFileSync(file, '{');
    fs.writeFileSync(file + '.bak', '{"lixo":1}'); // sem settings: não serve
    fs.rmSync(file + '.tmp', { force: true });
    expect(make(quieto).load().first).toBe(true);
    // instalação nova (arquivo não existe): não puxa cópia velha
    fs.rmSync(file, { force: true });
    fs.writeFileSync(file + '.bak', boa);
    expect(make(quieto).load().first).toBe(true);
  });

  test('BUGS #49: a cópia .bak é refeita no máximo a cada 10 min', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const t0 = Date.parse('2026-03-10T10:00:00Z');
    vi.setSystemTime(t0);
    const s = make();
    s.load();
    const noBak = (): string =>
      (JSON.parse(fs.readFileSync(file + '.bak', 'utf8')) as { settings: { userName: string } })
        .settings.userName;
    for (const [min, name, esperado] of [
      [0, 'um', 'um'],
      [5, 'dois', 'um'],
      [11, 'tres', 'tres'],
    ] as const) {
      vi.setSystemTime(t0 + min * 60e3);
      s.state.settings.userName = name;
      s.writeNow();
      expect(noBak()).toBe(esperado);
    }
    vi.useRealTimers();
  });

  test('falha ao gravar não derruba: vai para o logError e não deixa data.json parcial', () => {
    const errors: unknown[] = [];
    const s = make({
      logError: (e) => errors.push(e),
      fs: {
        ...fs,
        renameSync: () => {
          throw new Error('disco cheio');
        },
      },
    });
    s.load();
    s.writeNow();
    expect(errors).toHaveLength(1);
    expect(fs.existsSync(file)).toBe(false);
  });

  test('save: debounce de 300 ms (várias chamadas, uma gravação)', () => {
    vi.useFakeTimers();
    const s = make();
    s.load();
    const w = vi.spyOn(s, 'writeNow');
    s.save();
    vi.advanceTimersByTime(200);
    s.save();
    vi.advanceTimersByTime(SAVE_DEBOUNCE_MS - 1);
    expect(w).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(w).toHaveBeenCalledTimes(1);
    expect(fs.existsSync(file)).toBe(true);
  });

  test('blockSave: não grava nada', () => {
    const s = make();
    s.load();
    s.blockSave = true;
    s.writeNow();
    expect(fs.existsSync(file)).toBe(false);
  });

  test('flush grava o save pendente na hora; sem pendência não grava', () => {
    vi.useFakeTimers();
    const s = make();
    s.load();
    s.flush();
    expect(fs.existsSync(file)).toBe(false);
    s.save();
    s.flush();
    expect(fs.existsSync(file)).toBe(true);
  });

  test('salvar e recarregar mantém o estado (round trip)', () => {
    const s = make();
    s.load();
    s.state.settings.theme = 'dark';
    s.writeNow();
    const s2 = make();
    expect(s2.load().first).toBe(false);
    expect(JSON.stringify(s2.state)).toBe(JSON.stringify(s.state));
  });

  test('broadcast entrega o estado inteiro a quem assinou; unsubscribe para', () => {
    const s = make();
    s.load();
    const got: unknown[] = [];
    const off = s.subscribe((st) => got.push(st));
    s.broadcast();
    off();
    s.broadcast();
    expect(got).toEqual([s.state]);
  });
});

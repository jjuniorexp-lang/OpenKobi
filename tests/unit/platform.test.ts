import { createRequire } from 'node:module';
import { describe, expect, test, vi } from 'vitest';
import { readMachineId } from '../../src/main/platform/machine-id';
import { createPlatform, nativeVolume } from '../../src/main/platform';
import { createDesktop, type User32 } from '../../src/main/platform/win/desktop-koffi';
import { createWinVolume, type SpawnFn } from '../../src/main/platform/win/volume';
import { VOLUME_SCRIPT } from '../../src/main/platform/win/volume-script';

const require = createRequire(import.meta.url);

describe('machineId (T5.1)', () => {
  test('Windows: lê o MachineGuid do reg query', () => {
    const out =
      '\r\nHKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Cryptography\r\n    MachineGuid    REG_SZ    abc-123-DEF\r\n';
    let cmd = '';
    expect(readMachineId({ platform: 'win32', exec: (c) => ((cmd = c), out) })).toBe('abc-123-DEF');
    // o mesmo comando de license.js:131
    expect(cmd).toBe('reg query "HKLM\\SOFTWARE\\Microsoft\\Cryptography" /v MachineGuid');
  });
  test('Mac: lê o IOPlatformUUID; Linux: machine-id; falha ou formato estranho: vazio', () => {
    expect(
      readMachineId({ platform: 'darwin', exec: () => '  "IOPlatformUUID" = "AAAA-BBBB"\n' }),
    ).toBe('AAAA-BBBB');
    expect(readMachineId({ platform: 'linux', readFile: () => 'deadbeef\n' })).toBe('deadbeef');
    expect(
      readMachineId({
        platform: 'win32',
        exec: () => {
          throw new Error('sem reg');
        },
      }),
    ).toBe('');
    expect(readMachineId({ platform: 'win32', exec: () => 'nada' })).toBe('');
  });
});

describe('platform (T5.1)', () => {
  test('escolhe pelo id; nativeVolume tem a mesma forma do volume do Windows', async () => {
    const win = createPlatform('win32');
    const mac = createPlatform('darwin');
    expect([win.isWin, win.isMac, mac.isMac, mac.isWin]).toEqual([true, false, true, false]);
    expect(Object.keys(mac.volume).sort()).toEqual(Object.keys(win.volume).sort());
    expect(mac.mac).toBe(win.mac);
    expect(mac.desktop.available()).toBe(false);
    // 4.9.21 (ADR 015): Linux usa os comandos do sistema, como o Mac (o NATIVE de music.js/volume.js)
    const lnx = createPlatform('linux');
    expect([lnx.isLinux, lnx.isMac, lnx.isWin, win.isLinux]).toEqual([true, false, false, false]);
    expect(lnx.native).toBe(lnx.linux);
    expect(mac.native).toBe(mac.mac);
    expect(win.native).toBeNull();
    expect(Object.keys(lnx.volume).sort()).toEqual(Object.keys(win.volume).sort());
    const v = nativeVolume({ volGet: async () => 40, volSet: async (p) => Number(p) });
    expect(await v.get()).toBe(40);
    expect(await v.app('Spotify', 10)).toBe(-1);
    expect(v.last).toBe(-1);
  });
});

describe('volume do Windows (T5.6)', () => {
  test('script do PowerShell define KobiVol e trata ready, app, set e get', () => {
    expect(VOLUME_SCRIPT).toContain('public class KobiVol');
    expect(VOLUME_SCRIPT).toContain("WriteLine('ready')");
    expect(VOLUME_SCRIPT).toContain("StartsWith('app ')");
    expect(VOLUME_SCRIPT).toContain("StartsWith('set ')");
  });

  /** Fake do processo: responde linha a linha como o script (get/set/app). */
  function fakeSpawn() {
    const stdout = new (require('node:events').EventEmitter)();
    const exit = new Map<string, () => void>();
    let vol = 50;
    const writes: string[] = [];
    const proc = {
      stdout,
      stdin: {
        write: (l: string) => {
          writes.push(l.trim());
          const t = l.trim();
          queueMicrotask(() => {
            if (t.startsWith('set ')) vol = Number(t.slice(4));
            if (t.startsWith('app ')) stdout.emit('data', Buffer.from('77\n'));
            else stdout.emit('data', Buffer.from(vol + '\n'));
          });
        },
      },
      on: (ev: string, f: () => void) => exit.set(ev, f),
      kill: vi.fn(),
    };
    const spawnFn = vi.fn(() => {
      queueMicrotask(() => stdout.emit('data', Buffer.from('ready\n')));
      return proc;
    });
    return { spawnFn: spawnFn as unknown as SpawnFn, writes, proc, exit, spawnMock: spawnFn };
  }

  test('um PowerShell só; get, set e app conversam por linhas; app não altera "last"', async () => {
    const f = fakeSpawn();
    const v = createWinVolume(f.spawnFn);
    expect(v.last).toBe(-1);
    expect(await v.get()).toBe(50);
    expect(await v.set(30.4)).toBe(30);
    expect(await v.app('Spotify.exe!', 20)).toBe(77);
    expect(v.last).toBe(30); // o "app" não vira o último volume do sistema
    expect(f.writes).toEqual(['get', 'set 30', 'app Spotify.exe 20']);
    expect(f.spawnMock).toHaveBeenCalledTimes(1);
    v.stop();
    expect(f.proc.kill).toHaveBeenCalled();
  });

  test('se o PowerShell sai, quem esperava recebe -1', async () => {
    const f = fakeSpawn();
    f.proc.stdin.write = () => {};
    const v = createWinVolume(f.spawnFn);
    const p = v.get();
    await Promise.resolve();
    await Promise.resolve();
    f.exit.get('exit')?.();
    expect(await p).toBe(-1);
  });
});

describe('desktop-koffi (T5.2)', () => {
  function fakeApi() {
    const calls: unknown[][] = [];
    const rec =
      (name: string, ret: unknown = 0) =>
      (...a: unknown[]) => (calls.push([name, ...a]), ret);
    const api = {
      koffi: {
        register: (cb: unknown) => cb,
        unregister: () => {},
        pointer: (t: unknown) => t,
      },
      EnumProc: 'proto',
      GetForegroundWindow: rec('GetForegroundWindow', 99),
      GetWindowRect: (h: number, r: Record<string, number>) => {
        Object.assign(r, { left: 1, top: 2, right: 3, bottom: 4 });
        calls.push(['GetWindowRect', h]);
        return true;
      },
      GetClassNameW: (_h: number, buf: Uint16Array) => {
        [...'Chrome'].forEach((c, i) => (buf[i] = c.charCodeAt(0)));
        return 6;
      },
      FindWindowW: rec('FindWindowW', 500),
      FindWindowExW: rec('FindWindowExW', 600),
      EnumWindows: rec('EnumWindows', true),
      SetWindowLongPtrW: rec('SetWindowLongPtrW'),
      SetWindowPos: rec('SetWindowPos', true),
      IsWindow: rec('IsWindow', true),
      keybd_event: rec('keybd_event'),
      GetAsyncKeyState: (vk: number) => (vk === 0x11 ? -32768 : 0),
      SetCursorPos: rec('SetCursorPos', true),
      ShowCursor: rec('ShowCursor'),
      ShowWindow: rec('ShowWindow', true),
      GetWindowTextW: (_h: number, buf: Uint16Array) => {
        [...'Zap'].forEach((c, i) => (buf[i] = c.charCodeAt(0)));
        return 3;
      },
      IsWindowVisible: rec('IsWindowVisible', true),
      SendMessageTimeoutW: rec('SendMessageTimeoutW'),
    } as unknown as User32;
    return { api, calls };
  }
  const win = (h: number) => ({
    isDestroyed: () => false,
    getNativeWindowHandle: () => {
      const b = Buffer.alloc(8);
      b.writeBigUInt64LE(BigInt(h));
      return b;
    },
  });

  test('sem koffi: indisponível e inofensivo', () => {
    const d = createDesktop(null);
    expect(d.available()).toBe(false);
    expect(d.pin(win(1))).toBe(false);
    expect(d.foregroundTitle()).toBe('');
    expect(d.isDown('Ctrl')).toBe(false);
    expect(d.topWindows()).toEqual([]);
    expect(d.fullscreenRect([])).toBeNull();
    expect(() => d.tapKey(1)).not.toThrow();
  });

  test('pin: acha o dono (Progman), define o pai e manda para o fundo', () => {
    const { api, calls } = fakeApi();
    const d = createDesktop(api);
    expect(d.pin(win(1234))).toBe(true);
    expect(calls.find((c) => c[0] === 'SetWindowLongPtrW')).toEqual([
      'SetWindowLongPtrW',
      1234,
      -8,
      500,
    ]);
    expect(calls.find((c) => c[0] === 'SetWindowPos')).toEqual([
      'SetWindowPos',
      1234,
      1,
      0,
      0,
      0,
      0,
      0x13,
    ]);
    d.unpin(win(1234));
    expect(calls.at(-1)).toEqual(['SetWindowLongPtrW', 1234, -8, 0]);
  });

  test('teclas: tapKey (estendida), pressKey, combo Win+H na ordem inversa, isDown', () => {
    const { api, calls } = fakeApi();
    const d = createDesktop(api);
    d.tapKey(0xaf);
    d.pressKey(0x0d);
    d.combo([0x5b, 0x48]);
    expect(calls.filter((c) => c[0] === 'keybd_event')).toEqual([
      ['keybd_event', 0xaf, 0, 1, 0],
      ['keybd_event', 0xaf, 0, 3, 0],
      ['keybd_event', 0x0d, 0, 0, 0],
      ['keybd_event', 0x0d, 0, 2, 0],
      ['keybd_event', 0x5b, 0, 1, 0],
      ['keybd_event', 0x48, 0, 0, 0],
      ['keybd_event', 0x48, 0, 2, 0],
      ['keybd_event', 0x5b, 0, 3, 0],
    ]);
    expect(d.isDown('Ctrl')).toBe(true);
    expect(d.isDown('Shift')).toBe(false);
  });

  test('título, retângulo de tela cheia (ignora as próprias janelas) e foreground', () => {
    const { api } = fakeApi();
    const d = createDesktop(api);
    expect(d.foregroundTitle()).toBe('Zap');
    expect(d.fullscreenRect([99])).toBeNull();
    expect(d.fullscreenRect([])).toEqual({ left: 1, top: 2, right: 3, bottom: 4 });
    expect(d.foreground()).toEqual({
      h: 99,
      cls: 'Chrome',
      r: { left: 1, top: 2, right: 3, bottom: 4 },
    });
  });

  test('lockCursor prende o ponteiro por um tempo e unlock libera', () => {
    vi.useFakeTimers();
    const { api, calls } = fakeApi();
    const d = createDesktop(api);
    d.lockCursor(10, 20, 50);
    vi.advanceTimersByTime(35);
    const n = calls.filter((c) => c[0] === 'SetCursorPos').length;
    expect(n).toBeGreaterThanOrEqual(3);
    vi.advanceTimersByTime(200);
    const total = calls.filter((c) => c[0] === 'SetCursorPos').length;
    vi.advanceTimersByTime(200);
    expect(calls.filter((c) => c[0] === 'SetCursorPos').length).toBe(total); // parou sozinho
    vi.useRealTimers();
  });
});

describe('janelas para as rotinas (T18.7, desktop.js 4.9.21)', () => {
  test('minimize e focusWin (restaura se minimizada, solta o Alt e traz para a frente)', () => {
    const log: unknown[][] = [];
    let iconic = true;
    const api = {
      ShowWindow: (h: number, c: number) => (log.push(['ShowWindow', h, c]), true),
      IsIconic: () => iconic,
      SetForegroundWindow: (h: number) => (log.push(['SetForegroundWindow', h]), true),
      keybd_event: (vk: number, _s: number, f: number) => void log.push(['key', vk, f]),
    };
    const d = createDesktop(api as never);
    expect(d.minimize(7)).toBe(true);
    expect(d.focusWin(7)).toBe(true);
    iconic = false;
    d.focusWin(8);
    expect(log).toEqual([
      ['ShowWindow', 7, 6],
      ['ShowWindow', 7, 9],
      ['key', 0x12, 1],
      ['key', 0x12, 3],
      ['SetForegroundWindow', 7],
      ['ShowWindow', 8, 5],
      ['key', 0x12, 1],
      ['key', 0x12, 3],
      ['SetForegroundWindow', 8],
    ]);
    expect(createDesktop(null).focusWin(1)).toBe(false);
    expect(d.minimize(0)).toBe(false);
  });
});

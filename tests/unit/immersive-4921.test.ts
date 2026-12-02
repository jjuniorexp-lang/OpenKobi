// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { registerCoreIpcB } from '../../src/main/ipc/core';
import { IpcRegistry, type IpcMainLike } from '../../src/main/ipc/register';
import type { WinCtx } from '../../src/main/windows/context';
import { createPages } from '../../src/main/windows/pages';
import { createWindowRegistry } from '../../src/main/windows/registry';
import { DEFAULT_SETTINGS } from '../../src/shared/defaults';
import { fakeElectron, type Log } from '../helpers/fake-electron';

describe('T18.29 — modo imersivo no processo principal (imm:*, openImmersive)', () => {
  test('openImmersive abre em tela cheia no monitor do entalho, mantém entalho no topo e retransmite imm:state', () => {
    const log: Log = [];
    const f = fakeElectron(log, [
      { id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 0, width: 1920, height: 1040 }, scaleFactor: 1 },
      { id: 2, bounds: { x: 1920, y: 0, width: 2560, height: 1440 }, workArea: { x: 1920, y: 0, width: 2560, height: 1400 }, scaleFactor: 1 },
    ]);
    const reg = createWindowRegistry();
    const notchMsgs: Record<string, unknown>[] = [];
    const ctx: WinCtx = {
      el: f as never,
      store: { state: { settings: structuredClone(DEFAULT_SETTINGS) } } as never,
      desk: {} as never,
      isMac: false,
      captureMode: false,
      icon: 'icon.png',
      preload: 'preload.js',
      page: (p) => '/pages/' + p,
      reg: reg as never,
      wins: new Map(),
      flags: { hidden: false, quitting: false },
      setTimeout: (fn, ms) => setTimeout(fn, ms),
      clearTimeout: (h) => clearTimeout(h as never),
      setInterval: (fn, ms) => setInterval(fn, ms),
      clearInterval: (h) => clearInterval(h as never),
    };
    const fakeNotchWin = new f.BrowserWindow({});
    reg.set('notch', fakeNotchWin as never);

    const pages = createPages(ctx, {
      notch: (m) => void notchMsgs.push(m),
      notchDisplay: () => f.screen.getAllDisplays()[1] as never,
    });

    const sendHandlers = new Map<string, (e: { sender: unknown }, ...a: unknown[]) => void>();
    const ipcMain: IpcMainLike = {
      handle: vi.fn(),
      on: (c, l) => void sendHandlers.set(c, l),
    };
    registerCoreIpcB(new IpcRegistry(ipcMain, { warn: () => {} }), {
      pages,
      openExternal: vi.fn(),
      openPath: vi.fn(),
      userDataPath: () => '',
      showOpenDialog: async () => ({ canceled: true, filePaths: [] }),
      bringFront: vi.fn(),
      quit: vi.fn(),
      menus: {} as never,
      find: () => undefined,
      winOf: () => null,
      getFileIcon: async () => ({ isEmpty: () => true, toDataURL: () => '' }),
      sysinfo: { cpu: { last: { idle: 0, total: 0 }, val: 0, at: 0 }, cpuSnap: () => ({ idle: 0, total: 0 }) },
    });

    sendHandlers.get('imm:open')?.({ sender: null });
    const immWin = reg.raw('imm') as unknown as {
      n: number;
      opts: Record<string, unknown>;
      emit: (ev: string) => void;
    };
    expect(immWin).toBeTruthy();
    expect(immWin.opts).toMatchObject({
      x: 1920,
      y: 0,
      width: 2560,
      height: 1440,
      fullscreen: true,
      frame: false,
      title: 'OpenKobi · Modo imersivo',
    });

    immWin.emit('ready-to-show');
    expect(notchMsgs).toContainEqual({ imm: true });
    expect(log).toContainEqual(['setAlwaysOnTop', fakeNotchWin.n, true, 'screen-saver']);

    // chamar imm:open de novo só reaproveita e foca a janela existente
    const countBefore = f.wins.length;
    sendHandlers.get('imm:open')?.({ sender: null });
    expect(f.wins.length).toBe(countBefore);

    // imm:state manda para o webContents da janela imersiva
    const payload = { level: 0.4, mode: 'talk', speaking: false, busy: false, say: 'Oi', heard: '' };
    sendHandlers.get('imm:state')?.({ sender: null }, payload);
    expect(log).toContainEqual(['send', immWin.n, 'imm', payload]);

    // imm:close fecha e dispara closed -> notch({ imm: false })
    sendHandlers.get('imm:close')?.({ sender: null });
    immWin.emit('closed');
    expect(reg.raw('imm')).toBeNull();
    expect(notchMsgs).toContainEqual({ imm: false });
  });
});

describe('T18.29 — renderer immersive/main.ts + HTML', () => {
  const flush = () => new Promise((r) => setTimeout(r, 0));

  beforeEach(() => {
    vi.resetModules();
    document.body.innerHTML = fs.readFileSync(
      path.resolve('src/renderer/pages/immersive/index.html'),
      'utf8',
    ).match(/<body[^>]*>([\s\S]*)<script/)?.[1] || '';
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  test('index.html preserva CSP e carrega o módulo main.ts', () => {
    const html = fs.readFileSync(path.resolve('src/renderer/pages/immersive/index.html'), 'utf8');
    expect(html).toContain('connect-src https://api.open-meteo.com');
    expect(html).toContain("script-src 'self'");
    expect(html).toContain('./main.ts');
    expect(html).not.toContain('loja-itens');
  });

  test('renderiza estado, reduzir movimento, esc e saída XSS-safe', async () => {
    let immCb: ((v: unknown) => void) | undefined;
    let stateCb: ((s: unknown) => void) | undefined;
    let musicCb: ((m: unknown) => void) | undefined;
    const mockApi = {
      getState: vi.fn().mockResolvedValue({
        settings: { ...structuredClone(DEFAULT_SETTINGS), userName: 'Ana', kobi: { ...DEFAULT_SETTINGS.kobi, anim: false } },
        tasks: [{ id: 't1', text: '<img src=x>Tarefa', done: false, starred: true }],
        reminders: [],
      }),
      getMusic: vi.fn().mockResolvedValue({ ok: true, title: '<b>Som</b>', artist: 'Banda', status: 4 }),
      sysinfo: vi.fn().mockResolvedValue({ cpu: 90, mem: 40, memUsed: 6.4, memTotal: 16, diskFree: 80, uptime: '2h 5m' }),
      musicCmd: vi.fn(),
      kobiTalk: vi.fn(),
      immClose: vi.fn(),
      onImm: (cb: (v: unknown) => void) => (immCb = cb),
      onState: (cb: (s: unknown) => void) => (stateCb = cb),
      onMusic: (cb: (m: unknown) => void) => (musicCb = cb),
    };
    vi.doMock('../../src/renderer/shared/api-client', () => ({ api: mockApi }));

    const mod = await import('../../src/renderer/pages/immersive/main');
    await flush();

    expect(document.body.classList.contains('still')).toBe(true);
    expect(document.getElementById('hello')?.textContent).toContain(', Ana!');
    expect(document.getElementById('tasks')?.querySelector('img')).toBeNull();
    expect(document.getElementById('tasks')?.textContent).toContain('<img src=x>Tarefa');
    expect(document.getElementById('mus')?.querySelector('b')?.textContent).toBe('<b>Som</b>');
    expect(document.getElementById('sys')?.innerHTML).toContain('hot');

    // humor e fala recebidos via onImm
    immCb?.({ speaking: true, say: 'Tudo certo!', heard: 'olá' });
    expect(document.getElementById('st')?.textContent).toBe('OpenKobi está falando');
    expect(document.getElementById('say')?.textContent).toBe('Tudo certo!');
    expect(document.getElementById('heard')?.textContent).toBe('“olá”');
    expect(mod.moodNow({ speaking: true, mode: 'off', busy: false })).toBe('talk');

    // música atualizada via onMusic e controles de clique
    musicCb?.({ ok: false });
    expect(document.getElementById('mus')?.textContent).toContain('Nada tocando');
    (document.querySelector('[data-m="open"]') as HTMLElement)?.click();
    expect(mockApi.musicCmd).toHaveBeenCalledWith('open');

    // Esc e botão X fecham o modo imersivo; clicar no orbe chama falar
    document.getElementById('orb')?.click();
    expect(mockApi.kobiTalk).toHaveBeenCalledTimes(1);
    document.getElementById('close')?.click();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(mockApi.immClose).toHaveBeenCalledTimes(2);

    // estado atualizado remove classe still quando anim volta a true
    stateCb?.({
      settings: { ...structuredClone(DEFAULT_SETTINGS), kobi: { ...DEFAULT_SETTINGS.kobi, anim: true } },
      tasks: [],
      reminders: [],
    });
    expect(document.body.classList.contains('still')).toBe(false);
  });
});

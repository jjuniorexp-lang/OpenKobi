/**
 * Abrir um site/vídeo num monitor específico ("no monitor 2"; conversão de main.js `displayFor`,
 * `browserExe`, `openOnMonitor`): abre uma janela NOVA do navegador que você usa e a leva para o monitor pedido.
 * Retorna 'ok' (está lá), 'aberto' (abriu mas não deu para mover) ou 'sem-monitor' (só tem um monitor).
 */
import { execSync as nodeExecSync, spawn as nodeSpawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { Display } from 'electron';
import type { ScreenLike } from './context';

export interface MonitorDeps {
  screen: ScreenLike;
  desk: {
    available(): boolean;
    topWindows(): { h: unknown; title: string }[];
    moveWindow(h: unknown, r: unknown, activate: boolean): void;
    // 4.9.21: rotinas
    minimize(h: unknown): unknown;
    focusWin(h: unknown): unknown;
    combo(vks: number[]): void;
  };
  openExternal: (u: string) => unknown;
  platform?: string;
  env?: Record<string, string | undefined>;
  execSync?: typeof nodeExecSync;
  spawn?: typeof nodeSpawn;
  fs?: Pick<typeof fs, 'existsSync'>;
  wait?: (ms: number) => Promise<void>;
  now?: () => number;
}

const TITLES: Record<string, RegExp> = {
  chrome: / - Google Chrome$/,
  edge: /Microsoft.?Edge$/,
  brave: / - Brave$/,
  firefox: /Mozilla Firefox$/,
};

export function createMonitorOpener(d: MonitorDeps) {
  const platform = d.platform ?? process.platform;
  const env = d.env ?? process.env;
  const exec = d.execSync ?? nodeExecSync;
  const doSpawn = d.spawn ?? nodeSpawn;
  const io = d.fs ?? fs;
  const wait = d.wait ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = d.now ?? Date.now;

  function displayFor(which: unknown): Display | null {
    const prim = d.screen.getPrimaryDisplay();
    const others = d.screen
      .getAllDisplays()
      .filter((x) => x.id !== prim.id)
      .sort((a, b) => a.bounds.x - b.bounds.x);
    if (which === 'left')
      return [prim, ...others].sort((a, b) => a.bounds.x - b.bounds.x)[0] as Display;
    if (which === 'right')
      return [prim, ...others].sort((a, b) => b.bounds.x - a.bounds.x)[0] as Display;
    const n = Number(which) || 1;
    return n <= 1 ? prim : others[n - 2] || null;
  }

  /** O navegador da pessoa: o que já está aberto primeiro, depois o padrão do Windows. */
  function browserExe(): { exe: string; kind: string } | null {
    if (platform !== 'win32') return null;
    let running = '';
    try {
      running = String(
        exec('tasklist /NH /FO CSV', { windowsHide: true, encoding: 'utf8', timeout: 4000 }),
      ).toLowerCase();
    } catch {
      // sem tasklist: segue sem saber o que está aberto
    }
    const isOn = (img: string): boolean => running.includes('"' + img + '"');
    let prog = '';
    try {
      prog = String(
        exec(
          'reg query HKCU\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\https\\UserChoice /v ProgId',
          { windowsHide: true, encoding: 'utf8' },
        ),
      );
    } catch {
      // sem navegador padrão registrado
    }
    const PF = env['ProgramFiles'] || 'C:\\Program Files',
      PF86 = env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)',
      LA = env['LOCALAPPDATA'] || '';
    const C: Record<string, string[]> = {
      chrome: [
        path.join(PF, 'Google\\Chrome\\Application\\chrome.exe'),
        path.join(PF86, 'Google\\Chrome\\Application\\chrome.exe'),
        path.join(LA, 'Google\\Chrome\\Application\\chrome.exe'),
      ],
      edge: [
        path.join(PF86, 'Microsoft\\Edge\\Application\\msedge.exe'),
        path.join(PF, 'Microsoft\\Edge\\Application\\msedge.exe'),
      ],
      brave: [
        path.join(PF, 'BraveSoftware\\Brave-Browser\\Application\\brave.exe'),
        path.join(LA, 'BraveSoftware\\Brave-Browser\\Application\\brave.exe'),
      ],
      firefox: [
        path.join(PF, 'Mozilla Firefox\\firefox.exe'),
        path.join(PF86, 'Mozilla Firefox\\firefox.exe'),
      ],
    };
    const def = /Chrome/i.test(prog)
      ? ['chrome', 'edge']
      : /MSEdge/i.test(prog)
        ? ['edge', 'chrome']
        : /Brave/i.test(prog)
          ? ['brave', 'chrome', 'edge']
          : /Firefox/i.test(prog)
            ? ['firefox', 'chrome', 'edge']
            : ['chrome', 'edge', 'brave', 'firefox'];
    const open = [
      ['chrome', 'chrome.exe'],
      ['brave', 'brave.exe'],
      ['firefox', 'firefox.exe'],
      ['edge', 'msedge.exe'],
    ]
      .filter(([, img]) => isOn(img as string))
      .map(([k]) => k as string);
    const order = [...new Set([...open, ...def])];
    for (const k of order) {
      const f = (C[k] as string[]).find((x) => {
        try {
          return io.existsSync(x);
        } catch {
          return false;
        }
      });
      if (f) return { exe: f, kind: k };
    }
    return null;
  }

  async function openOnMonitor(url: string, which: unknown): Promise<string> {
    const disp = displayFor(which);
    const b = browserExe();
    if (!disp) {
      d.openExternal(url);
      return 'sem-monitor';
    }
    if (!b || !d.desk.available()) {
      d.openExternal(url);
      return 'aberto';
    }
    const TITLE = TITLES[b.kind] as RegExp;
    const mine = (w: { title: string }): boolean => TITLE.test(w.title);
    const before = new Set(
      d.desk
        .topWindows()
        .filter(mine)
        .map((w) => String(w.h)),
    );
    let failed = false;
    const ch = doSpawn(b.exe, ['--new-window', url], {
      detached: true,
      stdio: 'ignore',
      windowsHide: false,
    });
    ch.on('error', () => {
      failed = true;
    });
    ch.unref();
    const phys = d.screen.dipToScreenRect(null, disp.workArea);
    const t0 = now();
    while (now() - t0 < 9000 && !failed) {
      await wait(250);
      const nw = d.desk.topWindows().find((w) => mine(w) && !before.has(String(w.h)));
      if (nw) {
        await wait(350);
        d.desk.moveWindow(nw.h, phys, true);
        return 'ok';
      }
    }
    if (failed) {
      d.openExternal(url);
      return 'aberto';
    }
    return 'aberto';
  }

  /* ---- 4.9.21 (main.js:1942-1999): rotinas — organizar, minimizar e alternar janelas ---- */
  const wnorm = (s: unknown): string =>
    String(s || '')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase();
  // acha a janela de um app pelo título (espera até ms, para quando o app acabou de ser aberto)
  async function findWin(app: unknown, ms = 0): Promise<{ h: unknown; title: string } | null> {
    const q = wnorm(app)
      .replace(/\.exe$/, '')
      .trim();
    if (!q || !d.desk.available()) return null;
    const t0 = now();
    do {
      const L = d.desk
        .topWindows()
        .filter((w) => !/^(openkobi|kobi|entalho|program manager)$/i.test(w.title));
      const w =
        L.find((x) => wnorm(x.title).endsWith(q)) || L.find((x) => wnorm(x.title).includes(q));
      if (w) return w;
      if (ms) await wait(400);
    } while (now() - t0 < ms);
    return null;
  }
  // pos: 'max' | 'left' | 'right' | 'min' | 'front'; which: monitor 1, 2, 3 (ou vazio = o principal)
  async function placeWindow(app: string, which: unknown, pos: string): Promise<string> {
    if (platform !== 'win32') return 'Organizar janelas ainda é só no Windows.';
    const w = await findWin(app, 8000);
    if (!w) return `Não achei a janela do ${app}.`;
    if (pos === 'min') {
      d.desk.minimize(w.h);
      return `Minimizei o ${app}.`;
    }
    if (pos === 'front') {
      d.desk.focusWin(w.h);
      return `Trouxe o ${app} para a frente.`;
    }
    const disp = displayFor(which || 1);
    if (!disp) return `Não achei o monitor ${which}.`;
    const a = d.screen.dipToScreenRect(null, disp.workArea);
    const half = Math.floor(a.width / 2);
    const rect =
      pos === 'left'
        ? { x: a.x, y: a.y, width: half, height: a.height }
        : pos === 'right'
          ? { x: a.x + half, y: a.y, width: a.width - half, height: a.height }
          : a;
    d.desk.moveWindow(w.h, rect, pos !== 'left' && pos !== 'right');
    return `Coloquei o ${app} no monitor ${which || 1}${pos === 'left' ? ' à esquerda' : pos === 'right' ? ' à direita' : ''}.`;
  }
  /** Win+M. */
  function minimizeAll(): string {
    if (platform !== 'win32' || !d.desk.available()) return 'Minimizar tudo ainda é só no Windows.';
    d.desk.combo([0x5b, 0x4d]);
    return 'Minimizei as janelas.';
  }

  return { displayFor, browserExe, openOnMonitor, placeWindow, minimizeAll };
}

/**
 * Handlers IPC das janelas e do app (F10, domínio `core`): atalhos e menus dos widgets, ícones de arquivos,
 * uso do PC para o widget Sistema, formulários (prompt), barra de título, links externos, pastas, tarefas,
 * alarme, boas-vindas, pasta de dados e sair. Mesmo comportamento do `ipc()` do main.js; registrados em
 * duas partes (`registerCoreIpcA` antes do `notch:cmd`, `registerCoreIpcB` depois da conta), na ordem do boot.
 */
import fs from 'node:fs';
import os from 'node:os';
import type { SysInfoService } from '../services/sysinfo';
import type { BW } from '../windows/context';
import type { Menus, ShortcutItem } from '../windows/menus';
import type { Pages, PromptWin } from '../windows/pages';
import type { IpcEvent, IpcRegistry } from './register';

export interface CoreIpcDeps {
  menus: Menus;
  pages: Pages;
  find: (id: string) => { data: { items?: ShortcutItem[] } } | undefined;
  /** `BrowserWindow.fromWebContents(e.sender)`. */
  winOf: (e: IpcEvent) => BW | null;
  getFileIcon: (p: string) => Promise<{ isEmpty(): boolean; toDataURL(): string }>;
  sysinfo: Pick<SysInfoService, 'cpu' | 'cpuSnap'>;
  openExternal: (u: string) => unknown;
  openPath: (p: string) => unknown;
  userDataPath: () => string;
  showOpenDialog: (
    w: BW | null,
    o: Record<string, unknown>,
  ) => Promise<{ canceled: boolean; filePaths: string[] }>;
  bringFront: () => void;
  quit: () => void;
  /** 4.9.21: modo de compatibilidade; `markQuitting` = `quitting = true` antes de reiniciar. */
  compat?: { on(): boolean; set(v: boolean): void };
  markQuitting?: () => void;
  os?: Pick<typeof os, 'cpus' | 'totalmem' | 'freemem' | 'uptime' | 'hostname'>;
  fs?: Pick<typeof fs, 'existsSync'>;
  now?: () => number;
}

export function registerCoreIpcA(reg: IpcRegistry, d: CoreIpcDeps): void {
  const sys = d.os ?? os;
  const io = d.fs ?? fs;
  const now = d.now ?? Date.now;
  reg.handle('open', (_e, o) => {
    const { id, sid } = (o || {}) as { id?: string; sid?: string };
    const w = d.find(id as string);
    const it = w && (w.data.items || []).find((i) => i.id === sid);
    if (it) d.menus.openItem(it);
    return undefined;
  });
  const iconCache = new Map<string, string | null>();
  reg.handle('fileIcon', async (_e, p) => {
    if (!p) return null;
    if (iconCache.has(p as string)) return iconCache.get(p as string) as never;
    let url: string | null = null;
    try {
      if (io.existsSync(p as string)) {
        const img = await d.getFileIcon(p as string);
        if (!img.isEmpty()) url = img.toDataURL();
      }
    } catch {
      // arquivo sem ícone: fica null (cacheado)
    }
    iconCache.set(p as string, url);
    return url as never;
  });
  reg.handle('sys', () => {
    const cpu = d.sysinfo.cpu;
    if (now() - cpu.at > 900) {
      const s = d.sysinfo.cpuSnap();
      const di = s.idle - cpu.last.idle,
        dt = s.total - cpu.last.total;
      if (dt > 0) cpu.val = Math.max(0, Math.min(1, 1 - di / dt));
      cpu.last = s;
      cpu.at = now();
    }
    const c = sys.cpus();
    return {
      cpu: cpu.val,
      memTotal: sys.totalmem(),
      memFree: sys.freemem(),
      uptime: sys.uptime(),
      host: sys.hostname(),
      cores: c.length,
      model: ((c[0] && c[0].model) || '').trim(),
    } as never;
  });
  reg.on('menu', (e, id, extra) =>
    d.menus.widgetMenu(id as string, d.winOf(e) as BW, extra as never),
  );
  reg.on('shortcut:addMenu', (e, id) => d.menus.shortcutAddMenu(id as string, d.winOf(e) as BW));
  reg.handle(
    'shortcut:addFiles',
    (_e, id, paths) => d.menus.addFiles(id as string, paths) as never,
  );
  reg.handle(
    'shortcut:addUrl',
    (_e, id, url, name) => d.menus.addUrl(id as string, url, name) as never,
  );
  reg.handle('photo:pick', (e, id) => d.menus.pickPhoto(id as string, d.winOf(e) as BW) as never);
  reg.handle('prompt', (e, spec) => d.pages.openPrompt(spec, d.winOf(e)) as never);
  reg.handle('prompt:spec', (e) => {
    const w = d.winOf(e) as PromptWin | null;
    return (w && w.__spec) as never;
  });
  reg.on('prompt:size', (e, h) => {
    const pw = d.winOf(e) as PromptWin | null;
    if (!pw) return;
    d.pages.positionPrompt(pw, Math.ceil(h as number));
    if (!pw.isVisible()) {
      pw.show();
      pw.focus();
    }
  });
  reg.on('prompt:done', (e, v) => {
    const pw = d.winOf(e) as PromptWin | null;
    if (!pw) return;
    const r = pw.__res;
    pw.__res = null;
    if (r) r(v);
    pw.close();
  });
  reg.on('settings:open', (_e, tab) => d.pages.openSettings(tab as string | undefined));
  reg.on('titlebar', (e, o0) => {
    const w = d.winOf(e);
    const o = o0 as { color: string; symbol: string };
    if (w && !w.isDestroyed())
      try {
        w.setTitleBarOverlay({ color: o.color, symbolColor: o.symbol, height: 44 });
      } catch {
        // janela sem barra de título sobreposta
      }
  });
}

export function registerCoreIpcB(reg: IpcRegistry, d: CoreIpcDeps): void {
  reg.on('news:open', (_e, u) => {
    if (/^https:\/\/[^\s"'<>]+$/.test(String(u))) d.openExternal(String(u));
  });
  reg.on('open:external', (_e, u) => {
    if (
      /^https:\/\/((developer|open)\.spotify\.com|platform\.claude\.com|platform\.openai\.com|aistudio\.google\.com|console\.groq\.com|www\.perplexity\.ai)\//.test(
        String(u),
      )
    )
      d.openExternal(u as string);
  });
  reg.handle('pick:folder', async (e) => {
    const r = await d.showOpenDialog(d.winOf(e), { properties: ['openDirectory'] });
    return (r.canceled ? null : r.filePaths[0]) as never;
  });
  reg.on('tasks:open', (_e, view) => d.pages.openTasksApp(view as string | undefined));
  reg.on('alarm:close', (e) => {
    const w = d.winOf(e);
    if (w) w.close();
  });
  reg.on('welcome:show', () => d.pages.showWelcome());
  reg.on('welcome:close', () => {
    d.pages.closeWelcome();
    d.bringFront();
  });
  reg.on('openData', () => d.openPath(d.userDataPath()));
  reg.on('quit', () => d.quit());
  reg.handle('compat:get', () => !!d.compat?.on());
  reg.on('compat:set', (_e, on) => {
    d.markQuitting?.();
    d.compat?.set(!!on);
  });
  reg.on('imm:open', () => d.pages.openImmersive());
  reg.on('imm:close', () => d.pages.closeImmersive());
  reg.on('imm:state', (_e, v) => d.pages.sendImmState(v));
}

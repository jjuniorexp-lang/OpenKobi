/**
 * `notch:cmd` (conversão do handler de main.js): os 16 subcomandos do entalho. mouse (deixa o clique passar),
 * drag (arrastar para outro monitor; não arrasta com `notchCfg.lockPos`, 4.9.21), btn (o botão esquerdo está
 * apertado? 4.9.21), focus, cursor (prende o mouse no meio da tela), play (ocupa a tela toda
 * para brincar), blur, voice (Win+H), claude, pcscan, pcsample, pcclean, pckill, pcopen, sys e pc.
 */
import { spawn as nodeSpawn } from 'node:child_process';
import os from 'node:os';
import type { Display } from 'electron';
import type { SysInfoService } from '../services/sysinfo';
import type { BW, ScreenLike } from '../windows/context';
import { NOTCH_H, NOTCH_W } from '../windows/notch';
import type { IpcRegistry } from './register';

export interface NotchCmdDeps {
  notchWin: () => BW | null;
  screen: ScreenLike;
  notchDisplay: () => Display;
  notchX: () => number;
  notchY?: () => number;
  drag: { t: unknown };
  /** `notchCfg.lockPos` (4.9.21): posição do entalho travada, não arrasta. */
  lockPos: () => boolean;
  syncNotch: () => void;
  notch: (m: Record<string, unknown>) => void;
  apply: (t: string, p?: unknown) => void;
  desk: {
    available: () => boolean;
    isDown: (k: number) => boolean;
    lockCursor: (x: number, y: number, ms: number) => void;
    unlockCursor: () => void;
    combo: (keys: number[]) => void;
  };
  isMac: boolean;
  /** 4.9.21: Linux (ADR 015). `voice` só existe no Windows; `pc` no Linux bloqueia e abre a pasta pessoal. */
  isLinux?: boolean;
  linux?: { lock(): void };
  openPath?: (p: string) => unknown;
  mac: {
    lock(): void;
    openApp(n: string): unknown;
    /** 4.9.21 (T18.6): botão do mouse pelo CoreGraphics; sem eles a resposta do `btn` no Mac é null. */
    holdable?: () => boolean;
    mouseDown?: () => boolean;
  };
  runClaude: (p: unknown) => unknown;
  pcscan: {
    scan(): unknown;
    sample(): unknown;
    clean(o: { recycle: boolean; dryRun: boolean }): unknown;
    closeApp(n: string, force: boolean): unknown;
  };
  openExternal: (u: string) => unknown;
  sysinfo: Pick<SysInfoService, 'cpu' | 'cpuSnap'>;
  bringFront: () => void;
  openSettings: (tab?: string) => void;
  openTasksApp: () => void;
  os?: Pick<typeof os, 'totalmem' | 'freemem' | 'homedir'>;
  spawn?: typeof nodeSpawn;
  setTimeout: (fn: () => void, ms: number) => unknown;
  setInterval: (fn: () => void, ms: number) => unknown;
  clearInterval: (h: unknown) => void;
}

const MAC_PANES: Record<string, string> = {
  startup: 'x-apple.systempreferences:com.apple.LoginItems-Settings.extension',
  storage: 'x-apple.systempreferences:com.apple.settings.Storage',
};
const WIN_PANES: Record<string, string> = {
  startup: 'ms-settings:startupapps',
  storage: 'ms-settings:storagesense',
};

export function createNotchCmd(d: NotchCmdDeps) {
  const sys = d.os ?? os;
  const doSpawn = d.spawn ?? nodeSpawn;

  /** Arrastar o entalho: ele segue o mouse; ao soltar, gruda no topo do monitor onde você soltou (no Mac permite offsetY). */
  function startDrag(win: BW): true {
    if (d.drag.t || d.lockPos()) return true;
    const c0 = d.screen.getCursorScreenPoint();
    const [wx, wy] = win.getPosition() as [number, number];
    const grab = c0.x - wx,
      grabY = c0.y - wy;
    d.drag.t = d.setInterval(() => {
      const nw = d.notchWin();
      if (!nw || nw.isDestroyed()) {
        d.clearInterval(d.drag.t);
        d.drag.t = null;
        return;
      }
      const cp = d.screen.getCursorScreenPoint();
      const disp = d.screen.getDisplayNearestPoint(cp);
      let down: boolean;
      try {
        down = d.desk.isDown(0x01);
      } catch {
        down = false; // sem acesso ao mouse: solta
      }
      const yOff = (y: number): number =>
        d.isMac ? Math.max(0, Math.min(400, Math.round(y - grabY - disp.bounds.y))) : 0;
      if (down) {
        nw.setPosition(Math.round(cp.x - grab), disp.bounds.y + yOff(cp.y));
        return;
      }
      d.clearInterval(d.drag.t);
      d.drag.t = null;
      // centralizado no monitor onde soltou (perto do meio, gruda no meio)
      const center = disp.bounds.x + disp.bounds.width / 2;
      let off = Math.round(cp.x - grab + NOTCH_W / 2 - center);
      if (Math.abs(off) < 220) off = 0; // perto do meio: gruda no centro (4.9.21: era 140)
      off = Math.max(-disp.bounds.width / 2 + 200, Math.min(disp.bounds.width / 2 - 200, off));
      let offY = yOff(cp.y);
      if (offY < 40) offY = 0; // perto do topo: gruda no topo
      d.apply('settings', { notchCfg: { displayId: String(disp.id), offsetX: off, offsetY: offY } });
      d.syncNotch();
      d.notch({ dragEnd: true });
    }, 16);
    return true;
  }

  async function run(c: string, p: unknown): Promise<unknown> {
    const win0 = d.notchWin();
    if ((!win0 || win0.isDestroyed()) && !/^pc(scan|sample)$/.test(c)) return null;
    const win = win0 as BW;
    const P = p as Record<string, unknown> | string | boolean | null | undefined;
    if (c === 'mouse') {
      win.setIgnoreMouseEvents(!p, { forward: true });
      return true;
    }
    if (c === 'drag') return startDrag(win);
    if (c === 'focus') {
      win.focus();
      return true;
    }
    if (c === 'cursor') {
      const b = d.notchDisplay().bounds;
      const o = P as { lock?: boolean; ms?: number } | null;
      if (o && o.lock) {
        const sf = d.notchDisplay().scaleFactor || 1;
        d.desk.lockCursor(
          Math.round((b.x + b.width / 2) * sf),
          Math.round((b.y + b.height / 2) * sf),
          o.ms || 10000,
        );
      } else d.desk.unlockCursor();
      return true;
    }
    // botão esquerdo do mouse está apertado agora? (null = não dá para saber neste sistema)
    if (c === 'btn') {
      try {
        if (d.isMac) return d.mac.holdable?.() ? (d.mac.mouseDown?.() ?? null) : null;
        if (d.desk.available()) return d.desk.isDown(0x01);
      } catch (e) {
        // sem acesso ao mouse agora: responde "não dá para saber", como o original
        void e;
      }
      return null;
    }
    // brincar: durante o arraste a janela do entalho cobre a tela toda, para o Kobi poder ir até lá embaixo
    if (c === 'play') {
      const b = d.notchDisplay().bounds;
      if (p) {
        win.setBounds({ x: b.x, y: b.y, width: b.width, height: b.height });
        return { ox: d.notchX() + NOTCH_W / 2 - (b.x + b.width / 2) };
      }
      win.setBounds({
        x: d.notchX(),
        y: d.notchY ? d.notchY() : b.y,
        width: NOTCH_W,
        height: NOTCH_H,
      });
      return true;
    }
    if (c === 'blur') {
      win.blur();
      return true;
    }
    if (c === 'voice') {
      if (d.isMac || d.isLinux) return false; // 4.9.21: `process.platform !== "win32"`
      win.focus();
      d.setTimeout(() => d.desk.combo([0x5b, 0x48]), 150);
      return true;
    } // Win+H: digitação por voz do Windows
    if (c === 'claude') return d.runClaude(p);
    // verificação do PC (Meu PC → Verificar)
    if (c === 'pcscan') return d.pcscan.scan();
    if (c === 'pcsample') return d.pcscan.sample();
    if (c === 'pcclean')
      return d.pcscan.clean({
        recycle: !!(P && (P as { recycle?: unknown }).recycle),
        dryRun: false,
      });
    if (c === 'pckill')
      return d.pcscan.closeApp(
        String((P && (P as { name?: unknown }).name) || p || ''),
        !!(P && (P as { force?: unknown }).force),
      );
    if (c === 'pcopen') {
      const u = (d.isMac ? MAC_PANES : WIN_PANES)[p as string];
      if (u) d.openExternal(u);
      return true;
    }
    if (c === 'sys') {
      const m = sys.totalmem(),
        f = sys.freemem();
      const s2 = d.sysinfo.cpuSnap();
      const di = s2.idle - d.sysinfo.cpu.last.idle,
        dt = s2.total - d.sysinfo.cpu.last.total;
      if (dt > 0) d.sysinfo.cpu.val = 1 - di / dt;
      d.sysinfo.cpu.last = s2;
      return { cpu: d.sysinfo.cpu.val, mem: 1 - f / m };
    }
    if (c === 'pc') {
      if (d.isLinux) {
        if (p === 'lock') d.linux?.lock();
        if (p === 'explorer') d.openPath?.(sys.homedir());
        return true;
      }
      if (d.isMac) {
        if (p === 'lock') d.mac.lock();
        if (p === 'explorer') d.mac.openApp('finder');
        if (p === 'calc') d.mac.openApp('calculadora');
        return true;
      }
      if (p === 'lock')
        doSpawn('rundll32.exe', ['user32.dll,LockWorkStation'], {
          detached: true,
          stdio: 'ignore',
        }).unref();
      if (p === 'snip') d.openExternal('ms-screenclip:');
      if (p === 'explorer')
        doSpawn('explorer.exe', [], { detached: true, stdio: 'ignore' }).unref();
      if (p === 'calc') doSpawn('calc.exe', [], { detached: true, stdio: 'ignore' }).unref();
      if (p === 'desktop') d.bringFront();
      if (p === 'settings') d.openSettings();
      if (p === 'tasks') d.openTasksApp();
      return true;
    }
    return null;
  }

  return { run };
}

export function registerNotchCmdIpc(reg: IpcRegistry, d: NotchCmdDeps): void {
  const cmd = createNotchCmd(d);
  reg.handle('notch:cmd', (_e, c, p) => cmd.run(c as string, p) as never);
}

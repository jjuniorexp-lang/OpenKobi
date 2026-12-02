/**
 * Janelas de widget (conversão de main.js `openWidget`, `resizeWidget`, `pinMode`, `applyFloat`,
 * `applyPinning`, `bringFront`, `setHidden`): uma janela transparente por widget, presa na área de trabalho
 * (modo "pin") ou flutuando na frente, que grava a posição quando arrastada.
 */
import { spawn as nodeSpawn } from 'node:child_process';
import { TYPES } from '../../shared/constants';
import type { Widget, WidgetType } from '../../shared/types/state';
import { ensureVisible, winSize } from '../state/layout';
import { S, type BW, type WinCtx } from './context';
import { prefs } from './registry';

export interface WidgetWindowsDeps {
  /** Menu de contexto do widget (clique direito na barra do sistema). */
  widgetMenu: (id: string, win: BW) => void;
  updateTray: () => void;
  spawn?: typeof nodeSpawn;
}

export function createWidgetWindows(c: WinCtx, d: WidgetWindowsDeps) {
  const doSpawn = d.spawn ?? nodeSpawn;
  const find = (id: string): Widget | undefined => (S(c).widgets || []).find((w) => w.id === id);
  const scale = (): number => S(c).settings.scale;
  /** Janelas que o próprio Kobi está movendo (o `__snapping` do original): o `move` delas não é um arraste. */
  const snapping = new WeakSet<object>();
  function markSnapping(win: object): void {
    snapping.add(win);
    c.setTimeout(() => snapping.delete(win), 400);
  }

  /** Widgets presos na área de trabalho (atrás das janelas)? */
  function pinMode(): boolean {
    const s = S(c).settings;
    return !!(s.pinDesktop && !s.alwaysOnTop && c.desk.available());
  }

  function applyFloat(id: string): void {
    const w = find(id);
    const win = c.wins.get(id);
    if (!w || !win || win.isDestroyed()) return;
    if (w.floating) {
      c.desk.unpin(win);
      win.setAlwaysOnTop(true, 'floating');
      win.moveTop();
    } else {
      win.setAlwaysOnTop(!!S(c).settings.alwaysOnTop);
      if (pinMode()) c.desk.pin(win);
      else c.desk.unpin(win);
    }
  }

  function applyPinning(): void {
    for (const id of c.wins.keys()) applyFloat(id);
  }

  function openWidget(w: Widget): void {
    const all = S(c).widgets || [];
    ensureVisible(
      w,
      all,
      c.el.screen.getAllDisplays().map((x) => x.workArea),
      c.el.screen.getPrimaryDisplay().workArea,
      scale(),
    );
    const { width, height } = winSize(w, scale());
    const win = new c.el.BrowserWindow({
      x: Math.round(w.x as number),
      y: Math.round(w.y as number),
      width,
      height,
      frame: false,
      transparent: true,
      resizable: false,
      maximizable: false,
      minimizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      hasShadow: false,
      show: false,
      alwaysOnTop: !!S(c).settings.alwaysOnTop,
      backgroundColor: '#00000000',
      title: TYPES[w.type as WidgetType] || 'Widget',
      icon: c.icon,
      webPreferences: prefs(c.preload, { nodeIntegration: false, backgroundThrottling: false }),
    });
    win.loadFile(c.page('widget.html'), { query: { id: w.id } });
    const pinned = (): boolean => {
      const ww = find(w.id);
      return pinMode() && !(ww && ww.floating);
    };
    win.once('ready-to-show', () => {
      if (!c.flags.hidden) win.showInactive();
      applyFloat(w.id);
    });
    win.on('focus', () => {
      if (pinned()) c.setTimeout(() => c.desk.sendToBack(win), 30);
    });
    win.on('blur', () => {
      if (pinned()) c.desk.sendToBack(win);
    });
    let mt: unknown;
    win.on('move', () => {
      if (snapping.has(win)) return;
      c.clearTimeout(mt);
      const settle = (): void => {
        if (win.isDestroyed()) return;
        // ainda segurando o mouse (só pausou no meio do arraste): espera soltar
        const down = ((): boolean => {
          try {
            return c.desk.available() && c.desk.isDown(0x01);
          } catch {
            return false; // sem como ler o mouse: trata como solto
          }
        })();
        if (down) {
          mt = c.setTimeout(settle, 120);
          return;
        }
        let [x, y] = win.getPosition() as [number, number];
        const ww = find(w.id);
        // ao soltar: gruda alinhado nas bordas dos outros widgets e da tela, sem ficar em cima de outro
        const p = ww ? c.store.snapPosition(ww.id, x, y) : null;
        if (p && (p.x !== x || p.y !== y)) {
          markSnapping(win);
          win.setPosition(p.x, p.y, true);
          x = p.x;
          y = p.y;
        }
        if (ww && (ww.x !== x || ww.y !== y)) {
          ww.x = x;
          ww.y = y;
          c.store.save();
        }
      };
      mt = c.setTimeout(settle, 250);
    });
    win.on('system-context-menu', (e) => {
      e.preventDefault();
      d.widgetMenu(w.id, win);
    });
    win.on('closed', () => {
      if (c.wins.get(w.id) === win) c.wins.delete(w.id);
    });
    c.wins.set(w.id, win);
  }

  function resizeWidget(w: Widget): void {
    const win = c.wins.get(w.id);
    if (!win || win.isDestroyed()) return;
    const { width, height } = winSize(w, scale());
    win.setResizable(true);
    win.setBounds({ x: w.x as number, y: w.y as number, width, height });
    win.setResizable(false);
  }

  /** 4.9.22 `moveWin`: leva a janela do widget para a posição guardada (animado no macOS). */
  function moveWidget(w: Widget): void {
    const win = c.wins.get(w.id);
    if (!win || win.isDestroyed()) return;
    markSnapping(win);
    win.setPosition(Math.round(w.x as number), Math.round(w.y as number), true);
  }

  /** Traz os widgets à frente (no modo preso, mostra a área de trabalho do Windows). */
  function bringFront(): void {
    if (pinMode()) {
      // presos na área de trabalho: mostra a área de trabalho (os widgets continuam visíveis)
      c.flags.hidden = false;
      for (const win of c.wins.values()) if (!win.isDestroyed()) win.showInactive();
      if (!c.isMac)
        doSpawn(
          'powershell.exe',
          ['-NoProfile', '-Command', '(New-Object -ComObject Shell.Application).ToggleDesktop()'],
          { windowsHide: true },
        );
      d.updateTray();
      return;
    }
    c.flags.hidden = false;
    for (const win of c.wins.values()) {
      if (win.isDestroyed()) continue;
      win.setAlwaysOnTop(true);
      win.showInactive();
      win.moveTop();
      c.setTimeout(() => {
        if (!win.isDestroyed()) win.setAlwaysOnTop(!!S(c).settings.alwaysOnTop);
      }, 120);
    }
    d.updateTray();
  }

  function setHidden(v: boolean): void {
    c.flags.hidden = v;
    for (const win of c.wins.values())
      if (!win.isDestroyed()) {
        if (v) win.hide();
        else win.showInactive();
      }
    d.updateTray();
  }

  return {
    openWidget,
    resizeWidget,
    moveWidget,
    pinMode,
    applyFloat,
    applyPinning,
    bringFront,
    setHidden,
    find,
  };
}
export type WidgetWindows = ReturnType<typeof createWidgetWindows>;

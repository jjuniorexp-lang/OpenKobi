/**
 * O entalho (conversão de main.js `notchDisplay`, `notchX`, `syncNotch`, `notch`, `syncMusic`): janela
 * transparente no topo do monitor escolhido (dá para arrastar para outro), que deixa o mouse passar, com os
 * olhos do mascote seguindo o cursor. `notch(msg)` manda mensagens ao entalho (ou à janela de teste).
 */
import type { Display } from 'electron';
import type { NotchMessage } from '../../shared/types/notch';
import { S, type WinCtx } from './context';
import { prefs } from './registry';

export const NOTCH_W = 840;
export const NOTCH_H = 570;

export interface NotchDeps {
  music: { start(cb: (m: unknown) => void): void; stop(): void };
  find: (id: string) => { type: string } | undefined;
  /** O entalho está escondido por tela cheia? (no canto, não acorda). */
  fsHidden?: () => boolean;
  /** 4.9.21: o botão do mouse no Mac (CoreGraphics), para a gaveta saber que um arquivo vem sendo arrastado. */
  mouseDown?: () => boolean;
  Menu?: typeof import('electron').Menu;
  clipboard?: typeof import('electron').clipboard;
  shell?: typeof import('electron').shell;
}

export function createNotchWindow(c: WinCtx, d: NotchDeps) {
  let eyeTimer: unknown = null;
  let lastEye = '';
  let hwNotchHooked = false;
  let cornerHot = false,
    cornerSince = 0,
    awaySince = 0;
  let shelfHot = false; // 4.9.21: arrastando um arquivo até o entalho
  /** Arraste do entalho em andamento (o `notch:cmd drag` liga e desliga). */
  const drag: { t: unknown } = { t: null };

  /** Em qual monitor o entalho fica; se o monitor sumir, volta para o principal. */
  function notchDisplay(): Display {
    const id = S(c).settings.notchCfg.displayId;
    return (
      (id && c.el.screen.getAllDisplays().find((x) => String(x.id) === String(id))) ||
      c.el.screen.getPrimaryDisplay()
    );
  }

  // o deslocamento salvo nunca joga o entalho para fora da tela (ex.: a resolução diminuiu ou trocou de monitor)
  function notchX(): number {
    const b = notchDisplay().bounds;
    // 4.9.23: no canto, colado na borda
    const cor = S(c).settings.notchCfg.corner;
    if (cor === 'left') return b.x;
    if (cor === 'right') return b.x + b.width - NOTCH_W;
    const lim = Math.max(0, b.width / 2 - 200);
    const off = Math.max(-lim, Math.min(lim, Number(S(c).settings.notchCfg.offsetX) || 0));
    return Math.round(b.x + b.width / 2 - NOTCH_W / 2 + off);
  }

  /** MacBook com entalho de câmera: barra de menus ~37 pt contorna a câmera quando offsetY == 0. */
  function hwNotchInfo(): { h: number } | null {
    if (!c.isMac) return null;
    try {
      const disp = notchDisplay();
      const mb = disp.workArea.y - disp.bounds.y;
      if ((Number(S(c).settings.notchCfg.offsetY) || 0) > 0) return null;
      return mb >= 32 ? { h: mb } : null;
    } catch {
      return null;
    }
  }

  function sendHwNotch(): void {
    notch({ hwNotch: hwNotchInfo() || false });
    if (!hwNotchHooked) {
      hwNotchHooked = true;
      for (const ev of ['display-metrics-changed', 'display-added', 'display-removed']) {
        c.el.screen.on?.(ev, () => c.setTimeout(sendHwNotch, 300));
      }
    }
  }

  /** 4.9.22: deslocamento vertical (só no Mac; no Windows fica sempre colado no topo). */
  function notchY(): number {
    const b = notchDisplay().bounds;
    if (!c.isMac) return b.y;
    const off = Math.max(
      0,
      Math.min(Math.min(400, b.height - 200), Number(S(c).settings.notchCfg.offsetY) || 0),
    );
    return Math.round(b.y + off);
  }

  function notch(msg: NotchMessage | Record<string, unknown>): void {
    const w = c.reg.get('notch') ?? c.reg.raw('test');
    if (w && !w.isDestroyed()) w.webContents.send('notch', msg);
  }

  function syncMusic(): void {
    const notchWin = c.reg.raw('notch');
    const need =
      (S(c).widgets || []).some((w) => w.type === 'music') || (S(c).settings.notch && notchWin);
    if (need)
      d.music.start((m) => {
        for (const [id, win] of c.wins) {
          const w = d.find(id);
          if (w && w.type === 'music' && !win.isDestroyed()) win.webContents.send('music', m);
        }
        const nw = c.reg.raw('notch');
        if (nw && !nw.isDestroyed()) nw.webContents.send('music', m);
      });
    else d.music.stop();
  }

  /**
   * 4.9.23: no canto o entalho fica escondido; acorda encostando no "L" do cantinho por 0,32 s. Feito aqui porque o
   * Windows nem sempre entrega o movimento à janela transparente com outra embaixo.
   */
  function cornerWake(win: Electron.BrowserWindow, cp: { x: number; y: number }): void {
    const cor = S(c).settings.notchCfg.corner;
    if ((cor !== 'left' && cor !== 'right') || d.fsHidden?.()) return;
    const db = notchDisplay().bounds;
    const L = 70;
    const atSide = cor === 'left' ? cp.x <= db.x + 3 : cp.x >= db.x + db.width - 4;
    const atTop =
      cp.y <= db.y + 2 && (cor === 'left' ? cp.x <= db.x + L : cp.x >= db.x + db.width - L);
    if (!((atSide && cp.y <= db.y + L) || atTop)) {
      cornerHot = false;
      cornerSince = 0;
    } else if (!cornerHot) {
      if (!cornerSince) cornerSince = Date.now();
      else if (Date.now() - cornerSince >= 320) {
        cornerHot = true;
        win.webContents.send('notch', { cornerWake: true });
      }
    }
  }

  /** 4.9.25: depois de tela cheia longa a janela transparente volta travada: joga fora e cria outra. */
  function recreate(): void {
    const old = c.reg.raw('notch');
    if (!old || old.isDestroyed()) return;
    c.reg.set('notch', null);
    old.removeAllListeners('closed');
    c.clearInterval(eyeTimer);
    old.destroy();
    shelfHot = false;
    cornerHot = false;
    cornerSince = 0;
    awaySince = 0;
    lastEye = '';
    syncNotch();
  }

  function syncNotch(): void {
    if (c.captureMode) return;
    const cur = c.reg.raw('notch');
    if (cur && !cur.isDestroyed() && !drag.t) {
      const [x, y] = cur.getPosition() as [number, number];
      const ny = notchY();
      if (x !== notchX() || y !== ny) cur.setPosition(notchX(), ny);
    }
    if (S(c).settings.notch && !cur) {
      const win = new c.el.BrowserWindow({
        x: notchX(),
        y: notchY(),
        width: NOTCH_W,
        height: NOTCH_H,
        frame: false,
        transparent: true,
        resizable: false,
        movable: false,
        skipTaskbar: true,
        hasShadow: false,
        show: false,
        alwaysOnTop: true,
        minimizable: false,
        maximizable: false,
        fullscreenable: false,
        backgroundColor: '#00000000',
        // 4.9.21: no Mac deixa a janela subir para a barra de menus (senão o macOS empurra para baixo dela)
        enableLargerThanScreen: c.isMac,
        title: 'Entalho',
        icon: c.icon,
        webPreferences: prefs(c.preload, { backgroundThrottling: false }),
      });
      c.reg.set('notch', win);
      win.setAlwaysOnTop(true, 'screen-saver');
      if (c.isMac) {
        try {
          win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
        } catch {
          // versões antigas do macOS não têm a opção
        }
      }
      win.setIgnoreMouseEvents(true, { forward: true });
      win.loadFile(c.page('notch.html'));
      // clique direito nas respostas: copiar texto, link ou imagem
      (
        win.webContents as unknown as {
          on?: (ev: string, fn: (_e: unknown, p: Electron.ContextMenuParams) => void) => void;
        }
      ).on?.('context-menu', (_e, p) => {
        const { Menu, clipboard, shell } = d;
        if (!Menu || !clipboard || !shell) return;
        const T: Electron.MenuItemConstructorOptions[] = [];
        const wc = win.webContents;
        if (p.selectionText && p.selectionText.trim()) T.push({ label: 'Copiar', role: 'copy' });
        if (p.linkURL)
          T.push(
            { label: 'Copiar link', click: () => clipboard.writeText(p.linkURL) },
            { label: 'Abrir link', click: () => void shell.openExternal(p.linkURL) },
          );
        if (p.mediaType === 'image' && p.srcURL)
          T.push(
            { label: 'Copiar imagem', click: () => wc.copyImageAt(p.x, p.y) },
            { label: 'Copiar endereço da imagem', click: () => clipboard.writeText(p.srcURL) },
          );
        if (p.isEditable)
          T.push(
            { label: 'Colar', role: 'paste' },
            { label: 'Recortar', role: 'cut' },
            { label: 'Selecionar tudo', role: 'selectAll' },
          );
        if (T.length) Menu.buildFromTemplate(T).popup({ window: win });
      });
      win.once('ready-to-show', () => {
        win.showInactive();
        // 4.9.21/4.9.22: no Mac o entalho fica NA barra de menus (ou abaixo dela conforme offsetY)
        if (c.isMac) {
          const ny = notchY();
          win.setBounds({ x: notchX(), y: ny, width: NOTCH_W, height: NOTCH_H });
          c.setTimeout(() => {
            if (!win.isDestroyed() && win.getBounds().y !== ny) win.setPosition(notchX(), ny);
          }, 300);
        }
        sendHwNotch();
      });
      win.on('closed', () => {
        c.reg.set('notch', null);
        c.clearInterval(eyeTimer);
      });
      // olhos do mascote seguem o mouse
      eyeTimer = c.setInterval(() => {
        const nw = c.reg.raw('notch');
        if (!nw || nw.isDestroyed()) return;
        const cp = c.el.screen.getCursorScreenPoint();
        const nb = nw.getBounds();
        const dx = cp.x - (nb.x + nb.width / 2),
          dy = cp.y - (nb.y + 18);
        // 4.9.21: arrastando um arquivo/imagem até o entalho, a janela passa a aceitar o mouse para receber o
        // "soltar" (com o mouse ignorado o Windows/Mac não entregam o arquivo para ela)
        if (!drag.t && nb.width === NOTCH_W) {
          let down: boolean;
          try {
            down = c.isMac ? !!d.mouseDown?.() : c.desk.isDown(0x01);
          } catch {
            down = false; // sem acesso ao mouse agora
          }
          const near = Math.abs(dx) < 230 && cp.y >= nb.y && cp.y < nb.y + 80;
          if (down && near && !shelfHot) {
            shelfHot = true;
            nw.setIgnoreMouseEvents(false);
            nw.webContents.send('notch', { shelfHot: true });
          } else if (shelfHot && !down) {
            shelfHot = false;
            nw.webContents.send('notch', { shelfHot: false });
          }
        }
        // 4.9.25: o "mouse saiu" da página às vezes se perde: 0,6 s fora da janela avisa o entalho para fechar
        const out =
          cp.x < nb.x || cp.x >= nb.x + nb.width || cp.y < nb.y || cp.y >= nb.y + nb.height;
        if (!out) awaySince = 0;
        else if (!awaySince) awaySince = Date.now();
        else if (awaySince > 0 && Date.now() - awaySince > 600) {
          awaySince = -1;
          nw.webContents.send('notch', { away: true });
        }
        cornerWake(nw, cp);
        const key = `${Math.round(dx / 8)},${Math.round(dy / 8)}`;
        if (key === lastEye) return;
        lastEye = key;
        nw.webContents.send('notch', { eye: { dx, dy } });
      }, 40);
      syncMusic();
    } else if (!S(c).settings.notch && cur) {
      cur.close();
      c.reg.set('notch', null);
      syncMusic();
    }
  }

  return { notchDisplay, notchX, notchY, hwNotchInfo, notch, syncNotch, recreate, syncMusic, drag };
}
export type NotchWindow = ReturnType<typeof createNotchWindow>;

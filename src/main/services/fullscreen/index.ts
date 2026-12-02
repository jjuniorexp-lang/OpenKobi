/**
 * Entalho e tela cheia (conversão de main.js `pollFullscreen` e `autoGhost`, a cada 0,7 s): esconde o entalho
 * quando há um app em tela cheia no monitor dele e fica "fantasma" quando uma janela encostada no topo o cobre.
 */
export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
export interface DisplayLike {
  scaleFactor: number;
  bounds: { x: number; y: number; width: number; height: number };
}
export interface NotchWinLike {
  isDestroyed: () => boolean;
  hide: () => void;
  showInactive: () => void;
  setAlwaysOnTop?: (on: boolean, level: 'screen-saver') => void;
  webContents?: { invalidate?: () => void };
}

export interface FullscreenDeps {
  /** A janela do entalho (ou null se não está aberta). */
  notchWin: () => NotchWinLike | null;
  notchCfg: () => { hideFullscreen?: boolean; autoHide?: boolean };
  /** Identificadores (HWND) das janelas do próprio Kobi, para o Windows ignorá-las. */
  ownHwnds: () => unknown[];
  fullscreenRect: (own: unknown[]) => Rect | null | undefined;
  notchDisplay: () => DisplayLike;
  notch: (m: { autoGhost: boolean }) => void;
  /** 4.9.25: troca a janela do entalho por uma nova. */
  recreate?: () => void;
  now?: () => number;
}

export function createFullscreen(d: FullscreenDeps) {
  let fsHidden = false;
  let autoGhost = false;
  let fsSince = 0;

  function pollFullscreen(): void {
    const win = d.notchWin();
    if (!win || win.isDestroyed()) return;
    const cfg = d.notchCfg();
    const want = cfg.hideFullscreen,
      wantAuto = cfg.autoHide !== false;
    let full = false,
      covered = false;
    if (want || wantAuto) {
      const r = d.fullscreenRect(d.ownHwnds());
      if (r) {
        const disp = d.notchDisplay();
        const sf = disp.scaleFactor;
        const B = disp.bounds;
        if (want)
          full =
            r.left <= B.x * sf + 1 &&
            r.top <= B.y * sf + 1 &&
            r.right >= (B.x + B.width) * sf - 1 &&
            r.bottom >= (B.y + B.height) * sf - 1;
        // janela na frente encostada no topo, embaixo do entalho (ex.: abas do Chrome maximizado)
        const cx = (B.x + B.width / 2) * sf;
        covered =
          r.top <= B.y * sf + 12 &&
          r.left <= cx - 120 * sf &&
          r.right >= cx + 120 * sf &&
          r.bottom - r.top > 200 * sf;
      }
    }
    if (!wantAuto) covered = false;
    if (covered !== autoGhost) {
      autoGhost = covered;
      d.notch({ autoGhost: covered });
    }
    if (full !== fsHidden) {
      fsHidden = full;
      const t = (d.now ?? Date.now)();
      if (full) {
        fsSince = t;
        win.hide();
      } else if (fsSince && t - fsSince > 15000 && d.recreate) {
        // saiu de jogo/tela cheia longa: a janela transparente costuma voltar sem animação e sem clique
        fsSince = 0;
        d.recreate();
      } else {
        fsSince = 0;
        win.showInactive();
        win.setAlwaysOnTop?.(true, 'screen-saver');
        win.webContents?.invalidate?.();
      }
    }
  }

  return {
    pollFullscreen,
    /** O entalho está escondido por tela cheia? */
    fsHidden: (): boolean => fsHidden,
    /** O entalho foi fechado/reaberto: esquece que estava escondido (main.js:687). */
    resetHidden: (): void => {
      fsHidden = false;
    },
  };
}
export type Fullscreen = ReturnType<typeof createFullscreen>;

/**
 * Electron falso para testar janelas: cada `BrowserWindow` registra as opções e todas as chamadas num log
 * comum; os eventos ficam guardados para o teste disparar. A tela tem monitores configuráveis.
 */
export type Log = unknown[][];

export interface FakeDisplay {
  id: number;
  bounds: { x: number; y: number; width: number; height: number };
  workArea: { x: number; y: number; width: number; height: number };
  scaleFactor: number;
}

export function fakeElectron(log: Log, displays: FakeDisplay[], cursor = { x: 100, y: 100 }) {
  const wins: FakeWin[] = [];
  class FakeWin {
    n: number;
    destroyed = false;
    minimized = false;
    focused = false;
    visible = false;
    pos: [number, number];
    bounds: { x: number; y: number; width: number; height: number };
    handlers: Record<string, ((...a: unknown[]) => void)[]> = {};
    webContents: {
      send: (...a: unknown[]) => void;
      id: number;
      on?: (ev: string, f: (...a: unknown[]) => void) => void;
    };
    [k: string]: unknown;
    constructor(public opts: Record<string, unknown>) {
      this.n = wins.length;
      wins.push(this);
      log.push(['new', this.n, JSON.parse(JSON.stringify(opts))]);
      this.pos = [Number(opts['x'] ?? 0), Number(opts['y'] ?? 0)];
      this.bounds = {
        x: this.pos[0],
        y: this.pos[1],
        width: Number(opts['width'] ?? 0),
        height: Number(opts['height'] ?? 0),
      };
      this.webContents = {
        id: this.n,
        send: (...a: unknown[]) =>
          void log.push(['send', this.n, ...JSON.parse(JSON.stringify(a))]),
        on: () => {},
      };
    }
    private L(name: string, ...a: unknown[]) {
      log.push([
        name,
        this.n,
        ...JSON.parse(JSON.stringify(a.map((x) => (typeof x === 'function' ? 'fn' : x)))),
      ]);
    }
    on(ev: string, f: (...a: unknown[]) => void) {
      (this.handlers[ev] ||= []).push(f);
      this.L('on', ev);
      return this;
    }
    once(ev: string, f: (...a: unknown[]) => void) {
      return this.on(ev, f);
    }
    emit(ev: string, ...a: unknown[]) {
      for (const f of this.handlers[ev] || []) f(...a);
    }
    loadFile(f: string, o?: unknown) {
      this.L('loadFile', f, o ?? null);
      return Promise.resolve();
    }
    isDestroyed() {
      return this.destroyed;
    }
    destroy() {
      this.L('destroy');
      this.destroyed = true;
      this.emit('closed');
    }
    close() {
      this.L('close');
      let prevented = false;
      this.emit('close', { preventDefault: () => (prevented = true) });
      if (prevented) return;
      this.destroyed = true;
      this.emit('closed');
    }
    isMinimized() {
      return this.minimized;
    }
    isFocused() {
      return this.focused;
    }
    isVisible() {
      return this.visible;
    }
    getPosition() {
      return this.pos;
    }
    setPosition(x: number, y: number) {
      this.L('setPosition', x, y);
      this.pos = [x, y];
    }
    getBounds() {
      return this.bounds;
    }
    setBounds(b: { x: number; y: number; width: number; height: number }) {
      this.L('setBounds', b);
      this.bounds = b;
    }
  }
  // todo o resto: só registra
  for (const m of [
    'show',
    'showInactive',
    'focus',
    'hide',
    'restore',
    'setMenu',
    'setAlwaysOnTop',
    'setVisibleOnAllWorkspaces',
    'setIgnoreMouseEvents',
    'setResizable',
    'moveTop',
    'flashFrame',
    'setFullScreen',
    'blur',
    'setTitleBarOverlay',
  ])
    (FakeWin.prototype as unknown as Record<string, unknown>)[m] = function (
      this: FakeWin,
      ...a: unknown[]
    ) {
      log.push([m, this.n, ...JSON.parse(JSON.stringify(a))]);
      if (m === 'show' || m === 'showInactive') this.visible = true;
      if (m === 'focus') this.focused = true;
    };
  const prim = displays[0] as FakeDisplay;
  const screen = {
    getPrimaryDisplay: () => prim,
    getAllDisplays: () => displays,
    getCursorScreenPoint: () => cursor,
    getDisplayNearestPoint: (p: { x: number; y: number }) =>
      displays.find(
        (d) =>
          p.x >= d.bounds.x &&
          p.x < d.bounds.x + d.bounds.width &&
          p.y >= d.bounds.y &&
          p.y < d.bounds.y + d.bounds.height,
      ) || prim,
    dipToScreenRect: (_w: null, r: unknown) => r,
    on: () => {},
  };
  const app = {
    quit: () => void log.push(['app.quit']),
    relaunch: () => void log.push(['app.relaunch']),
    exit: (c?: number) => void log.push(['app.exit', c]),
  };
  return { BrowserWindow: FakeWin, screen, app, wins, cursor };
}
export type FakeElectron = ReturnType<typeof fakeElectron>;

/** Timers manuais: o teste decide quando disparam. */
export function manualTimers(log?: Log) {
  let id = 0;
  const pend = new Map<number, { fn: () => void; ms: number; every: boolean }>();
  return {
    setTimeout: (fn: () => void, ms: number) => {
      pend.set(++id, { fn, ms, every: false });
      log?.push(['setTimeout', ms]);
      return id;
    },
    setInterval: (fn: () => void, ms: number) => {
      pend.set(++id, { fn, ms, every: true });
      log?.push(['setInterval', ms]);
      return id;
    },
    clear: (h: unknown) => void pend.delete(h as number),
    /** Dispara uma vez todos os pendentes (os de intervalo continuam). */
    run(onlyEvery?: boolean) {
      for (const [k, t] of [...pend]) {
        if (onlyEvery !== undefined && t.every !== onlyEvery) continue;
        if (!t.every) pend.delete(k);
        t.fn();
      }
    },
    size: () => pend.size,
  };
}

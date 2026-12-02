/**
 * Prende janelas à camada da área de trabalho e fala com o `user32.dll` por `koffi` (conversão de
 * desktop.js). Abaixo de todos os apps, visíveis no "Mostrar área de trabalho". Só funciona no Windows:
 * fora dele `available()` é falso e as funções não fazem nada (como no original).
 */
import type { BrowserWindow } from 'electron';
import { createRequire } from 'node:module';

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
export interface Koffi {
  load(lib: string): { func(signature: string): (...args: never[]) => unknown };
  proto(signature: string): unknown;
  struct(name: string, def: Record<string, string>): unknown;
  register(cb: (hwnd: number) => boolean, type: unknown): unknown;
  unregister(cb: unknown): void;
  pointer(t: unknown): unknown;
}
/** As chamadas do user32 que o Kobi usa. Handles (`intptr`) viram `number`. */
export interface User32 {
  koffi: Koffi;
  EnumProc: unknown;
  GetForegroundWindow(): number;
  GetWindowRect(h: number, rect: Partial<Rect>): boolean;
  GetClassNameW(h: number, buf: Uint16Array, max: number): number;
  FindWindowW(cls: string, name: string | null): number;
  FindWindowExW(parent: number, after: number, cls: string | null, name: string | null): number;
  EnumWindows(cb: unknown, lparam: number): boolean;
  SetWindowLongPtrW(h: number, idx: number, val: number): number;
  SetWindowPos(
    h: number,
    after: number,
    x: number,
    y: number,
    cx: number,
    cy: number,
    flags: number,
  ): boolean;
  IsWindow(h: number): boolean;
  keybd_event(vk: number, scan: number, flags: number, extra: number): void;
  GetAsyncKeyState(vk: number): number;
  SetCursorPos(x: number, y: number): boolean;
  ShowCursor(show: boolean): number;
  ShowWindow(h: number, cmd: number): boolean;
  /** 4.9.21: rotinas (trazer janela para a frente). */
  SetForegroundWindow(h: number): boolean;
  IsIconic(h: number): boolean;
  GetWindowTextW(h: number, buf: Uint16Array, max: number): number;
  IsWindowVisible(h: number): boolean;
  SendMessageTimeoutW(
    h: number,
    msg: number,
    w: number,
    l: number,
    flags: number,
    timeout: number,
    res: number[],
  ): number;
}

export interface ForegroundInfo {
  h: number;
  cls: string;
  r: Partial<Rect>;
}

/** Carrega o koffi e as funções do user32. `null` se não der (fora do Windows, ou koffi ausente). */
export function loadUser32(koffi?: Koffi): User32 | null {
  try {
    const k = koffi ?? (createRequire(import.meta.url ?? __filename)('koffi') as Koffi);
    const u = k.load('user32.dll');
    const f = <T>(sig: string): T => u.func(sig) as unknown as T;
    const EnumProc = k.proto('bool __stdcall EnumProc(intptr hwnd, intptr lparam)');
    k.struct('RECT', { left: 'long', top: 'long', right: 'long', bottom: 'long' });
    return {
      koffi: k,
      EnumProc,
      GetForegroundWindow: f('intptr __stdcall GetForegroundWindow()'),
      GetWindowRect: f('bool __stdcall GetWindowRect(intptr hwnd, _Out_ RECT *rect)'),
      GetClassNameW: f('int __stdcall GetClassNameW(intptr hwnd, _Out_ uint16_t *buf, int max)'),
      FindWindowW: f('intptr __stdcall FindWindowW(str16 cls, str16 name)'),
      FindWindowExW: f(
        'intptr __stdcall FindWindowExW(intptr parent, intptr after, str16 cls, str16 name)',
      ),
      EnumWindows: f('bool __stdcall EnumWindows(EnumProc *cb, intptr lparam)'),
      SetWindowLongPtrW: f('intptr __stdcall SetWindowLongPtrW(intptr hwnd, int idx, intptr val)'),
      SetWindowPos: f(
        'bool __stdcall SetWindowPos(intptr hwnd, intptr after, int x, int y, int cx, int cy, uint flags)',
      ),
      IsWindow: f('bool __stdcall IsWindow(intptr hwnd)'),
      keybd_event: f(
        'void __stdcall keybd_event(uint8 vk, uint8 scan, uint32 flags, uintptr extra)',
      ),
      GetAsyncKeyState: f('int16 __stdcall GetAsyncKeyState(int vk)'),
      SetCursorPos: f('bool __stdcall SetCursorPos(int x, int y)'),
      ShowCursor: f('int __stdcall ShowCursor(bool show)'),
      ShowWindow: f('bool __stdcall ShowWindow(intptr hwnd, int cmd)'),
      SetForegroundWindow: f('bool __stdcall SetForegroundWindow(intptr hwnd)'),
      IsIconic: f('bool __stdcall IsIconic(intptr hwnd)'),
      GetWindowTextW: f('int __stdcall GetWindowTextW(intptr hwnd, _Out_ uint16_t *buf, int max)'),
      IsWindowVisible: f('bool __stdcall IsWindowVisible(intptr hwnd)'),
      SendMessageTimeoutW: f(
        'intptr __stdcall SendMessageTimeoutW(intptr hwnd, uint msg, uintptr w, intptr l, uint flags, uint timeout, _Out_ uintptr *res)',
      ),
    };
  } catch {
    // fora do Windows ou sem koffi: o desktop fica indisponível (igual ao original, que engole o erro)
    return null;
  }
}

const VK: Record<string, number> = { Alt: 0x12, Ctrl: 0x11, Shift: 0x10, Win: 0x5b };
const text = (buf: Uint16Array, n: number): string => String.fromCharCode(...buf.slice(0, n));

export function createDesktop(api: User32 | null) {
  let owner = 0;
  let lockT: ReturnType<typeof setInterval> | null = null;

  const hwndOf = (win: Pick<BrowserWindow, 'getNativeWindowHandle'>): number => {
    const b = win.getNativeWindowHandle();
    return b.length >= 8 ? Number(b.readBigUInt64LE(0)) : b.readUInt32LE(0);
  };

  function enumTop(visit: (hwnd: number) => boolean): void {
    if (!api) return;
    const cb = api.koffi.register(visit, api.koffi.pointer(api.EnumProc));
    try {
      api.EnumWindows(cb, 0);
    } finally {
      api.koffi.unregister(cb);
    }
  }

  function findDesktop(): number {
    if (!api) return 0;
    const progman = api.FindWindowW('Progman', null);
    if (!progman) return 0;
    try {
      api.SendMessageTimeoutW(progman, 0x052c, 0xd, 0x1, 0, 1000, [0]);
    } catch {
      // o truque do WorkerW falhou: segue com o Progman
    }
    if (api.FindWindowExW(progman, 0, 'SHELLDLL_DefView', null)) return progman;
    let found = 0;
    enumTop((hwnd) => {
      if (api.FindWindowExW(hwnd, 0, 'SHELLDLL_DefView', null)) {
        found = hwnd;
        return false;
      }
      return true;
    });
    return found || progman;
  }
  function ensureOwner(): number {
    if (!api) return 0;
    if (!owner || !api.IsWindow(owner)) owner = findDesktop();
    return owner;
  }

  type Win = Pick<BrowserWindow, 'getNativeWindowHandle' | 'isDestroyed'>;
  return {
    available: (): boolean => !!api,
    hwndOf,
    pin(win: Win): boolean {
      if (!api || !win || win.isDestroyed()) return false;
      const o = ensureOwner();
      if (!o) return false;
      const h = hwndOf(win);
      api.SetWindowLongPtrW(h, -8, o); // GWLP_HWNDPARENT = dono
      api.SetWindowPos(h, 1, 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010); // HWND_BOTTOM, NOSIZE|NOMOVE|NOACTIVATE
      return true;
    },
    unpin(win: Win): void {
      if (!api || !win || win.isDestroyed()) return;
      api.SetWindowLongPtrW(hwndOf(win), -8, 0);
    },
    sendToBack(win: Win): void {
      if (!api || !win || win.isDestroyed()) return;
      api.SetWindowPos(hwndOf(win), 1, 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010);
    },
    /** Tecla virtual (volume/mídia): pressiona e solta, com a marca de tecla estendida. */
    tapKey(vk: number): void {
      if (!api) return;
      api.keybd_event(vk, 0, 1, 0);
      api.keybd_event(vk, 0, 1 | 2, 0);
    },
    /** Tecla comum (Enter, Tab…): pressiona e solta. */
    pressKey(vk: number): void {
      if (!api) return;
      api.keybd_event(vk, 0, 0, 0);
      api.keybd_event(vk, 0, 2, 0);
    },
    foregroundTitle(): string {
      if (!api) return '';
      try {
        const h = api.GetForegroundWindow();
        if (!h) return '';
        const b = new Uint16Array(300);
        return text(b, api.GetWindowTextW(h, b, 300));
      } catch {
        return '';
      }
    },
    /** Combinação (ex.: Win+H): aperta todas e solta na ordem inversa. */
    combo(vks: number[]): void {
      if (!api) return;
      for (const v of vks) api.keybd_event(v, 0, v === 0x5b ? 1 : 0, 0);
      for (const v of [...vks].reverse()) api.keybd_event(v, 0, (v === 0x5b ? 1 : 0) | 2, 0);
    },
    isDown(name: string | number): boolean {
      if (!api) return false;
      const vk = typeof name === 'number' ? name : VK[name] || 0x12;
      return (api.GetAsyncKeyState(vk) & 0x8000) !== 0;
    },
    /** App em tela cheia na frente (jogos, vídeos), em pixels físicos. */
    fullscreenRect(ownHwnds: number[]): Partial<Rect> | null {
      if (!api) return null;
      try {
        const h = api.GetForegroundWindow();
        if (!h || ownHwnds.includes(h)) return null;
        const buf = new Uint16Array(64);
        const cls = text(buf, api.GetClassNameW(h, buf, 64));
        if (/^(Progman|WorkerW|Shell_TrayWnd|Windows\.UI\.Core\.CoreWindow)$/.test(cls))
          return null;
        const r: Partial<Rect> = {};
        api.GetWindowRect(h, r);
        return r;
      } catch {
        return null;
      }
    },
    /** Prende o ponteiro num ponto por um tempo (brincadeira do monstrinho). */
    lockCursor(x: number, y: number, ms: number): void {
      if (!api) return;
      if (lockT) clearInterval(lockT);
      const until = Date.now() + ms;
      lockT = setInterval(() => {
        try {
          api.SetCursorPos(x, y);
        } catch {
          // o cursor não pôde ser movido neste instante
        }
        if (Date.now() > until && lockT) {
          clearInterval(lockT);
          lockT = null;
        }
      }, 10);
    },
    unlockCursor(): void {
      if (lockT) clearInterval(lockT);
      lockT = null;
    },
    foreground(): ForegroundInfo | null {
      if (!api) return null;
      try {
        const h = api.GetForegroundWindow();
        if (!h) return null;
        const buf = new Uint16Array(64);
        const cls = text(buf, api.GetClassNameW(h, buf, 64));
        const r: Partial<Rect> = {};
        api.GetWindowRect(h, r);
        return { h, cls, r };
      } catch {
        return null;
      }
    },
    /** Janelas visíveis com título (para achar a janela nova do navegador). */
    topWindows(): { h: number; title: string }[] {
      if (!api) return [];
      const out: { h: number; title: string }[] = [];
      enumTop((hwnd) => {
        try {
          if (api.IsWindowVisible(hwnd)) {
            const b = new Uint16Array(300);
            const n = api.GetWindowTextW(hwnd, b, 300);
            if (n > 0) out.push({ h: hwnd, title: text(b, n) });
          }
        } catch {
          // janela sumiu durante a enumeração
        }
        return true;
      });
      return out;
    },
    /** Leva uma janela para outro monitor e maximiza (rect em pixels físicos). */
    moveWindow(
      h: number,
      rect: { x: number; y: number; width: number; height: number },
      maximize = true,
    ): boolean {
      if (!api || !h) return false;
      try {
        api.ShowWindow(h, 9);
        api.SetWindowPos(h, 0, rect.x, rect.y, rect.width, rect.height, 0x0004 | 0x0040);
        if (maximize) api.ShowWindow(h, 3);
        return true;
      } catch {
        return false;
      }
    },
    /** 4.9.21 (rotinas): minimiza uma janela. */
    minimize(h: number): boolean {
      if (!api || !h) return false;
      try {
        return api.ShowWindow(h, 6);
      } catch {
        return false; // janela que sumiu no meio
      }
    },
    /** 4.9.21 (rotinas): traz uma janela para a frente (restaura se estiver minimizada). */
    focusWin(h: number): boolean {
      if (!api || !h) return false;
      try {
        if (api.IsIconic(h)) api.ShowWindow(h, 9);
        else api.ShowWindow(h, 5);
        // Alt solto (o tapKey do original): o Windows deixa trocar o foco
        api.keybd_event(0x12, 0, 1, 0);
        api.keybd_event(0x12, 0, 1 | 2, 0);
        return api.SetForegroundWindow(h);
      } catch {
        return false; // janela que sumiu no meio
      }
    },
    reset(): void {
      owner = 0;
    },
  };
}
export type Desktop = ReturnType<typeof createDesktop>;

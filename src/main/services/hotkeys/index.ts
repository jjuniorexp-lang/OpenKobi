/**
 * Teclas do Kobi (conversão de main.js: `registerKobiKeys`, `vkOf`, `watchRelease`, `hold:mouse`, `pollMods`,
 * `registerFrontKey`, `hotkey:set`): atalhos globais de abrir o entalho e de falar (com "segurar para falar"),
 * a tecla que traz os widgets à frente e a tecla modificadora que avisa os widgets.
 */
export interface HotkeySettings {
  openKey?: string;
  talkKey?: string;
  talkMode?: string;
  modKey?: string;
  notch?: boolean;
  frontKey?: string;
}

export interface HotkeysDeps {
  globalShortcut: {
    register: (acc: string, fn: () => void) => boolean;
    unregister: (acc: string) => void;
  };
  /** `desk`: `isDown` aceita nome de tecla ("Alt") ou código virtual. */
  desk: { available: () => boolean; isDown: (k: string | number) => boolean };
  /** 4.9.21: os botões laterais do mouse (Mouse4/Mouse5) como atalho só existem no Windows. */
  isWin?: boolean;
  /** 4.9.21: no Mac, teclas e botão do mouse pelo CoreGraphics (`platform/mac`). */
  mac?: {
    IS_MAC: boolean;
    holdable: () => boolean;
    keysDown: (acc: unknown) => boolean;
    mouseDown: () => boolean;
  };
  settings: () => HotkeySettings;
  /** `apply("settings", { notch: true })`. */
  turnNotchOn: () => void;
  notch: (m: Record<string, unknown>) => void;
  /** Traz os widgets à frente (main.js `bringFront`). */
  bringFront: () => void;
  /** Há alguma janela de widget aberta? */
  hasWidgets: () => boolean;
  /** Manda `{ down }` às janelas de widget. */
  sendMods: (down: boolean) => void;
  /** `store.setFrontKey(acc)`. */
  saveFrontKey: (acc: string) => void;
  now?: () => number;
  setTimeout?: (fn: () => void, ms: number) => unknown;
  setInterval?: (fn: () => void, ms: number) => unknown;
  clearInterval?: (h: unknown) => void;
}

const K: Record<string, number> = {
  ctrl: 0x11,
  control: 0x11,
  commandorcontrol: 0x11,
  cmdorctrl: 0x11,
  alt: 0x12,
  option: 0x12,
  shift: 0x10,
  super: 0x5b,
  meta: 0x5b,
  win: 0x5b,
  space: 0x20,
  enter: 0x0d,
  return: 0x0d,
  tab: 0x09,
  backspace: 0x08,
  insert: 0x2d,
  delete: 0x2e,
  home: 0x24,
  end: 0x23,
  pageup: 0x21,
  pagedown: 0x22,
  up: 0x26,
  down: 0x28,
  left: 0x25,
  right: 0x27,
  plus: 0xbb,
  '`': 0xc0,
  mouse4: 0x05, // 4.9.21: botões laterais do mouse
  mouse5: 0x06,
};

/** Nome de tecla do Electron ("Ctrl", "F5", "A") → código virtual do Windows; 0 se desconhecida. */
export function vkOf(k: string): number {
  const l = k.toLowerCase();
  const v = Object.prototype.hasOwnProperty.call(K, l) ? K[l] : undefined;
  if (v) return v;
  if (/^f([1-9]|1[0-9]|2[0-4])$/.test(l)) return 0x6f + Number(l.slice(1));
  if (/^[a-z0-9]$/.test(l)) return l.toUpperCase().charCodeAt(0);
  return 0;
}

export function createHotkeys(d: HotkeysDeps) {
  const now = d.now ?? Date.now;
  const later = d.setTimeout ?? ((fn, ms) => setTimeout(fn, ms));
  const every = d.setInterval ?? ((fn, ms) => setInterval(fn, ms));
  const stopEvery = d.clearInterval ?? ((h) => clearInterval(h as ReturnType<typeof setInterval>));

  let kobiKeys: string[] = [];
  let frontKeyReg: string | null = null;
  let pttT: unknown = null; // "segurar para falar" em andamento
  // 4.9.21: botões laterais do mouse como atalho (o Windows não registra como atalho global; o Kobi olha o botão)
  let mouseKeys: Record<string, () => void> = {};
  let mouseKeyT: unknown = null;
  let modWas = false;

  /** "Segurar para falar": olha as teclas do atalho; ao soltar qualquer uma, manda ele responder. */
  function watchRelease(acc: unknown): void {
    const started = now();
    // Mac (4.9.21): lê as teclas pelo CoreGraphics. Só solta depois de ter visto a tecla apertada; se em 0,5 s
    // nunca viu (o macOS não deixou ler), desiste e o Kobi fica ouvindo até você parar de falar (como antes)
    if (d.mac?.IS_MAC) {
      macWatch(() => d.mac?.keysDown(acc) ?? false, started);
      return;
    }
    const vks = String(acc).split('+').map(vkOf).filter(Boolean);
    if (!vks.length) return;
    stopEvery(pttT);
    pttT = every(() => {
      let down: boolean;
      try {
        down = vks.every((v) => d.desk.isDown(v));
      } catch {
        down = false; // sem acesso ao teclado: trata como solto
      }
      if (!down || now() - started > 60000) {
        stopEvery(pttT);
        pttT = null;
        d.notch({ talkRelease: true });
      }
    }, 40);
  }

  /** Mac: espera ver o botão/tecla apertado e responde quando soltar (desiste em 0,5 s se nunca viu). */
  function macWatch(down0: () => boolean, t0: number): void {
    let seen = false;
    stopEvery(pttT);
    pttT = every(() => {
      const down = down0();
      if (down) seen = true;
      if (!seen && now() - t0 > 500) {
        stopEvery(pttT);
        pttT = null;
        return;
      }
      if ((seen && !down) || now() - t0 > 60000) {
        stopEvery(pttT);
        pttT = null;
        d.notch({ talkRelease: true });
      }
    }, 40);
  }

  /** Segurar o 🎙️ com o mouse: quando o botão esquerdo é solto (em qualquer lugar da tela), ele responde. */
  function holdMouse(): void {
    // Mac (4.9.21): botão do mouse pelo CoreGraphics (soltar fora do entalho também conta)
    if (d.mac?.IS_MAC && d.mac.holdable()) {
      macWatch(() => d.mac?.mouseDown() ?? false, now());
      return;
    }
    if (!d.desk.available()) return;
    const t0 = now();
    stopEvery(pttT);
    pttT = every(() => {
      let down: boolean;
      try {
        down = d.desk.isDown(0x01);
      } catch {
        down = false; // sem acesso ao teclado: trata como solto
      }
      if (!down || now() - t0 > 60000) {
        stopEvery(pttT);
        pttT = null;
        d.notch({ talkRelease: true });
      }
    }, 40);
  }

  function registerKobiKeys(): void {
    for (const k of kobiKeys) {
      try {
        d.globalShortcut.unregister(k);
      } catch {
        // atalho que já não existe
      }
    }
    kobiKeys = [];
    const s = d.settings();
    mouseKeys = {};
    const reg = (acc: string | undefined, fn: () => void): void => {
      if (!acc) return;
      if (/^Mouse[45]$/.test(acc)) {
        if (d.isWin && d.desk.available()) mouseKeys[acc] = fn;
        return;
      }
      try {
        if (d.globalShortcut.register(acc, fn)) kobiKeys.push(acc);
      } catch {
        // atalho inválido ou de outro programa
      }
    };
    stopEvery(mouseKeyT);
    mouseKeyT = null;
    reg(s.openKey, () => {
      if (!d.settings().notch) d.turnNotchOn();
      later(() => d.notch({ open: true }), 300);
    });
    reg(s.talkKey, () => {
      const hold =
        d.settings().talkMode === 'hold' &&
        (d.desk.available() || (!!d.mac?.IS_MAC && d.mac.holdable()));
      if (hold && pttT) return; // segurando: o Windows repete o atalho, ignora
      const was = d.settings().notch;
      if (!was) d.turnNotchOn();
      later(() => d.notch(hold ? { talk: true, hold: true } : { talk: true }), was ? 0 : 300);
      if (hold) watchRelease(s.talkKey);
    });
    if (Object.keys(mouseKeys).length) {
      const was: Record<string, boolean> = {};
      mouseKeyT = every(() => {
        for (const acc of Object.keys(mouseKeys)) {
          let dn: boolean;
          try {
            dn = d.desk.isDown(acc === 'Mouse4' ? 0x05 : 0x06);
          } catch {
            dn = false; // sem acesso ao mouse agora
          }
          if (dn && !was[acc]) mouseKeys[acc]?.();
          was[acc] = dn;
        }
      }, 30);
    }
  }

  /** Atalho para trazer widgets à frente (configurável). */
  function registerFrontKey(acc: string | undefined): boolean {
    if (frontKeyReg) {
      try {
        d.globalShortcut.unregister(frontKeyReg);
      } catch {
        // atalho que já não existe
      }
      frontKeyReg = null;
    }
    if (!acc) return true;
    let ok: boolean;
    try {
      ok = d.globalShortcut.register(acc, d.bringFront);
    } catch {
      ok = false;
    }
    if (ok) frontKeyReg = acc;
    return ok;
  }

  /** `hotkey:set`: tenta o novo atalho; se não der, volta ao que estava salvo. */
  function setHotkey(acc: string | undefined): { ok: boolean } {
    const ok = registerFrontKey(acc || '');
    if (ok || !acc) {
      d.saveFrontKey(acc as string);
      return { ok: true };
    }
    registerFrontKey(d.settings().frontKey);
    return { ok: false };
  }

  /** Tecla modificadora segurada → avisa os widgets (para clique/arrastar/rodinha). */
  function pollMods(): void {
    if (!d.hasWidgets()) return; // só os widgets usam: sem widget aberto, não consulta o teclado
    const down = d.desk.isDown(d.settings().modKey || 'Alt');
    if (down === modWas) return;
    modWas = down;
    d.sendMods(down);
  }

  return { registerKobiKeys, registerFrontKey, setHotkey, watchRelease, holdMouse, pollMods };
}
export type Hotkeys = ReturnType<typeof createHotkeys>;

/**
 * Proteção com rosto (conversão de main.js `faceStatus`, `pinHash`, `showLock`, `unlockNow` e da lógica de
 * `faceIpc`): uma tela de bloqueio por monitor, que pede o rosto (webcam) ou a senha numérica. Rosto e senha
 * ficam criptografados no PC (`secrets.bin`). É uma camada a mais: não substitui o login do Windows.
 */
import crypto from 'node:crypto';
import { getAppTheme } from '../../shared/themes';
import { S, type BW, type WinCtx } from './context';
import { prefs } from './registry';

export interface LockSecrets {
  face?: number[][];
  pin?: { salt: string; hash: string };
  [k: string]: unknown;
}

export interface LockDeps {
  secrets: { load: () => LockSecrets; save: () => void };
  notch: (m: Record<string, unknown>) => void;
  now?: () => number;
}

export const pinHash = (pin: unknown, salt: string): string =>
  crypto.scryptSync(String(pin), salt, 32).toString('hex');

export function createLock(c: WinCtx, d: LockDeps) {
  const now = d.now ?? Date.now;
  let lockWins: BW[] = [];
  let lockFails = 0;
  let lockUntil = 0;
  let lockReason = '';

  function faceStatus() {
    const s = d.secrets.load();
    const f = S(c).settings.faceLock || ({} as never);
    return {
      enrolled: (s.face || []).length,
      pin: !!s.pin,
      on: !!f.on,
      onBoot: f.onBoot !== false,
      onUnlock: !!f.onUnlock,
      locked: lockWins.length > 0,
    };
  }

  function showLock(reason?: string): void {
    if (lockWins.length) return;
    lockReason = reason || '';
    lockFails = 0;
    const prim = c.el.screen.getPrimaryDisplay();
    for (const disp of c.el.screen.getAllDisplays()) {
      const main = disp.id === prim.id;
      const w = new c.el.BrowserWindow({
        x: disp.bounds.x,
        y: disp.bounds.y,
        width: disp.bounds.width,
        height: disp.bounds.height,
        frame: false,
        resizable: false,
        movable: false,
        minimizable: false,
        maximizable: false,
        fullscreenable: true,
        skipTaskbar: true,
        alwaysOnTop: true,
        backgroundColor: getAppTheme(S(c)?.settings?.appTheme).bg,
        show: false,
        title: 'OpenKobi — proteção',
        webPreferences: prefs(c.preload, { backgroundThrottling: false }),
      });
      w.setAlwaysOnTop(true, 'screen-saver');
      w.setVisibleOnAllWorkspaces(true);
      w.on('close', (e) => {
        if (lockWins.includes(w) && !c.flags.quitting) e.preventDefault();
      }); // Alt+F4 não fecha
      w.loadFile(c.page('lock.html'), { query: { main: main ? '1' : '0', reason: lockReason } });
      w.once('ready-to-show', () => {
        w.setFullScreen(true);
        w.show();
        if (main) w.focus();
      });
      lockWins.push(w);
    }
    // mantém a tela de proteção na frente e com o teclado
    const keep = c.setInterval(() => {
      if (!lockWins.length) {
        c.clearInterval(keep);
        return;
      }
      const m = lockWins[0];
      if (m && !m.isDestroyed()) {
        m.setAlwaysOnTop(true, 'screen-saver');
        if (!m.isFocused() && !lockWins.some((x) => !x.isDestroyed() && x.isFocused())) m.focus();
      }
    }, 1500);
  }

  function unlockNow(): void {
    const ws = lockWins;
    lockWins = [];
    for (const w of ws) {
      try {
        if (!w.isDestroyed()) w.destroy();
      } catch {
        // a janela já foi fechada
      }
    }
    const name = S(c).settings.userName;
    d.notch({
      reply: {
        text: `Bem-vindo de volta${name ? ', ' + name : ''}! 👋`,
        mood: 'love',
        from: 'system',
      },
    });
  }

  /** O pedido veio de uma das telas de proteção? (só elas recebem os rostos e testam a senha). */
  const fromLock = (sender: unknown): boolean =>
    lockWins.some((w) => !w.isDestroyed() && w.webContents === sender);

  /** `face:save`: de 3 a 12 rostos de 128 números, arredondados. */
  function saveFaces(descs: unknown): boolean {
    const L = (Array.isArray(descs) ? descs : [])
      .filter((x): x is unknown[] => Array.isArray(x) && x.length === 128)
      .slice(0, 12)
      .map((x) => x.map((v) => Math.round(Number(v) * 1e5) / 1e5));
    if (L.length < 3) return false;
    d.secrets.load().face = L;
    d.secrets.save();
    return true;
  }

  function clearFaces(): void {
    const s = d.secrets.load();
    delete s.face;
    delete s.pin;
    d.secrets.save();
  }

  /** `pin:set`: 4 a 8 dígitos, guardada com scrypt e sal aleatório. */
  function setPin(pin0: unknown): boolean {
    const pin = String(pin0 || '');
    if (!/^\d{4,8}$/.test(pin)) return false;
    const salt = crypto.randomBytes(16).toString('hex');
    d.secrets.load().pin = { salt, hash: pinHash(pin, salt) };
    d.secrets.save();
    return true;
  }

  /** `lock:pin`: 5 erros seguidos bloqueiam por 30 s. */
  function tryPin(sender: unknown, pin: unknown): { ok: boolean; wait?: number; left?: number } {
    if (!fromLock(sender)) return { ok: false };
    const t = now();
    if (t < lockUntil) return { ok: false, wait: Math.ceil((lockUntil - t) / 1000) };
    const p = d.secrets.load().pin;
    if (!p) {
      unlockNow();
      return { ok: true };
    } // sem senha cadastrada: não prende ninguém
    const a = Buffer.from(pinHash(pin, p.salt), 'hex'),
      b = Buffer.from(p.hash, 'hex');
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      lockFails = 0;
      unlockNow();
      return { ok: true };
    }
    lockFails++;
    if (lockFails >= 5) {
      lockUntil = t + 30000;
      lockFails = 0;
      return { ok: false, wait: 30 };
    }
    return { ok: false, left: 5 - lockFails };
  }

  /** Ao desbloquear o Windows ou voltar da suspensão: pede o rosto se a pessoa ligou essa opção. */
  function onWake(): void {
    const f = S(c).settings.faceLock || ({} as never);
    const st = faceStatus();
    if (f.on && f.onUnlock && st.enrolled >= 3 && st.pin)
      c.setTimeout(() => showLock('desbloqueio'), 600);
  }

  return {
    faceStatus,
    showLock,
    unlockNow,
    fromLock,
    saveFaces,
    clearFaces,
    setPin,
    tryPin,
    onWake,
  };
}
export type Lock = ReturnType<typeof createLock>;

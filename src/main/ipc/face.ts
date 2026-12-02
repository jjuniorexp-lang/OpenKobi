/**
 * Handlers IPC da proteção com rosto (F10): cadastro de rostos e senha, ligar/desligar, e o que só a tela de
 * proteção pode pedir (rostos cadastrados, testar a senha, "rosto reconhecido"). Mesmo comportamento de
 * `faceIpc` do main.js. Também liga a proteção ao desbloquear o Windows ou voltar da suspensão.
 */
import type { Lock } from '../windows/lock';
import type { IpcRegistry } from './register';

export interface FaceIpcDeps {
  lock: Lock;
  secrets: { load: () => { face?: unknown[] } };
  apply: (t: string, p?: unknown) => void;
  powerMonitor: { on(ev: 'unlock-screen' | 'resume', fn: () => void): void };
}

export function registerFaceIpc(reg: IpcRegistry, d: FaceIpcDeps): void {
  const { lock } = d;
  reg.handle('face:status', () => lock.faceStatus());
  reg.handle('face:save', (_e, descs) => lock.saveFaces(descs));
  reg.handle('face:clear', () => {
    lock.clearFaces();
    d.apply('settings', { faceLock: { on: false } });
    return true;
  });
  reg.handle('pin:set', (_e, pin) => lock.setPin(pin));
  reg.handle('face:on', (_e, on) => {
    const st = lock.faceStatus();
    if (on && (st.enrolled < 3 || !st.pin)) return false;
    d.apply('settings', { faceLock: { on: !!on } });
    return true;
  });
  // só a tela de proteção recebe os rostos cadastrados
  reg.handle(
    'lock:faces',
    (e) => (lock.fromLock(e.sender) ? d.secrets.load().face || [] : []) as never,
  );
  reg.handle('lock:pin', (e, pin) => lock.tryPin(e.sender, pin) as never);
  reg.handle('lock:face-ok', (e) => {
    if (lock.fromLock(e.sender)) {
      lock.unlockNow();
      return true;
    }
    return false;
  });
  reg.handle('lock:show', (_e, why) => {
    const st = lock.faceStatus();
    if (st.enrolled < 3 || !st.pin) return false;
    lock.showLock((why as string) || 'teste');
    return true;
  });
  d.powerMonitor.on('unlock-screen', lock.onWake);
  d.powerMonitor.on('resume', lock.onWake);
}

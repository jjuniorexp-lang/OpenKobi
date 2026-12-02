import { createWinVolume } from './win/volume';
import { createDesktop, loadUser32 } from './win/desktop-koffi';
import { MAC, IS_MAC } from './mac/mac';
import { LINUX, IS_LINUX } from './linux/linux';
import { readMachineId } from './machine-id';
import type { Platform, SystemVolume } from './types';

export type { Platform, SystemVolume } from './types';

/**
 * Volume do Mac e do Linux (os comandos do próprio sistema; 4.9.21 `volume.js:122-128`): o original só tem
 * `get`/`set`/`app`; `warm` e `stop` existem para dar a mesma forma do Windows (§7.2 #20).
 */
export const nativeVolume = (n: Pick<typeof MAC, 'volGet' | 'volSet'>): SystemVolume => ({
  get: n.volGet,
  set: n.volSet,
  app: async () => -1,
  get last() {
    return -1;
  },
  warm: () => {},
  stop: () => {},
});

/** Escolhe a plataforma uma vez (D4; Linux: ADR 015). `desktop` carrega o koffi só no Windows. */
export function createPlatform(id: NodeJS.Platform = process.platform): Platform {
  const isMac = id === 'darwin';
  const isLinux = id === 'linux';
  return {
    id,
    isMac,
    isWin: id === 'win32',
    isLinux,
    machineId: (timeoutMs) => readMachineId({ platform: id, ...(timeoutMs ? { timeoutMs } : {}) }),
    volume: isMac ? nativeVolume(MAC) : isLinux ? nativeVolume(LINUX) : createWinVolume(),
    mac: MAC,
    linux: LINUX,
    native: isMac ? MAC : isLinux ? LINUX : null,
    desktop: createDesktop(id === 'win32' ? loadUser32() : null),
  };
}

/** Plataforma do processo, criada na primeira vez que alguém a pede. */
let current: Platform | undefined;
export const platform = (): Platform => (current ??= createPlatform());
export { IS_MAC, IS_LINUX };

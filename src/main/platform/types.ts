/**
 * Diferenças entre plataformas (AUDITORIA §7.7), num só lugar. `platform/index.ts` escolhe a
 * implementação uma vez. D4: o Mac é mantido sem teste manual.
 */
import type { LinuxApi } from './linux/linux';
import type { MacApi } from './mac/mac';
import type { Desktop } from './win/desktop-koffi';

export interface SystemVolume {
  get(): Promise<number>;
  set(p: unknown): Promise<number>;
  /** Volume só de um app (mixer do Windows). No Mac não existe controle por app: devolve -1. */
  app(name: string, set?: number): Promise<number>;
  readonly last: number;
  warm(): void;
  stop(): void;
}

export interface Platform {
  readonly id: NodeJS.Platform;
  readonly isMac: boolean;
  readonly isWin: boolean;
  readonly isLinux: boolean;
  /** Identificador cru deste computador (MachineGuid, IOPlatformUUID ou machine-id); `''` se não achar. */
  machineId(timeoutMs?: number): string;
  volume: SystemVolume;
  /** O módulo do macOS (existe em qualquer plataforma, como o `mac.js`; só funciona no Mac). */
  mac: MacApi;
  /** O módulo do Linux (4.9.21, ADR 015; só funciona no Linux). */
  linux: LinuxApi;
  /** Música e volume pelos comandos do sistema: o Mac ou o Linux; `null` no Windows (`NATIVE` da 4.9.21). */
  native: NativeApi | null;
  /** Janelas e teclado do Windows (`koffi`); `available()` é falso fora do Windows. */
  desktop: Desktop;
}

/** O que o Mac e o Linux oferecem igual (`NATIVE` em music.js e volume.js da 4.9.21). */
export type NativeApi = Pick<
  MacApi,
  'musicStart' | 'musicStop' | 'musicSend' | 'volGet' | 'volSet' | 'volStep' | 'muteToggle'
>;

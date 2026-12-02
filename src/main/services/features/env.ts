/** O que as ferramentas do features.js usam: o `C`, a plataforma e o estado do módulo (cartão, clipboard). */
import type { execFile as nodeExecFile, spawn as nodeSpawn } from 'node:child_process';
import type fs from 'node:fs';
import type { AiCtx, Args, Card } from '../ai/context';

export interface FeatState {
  /** Cartão visual da última resposta (clima, hora…): o ai.js pega com `takeCard()`. */
  card: Card | null;
  clips: string[];
  lastClip: string;
  lastFound: string[];
  macPowerT: unknown;
}

export interface FeatEnv {
  C: () => AiCtx;
  st: FeatState;
  isMac: boolean;
  mac: {
    power: (what: string) => unknown;
    quitApp: (n: string) => Promise<unknown> | unknown;
    emptyTrash: () => Promise<unknown> | unknown;
  };
  clipboard: { readText: () => string; writeText: (t: string) => void };
  shell: {
    openExternal: (u: string) => unknown;
    openPath: (p: string) => unknown;
    showItemInFolder: (p: string) => unknown;
  };
  /** `app.getApplicationNameForProtocol`. */
  appForProtocol: (p: string) => string;
  platform: string;
  spawn: typeof nodeSpawn;
  execFile: typeof nodeExecFile;
  fs: Pick<typeof fs, 'existsSync' | 'readdirSync' | 'statSync'>;
  homedir: () => string;
  fetchFn: typeof fetch;
  /** GET pelo módulo https do Node (alguns serviços recusam o fetch do Electron com 429). */
  httpsText: (url: string) => Promise<string>;
  randomBytes: (n: number) => Uint8Array;
  setTimeout: (fn: () => void, ms: number) => unknown;
  clearTimeout: (h: unknown) => void;
  wait: (ms: number) => Promise<void>;
}

export type FeatFn = (a: Args, x: FeatEnv) => Promise<unknown> | unknown;
export type FeatMap = Record<string, FeatFn>;

export const str = (v: unknown): string => String(v || '');

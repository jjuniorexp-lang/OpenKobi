/** Entalho: mensagem `notch` (main → renderer) e comando `notch:cmd` (AUDITORIA §3.5). */
import type { ChatResult } from './ai';

export interface NotchReply extends ChatResult {
  from?: string;
  rid?: string | number;
  /** 4.9.22: foto do assunto da resposta e de onde veio. */
  img?: string;
  imgFrom?: string;
  /** 4.9.22: a apresentação do J.A.R.V.I.S em partes (fala + cartão), tocada em sequência. */
  seq?: unknown[] | null;
  /** 4.9.22: fala mesmo com a voz desligada (rotina "Bom dia, J.A.R.V.I.S"). */
  forceTalk?: boolean;
}

/** Chaves reunidas de todas as chamadas `notch({...})` em main.js. Todas opcionais. */
export interface NotchMessage {
  voicePause?: boolean;
  thinking?: boolean;
  reply?: NotchReply;
  open?: unknown;
  view?: unknown;
  talkRelease?: unknown;
  download?: { label: string; done?: boolean };
  volShow?: { from: number; to: number };
  autoGhost?: unknown;
  musicCard?: unknown;
  clips?: unknown;
  memfx?: unknown;
  pcscanStart?: unknown;
  work?: unknown;
  phoneMic?: unknown;
  talk?: unknown;
  mood?: string;
  notif?: unknown;
  dragEnd?: unknown;
  /** 4.9.21 */
  hold?: boolean;
  volChanged?: unknown;
  rec?: Record<string, unknown>;
  micCheck?: boolean;
  shelfProg?: { step?: string; pct?: number; bytes?: number };
  shelfHot?: boolean;
  phoneWake?: boolean;
  phoneHeard?: string;
  imm?: boolean;
  /** 4.9.22: MacBook com entalho de câmera (contorna a câmera). */
  hwNotch?: { h: number } | false;
  /** Enviado direto (main.js:1163), sem passar por `notch()`. */
  eye?: { dx: number; dy: number };
}

export type PcAction = 'lock' | 'snip' | 'explorer' | 'calc' | 'desktop' | 'settings' | 'tasks';

/** Os 15 subcomandos de `notch:cmd` do 4.9.8 + `btn` da 4.9.21: [parâmetro, retorno]. */
export interface NotchCmdMap {
  mouse: [boolean, true];
  drag: [undefined, true];
  focus: [undefined, true];
  blur: [undefined, true];
  cursor: [{ lock?: boolean; ms?: number }, true];
  btn: [undefined, boolean | null];
  play: [boolean, { ox: number } | true];
  voice: [undefined, boolean];
  claude: [unknown, unknown];
  pcscan: [undefined, unknown];
  pcsample: [undefined, unknown];
  pcclean: [{ recycle?: boolean } | undefined, unknown];
  /** 4.9.22: `{ name, force }`; o texto simples (4.9.8) ainda vale. */
  pckill: [string | { name: string; force?: boolean }, { ok: boolean; still?: boolean }];
  pcopen: ['startup' | 'storage', true];
  sys: [undefined, { cpu: number; mem: number }];
  pc: [PcAction, true];
}

export type NotchCmd = keyof NotchCmdMap;

export const NOTCH_CMDS = [
  'mouse',
  'drag',
  'focus',
  'blur',
  'cursor',
  'play',
  'voice',
  'claude',
  'pcscan',
  'pcsample',
  'pcclean',
  'pckill',
  'pcopen',
  'sys',
  'pc',
] as const satisfies readonly NotchCmd[];

/** T20.16: fala pronta do J.A.R.V.I.S.: o texto e o MP3 já gravado. */
export interface Frase {
  t: string;
  audio: Uint8Array;
}

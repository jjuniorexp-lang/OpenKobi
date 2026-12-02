/**
 * O contexto que o main entrega à IA (`ai.init(ctx)`, o `C` do original: main.js:1953-2050) e o estado do
 * "pedido atual" (§7.2 #10). No original eram variáveis do módulo ai.js (`toolLog`, `cancelled`, `cardNow`,
 * `listNow`, `researchNow`); aqui ficam num objeto `Turn`, com a mesma semântica.
 */
import type { Frase } from '../../../shared/types/notch';
import type { Frases } from '../premium/frases';
import type { State } from '../../../shared/types/state';
import type { NowPlaying } from './prompt';

export type Args = Record<string, unknown>;

export interface SysInfo {
  cpu: number;
  mem: number;
  memUsed: number | string;
  memTotal: number | string;
  diskFree: number | string;
  battery?: string;
  uptime: string;
}
export interface WebResult {
  title: string;
  url: string;
  snippet?: string;
}
export interface PageText {
  url?: string;
  title?: string;
  text: string;
}
export interface MailItem {
  seen?: boolean;
  from: string;
  date?: string | number | null;
  subject: string;
  snippet: string;
}
export interface WorkInfo {
  icon: string;
  label: string;
  eta: number;
  at: number;
}

/** O `C` do original. Os membros opcionais são os que o original testa antes de usar. */
export interface AiCtx {
  getState: () => State;
  apply: (type: string, payload?: unknown) => unknown;
  getKey: (p: string) => string;
  music: { get: () => NowPlaying } & Record<string, unknown>;
  musicCmd: (c: string) => void;
  musicPlay: (q: string) => Promise<string>;
  musicResume?: () => Promise<string | null | undefined>;
  duckPaused?: () => boolean;
  duckKeepPaused: () => void;
  volAdjust: (o: { rel?: number; abs?: number | null; step?: number }) => Promise<number>;
  desk: {
    tapKey: (vk: number) => void;
    pressKey?: (vk: number) => void;
    foregroundTitle?: () => string;
  };
  showView?: (v: string) => void;
  openOnMonitor?: (url: string, mon: unknown) => Promise<string>;
  makePdf?: (title: string, html: string, open: boolean) => Promise<string | null | undefined>;
  pcScanOpen?: () => void;
  pcClean?: (o: { dryRun: boolean }) => Promise<{ bytes: number; files: number; skipped?: number }>;
  sysInfo: () => Promise<SysInfo>;
  bringFront: () => void;
  webSearch?: (q: string, n: number) => Promise<WebResult[]>;
  readPage?: (u: string) => Promise<PageText | null>;
  onWork?: (w: WorkInfo | null) => void;
  /** T20.16: frases prontas do J.A.R.V.I.S.; a saudação da rotina na hora e o "um instante, senhor". */
  frases?: Frases;
  preSay?: (list: Frase[]) => void;
  filler?: () => void;
  runClaude: (p: unknown) => { ok?: boolean; hidden?: boolean; missing?: boolean };
  memFx?: (o: { q: string; hits: string[] }) => void;
  /** T16.6: confirmação real na interface do PC para ferramentas destrutivas. */
  confirmAction?: (opts: { tool: string; title: string; detail: string }) => Promise<boolean>;
  // --- usados pelo features.js ---
  email?: {
    status: () => { connected?: boolean };
    list: (a: Args) => Promise<MailItem[]>;
    read: (n: unknown) => Promise<{ from: string; subject: string; text: string } | null | false>;
  };
  aiOn?: () => boolean;
  addXp?: (n: number) => void;
  musicDevices: () => Promise<
    | { ok: true; devices: { id: string; name: string; active?: boolean }[] }
    | { ok: false; error: string }
  >;
  musicTransfer: (id: string) => Promise<{ ok: boolean; error?: string }>;
  onClips?: (c: string[]) => void;
  /** 4.9.21: rotinas — organizar/minimizar/trazer janela, minimizar tudo (Win+M) e conectar VPN do Windows. */
  placeWindow?: (app: string, which: unknown, pos: string) => Promise<string>;
  minimizeAll?: () => string;
  vpnConnect?: (name: string) => Promise<string>;
  /** 4.9.22: o passo `briefing` da rotina que vai rodar (o volume do PC "no início" já vale na largada). */
  seqStart?: (step: unknown) => void;
  /** 4.9.21: grava a lista de rotinas (até 40), salva e transmite. */
  saveRoutines?: (list: unknown[]) => void;
  /** 4.9.21: tarefa no Chrome pela extensão "Kobi no Chrome" (sem ela, a ferramenta avisa que não está disponível). */
  browserTask?: (tarefa: string) => Promise<string>;
  [k: string]: unknown;
}

/** Cartão visual do entalho para a resposta atual (timer, status do PC). */
export type Card = Record<string, unknown>;
export interface Source {
  title: string;
  host: string;
  url?: string;
}

/** O "pedido atual": zerado a cada `chat`. */
export interface Turn {
  toolLog: { name: string; a: Args }[] | null;
  cancelled: boolean;
  cardNow: Card | null;
  listNow: string[];
  researchNow: Source[];
}
export const newTurn = (): Turn => ({
  toolLog: null,
  cancelled: false,
  cardNow: null,
  listNow: [],
  researchNow: [],
});

/**
 * Exige confirmação real da UI (T16.6), ignorando `confirmar: true` enviado pelo modelo/intent.
 * Sem `confirmAction` conectado, recusa por segurança.
 */
export async function confirmDestructive(
  C: Pick<AiCtx, 'confirmAction'>,
  opts: { tool: string; title: string; detail: string },
): Promise<boolean> {
  if (!C.confirmAction) return false;
  return !!(await C.confirmAction(opts));
}

/**
 * O que as ferramentas da IA usam além do `C`: plataforma (Mac/Windows), shell, arquivos, rede e o estado
 * do pedido atual. Cada categoria (`tools/*.ts`) exporta um mapa `nome → handler` com a lógica de
 * `runToolCore` (ai.js:864-1795).
 */
import type { execFile as nodeExecFile, spawn as nodeSpawn } from 'node:child_process';
import type fs from 'node:fs';
import type { ToolDef } from '../providers/types';
import type { SeqState } from './briefing';
import type { McpLike } from './registry';
import type { AiCtx, Args, Turn } from '../context';
import { parseDateInput } from '../../../../shared/util/time';

export interface MacTools {
  muteToggle: () => unknown;
  openApp: (q: string) => Promise<string | null | undefined> | string | null | undefined;
  lock: () => void;
}

export interface ToolEnv {
  /** O `C` atual (pode faltar antes do `init`). */
  C: () => AiCtx;
  turn: Turn;
  isMac: boolean;
  mac: MacTools;
  shell: { openExternal: (u: string) => unknown; openPath: (p: string) => unknown };
  /** `app.getPath(nome)`. */
  getPath: (name: string) => string;
  spawn: typeof nodeSpawn;
  execFile: typeof nodeExecFile;
  fs: Pick<
    typeof fs,
    | 'existsSync'
    | 'readdirSync'
    | 'readFileSync'
    | 'writeFileSync'
    | 'renameSync'
    | 'mkdirSync'
    | 'unlinkSync'
    | 'appendFileSync'
  >;
  env: Record<string, string | undefined>;
  homedir: () => string;
  fetchFn: typeof fetch;
  features: {
    TOOLS: ToolDef[];
    run: (name: string, a: Args) => Promise<unknown>;
    /** 4.9.22: o cartão visual da última resposta (a apresentação do J.A.R.V.I.S pega o do clima e o das notícias). */
    takeCard?: () => unknown;
  };
  /** 4.9.22: a apresentação em partes (`seq:*`) e os passos que rodam depois dela. */
  seq?: SeqState;
  /** 4.9.21: conexões MCP (T18.22). */
  mcp?: McpLike;
  perfOn: () => boolean;
  /** Espera (as rotinas esperam entre os passos; nos testes, sem esperar de verdade). */
  wait?: (ms: number) => Promise<void>;
  /** `runTool` completo (com os bloqueios e o aviso de "trabalhando"), para as rotinas. */
  runTool: (name: string, a: Args) => Promise<unknown>;
}

export type ToolFn = (a: Args, x: ToolEnv) => Promise<unknown> | unknown;
export type ToolMap = Record<string, ToolFn>;

/** `String(a.x || "")`. */
export const str = (v: unknown): string => String(v || '');
/** F16 #4: `AAAA-MM-DD` sem hora vira meia-noite local. */
export const ms = (v: unknown): number => parseDateInput(v).getTime();

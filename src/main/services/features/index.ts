/**
 * As funções extras do Kobi (conversão de features.js): 29 ferramentas da IA (mais as das integrações),
 * o histórico da área de transferência e o cartão visual da última resposta (`takeCard`).
 */
import { execFile as nodeExecFile, spawn as nodeSpawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import https from 'node:https';
import os from 'node:os';
import { levelOf } from '../../../shared/util/level';
import type { Args } from '../ai/context';
import type { ToolDef } from '../ai/providers/types';
import { calc } from './calc';
import { commsTools } from './comms';
import { FEATURE_TOOLS } from './defs';
import type { FeatEnv, FeatMap, FeatState } from './env';
import { funTools } from './fun';
import { infoTools } from './info';
import { systemTools, watchClipboard } from './system';

export interface IntegrationsLike {
  TOOLS: ToolDef[];
  run: (name: string, a: Args) => Promise<unknown> | unknown;
  simple: (t: string, raw: string) => unknown;
}

export type FeaturesDeps = Omit<
  FeatEnv,
  | 'st'
  | 'spawn'
  | 'execFile'
  | 'fs'
  | 'homedir'
  | 'fetchFn'
  | 'httpsText'
  | 'randomBytes'
  | 'setTimeout'
  | 'clearTimeout'
  | 'wait'
> &
  Partial<
    Pick<
      FeatEnv,
      | 'spawn'
      | 'execFile'
      | 'fs'
      | 'homedir'
      | 'fetchFn'
      | 'httpsText'
      | 'randomBytes'
      | 'setTimeout'
      | 'clearTimeout'
      | 'wait'
    >
  > & {
    integrations: IntegrationsLike;
    setInterval?: (fn: () => void, ms: number) => unknown;
  };

/** GET pelo módulo https do Node (features.js:120-144). */
export function httpsText(url: string): Promise<string> {
  return new Promise((res, rej) => {
    const req = https.get(
      url,
      { headers: { 'User-Agent': 'Mozilla/5.0', Accept: '*/*' }, timeout: 9000 },
      (r) => {
        if (r.statusCode !== 200) {
          r.resume();
          return rej(new Error('HTTP ' + r.statusCode));
        }
        let d = '';
        r.setEncoding('utf8');
        r.on('data', (c: string) => {
          d += c;
        });
        r.on('end', () => res(d));
      },
    );
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', rej);
  });
}

const HANDLERS: FeatMap = { ...infoTools, ...commsTools, ...systemTools, ...funTools };

export function createFeatures(deps: FeaturesDeps) {
  const st: FeatState = { card: null, clips: [], lastClip: '', lastFound: [], macPowerT: null };
  const x: FeatEnv = {
    spawn: nodeSpawn,
    execFile: nodeExecFile,
    fs,
    homedir: os.homedir,
    fetchFn: (...a: Parameters<typeof fetch>) => fetch(...a),
    httpsText,
    randomBytes,
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
    wait: (ms) => new Promise<void>((r) => setTimeout(r, ms)),
    ...deps,
    st,
  };
  const INT = deps.integrations;
  const TOOLS: ToolDef[] = [...FEATURE_TOOLS, ...INT.TOOLS];

  async function run(name: string, a0?: Args | null): Promise<unknown> {
    const a = a0 || {};
    const h = Object.prototype.hasOwnProperty.call(HANDLERS, name) ? HANDLERS[name] : undefined;
    if (h) return await h(a, x);
    if (INT.TOOLS.some((t) => t[0] === name)) return INT.run(name, a);
    return null;
  }

  return {
    TOOLS,
    run,
    /** Liga o histórico da área de transferência (o `init` do original). */
    start: (): void => watchClipboard(x, deps.setInterval ?? ((fn, ms) => setInterval(fn, ms))),
    takeCard: () => {
      const c = st.card;
      st.card = null;
      return c;
    },
    clips: () => st.clips,
    levelOf,
    calc,
    integrations: INT,
    /** O ambiente das ferramentas (o modo simples, na T8.7, usa o mesmo). */
    env: x,
  };
}
export type Features = ReturnType<typeof createFeatures>;

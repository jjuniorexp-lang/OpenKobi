/**
 * Aprende pedidos repetidos (ai.js:2510-2572): o que a IA resolveu com uma ação só vira atalho; a partir da
 * 2ª vez igual (`n >= 2`) o Kobi faz na hora, sem chamar a IA. Fica em `settings.cmdCache`.
 */
import { norm } from '../../../shared/util/text';
import type { Args } from './context';

export const CACHE_SAFE = new Set([
  'abrir',
  'youtube',
  'musica',
  'volume',
  'mostrar',
  'listar',
  'status_pc',
  'verificar_pc',
  'controle_pc',
  'rotina',
  'resumo_do_dia',
  'clima',
  'cotacao',
  'noticias',
]);
const FILL = new Set(
  'o a os as ai ae aí por favor pfv openkobi open kobi ei pra mim me um uma de do da no na pro agora la lá ta tá ok'.split(
    ' ',
  ),
);

export interface CmdEntry {
  tool: string;
  args: Args;
  n: number;
  at: number;
  said: string;
}

/** As palavras do pedido (sem enchimento), em ordem alfabética: "abre o spotify aí" = "spotify abre". */
export function cmdKey(text: unknown): string {
  const w = norm(text)
    .replace(/[^a-z0-9 ]/g, ' ')
    .split(/\s+/)
    .filter((x) => x && !FILL.has(x));
  return w.length >= 1 && w.length <= 8 ? [...new Set(w)].sort().join(' ') : '';
}

export interface CmdCacheDeps {
  cmdCache: () => Record<string, CmdEntry> | undefined;
  applySettings: (p: Record<string, unknown>) => void;
}

export function cmdGet(d: CmdCacheDeps, text: unknown): CmdEntry | null {
  const k = cmdKey(text);
  const c = k && (d.cmdCache() || {})[k];
  return c && c.n >= 2 ? c : null;
}

export function cmdPut(
  d: CmdCacheDeps,
  text: unknown,
  call: { name: string; a: Args } | null | undefined,
): void {
  const k = cmdKey(text);
  if (!k || !call || !CACHE_SAFE.has(call.name)) return;
  if (
    call.name === 'volume' &&
    call.a &&
    call.a['porcentagem'] != null &&
    !/\d/.test(text as string)
  )
    return; // não decora número inventado
  const all = d.cmdCache() || {};
  const old = all[k];
  const same = old && old.tool === call.name && JSON.stringify(old.args) === JSON.stringify(call.a);
  if (!old && Object.keys(all).length > 300) return;
  d.applySettings({
    cmdCache: {
      [k]: {
        tool: call.name,
        args: call.a,
        n: same ? old.n + 1 : 1,
        at: Date.now(),
        said: String(text).slice(0, 60),
      },
    },
  });
}

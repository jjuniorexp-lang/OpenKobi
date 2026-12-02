/**
 * O registro das ferramentas da IA (ai.js:370-426): as do ai.js (`defs.ts`) mais as do features.js, filtradas
 * pela permissão (`settings.ai.perms`) e pelo pedido (`relevantTools`), no formato de função da OpenAI/Ollama.
 */
import { norm } from '../../../../shared/util/text';
import type { ToolDef } from '../providers/types';
import { TOOLS } from './defs';

export { TOOLS };

/** Sempre enviadas; as outras só quando o pedido fala delas (prompt menor = resposta mais rápida). */
export const CORE_TOOLS = new Set([
  'musica',
  'volume',
  'youtube',
  'verificar_pc',
  'criar_timer',
  'cancelar_timer',
  'criar_lembrete',
  'criar_tarefa',
  'listar',
  'mostrar',
  'concluir_tarefa',
  'abrir',
  'controle_pc',
  'memorizar',
  'pesquisar_web',
  'resumo_do_dia',
  'habito',
]);

export function relevantTools(list: ToolDef[], text?: string): ToolDef[] {
  if (!text) return list;
  const t = ' ' + norm(text) + ' ';
  return list.filter(([name, desc]) => {
    if (CORE_TOOLS.has(name)) return true;
    const words = name.split('_').concat(
      norm(desc)
        .split(' ')
        .filter((w) => w.length >= 5)
        .slice(0, 12),
    );
    return words.some(
      (w) => w.length >= 4 && t.includes(' ' + w.slice(0, Math.max(4, w.length - 2))),
    );
  });
}

/** Todas as ferramentas: as do ai.js e depois as do features.js (`TOOLS.concat(features.TOOLS)`). */
export const allTools = (featureTools: ToolDef[]): ToolDef[] => TOOLS.concat(featureTools);

/** Uma ferramenta de conector MCP, como `services/mcp` entrega (`tools()`). */
export interface McpToolLike {
  name: string;
  description: string;
  schema: Record<string, unknown>;
  conn: unknown;
}
/** O que a IA usa das conexões MCP (4.9.21, `mcp.js`). */
export interface McpLike {
  tools: () => McpToolLike[];
  call: (name: string, a: Record<string, unknown>) => Promise<string>;
}
export const isMcp = (n: unknown): boolean => String(n).startsWith('mcp_');
/**
 * 4.9.21 (T18.22): as ferramentas MCP só chegam ao modelo com a permissão ligada de propósito. O original manda
 * sempre que `perms.mcp` não é `false` (e o padrão dele é ligado); aqui só com `true` (ADR 014).
 */
export const mcpOn = (perms: Record<string, unknown> | undefined): boolean =>
  !!perms && perms['mcp'] === true;

/** Ferramentas dos conectores MCP ligados; se forem muitas, manda só as do conector que o pedido cita (ai.js:9-28). */
export function mcpTools(mcp: McpLike | undefined, text?: string): McpToolLike[] {
  let L: McpToolLike[];
  try {
    L = mcp ? mcp.tools() : [];
  } catch {
    return []; // conexões ainda subindo
  }
  if (L.length <= 20 || !text) return L.slice(0, 40);
  const t = norm(text);
  const hit = L.filter(
    (x) =>
      t.includes(norm(x.conn).split(' ')[0] as string) ||
      String(norm(x.name).split('__')[1])
        .split('_')
        .some((w) => w.length >= 5 && t.includes(w.slice(0, w.length - 1))),
  );
  return (hit.length ? hit : L).slice(0, 25);
}

/** As ferramentas MCP que vão ao modelo: nenhuma sem a permissão; senão, as de `mcpTools`. */
export const mcpToolsFor = (
  perms: Record<string, unknown> | undefined,
  mcp: McpLike | undefined,
  text?: string,
): McpToolLike[] => (mcpOn(perms) ? mcpTools(mcp, text) : []);

export function toolSchemas(
  perms: Record<string, unknown>,
  text: string | undefined,
  featureTools: ToolDef[],
  mcp?: McpLike,
) {
  return relevantTools(
    allTools(featureTools).filter((t) => perms[t[3]] !== false),
    text,
  )
    .map(([name, description, props]) => ({
      type: 'function',
      function: {
        name,
        description,
        parameters: {
          type: 'object',
          properties: Object.fromEntries(Object.entries(props).map(([k, ty]) => [k, { type: ty }])),
          required: [],
        },
      },
    }))
    .concat(
      mcpToolsFor(perms, mcp, text).map((x) => ({
        type: 'function',
        function: {
          name: x.name,
          description: x.description,
          parameters: x.schema as never,
        },
      })),
    );
}

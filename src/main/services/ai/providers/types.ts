/** Tipos comuns aos provedores de IA (ai.js). */

/** Uma ferramenta no formato do original: `[nome, descrição, {campo: tipo}, permissão]`. */
export type ToolDef = [
  name: string,
  description: string,
  props: Record<string, string>,
  perm: string,
];

/** O que os provedores leem de `settings.ai`. */
export interface AiCfg {
  provider?: string;
  model?: string;
  cloudModel?: string;
  perms: Record<string, unknown>;
  temperature?: number;
  effort?: string;
  [k: string]: unknown;
}

/** Resposta de uma conversa (`chat*`). */
export interface ChatReply {
  text: string;
  mood: string;
  actions: string[];
  via?: string;
  error?: string;
  simple?: boolean;
  [k: string]: unknown;
}

/** Erro de API com `status` (o SDK e o `chatOpenAI` anexam). */
export const errInfo = (e: unknown): { msg: string; status: unknown } => {
  const o = e as { message?: string; status?: unknown } | null;
  return { msg: String(o?.message || e), status: o?.status };
};

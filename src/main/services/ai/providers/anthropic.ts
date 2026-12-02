/**
 * Claude pela API da Anthropic (conversão de ai.js:2778-2799 e 2843-2934), com o mesmo SDK
 * (`@anthropic-ai/sdk` 1.8.0) e as mesmas chamadas. O histórico do Claude vive aqui (`claudeHistory`).
 */
import { errInfo, type AiCfg, type ChatReply, type ToolDef } from './types';

interface Block {
  type: string;
  text?: string;
  id?: string;
  name?: string;
  input?: Record<string, unknown>;
}
interface Msg {
  role: string;
  content: unknown;
}
export interface AnthropicClient {
  messages: {
    create(req: Record<string, unknown>): Promise<{ content: Block[]; stop_reason?: string }>;
  };
  beta: {
    messages: {
      create(req: Record<string, unknown>): Promise<{ content: Block[]; stop_reason?: string }>;
    };
  };
}
export type AnthropicCtor = new (o: { apiKey: string }) => AnthropicClient;

/** Carrega o SDK como o original (`require` na hora da chamada). */
export const loadAnthropic = (): AnthropicCtor => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const A = require('@anthropic-ai/sdk') as { default?: AnthropicCtor } & AnthropicCtor;
  return A.default || A;
};

export interface ClaudeDeps {
  getKey: (p: string) => string;
  /** `TOOLS.concat(features.TOOLS)`. */
  allTools: () => ToolDef[];
  /** 4.9.21: ferramentas MCP para o pedido (já filtradas pela permissão), no formato do `mcp.tools()`. */
  mcpTools?: (
    perms: Record<string, unknown>,
    text: string,
  ) => { name: string; description: string; schema: Record<string, unknown> }[];
  systemPrompt: () => string;
  runTool: (name: string, a: Record<string, unknown>) => Promise<unknown>;
  splitMood: (t: string) => { mood: string; text: string };
  anthropic?: () => AnthropicCtor;
}

const textOf = (content: Block[]): string =>
  content
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('\n');

export function createClaude(deps: ClaudeDeps) {
  const sdk = deps.anthropic ?? loadAnthropic;
  let claudeHistory: Msg[] = [];

  /** Pergunta única da tela do Cérebro (sem histórico nem ferramentas). */
  async function testClaude(key: string, model: string | undefined, sys: string, text: string) {
    const Anthropic = sdk();
    const client = new Anthropic({ apiKey: key });
    const m = model || 'claude-opus-5-5';
    const r = await client.messages.create({
      model: m,
      max_tokens: 1024,
      system: sys,
      messages: [{ role: 'user', content: text }],
      output_config: { effort: 'low' },
    });
    return { model: m, text: textOf(r.content).trim() || '(resposta vazia)' };
  }

  async function chatClaude(userText: string, ai: AiCfg, actions: string[]): Promise<ChatReply> {
    const Anthropic = sdk();
    const client = new Anthropic({ apiKey: deps.getKey('claude') });
    const model = ai.cloudModel || 'claude-opus-5-5';
    const tools = deps
      .allTools()
      .filter((t) => ai.perms[t[3]] !== false)
      .map(([name, description, props]) => ({
        name,
        description,
        input_schema: {
          type: 'object',
          properties: Object.fromEntries(Object.entries(props).map(([k, ty]) => [k, { type: ty }])),
        },
      }))
      .concat(
        (deps.mcpTools?.(ai.perms as Record<string, unknown>, userText) ?? []).map((x) => ({
          name: x.name,
          description: x.description,
          input_schema: x.schema as never,
        })),
      );
    // F16 #35: preserva janela recente começando em turno simples de usuário, e clona antes de passar ao SDK
    if (claudeHistory.length > 30) {
      claudeHistory = claudeHistory.slice(-20);
      while (
        claudeHistory[0] &&
        (claudeHistory[0].role !== 'user' || Array.isArray(claudeHistory[0].content))
      ) {
        claudeHistory.shift();
      }
    }
    // 4.9.22: a conversa sempre termina "fechada": se algo falhar no meio, o histórico volta para antes deste pedido
    // (antes só tirava a última mensagem e deixava um tool_use sem tool_result: erro 400 em todas as conversas seguintes)
    const start = claudeHistory.length;
    claudeHistory.push({ role: 'user', content: userText });
    const withFallback = /^claude-(opus|sonnet)-5-5$/.test(model);
    let healed = false;
    for (let round = 0; round < 6; round++) {
      let resp: { content: Block[]; stop_reason?: string };
      try {
        const req = {
          model,
          max_tokens: 16000,
          system: deps.systemPrompt(),
          tools,
          messages: structuredClone(claudeHistory),
          output_config: { effort: ai.effort || 'low' },
        };
        resp = withFallback
          ? await client.beta.messages.create({
              ...req,
              betas: ['server-side-fallback-2026-07-01'],
              fallbacks: 'default',
            })
          : await client.messages.create(req);
      } catch (e) {
        const { msg, status: st } = errInfo(e);
        // histórico quebrado de uma versão antiga: limpa e tenta de novo uma vez, só com este pedido
        if (st === 400 && !healed && /tool_use|tool_result/i.test(msg)) {
          healed = true;
          claudeHistory = [{ role: 'user', content: userText }];
          round--;
          continue;
        }
        claudeHistory.length = Math.min(start, claudeHistory.length);
        return {
          text:
            st === 401
              ? 'A chave do Claude está inválida. Confira em Configurações → Cérebro.'
              : st === 429
                ? 'O Claude está com limite de uso agora. Tente daqui a pouco.'
                : st === 529 || /overloaded/i.test(msg)
                  ? 'O Claude está sobrecarregado agora. Tente de novo em instantes.'
                  : 'Não consegui falar com o Claude: ' + msg,
          mood: 'cry',
          actions,
        };
      }
      claudeHistory.push({ role: 'assistant', content: resp.content });
      if (resp.stop_reason === 'refusal') {
        claudeHistory.length = Math.min(start, claudeHistory.length);
        return { text: 'Desculpa, não posso ajudar com isso.', mood: 'cry', actions };
      }
      const uses = resp.content.filter((b) => b.type === 'tool_use');
      if (!uses.length) {
        const { mood, text } = deps.splitMood(textOf(resp.content));
        return {
          text: text || 'Feito!',
          mood: actions.length && mood === 'happy' ? 'success' : mood,
          actions,
        };
      }
      const results = [];
      for (const u of uses) {
        actions.push(u.name as string);
        let out: unknown;
        try {
          out = await deps.runTool(u.name as string, u.input || {});
        } catch (e) {
          out = 'Erro: ' + errInfo(e).msg;
        }
        results.push({ type: 'tool_result', tool_use_id: u.id, content: String(out) });
      }
      claudeHistory.push({ role: 'user', content: results });
    }
    return { text: 'Feito!', mood: 'success', actions };
  }

  return {
    chatClaude,
    testClaude,
    reset: (): void => {
      claudeHistory = [];
    },
  };
}
export type Claude = ReturnType<typeof createClaude>;

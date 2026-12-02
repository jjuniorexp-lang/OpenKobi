/**
 * IAs da nuvem com API no formato da OpenAI: ChatGPT, Gemini e Groq (conversão de ai.js:2692-2840 e
 * 2935-3192). `listModels`, `testModel` (tela do Cérebro), `chatOpenAI` com ferramentas e as correções
 * automáticas (modelo inexistente, sem ferramentas, limite por minuto) e `chatRotating`, a troca automática
 * entre as IAs grátis (Groq → Gemini) quando uma bate no limite (`rotCool`, `FREE_PREF`).
 */
import { AI } from '../../../../shared/endpoints';
import { isMulti } from '../intents';
import type { Claude } from './anthropic';
import { errInfo, type AiCfg, type ChatReply } from './types';

export const CLOUD: Record<
  string,
  { name: string; base?: string; noTools?: boolean; models?: [string, string][] }
> = {
  claude: {
    name: 'Claude (Anthropic)',
    models: [
      ['claude-opus-5-5', 'Claude Opus 5.5 — mais inteligente'],
      ['claude-sonnet-5-5', 'Claude Sonnet 5.5 — rápido e esperto'],
      ['claude-haiku-5-5', 'Claude Haiku 5.5 — o mais barato'],
    ],
  },
  openai: { name: 'ChatGPT (OpenAI)', base: AI.openaiBase },
  gemini: { name: 'Gemini (Google) — tem uso gratuito', base: AI.geminiBase },
  groq: { name: 'Groq — tem uso gratuito e é muito rápido', base: AI.groqBase },
  // 4.9.21: Perplexity pesquisa na internet e responde com fontes. Paga (a pessoa usa a chave dela). Não aceita
  // ferramentas, então os comandos (música, timer, abrir app) continuam no modo rápido do Kobi; ela responde as perguntas.
  perplexity: {
    name: 'Perplexity — pesquisa na internet com fontes (paga)',
    base: AI.perplexityBase,
    noTools: true,
    models: [
      ['sonar', 'Sonar — rápido e barato'],
      ['sonar-pro', 'Sonar Pro — respostas mais completas'],
      ['sonar-reasoning-pro', 'Sonar Reasoning Pro — pensa mais (mais lento)'],
    ],
  },
};

/** "Groq — tem uso…" → "Groq"; "Claude (Anthropic)" → "Claude". */
const shortName = (p: string): string =>
  (CLOUD[p]?.name ?? '').split(' (')[0]?.split(' —')[0] ?? '';

export type ModelList =
  { ok: true; models: { id: string; label: string }[] } | { ok: false; error: string };

export const MODEL_GONE =
  /model[\s\S]*(not found|does not exist|decommissioned|is not supported|not supported|no longer available|deprecated|retired|has been shut ?down)|no longer available to new users|not found for api version|model_not_found|invalid model/i;

/** Erro da IA em português, para a pessoa (ai.js:2757-2770). */
export function friendlyError(provider: string, msg: string): string {
  const nm = CLOUD[provider]?.name ? shortName(provider) : 'IA';
  if (/rate limit|429|quota|exceeded/i.test(msg))
    return `A ${nm} está no limite de uso grátis agora. Espere um minutinho ou escolha outro modelo/IA em Cérebro.`;
  if (/401|invalid api key|incorrect api key|unauthorized/i.test(msg))
    return `A chave da ${nm} não funcionou. Confira em Cérebro.`;
  if (/tool call validation|tool_use_failed/i.test(msg))
    return `Esse modelo se confundiu ao usar as funções. Em Cérebro, escolha outro modelo (na Groq, o openai/gpt-oss-120b funciona bem).`;
  if (/model[\s\S]*(not found|does not exist|decommissioned|no longer available)|no longer available to new users/i.test(msg))
    return `Esse modelo não existe mais. Escolha outro em Cérebro.`;
  return 'Não consegui falar com a IA: ' + msg.slice(0, 200);
}

const gemVer = (id: unknown): number =>
  Number((/gemini-(\d+(?:\.\d+)?)/.exec(String(id || '')) || [])[1] || 0);

/**
 * Escolhe o melhor modelo substituto quando um modelo saiu do ar (`ai.js:3100-3147`).
 * Mantém fora os modelos já marcados em `MODEL_DEAD` ou tentados nesta chamada (`#39`).
 */
export function bestModel(
  L: ModelList | null | undefined,
  provider: string,
  failed: string,
  dead: Set<string> = new Set(),
  tried?: Set<string>,
): { id: string; label: string } | null {
  if (!L || !L.ok || !L.models || !L.models.length) return null;
  const clean = (id: string): string => String(id).replace(/^models\//, '');
  const ok = L.models.filter((m) => {
    const cid = clean(m.id);
    return cid !== clean(failed) && !dead.has(provider + '|' + cid) && !tried?.has(cid);
  });
  if (provider === 'gemini') {
    const fl = ok
      .filter(
        (m) =>
          /^(models\/)?gemini-[\d.]+-flash/.test(m.id) &&
          !/image|tts|audio|live|thinking|embedding|exp/i.test(m.id),
      )
      .sort(
        (a, b) =>
          gemVer(b.id) - gemVer(a.id) ||
          (/lite|preview/.test(a.id) ? 1 : 0) - (/lite|preview/.test(b.id) ? 1 : 0),
      );
    return fl[0] || ok[0] || null;
  }
  if (provider === 'openai') {
    const pref = [
      /^gpt-5-mini$/,
      /^gpt-4\.1-mini$/,
      /^gpt-4o-mini$/,
      /^gpt-5$/,
      /^gpt-4o$/,
      /mini/,
    ];
    for (const re of pref) {
      const m = ok.find(
        (x) => re.test(clean(x.id)) && !/-pro|codex|audio|realtime|search/i.test(x.id),
      );
      if (m) return m;
    }
  }
  const re =
    provider === 'groq' ? /gpt-oss-120b|llama-3\.3-70b/ : /gpt-5-mini|gpt-4o-mini|mini/;
  return ok.find((m) => re.test(m.id)) || ok[0] || null;
}

/** Troca automática: os modelos preferidos de cada IA grátis, em ordem. */
export const FREE_PREF: Record<string, RegExp[]> = {
  groq: [/gpt-oss-120b/, /gpt-oss-20b/, /qwen/, /llama-3\.3-70b/, /llama/],
  gemini: [/^gemini-[\d.]+-flash$/, /flash-lite/, /flash/, /pro/],
};

/** 4.9.25 (ai.js:3912): ações cuja resposta da ferramenta já serve de resposta. */
const DIRECT_OK = new Set([
  'criar_lembrete',
  'criar_tarefa',
  'criar_timer',
  'cancelar_timer',
  'concluir_tarefa',
  'musica',
  'volume',
  'abrir',
  'memorizar',
  'habito',
  'criar_pasta',
  'youtube',
]);

export interface OpenAiDeps {
  getKey: (p: string) => string;
  /** `C.apply("settings", …)`: grava o modelo corrigido. */
  applySettings: (p: Record<string, unknown>) => void;
  systemPrompt: () => string;
  toolSchemas: (perms: Record<string, unknown>, text?: string) => unknown[];
  runTool: (name: string, a: Record<string, unknown>) => Promise<unknown>;
  splitMood: (t: string) => { mood: string; text: string };
  perfOn: () => boolean;
  /** `settings.ai.provider`: a IA escolhida em Cérebro. */
  chosenProvider?: () => unknown;
  /** O pedido tem várias ações numa frase só? (aí a IA continua depois da primeira ação) */
  isMulti?: (text: string) => boolean;
  claude: Pick<Claude, 'testClaude'>;
  fetchFn?: typeof fetch;
  wait?: (ms: number) => Promise<void>;
  now?: () => number;
}

type Limited = { limited: true; error: string };
const isLimited = (r: ChatReply | Limited): r is Limited => r.limited === true;

export function createOpenAiCompat(deps: OpenAiDeps) {
  const doFetch = deps.fetchFn ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const wait = deps.wait ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = deps.now ?? Date.now;
  let oaHistory: { role: string; content: unknown }[] = [];
  const rotCool: Record<string, number> = {}; // "provedor|modelo" -> até quando está no limite
  const rotModels: Record<string, { at: number; list: string[] }> = {}; // cache dos modelos de cada provedor
  const MODEL_DEAD = new Set<string>(); // "provedor|modelo" descontinuado ou inexistente nesta sessão

  async function listModels(provider: string): Promise<ModelList> {
    const key = deps.getKey(provider);
    if (!key) return { ok: false, error: 'Cole a chave da API primeiro.' };
    if (provider === 'claude')
      return {
        ok: true,
        models: (CLOUD['claude']?.models ?? []).map(([id, label]) => ({ id, label })),
      };
    if (provider === 'perplexity') {
      // não tem lista de modelos: confere a chave com uma pergunta curtinha
      try {
        const r = await doFetch(AI.perplexityBase + '/chat/completions', {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: 'sonar',
            max_tokens: 1,
            messages: [{ role: 'user', content: 'oi' }],
          }),
          signal: AbortSignal.timeout(15000),
        });
        if (r.status === 401) return { ok: false, error: 'Chave inválida.' };
        if (r.status === 402 || r.status === 403)
          return {
            ok: false,
            error: 'A chave não tem crédito. Adicione créditos na sua conta da Perplexity.',
          };
        if (!r.ok) return { ok: false, error: 'Erro ' + r.status };
      } catch {
        return { ok: false, error: 'Sem internet agora.' }; // sem rede ou demorou mais de 15 s
      }
      return {
        ok: true,
        models: (CLOUD['perplexity']?.models ?? []).map(([id, label]) => ({ id, label })),
      };
    }
    try {
      const r = await doFetch(CLOUD[provider]?.base + '/models', {
        headers: { Authorization: 'Bearer ' + key },
        signal: AbortSignal.timeout(12000),
      });
      if (!r.ok)
        return { ok: false, error: r.status === 401 ? 'Chave inválida.' : 'Erro ' + r.status };
      const j = (await r.json()) as { data?: { id: unknown }[] };
      let ids = (j.data || [])
        .map((m) => String(m.id).replace(/^models\//, ''))
        .filter(
          (id) =>
            !/embed|whisper|tts|dall|moderation|image|audio|realtime|transcribe|search|guard|vision-preview|instruct|davinci|babbage|codex|computer-use|deep-research|-\d{4}-\d{2}-\d{2}$|-\d{4}$|preview-\d|-exp|learnlm|aqa|gemma-3n/i.test(
              id,
            ),
        );
      if (provider === 'openai')
        ids = ids.filter(
          (id) =>
            /^(gpt-|o\d|chatgpt)/.test(id) &&
            !/-pro\b|-pro-|codex|chatgpt-image|gpt-image|-tts|oss/i.test(id),
        ); // 4.9.21: esses só funcionam na outra API da OpenAI (dava erro 400)
      if (provider === 'gemini') ids = ids.filter((id) => /^gemini/.test(id));
      if (provider === 'groq')
        ids = ids.filter((id) => !/compound|allam|playai|orpheus|guard|safeguard/i.test(id)); // esses não usam ferramentas
      const fast = (id: string): number => Number(/mini|flash|instant|8b|nano/.test(id));
      ids = [...new Set(ids)].sort((a, b) => fast(b) - fast(a) || a.localeCompare(b));
      const nice = (id: string): string => id + (fast(id) ? ' — rápido e barato' : '');
      return { ok: true, models: ids.map((id) => ({ id, label: nice(id) })) };
    } catch (e) {
      return { ok: false, error: 'Sem conexão: ' + errInfo(e).msg };
    }
  }

  /** Teste rápido na tela do Cérebro: uma pergunta, sem histórico nem ferramentas. */
  async function testModel(provider: string, model: string | undefined, text: string) {
    const key = deps.getKey(provider);
    if (!key) return { ok: false, error: 'Cole a chave primeiro.' };
    const t0 = now();
    const sys = 'Você é o assistente OpenKobi. Responda em português do Brasil, curto (1 a 2 frases).';
    try {
      if (provider === 'claude') {
        const r = await deps.claude.testClaude(key, model, sys, text);
        return { ok: true, model: r.model, ms: now() - t0, text: r.text };
      }
      if (!model) return { ok: false, error: 'Escolha um modelo acima.' };
      const r = await doFetch(CLOUD[provider]?.base + '/chat/completions', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          messages: [
            { role: 'system', content: sys },
            { role: 'user', content: text },
          ],
        }),
        signal: AbortSignal.timeout(60000),
      });
      const j = (await r.json().catch(() => ({}))) as {
        error?: { message?: string } | string;
        choices?: { message?: { content?: string } }[];
      };
      if (!r.ok)
        return {
          ok: false,
          model,
          ms: now() - t0,
          error:
            (j.error && ((j.error as { message?: string }).message || j.error)) ||
            'Erro ' + r.status,
        };
      const msg = j.choices && j.choices[0] && j.choices[0].message;
      return {
        ok: true,
        model,
        ms: now() - t0,
        text: String((msg && msg.content) || '(resposta vazia)').trim(),
      };
    } catch (e) {
      const { msg, status } = errInfo(e);
      return { ok: false, model, ms: now() - t0, error: status === 401 ? 'Chave inválida.' : msg };
    }
  }

  async function chatOpenAI(
    provider: string,
    userText: string,
    ai: AiCfg,
    actions: string[],
    rot?: boolean,
  ): Promise<ChatReply | Limited> {
    const key = deps.getKey(provider);
    const base = CLOUD[provider]?.base;
    const model = ai.cloudModel;
    if (!model)
      return { text: 'Escolha um modelo em Configurações → Cérebro.', mood: 'think', actions };
    const tools = deps.toolSchemas(ai.perms, userText);
    oaHistory.push({ role: 'user', content: userText });
    oaHistory = oaHistory.slice(deps.perfOn() ? -6 : -10);
    while (oaHistory.length && oaHistory[0]?.role !== 'user') oaHistory.shift();
    const messages: Record<string, unknown>[] = [
      { role: 'system', content: deps.systemPrompt() },
      ...oaHistory,
    ];
    let noTools = !!CLOUD[provider]?.noTools, // 4.9.21: Perplexity não usa ferramentas
      retries = 0,
      modelSwaps = 0;
    const body0: { model: string; noReason?: boolean; swaps?: number } = { model };
    const tried = new Set<string>([model]);
    for (let round = 0; round < 6; round++) {
      let j: { choices?: { message?: Record<string, unknown> }[] };
      try {
        // OpenAI: modelos novos (gpt-5, o1/o3/o4…) recusam `max_tokens` e temperatura != 1 (4.9.21, ai.js:3447-3456)
        const isOpenAiReasoning =
          provider === 'openai' && /^(gpt-([5-9]|\d{2,})|o\d)/i.test(body0.model);
        const maxTok = /qwen/i.test(body0.model) ? 900 : 1600;
        const body: Record<string, unknown> = {
          model: body0.model,
          messages,
          ...(isOpenAiReasoning ? {} : { temperature: ai.temperature ?? 0.6 }),
          ...(provider === 'openai'
            ? { max_completion_tokens: isOpenAiReasoning ? 6000 : maxTok }
            : { max_tokens: maxTok }),
        };
        if (!noTools) body['tools'] = tools;
        // 4.9.23 (BUGS #48): os que "pensam" (gpt-oss) pensam pouco sempre (~0,4 s) e o Gemini Flash responde sem pensar antes
        if (/gpt-oss/i.test(body0.model)) body['reasoning_effort'] = 'low';
        if (provider === 'gemini' && /flash/i.test(body0.model) && !body0.noReason)
          body['reasoning_effort'] = 'none';
        const r = await doFetch(base + '/chat/completions', {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(90000),
        });
        j = (await r.json().catch(() => ({}))) as typeof j;
        type E = { message?: string } | string | undefined;
        // o Gemini às vezes devolve o erro dentro de uma lista
        const je: E = Array.isArray(j)
          ? ((j[0] || {}) as { error?: E }).error
          : (j as { error?: E }).error;
        if (!r.ok)
          throw Object.assign(
            new Error(
              String((je && ((je as { message?: string }).message || je)) || 'HTTP ' + r.status),
            ),
            { status: r.status },
          );
      } catch (e) {
        const { msg, status } = errInfo(e);
        // este Gemini não aceita desligar o raciocínio (o Flash-Lite 3.5 devolve 400 sem mensagem): tenta de novo sem
        if (
          provider === 'gemini' &&
          !body0.noReason &&
          (status === 400 || /reasoning|thinking/i.test(msg))
        ) {
          body0.noReason = true;
          round--;
          continue;
        }
        const oaBad =
          provider === 'openai' &&
          status === 400 &&
          /invalid request|did not meet|only supported in v1\/responses|not a chat model|not supported in the v1\/chat/i.test(
            msg,
          );
        const deadModel = status === 404 || oaBad || MODEL_GONE.test(msg);
        // modelo inexistente ou descontinuado: marca em MODEL_DEAD e troca via bestModel (ai.js:3494,3525-3537)
        if (deadModel) {
          MODEL_DEAD.add(provider + '|' + body0.model);
          for (const k of Object.keys(rotModels)) rotModels[k] = { at: 0, list: [] };
        }
        if (deadModel && modelSwaps < 3) {
          modelSwaps++;
          const hint = msg.match(/use\s+models\/([a-z0-9._-]+)/i)?.[1];
          const L = await listModels(provider);
          const best = bestModel(L, provider, body0.model, MODEL_DEAD, tried);
          const hintOk =
            !!hint &&
            !tried.has(hint) &&
            !MODEL_DEAD.has(provider + '|' + hint) &&
            (!best || (provider === 'gemini' && gemVer(hint) > gemVer(best.id)));
          const pick = hintOk ? { id: hint } : best;
          if (pick && !tried.has(pick.id)) {
            tried.add(pick.id);
            body0.model = pick.id;
            // F16 #32: não muta `ai.cloudModel` diretamente; persiste só via `applySettings`
            // 4.9.25: no modo automático também corrige o salvo quando é a IA escolhida (não erra de novo em toda pergunta)
            if (!rot || provider === deps.chosenProvider?.())
              deps.applySettings({ ai: { cloudModel: pick.id } });
            round--;
            continue;
          }
        }
        // modelo sem suporte a ferramentas: tenta de novo só conversando (sem executar ações)
        if (!noTools && /tool|function/i.test(msg) && /support/i.test(msg)) {
          noTools = true;
          round--;
          continue;
        }
        // o modelo escreveu o nome da ferramenta errado (acontece com alguns modelos): tenta de novo
        if (
          /tool call validation|failed to call a function|tool_use_failed/i.test(msg) &&
          retries < 2
        ) {
          retries++;
          round--;
          continue;
        }
        // limite por minuto da Groq: cada modelo tem a sua cota. Troca na hora para o próximo grátis em vez de esperar
        if (
          provider === 'groq' &&
          /rate limit|429|tokens per minute|TPM|requests per minute/i.test(msg) &&
          (body0.swaps || 0) < 2
        ) {
          const G = ['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'qwen/qwen3.8-27b'];
          body0.swaps = (body0.swaps || 0) + 1;
          const nx = G[(Math.max(0, G.indexOf(body0.model)) + 1) % G.length] as string;
          if (nx !== body0.model) {
            body0.model = nx;
            round--;
            continue;
          }
        }
        // limite por minuto: espera o tempo pedido e tenta mais uma vez
        const w = msg.match(/try again in ([\d.]+)\s*(ms|s)/i);
        const ms = w ? Number(w[1]) * ((w[2] as string).toLowerCase() === 's' ? 1000 : 1) : 0;
        // no modo automático, em vez de esperar troca de IA na hora
        if (/rate limit/i.test(msg) && w && retries < 2 && !(rot && ms > 1500)) {
          retries++;
          await wait(Math.min(20000, ms + 300));
          round--;
          continue;
        }
        // 4.9.22: IA sobrecarregada ("high demand", 503): espera um pouquinho e tenta de novo; na segunda vez troca para
        // outro modelo da mesma IA (só nesta resposta: não muda o modelo salvo)
        if (
          !rot &&
          /high demand|overloaded|unavailable|\b50[23]\b|try again later/i.test(msg) &&
          retries < 2
        ) {
          retries++;
          if (retries === 1) {
            await wait(1500);
            round--;
            continue;
          }
          const L = await listModels(provider).catch(() => null);
          const pick = bestModel(L, provider, body0.model);
          if (pick && pick.id !== body0.model) {
            body0.model = pick.id;
            round--;
            continue;
          }
        }
        oaHistory.pop();
        // modo troca automática: avisa que essa IA está no limite (ou modelo inválido) para tentar a próxima
        if (
          rot &&
          (deadModel ||
            /rate limit|429|413|quota|exceeded|resource.?exhausted|overloaded|unavailable|high demand|try again later|50[234]|timeout|fetch failed|aborted|too large|tokens per minute|\bTPM\b|\bOTPM\b|context.?length/i.test(
              msg,
            ))
        )
          return { limited: true, error: msg };
        return { text: friendlyError(provider, msg), mood: 'cry', actions };
      }
      const msg = (j.choices && j.choices[0] && j.choices[0].message) || {};
      messages.push(msg);
      const calls = msg['tool_calls'] as
        { id?: string; function?: { name?: string; arguments?: string } }[] | undefined;
      if (calls && calls.length) {
        const outs: { name: string; out: string }[] = [];
        for (const tc of calls) {
          const fn = tc.function || {};
          let args: Record<string, unknown> = {};
          try {
            args = JSON.parse(fn.arguments || '{}') as Record<string, unknown>;
          } catch {
            // argumentos inválidos do modelo: segue com {}
          }
          actions.push(fn.name as string);
          let out: unknown;
          try {
            out = await deps.runTool(fn.name as string, args);
          } catch (e) {
            out = 'Erro: ' + errInfo(e).msg;
          }
          messages.push({ role: 'tool', tool_call_id: tc.id, content: String(out) });
          outs.push({ name: fn.name as string, out: String(out) });
        }
        // 4.9.25: ações que já dizem o que fizeram: se o pedido era uma coisa só, responde com isso, sem outra ida à IA
        const one =
          !(deps.isMulti ?? isMulti)(userText) &&
          !/\b(\d+|dois|duas|tres|tr[eê]s|quatro|cinco|v[aá]rios|v[aá]rias) (lembretes?|tarefas?|timers?|alarmes?)\b/i.test(
            userText,
          );
        if (
          one &&
          outs.every(
            (o) =>
              DIRECT_OK.has(o.name) && !/^(erro|n[aã]o (consegui|encontrei|achei)|faltou)/i.test(o.out),
          )
        ) {
          const text = outs.map((o) => o.out).join(' ');
          oaHistory.push({ role: 'assistant', content: text });
          return { text, mood: 'success', actions };
        }
        continue;
      }
      const { mood, text } = deps.splitMood(msg['content'] as string);
      oaHistory.push({ role: 'assistant', content: msg['content'] || '' });
      return {
        text: text || 'Feito!',
        mood: actions.length && mood === 'happy' ? 'success' : mood,
        actions,
      };
    }
    return { text: 'Feito!', mood: 'success', actions };
  }

  async function rotModelsFor(p: string): Promise<string[]> {
    const c = rotModels[p];
    if (c && now() - c.at < 6 * 3600e3) return c.list;
    const L = await listModels(p);
    if (!L.ok) return [];
    const ids = L.models.map((m) => m.id).filter((id) => !MODEL_DEAD.has(p + '|' + id));
    const out: string[] = [];
    for (const re of FREE_PREF[p] || []) {
      const hit = ids
        .filter((id) => re.test(id) && !out.includes(id))
        .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
      if (hit[0]) out.push(hit[0]);
    }
    rotModels[p] = { at: now(), list: out.slice(0, 3) };
    return out.slice(0, 3);
  }

  async function chatRotating(
    userText: string,
    ai: AiCfg,
    actions: string[],
  ): Promise<ChatReply | null> {
    const cands: [string, string][] = [];
    // primeiro a IA escolhida em Cérebro, depois as grátis que têm chave
    if (
      ai.provider &&
      ai.provider !== 'ollama' &&
      ai.provider !== 'claude' &&
      deps.getKey(ai.provider) &&
      ai.cloudModel &&
      !MODEL_DEAD.has(ai.provider + '|' + ai.cloudModel) &&
      // 4.9.23: modelo salvo de outra IA (ex.: "openai/gpt-oss-120b" com o Gemini escolhido): pula direto
      !(ai.provider === 'gemini' && !/gemini|gemma/i.test(ai.cloudModel))
    )
      cands.push([ai.provider, ai.cloudModel]);
    for (const p of ['groq', 'gemini']) {
      if (!deps.getKey(p)) continue;
      for (const m of await rotModelsFor(p))
        if (!cands.some((c) => c[0] === p && c[1] === m)) cands.push([p, m]);
    }
    if (!cands.length) return null;
    const t = now();
    const ready = cands.filter(
      ([p, m]) => !MODEL_DEAD.has(p + '|' + m) && (rotCool[p + '|' + m] || 0) < t,
    );
    const order = ready.length ? ready : cands;
    let lastErr = '';
    for (const [p, m] of order) {
      const r = await chatOpenAI(p, userText, { ...ai, cloudModel: m }, actions, true);
      if (isLimited(r)) {
        const w = String(r.error).match(/try again in (?:(\d+)h)?(?:(\d+)m)?(?:([\d.]+)s)?/i); // "try again in 23m12s"
        const ms = w
          ? ((+(w[1] ?? 0) || 0) * 3600 + (+(w[2] ?? 0) || 0) * 60 + (+(w[3] ?? 0) || 0)) * 1000
          : 0;
        rotCool[p + '|' + m] = now() + Math.max(90e3, Math.min(ms, 6 * 3600e3));
        lastErr = r.error;
        continue;
      }
      if (p !== ai.provider || m !== ai.cloudModel) r.via = `${shortName(p)} · ${m}`;
      return r;
    }
    return {
      text: 'Todas as IAs grátis estão no limite agora 😅 Espere um minutinho e tente de novo.',
      mood: 'cry',
      actions,
      error: lastErr,
    };
  }

  return {
    listModels,
    testModel,
    chatOpenAI,
    chatRotating,
    reset: (): void => {
      oaHistory = [];
    },
    rotCool,
  };
}
export type OpenAiCompat = ReturnType<typeof createOpenAiCompat>;

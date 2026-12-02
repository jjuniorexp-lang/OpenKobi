/**
 * A conversa (conversão de ai.js:3206-3472, §6.1): memória automática, pedidos aprendidos (cache), comandos
 * rápidos sem IA, troca automática entre IAs grátis, nuvem (Claude/OpenAI/Gemini/Groq) ou a IA do PC
 * (Ollama) com ferramentas, e o modo híbrido que passa para a nuvem grátis quando o PC é lento ou a IA local
 * não sabe. O "pedido atual" (`turn`) é zerado a cada `chat`; a resposta leva `card`, `list` e `sources`.
 */
import type { Frase } from '../../../shared/types/notch';
import { norm } from '../../../shared/util/text';
import { jvOn, keysFor, smallTalk, type Frases } from '../premium/frases';
import { cmdGet, cmdKey, cmdPut } from './cache';
import { enrichAnswer, isAnswer, looksQuestion, webNeed } from './enrich';
import type { SeqState } from './tools/briefing';
import type { AiCtx, Args, Turn } from './context';
import { isMulti, needsWeb, simpleIntent, splitIntents, type Intent } from './intents';
import { autoMemory, isQuestion, memoryHits } from './memory';
import type { Claude } from './providers/anthropic';
import type { Ollama } from './providers/ollama';
import { CLOUD, type OpenAiCompat } from './providers/openai-compat';
import { errInfo, type AiCfg, type ChatReply } from './providers/types';
import { splitMood, systemPrompt } from './prompt';
import { toolSchemas, type McpLike } from './tools/registry';
import type { ToolDef } from './providers/types';

/** Ferramentas que o comando rápido executa sem passar pela IA. */
const INSTANT = [
  'placar', // 4.9.25
  'apelido_musica',
  'youtube',
  'verificar_pc',
  'limpar_pc',
  'musica',
  'volume',
  'criar_timer',
  'cancelar_timer',
  'data_hora',
  'sorteio',
  'calcular',
  'rotina',
  'habito',
  'abrir',
  'mostrar',
  'criar_lembrete',
  'criar_tarefa',
  'criar_pasta',
  'memorizar',
  'esquecer',
  'minhas_memorias',
  'controle_pc',
  'gerar_imagem',
];
const DONT_KNOW =
  /n[aã]o (sei|tenho (acesso|como saber|essa informa|informa[cç][oõ]es? atualizad)|consigo (acessar|pesquisar|ver|navegar|saber))|sem acesso (a|à) internet|n[aã]o (posso|consigo) (acessar|pesquisar|navegar)|meu conhecimento (vai|é|e) at[eé]|dados (s[oó] )?at[eé] \d{4}/i;

export interface ChatDeps {
  C: () => AiCtx;
  /** 4.9.21: conexões MCP (T18.22). */
  mcp?: McpLike;
  turn: Turn;
  runTool: (name: string, a?: Args | null) => Promise<unknown>;
  ollama: Ollama;
  claude: Claude;
  oa: OpenAiCompat;
  features: {
    TOOLS: ToolDef[];
    simple: (t: string, raw: string) => Intent | null;
    takeCard: () => unknown;
  };
  perfOn: () => boolean;
  platform: string;
  later: (fn: () => void, ms: number) => unknown;
  /** 4.9.22: busca das referências e da foto das respostas (rede). */
  fetchFn?: typeof fetch;
  /** 4.9.22: o último pedido (a saudação do J.A.R.V.I.S confere se a pessoa disse "bom dia" na hora certa). */
  seq?: SeqState;
}

type Reply = ChatReply & {
  img?: string;
  imgFrom?: string;
  card?: unknown;
  list?: string[];
  sources?: unknown[];
  learned?: boolean;
  say?: Frase;
};

export function createChat(d: ChatDeps) {
  const { turn } = d;
  let history: Record<string, unknown>[] = []; // conversa atual (curta)
  let localSlowUntil = 0,
    localTimes: number[] = []; // IA do PC lenta demais? (usa a nuvem grátis por um tempo)

  const C = (): AiCtx => d.C();
  const sys = (): string =>
    systemPrompt(C().getState() as never, C().music.get(), new Date(), d.platform);
  const intentOf = (text: unknown): Intent | null =>
    simpleIntent({ getState: () => C().getState(), featuresSimple: d.features.simple }, text);

  let queue: Promise<unknown> = Promise.resolve();

  // F16 #10: serializa chamadas concorrentes de chat() para `turn` e `takeCard()` não se misturarem
  function chat(userText: string): Promise<Reply> {
    const p = queue.then(
      () => runTurn(userText),
      () => runTurn(userText),
    );
    queue = p;
    return p;
  }

  async function runTurn(userText: string): Promise<Reply> {
    turn.researchNow = [];
    turn.listNow = [];
    turn.cancelled = false;
    turn.cardNow = null;
    d.features.takeCard();
    // a saudação do J.A.R.V.I.S confere se a pessoa disse "bom dia" na hora certa
    if (d.seq) {
      d.seq.lastAskText = String(userText || '');
      d.seq.lastAskAt = Date.now();
    }
    // 4.9.25: só pesquisa quando a pergunta precisa, e espera menos quando não vai buscar foto
    const need = looksQuestion(userText) ? webNeed(userText) : 0;
    const enrichP = need
      ? enrichAnswer(C, d.fetchFn ?? fetch, userText, need === 2).catch(() => null)
      : null;
    const r0 = await chatInner(userText);
    if (enrichP && isAnswer(r0 as never) && !turn.cancelled) {
      const ex = await Promise.race([
        enrichP,
        new Promise<null>((ok) => d.later(() => ok(null), need === 2 ? 3000 : 1500)),
      ]);
      if (ex) {
        if (ex.sources.length) turn.researchNow = turn.researchNow.concat(ex.sources);
        if (ex.img) {
          r0.img = ex.img;
          r0.imgFrom = ex.imgFrom || '';
        }
      }
    }
    {
      const fc = d.features.takeCard();
      if (r0 && (turn.cardNow || fc)) r0.card = turn.cardNow || fc;
    }
    if (r0 && turn.listNow.length) r0.list = turn.listNow.slice();
    if (r0 && turn.researchNow.length) {
      const seen = new Set<string>();
      r0.sources = turn.researchNow
        .filter((s) => s.url && !seen.has(s.host) && seen.add(s.host))
        .slice(0, 5);
    }
    return r0;
  }

  /** T20.16 (4.9.25 `ai.js:4593`): a saudação da rotina com apresentação sai antes de o clima carregar. */
  function preGreet(args: unknown, userText: string): void {
    const f = C().frases as Frases;
    const rt = (C().getState().routines || []).find(
      (x) => x.name === (args as { nome?: string }).nome,
    ) as { steps?: { t: string }[] } | undefined;
    if (!rt?.steps?.some((s) => s.t === 'briefing')) return;
    const h = new Date().getHours();
    const real = h >= 5 && h < 12 ? 'dia' : h >= 12 && h < 18 ? 'tarde' : 'noite';
    const tt = norm(userText);
    const said = /\bbom dia\b/.test(tt)
      ? 'dia'
      : /\bboa tarde\b/.test(tt)
        ? 'tarde'
        : /\bboa noite\b/.test(tt)
          ? 'noite'
          : real;
    const g = f.pick(
      said !== real
        ? ['corrige.' + said + '>' + real, 'rotina.oi.' + real]
        : ['rotina.oi.' + real],
      { humor: 0 },
    );
    const loading = f.pick(['rotina.carregando'], { humor: 0 });
    if (!g) return;
    if (d.seq) d.seq.pre = { t: g.t, at: Date.now() };
    C().preSay?.(loading ? [g, loading] : [g]);
  }

  async function chatInner(userText: string): Promise<Reply> {
    const c0 = C();
    const S = c0.getState();
    let ai = S.settings.ai as unknown as AiCfg & { autoFree?: boolean; hybrid?: boolean };
    const actions: string[] = [];
    // contou algo importante? guarda na memória sozinho (e mostra o cérebro guardando)
    {
      const fact = autoMemory(
        {
          memoryOn: () => C().getState().settings.memoryOn,
          nowPlaying: () => C().music.get(),
          addMemory: (text) => void C().apply('memory.add', { text }),
        },
        userText,
      );
      if (fact && c0.memFx)
        d.later(() => {
          const m = (C().getState().memories || []).find((x) => x.text === fact);
          const fx = C().memFx;
          if (m && fx) fx({ q: fact, hits: [m.id], saved: true } as never);
        }, 50);
    }
    const cache = {
      cmdCache: () => C().getState().settings.cmdCache as never,
      applySettings: (p: Record<string, unknown>) => void C().apply('settings', p),
    };
    // pedido que ele já aprendeu (feito várias vezes): faz na hora, sem esperar a IA
    {
      const c = cmdGet(cache, userText);
      if (c) {
        const r = await d.runTool(c.tool, c.args);
        C().apply('settings', {
          cmdCache: { [cmdKey(userText)]: { ...c, n: c.n + 1, at: Date.now() } },
        });
        return {
          text: r as string,
          mood: 'success',
          actions: [c.tool],
          simple: true,
          learned: true,
        };
      }
    }
    const provider = ai.provider || 'ollama';
    // comandos rápidos e seguros respondem na hora; vários pedidos numa frase só vão para a IA, que faz todos
    const aiReady = provider !== 'ollama' ? !!C().getKey(provider) : false;
    const multi = isMulti(userText, intentOf);
    // 4.9.21: vários pedidos rápidos numa frase só: faz todos na hora, um depois do outro (sem esperar a IA)
    if (multi) {
      const L = splitIntents(userText, intentOf);
      if (L.length >= 2 && L.every((q) => INSTANT.includes(q[0]))) {
        const outs: string[] = [];
        for (const q of L) {
          outs.push(String(await d.runTool(q[0], q[1])));
          actions.push(q[0]);
        }
        return { text: outs.join(' '), mood: 'success', actions, simple: true };
      }
    }
    const quick = multi && aiReady ? null : intentOf(userText);
    const jv = (): boolean => jvOn(S.settings.voice, C().frases);
    const jvSay = (keys: string[] | null, humor?: number) =>
      keys && jv() ? (C().frases?.pick(keys, humor == null ? {} : { humor }) ?? null) : null;
    // rotina do J.A.R.V.I.S.: responde NA HORA com a saudação gravada e um "carregando", sem esperar a internet
    if (quick && quick[0] === 'rotina' && jv() && C().preSay) preGreet(quick[1], userText);
    if (quick && INSTANT.includes(quick[0])) {
      const r = await d.runTool(quick[0], quick[1]);
      // não deu (ex.: app não encontrado)? se tiver IA, deixa ela tentar entender melhor
      if (!(aiReady && /^n[aã]o (encontrei|achei)/i.test(String(r)))) {
        actions.push(quick[0]);
        const say = jvSay(keysFor(quick[0], quick[1] as Args, r));
        return {
          text: r as string,
          mood: 'success',
          actions,
          simple: true,
          ...(say ? { say } : {}),
        };
      }
    }
    // papo curto com a voz do J.A.R.V.I.S. ("obrigado", "tudo bem?"): frase pronta, sem IA e sem gastar crédito
    {
      const say = jvSay(smallTalk(userText), 0.35);
      if (say) return { text: say.t, mood: 'happy', actions, simple: true, say };
    }
    // vai pensar com a IA: ele solta um "um instante, senhor" para não ficar em silêncio
    if (jv()) C().filler?.();
    // pergunta sobre você ("eu trabalho com o quê?", "onde eu moro?"): mostra o cérebro procurando na memória (4.9.21, ai.js:3814-3827)
    if (C().memFx && !d.perfOn() && S.settings.memoryOn !== false && isQuestion(userText)) {
      const h = memoryHits(C().getState().memories, userText);
      const aboutMe =
        /\b(eu|meu|minha|meus|minhas|mim|sou)\b|sabe (de|sobre) mim|quem (eu )?sou/i.test(
          userText,
        );
      const fx = C().memFx;
      if (fx && (h.length || (aboutMe && (S.memories || []).length)))
        fx({ q: userText, hits: h.map((x) => x.id) });
    }
    turn.toolLog = [];
    const learn = <R extends Reply | null>(r: R): R => {
      const log = turn.toolLog;
      turn.toolLog = null;
      if (
        r &&
        log &&
        log.length === 1 &&
        !/n[aã]o (consegui|encontrei|achei)|erro/i.test(String(r.text))
      )
        cmdPut(cache, userText, log[0]);
      return r;
    };
    if (ai.autoFree) {
      const r = await d.oa.chatRotating(userText, ai, actions);
      if (r) return learn(r);
    }
    if (provider !== 'ollama') {
      if (!C().getKey(provider))
        return {
          text: `Cole a chave da API do ${(CLOUD[provider] as { name: string }).name} em Configurações → Cérebro.`,
          mood: 'think',
          actions,
        };
      return learn(
        (await (provider === 'claude'
          ? d.claude.chatClaude(userText, ai, actions)
          : d.oa.chatOpenAI(provider, userText, ai, actions))) as Reply,
      );
    }
    let st = await d.ollama.ollamaStatus();
    // 4.9.25: depois de atualizar ou reiniciar, o Ollama pode estar desligado: liga antes de dizer que falta o cérebro
    if (!st.running && st.installed) {
      await d.ollama.ensureRunning().catch(() => false);
      st = await d.ollama.ollamaStatus();
    }
    const isModel = (name: string, x: unknown): boolean =>
      name === x || name.startsWith(x + ':') || name === x + ':latest';
    // 4.9.25: o modelo salvo não está no Ollama, mas há outro baixado (ex.: um Qwen que a pessoa instalou): usa o dela
    if (st.running && st.models.length && !st.models.some((m) => isModel(m.name, ai.model))) {
      const family = String(ai.model || '').split(':')[0];
      const pick =
        st.models.find((m) => m.name.split(':')[0] === family) ||
        st.models.find((m) => /qwen/i.test(m.name)) ||
        st.models.find((m) => !/embed/i.test(m.name));
      if (pick) {
        ai = { ...ai, model: pick.name };
        C().apply('settings', { ai: { model: pick.name } });
      }
    }
    const hasModel = st.running && st.models.some((m) => isModel(m.name, ai.model));
    const hybrid = ai.hybrid !== false && ['groq', 'gemini'].some((p) => C().getKey(p));
    const cloud = async (): Promise<Reply | null> => {
      const r = await d.oa.chatRotating(userText, { ...ai, provider: 'ollama' }, actions);
      return r ? learn({ ...r, via: r.via || 'nuvem' }) : null;
    };
    // PC fraco: se a IA do PC demorou muito nas últimas respostas, usa a nuvem grátis por 2 horas
    if (hybrid && (!hasModel || d.perfOn() || needsWeb(userText) || Date.now() < localSlowUntil)) {
      const r = await cloud();
      if (r) return r;
    }
    if (!hasModel) {
      if (quick) {
        const r = await d.runTool(quick[0], quick[1]);
        actions.push(quick[0]);
        return { text: r as string, mood: 'success', actions, simple: true };
      }
      const heard = `Entendi: "${String(userText).trim()}". `;
      const intro =
        heard +
        (st.running
          ? `Para responder isso, preciso baixar meu cérebro (${ai.model}) em Configurações → Cérebro.`
          : 'Para conversar sobre isso, instale meu cérebro (IA local grátis) ou conecte o Claude, ChatGPT, Gemini ou Groq em Configurações → Cérebro. Sem ele, eu entendo comandos como "toca uma música", "timer de 10 minutos" ou "quanto é 15% de 230".');
      return { text: intro, mood: 'think', actions, simple: true };
    }
    history.push({ role: 'user', content: userText });
    history = history.slice(-12);
    const messages: Record<string, unknown>[] = [{ role: 'system', content: sys() }, ...history];
    const tools = toolSchemas(ai.perms, undefined, d.features.TOOLS, d.mcp);
    for (let round = 0; round < 5; round++) {
      let j: { message?: Record<string, unknown> };
      const t0 = Date.now();
      try {
        j = await d.ollama.chatOnce({
          model: ai.model as string,
          messages,
          tools,
          temperature: ai.temperature,
        });
      } catch (e) {
        if (hybrid) {
          localSlowUntil = Date.now() + 2 * 3600e3;
          const rc = await cloud();
          if (rc) return rc;
        }
        return { text: 'Tive um probleminha para pensar: ' + errInfo(e).msg, mood: 'cry', actions };
      }
      // média das últimas respostas da IA do PC; acima de 7 s o PC é fraco para ela
      localTimes.push(Date.now() - t0);
      localTimes = localTimes.slice(-3);
      if (
        hybrid &&
        localTimes.length >= 2 &&
        localTimes.reduce((a, b) => a + b, 0) / localTimes.length > 7000
      )
        localSlowUntil = Date.now() + 2 * 3600e3;
      const msg = j.message || {};
      messages.push(msg);
      const calls = msg['tool_calls'] as
        { function?: { name?: string; arguments?: unknown } }[] | undefined;
      if (calls && calls.length) {
        for (const tc of calls) {
          const fn = tc.function || {};
          let args = fn.arguments;
          if (typeof args === 'string') {
            try {
              args = JSON.parse(args);
            } catch {
              args = {}; // argumentos inválidos do modelo
            }
          }
          actions.push(fn.name as string);
          let out: unknown;
          try {
            out = await d.runTool(fn.name as string, args as Args);
          } catch (e) {
            out = 'Erro: ' + errInfo(e).msg;
          }
          messages.push({ role: 'tool', content: String(out), tool_name: fn.name });
        }
        continue;
      }
      const { mood, text } = splitMood(msg['content']);
      // a IA do PC não sabia (ou precisava de internet)? passa para a nuvem grátis na hora
      if (hybrid && !actions.length && DONT_KNOW.test(String(text))) {
        const r = await cloud();
        if (r) return r;
      }
      history.push({ role: 'assistant', content: msg['content'] || '' });
      history = history.slice(-12);
      return {
        text: text || 'Feito!',
        mood: actions.length && mood === 'happy' ? 'success' : mood,
        actions,
      };
    }
    return { text: 'Feito!', mood: 'success', actions };
  }

  return {
    chat,
    resetChat: (): void => {
      history = [];
      d.claude.reset();
      d.oa.reset();
    },
  };
}

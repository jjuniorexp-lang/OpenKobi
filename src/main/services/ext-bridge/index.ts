/**
 * T18.34: Ponte com a extensão "Kobi no Chrome" (`main.js:5231-5418` + ADR 014).
 * Escuta apenas em `127.0.0.1` (porta 47831 por padrão) e exige `Origin` exato da extensão configurada
 * (`chrome-extension://<id>`, sem `Access-Control-Allow-Origin: *`), além de token local opcional.
 */
import crypto from 'node:crypto';
import httpNode, { type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { AI } from '../../../shared/endpoints';

export const EXT_PORT = 47831;
export const EXT_MAX_BODY = 2_000_000;
const CHROME_EXT_ORIGIN_RE = /^chrome-extension:\/\/[a-p]{32}$/;
const SENSITIVE_FIELD_RE = /senha|password|cart[aã]o|cvv|cpf/i;
const ALLOWED_ACTIONS = new Set(['abrir', 'clicar', 'digitar', 'rolar', 'voltar']);

export interface ExtElement {
  i: number;
  t: string;
  v?: string;
}

export interface ExtResult {
  id?: number;
  ok?: boolean;
  error?: string;
  url?: string;
  title?: string;
  text?: string;
  els?: ExtElement[];
}

export interface ExtCmdPayload {
  do: string;
  url?: string | undefined;
  i?: number | undefined;
  text?: string | undefined;
  enter?: boolean | undefined;
}

export interface ExtBridgeDeps {
  /** Origem `chrome-extension://<32 chars>` aceita (vazio = bloqueia tudo). */
  allowedOrigin: () => string;
  /** Token local opcional exigido em `x-kobi-ext-token` quando não vazio. */
  token?: () => string;
  /** Se a permissão `ai.perms.web` estiver `false`, o servidor fica desligado e `browserTask` recusa. */
  enabled?: () => boolean;
  secrets: () => Record<string, unknown>;
  port?: number;
  host?: string;
  http?: Pick<typeof httpNode, 'createServer'>;
  fetchFn?: typeof fetch;
  now?: () => number;
  pollWaitMs?: number;
  connectedWindowMs?: number;
  cmdTimeoutMs?: number;
  wait?: (ms: number) => Promise<void>;
  setTimeout?: (fn: () => void, ms: number) => unknown;
  clearTimeout?: (h: unknown) => void;
}

const safeEq = (a: string, b: string): boolean => {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
};

interface Waiter {
  res: ServerResponse;
  done: (cmd: unknown) => void;
}

interface PilotAction {
  acao?: unknown;
  url?: unknown;
  id?: unknown;
  texto?: unknown;
  enter?: unknown;
  resposta?: unknown;
}

export function createExtBridge(deps: ExtBridgeDeps) {
  const http = deps.http ?? httpNode;
  const doFetch = deps.fetchFn ?? fetch;
  const clock = deps.now ?? Date.now;
  const host = deps.host ?? '127.0.0.1';
  const port = deps.port ?? EXT_PORT;
  const pollWaitMs = deps.pollWaitMs ?? 25_000;
  const connectedWindowMs = deps.connectedWindowMs ?? 40_000;
  const cmdTimeoutMs = deps.cmdTimeoutMs ?? 20_000;
  const pause = deps.wait ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const later = deps.setTimeout ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
  const cancelLater =
    deps.clearTimeout ?? ((h: unknown) => clearTimeout(h as ReturnType<typeof setTimeout>));

  let srv: Server | null = null;
  let starting: Promise<number> | null = null;
  let extQ: (ExtCmdPayload & { id: number })[] = [];
  let extWait: Waiter | null = null;
  let extSeen = 0;
  const extRes = new Map<number, (r: ExtResult) => void>();
  let extSeq = 0;

  const expectedOrigin = (): string => {
    const raw = deps.allowedOrigin().trim().toLowerCase();
    return CHROME_EXT_ORIGIN_RE.test(raw) ? raw : '';
  };

  const extConnected = (): boolean => extSeen > 0 && clock() - extSeen < connectedWindowMs;

  function authorize(req: IncomingMessage): string | null {
    const origin = String(req.headers.origin || '').trim();
    const expOrigin = expectedOrigin();
    if (!origin || !expOrigin || !safeEq(origin.toLowerCase(), expOrigin)) return null;
    if (req.method !== 'OPTIONS') {
      const expTok = deps.token?.().trim() || '';
      if (expTok) {
        const got = String(req.headers['x-kobi-ext-token'] || '');
        if (!got || !safeEq(got, expTok)) return null;
      }
    }
    return origin;
  }

  function handleRequest(req: IncomingMessage, res: ServerResponse): void {
    const origin = authorize(req);
    if (!origin) {
      res.writeHead(403);
      res.end();
      return;
    }
    const send = (o: unknown): void => {
      res.writeHead(200, {
        'content-type': 'application/json',
        'access-control-allow-origin': origin,
        vary: 'Origin',
      });
      res.end(JSON.stringify(o));
    };
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'access-control-allow-origin': origin,
        'access-control-allow-headers': 'content-type, x-kobi-ext-token',
        'access-control-allow-methods': 'GET,POST',
        vary: 'Origin',
      });
      res.end();
      return;
    }
    const url = req.url || '/';
    if (req.method === 'GET' && url.startsWith('/kobi-ext/next')) {
      extSeen = clock();
      if (extQ.length) {
        send(extQ.shift());
        return;
      }
      if (extWait) {
        // substitui long-poll antigo para não deixar resposta presa
        const prev = extWait;
        extWait = null;
        prev.done({ none: true });
      }
      let settled = false;
      const t = later(() => {
        if (settled) return;
        settled = true;
        if (extWait && extWait.res === res) extWait = null;
        send({ none: true });
      }, pollWaitMs);
      extWait = {
        res,
        done: (cmd) => {
          if (settled) return;
          settled = true;
          cancelLater(t);
          send(cmd);
        },
      };
      req.on('close', () => {
        if (settled) return;
        settled = true;
        cancelLater(t);
        if (extWait && extWait.res === res) extWait = null;
      });
      return;
    }
    if (req.method === 'POST' && url.startsWith('/kobi-ext/result')) {
      if (Number(req.headers['content-length'] || 0) > EXT_MAX_BODY) {
        res.writeHead(413);
        res.end();
        req.destroy();
        return;
      }
      const chunks: Buffer[] = [];
      let bytes = 0;
      let tooBig = false;
      req.on('data', (chunk: Buffer | string) => {
        if (tooBig) return;
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        bytes += buf.length;
        if (bytes > EXT_MAX_BODY) {
          tooBig = true;
          res.writeHead(413);
          res.end();
          req.destroy();
          return;
        }
        chunks.push(buf);
      });
      req.on('end', () => {
        if (tooBig) return;
        try {
          const j = JSON.parse(Buffer.concat(chunks).toString('utf8')) as ExtResult;
          if (j && typeof j === 'object' && typeof j.id === 'number') {
            const w = extRes.get(j.id);
            if (w) {
              extRes.delete(j.id);
              w(j);
            }
          }
        } catch {
          // JSON inválido da extensão: responde ok e segue
        }
        send({ ok: true });
      });
      return;
    }
    res.writeHead(404);
    res.end();
  }

  function start(): Promise<number> {
    if (srv) {
      const a = srv.address();
      if (a && typeof a === 'object') return Promise.resolve(a.port);
    }
    if (starting) return starting;
    starting = new Promise((resolve) => {
      const s = http.createServer(handleRequest);
      s.on('error', () => {
        // porta ocupada: a extensão só não conecta (main.js:5310)
        if (srv === s) srv = null;
        starting = null;
        resolve(0);
      });
      s.listen(port, host, () => {
        srv = s;
        starting = null;
        const a = s.address();
        resolve(a && typeof a === 'object' ? a.port : port);
      });
    });
    return starting;
  }

  function stop(): Promise<void> {
    if (extWait) {
      const w = extWait;
      extWait = null;
      w.done({ none: true });
    }
    for (const [id, fn] of extRes) {
      extRes.delete(id);
      fn({ ok: false, error: 'ponte encerrada' });
    }
    extQ = [];
    const s = srv;
    srv = null;
    starting = null;
    if (!s) return Promise.resolve();
    return new Promise((resolve) => s.close(() => resolve()));
  }

  function sync(): void {
    if (deps.enabled && !deps.enabled()) void stop();
    else void start();
  }

  function extCmd(cmd: ExtCmdPayload, ms = cmdTimeoutMs): Promise<ExtResult> {
    return new Promise((resolve) => {
      const id = ++extSeq;
      const payload = { ...cmd, id };
      const t = later(() => {
        extRes.delete(id);
        resolve({ ok: false, error: 'a extensão não respondeu' });
      }, ms);
      extRes.set(id, (r) => {
        cancelLater(t);
        resolve(r);
      });
      if (extWait) {
        const w = extWait;
        extWait = null;
        w.done(payload);
      } else extQ.push(payload);
    });
  }

  async function browserTask(tarefa: string): Promise<string> {
    if (deps.enabled && !deps.enabled())
      return 'O navegador está desativado nas configurações do OpenKobi.';
    if (!extConnected())
      return 'A extensão OpenKobi no Chrome não está conectada. Instale em chrome://extensions (modo desenvolvedor → Carregar sem compactação) e deixe o Chrome aberto.';
    const s = deps.secrets();
    const p = s['groq'] ? 'groq' : s['openai'] ? 'openai' : null;
    if (!p) return 'Para pilotar o navegador, conecte a chave grátis da Groq em Cérebro.';
    const model = p === 'groq' ? 'openai/gpt-oss-120b' : 'gpt-4o-mini';
    const chatUrl = p === 'groq' ? AI.groqChat : AI.openaiChat;
    const sys = `Você pilota o Google Chrome do usuário para cumprir uma tarefa. A cada passo você recebe a página atual (endereço, título, texto resumido e uma lista numerada de elementos clicáveis e campos) e responde SÓ um JSON com UMA ação:
{"acao":"abrir","url":"https://..."} | {"acao":"clicar","id":N} | {"acao":"digitar","id":N,"texto":"...","enter":true|false} | {"acao":"rolar"} | {"acao":"voltar"} | {"acao":"fim","resposta":"o que foi feito ou o que achou, curto, em português"} | {"acao":"perguntar","resposta":"o que precisa confirmar com o usuário"}
Regras: prefira sites oficiais (para baixar programa, use o site do próprio fabricante). NUNCA digite senha, número de cartão, CPF, códigos ou dados pessoais. ANTES de comprar, pagar, enviar mensagem/e-mail, publicar, apagar ou aceitar termos, use "perguntar". Se a página pedir login, use "perguntar". Seja direto: no máximo 10 passos.`;
    const hist: { role: string; content: string }[] = [
      { role: 'system', content: sys },
      { role: 'user', content: 'Tarefa: ' + tarefa },
    ];
    for (let step = 0; step < 10; step++) {
      const snap = await extCmd({ do: 'snapshot' });
      if (!snap.ok) return 'Não consegui ler a página: ' + (snap.error || '');
      hist.push({
        role: 'user',
        content: `Página: ${snap.url || ''}\nTítulo: ${snap.title || ''}\nTexto: ${String(snap.text || '').slice(0, 1800)}\nElementos:\n${(
          snap.els || []
        )
          .slice(0, 80)
          .map((e) => `[${e.i}] ${e.t}${e.v ? ' = ' + e.v : ''}`)
          .join('\n')}`,
      });
      let act: PilotAction;
      try {
        const r = await doFetch(chatUrl, {
          method: 'POST',
          headers: {
            Authorization: 'Bearer ' + String(s[p]),
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model,
            temperature: 0,
            max_tokens: /gpt-oss/.test(model) ? 800 : 400,
            ...(/gpt-oss/.test(model) ? { reasoning_effort: 'low' } : {}),
            response_format: { type: 'json_object' },
            messages: hist.slice(0, 2).concat(hist.slice(-6)),
          }),
          signal: AbortSignal.timeout(30_000),
        });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const j = (await r.json()) as { choices?: { message?: { content?: string } }[] };
        act = JSON.parse(
          (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) ||
            '{}',
        ) as PilotAction;
      } catch (e) {
        return 'O piloto do navegador travou: ' + ((e as Error)?.message || String(e));
      }
      hist.push({ role: 'assistant', content: JSON.stringify(act) });
      const acao = String(act.acao || '');
      if (acao === 'fim' || acao === 'perguntar') return String(act.resposta || 'Pronto.');
      const targetId = typeof act.id === 'number' ? act.id : undefined;
      if (
        acao === 'digitar' &&
        SENSITIVE_FIELD_RE.test(String((snap.els || []).find((e) => e.i === targetId)?.t || ''))
      ) {
        return 'Essa parte pede senha ou dados pessoais: faça você mesmo no Chrome, por segurança.';
      }
      if (!ALLOWED_ACTIONS.has(acao)) {
        hist.push({ role: 'user', content: 'A ação falhou: ação desconhecida' });
        continue;
      }
      const nextUrl = act.url != null ? String(act.url) : undefined;
      if (acao === 'abrir' && (!nextUrl || !/^https?:\/\//i.test(nextUrl))) {
        hist.push({ role: 'user', content: 'A ação falhou: endereço inválido' });
        continue;
      }
      const r2 = await extCmd({
        do: acao,
        url: nextUrl,
        i: targetId,
        text: act.texto != null ? String(act.texto) : undefined,
        enter: !!act.enter,
      });
      if (!r2.ok) hist.push({ role: 'user', content: 'A ação falhou: ' + (r2.error || '') });
      await pause(acao === 'abrir' || acao === 'clicar' ? 2200 : 800);
    }
    return 'Fiz o que deu em 10 passos. Confira no Chrome.';
  }

  return {
    start,
    stop,
    sync,
    extConnected,
    extCmd,
    browserTask,
    isListening: (): boolean => !!srv,
  };
}
export type ExtBridge = ReturnType<typeof createExtBridge>;

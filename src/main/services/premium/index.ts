/**
 * Voz premium J.A.R.V.I.S. (conversão de premium.js da 4.9.22, ADR 017 e 018). O app NUNCA fala com o provedor da
 * voz: pede o áudio ao servidor de voz do dono (`POST <licenseApi>/voz/tts`), que usa a conta dele e desconta do saldo
 * de falas. Sem a chave do provedor no app, o caminho do dono (`premium:setKey/voices/log/clearCache`) fica fora.
 * Privacidade (ADR 018): cada fala manda ao servidor o texto que o Kobi vai dizer; por isso o registro local nunca
 * guarda o texto, e o cache de áudio (frases pessoais) tem limite de tamanho e é apagado ao sair da conta.
 */
import crypto from 'node:crypto';
import nodeFs from 'node:fs';
import path from 'node:path';
import { VOZ_DEFAULT_VOICE, VOZ_MAX_CHARS } from '../../../shared/voz';

/** Passou disso sem áudio: desiste e o Kobi fala com a voz padrão. */
export const MAX_WAIT = 7000; // 4.9.25: com 4 s a voz padrão entrava à toa
/** 4.9.25: pausa no meio do áudio (o servidor ainda gerando o resto): espera mais antes de cortar. */
export const GAP_WAIT = 15000;
/** A pré-geração da rotina pode esperar na fila do servidor. */
export const MAX_WAIT_PRE = 30000;
/** No máximo ~1500 frases no cache (as mais antigas saem). */
export const CACHE_MAX_FILES = 1500;
/** Diferença deliberada (ADR 018): limite de tamanho do cache de áudio. */
export const CACHE_MAX_BYTES = 150 * 1024 * 1024;

export interface PremiumServer {
  /** Base do servidor (`licenseApi`); vazio = não configurado. */
  api: string;
  id: string | undefined;
  device: string;
}

export interface WcLike {
  isDestroyed(): boolean;
  send(channel: string, ...args: unknown[]): void;
}

export interface PremiumDeps {
  userDataPath: () => string;
  /** Licença deste PC e endereço do servidor de voz (lidos a cada fala). */
  server: () => PremiumServer;
  /** Gasto da fala em caracteres (cabeçalho `x-custo`): atualiza o saldo na tela. */
  onSpent?: (n: number) => void;
  fetchFn?: typeof fetch;
  fs?: typeof nodeFs;
  now?: () => number;
  random?: () => number;
  /** Tempos e limites (só os testes trocam): espera sem áudio (4 s / 30 s) e tamanho do cache. */
  maxWait?: number;
  gapWait?: number;
  maxWaitPre?: number;
  cacheMaxBytes?: number;
  sleep?: (ms: number) => Promise<void>;
}

export interface SpeakEvent {
  type: 'chunk' | 'end' | 'error';
  data?: Buffer;
  error?: string;
  code?: number;
  started?: boolean;
}

/** Texto limpo como o servidor o recebe: espaços juntos e no máximo 520 letras. */
const clean = (text: unknown): string =>
  String(text || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, VOZ_MAX_CHARS);
/** `prosody.speed` do provedor: de 0,5 a 2 (com 2 casas). */
const clampSpeed = (s: unknown): number =>
  Math.max(0.5, Math.min(2, Math.round((Number(s) || 1) * 100) / 100));

export function createPremium(d: PremiumDeps) {
  const fs = d.fs ?? nodeFs;
  const now = d.now ?? Date.now;
  const random = d.random ?? Math.random;
  const sleep = d.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const doFetch = d.fetchFn ?? fetch;

  const cacheDir = (): string => path.join(d.userDataPath(), 'voz-premium-cache');
  const logFile = (): string => path.join(d.userDataPath(), 'voz-premium-log.jsonl');
  const cacheFile = (text: string, voice: string): string =>
    path.join(
      cacheDir(),
      crypto
        .createHash('sha256')
        .update(voice + '\n' + text)
        .digest('hex')
        .slice(0, 40) + '.mp3',
    );

  interface Rec {
    at: string;
    chars: number;
    bytes: number;
    waitMs: number;
    cache: boolean;
    voice: string;
    ok: boolean;
    via?: string;
    error?: string;
    code?: number;
  }

  /** Registro local: data, tamanho, tempo, voz e resultado; NUNCA o texto falado. */
  function log(rec: Rec): void {
    try {
      const f = logFile();
      try {
        if (fs.statSync(f).size > 2 * 1024 * 1024) {
          const L = fs.readFileSync(f, 'utf8').trim().split('\n');
          fs.writeFileSync(f, L.slice(-2000).join('\n') + '\n');
        }
      } catch {
        // ainda não existe
      }
      fs.appendFileSync(f, JSON.stringify(rec) + '\n');
    } catch {
      // o registro não pode travar a fala
    }
  }
  /** Últimos registros (mais novo primeiro); só para os testes e para quem diagnostica. */
  function lastLog(n?: number): Rec[] {
    try {
      return fs
        .readFileSync(logFile(), 'utf8')
        .trim()
        .split('\n')
        .slice(-(n || 20))
        .map((l) => JSON.parse(l) as Rec)
        .reverse();
    } catch {
      return [];
    }
  }

  /** Cache: no máximo 1500 frases e `CACHE_MAX_BYTES`; apaga as mais antigas. */
  function prune(): void {
    try {
      const dir = cacheDir();
      const L = fs
        .readdirSync(dir)
        .filter((f) => f.endsWith('.mp3'))
        .map((f) => {
          const st = fs.statSync(path.join(dir, f));
          return { f, t: st.mtimeMs, size: st.size };
        })
        .sort((a, b) => b.t - a.t);
      let total = 0;
      L.forEach((x, i) => {
        total += x.size;
        if (i >= CACHE_MAX_FILES || total > (d.cacheMaxBytes ?? CACHE_MAX_BYTES)) fs.unlinkSync(path.join(dir, x.f));
      });
    } catch {
      // sem pasta de cache ainda
    }
  }
  let writes = 0;

  const jobs = new Map<string, { ctl: AbortController; stopped: boolean; why: string }>();
  function stop(id: string): boolean {
    const j = jobs.get(id);
    if (j) {
      j.stopped = true;
      try {
        j.ctl.abort();
      } catch {
        // já tinha terminado
      }
    }
    return true;
  }

  /**
   * Fala: manda o áudio para a janela em pedaços (`premium:ev` `{ id, type: 'chunk' | 'end' | 'error' }`). Nunca
   * joga erro. `pre` = fala adiantada da rotina (pode esperar na fila do servidor).
   */
  async function speak(
    wc: WcLike | null,
    id: string,
    text0: unknown,
    voice0: unknown,
    speed0?: unknown,
    pre?: boolean,
  ): Promise<void> {
    const text = clean(text0);
    const voice = String(voice0 || '').trim();
    const speed = clampSpeed(speed0);
    const ckey = speed === 1 ? voice : voice + '@' + speed; // a velocidade entra no cache
    const t0 = now();
    const rec: Rec = {
      at: new Date(t0).toISOString(),
      chars: text.length,
      bytes: 0,
      waitMs: 0,
      cache: false,
      voice,
      ok: false,
    };
    const send = (m: SpeakEvent): void => {
      try {
        if (wc && !wc.isDestroyed()) wc.send('premium:ev', { id, ...m });
      } catch {
        // a janela fechou
      }
    };
    const job = { ctl: new AbortController(), stopped: false, why: '' };
    jobs.set(id, job);
    let timer: ReturnType<typeof setTimeout> | null = null;
    try {
      if (!text) throw new Error('sem texto');
      if (!voice) throw new Error('nenhuma voz escolhida');
      const file = cacheFile(text, ckey);
      if (fs.existsSync(file)) {
        const b = fs.readFileSync(file);
        try {
          fs.utimesSync(file, new Date(), new Date());
        } catch {
          // sem como atualizar a data: só afeta a ordem de limpeza
        }
        Object.assign(rec, { cache: true, bytes: b.length, waitMs: now() - t0, ok: true });
        send({ type: 'chunk', data: b });
        send({ type: 'end' });
        return;
      }
      const sv = d.server();
      if (!(sv.id && sv.device)) throw new Error('voz premium sem licença');
      if (!sv.api) throw new Error('servidor de voz não configurado');
      const lim = pre ? (d.maxWaitPre ?? MAX_WAIT_PRE) : (d.maxWait ?? MAX_WAIT);
      const arm = (why: string, ms = lim): void => {
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => {
          job.why = why;
          try {
            job.ctl.abort();
          } catch {
            // já tinha terminado
          }
        }, ms);
      };
      arm('demorou mais de ' + Math.round(lim / 1000) + ' s');
      const r = await doFetch(sv.api + '/voz/tts', {
        method: 'POST',
        signal: job.ctl.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: sv.id,
          device: sv.device,
          text,
          voice,
          speed,
          ...(pre ? { pre: true } : {}),
        }),
      });
      rec.via = 'servidor';
      if (!r.ok) {
        const c = r.status;
        throw Object.assign(
          new Error(
            c === 402
              ? 'Créditos de voz esgotados'
              : c === 403
                ? 'licença não reconhecida'
                : c === 429
                  ? 'muitos pedidos ao mesmo tempo'
                  : c === 400 || c === 404
                    ? 'voz não encontrada'
                    : 'o servidor respondeu ' + c,
          ),
          { code: c },
        );
      }
      try {
        const n = Number(r.headers.get('x-custo')) || 0;
        if (n && d.onSpent) d.onSpent(n);
      } catch {
        // cabeçalho ilegível: só não atualiza o saldo na tela agora
      }
      if (!r.body) throw new Error('veio sem áudio');
      const reader = r.body.getReader();
      const parts: Buffer[] = [];
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!rec.bytes) rec.waitMs = now() - t0;
        arm('o áudio parou no meio', Math.max(lim, d.gapWait ?? GAP_WAIT));
        const b = Buffer.from(value);
        parts.push(b);
        rec.bytes += b.length;
        send({ type: 'chunk', data: b });
      }
      if (timer) clearTimeout(timer);
      if (!rec.bytes) throw new Error('veio sem áudio');
      try {
        fs.mkdirSync(cacheDir(), { recursive: true });
        fs.writeFileSync(file + '.part', Buffer.concat(parts));
        fs.renameSync(file + '.part', file);
        if (++writes % 50 === 0) prune();
      } catch {
        // sem cache desta vez
      }
      rec.ok = true;
      send({ type: 'end' });
    } catch (e) {
      if (timer) clearTimeout(timer);
      const err = e as Error & { code?: number };
      rec.error = job.stopped ? 'parado' : job.why || String(err?.message || e).slice(0, 120);
      if (err && err.code) rec.code = err.code;
      if (!rec.waitMs) rec.waitMs = now() - t0;
      send({
        type: 'error',
        error: rec.error,
        code: (err && err.code) || 0,
        started: rec.bytes > 0,
      });
    } finally {
      jobs.delete(id);
      log(rec);
    }
  }

  /** A fala já está no cache deste PC? */
  function ready(text: unknown, voice: unknown, speed?: unknown): boolean {
    const v = String(voice || '').trim();
    const s = clampSpeed(speed);
    try {
      return fs.existsSync(cacheFile(clean(text), s === 1 ? v : v + '@' + s));
    } catch {
      return false;
    }
  }

  /**
   * Gera várias falas para o cache (apresentação do J.A.R.V.I.S.), sem mandar áudio a nenhuma janela. `workers` = quantas
   * ao mesmo tempo (a rotina usa 1). Uma fala que falhou tenta de novo até 4 vezes. `gate(k)` (opcional) espera antes
   * de gerar a fala `k`; devolve `false` para desistir.
   */
  async function prefetch(
    texts: string[],
    voice: string,
    speed: unknown,
    workers?: number,
    gate?: (k: number) => Promise<boolean>,
  ): Promise<void> {
    const none: WcLike = { isDestroyed: () => false, send: () => undefined };
    const q = texts.map((t, k) => ({ t, k }));
    const one = async (t: string): Promise<boolean> => {
      const id = 'pf' + now().toString(36) + random().toString(36).slice(2, 6);
      await speak(none, id, t, voice, speed, true);
      return ready(t, voice, speed);
    };
    const worker = async (): Promise<void> => {
      while (q.length) {
        const { t, k } = q.shift() as { t: string; k: number };
        if (!t) continue; // fala já gravada no pacote (T20.16): não gera
        if (gate && !(await gate(k))) return;
        for (let a = 0; a < 4; a++) {
          if (await one(t)) break;
          await sleep(800 + a * 700);
        }
      }
    };
    await Promise.all(Array.from({ length: Math.max(1, Math.min(3, workers || 3)) }, worker));
  }

  /** Limpa o excesso do cache agora (também roda a cada 50 falas novas). */
  const trim = prune;

  /** Apaga o cache de áudio (botão de limpar e saída da conta). */
  function clearCache(): boolean {
    try {
      fs.rmSync(cacheDir(), { recursive: true, force: true });
    } catch {
      // sem cache
    }
    return true;
  }

  return {
    speak,
    stop,
    ready,
    prefetch,
    clearCache,
    trim,
    lastLog,
    DEFAULT_VOICE: VOZ_DEFAULT_VOICE,
    MAX_CHARS: VOZ_MAX_CHARS,
  };
}
export type Premium = ReturnType<typeof createPremium>;

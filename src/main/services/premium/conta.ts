/**
 * Saldo e compra de falas da voz J.A.R.V.I.S. (4.9.22, main.js:3786-3868). A licença deste PC identifica a pessoa
 * (ninguém digita chave nenhuma); o pagamento passa por um link que o servidor de voz devolve e abrimos no navegador.
 * Depois da compra o saldo é conferido a cada 5 s por até 20 min; quando sobe, liga a voz sozinho e avisa.
 * Segurança (F16): o `link` só abre se for `https` E da origem do servidor ou do checkout configurados (ou do
 * Mercado Pago, que o servidor do original usa); o app só repassa o `pacote` escolhido.
 */
import type { NotchMessage } from '../../../shared/types/notch';
import type { PremiumServer } from './index';

export interface ContaDeps {
  server: () => PremiumServer;
  /** Origens aceitas para o link de pagamento além do Mercado Pago (`licenseApi` e `checkoutUrl`). */
  linkOrigins: () => string[];
  openLink: (url: string) => void;
  toPanel: (ch: string, m: unknown) => void;
  notch: (m: NotchMessage) => void;
  /** 4.9.23: a conta tem falas (comprou a voz): libera o que é de quem comprou. */
  owned?: () => void;
  /** Liga a voz J.A.R.V.I.S. (persona, `voice.premium`, `voice.tts`). */
  ligar: () => void;
  fetchFn?: typeof fetch;
  now?: () => number;
  setInterval?: (f: () => void, ms: number) => unknown;
  clearInterval?: (h: unknown) => void;
}

export interface VozConta {
  ok: boolean;
  chars?: number;
  falas?: number;
  fala?: number;
  error?: string;
}

const MP = /(^|\.)mercadopago\.com(\.[a-z]{2})?$/i; // mercadopago.com, .com.br, .com.ar…

/** O link de pagamento é de um lugar em que confiamos? */
export function linkOk(link: unknown, origins: string[]): boolean {
  try {
    const u = new URL(String(link || ''));
    if (u.protocol !== 'https:') return false;
    return MP.test(u.hostname) || origins.some((o) => o && new URL(o).origin === u.origin);
  } catch {
    return false;
  }
}

export function createVozConta(d: ContaDeps) {
  const now = d.now ?? Date.now;
  const doFetch = d.fetchFn ?? fetch;
  const every = d.setInterval ?? ((f, ms) => setInterval(f, ms));
  const stopEvery = d.clearInterval ?? ((h) => clearInterval(h as never));
  let poll: unknown = null;

  async function post(p: string, extra?: Record<string, unknown>) {
    const sv = d.server();
    if (!sv.api) return { status: 0, j: null as VozConta | null };
    try {
      const r = await doFetch(sv.api + p, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id: sv.id, device: sv.device, ...(extra || {}) }),
        signal: AbortSignal.timeout(12000),
      });
      return { status: r.status, j: (await r.json().catch(() => null)) as VozConta | null };
    } catch {
      return { status: 0, j: null as VozConta | null }; // sem internet ou servidor fora
    }
  }

  /** `voz:conta`: saldo de falas (`{ ok, chars, falas, fala }`). */
  async function conta(): Promise<VozConta> {
    const r = await post('/voz/conta');
    const j = r.j as (VozConta & { total?: number }) | null;
    if (j && j.ok && ((j.total || 0) > 0 || (j.falas || 0) > 0)) d.owned?.();
    return j && j.ok ? j : { ok: false, error: r.status === 403 ? 'licenca' : 'offline' };
  }

  /** `voz:comprar`: abre o checkout e fica conferindo o saldo. */
  async function comprar(pacote: unknown): Promise<{ ok: boolean; error?: string }> {
    const antes = await post('/voz/conta');
    const base = antes.j && antes.j.ok ? (antes.j.chars ?? null) : null;
    const r = await post('/voz/comprar', { pacote: String(pacote || '') });
    const link = (r.j as { link?: unknown } | null)?.link;
    if (!r.j || !r.j.ok || !linkOk(link, d.linkOrigins()))
      return { ok: false, error: (r.j && r.j.error) || 'offline' };
    d.openLink(String(link));
    // confere o saldo a cada 5 s por até 20 min (Pix pode levar um pouco); assim que subir, libera e avisa
    if (poll) stopEvery(poll);
    const t0 = now();
    poll = every(async () => {
      if (now() - t0 > 20 * 60e3) {
        stopEvery(poll);
        return;
      }
      const c = await post('/voz/conta');
      if (!c.j || !c.j.ok) return;
      const chars = c.j.chars ?? 0;
      if (base == null || chars > base) {
        stopEvery(poll);
        const novas = base == null ? c.j.falas : Math.floor((chars - base) / (c.j.fala || 150));
        d.ligar();
        d.toPanel('voz', { conta: c.j, liberada: novas });
        d.notch({
          reply: {
            text: `✅ Voz do J.A.R.V.I.S. liberada! Você tem ${c.j.falas} falas.`,
            from: 'system',
            mood: 'happy',
          },
        } as NotchMessage);
      }
    }, 5000);
    return { ok: true };
  }

  return { conta, comprar, stopPolling: () => poll && stopEvery(poll) };
}
export type VozContaService = ReturnType<typeof createVozConta>;

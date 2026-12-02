/** Cliente HTTP das integrações (integrations.js:12-30): texto ou JSON, erro `HTTP <status>: <mensagem>`. */
export interface HttpError extends Error {
  status: number;
}

export interface HttpDeps {
  fetchFn?: typeof fetch;
}

export type HttpOpts = Omit<RequestInit, 'signal'> & { timeout?: number };

export function createHttp(deps: HttpDeps = {}) {
  const doFetch = deps.fetchFn ?? fetch;
  return async function http(url: string, opts: HttpOpts = {}): Promise<unknown> {
    const { timeout, ...init } = opts;
    const r = await doFetch(url, { ...init, signal: AbortSignal.timeout(timeout || 12000) });
    const txt = await r.text();
    let body: unknown = txt;
    try {
      body = txt ? (JSON.parse(txt) as unknown) : null;
    } catch {
      // resposta em texto puro: devolve como veio
    }
    if (!r.ok) {
      const b = body as { message?: string; description?: string; error?: string } | null;
      const detail = typeof body === 'object' && b && (b.message || b.description || b.error);
      const e = new Error(`HTTP ${r.status}${detail ? ': ' + detail : ''}`) as HttpError;
      e.status = r.status;
      throw e;
    }
    return body;
  };
}
export type Http = ReturnType<typeof createHttp>;

/** S13 / F16 #12/#28: webhooks exigem HTTPS (como o texto do botão Testar promete). */
export const okUrl = (u: unknown): boolean => /^https:\/\//i.test(String(u || '').trim());

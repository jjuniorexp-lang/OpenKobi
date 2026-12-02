/** Webhooks (Zapier, Make, IFTTT, n8n): integrations.js:32-58. */
import type { IntegrSettings } from '../../../shared/types/settings';
import { norm } from '../../../shared/util/text';
import { okUrl, type Http } from './http';

export interface Hook {
  name?: string;
  url: string;
  [key: string]: unknown;
}

export const hooksOf = (cfg: Partial<IntegrSettings>): Hook[] =>
  ((cfg.webhooks || []) as Hook[]).filter((h) => h && okUrl(h.url));

export function findHook(cfg: Partial<IntegrSettings>, nome?: unknown): Hook | null {
  const L = hooksOf(cfg);
  if (!L.length) return null;
  if (!nome) return L.length === 1 ? (L[0] as Hook) : null;
  const k = norm(nome);
  return (
    L.find((h) => norm(h.name) === k) ||
    L.find((h) => norm(h.name).includes(k) || k.includes(norm(h.name))) ||
    null
  );
}

export async function fireHook(
  http: Http,
  h: Hook,
  texto: unknown,
  now: () => Date,
): Promise<string> {
  const body = { evento: h.name, texto: texto || '', origem: 'OpenKobi', quando: now().toISOString() };
  await http(h.url.trim(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return `Pronto! Disparei "${h.name}" ⚡`;
}

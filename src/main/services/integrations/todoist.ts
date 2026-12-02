/** Todoist: a API nova (v1) substituiu a REST v2; tenta a nova e cai na antiga (integrations.js:60-80). */
import { INTEGRATIONS } from '../../../shared/endpoints';
import type { IntegrSettings } from '../../../shared/types/settings';
import type { Http, HttpError, HttpOpts } from './http';

export function createTodoist(http: Http, cfg: () => Partial<IntegrSettings>) {
  return async function todo(path: string, opts: HttpOpts = {}): Promise<unknown> {
    const tok = (cfg().todoist || { token: '' }).token;
    if (!tok) throw new Error('sem token');
    const h = { Authorization: 'Bearer ' + tok.trim(), 'Content-Type': 'application/json' };
    try {
      return await http(INTEGRATIONS.todoistV1 + path, { ...opts, headers: h });
    } catch (e) {
      const st = (e as HttpError).status;
      if (st === 401 || st === 403) throw e;
      return await http(INTEGRATIONS.todoistRest + path, { ...opts, headers: h });
    }
  };
}
export type Todoist = ReturnType<typeof createTodoist>;

export const asList = (x: unknown): unknown[] =>
  Array.isArray(x)
    ? x
    : x && Array.isArray((x as { results?: unknown }).results)
      ? (x as { results: unknown[] }).results
      : [];

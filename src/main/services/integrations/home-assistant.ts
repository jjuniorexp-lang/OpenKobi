/** Home Assistant (integrations.js:82-140). */
import type { IntegrSettings } from '../../../shared/types/settings';
import { norm } from '../../../shared/util/text';
import type { Http } from './http';

export interface HaState {
  entity_id: string;
  state: string;
  attributes?: { friendly_name?: string };
}

export const HA_DOMAINS = [
  'light',
  'switch',
  'fan',
  'cover',
  'climate',
  'media_player',
  'scene',
  'script',
  'lock',
  'input_boolean',
  'vacuum',
  'automation',
];

export function haBase(cfg: Partial<IntegrSettings>): { url: string; token: string } {
  const h = cfg.ha || { url: '', token: '' };
  return {
    url: String(h.url || '')
      .trim()
      .replace(/\/+$/, ''),
    token: String(h.token || '').trim(),
  };
}

export function createHa(http: Http, cfg: () => Partial<IntegrSettings>) {
  return function ha(
    path: string,
    opts: { method?: string; body?: string } = {},
  ): Promise<unknown> {
    const { url, token } = haBase(cfg());
    if (!url || !token) throw new Error('sem configuração');
    return http(url + '/api/' + path, {
      ...opts,
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    });
  };
}
export type Ha = ReturnType<typeof createHa>;

export function haMatch(states: HaState[], nome: unknown): HaState | null {
  const k = norm(nome).replace(/^(a|o|as|os) /, '');
  const L = states.filter((s) => HA_DOMAINS.includes(s.entity_id.split('.')[0] as string));
  const nm = (s: HaState): string =>
    norm(
      (s.attributes && s.attributes.friendly_name) ||
        (s.entity_id.split('.')[1] as string).replace(/_/g, ' '),
    );
  return (
    L.find((s) => nm(s) === k) ||
    L.find((s) => nm(s).includes(k)) ||
    L.find((s) =>
      k
        .split(' ')
        .filter((w) => w.length > 2)
        .every((w) => nm(s).includes(w)),
    ) ||
    null
  );
}

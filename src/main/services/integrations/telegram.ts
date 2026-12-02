/** Telegram (integrations.js:142-155): o bot do próprio usuário. O token vai na URL, como no original (D3: F16). */
import { INTEGRATIONS } from '../../../shared/endpoints';
import type { IntegrSettings } from '../../../shared/types/settings';
import type { Http } from './http';

export function createTelegram(http: Http, cfg: () => Partial<IntegrSettings>) {
  return async function tg(method: string, body?: unknown): Promise<unknown> {
    const t = (cfg().telegram || { token: '' }).token;
    if (!t) throw new Error('sem token');
    const j = (await http(`${INTEGRATIONS.telegramBotBase}${t.trim()}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body || {}),
    })) as { ok?: boolean; description?: string; result?: unknown } | null;
    if (!j || !j.ok) throw new Error((j && j.description) || 'Telegram recusou');
    return j.result;
  };
}
export type Telegram = ReturnType<typeof createTelegram>;

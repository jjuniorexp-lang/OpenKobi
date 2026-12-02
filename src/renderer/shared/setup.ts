/**
 * Fluxos compartilhados entre `onboarding` e `panel` (T14.3):
 * - `connectAiKey`: salva a chave de IA, valida listando os modelos, desfaz se inválida e atualiza `aiKeys`.
 * - `runMicProbe`: acompanha o pico do microfone (`KVoice.level`) enquanto roda um teste de escuta.
 */
import { api } from './api-client';
import { KVoice } from './voice/engine';

export interface AiModelsReply {
  ok?: boolean;
  models?: { id: string; label?: string; name?: string; [k: string]: unknown }[];
  error?: string;
  [k: string]: unknown;
}

export interface ConnectAiKeyResult {
  ok: boolean;
  error?: string;
  res: AiModelsReply | null;
  keys: Record<string, string>;
}

/**
 * Grava `key` em `provider`, consulta os modelos para validar e devolve o mapa atualizado de chaves.
 * Se a chave falhar e `hadKey` for falso, limpa a chave gravada antes de devolver o erro amigável.
 */
export async function connectAiKey(
  provider: string,
  key: string,
  opts: { hadKey?: boolean } = {},
): Promise<ConnectAiKeyResult> {
  let res: AiModelsReply | null;
  try {
    await api.aiSetKey(provider, key);
    res = (await api.aiModels(provider)) as AiModelsReply | null;
  } catch {
    res = { ok: false, error: 'Não consegui conferir a chave. Veja sua internet e tente de novo.' };
  }
  const failed = !res || !!res.error || res.ok === false;
  let error: string | undefined;
  if (failed) {
    if (!opts.hadKey) {
      try {
        await api.aiSetKey(provider, '');
      } catch {
        // sem conexão com o main: a chave fica como estava
      }
    }
    const raw = (res && res.error) || 'Não consegui conferir a chave. Veja sua internet e tente de novo.';
    error =
      raw === 'Chave inválida.'
        ? 'Essa chave não funcionou. Confira se copiou ela inteira.'
        : raw;
  }
  let keys: Record<string, string> = {};
  try {
    keys = (await api.aiKeys()) as Record<string, string>;
  } catch {
    // sem conexão com o main: mantém as chaves da tela
  }
  return failed ? { ok: false, ...(error ? { error } : {}), res, keys } : { ok: true, res, keys };
}

/**
 * Executa uma prova de microfone (`KVoice.listenOnce` / `KVoice.wakeProbe`) medindo o nível de pico a cada 60 ms.
 */
export async function runMicProbe<T>(opts: {
  run: () => Promise<T>;
  onLevel?: (level: number, peak: number) => void;
  intervalMs?: number;
}): Promise<{ result: T; peak: number }> {
  let peak = 0;
  const iv = setInterval(() => {
    const l = KVoice.level || 0;
    peak = Math.max(peak, l);
    if (opts.onLevel) opts.onLevel(l, peak);
  }, opts.intervalMs ?? 60);
  try {
    const result = await opts.run();
    return { result, peak };
  } finally {
    clearInterval(iv);
  }
}

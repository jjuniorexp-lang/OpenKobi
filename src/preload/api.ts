/**
 * Monta `window.api` a partir do contrato (`shared/ipc.ts`). Sem import de `electron`, para ser testável:
 * o preload (`index.ts`) injeta `ipcRenderer`, `webUtils` e a plataforma.
 * Reproduz o preload original (preload.js): mesmos 136 métodos + `isMac` + `pathForFile` (a versão
 * com try/catch, §3.7 #3), cada método repassando só os argumentos declarados.
 */
import {
  API_ARITY,
  ARG_ADAPTERS,
  INVOKE_METHODS,
  PUSH_METHODS,
  SEND_METHODS,
  type Api,
} from '../shared/ipc';

export interface IpcRendererLike {
  invoke(channel: string, ...args: unknown[]): Promise<unknown>;
  send(channel: string, ...args: unknown[]): void;
  on(channel: string, listener: (event: unknown, payload: unknown) => void): unknown;
}

export interface PreloadDeps {
  ipcRenderer: IpcRendererLike;
  getPathForFile: (file: File) => string;
  platform: string;
}

export function buildApi({ ipcRenderer, getPathForFile, platform }: PreloadDeps): Api {
  const api: Record<string, unknown> = {};
  const args = (channel: string, a: unknown[]): unknown[] => {
    const n = API_ARITY[channel as keyof typeof API_ARITY];
    const fixed = Array.from({ length: n }, (_, i) => a[i]);
    return (ARG_ADAPTERS[channel] ?? ((...x: unknown[]) => x))(...fixed);
  };

  for (const [channel, method] of Object.entries(INVOKE_METHODS))
    api[method] = (...a: unknown[]) => ipcRenderer.invoke(channel, ...args(channel, a));
  for (const [channel, method] of Object.entries(SEND_METHODS))
    if (method) api[method] = (...a: unknown[]) => ipcRenderer.send(channel, ...args(channel, a));
  for (const [channel, method] of Object.entries(PUSH_METHODS))
    api[method] = (cb: (payload: unknown) => void) =>
      ipcRenderer.on(channel, (_e, payload) => cb(payload));

  api['pathForFile'] = (f: File): string => {
    try {
      return getPathForFile(f);
    } catch {
      // §3.7 #3: a versão do original que vence devolve "" se o arquivo não tem caminho
      return '';
    }
  };
  api['isMac'] = platform === 'darwin';
  return api as unknown as Api;
}

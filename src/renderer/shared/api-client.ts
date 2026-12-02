/**
 * Cliente do contrato IPC no renderer: `api` é o `window.api` que o preload monta, tipado por `shared/ipc.ts`.
 * É um proxy preguiçoso (lê `window.api` a cada uso), para os testes poderem trocar o `window.api` falso.
 */
import type { Api } from '../../shared/ipc';
import { installRendererErrorLogging } from './logger';

installRendererErrorLogging();

declare global {
  interface Window {
    api: Api;
  }
}

export const api: Api = new Proxy({} as Api, {
  get: (_t, k) => (window.api as unknown as Record<string | symbol, unknown>)[k],
});

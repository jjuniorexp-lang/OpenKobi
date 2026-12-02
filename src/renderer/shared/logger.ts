/**
 * Logger do renderer (T15.3): reutiliza o logger único de `shared/util/logger` e registra erros não tratados.
 */
import { createLogger } from '../../shared/util/logger';

export { createLogger };

let installed = false;

/** Instala ouvintes globais `error` e `unhandledrejection` uma vez por janela, sem mudar o comportamento visível. */
export function installRendererErrorLogging(scope = 'renderer'): void {
  if (installed || typeof window === 'undefined' || typeof window.addEventListener !== 'function')
    return;
  installed = true;
  const log = createLogger(scope);
  window.addEventListener('error', (ev) => {
    log.error('window.error', ev.error ?? ev.message);
  });
  window.addEventListener('unhandledrejection', (ev) => {
    log.error('unhandledrejection', ev.reason);
  });
}

/** Só para testes unitários. */
export function resetRendererErrorLogging(): void {
  installed = false;
}

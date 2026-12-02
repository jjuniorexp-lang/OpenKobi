/**
 * Registro de falhas não tratadas do processo principal e dos renderers (T15.3):
 * apenas registra no logger sem alterar o comportamento visível do app.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { Logger, LogSink } from '../shared/util/logger';

export interface ProcessEventsLike {
  on(event: 'uncaughtException', listener: (err: unknown) => void): unknown;
  on(event: 'unhandledRejection', listener: (reason: unknown) => void): unknown;
}

export interface AppCrashLike {
  on(
    event: 'render-process-gone',
    listener: (
      event: unknown,
      webContents: { getURL?: () => string },
      details: { reason: string; exitCode: number },
    ) => void,
  ): unknown;
}

function formatErr(v: unknown): string {
  if (v instanceof Error) return v.stack || `${v.name}: ${v.message}`;
  if (typeof v === 'string') return v;
  try {
    return JSON.stringify(v);
  } catch {
    return String(v);
  }
}

/** Cria um sink que grava linhas de `warn` e `error` em `logFile` (sem nunca lançar erro). */
export function createFileLogSink(logFile: () => string): LogSink {
  return (level, scope, args) => {
    if (level === 'info') return;
    const file = logFile();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const line = `${new Date().toISOString()} [${level}] [${scope}] ${args.map(formatErr).join(' ')}\n`;
    fs.appendFileSync(file, line, 'utf8');
  };
}

/** Instala ouvintes de erro global no main; retorna função para uso em testes ou limpeza. */
export function installCrashLogging(
  proc: ProcessEventsLike,
  appLike: AppCrashLike,
  log: Logger,
): void {
  proc.on('uncaughtException', (err) => log.error('uncaughtException', err));
  proc.on('unhandledRejection', (reason) => log.error('unhandledRejection', reason));
  appLike.on('render-process-gone', (_e, webContents, details) => {
    const url = webContents && typeof webContents.getURL === 'function' ? webContents.getURL() : '';
    log.error('render-process-gone', { url, reason: details.reason, exitCode: details.exitCode });
  });
}

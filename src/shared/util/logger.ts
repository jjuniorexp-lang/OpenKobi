/**
 * Logger único compartilhado entre main e renderer (T15.3).
 * Sem import de Node ou Electron para poder rodar nos dois processos.
 */
export type LogLevel = 'info' | 'warn' | 'error';

export type LogSink = (level: LogLevel, scope: string, args: unknown[]) => void;

export interface Logger {
  info(message: string, ...details: unknown[]): void;
  warn(message: string, ...details: unknown[]): void;
  error(message: string, ...details: unknown[]): void;
}

let sink: LogSink | null = null;

/** Instala (ou remove, com `null`) um destino extra para os registros (ex.: arquivo no main). */
export function setLogSink(next: LogSink | null): void {
  sink = next;
}

function emit(level: LogLevel, scope: string, message: string, details: unknown[]): void {
  const tag = `[openkobi:${scope}]`;
  const args = details.length ? [tag, message, ...details] : [tag, message];
  if (level === 'info') console.info(...args);
  else if (level === 'warn') console.warn(...args);
  else console.error(...args);
  if (sink) {
    try {
      sink(level, scope, [message, ...details]);
    } catch {
      // falha ao gravar log nunca pode interromper o fluxo principal
    }
  }
}

export function createLogger(scope: string): Logger {
  return {
    info: (message, ...details) => emit('info', scope, message, details),
    warn: (message, ...details) => emit('warn', scope, message, details),
    error: (message, ...details) => emit('error', scope, message, details),
  };
}

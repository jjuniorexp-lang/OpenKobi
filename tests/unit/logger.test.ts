// @vitest-environment jsdom
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createFileLogSink, installCrashLogging } from '../../src/main/crash-log';
import { createLogger, setLogSink } from '../../src/shared/util/logger';
import {
  installRendererErrorLogging,
  resetRendererErrorLogging,
} from '../../src/renderer/shared/logger';

describe('logger único e registro de falhas (T15.3)', () => {
  afterEach(() => {
    setLogSink(null);
    resetRendererErrorLogging();
    vi.restoreAllMocks();
  });

  test('createLogger formata escopo e repassa para o sink sem quebrar se o sink falhar', () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const seen: unknown[] = [];

    setLogSink((level, scope, args) => {
      seen.push([level, scope, ...args]);
    });
    const log = createLogger('teste');
    log.info('iniciou', 1);
    log.warn('cuidado');
    log.error('falha', { code: 500 });

    expect(info).toHaveBeenCalledWith('[openkobi:teste]', 'iniciou', 1);
    expect(warn).toHaveBeenCalledWith('[openkobi:teste]', 'cuidado');
    expect(error).toHaveBeenCalledWith('[openkobi:teste]', 'falha', { code: 500 });
    expect(seen).toEqual([
      ['info', 'teste', 'iniciou', 1],
      ['warn', 'teste', 'cuidado'],
      ['error', 'teste', 'falha', { code: 500 }],
    ]);

    setLogSink(() => {
      throw new Error('disco cheio');
    });
    expect(() => log.error('nao-trava')).not.toThrow();
  });

  test('installCrashLogging registra uncaughtException, unhandledRejection e render-process-gone', () => {
    const proc = new EventEmitter();
    const appLike = new EventEmitter();
    const error = vi.fn();
    installCrashLogging(proc as never, appLike as never, {
      info: vi.fn(),
      warn: vi.fn(),
      error,
    });

    const boom = new Error('boom');
    proc.emit('uncaughtException', boom);
    proc.emit('unhandledRejection', 'motivo');
    appLike.emit('render-process-gone', {}, { getURL: () => 'file:///panel/index.html' }, {
      reason: 'crashed',
      exitCode: 1,
    });

    expect(error).toHaveBeenNthCalledWith(1, 'uncaughtException', boom);
    expect(error).toHaveBeenNthCalledWith(2, 'unhandledRejection', 'motivo');
    expect(error).toHaveBeenNthCalledWith(3, 'render-process-gone', {
      url: 'file:///panel/index.html',
      reason: 'crashed',
      exitCode: 1,
    });
  });

  test('createFileLogSink grava apenas warn e error no arquivo', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kobi-log-'));
    try {
      const file = path.join(dir, 'kobi.log');
      const sink = createFileLogSink(() => file);
      sink('info', 'main', ['ignorado']);
      expect(fs.existsSync(file)).toBe(false);
      sink('warn', 'endpoints', ['url invalida']);
      sink('error', 'main', ['uncaughtException', new Error('falhou')]);
      const txt = fs.readFileSync(file, 'utf8');
      expect(txt).toContain('[warn] [endpoints] url invalida');
      expect(txt).toContain('[error] [main] uncaughtException');
      expect(txt).toContain('falhou');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('installRendererErrorLogging registra error e unhandledrejection uma vez sem prevenir padrão', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    installRendererErrorLogging('ui');
    installRendererErrorLogging('ui');

    const ev = new Event('error');
    Object.assign(ev, { message: 'erro-dom' });
    window.dispatchEvent(ev);

    const rej = new Event('unhandledrejection');
    Object.assign(rej, { reason: 'promessa-perdida' });
    window.dispatchEvent(rej);

    expect(errSpy).toHaveBeenCalledTimes(2);
    expect(errSpy).toHaveBeenNthCalledWith(1, '[openkobi:ui]', 'window.error', 'erro-dom');
    expect(errSpy).toHaveBeenNthCalledWith(2, '[openkobi:ui]', 'unhandledrejection', 'promessa-perdida');
  });
});

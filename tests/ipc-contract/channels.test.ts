import { describe, expect, test, vi } from 'vitest';
import { buildApi } from '../../src/preload/api';
import { ALL_CHANNELS, MIGRATION_PHASE, domainOf } from '../../src/main/ipc/domains';
import { ARG_SCHEMAS } from '../../src/main/ipc/schemas';
import {
  API_ARITY,
  INVOKE_METHODS,
  PUSH_METHODS,
  RECORDER_CHANNELS,
  SEND_METHODS,
} from '../../src/shared/ipc';

const sorted = (xs: Iterable<string>): string[] => [...new Set(xs)].sort();

describe('contrato IPC (shared/ipc.ts, preload/api.ts e main)', () => {
  test('contagens: 116 invoke, 56 send (4 sem método no preload), 20 push', () => {
    expect(Object.keys(INVOKE_METHODS)).toHaveLength(116);
    expect(Object.keys(SEND_METHODS)).toHaveLength(56);
    expect(Object.keys(PUSH_METHODS)).toHaveLength(20);
  });

  test('canais send sem método no preload são os órfãos e os transitórios do gravador', () => {
    const orphans = Object.entries(SEND_METHODS)
      .filter(([, m]) => m === null)
      .map(([c]) => c);
    expect(sorted(orphans)).toEqual(['app:quit', 'onboard:close', 'rec:stopped', 'recsel:done']);
    for (const c of ['rec:stopped', 'recsel:done'])
      expect(RECORDER_CHANNELS.send as readonly string[]).toContain(c);
  });

  test('API_ARITY cobre exatamente os canais invoke e send com método no preload', () => {
    const expected = [
      ...Object.keys(INVOKE_METHODS),
      ...Object.entries(SEND_METHODS)
        .filter(([, m]) => m !== null)
        .map(([c]) => c),
    ];
    expect(sorted(Object.keys(API_ARITY))).toEqual(sorted(expected));
  });

  test('ARG_SCHEMAS, ALL_CHANNELS e domínios cobrem os mesmos 171 canais', () => {
    const channels = [...Object.keys(INVOKE_METHODS), ...Object.keys(SEND_METHODS)];
    expect(sorted(ALL_CHANNELS)).toEqual(sorted(channels));
    expect(sorted(Object.keys(ARG_SCHEMAS))).toEqual(sorted(channels));
    for (const c of Object.values(MIGRATION_PHASE).flat()) expect(ALL_CHANNELS).toContain(c);
    for (const c of channels) {
      expect(typeof domainOf(c)).toBe('string');
    }
  });

  test('nomes de métodos em window.api são únicos e buildApi liga todos os canais', () => {
    const methodNames = [
      ...Object.values(INVOKE_METHODS),
      ...Object.values(SEND_METHODS).filter((m): m is NonNullable<typeof m> => m !== null),
      ...Object.values(PUSH_METHODS),
    ];
    expect(new Set(methodNames).size).toBe(methodNames.length);

    const invoke = vi.fn(async () => null);
    const send = vi.fn();
    const on = vi.fn();
    const api = buildApi({
      ipcRenderer: { invoke, send, on },
      getPathForFile: () => '/tmp/a',
      platform: 'win32',
    }) as unknown as Record<string, (...a: unknown[]) => unknown>;

    expect(typeof api['pathForFile']).toBe('function');
    expect(api['isMac']).toBe(false);
    for (const [channel, method] of Object.entries(INVOKE_METHODS)) {
      invoke.mockClear();
      api[method]?.('a', 'b', 'c', 'd', 'e');
      expect(invoke).toHaveBeenCalledWith(channel, ...(invoke.mock.calls[0]?.slice(1) ?? []));
      expect(invoke).toHaveBeenCalledTimes(1);
    }
    for (const [channel, method] of Object.entries(SEND_METHODS)) {
      if (!method) continue;
      send.mockClear();
      api[method]?.('a', 'b', 'c');
      expect(send).toHaveBeenCalledWith(channel, ...(send.mock.calls[0]?.slice(1) ?? []));
      expect(send).toHaveBeenCalledTimes(1);
    }
    for (const [channel, method] of Object.entries(PUSH_METHODS)) {
      on.mockClear();
      api[method]?.(() => {});
      expect(on).toHaveBeenCalledWith(channel, expect.any(Function));
    }
  });
});

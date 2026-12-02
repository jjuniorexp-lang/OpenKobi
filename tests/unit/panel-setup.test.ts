// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const fakeApi = {
  aiSetKey: vi.fn(),
  aiModels: vi.fn(),
  aiKeys: vi.fn(),
};
const fakeVoice = { level: 0 };

vi.mock('../../src/renderer/shared/api-client', () => ({ api: fakeApi }));
vi.mock('../../src/renderer/shared/voice/engine', () => ({ KVoice: fakeVoice }));

describe('fluxos compartilhados onboarding + painel (T14.3)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fakeVoice.level = 0;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test('connectAiKey valida a chave, atualiza aiKeys e desfaz se inválida e não havia chave', async () => {
    const { connectAiKey } = await import('../../src/renderer/shared/setup');

    fakeApi.aiSetKey.mockResolvedValue(true);
    fakeApi.aiModels.mockResolvedValue({ ok: true, models: [{ id: 'm1' }] });
    fakeApi.aiKeys.mockResolvedValue({ groq: '••••1234' });

    const ok = await connectAiKey('groq', 'gsk_test');
    expect(ok).toEqual({
      ok: true,
      res: { ok: true, models: [{ id: 'm1' }] },
      keys: { groq: '••••1234' },
    });
    expect(fakeApi.aiSetKey).toHaveBeenCalledTimes(1);

    vi.clearAllMocks();
    fakeApi.aiModels.mockResolvedValue({ ok: false, error: 'Chave inválida.' });
    fakeApi.aiKeys.mockResolvedValue({});
    const bad = await connectAiKey('groq', 'bad', { hadKey: false });
    expect(bad.ok).toBe(false);
    expect(bad.error).toBe('Essa chave não funcionou. Confira se copiou ela inteira.');
    expect(fakeApi.aiSetKey).toHaveBeenNthCalledWith(1, 'groq', 'bad');
    expect(fakeApi.aiSetKey).toHaveBeenNthCalledWith(2, 'groq', '');

    vi.clearAllMocks();
    fakeApi.aiModels.mockResolvedValue({ ok: false, error: 'Chave inválida.' });
    fakeApi.aiKeys.mockResolvedValue({ groq: '••••old' });
    const keepOld = await connectAiKey('groq', 'bad', { hadKey: true });
    expect(keepOld.ok).toBe(false);
    expect(fakeApi.aiSetKey).toHaveBeenCalledTimes(1);

    vi.clearAllMocks();
    fakeApi.aiModels.mockRejectedValue(new Error('offline'));
    fakeApi.aiKeys.mockResolvedValue({});
    const net = await connectAiKey('gemini', 'k');
    expect(net.ok).toBe(false);
    expect(net.error).toBe('Não consegui conferir a chave. Veja sua internet e tente de novo.');
  });

  test('runMicProbe acompanha o pico de KVoice.level e limpa o intervalo ao terminar', async () => {
    vi.useFakeTimers();
    const { runMicProbe } = await import('../../src/renderer/shared/setup');
    const seen: [number, number][] = [];
    const p = runMicProbe({
      onLevel: (l, pk) => seen.push([l, pk]),
      run: async () => {
        fakeVoice.level = 0.2;
        await vi.advanceTimersByTimeAsync(60);
        fakeVoice.level = 0.5;
        await vi.advanceTimersByTimeAsync(60);
        fakeVoice.level = 0.1;
        await vi.advanceTimersByTimeAsync(60);
        return 'ok';
      },
    });
    const out = await p;
    expect(out).toEqual({ result: 'ok', peak: 0.5 });
    expect(seen).toEqual([
      [0.2, 0.2],
      [0.5, 0.5],
      [0.1, 0.5],
    ]);
  });
});

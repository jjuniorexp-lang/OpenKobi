// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { api } from '../../src/renderer/shared/api-client';

const fake = {
  getState: vi.fn(async () => ({ settings: { n: 1 } })),
  onState: vi.fn(),
  action: vi.fn(),
};
beforeEach(() => {
  vi.clearAllMocks();
  (window as unknown as { api: unknown }).api = fake;
});

describe('api-client (T11.1)', () => {
  test('api repassa ao window.api atual (lido a cada uso)', async () => {
    expect(await api.getState()).toEqual({ settings: { n: 1 } });
    const outro = { getState: async () => 'outro' };
    (window as unknown as { api: unknown }).api = outro;
    expect(await api.getState()).toBe('outro');
  });
});

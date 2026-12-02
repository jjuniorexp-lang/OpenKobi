/** T20.18: rotina cancelada não sobe a música (nem o volume do PC). */
import { expect, test, vi } from 'vitest';
import { createSeqRun } from '../../src/main/services/music/seq';

test('depois do cancel a música não sobe e o ducking volta a valer', async () => {
  const set = vi.fn(async () => true);
  const seq = createSeqRun({
    volume: { get: async () => 20, set, app: async () => 20 },
    spVolume: async () => -1,
    platform: 'win32',
    voice: () => ({}),
    licenseId: () => undefined,
    premium: { DEFAULT_VOICE: 'v', prefetch: async () => undefined },
    duck: { active: () => false, restore: () => undefined },
    log: () => undefined,
  } as never);
  seq.start(null);
  expect(seq.busy()).toBe(true);
  seq.cancel();
  await seq.musicUp();
  expect(seq.busy()).toBe(false);
  expect(set).not.toHaveBeenCalled();
});

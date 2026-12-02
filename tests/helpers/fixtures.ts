import { vi } from 'vitest';

/** Relógio fixo (`Date`, `Date.now`, timers). Chame o retorno para restaurar. */
export function fixClock(ts: number | string | Date): () => void {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(ts);
  return () => vi.useRealTimers();
}

/** `Math.random` determinístico (mulberry32). Chame o retorno para restaurar. */
export function fixRandom(seed = 1): () => void {
  let a = seed >>> 0;
  const next = (): number => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const spy = vi.spyOn(Math, 'random').mockImplementation(next);
  return () => spy.mockRestore();
}

/** Ids sequenciais `id1`, `id2`... (substitui `uid()` injetado). */
export function fixIds(prefix = 'id'): () => string {
  let n = 0;
  return () => `${prefix}${++n}`;
}

/** Gerador pseudoaleatório independente de `Math.random`, para montar corpora de fuzz. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

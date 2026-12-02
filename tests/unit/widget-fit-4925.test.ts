// @vitest-environment jsdom
/** T20.21: `tz` muda as letras sem mudar o widget; listas grandes não dão zoom gigante (4.9.25). */
import { expect, test } from 'vitest';
import { fitOf } from '../../src/main/state/layout';
import { fit } from '../../src/renderer/shared/widget-renderer';
import { SIZES } from '../../src/shared/constants';

test('main e widget calculam a mesma escala', () => {
  const big = { size: 'large', cw: 720, ch: 1080 } as const;
  for (const type of ['tasks', 'clock'] as const)
    for (const tz of [undefined, 1.5, 9]) {
      const w = { ...big, type, ...(tz ? { tz } : {}) };
      const { k, cardW, cardH } = fitOf(w);
      expect(fit(w as never, SIZES as never)).toMatchObject({ k, cardW, cardH });
      expect(cardW * k).toBeCloseTo(720); // o tamanho do widget não muda
    }
  expect(fitOf({ ...big, type: 'tasks' }).k).toBe(1.15);
  expect(fitOf({ ...big, type: 'clock' }).k).toBeGreaterThan(1.15);
  expect(fitOf({ size: 'small', tz: 2 }).k).toBe(2);
});

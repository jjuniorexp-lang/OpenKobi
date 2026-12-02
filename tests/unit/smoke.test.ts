import { expect, test } from 'vitest';

test('fuso fixo nos testes', () => {
  expect(process.env['TZ']).toBe('America/Sao_Paulo');
});

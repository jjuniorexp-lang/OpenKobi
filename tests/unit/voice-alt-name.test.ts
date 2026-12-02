// @vitest-environment jsdom
/** T20.15: o "Jarvis" vale como segundo nome só para quem recebeu `alt`. */
import { expect, test } from 'vitest';
import { KVoice, stripAny } from '../../src/renderer/shared/voice/engine';

test('segundo nome do chamado', () => {
  let alt: string[] = [];
  KVoice.init({ getSettings: () => ({ name: 'Nina', alt }) });
  expect(stripAny('Ei Jarvis, que horas são', true).hit).toBe(false);
  alt = ['Jarvis'];
  expect(stripAny('Ei Jarvis, que horas são', true)).toMatchObject({ hit: true, alt: true });
  expect(stripAny('Ei Nina, que horas são', true).alt).toBeUndefined();
});

test('padrão OpenKobi também aceita Kobi no chamado sem exigir alt', () => {
  KVoice.init({ getSettings: () => ({ name: 'OpenKobi', alt: [] }) });
  expect(stripAny('Ei OpenKobi, que horas são', false)).toMatchObject({
    hit: true,
    rest: 'que horas são',
  });
  expect(stripAny('Ei OpenKobi, que horas são', false).alt).toBeUndefined();
  expect(stripAny('Ei Open Kobi, que horas são', false)).toMatchObject({
    hit: true,
    rest: 'que horas são',
  });
  expect(stripAny('Ei Kobi, que horas são', false)).toMatchObject({
    hit: true,
    alt: true,
    rest: 'que horas são',
  });
  expect(stripAny('Ei Kobi, que horas são', true)).toMatchObject({
    hit: true,
    rest: 'que horas são',
  });
});

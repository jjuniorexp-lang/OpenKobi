/** T20.13: o registro da escuta guarda só o estado, sem o que foi falado (D20.6). */
import { expect, test } from 'vitest';
import { cleanVoiceLog } from '../../src/main/ipc/voice';

test('descarta o detalhe dos eventos (o texto falado e as respostas) e recusa o que não é o registro', () => {
  const out = cleanVoiceLog(
    JSON.stringify({
      em: '2026-01-01T00:00:00.000Z',
      config: { wake: true },
      estado: { mode: 'wake' },
      eventos: [
        { t: 1, ev: 'command', d: 'manda um pix para a Ana', extra: 'segredo' },
        { t: 2, ev: 'speak', d: 'Seu saldo é 10 reais' },
      ],
      outro: 'texto livre',
    }),
  ) as string;
  expect(out).not.toMatch(/pix|saldo|segredo|texto livre/);
  expect(JSON.parse(out).eventos).toEqual([
    { t: 1, ev: 'command' },
    { t: 2, ev: 'speak' },
  ]);
  expect(cleanVoiceLog('não é json')).toBeNull();
  expect(cleanVoiceLog('7')).toBeNull();
});

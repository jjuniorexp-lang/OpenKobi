/** T20.9: progresso do download da voz no máximo a cada 350 ms ou quando o estado muda (main.js:3987 da 4.9.25). */
import { expect, test } from 'vitest';
import { ttsPusher } from '../../src/main/ipc/kobi';

test('mesmo estado dentro de 350 ms não repete; mudança de estado ou tempo passado envia', () => {
  let job: Record<string, unknown> = { busy: true, status: 'baixando', pct: 1 };
  let now = 1000;
  const sent: unknown[] = [];
  const push = ttsPusher(
    () => ({ job }),
    (s) => sent.push((s as { job: { pct: number } }).job.pct),
    () => now,
  );
  push();
  job = { ...job, pct: 2 };
  now += 100;
  push();
  job = { ...job, pct: 3 };
  now += 300;
  push();
  job = { ...job, busy: false, status: 'pronto', pct: 100 };
  now += 1;
  push();
  expect(sent).toEqual([1, 3, 100]);
});

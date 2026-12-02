/** T20.4: download do instalador no Windows que continua de onde parou (updater.js:71-212 da 4.9.25). */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { createUpdater } from '../../src/main/services/updater';

const FILE = Buffer.from('0123456789abcdefghij');
const SHA512 = crypto.createHash('sha512').update(FILE).digest('base64');
let tmp = '';
beforeEach(() => (tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kobi-upd-'))));
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

/** Resposta que entrega `body` e, se `cut`, cai no meio (erro do stream). */
function reply(status: number, body: Buffer, total: number, cut = false): Response {
  let sent = false;
  const stream = new ReadableStream<Uint8Array>({
    pull(c) {
      if (!sent) {
        sent = true;
        c.enqueue(new Uint8Array(body));
      } else if (cut) c.error(new Error('queda de conexão'));
      else c.close();
    },
  });
  return new Response(stream, { status, headers: { 'content-length': String(total) } });
}

function rig(download: (range: string | undefined, n: number) => Response, page = '') {
  const ranges: (string | undefined)[] = [];
  const spawned: unknown[] = [];
  const opened: string[] = [];
  const waits: number[] = [];
  const u = createUpdater({
    appVersion: () => '4.9.0',
    feed: () => 'https://feed.test/latest.json',
    page: () => page,
    changelog: [],
    platform: 'win32',
    arch: 'x64',
    emit: () => undefined,
    notify: () => undefined,
    openExternal: (x) => void opened.push(x),
    exit: () => undefined,
    tmpdir: () => tmp,
    verifySignature: async () => true,
    spawn: ((f: string, a: string[]) => (spawned.push([f, a]), { once() {}, unref() {} })) as never,
    setTimeout: (f, ms) => (waits.push(ms), setTimeout(f, 0)),
    fetchFn: (async (url: string, o?: { headers?: Record<string, string> }) => {
      if (url.includes('latest.json'))
        return new Response(
          JSON.stringify({ version: '4.9.9', url: 'https://x.test/s.exe', sha512: SHA512 }),
        );
      const range = o?.headers?.['Range'];
      ranges.push(range);
      return download(range, ranges.length);
    }) as typeof fetch,
  });
  return { u, ranges, spawned, opened, waits };
}

describe('atualização que continua de onde parou (T20.4)', () => {
  const file = (): string => path.join(tmp, 'OpenKobi-Setup-4.9.9.exe');

  test('caiu no meio: pede só o resto com Range, junta, confere e instala em silêncio', async () => {
    const r = rig((range) =>
      range
        ? reply(206, FILE.subarray(8), FILE.length - 8)
        : reply(200, FILE.subarray(0, 8), FILE.length, true),
    );
    await r.u.check(true);
    await r.u.install();
    expect(r.ranges).toEqual([undefined, 'bytes=8-']);
    expect(fs.readFileSync(file()).equals(FILE)).toBe(true);
    expect(r.spawned).toEqual([[file(), ['/S', '--force-run', '--updated']]]);
    expect(r.waits.slice(0, 1)).toEqual([2000]);
  });

  test('servidor que ignora o Range (200): recomeça do zero', async () => {
    const r = rig((_range, n) =>
      n === 1 ? reply(200, FILE.subarray(0, 8), FILE.length, true) : reply(200, FILE, FILE.length),
    );
    await r.u.check(true);
    await r.u.install();
    expect(fs.readFileSync(file()).equals(FILE)).toBe(true);
    expect(r.spawned).toHaveLength(1);
  });

  test('4 falhas: apaga o resto; com a página do dono abre ela, sem página só a mensagem', async () => {
    for (const page of ['https://dono.test/baixar', '']) {
      const r = rig(() => reply(500, Buffer.alloc(0), 0), page);
      await r.u.check(true);
      await r.u.install();
      expect(r.ranges).toHaveLength(4);
      expect(r.waits).toEqual([2000, 4000, 6000]);
      expect(fs.existsSync(file())).toBe(false);
      expect(r.spawned).toEqual([]);
      expect(r.opened).toEqual(page ? [page] : []);
      expect(r.u.status()).toMatchObject({
        downloading: false,
        error: page
          ? 'Não deu para atualizar sozinho (HTTP 500). Abri a página para baixar a versão nova: é só instalar por cima.'
          : 'Falha ao baixar: HTTP 500',
      });
    }
  });
});

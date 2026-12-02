/**
 * T4.4 / T18.4: roda o app de verdade (Electron) e confere os canais registrados no boot
 * contra o contrato em `src/main/ipc/domains.ts`. Precisa de `npm run build` e do Electron
 * instalado; por isso só roda com `KOBI_E2E=1` (`npm run test:app`).
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import { ALL_CHANNELS } from '../../src/main/ipc/domains';
import { RECORDER_CHANNELS, SEND_METHODS } from '../../src/shared/ipc';

const TIMEOUT = 60_000;
const run = process.env['KOBI_E2E'] ? describe : describe.skip;
const ROOT = path.resolve(__dirname, '../..');
const ELECTRON = path.join(ROOT, 'node_modules', 'electron', 'dist', 'electron.exe');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kobi-e2e-'));
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

/** Canais esperados no contrato (sem os transitórios do gravador). */
function expectedChannels() {
  const transient = RECORDER_CHANNELS.send.filter(
    (c) => SEND_METHODS[c as keyof typeof SEND_METHODS] === null,
  );
  const all = ALL_CHANNELS.filter((c) => !(transient as readonly string[]).includes(c)).sort();
  return { all };
}

/** Sobe o app com uma pasta de dados isolada e devolve os canais registrados. */
function dump(
  dataDir: string,
  extraEnv: Record<string, string> = {},
): {
  invoke: string[];
  send: string[];
  hwAccel?: boolean;
  rec?: Record<string, unknown> | null;
  wa?: Record<string, unknown> | null;
} {
  const out = path.join(tmp, `dump-${Math.random().toString(36).slice(2)}.json`);
  const r = spawnSync(ELECTRON, ['.'], {
    cwd: ROOT,
    env: {
      ...process.env,
      DW_DATA: dataDir,
      KOBI_TEST_IPC_DUMP: out,
      ...extraEnv,
      KOBI_TEST_IPC_WAIT_MS: '7000',
    },
    timeout: 60_000,
    encoding: 'utf8',
  });
  expect(fs.existsSync(out), `o app não gravou o dump (status ${r.status}): ${r.stderr}`).toBe(
    true,
  );
  return JSON.parse(fs.readFileSync(out, 'utf8')) as {
    invoke: string[];
    send: string[];
    hwAccel?: boolean;
    rec?: Record<string, unknown> | null;
    wa?: Record<string, unknown> | null;
  };
}

run('canais IPC com o app em execução (T4.4)', () => {
  const expected = expectedChannels();

  test('contrato registra 169 canais no boot (sem os 2 transitórios do gravador)', () => {
    expect(expected.all).toHaveLength(169);
  });

  test(
    'instalação nova abre direto com os canais do boot (sem tela de login)',
    () => {
      const dir = path.join(tmp, 'novo');
      fs.mkdirSync(dir);
      const r = dump(dir);
      expect([...r.invoke, ...r.send].sort()).toEqual(expected.all);
    },
    TIMEOUT,
  );

  test(
    'modo de compatibilidade (T18.8): com o arquivo modo-compativel o Kobi desliga a aceleração de vídeo',
    () => {
      for (const on of [false, true]) {
        const dir = path.join(tmp, 'compat-' + on);
        fs.mkdirSync(dir);
        if (on) fs.writeFileSync(path.join(dir, 'modo-compativel'), '1');
        expect(dump(dir).hwAccel).toBe(!on);
      }
    },
    TIMEOUT * 2,
  );

  test(
    'gravador de tela (T18.13): grava 2 s pela janela com preload próprio e salva o vídeo',
    () => {
      const dir = path.join(tmp, 'rec');
      fs.mkdirSync(dir);
      fs.writeFileSync(
        path.join(dir, 'data.json'),
        JSON.stringify({
          settings: {
            kobiMigrated: true,
            onboarded: true,
          },
        }),
      );
      const videos = path.join(tmp, 'videos');
      const r = dump(dir, { KOBI_TEST_REC: '1', KOBI_TEST_VIDEOS: videos }).rec;
      expect(r).toMatchObject({ ok: true });
      expect(String(r?.['file'])).toMatch(/Gravação de Tela .+\.(mp4|webm)$/);
      expect(String(r?.['file']).startsWith(path.join(videos, 'OpenKobi'))).toBe(true);
      expect(Number(r?.['size'])).toBeGreaterThan(1000);
    },
    TIMEOUT,
  );

  test(
    'WhatsApp no Kobi (T18.15): com uma página falsa no lugar do WhatsApp Web, conecta e responde na conversa certa',
    () => {
      const dir = path.join(tmp, 'waweb');
      fs.mkdirSync(dir);
      fs.writeFileSync(
        path.join(dir, 'data.json'),
        JSON.stringify({
          settings: {
            kobiMigrated: true,
            onboarded: true,
          },
        }),
      );
      const portFile = path.join(tmp, 'wa-port');
      const gotFile = path.join(tmp, 'wa-got');
      const srv = spawn(process.execPath, [
        path.join(ROOT, 'tests', 'fixtures', 'waweb', 'server.cjs'),
        portFile,
        gotFile,
      ]);
      try {
        const until = Date.now() + 10_000;
        while (!fs.existsSync(portFile) && Date.now() < until)
          Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
        const url = `http://127.0.0.1:${fs.readFileSync(portFile, 'utf8')}/`;
        const wa = dump(dir, { KOBI_TEST_WAWEB_URL: url }).wa;
        expect(wa?.['ready']).toBe(true);
        expect(wa?.['reply']).toEqual({ ok: true, text: 'Respondi Ana Clara no WhatsApp ✅' });
        expect(wa?.['wrong']).toEqual({
          ok: false,
          text: 'Não achei a conversa "Ninguém" no WhatsApp.',
        });
        const got = fs
          .readFileSync(gotFile, 'utf8')
          .trim()
          .split('\n')
          .map((l) => JSON.parse(l) as unknown);
        expect(got).toEqual([{ chat: 'Ana Clara', text: 'oi do Kobi' }]);
      } finally {
        srv.kill();
      }
    },
    TIMEOUT,
  );
});

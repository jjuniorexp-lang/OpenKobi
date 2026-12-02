/** T20.20 (D20.5): o arquivo de cookies do Instagram some ao terminar, no erro e na abertura do app. */
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { createShelf } from '../../src/main/services/shelf';
import { createInstagram } from '../../src/main/services/shelf/instagram';
import { ffmpegSource, ytdlpSource } from '../../src/main/services/shelf/tools';
import { isInstagramLoginUrl } from '../../src/main/windows/security';

let userData = '';
beforeEach(() => {
  userData = fs.mkdtempSync(path.join(os.tmpdir(), 'ig-'));
  // as ferramentas "já baixadas", para o teste não usar a rede
  const bin = path.join(userData, 'bin');
  fs.mkdirSync(bin);
  for (const n of [ytdlpSource('win32').name, ffmpegSource('win32')!.exe])
    fs.writeFileSync(path.join(bin, n), Buffer.alloc(1_100_000));
});
afterEach(() => fs.rmSync(userData, { recursive: true, force: true }));

const left = (): string[] => {
  const d = path.join(userData, 'ig-cookies');
  return fs.existsSync(d) ? fs.readdirSync(d) : [];
};

function setup(end: 'ok' | 'fail' | 'error' | 'throw', cookies = true) {
  let cleared = false;
  const instagram = createInstagram({
    userData: () => userData,
    session: () => ({
      cookies: {
        get: async () =>
          cookies
            ? [
                { name: 'sessionid', value: 's', domain: '.instagram.com' },
                { name: 'outro', value: 'x', domain: '.exemplo.com' },
              ]
            : [],
      },
      clearStorageData: async () => void (cleared = true),
    }),
    createWindow: () => {
      throw new Error('sem janela no teste');
    },
  });
  const seen: { file?: string; text?: string } = {};
  const shelf = createShelf({
    userData: () => userData,
    platform: 'win32',
    instagram,
    spawn: ((_bin: string, args: string[]) => {
      seen.file = args[args.indexOf('--cookies') + 1] as string;
      seen.text = fs.readFileSync(seen.file, 'utf8');
      if (end === 'throw') throw new Error('não abriu');
      const ch = Object.assign(new EventEmitter(), {
        stdout: new EventEmitter(),
        stderr: new EventEmitter(),
        kill: () => undefined,
      });
      setTimeout(() => {
        if (end === 'error') ch.emit('error', new Error('caiu'));
        else ch.emit('close', end === 'ok' ? 0 : 1);
      }, 0);
      return ch;
    }) as never,
  } as never);
  return { instagram, shelf, seen, cleared: () => cleared };
}

describe('cookies do Instagram', () => {
  test.each(['ok', 'fail', 'error'] as const)('apagados quando o download acaba (%s)', async (end) => {
    const { shelf, seen } = setup(end);
    await shelf.youtube('ig:Cabc123', 'video');
    expect(seen.text).toContain('sessionid');
    expect(seen.text).not.toContain('exemplo.com');
    expect(left()).toEqual([]);
  });

  test('apagados quando o yt-dlp nem abre', async () => {
    const { shelf, seen } = setup('throw');
    await expect(shelf.youtube('ig:Cabc123', 'video')).rejects.toThrow('não abriu');
    expect(fs.existsSync(seen.file as string)).toBe(false);
  });

  test('sobra de uma queda sai na abertura do app, e sair limpa a sessão', async () => {
    const { instagram, cleared } = setup('ok');
    await instagram.cookieFile();
    expect(left()).toHaveLength(1);
    instagram.cleanup();
    expect(left()).toEqual([]);
    await instagram.logout();
    expect(cleared()).toBe(true);
  });

  test('sem login nada é escrito', async () => {
    const { shelf } = setup('ok', false);
    expect(await shelf.youtube('ig:Cabc123', 'video')).toEqual({ ok: false, error: 'iglogin' });
    expect(left()).toEqual([]);
  });

  test('a janela de login só navega no Instagram e no Facebook, em https', () => {
    expect(isInstagramLoginUrl('https://www.instagram.com/accounts/login/')).toBe(true);
    expect(isInstagramLoginUrl('https://m.facebook.com/login')).toBe(true);
    for (const u of ['http://instagram.com/', 'https://instagram.com.evil.com/', 'https://evilinstagram.com/', 'file:///c:/x'])
      expect(isInstagramLoginUrl(u), u).toBe(false);
  });
});

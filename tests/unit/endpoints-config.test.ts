import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, test, vi } from 'vitest';
import { endpointsFileCandidates, loadEndpoints } from '../../src/main/config/endpoints';
import {
  EMPTY_ENDPOINTS,
  isAllowedUrl,
  isServerOn,
  resolveEndpoints,
} from '../../src/shared/endpoints';

const ROOT = path.resolve(__dirname, '../..');
const FULL = {
  licenseApi: 'https://licencas.exemplo.test/',
  updateFeed: 'https://exemplo.test/latest.json',
  updatePage: 'https://exemplo.test/',
  checkoutUrl: 'https://pagar.exemplo.test/kobi',
  chromeExtId: 'abcdefghijklmnopabcdefghijklmnop',
};
const files = (content: string | null) => ({
  root: 'C:/app',
  isPackaged: false,
  readFile: (f: string) => {
    if (content === null || !f.replaceAll('\\', '/').endsWith('C:/app/config/endpoints.json'))
      throw new Error('ENOENT');
    return content;
  },
});

describe('endpoints sem configuração (T5.0)', () => {
  test('sem arquivo e sem variáveis: tudo vazio, servidor desligado', () => {
    const e = loadEndpoints({ ...files(null), env: {} });
    expect(e).toEqual(EMPTY_ENDPOINTS);
    expect(isServerOn(e)).toBe(false);
  });

  test('arquivo com campos vazios (o endpoints.example.json) também desliga tudo sem avisos', () => {
    const warn = vi.fn();
    const ex = readFileSync(path.join(ROOT, 'config/endpoints.example.json'), 'utf8');
    expect(loadEndpoints({ ...files(ex), env: {}, warn })).toEqual(EMPTY_ENDPOINTS);
    expect(warn).not.toHaveBeenCalled();
  });

  test('JSON inválido ou não objeto: avisa e segue sem configuração', () => {
    const warn = vi.fn();
    expect(loadEndpoints({ ...files('{ nao é json'), env: {}, warn })).toEqual(EMPTY_ENDPOINTS);
    expect(loadEndpoints({ ...files('[1,2]'), env: {}, warn })).toEqual(EMPTY_ENDPOINTS);
    expect(warn).toHaveBeenCalledTimes(3);
  });
});

describe('endpoints com configuração (T5.0)', () => {
  test('lê o arquivo; tira a barra final da API e aparar espaços', () => {
    const e = loadEndpoints({ ...files(JSON.stringify(FULL)), env: {} });
    expect(e).toEqual({ ...FULL, licenseApi: 'https://licencas.exemplo.test' });
    expect(isServerOn(e)).toBe(true);
  });

  test('campo inválido é descartado com aviso e os outros valem', () => {
    const warn = vi.fn();
    const e = loadEndpoints({
      ...files(JSON.stringify({ ...FULL, updateFeed: 'ftp://x', checkoutUrl: 'não é url' })),
      env: {},
      warn,
    });
    expect(e.updateFeed).toBe('');
    expect(e.checkoutUrl).toBe('');
    expect(e.licenseApi).toBe('https://licencas.exemplo.test');
    expect(warn).toHaveBeenCalledTimes(2);
  });

  test('http só para localhost (servidor de desenvolvimento)', () => {
    expect(isAllowedUrl('http://127.0.0.1:8787')).toBe(true);
    expect(isAllowedUrl('http://localhost:8787/x')).toBe(true);
    expect(isAllowedUrl('http://exemplo.test')).toBe(false);
    expect(isAllowedUrl('https://exemplo.test')).toBe(true);
  });
});

describe('override por variável de ambiente (T5.0)', () => {
  const env = {
    KOBI_LICENSE_API: 'http://127.0.0.1:8787/',
    KOBI_UPDATE_FEED: 'http://127.0.0.1:8787/latest.json',
  };

  test('em dev, a variável vence o arquivo; o que ela não define continua do arquivo', () => {
    const e = loadEndpoints({ ...files(JSON.stringify(FULL)), env });
    expect(e.licenseApi).toBe('http://127.0.0.1:8787');
    expect(e.updateFeed).toBe('http://127.0.0.1:8787/latest.json');
    expect(e.checkoutUrl).toBe(FULL.checkoutUrl);
  });

  test('no app empacotado as variáveis são ignoradas', () => {
    const e = loadEndpoints({ ...files(JSON.stringify(FULL)), isPackaged: true, env });
    expect(e.licenseApi).toBe('https://licencas.exemplo.test');
    expect(e.checkoutUrl).toBe(FULL.checkoutUrl);
  });

  test('variável sozinha (sem arquivo) já liga o servidor', () => {
    expect(isServerOn(loadEndpoints({ ...files(null), env }))).toBe(true);
  });

  test('variável inválida é descartada', () => {
    const warn = vi.fn();
    const e = resolveEndpoints(
      undefined,
      { KOBI_LICENSE_API: 'lixo', KOBI_CHROME_EXT_ID: 'nao-e-id' },
      { allowEnv: true, warn },
    );
    expect(e.licenseApi).toBe('');
    expect(e.chromeExtId).toBe('');
    expect(warn).toHaveBeenCalledTimes(2);
  });

  test('KOBI_ENDPOINTS_FILE só vale em dev e vem primeiro', () => {
    const env2 = { KOBI_ENDPOINTS_FILE: 'D:/meu/endpoints.json' };
    expect(endpointsFileCandidates({ root: 'C:/app', isPackaged: false, env: env2 })[0]).toBe(
      'D:/meu/endpoints.json',
    );
    expect(
      endpointsFileCandidates({
        root: 'C:/app',
        isPackaged: true,
        resourcesPath: 'C:/r',
        env: env2,
      }),
    ).toHaveLength(2);
  });
});

describe('D5: nada do autor original embutido', () => {
  const FORBIDDEN = /hiagorzandonadi|cakto|workers\.dev|kobi-licencas|__WORKERS_SUB__|FQKL5so0nsw/i;
  const skip = new Set(['node_modules', 'out', 'legacy']);
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((n) => {
      const p = path.join(dir, n);
      if (skip.has(n)) return [];
      return statSync(p).isDirectory() ? walk(p) : [p];
    });

  test('src (fora do legado), config de exemplo e package.json não contêm host, checkout nem chave do autor', () => {
    const targets = [
      ...walk(path.join(ROOT, 'src')),
      path.join(ROOT, 'config/endpoints.example.json'),
      path.join(ROOT, 'package.json'),
    ];
    for (const f of targets) expect(readFileSync(f, 'utf8'), f).not.toMatch(FORBIDDEN);
  });
});

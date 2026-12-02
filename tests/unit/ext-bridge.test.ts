/**
 * T18.34: Ponte HTTP local ("Kobi no Chrome", 127.0.0.1:47831) e piloto `browserTask`.
 */
import http from 'node:http';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createToolRunner } from '../../src/main/services/ai/tools';
import { newTurn } from '../../src/main/services/ai/context';
import { createExtBridge, EXT_MAX_BODY } from '../../src/main/services/ext-bridge';
import { DEFAULT_SETTINGS } from '../../src/shared/defaults';

const KOBI_EXT = 'chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const OTHER_EXT = 'chrome-extension://bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';

async function httpReq(
  port: number,
  method: string,
  reqPath: string,
  headers: Record<string, string> = {},
  body?: string,
): Promise<{ status: number; headers: http.IncomingHttpHeaders; text: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { hostname: '127.0.0.1', port, method, path: reqPath, headers },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () =>
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            text: Buffer.concat(chunks).toString('utf8'),
          }),
        );
      },
    );
    req.on('error', (err) => {
      // Ao destruir socket > 2 MB (413), o servidor pode responder 413 antes ou fechar conexão
      if (chunksOrReset(err)) resolve({ status: 413, headers: {}, text: '' });
      else reject(err);
    });
    if (body !== undefined) req.write(body);
    req.end();
  });
}
const chunksOrReset = (e: Error & { code?: string }) =>
  e.code === 'ECONNRESET' || e.code === 'EPIPE';

describe('T18.34: ponte com a extensão Kobi no Chrome (segurança ADR 014 e piloto)', () => {
  const bridges: { stop(): Promise<void> }[] = [];
  afterEach(async () => {
    while (bridges.length) await bridges.pop()!.stop();
  });

  test('recusa pedido sem Origin, origem web ou de outra extensão; nunca devolve wildcard *', async () => {
    let originCfg = '';
    let tokenCfg = '';
    const b = createExtBridge({
      port: 0,
      allowedOrigin: () => originCfg,
      token: () => tokenCfg,
      secrets: () => ({}),
      pollWaitMs: 100,
    });
    bridges.push(b);
    const port = await b.start();
    expect(port).toBeGreaterThan(0);

    // Sem chromeExtId configurado: até chrome-extension:// válido é bloqueado (fail-closed)
    expect((await httpReq(port, 'GET', '/kobi-ext/next', { origin: KOBI_EXT })).status).toBe(403);
    expect((await httpReq(port, 'GET', '/kobi-ext/next')).status).toBe(403);

    originCfg = KOBI_EXT;
    // Sem Origin
    const noOrig = await httpReq(port, 'GET', '/kobi-ext/next');
    expect(noOrig.status).toBe(403);
    expect(noOrig.headers['access-control-allow-origin']).toBeUndefined();

    // Site comum e outra extensão são recusados
    expect((await httpReq(port, 'GET', '/kobi-ext/next', { origin: 'https://evil.com' })).status).toBe(
      403,
    );
    expect((await httpReq(port, 'GET', '/kobi-ext/next', { origin: OTHER_EXT })).status).toBe(403);
    expect((await httpReq(port, 'OPTIONS', '/kobi-ext/next', { origin: OTHER_EXT })).status).toBe(
      403,
    );

    // OPTIONS com Origin exato devolve o próprio Origin (nunca `*`)
    const opt = await httpReq(port, 'OPTIONS', '/kobi-ext/next', { origin: KOBI_EXT });
    expect(opt.status).toBe(204);
    expect(opt.headers['access-control-allow-origin']).toBe(KOBI_EXT);

    // Token opcional: quando configurado, é obrigatório em GET/POST
    tokenCfg = 'segredo-local-kobi';
    expect((await httpReq(port, 'GET', '/kobi-ext/next', { origin: KOBI_EXT })).status).toBe(403);
    expect(
      (
        await httpReq(port, 'GET', '/kobi-ext/next', {
          origin: KOBI_EXT,
          'x-kobi-ext-token': 'errado',
        })
      ).status,
    ).toBe(403);
    const ok = await httpReq(port, 'GET', '/kobi-ext/next', {
      origin: KOBI_EXT,
      'x-kobi-ext-token': tokenCfg,
    });
    expect(ok.status).toBe(200);
    expect(ok.headers['access-control-allow-origin']).toBe(KOBI_EXT);
    expect(JSON.parse(ok.text)).toEqual({ none: true });

    // POST acima de 2 MB é recusado com 413
    const big = await httpReq(
      port,
      'POST',
      '/kobi-ext/result',
      { origin: KOBI_EXT, 'x-kobi-ext-token': tokenCfg, 'content-type': 'application/json' },
      'x'.repeat(EXT_MAX_BODY + 50),
    );
    expect(big.status).toBe(413);
  });

  test('sync respeita ai.perms.web e sem extensão conectada ou chave avisa o usuário', async () => {
    let webEnabled = false;
    const b = createExtBridge({
      port: 0,
      allowedOrigin: () => KOBI_EXT,
      enabled: () => webEnabled,
      secrets: () => ({}),
    });
    bridges.push(b);

    b.sync();
    expect(b.isListening()).toBe(false);
    expect(await b.browserTask('abre youtube')).toContain('desativado');

    webEnabled = true;
    b.sync();
    await vi.waitFor(() => expect(b.isListening()).toBe(true));
    expect(await b.browserTask('abre youtube')).toContain('não está conectada');
  });

  test('integração HTTP + ferramenta `navegador`: abre, clica, digita e devolve o resultado', async () => {
    let clockMs = 100_000;
    const seenCmds: Record<string, unknown>[] = [];
    const pilotSteps = [
      { acao: 'abrir', url: 'https://exemplo.test/busca' },
      { acao: 'digitar', id: 1, texto: 'Kobi', enter: true },
      { acao: 'fim', resposta: 'Abri e pesquisei Kobi no site.' },
    ];

    const b = createExtBridge({
      port: 0,
      allowedOrigin: () => KOBI_EXT,
      token: () => 'tok-int',
      secrets: () => ({ groq: 'g-key' }),
      now: () => clockMs,
      wait: async () => {},
      fetchFn: (async () =>
        Response.json({
          choices: [{ message: { content: JSON.stringify(pilotSteps.shift() ?? { acao: 'fim' }) } }],
        })) as typeof fetch,
    });
    bridges.push(b);
    const port = await b.start();

    // Simula o service worker da extensão em long-poll
    let runExtLoop = true;
    const extWorker = (async () => {
      let step = 0;
      while (runExtLoop) {
        const res = await httpReq(port, 'GET', '/kobi-ext/next', {
          origin: KOBI_EXT,
          'x-kobi-ext-token': 'tok-int',
        });
        if (res.status !== 200) break;
        const cmd = JSON.parse(res.text) as { id?: number; do?: string; none?: boolean };
        if (cmd.none || !cmd.id) continue;
        seenCmds.push(cmd);
        const reply =
          cmd.do === 'snapshot'
            ? {
                id: cmd.id,
                ok: true,
                url: step++ === 0 ? 'chrome://newtab' : 'https://exemplo.test/busca',
                title: 'Busca',
                text: 'Campo de busca',
                els: [{ i: 1, t: 'input Buscar' }],
              }
            : { id: cmd.id, ok: true };
        await httpReq(
          port,
          'POST',
          '/kobi-ext/result',
          {
            origin: KOBI_EXT,
            'x-kobi-ext-token': 'tok-int',
            'content-type': 'application/json',
          },
          JSON.stringify(reply),
        );
      }
    })();

    await vi.waitFor(() => expect(b.extConnected()).toBe(true));

    const S = { ...DEFAULT_SETTINGS, ai: { ...DEFAULT_SETTINGS.ai, perms: { ...DEFAULT_SETTINGS.ai.perms, web: true } } };
    const runner = createToolRunner({
      C: () =>
        ({
          getState: () => ({ settings: S }),
          browserTask: (t: string) => b.browserTask(t),
        }) as never,
      turn: newTurn(),
      isMac: false,
      mac: {} as never,
      shell: { openExternal: vi.fn(), openPath: vi.fn() },
      getPath: () => '',
      spawn: vi.fn() as never,
      execFile: vi.fn() as never,
      fs: {} as never,
      fetchFn: vi.fn() as never,
      env: {},
      homedir: () => '',
      features: { TOOLS: [], run: async () => null } as never,
      perfOn: () => false,
    });

    const out = await runner.runTool('navegador', { tarefa: 'pesquisa Kobi no site' });
    runExtLoop = false;
    await b.stop();
    await extWorker;

    expect(out).toBe('Abri e pesquisei Kobi no site.');
    expect(seenCmds.map((c) => c['do'])).toEqual([
      'snapshot',
      'abrir',
      'snapshot',
      'digitar',
      'snapshot',
    ]);
    expect(seenCmds[3]).toMatchObject({ do: 'digitar', i: 1, text: 'Kobi', enter: true });
    clockMs += 50_000;
    expect(b.extConnected()).toBe(false);
  });

  test('trava de segurança: nunca digita em campo de senha/cartão/CPF e barra URL javascript:', async () => {
    const sentToExt: string[] = [];
    const actions: Record<string, unknown>[] = [
      { acao: 'digitar', id: 7, texto: 'minha-senha-secreta' },
    ];
    const b = createExtBridge({
      port: 0,
      allowedOrigin: () => KOBI_EXT,
      secrets: () => ({ openai: 'o-key' }),
      now: () => 50_000,
      wait: async () => {},
      fetchFn: (async () =>
        Response.json({
          choices: [{ message: { content: JSON.stringify(actions.shift() ?? { acao: 'fim' }) } }],
        })) as typeof fetch,
    });
    bridges.push(b);
    const port = await b.start();

    let stopLoop = false;
    const worker = (async () => {
      while (!stopLoop) {
        const res = await httpReq(port, 'GET', '/kobi-ext/next', { origin: KOBI_EXT });
        const cmd = JSON.parse(res.text || '{}') as { id?: number; do?: string; none?: boolean };
        if (cmd.none || !cmd.id) continue;
        sentToExt.push(String(cmd.do));
        await httpReq(
          port,
          'POST',
          '/kobi-ext/result',
          { origin: KOBI_EXT, 'content-type': 'application/json' },
          JSON.stringify({
            id: cmd.id,
            ok: true,
            url: 'https://banco.exemplo/login',
            title: 'Login',
            text: 'Entre',
            els: [{ i: 7, t: 'input password Senha' }],
          }),
        );
      }
    })();

    await vi.waitFor(() => expect(b.extConnected()).toBe(true));
    const reply = await b.browserTask('faz login com minha senha');
    expect(reply).toContain('pede senha ou dados pessoais');
    expect(sentToExt).toEqual(['snapshot']);

    // URL não http(s) (`javascript:`) é recusada sem mandar `abrir` para a extensão
    sentToExt.length = 0;
    actions.push({ acao: 'abrir', url: 'javascript:alert(1)' }, { acao: 'fim', resposta: 'Bloqueado' });
    const replyUrl = await b.browserTask('abre javascript');
    stopLoop = true;
    await b.stop();
    await worker;

    expect(replyUrl).toBe('Bloqueado');
    expect(sentToExt).toEqual(['snapshot', 'snapshot']);
  });
});

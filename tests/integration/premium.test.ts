/**
 * T19.10: voz J.A.R.V.I.S. contra o servidor de voz FALSO (`scripts/fake-voz-server.mjs`, T19.11): falar em pedaços,
 * cache, erros 402/403/429/404/500, tempo máximo, parar, pré-geração, saldo, compra e privacidade (ADR 018).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest';
import { registerPremiumIpc } from '../../src/main/ipc/premium';
import { IpcRegistry, type IpcMainLike } from '../../src/main/ipc/register';
import { createPremium, type SpeakEvent, type WcLike } from '../../src/main/services/premium';
import { createVozConta, linkOk } from '../../src/main/services/premium/conta';
import { VOZ_DEFAULT_VOICE } from '../../src/shared/voz';

interface Fake {
  url: string;
  state: {
    saldo: number;
    modo: string;
    log: unknown[][];
    textos: string[];
    licencas: Set<string>;
  };
  close(): Promise<void>;
}
const mod = (await import('../../scripts/fake-voz-server.mjs')) as {
  startFakeVoz(o?: Record<string, unknown>): Promise<Fake>;
  fakeMp3(t: string, v?: string, s?: number): Buffer;
};

let root = '';
let srv: Fake;
beforeAll(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'kobi-voz-'));
});
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));
afterEach(async () => {
  await srv?.close();
});

const mkdir = (): string => fs.mkdtempSync(path.join(root, 'u-'));

async function rig(
  o: {
    opts?: Record<string, unknown>;
    license?: { id?: string; device: string };
    premium?: Partial<Parameters<typeof createPremium>[0]>;
  } = {},
) {
  srv = await mod.startFakeVoz(o.opts);
  const dir = mkdir();
  const spent: number[] = [];
  const lic = o.license ?? { id: 'LIC1', device: 'DEV1' };
  const premium = createPremium({
    userDataPath: () => dir,
    server: () => ({ api: srv.url, id: lic.id, device: lic.device }),
    onSpent: (n) => spent.push(n),
    ...o.premium,
  });
  const events: (SpeakEvent & { id: string })[] = [];
  const wc: WcLike = {
    isDestroyed: () => false,
    send: (_c, m) => void events.push(m as never),
  };
  return { premium, dir, spent, events, wc };
}
const bytesOf = (ev: SpeakEvent[]): Buffer =>
  Buffer.concat(ev.filter((e) => e.type === 'chunk').map((e) => Buffer.from(e.data as Buffer)));

describe('falar (premium:speak)', () => {
  test('pelo servidor: áudio em pedaços, fim, gasto no saldo, cache e registro sem o texto', async () => {
    const r = await rig();
    await r.premium.speak(r.wc, 'a1', '  Bom   dia,\n chefe.  ', 'jarvis', 1);
    expect(r.events.map((e) => e.type)).toEqual(['chunk', 'chunk', 'chunk', 'end']);
    expect(bytesOf(r.events)).toEqual(mod.fakeMp3('Bom dia, chefe.', 'jarvis', 1));
    expect(r.events.every((e) => e.id === 'a1')).toBe(true);
    expect(r.spent).toEqual(['Bom dia, chefe.'.length]);
    expect(srv.state.textos).toEqual(['Bom dia, chefe.']); // espaços juntos
    expect(r.premium.ready('Bom dia, chefe.', 'jarvis', 1)).toBe(true);
    // privacidade (ADR 018): o registro local guarda tamanho, tempo, voz e resultado, nunca o texto
    const rec = r.premium.lastLog(1)[0];
    expect(rec).toMatchObject({ chars: 15, ok: true, cache: false, voice: 'jarvis', via: 'servidor' });
    expect(fs.readFileSync(path.join(r.dir, 'voz-premium-log.jsonl'), 'utf8')).not.toContain('chefe');
  });

  test('a mesma fala vem do cache, sem pedir ao servidor; a velocidade é outra fala', async () => {
    const r = await rig();
    await r.premium.speak(r.wc, 'a1', 'Olá', 'jarvis', 1);
    r.events.length = 0;
    await r.premium.speak(r.wc, 'a2', 'Olá', 'jarvis', 1);
    expect(r.events.map((e) => e.type)).toEqual(['chunk', 'end']);
    expect(srv.state.log.filter((l) => l[0] === 'tts')).toHaveLength(1);
    expect(r.premium.lastLog(1)[0]).toMatchObject({ cache: true, ok: true });
    expect(r.premium.ready('Olá', 'jarvis', 1.25)).toBe(false);
    await r.premium.speak(r.wc, 'a3', 'Olá', 'jarvis', 1.25);
    expect(srv.state.log.filter((l) => l[0] === 'tts')).toHaveLength(2);
    expect(srv.state.log.at(-1)).toEqual(['tts', 3, 'jarvis', 1.25, false]);
  });

  test('texto cortado em 520 letras e velocidade entre 0,5 e 2', async () => {
    const r = await rig({ opts: { saldo: 100000 } });
    await r.premium.speak(r.wc, 'a', 'x'.repeat(900), 'jarvis', 9);
    await r.premium.speak(r.wc, 'b', 'oi', 'jarvis', 0.1);
    await r.premium.speak(r.wc, 'c', 'oi2', 'jarvis', undefined);
    expect(srv.state.log.filter((l) => l[0] === 'tts').map((l) => [l[1], l[3]])).toEqual([
      [520, 2],
      [2, 0.5],
      [3, 1],
    ]);
  });

  test.each([
    ['sem créditos', { saldo: 0 }, 402, 'Créditos de voz esgotados'],
    ['licença desconhecida', { licencas: ['OUTRA:X'] }, 403, 'licença não reconhecida'],
    ['fila cheia', { modo: 'lotado' }, 429, 'muitos pedidos ao mesmo tempo'],
    ['voz que não existe', { vozes: ['outra'] }, 404, 'voz não encontrada'],
    ['servidor quebrado', { modo: 'quebrado' }, 500, 'o servidor respondeu 500'],
  ])('%s: avisa o erro e o Kobi cai na voz normal', async (_n, opts, code, msg) => {
    const r = await rig({ opts });
    await r.premium.speak(r.wc, 'e1', 'Olá', 'jarvis', 1);
    expect(r.events).toEqual([{ id: 'e1', type: 'error', error: msg, code, started: false }]);
    expect(r.premium.lastLog(1)[0]).toMatchObject({ ok: false, error: msg, code });
    expect(r.premium.ready('Olá', 'jarvis', 1)).toBe(false);
  });

  test('sem licença neste PC ou sem servidor configurado: nem pede', async () => {
    const a = await rig({ license: { device: 'DEV1' } });
    await a.premium.speak(a.wc, 'a', 'Olá', 'jarvis', 1);
    expect(a.events[0]).toMatchObject({ type: 'error', error: 'voz premium sem licença', code: 0 });
    expect(srv.state.log).toEqual([]);
    await srv.close();
    const dir = mkdir();
    const ev: unknown[] = [];
    const p = createPremium({ userDataPath: () => dir, server: () => ({ api: '', id: 'L', device: 'D' }) });
    await p.speak({ isDestroyed: () => false, send: (_c, m) => void ev.push(m) }, 'b', 'Olá', 'jarvis', 1);
    expect(ev[0]).toMatchObject({ error: 'servidor de voz não configurado' });
  });

  test('sem texto ou sem voz escolhida', async () => {
    const r = await rig();
    await r.premium.speak(r.wc, 'a', '   ', 'jarvis', 1);
    await r.premium.speak(r.wc, 'b', 'oi', '', 1);
    expect(r.events.map((e) => e.error)).toEqual(['sem texto', 'nenhuma voz escolhida']);
    expect(srv.state.log).toEqual([]);
  });

  test('demorou demais sem áudio: desiste no tempo máximo', async () => {
    const r = await rig({ opts: { modo: 'lento' }, premium: { maxWait: 150 } });
    await r.premium.speak(r.wc, 'l', 'Olá', 'jarvis', 1);
    expect(r.events[0]).toMatchObject({ type: 'error', error: 'demorou mais de 0 s', started: false });
  });

  test('o áudio parou no meio: erro com started:true e nada vai para o cache', async () => {
    const r = await rig({ opts: { modo: 'parado' }, premium: { maxWait: 200, gapWait: 200 } });
    await r.premium.speak(r.wc, 'p', 'Olá', 'jarvis', 1);
    expect(r.events.map((e) => e.type)).toEqual(['chunk', 'error']);
    expect(r.events[1]).toMatchObject({ error: 'o áudio parou no meio', started: true });
    expect(r.premium.ready('Olá', 'jarvis', 1)).toBe(false);
  });

  test('resposta sem áudio', async () => {
    const r = await rig({ opts: { modo: 'sem-audio' } });
    await r.premium.speak(r.wc, 's', 'Olá', 'jarvis', 1);
    expect(r.events[0]).toMatchObject({ type: 'error', error: 'veio sem áudio' });
  });

  test('stop(id) aborta a fala em andamento', async () => {
    const r = await rig({ opts: { modo: 'lento' }, premium: { maxWait: 5000 } });
    const p = r.premium.speak(r.wc, 'z', 'Olá', 'jarvis', 1);
    await new Promise((res) => setTimeout(res, 80));
    expect(r.premium.stop('z')).toBe(true);
    await p;
    expect(r.events[0]).toMatchObject({ type: 'error', error: 'parado' });
    expect(r.premium.stop('nao-existe')).toBe(true);
  });

  test('janela fechada no meio: não joga erro', async () => {
    const r = await rig();
    const wc: WcLike = {
      isDestroyed: () => true,
      send: () => {
        throw new Error('janela fechou');
      },
    };
    await expect(r.premium.speak(wc, 'w', 'Olá', 'jarvis', 1)).resolves.toBeUndefined();
    expect(r.premium.ready('Olá', 'jarvis', 1)).toBe(true); // o áudio foi para o cache mesmo assim
  });
});

describe('cache (ADR 018)', () => {
  test('clearCache apaga o áudio das falas', async () => {
    const r = await rig();
    await r.premium.speak(r.wc, 'a', 'Olá', 'jarvis', 1);
    expect(fs.readdirSync(path.join(r.dir, 'voz-premium-cache'))).toHaveLength(1);
    expect(r.premium.clearCache()).toBe(true);
    expect(fs.existsSync(path.join(r.dir, 'voz-premium-cache'))).toBe(false);
    expect(r.premium.ready('Olá', 'jarvis', 1)).toBe(false);
    expect(r.premium.clearCache()).toBe(true); // sem cache: continua true
  });

  test('limite de tamanho: as falas mais antigas saem primeiro', async () => {
    const r = await rig({ premium: { cacheMaxBytes: 1500 } });
    const dir = path.join(r.dir, 'voz-premium-cache');
    fs.mkdirSync(dir, { recursive: true });
    const put = (n: string, age: number): void => {
      const f = path.join(dir, n + '.mp3');
      fs.writeFileSync(f, Buffer.alloc(600, 1));
      const t = new Date(Date.now() - age * 1000);
      fs.utimesSync(f, t, t);
    };
    put('velha', 30);
    put('meio', 20);
    put('nova', 10);
    put('novissima', 1);
    r.premium.trim();
    expect(fs.readdirSync(dir).sort()).toEqual(['novissima.mp3', 'nova.mp3'].sort());
  });
});

describe('pré-geração (prefetch) e ready', () => {
  test('gera todas as falas no cache, sem mandar áudio a janela nenhuma', async () => {
    const r = await rig();
    await r.premium.prefetch(['um', 'dois', 'três'], 'jarvis', 1, 1);
    for (const t of ['um', 'dois', 'três']) expect(r.premium.ready(t, 'jarvis', 1)).toBe(true);
    expect(srv.state.log.filter((l) => l[0] === 'tts').every((l) => l[4] === true)).toBe(true); // `pre`
    expect(r.events).toEqual([]);
  });

  test('uma fala que falhou tenta de novo (fila cheia) e o gate pode desistir', async () => {
    const r = await rig({
      opts: { modo: 'lotado' },
      premium: { sleep: async () => void (srv.state.modo = 'ok') },
    });
    await r.premium.prefetch(['um'], 'jarvis', 1, 1);
    expect(r.premium.ready('um', 'jarvis', 1)).toBe(true);
    expect(srv.state.log.filter((l) => l[0] === 'tts')).toHaveLength(2);
    const asked: number[] = [];
    await r.premium.prefetch(['a', 'b', 'c'], 'jarvis', 1, 1, async (k) => (asked.push(k), k < 1));
    expect(asked).toEqual([0, 1]);
    expect(r.premium.ready('a', 'jarvis', 1)).toBe(true);
    expect(r.premium.ready('b', 'jarvis', 1)).toBe(false);
  });
});

describe('saldo e compra (voz:conta e voz:comprar)', () => {
  function conta(opts: { ligar?: () => void; origins?: string[] } = {}) {
    const out = {
      opened: [] as string[],
      panel: [] as unknown[][],
      notch: [] as unknown[],
      ligados: 0,
      tick: undefined as undefined | (() => void | Promise<void>),
      cleared: 0,
      t: 0,
    };
    const svc = createVozConta({
      server: () => ({ api: srv.url, id: 'LIC1', device: 'DEV1' }),
      linkOrigins: () => opts.origins ?? [],
      openLink: (u) => void out.opened.push(u),
      toPanel: (c, m) => void out.panel.push([c, m]),
      notch: (m) => void out.notch.push(m),
      ligar: () => void out.ligados++,
      now: () => out.t,
      setInterval: (f) => ((out.tick = f), 1),
      clearInterval: () => void out.cleared++,
    });
    return { svc, out };
  }

  test('voz:conta: saldo; licença errada; servidor fora do ar', async () => {
    srv = await mod.startFakeVoz({ saldo: 1500, fala: 150 });
    const { svc } = conta();
    expect(await svc.conta()).toEqual({ ok: true, chars: 1500, falas: 10, fala: 150 });
    srv.state.licencas.clear();
    expect(await svc.conta()).toEqual({ ok: false, error: 'licenca' });
    await srv.close();
    expect(await svc.conta()).toEqual({ ok: false, error: 'offline' });
  });

  test('voz:comprar: abre o link, confere o saldo a cada 5 s e libera a voz quando sobe', async () => {
    srv = await mod.startFakeVoz({ saldo: 0, fala: 150 });
    const { svc, out } = conta({ origins: ['https://licencas.test'] });
    // o link do servidor falso é de outro lugar (https, mas não confiável): recusado
    expect(await svc.comprar('p10')).toEqual({ ok: false, error: 'offline' });
    expect(out.opened).toEqual([]);
    const ok = conta({ origins: ['https://pagamento.fake.test'] });
    expect(await ok.svc.comprar('p10')).toEqual({ ok: true });
    expect(ok.out.opened).toEqual(['https://pagamento.fake.test/checkout/p10']);
    await ok.out.tick?.(); // ainda não pagou
    expect(ok.out.ligados).toBe(0);
    await fetch(srv.url + '/fake/pagar', { method: 'POST', body: JSON.stringify({ pacote: 'p10' }) });
    await ok.out.tick?.();
    expect(ok.out.ligados).toBe(1);
    expect(ok.out.panel).toEqual([['voz', { conta: { ok: true, chars: 1500, falas: 10, fala: 150 }, liberada: 10 }]]);
    expect(JSON.stringify(ok.out.notch)).toContain('Voz do J.A.R.V.I.S. liberada! Você tem 10 falas.');
    expect(ok.out.cleared).toBe(1);
  });

  test('pacote que não existe, licença errada e 20 minutos sem pagar', async () => {
    srv = await mod.startFakeVoz({ saldo: 100 });
    const a = conta({ origins: ['https://pagamento.fake.test'] });
    expect(await a.svc.comprar('xyz')).toEqual({ ok: false, error: 'pacote' });
    expect(await a.svc.comprar('')).toEqual({ ok: false, error: 'pacote' });
    expect(a.out.opened).toEqual([]);
    await a.svc.comprar('p10');
    a.out.t = 20 * 60e3 + 1;
    await a.out.tick?.();
    expect(a.out.ligados).toBe(0);
    expect(a.out.cleared).toBeGreaterThan(0); // parou de conferir
    srv.state.licencas.clear();
    expect(await a.svc.comprar('p10')).toEqual({ ok: false, error: 'licenca' });
  });

  test('o link só abre se for https e de origem confiável (segurança da F16)', () => {
    const o = ['https://licencas.test', 'https://loja.test/checkout'];
    expect(linkOk('https://licencas.test/pagar?x=1', o)).toBe(true);
    expect(linkOk('https://loja.test/outro', o)).toBe(true);
    expect(linkOk('https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=1', o)).toBe(true);
    expect(linkOk('http://licencas.test/pagar', o)).toBe(false);
    expect(linkOk('https://evil.test/pagar', o)).toBe(false);
    expect(linkOk('https://mercadopago.com.evil.test/x', o)).toBe(false);
    expect(linkOk('javascript:alert(1)', o)).toBe(false);
    expect(linkOk('', o)).toBe(false);
    expect(linkOk(undefined, [''])).toBe(false);
  });
});

describe('canais IPC da voz', () => {
  type L = (e: { sender: unknown }, ...a: unknown[]) => unknown;
  test('speak/stop/ready/hasKey/conta/comprar, com validação dos argumentos', async () => {
    srv = await mod.startFakeVoz({ saldo: 1000 });
    const handlers = new Map<string, L>();
    const ipcMain: IpcMainLike = {
      handle: (c, l) => void handlers.set(c, l),
      on: (c, l) => void handlers.set(c, l),
    };
    const dir = mkdir();
    const premium = createPremium({
      userDataPath: () => dir,
      server: () => ({ api: srv.url, id: 'LIC1', device: 'DEV1' }),
    });
    const calls: string[] = [];
    registerPremiumIpc(new IpcRegistry(ipcMain, { warn: () => {} }), {
      premium,
      conta: {
        conta: async () => ({ ok: true }),
        comprar: async (p: unknown) => (calls.push('comprar:' + String(p)), { ok: true }),
        stopPolling: () => undefined,
      } as never,
      voice: () => ({ premiumVoice: 'outra', premiumSpeed: 1.5 }),
    });
    const events: unknown[] = [];
    const sender = { isDestroyed: () => false, send: (_c: string, m: unknown) => void events.push(m) };
    const e = { sender };
    expect(await handlers.get('premium:speak')?.(e, 'x1', 'Olá', VOZ_DEFAULT_VOICE, 1)).toBe(true);
    await new Promise((r) => setTimeout(r, 300));
    expect((events.at(-1) as { type: string }).type).toBe('end');
    expect(await handlers.get('premium:ready')?.(e, 'Olá')).toBe(false); // a voz/velocidade das Configurações são outras
    expect(premium.ready('Olá', 'outra', 1.5)).toBe(false);
    expect(await handlers.get('premium:hasKey')?.(e)).toBe(false);
    expect(await handlers.get('premium:stop')?.(e, 'x1')).toBe(true);
    expect(await handlers.get('voz:conta')?.(e)).toEqual({ ok: true });
    expect(await handlers.get('voz:limparCache')?.(e)).toBe(true);
    await handlers.get('voz:comprar')?.(e, 'p10');
    expect(calls).toEqual(['comprar:p10']);
    await expect(Promise.resolve().then(() => handlers.get('premium:speak')?.(e, 1, 'oi'))).rejects.toThrow(
      /argumentos inválidos/,
    );
    await expect(Promise.resolve().then(() => handlers.get('voz:comprar')?.(e, 5))).rejects.toThrow(
      /argumentos inválidos/,
    );
  });
});

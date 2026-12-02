#!/usr/bin/env node
/**
 * Servidor de voz FALSO (T19.11, ADR 018): a especificação executável das rotas `/voz/*` e `/sair` que o Kobi-ts
 * espera do servidor do dono (ver `docs/SERVIDORES.md`). Guarda tudo na memória, não fala com provedor nenhum e o
 * "áudio" é um MP3 de mentira (bytes determinísticos). Serve para testar o app e para o dono conferir o contrato.
 *
 * Uso na linha de comando:
 *   node scripts/fake-voz-server.mjs [--port 8790] [--licenca ID:DEVICE] [--saldo 3000] [--fala 150]
 *   KOBI_LICENSE_API=http://127.0.0.1:8790 npm run dev        (o app passa a usar este servidor)
 *
 * Uso nos testes: `const s = await startFakeVoz({ saldo: 1000 }); … await s.close();`
 *
 * Comportamentos de teste (campo `modo`, ou `POST /fake/modo {modo}`): 'ok' (padrão), 'lento' (espera 5 s antes do
 * áudio), 'parado' (manda um pedaço e para no meio), 'lotado' (429), 'quebrado' (500), 'sem-audio' (200 vazio).
 */
import { createHash } from 'node:crypto';
import http from 'node:http';
import { setTimeout } from 'node:timers';
import { pathToFileURL } from 'node:url';

/** Bytes do "MP3": determinísticos por (voz, velocidade, texto), com cabeçalho ID3 só para parecer áudio. */
export function fakeMp3(text, voice = 'jarvis', speed = 1) {
  const seed = createHash('sha256').update(`${voice}@${speed}\n${text}`).digest();
  const n = 600 + (text.length % 400);
  const out = Buffer.alloc(n);
  Buffer.from('ID3\x03\x00\x00\x00\x00\x00\x00').copy(out);
  for (let i = 10; i < n; i++) out[i] = seed[i % seed.length] ^ (i & 0xff);
  return out;
}

export async function startFakeVoz(opts = {}) {
  const state = {
    /** licenças aceitas: `id:device` */
    licencas: new Set(opts.licencas ?? ['LIC1:DEV1']),
    saldo: opts.saldo ?? 3000, // em caracteres
    fala: opts.fala ?? 150, // caracteres de uma "fala" (só para a conta da tela)
    modo: opts.modo ?? 'ok',
    vozes: new Set(opts.vozes ?? ['jarvis']),
    /** pacotes à venda: id → caracteres */
    pacotes: opts.pacotes ?? { p10: 1500, p50: 7500 },
    pendentes: new Map(),
    /** tudo que o app pediu, na ordem (sem o texto das falas: só o tamanho) */
    log: [],
    /** o texto das falas pedidas, só para os testes conferirem (o servidor real decide o que guardar) */
    textos: [],
    pcs: new Set(opts.pcs ?? ['DEV1']),
  };
  const lic = (b) => state.licencas.has(`${b.id}:${b.device}`);
  const json = (res, code, body, headers = {}) => {
    res.writeHead(code, { 'content-type': 'application/json', ...headers });
    res.end(JSON.stringify(body));
  };
  const read = (req) =>
    new Promise((ok) => {
      let s = '';
      req.on('data', (c) => (s += c));
      req.on('end', () => {
        try {
          ok(s ? JSON.parse(s) : {});
        } catch {
          ok({});
        }
      });
    });

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const b = req.method === 'POST' ? await read(req) : {};
    // ---- controle do teste (não existe no servidor real) ----
    if (url.pathname === '/fake/modo') {
      state.modo = b.modo;
      return json(res, 200, { ok: true });
    }
    if (url.pathname === '/fake/pagar') {
      // simula o pagamento confirmado do pacote
      const n = state.pacotes[b.pacote] ?? 0;
      state.saldo += n;
      return json(res, 200, { ok: true, saldo: state.saldo });
    }
    if (url.pathname === '/fake/estado') return json(res, 200, { saldo: state.saldo, log: state.log, modo: state.modo });

    // ---- contrato do app ----
    if (req.method !== 'POST') return json(res, 404, { error: 'rota' });
    if (url.pathname === '/voz/conta') {
      state.log.push(['conta']);
      if (!lic(b)) return json(res, 403, { ok: false, error: 'licenca' });
      return json(res, 200, {
        ok: true,
        chars: state.saldo,
        falas: Math.floor(state.saldo / state.fala),
        fala: state.fala,
      });
    }
    if (url.pathname === '/voz/comprar') {
      state.log.push(['comprar', b.pacote]);
      if (!lic(b)) return json(res, 403, { ok: false, error: 'licenca' });
      if (!(b.pacote in state.pacotes)) return json(res, 200, { ok: false, error: 'pacote' });
      // o link é de pagamento externo (https): aqui é um endereço de mentira
      return json(res, 200, { ok: true, link: `https://pagamento.fake.test/checkout/${b.pacote}` });
    }
    if (url.pathname === '/voz/tts') {
      const text = String(b.text ?? '');
      state.log.push(['tts', text.length, b.voice, b.speed, !!b.pre]);
      state.textos.push(text);
      if (!lic(b)) return json(res, 403, { error: 'licenca' });
      if (state.modo === 'quebrado') return json(res, 500, { error: 'falha' });
      if (state.modo === 'lotado') return json(res, 429, { error: 'fila cheia' });
      if (!text || !state.vozes.has(b.voice)) return json(res, 404, { error: 'voz' });
      if (state.saldo < text.length) return json(res, 402, { error: 'creditos' });
      const mp3 = fakeMp3(text, b.voice, b.speed);
      state.saldo -= text.length;
      res.writeHead(200, { 'content-type': 'audio/mpeg', 'x-custo': String(text.length) });
      if (state.modo === 'sem-audio') return res.end();
      if (state.modo === 'lento') await new Promise((r) => setTimeout(r, 5000));
      // em pedaços, como o servidor real faz com o áudio do provedor
      const parte = Math.ceil(mp3.length / 3);
      res.write(mp3.subarray(0, parte));
      if (state.modo === 'parado') return; // nunca termina: o app desiste sozinho
      await new Promise((r) => setTimeout(r, 5));
      res.write(mp3.subarray(parte, parte * 2));
      await new Promise((r) => setTimeout(r, 5));
      return res.end(mp3.subarray(parte * 2));
    }
    if (url.pathname === '/sair') {
      state.log.push(['sair', b.alvo ?? null]);
      if (!lic(b)) return json(res, 403, { error: 'licenca' });
      return json(res, 200, { ok: true, eu: !b.alvo });
    }
    return json(res, 404, { error: 'rota' });
  });

  await new Promise((r) => server.listen(opts.port ?? 0, '127.0.0.1', r));
  const port = server.address().port;
  return {
    url: `http://127.0.0.1:${port}`,
    state,
    close: () => {
      server.closeAllConnections?.();
      return new Promise((r) => server.close(() => r()));
    },
  };
}

// linha de comando
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const arg = (n, d) => {
    const i = process.argv.indexOf('--' + n);
    return i > 0 ? process.argv[i + 1] : d;
  };
  const s = await startFakeVoz({
    port: Number(arg('port', 8790)),
    saldo: Number(arg('saldo', 3000)),
    fala: Number(arg('fala', 150)),
    licencas: [arg('licenca', 'LIC1:DEV1')],
  });
  console.log(`Servidor de voz falso em ${s.url} (licença ${arg('licenca', 'LIC1:DEV1')}, saldo ${s.state.saldo} caracteres)`);
}

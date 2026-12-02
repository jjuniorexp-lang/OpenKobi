/**
 * Celular (conversão de phone.js): página do Kobi na rede local (QR Code), calendário para o iPhone e leitura
 * do Google Agenda (iCal). PARIDADE TOTAL com o 4.9.8, inclusive o que é inseguro (D3, ver docs/SEGURANCA.md):
 *  - o servidor escuta em `0.0.0.0` (toda a rede), HTTP na 8766 e HTTPS autoassinado na 8767;
 *  - o token vai na query (`?k=`), em HTTP puro, e todas as rotas são GET/POST com ele;
 *  - `/api/say` dá acesso às mesmas ferramentas da IA; o certificado em `phone-cert.json` fica em texto puro.
 * As correções ficam para a F16.
 */
import crypto from 'node:crypto';
import dgramNode from 'node:dgram';
import fsNode from 'node:fs';
import httpNode, { type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import httpsNode from 'node:https';
import { createRequire } from 'node:module';
import osNode from 'node:os';
import path from 'node:path';
import { OTHER } from '../../../shared/endpoints';
import type { ChatMsg, State } from '../../../shared/types/state';
import { sealSecret, unsealSecret, type SafeStorageLike } from '../secrets';
import { buildICS, expandEvents, googleAddUrl, parseICS } from './ics';

export const PORT = 8766;

/** O que o phone.js original recebia em `init(ctx)` (o `ctx` do main.js). */
export interface PhoneCtx {
  getState(): State;
  getChat?(): ChatMsg[];
  apply(type: string, payload?: unknown): void;
  setEvents(list: unknown[]): void;
  music: { get(): unknown };
  sysInfo(): unknown;
  musicCmd(c: string): void;
  notifyPhone(t: string): void;
  phoneAudio?(buf: Buffer): void;
  phoneMic?(text: string | null, wake: boolean): void;
  chat(text: string, from: string): Promise<{ text: string; mood?: string }>;
}

export interface PhoneDeps {
  userDataPath: () => string;
  /** Pasta de `phone.html` e `kobi.js` (as páginas do celular). */
  pagesDir: string;
  fs?: Pick<typeof fsNode, 'readFileSync' | 'writeFileSync'>;
  os?: Pick<typeof osNode, 'networkInterfaces'>;
  dgram?: Pick<typeof dgramNode, 'createSocket'>;
  http?: Pick<typeof httpNode, 'createServer'>;
  https?: Pick<typeof httpsNode, 'createServer'>;
  qrcode?: { toDataURL(text: string, o: object): Promise<string> };
  selfsigned?: { generate(attrs: object[], o: object): { private: string; cert: string } };
  fetchFn?: typeof fetch;
  now?: () => number;
  /** Portas (8766 e 8767 por padrão; os testes usam outras). */
  ports?: { http: number; https: number };
  /** Endereço de escuta: `0.0.0.0`, como no original. */
  host?: string;
  setTimeout?: (fn: () => void, ms: number) => unknown;
  /** T16.2: cifra chave privada de `phone-cert.json` e decifra `phone.token`/`gcal.ics`. */
  safeStorage?: SafeStorageLike;
}

const nodeRequire = createRequire(import.meta.url ?? __filename);

export const deviceOf = (ua: string): string =>
  /iPhone/i.test(ua)
    ? 'iPhone'
    : /iPad/i.test(ua)
      ? 'iPad'
      : /Android/i.test(ua)
        ? 'Android'
        : /Macintosh/i.test(ua)
          ? 'Mac'
          : /Windows/i.test(ua)
            ? 'Windows'
            : 'celular';

export function createPhone(deps: PhoneDeps) {
  const io = deps.fs ?? fsNode;
  const net = deps.os ?? osNode;
  const now = deps.now ?? Date.now;
  const ports = deps.ports ?? { http: PORT, https: PORT + 1 };
  const host = deps.host ?? '0.0.0.0';
  const later = deps.setTimeout ?? ((fn, ms) => setTimeout(fn, ms));
  const doFetch = deps.fetchFn ?? fetch;
  const http = deps.http ?? httpNode;
  const https = deps.https ?? httpsNode;

  let C: PhoneCtx;
  let server: Server | null = null;
  let server2: httpsNode.Server | null = null;
  /** Quando o iPhone/celular busca a agenda ou abre a página (mostra "Conectado" no PC). */
  const seen = { ics: 0, icsDevice: '', page: 0, pageDevice: '', mic: 0 };
  let seenSavedAt = 0;

  /**
   * 4.9.22 (phone.js:27-60): IP da placa que sai para a internet. "Conectar" um socket UDP não manda nada pela
   * rede, só pergunta ao sistema qual placa ele usaria; evita o QR apontar para VPN, Radmin, Hamachi ou
   * adaptador virtual. O original atualiza a cada 60 s num `setInterval`; aqui a atualização roda sob demanda
   * (no máximo 1 por minuto), sem timer.
   */
  let routeIP = '';
  let routeAt = -Infinity;
  function refreshRouteIP(): void {
    routeAt = now();
    try {
      const s = (deps.dgram ?? dgramNode).createSocket('udp4');
      const close = (): void => {
        try {
          s.close();
        } catch {
          // já fechado
        }
      };
      s.on('error', close);
      s.connect(53, '1.1.1.1', () => {
        try {
          const a = s.address().address;
          if (a && !/^(0\.|127\.)/.test(a)) routeIP = a;
        } catch {
          // socket sem endereço: fica o IP anterior
        }
        close();
      });
    } catch {
      // sem rede ou UDP bloqueado: lanIP cai na lista de placas
    }
  }
  const VIRTUAL =
    /vEthernet|VirtualBox|VMware|WSL|Hyper-V|Loopback|Bluetooth|Radmin|Hamachi|ZeroTier|Tailscale|\bTAP\b|\bTUN\b|OpenVPN|WireGuard|NordLynx|ProtonVPN|Npcap|Docker/i;
  function lanIP(): string {
    if (now() - routeAt > 60e3) refreshRouteIP();
    const nets = net.networkInterfaces();
    const cands: { name: string; ip: string; pri: number; lan: number }[] = [];
    for (const [name, list] of Object.entries(nets))
      for (const n of list || []) {
        if (n.family !== 'IPv4' || n.internal) continue;
        if (VIRTUAL.test(name)) continue;
        if (/^169\.254\./.test(n.address)) continue; // sem rede (APIPA)
        cands.push({
          name,
          ip: n.address,
          pri: /wi-?fi|wlan|wireless|ethernet/i.test(name) ? 0 : 1,
          lan: /^192\.168\./.test(n.address)
            ? 0
            : /^10\./.test(n.address)
              ? 1
              : /^172\.(1[6-9]|2\d|3[01])\./.test(n.address)
                ? 2
                : 3,
        });
      }
    if (routeIP && cands.some((c) => c.ip === routeIP)) return routeIP; // a placa da internet, se for uma placa de verdade
    cands.sort((a, b) => a.pri - b.pri || a.lan - b.lan);
    return cands[0] ? cands[0].ip : '127.0.0.1';
  }

  const readSecret = (val: unknown): string =>
    deps.safeStorage ? unsealSecret(deps.safeStorage, val).value : String(val || '');

  /** Token de acesso (9 bytes aleatórios em base64url), criado na primeira vez. */
  function token(): string {
    let plain = readSecret(C.getState().settings.phone.token);
    if (!plain) {
      plain = crypto.randomBytes(9).toString('base64url');
      C.apply('settings', {
        phone: { token: deps.safeStorage ? sealSecret(deps.safeStorage, plain) : plain },
      });
    }
    return plain;
  }

  function urls() {
    const t = token();
    const base = `http://${lanIP()}:${ports.http}`;
    return {
      page: `${base}/?k=${t}`,
      mic: `https://${lanIP()}:${ports.https}/?k=${t}&tab=mic`,
      ics: `webcal://${lanIP()}:${ports.http}/kobi.ics?k=${t}`,
      icsHttp: `${base}/kobi.ics?k=${t}`,
    };
  }

  /** Certificado próprio (chave privada cifrada com `safeStorage` em `phone-cert.json`). */
  function certFor(): { key: string; cert: string; until: number } {
    const file = path.join(deps.userDataPath(), 'phone-cert.json');
    try {
      const c = JSON.parse(String(io.readFileSync(file, 'utf8'))) as {
        key?: string;
        cert?: string;
        until?: number;
      };
      if (c.key && c.cert && (c.until as number) > now() + 864e5 * 30) {
        if (deps.safeStorage) {
          const dec = unsealSecret(deps.safeStorage, c.key);
          if (dec.value) {
            // T16.2: migra chave privada legada em texto puro para `safeStorage`
            if (dec.wasPlain && deps.safeStorage.isEncryptionAvailable()) {
              try {
                io.writeFileSync(
                  file,
                  JSON.stringify({
                    key: sealSecret(deps.safeStorage, dec.value),
                    cert: c.cert,
                    until: c.until,
                  }),
                );
              } catch {
                // pasta sem permissão: mantém certificado decifrado só em memória
              }
            }
            return { key: dec.value, cert: c.cert, until: c.until as number };
          }
        } else return c as { key: string; cert: string; until: number };
      }
    } catch {
      // sem certificado ou ilegível: gera outro
    }
    const ss =
      deps.selfsigned ?? (nodeRequire('selfsigned') as NonNullable<PhoneDeps['selfsigned']>);
    const pems = ss.generate([{ name: 'commonName', value: 'OpenKobi no seu PC' }], {
      days: 3650,
      keySize: 2048,
      algorithm: 'sha256',
    });
    const until = now() + 864e5 * 3650;
    const c = { key: pems.private, cert: pems.cert, until };
    try {
      io.writeFileSync(
        file,
        JSON.stringify({
          key: deps.safeStorage ? sealSecret(deps.safeStorage, pems.private) : pems.private,
          cert: pems.cert,
          until,
        }),
      );
    } catch {
      // pasta de dados sem permissão ou safeStorage indisponível: o certificado só vale nesta sessão
    }
    return c;
  }

  async function qr(text: string): Promise<string> {
    const QR = deps.qrcode ?? (nodeRequire('qrcode') as NonNullable<PhoneDeps['qrcode']>);
    return QR.toDataURL(text, {
      margin: 1,
      width: 360,
      color: { dark: '#0b0b10', light: '#ffffff' },
    });
  }

  /** Lê os iCal secretos (um link por linha, ou separados por espaço, vírgula ou ponto e vírgula) e junta os eventos dos próximos 30 dias. */
  async function syncGoogle(): Promise<{
    ok: boolean;
    error?: string;
    count?: number;
    calendars?: number;
    failed?: number;
  }> {
    const S = C.getState();
    const raw = readSecret(S.settings.gcal.ics).trim();
    if (!raw) return { ok: false, error: 'Cole o endereço secreto iCal da sua agenda.' };
    const bad = (u: string): boolean =>
      !/^https:\/\/[^\s/]+\/\S+/i.test(u) ||
      /^https:\/\/(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(u);
    const urls = [
      ...new Set(
        raw
          .split(/[\s,;]+/)
          .map((u) => u.trim().replace(/^webcal:\/\//i, 'https://')) // links do iCloud/Outlook às vezes vêm como webcal://
          .filter(Boolean),
      ),
    ].slice(0, 40);
    if (!urls.length || urls.every(bad))
      return { ok: false, error: 'Cole o link iCal (.ics) da agenda: Google, Outlook ou iCloud.' };
    const from = now() - 864e5;
    const to = now() + 30 * 864e5;
    const res = await Promise.all(
      urls
        .filter((u) => !bad(u))
        .map(async (url): Promise<{ evs?: ReturnType<typeof expandEvents>; err?: string }> => {
          try {
            const r = await doFetch(url, { signal: AbortSignal.timeout(15000) });
            if (!r.ok) throw new Error('HTTP ' + r.status);
            const txt = await r.text();
            if (!/BEGIN:VCALENDAR/.test(txt)) throw new Error('esse link não é de uma agenda (.ics)');
            return { evs: expandEvents(parseICS(txt), from, to) };
          } catch (e) {
            return { err: String((e as Error).message || e) };
          }
        }),
    );
    const okN = res.filter((x) => x.evs).length;
    if (!okN) return { ok: false, error: 'Não consegui ler a agenda: ' + (res[0] && res[0].err) };
    const seenIds = new Set<string>();
    const list = res
      .flatMap((x) => x.evs || [])
      .sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime())
      .map((e) => ({
        id: 'g-' + (e.uid || e.title) + '-' + e.start,
        title: e.title || '(sem título)',
        start: e.start,
        end: e.end,
        allDay: e.allDay,
        location: e.location || undefined,
      }))
      .filter((e) => !seenIds.has(e.id) && seenIds.add(e.id))
      .slice(0, 300); // o mesmo evento em duas agendas aparece uma vez só
    C.setEvents(list);
    C.apply('settings', { gcal: { lastSync: now() } });
    return { ok: true, count: list.length, calendars: okN, failed: res.length - okN };
  }

  /** `phone.html` com nome do assistente e nonce de CSP por resposta (T16.5 / T16.7). */
  function phonePage(S: State, nonce: string): string {
    const name = String(S.settings.notchName || 'OpenKobi').replace(/[<>&"]/g, '');
    return String(io.readFileSync(path.join(deps.pagesDir, 'phone.html'), 'utf8'))
      .split('__NAME__')
      .join(name)
      .split('__CSP_NONCE__')
      .join(nonce)
      .split('__TOKEN__')
      .join('');
  }

  function phoneCspHeader(nonce: string): string {
    return `default-src 'self'; script-src 'self' 'nonce-${nonce}'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'`;
  }

  /** No máximo uma vez por minuto grava "visto" nos settings. */
  function saveSeen(): void {
    const t = now();
    if (t - seenSavedAt < 60000) return;
    seenSavedAt = t;
    try {
      C.apply('settings', {
        phone: {
          seenIcs: seen.ics || undefined,
          seenIcsDevice: seen.icsDevice || undefined,
          seenPage: seen.page || undefined,
          seenPageDevice: seen.pageDevice || undefined,
        },
      });
    } catch {
      // gravação dos "vistos" é só informativa
    }
  }

  function status() {
    const p = C.getState().settings.phone || {};
    return {
      ics: seen.ics || p.seenIcs || 0,
      icsDevice: seen.icsDevice || p.seenIcsDevice || '',
      page: seen.page || p.seenPage || 0,
      pageDevice: seen.pageDevice || p.seenPageDevice || '',
      mic: seen.mic || 0,
      https: !!server2,
    };
  }

  const authFails = new Map<string, { n: number; resetAt: number; blockedUntil: number }>();

  const timingSafeToken = (provided: string, expected: string): boolean => {
    if (!provided || !expected) return false;
    const a = Buffer.from(provided, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length) {
      crypto.timingSafeEqual(b, b);
      return false;
    }
    return crypto.timingSafeEqual(a, b);
  };

  const extractHeaderOrCookieToken = (req: IncomingMessage): string => {
    const xTok = req.headers['x-kobi-token'];
    if (typeof xTok === 'string' && xTok.trim()) return xTok.trim();
    const auth = String(req.headers['authorization'] || '');
    if (/^Bearer\s+/i.test(auth)) return auth.replace(/^Bearer\s+/i, '').trim();
    const cookie = String(req.headers['cookie'] || '');
    for (const part of cookie.split(';')) {
      const idx = part.indexOf('=');
      if (idx > 0 && part.slice(0, idx).trim() === 'kobi_tok') {
        try {
          return decodeURIComponent(part.slice(idx + 1).trim());
        } catch {
          return part.slice(idx + 1).trim();
        }
      }
    }
    return '';
  };

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const u = new URL(req.url as string, 'http://x');
    const S = C.getState();
    const expected = readSecret(S.settings.phone.token);
    const ip = String(req.socket?.remoteAddress || 'unknown');
    const tNow = now();
    const rec = authFails.get(ip);
    if (rec && rec.blockedUntil > tNow) {
      res.writeHead(429, {
        'Content-Type': 'text/plain; charset=utf-8',
        'Retry-After': '300',
      });
      res.end('Muitas tentativas. Aguarde alguns minutos.');
      return;
    }

    const qTok = u.searchParams.get('k') || '';
    const hdrTok = extractHeaderOrCookieToken(req);
    const allowQueryBootstrap = u.pathname === '/' || u.pathname === '/kobi.ics';
    const okHdr = timingSafeToken(hdrTok, expected);
    const okQuery = allowQueryBootstrap && timingSafeToken(qTok, expected);

    if (!okHdr && !okQuery) {
      if (authFails.size > 500) authFails.clear();
      const cur = rec && rec.resetAt > tNow ? rec : { n: 0, resetAt: tNow + 60e3, blockedUntil: 0 };
      cur.n++;
      if (cur.n >= 10) cur.blockedUntil = tNow + 5 * 60e3;
      authFails.set(ip, cur);
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Acesso negado. Escaneie o QR Code no OpenKobi.');
      return;
    }
    authFails.delete(ip);

    // Bootstrap de QR em GET /: troca `?k=` por cookie HttpOnly e redireciona tirando o token da URL
    if (u.pathname === '/' && req.method === 'GET' && qTok) {
      const nextLoc = u.searchParams.get('tab') === 'mic' ? '/?tab=mic' : '/';
      res.writeHead(302, {
        Location: nextLoc,
        'Set-Cookie': `kobi_tok=${encodeURIComponent(expected)}; HttpOnly; SameSite=Strict; Path=/`,
        'Cache-Control': 'no-store',
      });
      res.end();
      return;
    }
    const json = (o: unknown): void => {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(o));
    };
    const body = (): Promise<Record<string, unknown>> =>
      new Promise((r) => {
        let b = '';
        req.on('data', (d: Buffer) => {
          b += d;
          if (b.length > 1e5) req.destroy();
        });
        req.on('end', () => {
          try {
            r(JSON.parse(b || '{}') as Record<string, unknown>);
          } catch {
            r({}); // corpo que não é JSON: tratado como vazio
          }
        });
      });
    const ua = (): string => String(req.headers['user-agent'] || '');
    try {
      if (u.pathname === '/') {
        seen.page = now();
        seen.pageDevice = deviceOf(ua());
        saveSeen();
        const nonce = crypto.randomBytes(16).toString('base64');
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
          'Content-Security-Policy': phoneCspHeader(nonce),
        });
        res.end(phonePage(S, nonce));
        return;
      }
      if (u.pathname === '/kobi.js') {
        res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' });
        res.end(String(io.readFileSync(path.join(deps.pagesDir, 'kobi.js'), 'utf8')));
        return;
      }
      if (u.pathname === '/api/music' && req.method === 'GET') return json(C.music.get());
      if (u.pathname === '/api/pc') return json(await C.sysInfo());
      if (u.pathname === '/kobi.ics') {
        seen.ics = now();
        seen.icsDevice = deviceOf(ua());
        saveSeen();
        res.writeHead(200, { 'Content-Type': 'text/calendar; charset=utf-8' });
        res.end(buildICS(S, now()));
        return;
      }
      if (u.pathname === '/api/state') {
        seen.page = now();
        return json({
          tasks: S.tasks.filter((t) => !t.done).slice(0, 30),
          reminders: S.reminders
            .filter((r) => new Date(r.when) > new Date())
            .sort((a, b) => new Date(a.when).getTime() - new Date(b.when).getTime())
            .slice(0, 15),
          look: S.settings.kobi,
          chat: (C.getChat ? C.getChat() : [])
            .slice(-20)
            .map((m) => ({ role: m.role, text: m.text })),
        });
      }
      if (req.method === 'POST' && u.pathname === '/api/audio') {
        // T16.5 (S9 / BUGS #18): drena corpo até limite e responde 413 se passar de 200 KB
        const chunks: Buffer[] = [];
        let n = 0;
        let tooBig = false;
        for await (const c of req as AsyncIterable<Buffer>) {
          n += c.length;
          if (n > 2e5) {
            tooBig = true;
            if (n > 2e6) break;
            continue;
          }
          chunks.push(c);
        }
        if (tooBig) {
          res.writeHead(413, {
            'Content-Type': 'application/json; charset=utf-8',
            Connection: 'close',
          });
          res.end(JSON.stringify({ ok: false, error: 'Áudio excede 200 KB.' }));
          req.destroy();
          return;
        }
        seen.mic = now();
        if (C.phoneAudio) C.phoneAudio(Buffer.concat(chunks));
        return json({ ok: true });
      }
      if (req.method === 'POST') {
        const b = await body();
        if (u.pathname === '/api/task') {
          C.apply('task.add', {
            text: String(b['text'] || '').slice(0, 300),
            due: b['when'] || null,
            dueTime: !!b['when'],
          });
          C.notifyPhone('📱 Tarefa do celular: ' + b['text']);
          return json({ ok: true });
        }
        if (u.pathname === '/api/reminder') {
          C.apply('reminder.add', { text: String(b['text'] || '').slice(0, 300), when: b['when'] });
          C.notifyPhone('📱 Lembrete do celular: ' + b['text']);
          return json({ ok: true });
        }
        if (u.pathname === '/api/done') {
          C.apply('task.toggle', { id: b['id'] });
          return json({ ok: true });
        }
        if (u.pathname === '/api/micping') {
          seen.mic = now();
          return json({ ok: true });
        }
        if (u.pathname === '/api/mic') {
          seen.mic = now();
          if (C.phoneMic)
            C.phoneMic(b['wake'] ? null : String(b['text'] || '').slice(0, 500), !!b['wake']);
          return json({ ok: true });
        }
        if (u.pathname === '/api/say') {
          const r = await C.chat(String(b['text'] || '').slice(0, 500), 'phone');
          return json({ text: r.text, mood: r.mood });
        }
        if (u.pathname === '/api/music') {
          const c = String(b['cmd'] || '');
          if (/^(toggle|next|prev|volup|voldown)$/.test(c)) C.musicCmd(c);
          return json({ ok: true });
        }
      }
      res.writeHead(404);
      res.end();
    } catch {
      res.writeHead(500);
      res.end('Erro interno.');
    }
  }

  function start(): void {
    if (server) return;
    server = http.createServer((req, res) => void handle(req, res));
    server.on('error', () => {
      server = null; // porta ocupada: fica sem servidor, como o original
    });
    server.listen(ports.http, host);
    // a mesma página em https (porta +1), para o microfone do celular
    later(() => {
      try {
        const c = certFor();
        server2 = https.createServer(
          { key: c.key, cert: c.cert },
          (req, res) => void handle(req, res),
        );
        server2.on('error', () => {
          server2 = null;
        });
        server2.listen(ports.https, host);
      } catch {
        server2 = null; // sem certificado: só o http
      }
    }, 50);
  }

  function stop(): void {
    if (server) {
      server.close();
      server = null;
    }
    if (server2) {
      server2.close();
      server2 = null;
    }
  }

  return {
    init: (ctx: PhoneCtx): void => {
      C = ctx;
    },
    status,
    start,
    stop,
    urls,
    qr,
    syncGoogle,
    googleAddUrl: (t: Parameters<typeof googleAddUrl>[0]): string =>
      googleAddUrl(t, now(), OTHER.googleCalendarRender),
    buildICS: (): string => buildICS(C.getState(), now()),
    lanIP,
    parseICS,
    expandEvents,
    /** Só para testes. */
    handle,
  };
}
export type PhoneService = ReturnType<typeof createPhone>;

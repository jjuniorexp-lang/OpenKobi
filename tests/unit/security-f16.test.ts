import fs from 'node:fs';
import { Readable } from 'node:stream';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import {
  isSealed,
  Secrets,
  unsealIntegr,
  type SafeStorageLike,
} from '../../src/main/services/secrets';
import { createSpotify } from '../../src/main/services/music/spotify';
import { createPhone } from '../../src/main/services/phone/server';
import { CURRENT_SCHEMA_VERSION, migrate } from '../../src/main/state/migrations';
import { filterStateForRenderer } from '../../src/main/state/filter-state';
import { IpcRegistry, type IpcMainLike } from '../../src/main/ipc/register';
import { allowedPagesForChannel, createSenderValidator } from '../../src/main/ipc/sender';
import { INVOKE_METHODS, SEND_METHODS } from '../../src/shared/ipc';
import { okUrl } from '../../src/main/services/integrations/http';
import { createFirewall } from '../../src/main/platform/win/firewall';
import { systemTools } from '../../src/main/services/features/system';
import { commsTools } from '../../src/main/services/features/comms';
import { pcTools } from '../../src/main/services/ai/tools/pc';
import { organizeTools } from '../../src/main/services/ai/tools/organize';
import { simpleIntent } from '../../src/main/services/ai/intents/simple';
import {
  installNavigationGuards,
  lockWebPartitionPermissions,
} from '../../src/main/windows/security';
import { Store } from '../../src/main/state/store';
import { fixIds } from '../helpers/fixtures';

const fakeCrypto = (available = true): SafeStorageLike => ({
  isEncryptionAvailable: () => available,
  encryptString: (s) => Buffer.from('ENC:' + Buffer.from(s, 'utf8').toString('base64')),
  decryptString: (b) => {
    const t = b.toString('utf8');
    if (!t.startsWith('ENC:')) throw new Error('decrypt error');
    return Buffer.from(t.slice(4), 'base64').toString('utf8');
  },
});

const dirs: string[] = [];
const tmpDir = (prefix: string) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  dirs.push(d);
  return d;
};
afterEach(() => {
  while (dirs.length) fs.rmSync(dirs.pop()!, { recursive: true, force: true });
});

describe('T16.2 — segredos em safeStorage + migração', () => {
  test('Secrets recusa gravar texto puro sem safeStorage e migra secrets.bin legado em JSON', () => {
    const dir = tmpDir('kobi-t162-sec-');
    const secOff = new Secrets({ userDataPath: () => dir, safeStorage: fakeCrypto(false) });
    secOff.load()['groq'] = 'gsk_123';
    expect(() => secOff.save()).toThrow(/safeStorage indisponível/);

    fs.writeFileSync(path.join(dir, 'secrets.bin'), JSON.stringify({ groq: 'gsk_legado' }), 'utf8');
    const secOn = new Secrets({ userDataPath: () => dir, safeStorage: fakeCrypto(true) });
    expect(secOn.getKey('groq')).toBe('gsk_legado');
    expect(fs.readFileSync(path.join(dir, 'secrets.bin'), 'utf8').startsWith('ENC:')).toBe(true);
  });

  test('Store migra tokens/ics legados no load(), cifra novos patches em dispatch() e unsealIntegr decifra', () => {
    const dir = tmpDir('kobi-t162-store-');
    const dataFile = path.join(dir, 'data.json');
    const initState = migrate(null, { uid: fixIds('s'), platform: 'win32' }).s;
    initState.settings.phone.token = 'tok-cel-legado';
    initState.settings.gcal.ics = 'https://calendar.google.com/secret.ics';
    initState.settings.integr.todoist = { token: 'td-legado' };
    initState.settings.integr.ha = { url: 'https://ha.local', token: 'ha-legado' };
    initState.settings.integr.telegram = { token: 'tg-legado', chatId: '42' };
    fs.writeFileSync(dataFile, JSON.stringify(initState), 'utf8');

    const ss = fakeCrypto(true);
    const store = new Store({ dataFile: () => dataFile, safeStorage: ss, uid: fixIds('u'), platform: 'win32' });
    store.load();

    expect(isSealed(store.state.settings.phone.token)).toBe(true);
    expect(isSealed(store.state.settings.gcal.ics)).toBe(true);
    expect(isSealed(store.state.settings.integr.todoist?.token)).toBe(true);
    expect(isSealed(store.state.settings.integr.ha?.token)).toBe(true);
    expect(isSealed(store.state.settings.integr.telegram?.token)).toBe(true);

    const disk = JSON.parse(fs.readFileSync(dataFile, 'utf8')) as typeof initState;
    expect(disk.settings.phone.token).toMatch(/^enc1:/);

    store.attach({
      wins: new Map(),
      workArea: () => ({ x: 0, y: 0, width: 1, height: 1 }),
      defer: (f) => f(),
      registerKobiKeys: () => {},
      openWidget: () => {},
      resizeWidget: () => {},
      moveWidget: () => {},
applyPinning: () => {},
      applyFloat: () => {},
      setStartup: () => {},
      bringFront: () => {},
      notch: () => {},
      afterApply: () => {},
      updateTray: () => {},
    });
    store.dispatch('settings', { integr: { todoist: { token: 'td-novo' } } });
    expect(store.state.settings.integr.todoist?.token).toMatch(/^enc1:/);

    const plainIntegr = unsealIntegr(store.state.settings.integr, ss);
    expect(plainIntegr.todoist?.token).toBe('td-novo');
    expect(plainIntegr.ha?.token).toBe('ha-legado');
    expect(plainIntegr.telegram?.token).toBe('tg-legado');
  });

  test('Spotify cifra spotify.json e migra arquivo legado em texto puro', () => {
    const dir = tmpDir('kobi-t162-sp-');
    const spFile = path.join(dir, 'spotify.json');
    fs.writeFileSync(
      spFile,
      JSON.stringify({ clientId: 'a'.repeat(32), access: 'acc', refresh: 'ref', exp: 9999 }),
      'utf8',
    );
    const ss = fakeCrypto(true);
    const sp = createSpotify({
      state: { now: { ok: false }, artKey: '' } as never,
      send: () => {},
      get: () => undefined,
      isMac: false,
      mac: { spotifyBg: () => {}, spotifyPlayUri: async () => false, spotifyHide: () => {} },
      userDataPath: () => dir,
      appData: dir,
      openExternal: () => {},
      safeStorage: ss,
    });
    expect(sp.isConnected()).toBe(true);
    expect(fs.readFileSync(spFile, 'utf8')).toMatch(/^enc1:/);
  });

  test('Phone cifra chave privada de phone-cert.json, migra cert legado e decifra phone.token', () => {
    const dir = tmpDir('kobi-t162-ph-');
    const certFile = path.join(dir, 'phone-cert.json');
    fs.writeFileSync(
      certFile,
      JSON.stringify({ key: 'PEM-PRIV-LEGADO', cert: 'PEM-CERT', until: Date.now() + 864e5 * 365 }),
      'utf8',
    );
    const ss = fakeCrypto(true);
    const store = new Store({
      dataFile: () => path.join(dir, 'data.json'),
      safeStorage: ss,
      uid: fixIds('u'),
      platform: 'win32',
    });
    store.load();
    store.attach({
      wins: new Map(),
      workArea: () => ({ x: 0, y: 0, width: 1, height: 1 }),
      defer: (f) => f(),
      registerKobiKeys: () => {},
      openWidget: () => {},
      resizeWidget: () => {},
      moveWidget: () => {},
applyPinning: () => {},
      applyFloat: () => {},
      setStartup: () => {},
      bringFront: () => {},
      notch: () => {},
      afterApply: () => {},
      updateTray: () => {},
    });

    let httpsKey = '';
    const ph = createPhone({
      userDataPath: () => dir,
      pagesDir: dir,
      safeStorage: ss,
      setTimeout: (fn) => fn(),
      http: { createServer: () => ({ on: () => {}, listen: () => {}, close: () => {} }) } as never,
      https: {
        createServer: (opts: { key?: string; cert?: string }) => {
          httpsKey = opts.key || '';
          return { on: () => {}, listen: () => {}, close: () => {} };
        },
      } as never,
    });
    ph.init({
      getState: () => store.state,
      apply: (t, p) => store.dispatch(t, p),
      setEvents: (l) => store.setEvents(l as never),
      music: { get: () => ({ ok: false }) },
      sysInfo: () => ({}),
      musicCmd: () => {},
      notifyPhone: () => {},
      chat: async () => ({ text: 'ok' }),
    });
    const urls = ph.urls();
    expect(store.state.settings.phone.token).toMatch(/^enc1:/);
    expect(urls.page).not.toContain('enc1:');
    ph.start();
    expect(httpsKey).toBe('PEM-PRIV-LEGADO');
    const savedCert = JSON.parse(fs.readFileSync(certFile, 'utf8')) as { key: string };
    expect(savedCert.key).toMatch(/^enc1:/);
    ph.stop();
  });
});

describe('T16.3 — filterStateForRenderer (D7)', () => {
  test('remove tokens, gcal.ics, passEnc e eventual license legado', () => {
    const raw = migrate(null, { uid: fixIds('s'), platform: 'win32' }).s;
    raw.settings.phone.token = 'enc1:secret-phone';
    raw.settings.gcal.ics = 'enc1:secret-gcal';
    raw.settings.integr.todoist = { token: 'enc1:td' };
    raw.settings.integr.ha = { url: 'https://ha.local', token: 'enc1:ha' };
    raw.settings.integr.telegram = { token: 'enc1:tg', chatId: '123' };
    raw.settings.mail = { user: 'u@x.com', provider: 'gmail', passEnc: 'base64pass' };
    (raw.settings as unknown as { license?: unknown }).license = {
      key: 'KOBI-SECRET-KEY',
      id: 'lic-1',
      email: 'u@x.com',
      at: 100,
    };

    const pub = filterStateForRenderer(raw);
    expect(pub.settings.phone.token).toBe('');
    expect(pub.settings.gcal.ics).toBe('');
    expect(pub.settings.gcal.configured).toBe(true);
    expect(pub.settings.integr.todoist.token).toBe('');
    expect(pub.settings.integr.todoist.configured).toBe(true);
    expect(pub.settings.integr.ha).toEqual({ url: 'https://ha.local', token: '', configured: true });
    expect(pub.settings.integr.telegram).toEqual({ token: '', chatId: '123', configured: true });
    expect(pub.settings.mail.passEnc).toBe('');
    expect(pub.settings.mail.connected).toBe(true);
    expect((pub.settings as unknown as { license?: unknown }).license).toBeUndefined();
    expect(raw.settings.mail.passEnc).toBe('base64pass'); // estado interno intacto
  });
});

describe('T16.4 — senderFrame por grupo + zod estrito', () => {
  test('aceita página do grupo e bloqueia origem externa, sem frame ou página de outro grupo', () => {
    const pagesDir = path.resolve('C:/app/out/renderer/pages');
    const urlOf = (page: string) =>
      'file:///' + path.join(pagesDir, page, 'index.html').replace(/\\/g, '/');
    const policy = createSenderValidator(pagesDir);

    const handlers = new Map<string, (e: { sender: unknown; senderFrame?: { url?: string } | null }, ...a: unknown[]) => unknown>();
    const listeners = new Map<string, (e: { sender: unknown; senderFrame?: { url?: string } | null }, ...a: unknown[]) => void>();
    const ipcMain: IpcMainLike = {
      handle: (c, l) => void handlers.set(c, l),
      on: (c, l) => void listeners.set(c, l),
    };
    const reg = new IpcRegistry(ipcMain, { warn: () => {} }, policy);
    let ran = 0;
    reg.handle('face:clear', () => (ran++, true));
    reg.handle('lock:pin', () => (ran++, { ok: true }));
    reg.on('hold:mouse', () => ran++);

    expect(handlers.get('face:clear')!({ sender: 1, senderFrame: { url: urlOf('panel') } })).toBe(true);
    expect(() =>
      handlers.get('face:clear')!({ sender: 1, senderFrame: { url: urlOf('widget') } }),
    ).toThrow(/remetente não autorizado/);
    expect(() =>
      handlers.get('face:clear')!({ sender: 1, senderFrame: { url: 'https://evil.com/index.html' } }),
    ).toThrow(/remetente não autorizado/);
    expect(() => handlers.get('face:clear')!({ sender: 1 })).toThrow(/remetente não autorizado/);

    expect(
      handlers.get('lock:pin')!({ sender: 1, senderFrame: { url: urlOf('lock') } }, '1234'),
    ).toEqual({ ok: true });
    expect(() =>
      handlers.get('lock:pin')!({ sender: 1, senderFrame: { url: urlOf('lock') } }, 1234),
    ).toThrow(/argumentos inválidos/);

    listeners.get('hold:mouse')!({ sender: 1, senderFrame: { url: urlOf('widget') } });
    expect(ran).toBe(2);
    listeners.get('hold:mouse')!({ sender: 1, senderFrame: { url: urlOf('notch') } });
    expect(ran).toBe(3);
  });

  test('toda chamada api.<fn> nas páginas do renderer está autorizada no senderFrame do grupo', () => {
    const pagesDir = path.resolve(process.cwd(), 'src/renderer/pages');
    const methodToChannel = new Map<string, string>();
    for (const [ch, fn] of [...Object.entries(INVOKE_METHODS), ...Object.entries(SEND_METHODS)]) {
      if (fn) methodToChannel.set(fn, ch);
    }
    const mismatches: string[] = [];
    for (const page of fs.readdirSync(pagesDir)) {
      const dir = path.join(pagesDir, page);
      for (const rel of fs.readdirSync(dir, { recursive: true, encoding: 'utf8' })) {
        if (!/\.(ts|html)$/.test(rel)) continue;
        const src = fs.readFileSync(path.join(dir, rel), 'utf8');
        for (const m of src.matchAll(/\bapi\s*\.\s*([a-zA-Z0-9_]+)/g)) {
          const ch = methodToChannel.get(m[1] as string);
          if (!ch) continue;
          const allowed = allowedPagesForChannel(ch);
          if (allowed && !allowed.includes(page)) mismatches.push(`${page} -> ${ch}`);
        }
      }
    }
    expect(mismatches).toEqual([]);
    expect(allowedPagesForChannel('upd:status')).toContain('notch');
    expect(allowedPagesForChannel('upd:install')).toContain('notch');
    expect(allowedPagesForChannel('music:queueData')).toContain('notch');
    expect(allowedPagesForChannel('music:skipTo')).toContain('notch');
  });
});

describe('T16.5 — segurança do servidor do celular, firewall e okUrl HTTPS', () => {
  function mkRes() {
    let status = 0;
    const headers: Record<string, unknown> = {};
    let body = '';
    return {
      res: {
        writeHead: (s: number, h?: Record<string, unknown>) => {
          status = s;
          Object.assign(headers, h || {});
        },
        end: (chunk?: unknown) => {
          if (chunk) body += String(chunk);
        },
      },
      out: () => ({ status, headers, body }),
    };
  }

  test('cookie HttpOnly no bootstrap em /, rejeita ?k= em /api/*, aceita header/cookie, rate limit 429 e /api/audio 413', async () => {
    const dir = tmpDir('kobi-t165-ph-');
    fs.writeFileSync(path.join(dir, 'phone.html'), '<title>__NAME__</title><script src="/kobi.js"></script>');
    const st = migrate(null, { uid: fixIds('s'), platform: 'win32' }).s;
    st.settings.phone.token = 'tok_super_secreto';
    let audioBytes = 0;
    const ph = createPhone({ userDataPath: () => dir, pagesDir: dir });
    ph.init({
      getState: () => st,
      apply: () => {},
      setEvents: () => {},
      music: { get: () => ({ ok: false }) },
      sysInfo: () => ({}),
      musicCmd: () => {},
      notifyPhone: () => {},
      phoneAudio: (b) => {
        audioBytes = b.length;
      },
      chat: async () => ({ text: 'ok' }),
    });

    // 1. GET /?k=... troca por Set-Cookie HttpOnly + 302 tirando o token da URL
    const boot = mkRes();
    await ph.handle(
      { url: '/?k=tok_super_secreto', method: 'GET', headers: {}, socket: { remoteAddress: '192.168.1.50' } } as never,
      boot.res as never,
    );
    expect(boot.out().status).toBe(302);
    expect(boot.out().headers['Location']).toBe('/');
    expect(String(boot.out().headers['Set-Cookie'])).toContain('kobi_tok=tok_super_secreto');
    expect(String(boot.out().headers['Set-Cookie'])).toContain('HttpOnly');

    // 2. /api/* NÃO aceita ?k= na query string
    const qApi = mkRes();
    await ph.handle(
      { url: '/api/state?k=tok_super_secreto', method: 'GET', headers: {}, socket: { remoteAddress: '192.168.1.50' } } as never,
      qApi.res as never,
    );
    expect(qApi.out().status).toBe(403);

    // 3. /api/* aceita cabeçalho X-Kobi-Token ou cookie HttpOnly
    const hApi = mkRes();
    await ph.handle(
      { url: '/api/state', method: 'GET', headers: { 'x-kobi-token': 'tok_super_secreto' }, socket: { remoteAddress: '192.168.1.50' } } as never,
      hApi.res as never,
    );
    expect(hApi.out().status).toBe(200);

    // 4. Rate limit após 10 falhas do mesmo IP -> 429
    for (let i = 0; i < 10; i++) {
      const bad = mkRes();
      await ph.handle(
        { url: '/api/state', method: 'GET', headers: { 'x-kobi-token': 'errado' }, socket: { remoteAddress: '192.168.1.99' } } as never,
        bad.res as never,
      );
      expect(bad.out().status).toBe(403);
    }
    const locked = mkRes();
    await ph.handle(
      { url: '/api/state', method: 'GET', headers: { 'x-kobi-token': 'tok_super_secreto' }, socket: { remoteAddress: '192.168.1.99' } } as never,
      locked.res as never,
    );
    expect(locked.out().status).toBe(429);

    // 5. /api/audio > 200 KB drena o corpo, responde 413 e não chama phoneAudio
    let destroyed = false;
    const reqBig = Readable.from([Buffer.alloc(150_000, 1), Buffer.alloc(100_000, 2)]) as Readable & {
      url: string;
      method: string;
      headers: Record<string, string>;
      socket: { remoteAddress: string };
    };
    reqBig.url = '/api/audio';
    reqBig.method = 'POST';
    reqBig.headers = { cookie: 'kobi_tok=tok_super_secreto' };
    reqBig.socket = { remoteAddress: '192.168.1.51' };
    const origDestroy = reqBig.destroy.bind(reqBig);
    reqBig.destroy = ((err?: Error) => {
      destroyed = true;
      return origDestroy(err);
    }) as typeof reqBig.destroy;
    const rBig = mkRes();
    await ph.handle(reqBig as never, rBig.res as never);
    expect(rBig.out().status).toBe(413);
    expect(destroyed).toBe(true);
    expect(audioBytes).toBe(0);
  });

  test('firewall remove regra com close() e okUrl exige https://', async () => {
    const cmds: unknown[][] = [];
    const fw = createFirewall({
      platform: 'win32',
      execFile: (f, a, _o, cb) => (cmds.push([f, a]), cb(null)),
    });
    expect(await fw.close()).toBe(true);
    expect(cmds[0]).toEqual([
      'netsh',
      ['advfirewall', 'firewall', 'delete', 'rule', 'name=OpenKobi - celular'],
    ]);
    expect(okUrl('https://hooks.zapier.com/x')).toBe(true);
    expect(okUrl('http://hooks.zapier.com/x')).toBe(false);
  });
});

describe('T16.6 — confirmação real na interface para ferramentas destrutivas', () => {
  test('ignora confirmar:true e exige confirmAction aprovada em todas as 6 ferramentas destrutivas', async () => {
    const dir = tmpDir('kobi-t166-');
    fs.writeFileSync(path.join(dir, 'foto.png'), 'x');
    const st = migrate(null, { uid: fixIds('s'), platform: 'win32' }).s;
    st.contacts = [{ id: 'c1', name: 'Maria', phone: '5511999998888' }];
    let executed = 0;
    let approved = false;

    const C = () => ({
      getState: () => st,
      confirmAction: async () => approved,
      pcClean: async ({ dryRun }: { dryRun: boolean }) => {
        if (!dryRun) executed++;
        return { bytes: 2048, files: 3 };
      },
    });

    const fEnv = {
      C,
      st: { card: null, clips: [], lastClip: '', lastFound: [], macPowerT: null },
      isMac: false,
      platform: 'win32',
      spawn: () => {
        executed++;
        return {} as never;
      },
      execFile: (_f: string, _a: string[], _o: unknown, cb: (e: null) => void) => {
        executed++;
        cb(null);
      },
      shell: {
        openExternal: () => executed++,
      },
      appForProtocol: () => '',
      mac: { power: () => executed++, quitApp: async () => executed++, emptyTrash: async () => executed++ },
    } as never;

    const tEnv = {
      C,
      isMac: false,
      homedir: () => dir,
      getPath: (k: string) => (k === 'desktop' ? path.join(dir, 'Desktop') : dir),
      fs,
      env: { USERPROFILE: dir, OneDrive: '' },
    } as never;

    // 1. Mesmo com confirmar: true, se confirmAction recusar (approved = false), NADA executa
    expect(await systemTools['energia']!({ acao: 'desligar', confirmar: true }, fEnv)).toMatch(/cancelada/i);
    expect(await systemTools['fechar_app']!({ app: 'notepad', confirmar: true }, fEnv)).toMatch(/cancelada/i);
    expect(await systemTools['esvaziar_lixeira']!({ confirmar: true }, fEnv)).toMatch(/cancelada/i);
    expect(await pcTools['limpar_pc']!({ confirmar: true }, tEnv)).toMatch(/cancelada/i);
    expect(await commsTools['whatsapp']!({ para: 'Maria', mensagem: 'oi', confirmar: true }, fEnv)).toMatch(/cancelada/i);

    // OverrideDesktop resolve via Desktop in homedir
    fs.mkdirSync(path.join(dir, 'Desktop'));
    fs.writeFileSync(path.join(dir, 'Desktop', 'solto.png'), 'x');
    expect(await organizeTools['organizar_area_de_trabalho']!({ confirmar: true }, tEnv)).toMatch(/cancelada/i);
    expect(executed).toBe(0);

    // Sem confirmAction nenhum (ex.: caller não-interativo), também recusa
    const noUi = { ...(fEnv as object), C: () => ({ getState: () => st }) } as never;
    expect(await systemTools['esvaziar_lixeira']!({ confirmar: true }, noUi)).toMatch(/cancelada/i);

    // 2. Quando o usuário confirma na interface (approved = true), executa normalmente
    approved = true;
    await systemTools['energia']!({ acao: 'desligar' }, fEnv);
    await systemTools['fechar_app']!({ app: 'notepad' }, fEnv);
    await systemTools['esvaziar_lixeira']!({}, fEnv);
    await pcTools['limpar_pc']!({}, tEnv);
    await commsTools['whatsapp']!({ para: 'Maria', mensagem: 'oi' }, fEnv);
    await organizeTools['organizar_area_de_trabalho']!({}, tEnv);
    expect(executed).toBe(5); // + 1 arquivo movido para OpenKobi Organizado
    expect(fs.existsSync(path.join(dir, 'Desktop', 'OpenKobi Organizado', 'Imagens', 'solto.png'))).toBe(true);

    // 3. Bug #33: simpleIntent não envia mais confirmar: true
    expect(simpleIntent({ getState: () => st, featuresSimple: () => null }, 'limpa os arquivos temporários')).toEqual([
      'limpar_pc',
      {},
    ]);
    expect(simpleIntent({ getState: () => st, featuresSimple: () => null }, 'ei openkobi pula musica')).toEqual([
      'musica',
      { acao: 'proxima' },
    ]);
    expect(simpleIntent({ getState: () => st, featuresSimple: () => null }, 'ei kobi pula musica')).toEqual([
      'musica',
      { acao: 'proxima' },
    ]);
  });
});

describe('T16.7 — will-navigate, setWindowOpenHandler, persist:kobi-web e CSP do phone.html', () => {
  test('bloqueia popups e navegação externa em janelas do app e protocolos inseguros no persist:kobi-web', () => {
    const pagesDir = path.resolve('C:/app/out/renderer/pages');
    const urlOf = (p: string) =>
      'file:///' + path.join(pagesDir, p, 'index.html').replace(/\\/g, '/');
    const webSes = { name: 'persist:kobi-web' };
    const waSes = { name: 'persist:kobi-wa' };
    let createdCb: ((_e: unknown, wc: unknown) => void) | undefined;
    installNavigationGuards(
      { on: (_ev, cb) => (createdCb = cb as typeof createdCb) },
      pagesDir,
      webSes,
      { session: waSes, origin: 'https://web.whatsapp.com' },
    );

    const makeWc = (ses: unknown) => {
      let openH: ((d: { url: string }) => { action: 'deny' }) | undefined;
      let navH: ((e: { preventDefault(): void }, u: string) => void) | undefined;
      const wc = {
        session: ses,
        setWindowOpenHandler: (h: typeof openH) => (openH = h),
        on: (_ev: string, h: typeof navH) => (navH = h),
      };
      createdCb!({}, wc);
      return {
        openAction: () => openH!({ url: 'https://evil.com' }),
        navPrevented: (url: string) => {
          let prevented = false;
          navH!({ preventDefault: () => (prevented = true) }, url);
          return prevented;
        },
      };
    };

    const appWin = makeWc({ name: 'default' });
    expect(appWin.openAction()).toEqual({ action: 'deny' });
    expect(appWin.navPrevented(urlOf('panel'))).toBe(false);
    expect(appWin.navPrevented('https://evil.com')).toBe(true);

    const webWin = makeWc(webSes);
    expect(webWin.openAction()).toEqual({ action: 'deny' });
    expect(webWin.navPrevented('https://bing.com/search?q=kobi')).toBe(false);
    expect(webWin.navPrevented('file:///C:/Windows/win.ini')).toBe(true);

    // T18.15: o WhatsApp no Kobi só navega dentro do WhatsApp Web
    const waWin = makeWc(waSes);
    expect(waWin.openAction()).toEqual({ action: 'deny' });
    expect(waWin.navPrevented('https://web.whatsapp.com/?post_logout=1')).toBe(false);
    expect(waWin.navPrevented('https://evil.com/web.whatsapp.com')).toBe(true);
    expect(waWin.navPrevented('http://web.whatsapp.com/')).toBe(true);
    expect(waWin.navPrevented('file:///C:/Windows/win.ini')).toBe(true);

    let reqCb: ((_w: unknown, _p: string, cb: (ok: boolean) => void) => void) | undefined;
    let chkCb: ((_w: unknown, _p: string) => boolean) | undefined;
    lockWebPartitionPermissions({
      setPermissionRequestHandler: (h) => (reqCb = h),
      setPermissionCheckHandler: (h) => (chkCb = h),
    });
    let allowed = true;
    reqCb!({}, 'media', (v) => (allowed = v));
    expect(allowed).toBe(false);
    expect(chkCb!({}, 'notifications')).toBe(false);
  });

  test('phone.html real tem CSP por nonce e não usa onclick inline nem __TOKEN__', async () => {
    const html = fs.readFileSync(path.resolve('src/renderer/phone/phone.html'), 'utf8');
    expect(html).not.toContain('__TOKEN__');
    expect(html).not.toMatch(/\bonclick=/i);
    expect(html).toContain("Content-Security-Policy");
    expect(html).toContain('nonce="__CSP_NONCE__"');

    const tmp = tmpDir('kobi-t167-ph-');
    fs.writeFileSync(path.join(tmp, 'phone.html'), html);
    const st = migrate(null, { uid: fixIds('s'), platform: 'win32' }).s;
    st.settings.phone.token = 'tok123';
    const ph = createPhone({ userDataPath: () => tmp, pagesDir: tmp });
    ph.init({
      getState: () => st,
      apply: () => {},
      setEvents: () => {},
      music: { get: () => ({ ok: false }) },
      sysInfo: () => ({}),
      musicCmd: () => {},
      notifyPhone: () => {},
      chat: async () => ({ text: 'ok' }),
    });
    let status = 0;
    const headers: Record<string, unknown> = {};
    let body = '';
    await ph.handle(
      { url: '/', method: 'GET', headers: { 'x-kobi-token': 'tok123' }, socket: { remoteAddress: '127.0.0.1' } } as never,
      {
        writeHead: (s: number, h: Record<string, unknown>) => {
          status = s;
          Object.assign(headers, h);
        },
        end: (c: unknown) => {
          if (c) body += String(c);
        },
      } as never,
    );
    expect(status).toBe(200);
    const csp = String(headers['Content-Security-Policy'] || '');
    expect(csp).toContain("script-src 'self' 'nonce-");
    expect(body).not.toContain('__CSP_NONCE__');
    expect(body).toContain('<script nonce="');
  });
});

describe('T16.8 — schemaVersion no data.json (D10)', () => {
  test('instalação nova recebe schemaVersion=4 sem flags legadas e migração parcial converte apenas passos pendentes', () => {
    const fresh = migrate(null, { uid: fixIds('f'), platform: 'win32' }).s;
    expect(fresh.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(fresh.settings.kobiMigrated).toBeUndefined();
    expect(fresh.settings.voice2).toBeUndefined();
    expect(fresh.settings.fk49).toBeUndefined();
    expect(fresh.settings.def493).toBeUndefined();
    expect(fresh.settings.voice.neural).toBe('faber');

    // Simula data.json antigo com voice2 já migrado (mantém wakeVariants) e sem fk49/def493
    const legacy = {
      settings: {
        kobiMigrated: true,
        voice2: true,
        frontKey: 'Ctrl+Alt+W',
        voice: { wakeVariants: ['oi kobi'], sens: 'high', stt: 'offline', style: 'robo', neural: '' },
      },
    };
    const up = migrate(legacy, { uid: fixIds('l'), platform: 'win32' }).s;
    expect(up.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(up.settings.voice.wakeVariants).toEqual(['oi kobi']); // passo 2 não reexecutou
    expect(up.settings.frontKey).toBe(''); // passo 3 executou
    expect(up.settings.voice.stt).toBe('auto'); // passo 4 executou
    expect(up.settings.voice.neural).toBe('faber');
    expect(up.settings.kobiMigrated).toBeUndefined();

    // Segunda passagem com schemaVersion atual não altera frontKey mesmo se usuário reescolher Ctrl+Alt+W
    up.settings.frontKey = 'Ctrl+Alt+W';
    const again = migrate(JSON.parse(JSON.stringify(up)), { uid: fixIds('a'), platform: 'win32' }).s;
    expect(again.settings.frontKey).toBe('Ctrl+Alt+W');
    expect(again.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
  });
});

describe('npm run dev: telas pelo servidor do Vite', () => {
  test('só a origem do Vite informada vale como página do app, e só /pages/<página>/index.html', async () => {
    const { pageFromSenderUrl } = await import('../../src/main/ipc/sender');
    const dev = 'http://localhost:5173';
    const dir = path.join(os.tmpdir(), 'pages');
    expect(pageFromSenderUrl(dev + '/pages/notch/index.html?x=1', dir, dev)).toBe('notch');
    expect(pageFromSenderUrl(dev + '/pages/panel/index.html#a', dir, dev)).toBe('panel');
    expect(pageFromSenderUrl(dev + '/pages/naoexiste/index.html', dir, dev)).toBeNull();
    expect(pageFromSenderUrl(dev + '/pages/notch/outra.html', dir, dev)).toBeNull();
    expect(pageFromSenderUrl('http://localhost:5174/pages/notch/index.html', dir, dev)).toBeNull();
    expect(pageFromSenderUrl('http://evil.test/pages/notch/index.html', dir, dev)).toBeNull();
    // sem a origem de dev (app instalado), http nunca vale
    expect(pageFromSenderUrl(dev + '/pages/notch/index.html', dir)).toBeNull();
  });
});

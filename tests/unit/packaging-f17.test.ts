/**
 * F17: empacotamento (`electron-builder`), autostart `--hidden`, atualização verificada e importação de dados.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { newMusicState } from '../../src/main/services/music/reader';
import { createSpotify } from '../../src/main/services/music/spotify';
import { isSealed, Secrets, type SafeStorageLike } from '../../src/main/services/secrets';
import { createUpdater, type UpdState } from '../../src/main/services/updater';
import { importLegacyData } from '../../src/main/state/import-legacy';
import { CURRENT_SCHEMA_VERSION } from '../../src/main/state/migrations';
import { Store } from '../../src/main/state/store';
import { createTray } from '../../src/main/windows/tray';

const ROOT = path.resolve(__dirname, '../..');

describe('T17.1: configuração electron-builder NSIS, resources e autostart --hidden', () => {
  test('package.json traz metadados de release (OpenKobi, com.openkobi.app, koffi unpacked, resources)', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as {
      productName: string;
      dependencies: Record<string, string>;
      devDependencies: Record<string, string>;
      build: {
        appId: string;
        productName: string;
        asar: boolean;
        asarUnpack: string[];
        files: string[];
        extraResources: { from: string; to: string }[];
        win: { icon: string; target: { target: string; arch: string[] }[] };
        nsis: { artifactName: string; perMachine: boolean; shortcutName: string };
      };
    };

    expect(pkg.productName).toBe('OpenKobi');
    expect(pkg.dependencies['electron']).toBeUndefined();
    expect(pkg.devDependencies['electron']).toBeTruthy();
    expect(pkg.devDependencies['electron-builder']).toBeTruthy();

    expect(pkg.build.appId).toBe('com.openkobi.app');
    expect(pkg.build.productName).toBe('OpenKobi');
    expect(pkg.build.asar).toBe(true);
    expect(pkg.build.asarUnpack).toContain('**/node_modules/koffi/**');
    expect(pkg.build.files).toContain('out/**/*');
    expect(pkg.build.extraResources).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ from: 'resources', to: 'resources' }),
        expect.objectContaining({ from: 'config', to: 'config' }),
      ]),
    );
    expect(pkg.build.win.icon).toBe('resources/icon.png');
    expect(pkg.build.win.target).toEqual(
      expect.arrayContaining([expect.objectContaining({ target: 'nsis', arch: ['x64'] })]),
    );
    expect(pkg.build.nsis.perMachine).toBe(false);
    expect(pkg.build.nsis.shortcutName).toBe('OpenKobi');
    expect(pkg.build.nsis.artifactName).toBe('OpenKobi-Setup-${version}.${ext}');
  });

  test('ativos obrigatórios em resources/ existem para o empacotamento', () => {
    for (const rel of [
      'resources/icon.png',
      'resources/music.ps1',
      'resources/notifs.ps1',
      'resources/vosk.js',
      'resources/vosk-words.js',
      'resources/face/face-api.js',
      'resources/voice/pt.tar.gz',
      'config/endpoints.example.json',
    ]) {
      expect(fs.existsSync(path.join(ROOT, rel)), rel).toBe(true);
    }
  });

  test('setStartup registra --hidden no release (com appId padrão) e OpenKobi-dev em dev (D9)', () => {
    const calls: Record<string, unknown>[] = [];
    const makeCtx = (isPackaged: boolean) =>
      createTray(
        {
          isMac: false,
          store: {
            state: { settings: {} },
            dispatch: vi.fn(),
          },
          flags: { hidden: false },
          setTimeout,
        } as never,
        {
          Menu: { buildFromTemplate: () => ({}) },
          tray: () => null,
          openPanel: vi.fn(),
          openSettings: vi.fn(),
          showWelcome: vi.fn(),
          openTasksApp: vi.fn(),
          bringFront: vi.fn(),
          setHidden: vi.fn(),
          notch: vi.fn(),
          app: {
            isPackaged,
            setLoginItemSettings: (o) => calls.push(o),
          },
          execPath: 'C:\\Users\\Demo\\AppData\\Local\\Programs\\Kobi\\Kobi.exe',
          env: {},
        },
      );

    makeCtx(true).setStartup(true);
    makeCtx(false).setStartup(true);

    expect(calls[0]).toEqual({
      name: undefined,
      openAtLogin: true,
      path: 'C:\\Users\\Demo\\AppData\\Local\\Programs\\Kobi\\Kobi.exe',
      args: ['--hidden'],
    });
    expect(calls[1]).toEqual({
      name: 'OpenKobi-dev',
      openAtLogin: true,
      path: 'C:\\Users\\Demo\\AppData\\Local\\Programs\\Kobi\\Kobi.exe',
      args: ['--hidden'],
    });
  });
});

describe('T17.2: atualização com endpoint próprio verificando hash e assinatura (ou desligada)', () => {
  const temps: string[] = [];
  afterEach(() => {
    while (temps.length) fs.rmSync(temps.pop()!, { recursive: true, force: true });
  });

  function mkTmp(): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kobi-f17-upd-'));
    temps.push(dir);
    return dir;
  }

  function makeHarness(opts: {
    feed?: string;
    latest?: Record<string, unknown>;
    payload?: Buffer;
    sigValid?: boolean;
    platform?: string;
  }) {
    const tmp = mkTmp();
    const payload = opts.payload ?? Buffer.from('MZ-kobi-installer-bytes');
    const spawned: unknown[][] = [];
    const exits: number[] = [];
    const emits: UpdState[] = [];
    const updater = createUpdater({
      appVersion: () => '4.9.8',
      feed: () => opts.feed ?? 'https://updates.kobi.local/latest.json',
      page: () => 'https://updates.kobi.local/',
      changelog: [],
      platform: opts.platform ?? 'win32',
      arch: 'arm64',
      emit: (s) => emits.push({ ...s }),
      notify: vi.fn(),
      openExternal: vi.fn(),
      exit: (c) => exits.push(c),
      spawn: ((...a: unknown[]) => {
        spawned.push(a);
        return { unref() {}, once() {} };
      }) as never,
      tmpdir: () => tmp,
      execPath: '/Applications/Kobi.app/Contents/MacOS/Kobi',
      pid: 9999,
      setTimeout: (fn) => {
        fn();
        return 0;
      },
      fetchFn: (async () => ({
        ok: true,
        status: 200,
        json: async () => opts.latest ?? {},
      })) as never,
      download: async (_url, file, d) => {
        fs.writeFileSync(file, payload);
        d?.onProgress?.(100, 100);
      },
      verifySignature: async () => opts.sigValid ?? true,
    });
    return { updater, tmp, spawned, exits, emits };
  }

  test('sem updateFeed configurado: atualização desligada com mensagem limpa (D5)', async () => {
    const h = makeHarness({ feed: '' });
    const st = await h.updater.check(true);
    expect(st.feed).toBe(false);
    expect(st.available).toBe(false);
    expect(st.error).toBe('Servidor de atualizações ainda não configurado.');
  });

  test('manifesto sem sha512/sha256: bloqueia antes de baixar e não executa', async () => {
    const h = makeHarness({
      latest: { version: '4.9.9', url: 'https://updates.kobi.local/OpenKobi-Setup-4.9.9.exe' },
    });
    await h.updater.check(true);
    await h.updater.install();
    expect(h.updater.status().error).toContain('hash de integridade ausente');
    expect(h.spawned).toHaveLength(0);
    expect(h.exits).toHaveLength(0);
  });

  test('hash adulterado: apaga o instalador baixado e aborta execução', async () => {
    const h = makeHarness({
      latest: {
        version: '4.9.9',
        url: 'https://updates.kobi.local/OpenKobi-Setup-4.9.9.exe',
        sha512: '0'.repeat(128),
      },
    });
    await h.updater.check(true);
    await h.updater.install();
    expect(h.updater.status().error).toContain('hash de integridade inválido');
    expect(h.updater.status().downloading).toBe(false);
    expect(fs.existsSync(path.join(h.tmp, 'OpenKobi-Setup-4.9.9.exe'))).toBe(false);
    expect(h.spawned).toHaveLength(0);
  });

  test('assinatura Authenticode inválida no Windows: apaga o instalador e aborta', async () => {
    const bin = Buffer.from('unsigned-exe');
    const sha512 = crypto.createHash('sha512').update(bin).digest('base64');
    const h = makeHarness({
      payload: bin,
      sigValid: false,
      latest: {
        version: '4.9.9',
        url: 'https://updates.kobi.local/OpenKobi-Setup-4.9.9.exe',
        sha512,
      },
    });
    await h.updater.check(true);
    await h.updater.install();
    expect(h.updater.status().error).toContain('assinatura digital inválida');
    expect(fs.existsSync(path.join(h.tmp, 'OpenKobi-Setup-4.9.9.exe'))).toBe(false);
    expect(h.spawned).toHaveLength(0);
  });

  test('sha512 base64 + assinatura válida: executa instalador e encerra app', async () => {
    const bin = Buffer.from('signed-installer-payload');
    const sha512 = crypto.createHash('sha512').update(bin).digest('base64');
    const h = makeHarness({
      payload: bin,
      sigValid: true,
      latest: {
        version: '4.9.9',
        url: 'https://updates.kobi.local/OpenKobi-Setup-4.9.9.exe',
        sha512,
      },
    });
    await h.updater.check(true);
    await h.updater.install();
    const exe = path.join(h.tmp, 'OpenKobi-Setup-4.9.9.exe');
    expect(h.updater.status().error).toBe('');
    expect(fs.existsSync(exe)).toBe(true);
    expect(h.spawned[0]?.[0]).toBe(exe);
    expect(h.exits).toEqual([0]);
  });

  test('Mac: verifica macArm64Sha256 antes de gravar script sh', async () => {
    const dmg = Buffer.from('dmg-bytes');
    const sha256 = crypto.createHash('sha256').update(dmg).digest('hex');
    const h = makeHarness({
      platform: 'darwin',
      payload: dmg,
      latest: {
        version: '4.9.9',
        urlMacArm64: 'https://updates.kobi.local/Kobi-4.9.9-arm64.dmg',
        macArm64Sha256: `sha256:${sha256}`,
      },
    });
    await h.updater.check(true);
    await h.updater.install();
    expect(h.spawned[0]?.[0]).toBe('/bin/sh');
    expect(h.exits).toEqual([0]);
  });
});

describe('T17.3: importação de cópia dos dados do Kobi 4.9.8 na primeira execução', () => {
  const temps: string[] = [];
  afterEach(() => {
    while (temps.length) fs.rmSync(temps.pop()!, { recursive: true, force: true });
  });

  const mkTmp = (): string => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kobi-f17-imp-'));
    temps.push(dir);
    return dir;
  };

  const fakeSafeStorage: SafeStorageLike = {
    isEncryptionAvailable: () => true,
    encryptString: (s) => Buffer.from('SS:' + Buffer.from(s, 'utf8').toString('base64'), 'utf8'),
    decryptString: (b) => {
      const text = b.toString('utf8');
      if (!text.startsWith('SS:')) throw new Error('corrupt');
      return Buffer.from(text.slice(3), 'base64').toString('utf8');
    },
  };

  test('copia data.json, secrets.bin e spotify.json da pasta Kobi 4.9.8 preservando origem e migrando', async () => {
    const appData = mkTmp();
    const srcCopy = path.join(appData, 'Kobi');
    const deskCopy = path.join(appData, 'DeskWidgets');
    const target = path.join(appData, 'OpenKobi-dev');

    fs.mkdirSync(srcCopy, { recursive: true });
    fs.mkdirSync(deskCopy, { recursive: true });

    const origData = JSON.stringify({
      settings: {
        userName: 'Maria',
        aiProvider: 'anthropic',
        phone: { on: true, token: 'tok-celular-498' },
        integr: { todoist: { token: 'td-498' } },
      },
      memories: [{ id: 'm1', text: 'teste 4.9.8', at: 1000 }],
    });
    const origSecrets = fakeSafeStorage.encryptString(JSON.stringify({ anthropic: 'sk-ant-498' }));
    const origSpotify = JSON.stringify({ clientId: 'sp-id', refresh: 'sp-rt' });

    fs.writeFileSync(path.join(srcCopy, 'data.json'), origData);
    fs.writeFileSync(path.join(srcCopy, 'secrets.bin'), origSecrets);
    fs.writeFileSync(path.join(srcCopy, 'spotify.json'), origSpotify);
    // DeskWidgets só deve entrar se Kobi não existir
    fs.writeFileSync(path.join(deskCopy, 'data.json'), JSON.stringify({ settings: { userName: 'Antigo' } }));

    const res = importLegacyData({ targetDir: target, appDataDir: appData });
    expect(res).toEqual({
      from: path.resolve(srcCopy),
      files: ['data.json', 'secrets.bin', 'spotify.json'],
    });

    // Origem (cópia do 4.9.8) permanece intacta byte a byte
    expect(fs.readFileSync(path.join(srcCopy, 'data.json'), 'utf8')).toBe(origData);
    expect(fs.readFileSync(path.join(srcCopy, 'secrets.bin')).equals(origSecrets)).toBe(true);
    expect(fs.readFileSync(path.join(srcCopy, 'spotify.json'), 'utf8')).toBe(origSpotify);

    // Secrets, Store e Spotify carregam e migram os dados importados normalmente
    const sec = new Secrets({ safeStorage: fakeSafeStorage, userDataPath: () => target });
    expect(sec.getKey('anthropic')).toBe('sk-ant-498');

    const store = new Store({
      dataFile: () => path.join(target, 'data.json'),
      safeStorage: fakeSafeStorage,
    });
    const { first } = store.load();
    expect(first).toBe(false);
    expect(store.state.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(store.state.settings.userName).toBe('Maria');
    expect(isSealed(store.state.settings.phone.token)).toBe(true);
    expect(isSealed((store.state.settings.integr.todoist as { token?: string }).token)).toBe(true);

    const sp = createSpotify({
      state: newMusicState(),
      send: vi.fn(),
      get: () => undefined,
      isMac: false,
      mac: { spotifyBg: vi.fn(), spotifyPlayUri: vi.fn(), spotifyHide: vi.fn() },
      userDataPath: () => target,
      appData,
      openExternal: vi.fn(),
      safeStorage: fakeSafeStorage,
    });
    expect(sp.status()).toMatchObject({ connected: true, clientId: 'sp-id' });
    expect(isSealed(fs.readFileSync(path.join(target, 'spotify.json'), 'utf8'))).toBe(true);
    // spotify.json foi migrado/selado ao carregar sem alterar a cópia 4.9.8 original
    expect(fs.readFileSync(path.join(srcCopy, 'spotify.json'), 'utf8')).toBe(origSpotify);

    // Segunda execução não sobrescreve o destino
    expect(importLegacyData({ targetDir: target, appDataDir: appData })).toBeNull();
  });

  test('in-place (src == target) e DeskWidgets como fallback funcionando sem sobrescrever', () => {
    const appData = mkTmp();
    const kobiDir = path.join(appData, 'Kobi');
    fs.mkdirSync(kobiDir, { recursive: true });
    fs.writeFileSync(path.join(kobiDir, 'data.json'), '{}');

    // Quando empacotado aponta para a própria pasta Kobi, não tenta copiar sobre si mesmo
    expect(importLegacyData({ targetDir: kobiDir, appDataDir: appData })).toBeNull();

    // Fallback para DeskWidgets quando não há pasta Kobi
    const appData2 = mkTmp();
    const desk = path.join(appData2, 'DeskWidgets');
    const dst = path.join(appData2, 'OpenKobi-dev');
    fs.mkdirSync(desk, { recursive: true });
    fs.writeFileSync(path.join(desk, 'data.json'), '{"settings":{"name":"DW"}}');
    const r2 = importLegacyData({ targetDir: dst, appDataDir: appData2 });
    expect(r2).toEqual({ from: path.resolve(desk), files: ['data.json'] });
    expect(fs.readFileSync(path.join(dst, 'data.json'), 'utf8')).toBe('{"settings":{"name":"DW"}}');
  });
});



/**
 * Atualizações (conversão de updater.js + T17.2): lê o `latest.json` do servidor próprio (`updateFeed`, ADR 005),
 * confere hash SHA-512/SHA-256 e assinatura Authenticode (Windows) antes de executar o instalador.
 * Sem `updateFeed`, a verificação diz "Servidor de atualizações ainda não configurado." e nada mais.
 */
import { execFile as nodeExecFile, spawn as nodeSpawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { LatestJson, UpdaterStatus } from '../../../shared/types/updater';
import { downloadFile, percentOnChange } from '../../util/download';

/** `a` é mais nova que `b`? Compara só as 3 primeiras partes numéricas (updater.js:32-40). */
export const newer = (a: unknown, b: unknown): boolean => {
  const x = String(a).split('.').map(Number);
  const y = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    if ((x[i] || 0) > (y[i] || 0)) return true;
    if ((x[i] || 0) < (y[i] || 0)) return false;
  }
  return false;
};

export type { LatestJson, UpdaterStatus };
/** O estado que a tela de atualizações recebe (push `upd`). */
export type UpdState = UpdaterStatus;

export interface ExpectedHash {
  algo: 'sha512' | 'sha256';
  digest: Buffer;
}

/** Interpreta digest hex ou base64 (com prefixo opcional `sha512:`/`sha512-`). */
function parseDigest(raw: unknown, algo: 'sha512' | 'sha256'): ExpectedHash | null {
  if (typeof raw !== 'string') return null;
  const s = raw.trim().replace(/^sha(?:256|512)[:-]/i, '');
  if (!s) return null;
  const bytes = algo === 'sha512' ? 64 : 32;
  if (/^[0-9a-f]+$/i.test(s) && s.length === bytes * 2) {
    return { algo, digest: Buffer.from(s, 'hex') };
  }
  if (/^[A-Za-z0-9+/=]+$/.test(s)) {
    const buf = Buffer.from(s, 'base64');
    if (
      buf.length === bytes &&
      buf.toString('base64').replace(/=+$/, '') === s.replace(/=+$/, '')
    ) {
      return { algo, digest: buf };
    }
  }
  return null;
}

export function pickExpectedHash(
  latest: LatestJson | null | undefined,
  platform: string,
  arch: string,
): ExpectedHash | null {
  if (!latest) return null;
  if (platform === 'darwin') {
    const p512 = arch === 'arm64' ? latest.macArm64Sha512 : latest.macX64Sha512;
    const p256 = arch === 'arm64' ? latest.macArm64Sha256 : latest.macX64Sha256;
    return (
      parseDigest(p512, 'sha512') ??
      parseDigest(p256, 'sha256') ??
      parseDigest(latest.sha512, 'sha512') ??
      parseDigest(latest.sha256, 'sha256')
    );
  }
  // Linux: só o hash do AppImage (o `sha512` geral é o do instalador do Windows)
  if (platform === 'linux')
    return parseDigest(latest.linuxSha512, 'sha512') ?? parseDigest(latest.linuxSha256, 'sha256');
  return parseDigest(latest.sha512, 'sha512') ?? parseDigest(latest.sha256, 'sha256');
}

export function verifyFileHash(filePath: string, expected: ExpectedHash): boolean {
  const actual = crypto.createHash(expected.algo).update(fs.readFileSync(filePath)).digest();
  return (
    actual.length === expected.digest.length && crypto.timingSafeEqual(actual, expected.digest)
  );
}

function defaultVerifyWinSignature(filePath: string): Promise<boolean> {
  return new Promise((resolve) => {
    nodeExecFile(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        '(Get-AuthenticodeSignature -LiteralPath $env:KOBI_UPD_FILE).Status.ToString()',
      ],
      { env: { ...process.env, KOBI_UPD_FILE: filePath }, windowsHide: true, timeout: 15000 },
      (err, stdout) => {
        resolve(!err && String(stdout).trim() === 'Valid');
      },
    );
  });
}

export interface UpdaterDeps {
  appVersion: () => string;
  /** `updateFeed` e `updatePage` da configuração. */
  feed: () => string;
  page: () => string;
  /** `kobi.changelog` do package.json. */
  changelog: unknown[];
  platform: string;
  arch: string;
  /** Manda o estado a todas as janelas (`webContents.send("upd", st)`). */
  emit: (st: UpdState) => void;
  notify: (n: { title: string; body: string }) => void;
  openExternal: (url: string) => void;
  exit: (code: number) => void;
  fetchFn?: typeof fetch;
  spawn?: typeof nodeSpawn;
  tmpdir?: () => string;
  execPath?: string;
  pid?: number;
  /** `process.env` (Linux: `APPIMAGE` é o caminho do próprio AppImage). */
  env?: Record<string, string | undefined>;
  homedir?: () => string;
  setTimeout?: (fn: () => void, ms: number) => unknown;
  now?: () => number;
  /** Gancho de teste: troca o download (a rede). */
  download?: typeof downloadFile;
  /** Gancho de teste: valida assinatura do executável antes de rodar. */
  verifySignature?: (filePath: string) => Promise<boolean>;
}

export function createUpdater(deps: UpdaterDeps) {
  const now = deps.now ?? Date.now;
  const doFetch = deps.fetchFn ?? fetch;
  const doSpawn = deps.spawn ?? nodeSpawn;
  const tmp = deps.tmpdir ?? os.tmpdir;
  const later = deps.setTimeout ?? ((fn, ms) => setTimeout(fn, ms));
  const download = deps.download ?? downloadFile;
  const verifySig = deps.verifySignature ?? defaultVerifyWinSignature;

  const st: UpdState = {
    current: deps.appVersion(),
    latest: null,
    available: false,
    checking: false,
    lastCheck: 0,
    error: '',
    downloading: false,
    pct: 0,
    feed: !!deps.feed(),
    history: deps.changelog,
  };
  const emit = (): void => deps.emit(st);

  async function check(manual?: boolean): Promise<UpdState> {
    const FEED = deps.feed();
    st.feed = !!FEED;
    if (!FEED) {
      st.error = manual ? 'Servidor de atualizações ainda não configurado.' : '';
      emit();
      return st;
    }
    st.checking = true;
    st.error = '';
    emit();
    try {
      const r = await doFetch(FEED + (FEED.includes('?') ? '&' : '?') + 't=' + now(), {
        signal: AbortSignal.timeout(12000),
      });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = (await r.json()) as LatestJson;
      st.latest = j;
      // no Mac vale a versão do Mac e no Linux a do Linux (as versões novas podem sair só para Windows)
      const v =
        deps.platform === 'darwin' && j.macVersion
          ? j.macVersion
          : deps.platform === 'linux'
            ? j.linuxVersion || ''
            : j.version;
      st.available = !!(v && newer(v, st.current));
      if (st.available && !manual)
        deps.notify({
          title: `OpenKobi ${j.version} disponível! 🎉`,
          body: 'Abra o OpenKobi → Ajustes → Atualizações para instalar.',
        });
    } catch (e) {
      st.error = manual ? 'Não consegui verificar: ' + ((e as Error).message || e) : '';
    }
    st.checking = false;
    st.lastCheck = now();
    emit();
    return st;
  }

  /** Baixa para a pasta temporária e devolve o caminho; o progresso vai para `st.pct` só quando muda. */
  async function fetchInstaller(url: string, file: string): Promise<void> {
    await download(url, file, {
      fetchFn: doFetch,
      httpError: (s) => 'HTTP ' + s,
      onProgress: percentOnChange((p) => {
        st.pct = p;
        emit();
      }, st.pct),
    });
  }

  function failInstall(msg: string, file?: string): void {
    if (file) fs.rmSync(file, { force: true });
    st.downloading = false;
    st.pct = 0;
    st.error = msg;
    emit();
  }

  async function downloadVerified(
    url: string,
    file: string,
    platform: string,
    fail = 'Falha ao baixar: ',
  ): Promise<boolean> {
    const expected = pickExpectedHash(st.latest, platform, deps.arch);
    if (!expected) {
      failInstall('Atualização bloqueada: hash de integridade ausente no manifesto.');
      return false;
    }
    st.downloading = true;
    st.pct = 0;
    st.error = '';
    emit();
    try {
      await fetchInstaller(url, file);
    } catch (e) {
      failInstall(fail + ((e as Error).message || e), file);
      return false;
    }
    if (!verifyFileHash(file, expected)) {
      failInstall('Atualização bloqueada: hash de integridade inválido.', file);
      return false;
    }
    return true;
  }

  /**
   * 4.9.25 (updater.js:71-212): o download do instalador do Windows continua de onde parou. Uma tentativa: pede o
   * resto com `Range` se já houver parte do arquivo; se o servidor não aceitar (200), recomeça.
   */
  async function resumeDownload(url: string, file: string, attempt: number): Promise<void> {
    if (deps.download) return fetchInstaller(url, file); // gancho de teste: troca a rede
    let have: number;
    try {
      have = attempt ? fs.statSync(file).size : 0;
    } catch {
      have = 0; // a tentativa anterior não chegou a criar o arquivo
    }
    const r = await doFetch(url, {
      headers: have ? { Range: `bytes=${have}-` } : {},
      signal: AbortSignal.timeout(15 * 60e3),
    });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const resumed = have > 0 && r.status === 206;
    if (!resumed) have = 0;
    const total = (Number(r.headers.get('content-length')) || 0) + have;
    let got = have;
    const out = fs.createWriteStream(file, { flags: resumed ? 'a' : 'w' });
    try {
      const reader = (r.body as ReadableStream<Uint8Array>).getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        got += value.length;
        out.write(Buffer.from(value));
        if (total) {
          const p = Math.round((got / total) * 100);
          if (p !== st.pct) {
            st.pct = p;
            emit();
          }
        }
      }
    } finally {
      // o que já chegou fica no disco para a próxima tentativa
      await new Promise<void>((res) => out.end(() => res()));
    }
    if (total && fs.statSync(file).size < total) throw new Error('download incompleto');
  }

  /**
   * Windows (4.9.25): até 4 tentativas, instalação silenciosa e o app reabre sozinho (`/S --force-run --updated`).
   * Mantém a verificação de hash e de assinatura (F17). Se não der, abre a página de download do dono (D20.8:
   * nunca a do autor original); sem página, só a mensagem.
   */
  async function installWin(url: string, file: string): Promise<void> {
    const expected = pickExpectedHash(st.latest, 'win32', deps.arch);
    if (!expected) {
      failInstall('Atualização bloqueada: hash de integridade ausente no manifesto.');
      return;
    }
    st.downloading = true;
    st.pct = 0;
    st.error = '';
    emit();
    let lastErr = '';
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        await resumeDownload(url, file, attempt);
        if (!verifyFileHash(file, expected)) {
          failInstall('Atualização bloqueada: hash de integridade inválido.', file);
          return;
        }
        if (!(await verifySig(file))) {
          failInstall('Atualização bloqueada: assinatura digital inválida.', file);
          return;
        }
        const ch = doSpawn(file, ['/S', '--force-run', '--updated'], {
          detached: true,
          stdio: 'ignore',
        });
        // antivírus bloqueou o instalador? o `error` chega logo e cai no plano B
        await new Promise<void>((ok, no) => {
          ch.once('error', no);
          later(() => ok(), 600);
        });
        ch.unref();
        later(() => deps.exit(0), 800);
        return;
      } catch (e) {
        lastErr = String((e as Error)?.message || e);
        if (attempt < 3) await new Promise<void>((ok) => later(() => ok(), 2000 * (attempt + 1)));
      }
    }
    const page = String(st.latest?.page || deps.page() || '');
    if (!/^https:\/\//i.test(page)) {
      failInstall('Falha ao baixar: ' + lastErr, file);
      return;
    }
    failInstall(
      'Não deu para atualizar sozinho (' +
        lastErr.slice(0, 60) +
        '). Abri a página para baixar a versão nova: é só instalar por cima.',
      file,
    );
    deps.openExternal(page);
  }

  async function installMac(): Promise<void> {
    const L = st.latest || {};
    const url = deps.arch === 'arm64' ? L.urlMacArm64 : L.urlMacX64;
    if (!st.available || st.downloading) return;
    if (!url || !/^https:\/\//i.test(url)) {
      const page = L.page || deps.page();
      if (page) deps.openExternal(page);
      return;
    }
    const file = path.join(tmp(), `OpenKobi-${L.version}.dmg`);
    if (!(await downloadVerified(url, file, 'darwin'))) return;
    try {
      // caminho do app atual: .../OpenKobi.app/Contents/MacOS/OpenKobi
      const appPath = path.resolve(deps.execPath ?? process.execPath, '..', '..', '..');
      const mnt = path.join(tmp(), 'openkobi-upd-mnt');
      const sh = path.join(tmp(), 'openkobi-update.sh');
      const q = (s: string): string => "'" + String(s).replace(/'/g, "'\\''") + "'";
      // 4.9.21: troca o app sozinho, só renomeando (nunca apaga a velha antes da nova estar no lugar). Nos macOS
      // novos um app sem assinatura da Apple muitas vezes não pode substituir outro em Aplicativos: se a troca
      // falhar, devolve a velha, abre o .dmg novo no Finder e explica para arrastar o OpenKobi para Aplicativos.
      const log = path.join((deps.homedir ?? os.homedir)(), 'Library', 'Logs', 'openkobi-update.log');
      const msg =
        'Para terminar a atualização do OpenKobi: arraste o OpenKobi para a pasta Aplicativos e escolha "Substituir". Depois é só abrir o OpenKobi de novo.';
      const dialog = q(
        'display dialog ' +
          JSON.stringify(msg) +
          ' buttons {"OK"} default button 1 with title "OpenKobi"',
      );
      fs.writeFileSync(
        sh,
        [
          '#!/bin/sh',
          `exec >>${q(log)} 2>&1; echo "--- $(date) atualizando para ${String(L.version || '').replace(/[^\w.]/g, '')}"`,
          `while kill -0 ${deps.pid ?? process.pid} 2>/dev/null; do sleep 0.3; done`,
          `hdiutil detach ${q(mnt)} -quiet 2>/dev/null; mkdir -p ${q(mnt)}`,
          `xattr -d com.apple.quarantine ${q(file)} 2>/dev/null`,
          `if ! hdiutil attach ${q(file)} -nobrowse -quiet -mountpoint ${q(mnt)}; then open ${q(file)}; osascript -e ${dialog}; exit 1; fi`,
          `NEW=$(ls -d ${q(mnt)}/*.app | head -n 1)`,
          `OK=0; TMP=${q(appPath + '.novo')}; OLD=${q(appPath + '.velho')}; rm -rf "$TMP" "$OLD" 2>/dev/null`,
          `if ditto "$NEW" "$TMP" && mv ${q(appPath)} "$OLD"; then if mv "$TMP" ${q(appPath)}; then OK=1; else mv "$OLD" ${q(appPath)}; fi; fi`,
          `rm -rf "$TMP" "$OLD" 2>/dev/null; hdiutil detach ${q(mnt)} -quiet`,
          `if [ "$OK" = 1 ]; then xattr -dr com.apple.quarantine ${q(appPath)} 2>/dev/null; rm -f ${q(file)}; open ${q(appPath)}; echo ok; exit 0; fi`,
          `echo "troca automatica falhou: abrindo o dmg"`,
          `open ${q(file)}`,
          `osascript -e ${dialog}`,
        ].join('\n'),
      );
      doSpawn('/bin/sh', [sh], { detached: true, stdio: 'ignore' }).unref();
      later(() => deps.exit(0), 600);
    } catch (e) {
      failInstall('Falha ao baixar: ' + ((e as Error).message || e), file);
    }
  }

  /**
   * Linux (4.9.21): o AppImage se troca sozinho (baixa o novo ao lado, troca o arquivo e abre de novo). Instalado
   * pelo .deb (sem `APPIMAGE`) não dá para trocar sem senha: abre a página de download. Kobi-ts: com hash (T17.2).
   */
  async function installLinux(): Promise<void> {
    const L = st.latest || {};
    const url = L.urlLinux;
    const me = (deps.env ?? process.env)['APPIMAGE'];
    if (!st.available || st.downloading) return;
    if (!me || !url || !/^https:\/\//i.test(url)) {
      const page = L.page || deps.page();
      if (page) deps.openExternal(page);
      return;
    }
    const tmpFile = me + '.novo';
    if (!(await downloadVerified(url, tmpFile, 'linux', 'Falha ao atualizar: '))) return;
    try {
      fs.chmodSync(tmpFile, 0o755);
      fs.renameSync(tmpFile, me);
      doSpawn(me, [], { detached: true, stdio: 'ignore' }).unref();
      later(() => deps.exit(0), 600);
    } catch (e) {
      failInstall('Falha ao atualizar: ' + ((e as Error).message || e), tmpFile);
    }
  }

  async function install(): Promise<void> {
    if (deps.platform === 'darwin') return installMac();
    if (deps.platform === 'linux') return installLinux();
    const url = st.latest?.url;
    if (!st.available || !st.latest || !url || st.downloading) return;
    if (!/^https:\/\//i.test(url)) {
      st.error = 'Link de atualização inválido.';
      emit();
      return;
    }
    const file = path.join(tmp(), `OpenKobi-Setup-${st.latest.version}.exe`);
    await installWin(url, file);
  }

  return { check, install, status: (): UpdState => st };
}
export type UpdaterService = ReturnType<typeof createUpdater>;

/**
 * O container do app (T10.5): cria cada serviço com as dependências reais do Electron, as janelas e os
 * handlers IPC, e entrega ao `index.ts` o que o boot precisa. Cada serviço recebe só o que usa (pelo
 * construtor); os que nascem antes das janelas falam com elas por `hooks` (ligados aqui mesmo, mais abaixo).
 * A IA e o celular recebem o `C` tipado (`AiCtx`) em `init`, como no original.
 */
import {
  app,
  BrowserWindow,
  clipboard,
  desktopCapturer,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  net,
  Notification,
  powerMonitor,
  safeStorage,
  screen,
  session,
  shell,
  Tray,
} from 'electron';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import pkg from '../../package.json';
import { getEndpoints } from './config/endpoints';
import { OTHER } from '../shared/endpoints';
import { IpcRegistry } from './ipc/register';
import { registerCoreIpcA, registerCoreIpcB, type CoreIpcDeps } from './ipc/core';
import { registerFaceIpc } from './ipc/face';
import { createCompat } from './compat';
import { createRecorder } from './services/recorder';
import { registerRecorderIpc } from './ipc/recorder';
import { createShelf } from './services/shelf';
import { registerShelfIpc } from './ipc/shelf';
import { createWaWeb, WA_PARTITION } from './services/whatsapp-web';
import { registerWaWebIpc } from './ipc/whatsapp-web';
import { createAgents } from './services/agents';
import { registerAgentsIpc } from './ipc/agents';
import { createMcp, mergeMcpTokens } from './services/mcp';
import { registerMcpIpc } from './ipc/mcp';
import {
  execFile as cpExecFile,
  execFileSync as cpExecFileSync,
  spawn as cpSpawn,
  spawnSync as cpSpawnSync,
} from 'node:child_process';
import { registerKobiAppIpc, registerServicesIpc, ttsPusher } from './ipc/kobi';
import { captureAllPanelScreens, type CaptureOptions } from './services/screen-capture';
import { registerNotchCmdIpc } from './ipc/notch-cmd';
import { APP_NAME } from '../shared/constants';
import { uid } from '../shared/util/id';
import { createLogger } from '../shared/util/logger';
import type { AiCtx } from './services/ai/context';
import { advance } from './state/reducers/timers-reminders';
import type { WinCtx } from './windows/context';
import { createLock } from './windows/lock';
import { createMenus } from './windows/menus';
import { createMonitorOpener } from './windows/monitor';
import { vpnConnect } from './platform/win/vpn';
import { createNotchWindow } from './windows/notch';
import { createPages } from './windows/pages';
import { createWindowRegistry } from './windows/registry';
import { installNavigationGuards, lockWebPartitionPermissions } from './windows/security';
import { createTray } from './windows/tray';
import { createWidgetWindows } from './windows/widgets';
import { registerAiIpc } from './ipc/ai';
import { registerMailIpc } from './ipc/mail';
import { registerMusicIpc } from './ipc/music';
import { registerNotifsIpc } from './ipc/notifs';
import { registerVoiceIpc } from './ipc/voice';
import { registerPhoneIpc } from './ipc/phone';
import { createSenderValidator } from './ipc/sender';
import { registerStoreIpc } from './ipc/store';
import { platform } from './platform';
import { createFirewall } from './platform/win/firewall';
import { createAi } from './services/ai';
import { createMemLearn } from './services/ai/memory';
import { createKobiChat } from './services/ai/routines';
import { createAlerts } from './services/alerts';
import { createClaudeCli } from './services/claude-cli';
import { createDownloadsWatch } from './services/downloads-watch';
import { createEmail } from './services/email';
import { createExtBridge } from './services/ext-bridge';
import { createFullscreen } from './services/fullscreen';
import { createHotkeys } from './services/hotkeys';
import { createLocalAssets } from './services/local-assets';
import { createReminders } from './services/reminders';
import { createStt } from './services/stt';
import { createSysInfo } from './services/sysinfo';
import { createTimers } from './services/timers';
import { createWeb } from './services/web';
import { createIntegrations } from './services/integrations';
import { createSeqRun } from './services/music/seq';
import { createPremium } from './services/premium';
import { createVozConta } from './services/premium/conta';
import type { Frase } from '../shared/types/notch';
import { createFrases } from './services/premium/frases';
import { createInstagram, IG_PARTITION } from './services/shelf/instagram';
import { registerPremiumIpc } from './ipc/premium';
import { createMusic } from './services/music';
import { createDucking } from './services/music/ducking';
import { createMusicMemory } from './services/music/memory';
import { createNotifications } from './services/notifications';
import { createPhone } from './services/phone/server';
import { createPcscanClient } from './services/pcscan';
import { Secrets, unsealIntegr } from './services/secrets';
import { createTts } from './services/tts';
import { createUpdater } from './services/updater';
import { Store } from './state/store';
import { filterStateForRenderer } from './state/filter-state';

const storeLog = createLogger('store');
const ipcLog = createLogger('ipc');
const endpointsLog = createLogger('endpoints');
const shelfLog = createLogger('shelf');

/** O estado do app. O caminho do data.json é lido a cada gravação, como o `dataFile()` original. */
export const store = new Store({
  dataFile: () => path.join(app.getPath('userData'), 'data.json'),
  safeStorage,
  logError: (e) => storeLog.error('save/load', e),
  // T18.18: tokens dos conectores MCP ficam cifrados no secrets.bin, fora do data.json
  mcpTokens: (list) => {
    const s = secrets.load();
    s['mcp'] = mergeMcpTokens(s['mcp'] as Record<string, string> | undefined, list);
    secrets.save();
  },
});

const BUILT_PAGES = path.join(app.getAppPath(), 'out', 'renderer', 'pages');
/**
 * `npm run dev`: as telas vêm do servidor do Vite (recarga na hora) em vez de `out/renderer`. Só fora do pacote, e só
 * a origem do Vite (localhost) é aceita como página do app.
 */
const DEV_URL = !app.isPackaged ? process.env['ELECTRON_RENDERER_URL'] : undefined;
const DEV_ORIGIN = DEV_URL ? new URL(DEV_URL).origin : undefined;
if (DEV_URL) {
  // um lugar só, em vez de cada janela: `loadFile(out/renderer/pages/x/index.html)` vira a mesma página no Vite
  const loadFile = BrowserWindow.prototype.loadFile;
  BrowserWindow.prototype.loadFile = function (file, opts) {
    const rel = path.relative(BUILT_PAGES, path.resolve(file)).replace(/\\/g, '/');
    if (rel.startsWith('..') || path.isAbsolute(rel)) return loadFile.call(this, file, opts);
    const u = new URL('/pages/' + rel, DEV_URL);
    for (const [k, v] of Object.entries(opts?.query || {})) u.searchParams.set(k, v);
    if (opts?.hash) u.hash = opts.hash;
    return this.loadURL(u.href);
  };
}

/** Registro tipado dos canais IPC com validação zod e checagem de `senderFrame` (T16.4). */
export const registry = new IpcRegistry(
  ipcMain as never,
  ipcLog,
  createSenderValidator(BUILT_PAGES, DEV_ORIGIN),
);

/* ---------------- configuração dos servidores (D5) ---------------- */
const endpoints = () =>
  getEndpoints({
    root: app.getAppPath(),
    isPackaged: app.isPackaged,
    resourcesPath: process.resourcesPath,
    warn: (m) => endpointsLog.warn(m),
  });

/* ---------------- plataforma ---------------- */
const plat = platform();
export const MAC = plat.mac;
export const desk = plat.desktop;
export const volume = plat.volume;

/* ---------------- atualização, voz, verificação do PC, segredos ---------------- */
export const updater = createUpdater({
  appVersion: () => app.getVersion(),
  feed: () => endpoints().updateFeed,
  page: () => endpoints().updatePage,
  changelog: (pkg as { kobi?: { changelog?: unknown[] } }).kobi?.changelog ?? [],
  platform: process.platform,
  arch: process.arch,
  emit: (st) => {
    for (const w of BrowserWindow.getAllWindows())
      if (!w.isDestroyed()) w.webContents.send('upd', st);
  },
  notify: (n) => {
    if (Notification.isSupported()) new Notification(n).show();
  },
  openExternal: (u) => void shell.openExternal(u),
  exit: (c) => app.exit(c),
  // 4.9.25: pela rede do Chromium (aceita antivírus que inspeciona HTTPS e o proxy do Windows; o fetch do Node recusava)
  fetchFn: ((u: string, o?: RequestInit) => net.fetch(u, o as never)) as typeof fetch,
});

export const tts = createTts({
  userDataPath: () => app.getPath('userData'),
  platform: process.platform,
});
export const pcscan = createPcscanClient(path.join(__dirname, 'pcscan-worker.js'));
export const secrets = new Secrets({ safeStorage, userDataPath: () => app.getPath('userData') });

/* ---------------- e-mail, integrações e celular (F6) ---------------- */
const applySettings = (p: Record<string, unknown>): void => store.dispatch('settings', p);
export const email = createEmail({
  mail: () => store.state.settings.mail,
  applySettings,
  safeStorage,
});
export const integrations = createIntegrations({
  integr: () => unsealIntegr(store.state.settings.integr, safeStorage),
  applySettings,
});
/** O celular recebe o `ctx` em `phone.init(ctx)` (música, chat, sysInfo...). */
export const phone = createPhone({
  userDataPath: () => app.getPath('userData'),
  pagesDir: path.join(app.getAppPath(), 'out', 'renderer', 'phone'),
  safeStorage,
});
const firewall = createFirewall({ platform: process.platform });

/* ---------------- música, ducking e notificações (F7) ---------------- */
/** Ganchos para as janelas (os serviços nascem antes delas); ligados na seção "janelas". */
const hooks: {
  notch: (m: Record<string, unknown>) => void;
  sendNotifs: (n: unknown) => void;
  openQueue: (parent: unknown) => void;
  closeQueue: () => void;
  toPanel: (ch: string, msg: unknown) => void;
  dlOllama: (s: unknown, label: string) => void;
  bringFront: () => void;
  hasWidgets: () => boolean;
  sendMods: (down: boolean) => void;
  notchWin: () => { isDestroyed: () => boolean; hide: () => void; showInactive: () => void } | null;
  notchDisplay: () => {
    scaleFactor: number;
    bounds: { x: number; y: number; width: number; height: number };
  };
  openAlarm: (info: { kind: string; id: string; title: string; when: string }) => void;
  openTasksApp: () => void;
  advance: (r: never) => void;
} = {
  notch: () => {},
  sendNotifs: () => {},
  openQueue: () => {},
  closeQueue: () => {},
  toPanel: () => {},
  dlOllama: () => {},
  bringFront: () => {},
  hasWidgets: () => false,
  sendMods: () => {},
  notchWin: () => null,
  notchDisplay: () => ({ scaleFactor: 1, bounds: { x: 0, y: 0, width: 0, height: 0 } }),
  openAlarm: () => {},
  openTasksApp: () => {},
  advance: () => {},
};
const resources = app.isPackaged
  ? path.join(process.resourcesPath, 'resources')
  : path.join(app.getAppPath(), 'resources');
const resource = (f: string): string => path.join(resources, f);
const openExternal = (u: string): void => void shell.openExternal(u);

export const music = createMusic({
  isMac: process.platform === 'darwin',
  mac: MAC,
  native: plat.native,
  scriptPath: resource('music.ps1'),
  pid: process.pid,
  userDataPath: () => app.getPath('userData'),
  appData: process.env['APPDATA'] || '',
  openExternal,
  safeStorage,
});
export const musicMem = createMusicMemory({
  musicHist: () => store.state.settings.musicHist,
  memories: () => store.state.memories,
  secrets: () => secrets.load() as Record<string, unknown>,
  bumpMusicHist: (a) => store.bumpMusicHist(a),
  openExternal,
  platform: process.platform,
});
export const ducking = createDucking({
  music,
  volume,
  voice: () => store.state.settings.voice,
  captureMode: !!process.env['DW_CAPTURE'],
  busy: () => seqRun.busy(), // 4.9.22: durante a apresentação do J.A.R.V.I.S a música continua
  userDataPath: () => app.getPath('userData'),
  notch: (m) => hooks.notch(m as never),
});
/** 4.9.21: WhatsApp no Kobi (T18.15). Gancho de teste (só em dev): página falsa no lugar do WhatsApp Web. */
const WA_URL = (!app.isPackaged && process.env['KOBI_TEST_WAWEB_URL']) || OTHER.whatsappWeb;
/** 4.9.21: conexões MCP (T18.18). */
export const mcp = createMcp({
  servers: () => (store.state.settings.mcp || { servers: [] }).servers as never,
  getToken: (id) => String(((secrets.load()['mcp'] || {}) as Record<string, string>)[id] || ''),
  onStatus: (st) => hooks.toPanel('mcp', st),
  spawn: (c, a, o) => cpSpawn(c, a, o),
  platform: process.platform,
  env: process.env,
});
/** 4.9.21: IAs do PC (Claude Code, Codex, Gemini CLI) (T18.17). */
export const agents = createAgents({
  platform: process.platform,
  home: os.homedir(),
  env: process.env,
  tmpdir: os.tmpdir(),
  documentsPath: () => app.getPath('documents'),
  spawn: (c, a, o) => cpSpawn(c, a, o),
  execFile: (c, a, o, cb) =>
    cpExecFile(c, a, { ...o, encoding: 'utf8' }, (err, out) => cb(err, String(out))),
  killTree: (pid) =>
    void cpSpawnSync('taskkill', ['/pid', String(pid), '/T', '/F'], { windowsHide: true }),
  regQuery: (key) =>
    cpExecFileSync('reg.exe', ['query', key, '/v', 'Path'], {
      windowsHide: true,
      timeout: 4000,
      encoding: 'utf8',
    }),
  // 4.9.21: envia por SMTP pela conta de e-mail do Kobi; sem conta, abre o app de e-mail com a mensagem pronta
  sendMail: (m) => email.send(m),
  apply: (t, p) => store.dispatch(t, p),
  openExternal,
  openPath: (p) => void shell.openPath(p),
  showItemInFolder: (p) => shell.showItemInFolder(p),
});
/** O app do WhatsApp para Windows está instalado? (4.9.22, main.js:6690) */
function waDesktopApp(): boolean {
  try {
    return (
      process.platform === 'win32' &&
      fs.existsSync(
        path.join(
          process.env['LOCALAPPDATA'] || '',
          'Packages',
          '5319275A.WhatsAppDesktop_cv1g1gvanyjgm',
        ),
      )
    );
  } catch {
    return false;
  }
}
export const waWeb = createWaWeb({
  createWindow: (o) => new BrowserWindow(o as never) as never,
  clearSession: () => void session.fromPartition(WA_PARTITION).clearStorageData(),
  flushSession: () => {
    const s = session.fromPartition(WA_PARTITION);
    s.flushStorageData();
    s.cookies.flushStore().catch((e: unknown) => ipcLog.warn('whatsapp: cookies não gravados', e));
  },
  openExternal,
  notch: (m) => hooks.notch(m as never),
  toPanel: (ch, m) => hooks.toPanel(ch, m),
  notifsCfg: () => store.state.settings.notchCfg.notifs,
  enabled: () => !!store.state.settings.waWeb,
  setEnabled: (on) => applySettings({ waWeb: on }),
  quitting: () => flags.quitting,
  desktopApp: waDesktopApp,
  stt: (wav, name) => stt.sttCloud(wav, name),
  icon: resource('icon.png'),
  url: WA_URL,
});
/* ---------------- voz J.A.R.V.I.S. pelo servidor de voz (4.9.22, T19.10; ADR 018) ---------------- */
const vozServer = () => ({
  api: endpoints().licenseApi,
  id: undefined,
  device: '',
});
export const premium = createPremium({
  userDataPath: () => app.getPath('userData'),
  server: vozServer,
  onSpent: (n) => hooks.toPanel('voz', { gasto: n }),
});
/** 4.9.22 (T19.13): volume da música e do PC durante a apresentação do J.A.R.V.I.S. O log só tem volumes e horários. */
export const seqRun = createSeqRun({
  volume,
  spVolume: (s) => music.spVolume(s),
  platform: process.platform,
  voice: () => store.state.settings.voice,
  licenseId: () => undefined,
  premium,
  duck: { active: () => ducking.state.active, restore: (f) => void ducking.duckRestore(f) },
  log: (line) => {
    try {
      fs.appendFileSync(path.join(app.getPath('userData'), 'jarvis-log.txt'), line + '\n');
    } catch {
      // o registro é só para achar falhas: sem disco, segue sem ele
    }
  },
});
const vozConta = createVozConta({
  server: vozServer,
  linkOrigins: () => [endpoints().licenseApi, endpoints().checkoutUrl],
  openLink: (u) => (process.env['DW_CAPTURE'] ? undefined : void shell.openExternal(u)),
  toPanel: (ch, m) => hooks.toPanel(ch, m),
  notch: (m) => hooks.notch(m as never),
  owned: () => {
    const v = store.state.settings.voice;
    if (v.jarvisOwned) return;
    v.jarvisOwned = true;
    store.save();
    store.broadcast();
  },
  // mesmo que tocar em "Selecionar" no J.A.R.V.I.S
  ligar: () => {
    const v = store.state.settings.voice;
    const a = store.state.settings.ai;
    if (a.personality !== 'jarvis') v.prevPersona = a.personality || 'divertido';
    v.premium = true;
    v.jarvisOwned = true;
    v.tts = true;
    a.personality = 'jarvis';
    store.save();
    store.broadcast();
  },
});
export const notifications = createNotifications({
  cfg: () => store.state.settings.notchCfg.notifs,
  notchOn: () => !!store.state.settings.notch,
  hasNotifsWidget: () => !!store.state.widgets?.some((w) => w.type === 'notifs'),
  sendToWidgets: (n) => hooks.sendNotifs(n),
  notch: (m) => hooks.notch(m as never),
  scriptPath: resource('notifs.ps1'),
  pid: process.pid,
  contacts: () => store.state.contacts,
  upsertContactPhone: (found, name, tel) => store.upsertContactPhone(found, name, tel),
  openExternal,
  appForProtocol: (p) => app.getApplicationNameForProtocol(p),
  platform: process.platform,
  desk,
  waWeb,
  openPanel: (t) => pages.openPanel(t),
});

/* ---------------- IA e features (F8) ---------------- */
const frases = createFrases(path.join(app.getPath('userData'), 'jarvis-frases'));

export const ai = createAi({
  isMac: MAC.IS_MAC,
  mcp, // 4.9.21: ferramentas dos conectores MCP (T18.22)
  mac: MAC as never,
  shell: {
    openExternal: (u) => void shell.openExternal(u),
    openPath: (p) => shell.openPath(p),
    showItemInFolder: (p) => shell.showItemInFolder(p),
  },
  clipboard,
  getPath: (n) => app.getPath(n as Parameters<typeof app.getPath>[0]),
  appForProtocol: (p) => app.getApplicationNameForProtocol(p),
  integrations,
});
const memLearn = createMemLearn({
  memoryOn: () => store.state.settings.memoryOn,
  secrets: () => secrets.load() as Record<string, unknown>,
  memories: () => store.state.memories,
  addMemory: (text) => void store.dispatch('memory.add', { text }),
});
/** "Falar com o Kobi": grava no chat, pergunta à IA e manda a resposta ao entalho e ao painel. */
export const kobiChat = createKobiChat({
  chat: (t) => ai.chat(t),
  appendChat: (m) => store.appendChat(m),
  appendChatReply: (m) => store.appendChatReply(m),
  notch: (m) => hooks.notch(m as never),
  pushChat: () => hooks.toPanel('chat', store.state.chat),
  memLearn,
  takeSeq: () => ai.takeSeq(),
  seqPrepare: (seq) => seqRun.prepare(seq),
});

/* ---------------- voz no main, web, teclas e serviços de apoio (F9) ---------------- */
const notchTo = (m: unknown): void => hooks.notch(m as never);
const notify = (o: Electron.NotificationConstructorOptions, onClick?: () => void): void => {
  const n = new Notification(o);
  if (onClick) n.on('click', onClick);
  n.show();
};
export const stt = createStt({
  settings: () => store.state.settings as never,
  contacts: () => store.state.contacts,
  secrets: () => secrets.load() as Record<string, unknown>,
  setVocab: (v) => store.setVocab(v),
});
export const web = createWeb({
  createWindow: (o) => new BrowserWindow(o as never) as never,
  documentsPath: () => app.getPath('documents'),
  openPath: (p) => shell.openPath(p),
  captureMode: !!process.env['DW_CAPTURE'],
});
export const hotkeys = createHotkeys({
  globalShortcut,
  desk,
  mac: MAC,
  isWin: plat.isWin,
  settings: () => store.state.settings as never,
  turnNotchOn: () => store.dispatch('settings', { notch: true }),
  notch: notchTo,
  bringFront: () => hooks.bringFront(),
  hasWidgets: () => hooks.hasWidgets(),
  sendMods: (down) => hooks.sendMods(down),
  saveFrontKey: (acc) => store.setFrontKey(acc),
});
export const localAssets = createLocalAssets({ resDir: resources });
export const downloads = createDownloadsWatch({
  notch: notchTo,
  downloadsDir: () => app.getPath('downloads'),
});
export const claudeCli = createClaudeCli({
  isMac: MAC.IS_MAC,
  isLinux: plat.isLinux,
  mac: MAC as never,
  settings: () => store.state.settings as never,
  notch: notchTo,
});
export const sysinfo = createSysInfo();
export const fullscreen = createFullscreen({
  notchWin: () => hooks.notchWin(),
  notchCfg: () => store.state.settings.notchCfg,
  ownHwnds: () =>
    BrowserWindow.getAllWindows()
      .filter((w) => !w.isDestroyed())
      .map((w) => desk.hwndOf(w)),
  fullscreenRect: (own) => desk.fullscreenRect(own as never) as never,
  notchDisplay: () => hooks.notchDisplay(),
  notch: notchTo,
  recreate: () => notchWin.recreate(),
});
export const alerts = createAlerts({
  settings: () => store.state.settings as never,
  fsHidden: () => fullscreen.fsHidden(),
  sysInfo: () => sysinfo.sysInfo(),
  notch: notchTo,
});
const icon = path.join(resources, 'icon.png');
export const checkReminders = createReminders({
  state: () => store.state as never,
  notifSupported: () => Notification.isSupported(),
  notify,
  icon,
  openAlarm: (i) => hooks.openAlarm(i),
  bringFront: () => hooks.bringFront(),
  openTasksApp: () => hooks.openTasksApp(),
  advance: (r) => hooks.advance(r as never),
  save: () => store.save(),
  broadcast: () => store.broadcast(),
});
export const checkTimers = createTimers({
  timers: () => store.state.timers,
  notifSupported: () => Notification.isSupported(),
  notify: (o) => notify(o),
  icon,
  openAlarm: (i) => hooks.openAlarm(i),
  addXp: (n, why) => store.addXp(n, why),
  clearFocus: () => store.setFocusUntil(0),
  save: () => store.save(),
  broadcast: () => store.broadcast(),
});

/** 4.9.21 (T18.34): ponte local com a extensão "Kobi no Chrome" (127.0.0.1:47831). */
export const extBridge = createExtBridge({
  allowedOrigin: () => {
    const id = endpoints().chromeExtId;
    return id ? 'chrome-extension://' + id : '';
  },
  token: () =>
    String(
      secrets.load()['extToken'] || (!app.isPackaged ? process.env['KOBI_EXT_TOKEN'] || '' : ''),
    ),
  enabled: () => store.state.settings.ai.perms.web !== false,
  secrets: () => secrets.load() as Record<string, unknown>,
});

/* ---------------- janelas (F10) ---------------- */
const ROOT = app.getAppPath();
const pagePath = (f: string): string =>
  path.join(BUILT_PAGES, f.replace(/\.html$/, ''), 'index.html');
const PRELOAD = path.join(ROOT, 'out', 'preload', 'index.js');
export const ICON = path.join(resources, 'icon.png');
const later = (fn: () => void, ms: number): unknown => setTimeout(fn, ms);
const unlater = (h: unknown): void => clearTimeout(h as ReturnType<typeof setTimeout>);
const every = (fn: () => void, ms: number): unknown => setInterval(fn, ms);
const unevery = (h: unknown): void => clearInterval(h as ReturnType<typeof setInterval>);

/** Janelas de widget por id, flags do app e o registro das janelas por nome. */
export const wins = new Map<string, BrowserWindow>();
export const flags = { hidden: false, quitting: false };
/** 4.9.21: modo de compatibilidade (bandeja, Configurações → Entalho, `compat:*`). */
/** 4.9.21: gravador de tela (T18.13). */
export const recorder = createRecorder({
  BrowserWindow: BrowserWindow as never,
  screen: screen as never,
  desktopCapturer: desktopCapturer as never,
  shell,
  ipc: ipcMain as never,
  // gancho de teste (só em dev): grava numa pasta temporária em vez de Vídeos
  videosDir: () => (!app.isPackaged && process.env['KOBI_TEST_VIDEOS']) || app.getPath('videos'),
  notch: (m) => notchWin.notch(m),
  notchWin: () => winReg.raw('notch'),
  page: pagePath,
  preload: path.join(ROOT, 'out', 'preload', 'recorder.js'),
  platform: process.platform,
});
/** 4.9.21: gaveta do entalho (T18.14). */
const igSession = () => session.fromPartition(IG_PARTITION);
/** T20.20: login do Instagram numa janela própria, para baixar Reels (D20.5). */
export const instagram = createInstagram({
  userData: () => app.getPath('userData'),
  session: igSession,
  createWindow: () =>
    new BrowserWindow({
      width: 460,
      height: 720,
      title: 'Conectar o Instagram ao OpenKobi',
      autoHideMenuBar: true,
      webPreferences: { partition: IG_PARTITION, sandbox: true, contextIsolation: true },
    }),
});
export const shelf = createShelf({
  instagram,
  userData: () => app.getPath('userData'),
  nativeImage: nativeImage as never,
  getFileIcon: (p) => app.getFileIcon(p, { size: 'large' }) as never,
  shell,
  iconPath: ICON,
  platform: process.platform,
});
export const compat = createCompat({ userData: () => app.getPath('userData'), app });
const winReg = createWindowRegistry<BrowserWindow>();
export const winCtx: WinCtx = {
  el: { BrowserWindow, screen, app },
  store,
  desk,
  isMac: MAC.IS_MAC,
  isLinux: plat.isLinux,
  captureMode: !!process.env['DW_CAPTURE'],
  icon: ICON,
  preload: PRELOAD,
  page: pagePath,
  reg: winReg,
  wins,
  flags,
  setTimeout: later,
  clearTimeout: unlater,
  setInterval: every,
  clearInterval: unevery,
};
const apply = (t: string, p?: unknown): void => void store.dispatch(t, p);
const quitApp = (): void => {
  flags.quitting = true;
  app.quit();
};

export const pages = createPages(winCtx, {
  notch: (m) => notchWin.notch(m),
  notchDisplay: () => notchWin.notchDisplay(),
});
export const widgetWins = createWidgetWindows(winCtx, {
  widgetMenu: (id, w) => menus.widgetMenu(id, w),
  updateTray: () => trayApi.updateTray(),
});
export const notchWin = createNotchWindow(winCtx, {
  music,
  find: widgetWins.find,
  fsHidden: () => fullscreen.fsHidden(),
  mouseDown: MAC.mouseDown,
  Menu,
  clipboard,
  shell,
});
export const menus = createMenus(winCtx, {
  Menu,
  shell,
  dialog,
  openPrompt: pages.openPrompt,
  openTasksApp: () => pages.openTasksApp(),
  openSettings: (t) => pages.openSettings(t),
  showWelcome: () => pages.showWelcome(),
  uid,
});
let tray: Tray | null = null;
export const trayApi = createTray(winCtx, {
  Menu,
  tray: () => tray,
  openPanel: (t) => pages.openPanel(t),
  openSettings: (t) => pages.openSettings(t),
  showWelcome: () => pages.showWelcome(),
  openTasksApp: () => pages.openTasksApp(),
  bringFront: () => widgetWins.bringFront(),
  setHidden: (v) => widgetWins.setHidden(v),
  notch: (m) => notchWin.notch(m),
  app,
  execPath: process.execPath,
  linux: plat.isLinux ? plat.linux : null,
  compat,
});
export const lock = createLock(winCtx, {
  secrets: secrets as never,
  notch: (m) => notchWin.notch(m),
});
const monitor = createMonitorOpener({ screen, desk, openExternal: (u) => shell.openExternal(u) });

/** Cria a bandeja (no boot, depois da licença). */
export function createTrayIcon(): void {
  tray = new Tray(
    nativeImage.createFromPath(ICON).resize({ width: 16, height: 16, quality: 'best' }),
  );
  tray.setToolTip(APP_NAME);
  tray.on('click', () => pages.openPanel());
  trayApi.updateTray();
}

// os serviços criados antes das janelas falam com elas por estes ganchos
hooks.notch = (m) => notchWin.notch(m);
hooks.sendNotifs = (n) => {
  for (const [id, win] of wins) {
    const w = widgetWins.find(id);
    if (w && w.type === 'notifs' && !win.isDestroyed()) win.webContents.send('notifs', n);
  }
};
hooks.openQueue = (parent) => pages.openQueue(parent as BrowserWindow | null);
hooks.closeQueue = () => winReg.close('queue');
hooks.toPanel = (ch, m) => pages.toPanel(ch, m);
hooks.dlOllama = (s, label) => downloads.dlOllama(s as never, label);
hooks.bringFront = () => widgetWins.bringFront();
hooks.hasWidgets = () => wins.size > 0;
hooks.sendMods = (down) => {
  for (const win of wins.values()) if (!win.isDestroyed()) win.webContents.send('mods', { down });
};
hooks.notchWin = () => winReg.raw('notch');
hooks.notchDisplay = () => notchWin.notchDisplay();
hooks.openAlarm = (i) => pages.openAlarm(i);
hooks.openTasksApp = () => pages.openTasksApp();
hooks.advance = (r) => advance(r as never);

// o estado vive no store; estas são as funções que ele chama (efeitos dos reducers, ADR 011)
store.attach({
  wins: wins as never,
  workArea: () => screen.getPrimaryDisplay().workArea,
  workAreaAt: (p) => screen.getDisplayNearestPoint(p).workArea,
  defer: (fn) => void later(fn, 0),
  registerKobiKeys: () => hotkeys.registerKobiKeys(),
  openWidget: (w) => widgetWins.openWidget(w),
  resizeWidget: (w) => widgetWins.resizeWidget(w),
  moveWidget: (w) => widgetWins.moveWidget(w),
  applyPinning: () => widgetWins.applyPinning(),
  applyFloat: (id) => widgetWins.applyFloat(id),
  setStartup: (on) => trayApi.setStartup(on),
  bringFront: () => widgetWins.bringFront(),
  notch: (m) => notchWin.notch(m),
  updateTray: () => trayApi.updateTray(),
  afterApply: () => {
    trayApi.updateTray();
    notifications.syncNotifWatcher();
    notchWin.syncNotch();
    notchWin.syncMusic();
    extBridge.sync();
  },
});
store.subscribe((s) => {
  const pub = filterStateForRenderer(s, safeStorage);
  for (const w of BrowserWindow.getAllWindows())
    if (!w.isDestroyed()) w.webContents.send('state', pub);
});

/* ---------------- o `C` da IA e do celular (o `ctx` de initKobi) ---------------- */
function aiCtx(): AiCtx {
  const S = () => store.state;
  const notch = (m: Record<string, unknown>): void => notchWin.notch(m);
  const turnOn = (): void => {
    if (!S().settings.notch) apply('settings', { notch: true });
  };
  const ctx = {
    getState: S,
    getChat: () => S().chat || [],
    apply,
    music,
    desk,
    runClaude: (p: unknown) => claudeCli.runClaude(p),
    // 4.9.21: passos de rotina (janelas, Win+M e VPN do Windows)
    placeWindow: (app: string, which: unknown, pos: string) => monitor.placeWindow(app, which, pos),
    minimizeAll: () => monitor.minimizeAll(),
    vpnConnect: (name: string) => vpnConnect(name),
    // 4.9.21: criar/apagar rotinas pela IA (até 40, salva e transmite)
    saveRoutines: (list: unknown[]) => store.setRoutines(list),
    bringFront: () => widgetWins.bringFront(),
    sysInfo: () => sysinfo.sysInfo(),
    musicCmd: (c: string) => {
      if (c === 'volup' || c === 'voldown') {
        void ducking.volAdjust({ rel: c === 'volup' ? 1 : -1, step: 6 });
        return;
      }
      if (MAC.IS_MAC && /^vol|mute/.test(c)) {
        if (c === 'mute') void MAC.muteToggle();
        else void MAC.volStep(c === 'volup' ? 6 : -6);
        return;
      }
      const VK: Record<string, number> = { volup: 0xaf, voldown: 0xae, mute: 0xad };
      const vk = VK[c];
      if (vk) {
        desk.tapKey(vk);
        desk.tapKey(vk);
      } else music.send(c);
    },
    musicPlay: async (q: string) => {
      const app0 = (S().settings.musicApp as string) || 'spotify';
      if (app0 !== 'spotify') {
        const q1 = String(q || '').trim() ? await musicMem.musicFix(q) : '';
        return musicMem.musicOther(app0, q1);
      }
      const q2 = await musicMem.musicFix(q);
      // Spotify escolhido mas nem instalado nem conectado: não fica preso procurando, usa o YouTube Music
      if (
        String(q2 || '').trim() &&
        !(music.status && music.status().connected) &&
        !musicMem.hasProtocol('spotify')
      )
        return musicMem.musicOther('youtubemusic', q2);
      // Spotify travou (12 s sem tocar) ou deu erro na busca: troca sozinho para o YouTube Music
      if (String(q2 || '').trim()) {
        const r0 = await Promise.race([
          music.playSearch(q2, (s) => notch({ musicCard: s })),
          new Promise<null>((res) => later(() => res(null), 12000)),
        ]);
        if (!r0 || /^(Sua conexão com o Spotify expirou|Não consegui|Não deu)/i.test(r0))
          return musicMem.musicOther('youtubemusic', q2);
        musicMem.musicRemember(r0);
        return r0;
      }
      const r = await music.playSearch(q2, (s) => notch({ musicCard: s }));
      musicMem.musicRemember(r);
      return r;
    },
    musicResume: () => music.resume((s) => notch({ musicCard: s })),
    chat: kobiChat,
    seqStart: (st: unknown) => seqRun.start(st),
    setEvents: (list: unknown) => store.setEvents(list as never),
    notifyPhone: (t: string) => notch({ reply: { text: t, mood: 'happy', from: 'phone' } }),
    // celular só como microfone: o som vai direto para o ouvido do Kobi (entalho e Configurações)
    phoneAudio: (buf: unknown) => {
      for (const w of [winReg.raw('notch'), winReg.raw('settings'), winReg.raw('test')])
        if (w && !w.isDestroyed()) w.webContents.send('phoneAudio', buf);
    },
    phoneMic: (t: string, wake: boolean) => {
      turnOn();
      notch(wake ? { phoneWake: true } : { phoneHeard: t });
    },
    getKey: (p: string) => secrets.getKey(p),
    addXp: (n: number, why?: string) => store.addXp(n, why),
    musicDevices: () => music.devices(),
    musicTransfer: (id: string) => music.transfer(id),
    onClips: (list: string[]) => notch({ clips: list }),
    volAdjust: ducking.volAdjust,
    duckPaused: () => !!(ducking.state.active && ducking.state.paused),
    duckKeepPaused: ducking.duckKeepPaused,
    readPage: web.readPage,
    webSearch: web.webSearch,
    makePdf: web.makePdf,
    openOnMonitor: monitor.openOnMonitor,
    monitors: () => screen.getAllDisplays().length,
    memFx: (o: unknown) => notch({ memfx: o }), // animação do cérebro procurando na memória
    showView: (v: string) => {
      turnOn();
      later(() => notch({ open: true, view: v }), 200);
    },
    pcScanOpen: () => {
      turnOn();
      later(() => notch({ open: true, view: 'pcscan', pcscanStart: true }), 200);
    },
    pcClean: (o: unknown) => pcscan.clean(o as never),
    onWork: (w: unknown) => notch({ work: w || false }),
    // T20.16: frases prontas do J.A.R.V.I.S. (sem o pacote em userData, nada acontece)
    frases,
    preSay: (list: Frase[]) => notch({ preSay: list }),
    filler: () => {
      const f = frases.pick(['pensando'], { humor: 0.15 });
      if (f) notch({ filler: f });
    },
    confirmAction: async ({ title, detail }: { title: string; detail: string }) => {
      if (process.env['DW_CAPTURE']) return false;
      const win = BrowserWindow.getFocusedWindow() ?? undefined;
      const opts: Electron.MessageBoxOptions = {
        type: 'warning',
        buttons: ['Confirmar', 'Cancelar'],
        defaultId: 1,
        cancelId: 1,
        noLink: true,
        title: 'Confirmar ação do OpenKobi',
        message: title,
        detail,
      };
      const r = win ? await dialog.showMessageBox(win, opts) : await dialog.showMessageBox(opts);
      return r.response === 0;
    },
    email,
    browserTask: (tarefa: string) => extBridge.browserTask(tarefa),
  };
  return ctx as unknown as AiCtx;
}

/** Instala proteções globais de navegação, popups e sessão `persist:kobi-web` antes de abrir janelas (T16.7). */
export function installAppSecurity(): void {
  const webSes = session.fromPartition('persist:kobi-web');
  installNavigationGuards(
    app as never,
    BUILT_PAGES,
    webSes,
    { session: session.fromPartition(WA_PARTITION), origin: new URL(WA_URL).origin },
    DEV_ORIGIN,
    igSession(),
  );
  lockWebPartitionPermissions(webSes as never);
  lockWebPartitionPermissions(igSession() as never);
}

/** O `initKobi` do main.js: liga a IA e o celular ao app e começa os relógios do Kobi. */
export function initKobi(): void {
  const ctx = aiCtx();
  ai.init(ctx);
  phone.init(ctx as never);
  every(alerts.wellnessTick, 60e3);
  every(() => void alerts.alertsTick(), 30e3);
  later(() => void updater.check(false), 20000);
  every(() => void updater.check(false), 6 * 3600e3);
  localAssets.start();
  instagram.cleanup(); // D20.5: se o app caiu no meio de um download, o arquivo de login não fica no disco
  // 4.9.21: conexões MCP sobem 4 s depois (mcp.js:489-492)
  later(() => void mcp.sync().catch((e: unknown) => storeLog.error('mcp', e)), 4000);
  session.defaultSession.setPermissionRequestHandler((_wc, perm, cb) =>
    cb(perm === 'media' || perm === 'notifications'),
  );
  session.defaultSession.setPermissionCheckHandler(
    (_wc, perm) => perm === 'media' || perm === 'notifications',
  );
  if (store.state.settings.phone.enabled) phone.start();
  extBridge.sync(); // T18.34: ponte local da extensão Kobi no Chrome no boot quando web !== false
  if (!process.env['DW_CAPTURE']) hotkeys.registerKobiKeys();
  every(fullscreen.pollFullscreen, 700);
  try {
    if (music.setWebSearch) music.setWebSearch(web.webSearch);
  } catch {
    // a busca na web é opcional para o Spotify
  }
  if (!process.env['DW_CAPTURE']) downloads.watchDownloads();
  // celular como microfone conectado? mostra um iconezinho no entalho
  let phoneMicOn = false;
  every(() => {
    let on = false;
    try {
      const s = phone.status() as { mic?: number };
      on = !!(s.mic && Date.now() - s.mic < 6000);
    } catch {
      // celular desligado
    }
    if (on !== phoneMicOn) {
      phoneMicOn = on;
      notchWin.notch({ phoneMic: on });
    }
  }, 1500);
  every(() => {
    const g = store.state.settings.gcal;
    if (g.ics && Date.now() - (g.lastSync || 0) > 15 * 60e3) void phone.syncGoogle();
  }, 60e3);
}

/* ---------------- handlers IPC do boot, na mesma ordem do main.js (ipc, kobiIpc, música, faceIpc) ---------------- */
const winOf = (e: { sender: unknown }): BrowserWindow | null =>
  BrowserWindow.fromWebContents(e.sender as never);
const coreDeps = (): CoreIpcDeps => ({
  compat,
  markQuitting: () => void (flags.quitting = true),
  menus,
  pages,
  find: (id) => widgetWins.find(id) as never,
  winOf,
  getFileIcon: (p) => app.getFileIcon(p, { size: 'large' }),
  sysinfo,
  openExternal: (u) => shell.openExternal(u),
  openPath: (p) => shell.openPath(p),
  userDataPath: () => app.getPath('userData'),
  showOpenDialog: (w, o) => (w ? dialog.showOpenDialog(w, o) : dialog.showOpenDialog(o)),
  bringFront: () => widgetWins.bringFront(),
  quit: quitApp,
});

export function registerBootHandlers(): void {
  // ipc()
  registerTsHandlers();
  registerCoreIpcA(registry, coreDeps());
  registerNotchCmdIpc(registry, {
    notchWin: () => winReg.raw('notch'),
    screen,
    notchDisplay: notchWin.notchDisplay,
    notchX: notchWin.notchX,
    notchY: notchWin.notchY,
    drag: notchWin.drag,
    lockPos: () => !!store.state.settings.notchCfg.lockPos,
    syncNotch: notchWin.syncNotch,
    notch: notchWin.notch,
    apply,
    desk,
    isMac: MAC.IS_MAC,
    isLinux: plat.isLinux,
    linux: plat.linux,
    openPath: (p) => shell.openPath(p),
    mac: MAC as never,
    runClaude: (p) => claudeCli.runClaude(p),
    pcscan: pcscan as never,
    openExternal: (u) => shell.openExternal(u),
    sysinfo,
    bringFront: () => widgetWins.bringFront(),
    openSettings: (t) => pages.openSettings(t),
    openTasksApp: () => pages.openTasksApp(),
    setTimeout: later,
    setInterval: every,
    clearInterval: unevery,
  });
  registerCoreIpcB(registry, coreDeps());
  // kobiIpc()
  registerAiHandlers();
  registerServiceHandlers(
    ttsPusher(
      () => tts.status(),
      (s) => pages.toPanel('tts', s),
    ),
    async () => {
      const base = endpoints().licenseApi;
      if (!base) return { error: 'offline' };
      try {
        const r = await fetch(base + '/avisos', { signal: AbortSignal.timeout(12000) });
        const j = (await r.json().catch(() => ({}))) as Record<string, unknown>;
        return r.ok ? j : { error: j['error'] || (r.status === 429 ? 'wait' : 'erro') };
      } catch {
        return { error: 'offline' };
      }
    },
  );
  registerVoiceHandlers();
  registerKobiAppIpc(registry, {
    notch: notchWin.notch,
    apply,
    settings: () => store.state.settings,
    openPanel: (t) => pages.openPanel(t),
    openSettings: (t) => pages.openSettings(t),
    closeOnboarding: pages.closeOnboarding,
    sysInfo: () => sysinfo.sysInfo(),
    capturePanel: async (sender, rawOpts) => {
      const w = BrowserWindow.fromWebContents(sender as never) ?? BrowserWindow.getFocusedWindow();
      const outRoot = (() => {
        try {
          return app.getPath('pictures');
        } catch {
          return os.tmpdir();
        }
      })();
      const opts = (rawOpts && typeof rawOpts === 'object' ? rawOpts : {}) as CaptureOptions;
      const res = await captureAllPanelScreens(w, outRoot, opts);
      if (res.ok && res.dir) void shell.openPath(res.dir);
      return res;
    },
    quit: quitApp,
    setTimeout: later,
  });
  registerPhoneMailHandlers();
  registerMusicNotifHandlers();
  registerFaceIpc(registry, { lock, secrets: secrets as never, apply, powerMonitor });
  registerRecorderIpc(registry, recorder); // 4.9.21 (T18.13)
  registerShelfIpc(registry, shelf, (m, e) => shelfLog.error(m, e), instagram); // 4.9.21 (T18.14), T20.20
  registerWaWebIpc(registry, waWeb); // 4.9.21 (T18.15)
  registerPremiumIpc(registry, {
    premium,
    conta: vozConta,
    voice: () => store.state.settings.voice,
  }); // 4.9.22 (T19.10)
  registerAgentsIpc(registry, { agents, state: () => store.state as never }); // 4.9.21 (T18.17)
  registerMcpIpc(registry, {
    mcp,
    pickFolder: async (sender) => {
      const w = BrowserWindow.fromWebContents(sender as never);
      const opts: Electron.OpenDialogOptions = {
        properties: ['openDirectory'],
        title: 'Pasta que o OpenKobi pode mexer',
      };
      const r = await (w ? dialog.showOpenDialog(w, opts) : dialog.showOpenDialog(opts));
      return r.canceled ? '' : r.filePaths[0] || '';
    },
  }); // 4.9.21 (T18.18)
}

/* ---------------- handlers IPC já em TS ---------------- */
/** `state`: chamado no início de `ipc()`. */
export const registerTsHandlers = (): void =>
  registerStoreIpc(registry, store, {
    appVersion: () => app.getVersion(),
    userDataPath: () => app.getPath('userData'),
    site: () => endpoints().licenseApi,
    safeStorage,
  });

/** mail:*, integr:test, phone:*, gcal:* (F6), no boot. */
export const registerPhoneMailHandlers = (): void => {
  registerMailIpc(registry, { email, integrations });
  registerPhoneIpc(registry, {
    store,
    phone,
    firewall,
    openExternal: (u) => void shell.openExternal(u),
  });
};

/** music:*, spotify:*, vol:music, duck, notif:*, notifs:*, wa:reply (F7), no boot. */
export const registerMusicNotifHandlers = (): void => {
  registerMusicIpc(registry, {
    music,
    ducking,
    volume,
    isMac: MAC.IS_MAC,
    desk,
    openExternal,
    openQueue: (e) => hooks.openQueue(BrowserWindow.fromWebContents(e.sender as never)),
    closeQueue: () => hooks.closeQueue(),
  });
  registerNotifsIpc(registry, { notifications, openExternal });
};

/** ai:*, clips:*, routine:run, learn:* (F8), no boot. */
export const registerAiHandlers = (): void =>
  registerAiIpc(registry, {
    ai,
    kobiChat,
    seq: seqRun,
    captureMode: !!process.env['DW_CAPTURE'],
    later,
    secrets: secrets as never,
    store,
    toPanel: (ch, m) => hooks.toPanel(ch, m),
    dlOllama: (s, label) => hooks.dlOllama(s, label),
    notch: (m) => hooks.notch(m),
    clipboard,
    pickFile: async (e, folder) => {
      const w = BrowserWindow.fromWebContents(e.sender as never);
      const opts: Electron.OpenDialogOptions = folder
        ? { title: 'Escolha a pasta', properties: ['openDirectory'] }
        : {
            title: 'Escolha o programa, ícone ou arquivo',
            defaultPath: app.getPath('desktop'),
            properties: ['openFile', 'dontAddToRecent'],
            filters: [
              {
                name: 'Programas e atalhos',
                extensions: ['lnk', 'url', 'exe', 'app', 'bat', 'cmd'],
              },
              { name: 'Qualquer arquivo', extensions: ['*'] },
            ],
          };
      const r = await (w ? dialog.showOpenDialog(w, opts) : dialog.showOpenDialog(opts));
      return r.canceled ? '' : r.filePaths[0] || '';
    },
    openExternal: (u) => shell.openExternal(u),
    openPath: (p) => shell.openPath(p),
    totalmem: () => os.totalmem(),
  });

/** stt:*, voice:*, hotkey:set, hold:mouse (F9), no boot. */
export const registerVoiceHandlers = (): void =>
  registerVoiceIpc(registry, {
    writeVoiceLog: (text) => {
      try {
        fs.writeFileSync(path.join(app.getPath('userData'), 'voz-log.txt'), text);
      } catch {
        // o registro é só para o suporte: sem disco, segue sem ele
      }
    },
    stt,
    localAssets,
    hotkeys,
    notch: (m) => hooks.notch(m),
    toPanel: (ch, m) => hooks.toPanel(ch, m),
  });

/** upd, tts, vol, mac e news:get (F5), no boot. `pushTtsStatus` manda o status de voz ao painel. */
export const registerServiceHandlers = (
  pushTtsStatus: () => void,
  news?: () => Promise<unknown>,
): void => registerServicesIpc(registry, { updater, tts, volume, mac: MAC, pushTtsStatus, news });

/**
 * Gancho de teste (só fora do app empacotado): grava os canais registrados em `KOBI_TEST_IPC_DUMP`
 * depois de `KOBI_TEST_IPC_WAIT_MS` (padrão 6 s) e encerra. Usado por tests/integration (T4.4).
 */
if (!app.isPackaged && process.env['KOBI_TEST_IPC_DUMP']) {
  const file = process.env['KOBI_TEST_IPC_DUMP'];
  setTimeout(
    () =>
      void (async () => {
        // T18.13: com KOBI_TEST_REC, grava 2 s de verdade (pasta KOBI_TEST_VIDEOS) e informa o tamanho
        let rec: Record<string, unknown> | null = null;
        if (process.env['KOBI_TEST_REC']) {
          const s = await recorder.start({ sys: false });
          await new Promise((r) => setTimeout(r, 2000));
          const r: Record<string, unknown> = s['ok'] ? await recorder.stop() : s;
          const f = typeof r['file'] === 'string' ? r['file'] : '';
          rec = { ...r, size: f && fs.existsSync(f) ? fs.statSync(f).size : 0 };
        }
        // T18.15: com KOBI_TEST_WAWEB_URL (página falsa), liga o WhatsApp no Kobi, espera conectar e responde
        let wa: Record<string, unknown> | null = null;
        if (process.env['KOBI_TEST_WAWEB_URL']) {
          waWeb.setOn(true);
          for (let i = 0; i < 40 && !waWeb.ready(); i++)
            await new Promise((r) => setTimeout(r, 250));
          const ready = waWeb.ready();
          await new Promise((r) => setTimeout(r, 2000)); // já escondida (1,5 s depois de conectar)
          wa = {
            ready,
            reply: await notifications.waReply('Ana Clara', 'oi do Kobi'),
            wrong: await waWeb.reply('Ninguém', 'não deve ir'),
          };
        }
        fs.writeFileSync(
          file,
          JSON.stringify({
            ...registry.registered(),
            // T18.8: com o modo de compatibilidade a composição da GPU vem `disabled_*`
            hwAccel: !String(app.getGPUFeatureStatus().gpu_compositing).startsWith('disabled'),
            rec,
            wa,
          }),
        );
        app.exit(0);
      })(),
    Number(process.env['KOBI_TEST_IPC_WAIT_MS']) || 6000,
  );
}

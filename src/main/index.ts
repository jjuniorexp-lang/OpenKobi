/**
 * Entrada do processo principal (conversão do topo e do `boot()` do main.js, T10.6): identidade do app,
 * pasta de dados, migração do DeskWidgets, instância única e o boot (handlers IPC, IA, widgets,
 * bandeja, teclas, relógios, entalho, proteção com rosto, primeira janela).
 */
import './dev-identity';
import { app, BrowserWindow, globalShortcut, session, systemPreferences } from 'electron';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createFileLogSink, installCrashLogging } from './crash-log';
import { importLegacyData } from './state/import-legacy';
import { createLogger, setLogSink } from '../shared/util/logger';
import {
  checkReminders,
  checkTimers,
  compat,
  recorder,
  createTrayIcon,
  ducking,
  extBridge,
  flags,
  hotkeys,
  initKobi,
  installAppSecurity,
  lock,
  MAC,
  music,
  notchWin,
  notifications,
  waWeb,
  mcp,
  pages,
  registerBootHandlers,
  store,
  trayApi,
  tts,
  volume,
  widgetWins,
  winCtx,
} from './container';
import { APP_NAME } from '../shared/constants';

// 4.9.25: com jogo em tela cheia o Chromium achava o entalho e os widgets "escondidos" e voltava sem animação
if (process.platform === 'win32') {
  app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
  app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
  app.commandLine.appendSwitch('disable-renderer-backgrounding');
}

const capture = process.env['DW_CAPTURE'];
const log = createLogger('main');

app.setAppUserModelId(app.isPackaged ? 'com.openkobi.app' : 'com.openkobi.dev'); // D9: nunca id de release em dev
app.setName(APP_NAME);
if (process.env['DW_DATA']) app.setPath('userData', process.env['DW_DATA']); // instância de teste isolada
setLogSink(createFileLogSink(() => path.join(app.getPath('userData'), 'openkobi.log')));
installCrashLogging(process, app, log);
// migra dados do Kobi 4.9.8 (ou DeskWidgets) na primeira vez; em DW_DATA só se explicitado em KOBI_IMPORT_FROM
try {
  const explicitFrom = process.env['KOBI_IMPORT_FROM'];
  if (!process.env['DW_DATA'] || explicitFrom) {
    importLegacyData({
      targetDir: app.getPath('userData'),
      appDataDir: app.getPath('appData'),
      explicitFrom,
    });
  }
} catch {
  // sem dados antigos para migrar
}
// 4.9.21: modo de compatibilidade (desenha sem a placa de vídeo); precisa ser antes do `ready`
if (compat.on()) app.disableHardwareAcceleration();
ducking.startSafetyNet();

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => pages.openPanel());
  void app.whenReady().then(boot);
}

/** O app antigo (DeskWidgets) não pode ficar aberto junto: fecha e tira da inicialização. */
function closeOldApp(): void {
  if (process.platform !== 'win32' || capture) return;
  try {
    spawn('taskkill', ['/IM', 'DeskWidgets.exe', '/F'], { windowsHide: true, stdio: 'ignore' }).on(
      'error',
      () => {},
    );
    spawn(
      'reg',
      [
        'delete',
        'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run',
        '/v',
        'com.deskwidgets.app',
        '/f',
      ],
      {
        windowsHide: true,
        stdio: 'ignore',
      },
    ).on('error', () => {});
  } catch {
    // sem taskkill/reg: nada a fazer
  }
}

function defaultName(): string {
  try {
    return (os.userInfo().username || '').split(/[\s._-]+/)[0] as string;
  } catch {
    return '';
  }
}

function boot(): void {
  installAppSecurity();
  closeOldApp();
  // Mac: pede permissão do microfone logo no começo (o macOS mostra o aviso uma vez)
  if (MAC.IS_MAC) {
    try {
      void systemPreferences.askForMediaAccess('microphone');
    } catch {
      // macOS antigo
    }
  }
  const { first } = store.load();
  const S = () => store.state;
  // até a 3.5.7 o modelo de voz ia para o cache de internet com um endereço novo a cada abertura: limpa uma vez
  if (!S().settings.cacheLimpo358) {
    try {
      void session.defaultSession.clearCache();
    } catch {
      // sem cache
    }
    store.markCacheCleaned();
  }
  // voz mordomo escolhida mas ainda não baixada: baixa sozinha em segundo plano
  setTimeout(() => {
    try {
      const v = S().settings.voice || {};
      if (
        process.platform !== 'darwin' &&
        v.neural === 'faber' &&
        !(tts.status().voices['faber'] || { ready: false }).ready
      )
        void tts.install('faber', () => pages.toPanel('tts', tts.status()));
    } catch {
      // sem voz neural
    }
  }, 20000);
  store.bootFill({ isMac: MAC.IS_MAC, defaultName });
  registerBootHandlers();
  initKobi();
  ducking.duckRecover();
  if (!capture && S().settings.showWidgets) (S().widgets || []).forEach(widgetWins.openWidget);
  createTrayIcon();
  hotkeys.registerFrontKey(S().settings.frontKey);
  setInterval(hotkeys.pollMods, 60);
  setInterval(checkReminders, 10000);
  checkReminders();
  notifications.syncNotifWatcher();
  // 4.9.21: WhatsApp no Kobi ligado sobe escondido 15 s depois (main.js:6280). 4.9.22: com o app do WhatsApp do
  // Windows ele só liga sob demanda (Responder/Transcrever)
  if (S().settings.waWeb && !waWeb.desktopApp())
    setTimeout(() => {
      try {
        waWeb.start(false);
      } catch (e) {
        log.error('waweb', e); // sem a janela agora: a pessoa liga de novo em Celular
      }
    }, 15000);
  if (!capture) notchWin.syncNotch();
  notchWin.syncMusic();
  setInterval(checkTimers, 1000);
  setInterval(() => {
    if (widgetWins.pinMode()) widgetWins.applyPinning();
  }, 30000);
  if (S().settings.launchAtStartup) trayApi.setStartup(true);
  store.save();
  const atLogin = process.argv.includes('--hidden') || app.getLoginItemSettings().wasOpenedAtLogin;
  // proteção com rosto ao ligar o PC
  {
    const f = S().settings.faceLock || ({} as never);
    const st = lock.faceStatus();
    if (!capture && atLogin && f.on && f.onBoot !== false && st.enrolled >= 3 && st.pin)
      setTimeout(() => lock.showLock('ligou'), 800);
  }
  if (process.argv.includes('--tasks')) setTimeout(() => pages.openTasksApp(), 500);
  if (capture) captureTest(capture);
  if (process.argv.includes('--welcome') || (atLogin && S().settings.welcome))
    setTimeout(pages.showWelcome, 1500);
  else if (!capture && !S().settings.onboarded) pages.openOnboarding();
  else if (!capture && (first || !atLogin)) pages.openPanel(first ? 'home' : undefined);
}

/**
 * DW_CAPTURE ("arquivo|página|query"): renderiza uma página escondida, salva a imagem e sai. Só em dev
 * (`dev-identity` apaga a variável no app empacotado).
 */
function captureTest(spec: string): void {
  const [file, pg, query] = spec.split('|') as [string, string, string | undefined];
  const cw = new BrowserWindow({
    width: 1180,
    height: 760,
    show: false,
    webPreferences: {
      preload: winCtx.preload,
      contextIsolation: true,
      offscreen: true,
      backgroundThrottling: false,
    },
  });
  if (/notch\.html/.test(pg)) winCtx.reg.set('test', cw);
  void cw.loadFile(winCtx.page(pg), {
    query: Object.fromEntries(new URLSearchParams(query || '')),
  });
  cw.webContents.once('did-finish-load', () =>
    setTimeout(async () => {
      const img = await cw.webContents.capturePage();
      fs.writeFileSync(file, img.toPNG());
      flags.quitting = true;
      app.quit();
    }, 1500),
  );
}

// o original chama e.preventDefault() aqui; os tipos do Electron não declaram o evento, mas o runtime o passa
app.on('window-all-closed' as never, (e: Electron.Event) => {
  if (!flags.quitting) e.preventDefault();
});
app.on('before-quit', () => {
  flags.quitting = true;
  recorder.beforeQuit(); // 4.9.21: o que já foi gravado fica salvo
  const duck = ducking.state;
  if (duck.active && duck.paused) {
    try {
      music.send('play');
    } catch {
      // leitor de música já fechado
    }
  }
  if (duck.active && duck.prev > 0) {
    try {
      void volume.set(duck.prev);
    } catch {
      // sem controle de volume
    }
  }
  if (store.state) store.writeNow();
});
app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  notifications.stop();
  music.stop();
  mcp.closeAll(); // 4.9.21: fecha os conectores locais
  void extBridge.stop();
});

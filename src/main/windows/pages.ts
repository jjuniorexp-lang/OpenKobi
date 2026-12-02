/**
 * As janelas de página (conversão de main.js `openPanel`, `openOnboarding`,
 * `openQueue`, `openPrompt`, `positionPrompt`, `openSettings`, `showWelcome`, `openAlarm`, `openTasksApp`),
 * com as mesmas opções de janela do original.
 */
import type { Display } from 'electron';
import { APP_NAME } from '../../shared/constants';
import { getAppTheme } from '../../shared/themes';
import { S, type BW, type WinCtx } from './context';
import { prefs } from './registry';

export interface PagesDeps {
  notch: (m: Record<string, unknown>) => void;
  notchDisplay?: () => Display;
}

/** Janela de formulário (prompt): guarda a pergunta e quem responde. */
export type PromptWin = BW & {
  __spec?: unknown;
  __res?: ((v: unknown) => void) | null;
  __parent?: { x: number; y: number; width: number; height: number } | null;
};

export function createPages(c: WinCtx, d: PagesDeps) {
  const apply = (type: string, p?: unknown): void => void c.store.dispatch(type, p);
  const alarms = new Map<string, BW>();

  const quitNow = (): void => {
    c.flags.quitting = true;
    c.el.app.quit();
  };

  function toPanel(ch: string, msg: unknown): void {
    c.reg.send('panel', ch, msg);
  }

  function openPanel(tab?: string): void {
    if (c.reg.reopen('panel', tab)) return;
    const t = getAppTheme(S(c)?.settings?.appTheme);
    const w = new c.el.BrowserWindow({
      width: 1140,
      height: 760,
      minWidth: 940,
      minHeight: 620,
      show: false,
      title: APP_NAME,
      icon: c.icon,
      titleBarStyle: 'hidden',
      titleBarOverlay: { color: t.side, symbolColor: t.light ? '#14161D' : '#ffffff', height: 44 },
      backgroundColor: t.bg,
      webPreferences: prefs(c.preload),
    });
    c.reg.set('panel', w);
    w.setMenu(null);
    w.loadFile(c.page('panel.html'), { query: { tab: tab || 'home' } });
    w.once('ready-to-show', () => w.show());
    w.on('closed', () => c.reg.set('panel', null));
  }

  function openOnboarding(): void {
    if (c.reg.refocus('onboard')) return;
    const w = new c.el.BrowserWindow({
      width: 900,
      height: 640,
      resizable: false,
      maximizable: false,
      frame: false,
      transparent: true,
      show: false,
      center: true,
      title: 'Bem-vindo ao OpenKobi',
      icon: c.icon,
      backgroundColor: '#00000000',
      webPreferences: prefs(c.preload),
    });
    c.reg.set('onboard', w);
    w.loadFile(c.page('onboarding.html'));
    w.once('ready-to-show', () => {
      w.show();
      w.focus();
    });
    // a tela nova desliga a tecla de falar e pausa a escuta enquanto testa: se fechar por outro caminho (Alt+F4), devolve as duas
    const keyAntes = S(c).settings.talkKey || 'Ctrl+Alt+Space';
    w.on('closed', () => {
      c.reg.set('onboard', null);
      try {
        if (!S(c).settings.talkKey) apply('settings', { talkKey: keyAntes });
      } catch {
        // estado ainda não carregado
      }
      try {
        d.notch({ voicePause: false });
      } catch {
        // sem entalho
      }
      if (!S(c).settings.onboarded) {
        apply('settings', { onboarded: true });
        openPanel('home');
      }
    });
  }

  function openQueue(parent: BW | null): void {
    if (c.reg.refocus('queue')) return;
    const pb = parent && !parent.isDestroyed() ? parent.getBounds() : null;
    const W = 360,
      H = 460;
    const ref = pb || { x: 200, y: 200, width: 0, height: 0 };
    const wa = c.el.screen.getDisplayNearestPoint({ x: ref.x + 10, y: ref.y + 10 }).workArea;
    let x = ref.x + ref.width - 8;
    if (x + W > wa.x + wa.width) x = ref.x - W + 8;
    const y = Math.max(wa.y + 8, Math.min(ref.y, wa.y + wa.height - H - 8));
    const w = new c.el.BrowserWindow({
      x: Math.round(x),
      y: Math.round(y),
      width: W,
      height: H,
      frame: false,
      transparent: true,
      resizable: false,
      alwaysOnTop: true,
      skipTaskbar: true,
      show: false,
      hasShadow: false,
      backgroundColor: '#00000000',
      icon: c.icon,
      webPreferences: prefs(c.preload),
    });
    c.reg.set('queue', w);
    w.loadFile(c.page('queue.html'));
    w.once('ready-to-show', () => w.showInactive());
    w.on('closed', () => c.reg.set('queue', null));
  }

  /** Janela de formulário: devolve o que a pessoa preencheu, ou `null` se fechar. */
  function openPrompt(spec: unknown, parent: BW | null): Promise<unknown> {
    return new Promise((resolve) => {
      const pw = new c.el.BrowserWindow({
        width: 380,
        height: 260,
        frame: false,
        transparent: true,
        resizable: false,
        alwaysOnTop: true,
        skipTaskbar: true,
        show: false,
        minimizable: false,
        maximizable: false,
        hasShadow: false,
        backgroundColor: '#00000000',
        icon: c.icon,
        webPreferences: prefs(c.preload),
      }) as PromptWin;
      pw.__spec = spec;
      pw.__res = resolve;
      pw.__parent = parent && !parent.isDestroyed() ? parent.getBounds() : null;
      pw.loadFile(c.page('prompt.html'));
      pw.on('closed', () => {
        if (pw.__res) {
          pw.__res(null);
          pw.__res = null;
        }
      });
    });
  }

  /** Centraliza o formulário na janela que pediu (ou no mouse), dentro da área útil. */
  function positionPrompt(pw: PromptWin, h: number): void {
    const W = 380;
    const pb = pw.__parent;
    const ref = pb
      ? { x: pb.x + pb.width / 2, y: pb.y + pb.height / 2 }
      : c.el.screen.getCursorScreenPoint();
    const wa = c.el.screen.getDisplayNearestPoint({
      x: Math.round(ref.x),
      y: Math.round(ref.y),
    }).workArea;
    let x = Math.round(ref.x - W / 2),
      y = Math.round(ref.y - h / 2);
    x = Math.max(wa.x + 8, Math.min(x, wa.x + wa.width - W - 8));
    y = Math.max(wa.y + 8, Math.min(y, wa.y + wa.height - h - 8));
    pw.setResizable(true);
    pw.setBounds({ x, y, width: W, height: h });
    pw.setResizable(false);
  }

  function openSettings(tab?: string): void {
    if (c.reg.reopen('settings', tab)) return;
    const w = new c.el.BrowserWindow({
      width: 1020,
      height: 700,
      minWidth: 860,
      minHeight: 580,
      show: false,
      title: APP_NAME,
      icon: c.icon,
      titleBarStyle: 'hidden',
      titleBarOverlay: { color: '#00000000', symbolColor: '#888888', height: 44 },
      backgroundColor: '#f2f2f7',
      webPreferences: prefs(c.preload),
    });
    c.reg.set('settings', w);
    w.setMenu(null);
    w.loadFile(c.page('settings.html'), { query: { tab: tab || 'gallery' } });
    w.once('ready-to-show', () => w.show());
    w.on('closed', () => c.reg.set('settings', null));
  }

  function showWelcome(): void {
    if (c.reg.refocus('welcome')) return;
    const b = c.el.screen.getPrimaryDisplay().bounds;
    const w = new c.el.BrowserWindow({
      x: b.x,
      y: b.y,
      width: b.width,
      height: b.height,
      frame: false,
      transparent: true,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: false,
      hasShadow: false,
      show: false,
      alwaysOnTop: true,
      backgroundColor: '#00000000',
      title: 'Bem-vindo',
      icon: c.icon,
      webPreferences: prefs(c.preload),
    });
    c.reg.set('welcome', w);
    w.setAlwaysOnTop(true, 'screen-saver');
    w.loadFile(c.page('welcome.html'));
    w.once('ready-to-show', () => {
      w.show();
      w.focus();
      w.moveTop();
    });
    w.on('closed', () => c.reg.set('welcome', null));
  }

  function openAlarm(info: { kind: string; id: string; title: string; when?: string }): void {
    const key = info.kind + info.id;
    if (alarms.has(key)) return;
    const wa = c.el.screen.getPrimaryDisplay().workArea;
    const W = 440,
      H = 330;
    const aw = new c.el.BrowserWindow({
      x: Math.round(wa.x + wa.width / 2 - W / 2),
      y: Math.round(wa.y + wa.height / 2 - H / 2),
      width: W,
      height: H,
      frame: false,
      transparent: true,
      resizable: false,
      alwaysOnTop: true,
      skipTaskbar: false,
      show: false,
      minimizable: false,
      maximizable: false,
      hasShadow: false,
      backgroundColor: '#00000000',
      title: 'Alarme',
      icon: c.icon,
      webPreferences: prefs(c.preload, { autoplayPolicy: 'no-user-gesture-required' }),
    });
    aw.setAlwaysOnTop(true, 'screen-saver');
    aw.loadFile(c.page('alarm.html'), {
      query: { kind: info.kind, id: info.id, title: info.title, when: info.when || '' },
    });
    aw.once('ready-to-show', () => {
      aw.show();
      aw.focus();
      aw.flashFrame(true);
    });
    aw.on('closed', () => alarms.delete(key));
    alarms.set(key, aw);
  }

  function openTasksApp(view?: string): void {
    if (c.reg.reopen('tasks', view)) return;
    const w = new c.el.BrowserWindow({
      width: 1180,
      height: 760,
      minWidth: 900,
      minHeight: 600,
      show: false,
      title: 'Tarefas — DeskWidgets',
      icon: c.icon,
      titleBarStyle: 'hidden',
      titleBarOverlay: { color: '#00000000', symbolColor: '#888888', height: 44 },
      backgroundColor: '#f2f2f7',
      webPreferences: prefs(c.preload),
    });
    c.reg.set('tasks', w);
    w.setMenu(null);
    w.loadFile(c.page('tasks.html'), { query: { view: view || 'today' } });
    w.once('ready-to-show', () => w.show());
    w.on('closed', () => c.reg.set('tasks', null));
  }

  function openImmersive(): void {
    const existing = c.reg.get('imm');
    if (existing) {
      existing.show();
      existing.focus();
      return;
    }
    const b = (d.notchDisplay ? d.notchDisplay() : c.el.screen.getPrimaryDisplay()).bounds;
    const w = new c.el.BrowserWindow({
      x: b.x,
      y: b.y,
      width: b.width,
      height: b.height,
      frame: false,
      fullscreen: true,
      backgroundColor: '#01060c',
      show: false,
      title: 'OpenKobi · Modo imersivo',
      icon: c.icon,
      autoHideMenuBar: true,
      skipTaskbar: false,
      webPreferences: prefs(c.preload, { backgroundThrottling: true }),
    });
    c.reg.set('imm', w);
    void w.loadFile(c.page('immersive.html'));
    w.once('ready-to-show', () => {
      w.show();
      w.focus();
      d.notch({ imm: true });
      const nw = c.reg.raw('notch');
      if (nw && !nw.isDestroyed()) nw.setAlwaysOnTop(true, 'screen-saver');
    });
    w.on('closed', () => {
      c.reg.set('imm', null);
      d.notch({ imm: false });
    });
  }

  function closeImmersive(): void {
    c.reg.close('imm');
  }

  function sendImmState(v: unknown): void {
    c.reg.send('imm', 'imm', v);
  }

  return {
    toPanel,
    openPanel,
    openOnboarding,
    openQueue,
    openPrompt,
    positionPrompt,
    openSettings,
    showWelcome,
    openAlarm,
    openTasksApp,
    openImmersive,
    closeImmersive,
    sendImmState,
    quitNow,
    closeWelcome: (): void => c.reg.close('welcome'),
    closeOnboarding: (): void => c.reg.close('onboard'),
  };
}
export type Pages = ReturnType<typeof createPages>;

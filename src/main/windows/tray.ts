/**
 * Bandeja do sistema e inicialização com o Windows (conversão de main.js `updateTray` e `setStartup`).
 * Os itens iguais aos do menu do widget vêm de `menus.ts` (§7.2 #19).
 */
import type { MenuItemConstructorOptions } from 'electron';
import { APP_NAME } from '../../shared/constants';
import { S, type WinCtx } from './context';
import { addWidgetMenu, quitItem, toggleItems } from './menus';

export interface TrayDeps {
  Menu: { buildFromTemplate(t: MenuItemConstructorOptions[]): unknown };
  tray: () => { setContextMenu(m: unknown): void } | null;
  openPanel: (tab?: string) => void;
  openSettings: (tab?: string) => void;
  showWelcome: () => void;
  openTasksApp: () => void;
  bringFront: () => void;
  setHidden: (v: boolean) => void;
  notch: (m: Record<string, unknown>) => void;
  app: {
    isPackaged: boolean;
    setLoginItemSettings(o: Record<string, unknown>): void;
  };
  execPath: string;
  env?: Record<string, string | undefined>;
  logError?: (e: unknown) => void;
  /** 4.9.21 (ADR 015): no Linux o autostart é um `.desktop` em ~/.config/autostart. */
  linux?: { setAutostart(on: boolean, exe: string, name?: string): void } | null;
  /** 4.9.21: "Entalho não aparece? Modo de compatibilidade". */
  compat?: { on(): boolean; set(v: boolean): void };
}

export function createTray(c: WinCtx, d: TrayDeps) {
  const apply = (t: string, p?: unknown): void => void c.store.dispatch(t, p);

  function updateTray(): void {
    const tray = d.tray();
    if (!tray) return;
    const s = S(c).settings;
    tray.setContextMenu(
      d.Menu.buildFromTemplate([
        { label: `Abrir ${APP_NAME}`, click: () => d.openPanel() },
        {
          label: `Falar com ${s.notchName || APP_NAME}`,
          accelerator: (s.talkKey || undefined) as string,
          click: () => {
            if (!s.notch) apply('settings', { notch: true });
            c.setTimeout(() => d.notch({ talk: true }), 300);
          },
        },
        { type: 'separator' },
        { label: 'Widgets…', click: () => d.openSettings() },
        { label: 'Adicionar widget', submenu: addWidgetMenu(apply, false) },
        { type: 'separator' },
        {
          label: 'Trazer widgets para frente',
          accelerator: (s.frontKey || undefined) as string,
          click: d.bringFront,
        },
        {
          label: s.notch ? 'Desativar modo entalho' : 'Ativar modo entalho',
          click: () => apply('settings', { notch: !s.notch }),
        },
        ...(d.compat
          ? [
              {
                label: 'Entalho não aparece? Modo de compatibilidade',
                type: 'checkbox' as const,
                checked: d.compat.on(),
                click: () => d.compat?.set(!d.compat.on()),
              },
            ]
          : []),
        { label: 'Mostrar boas-vindas', click: d.showWelcome },
        { label: 'App de Tarefas', click: () => d.openTasksApp() },
        {
          label: c.flags.hidden ? 'Mostrar widgets' : 'Ocultar widgets',
          click: () => d.setHidden(!c.flags.hidden),
        },
        { type: 'separator' },
        ...toggleItems(s, apply, 'Travar posição'),
        { type: 'separator' },
        quitItem(c),
      ]),
    );
  }

  /** Iniciar com o Windows (em dev, entrada própria `OpenKobi-dev` no Run; D9). */
  function setStartup(on: boolean): void {
    const env = d.env ?? process.env;
    const exe = env['PORTABLE_EXECUTABLE_FILE'] || d.execPath;
    try {
      if (c.isMac) d.app.setLoginItemSettings({ openAtLogin: on, openAsHidden: true });
      else if (d.linux)
        d.linux.setAutostart(on, exe, d.app.isPackaged ? 'openkobi' : 'openkobi-dev'); // D9 em dev
      else
        d.app.setLoginItemSettings({
          name: d.app.isPackaged ? undefined : 'OpenKobi-dev', // D9: entrada própria de dev no Run
          openAtLogin: on,
          path: exe,
          args: ['--hidden'],
        });
    } catch (e) {
      (d.logError ?? console.error)(e);
    }
  }

  return { updateTray, setStartup };
}
export type TrayApi = ReturnType<typeof createTray>;

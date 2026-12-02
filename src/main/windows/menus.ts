/**
 * Menus e atalhos do widget (conversão de main.js `widgetMenu`, `shortcut:addMenu`, `addFiles`, `addUrl`,
 * `pickShortcutFiles`, `promptSite`, `pickPhoto`, `openItem`). Os itens que o menu do widget e o da bandeja
 * repetem ficam em `commonItems`/`addWidgetMenu` (§7.2 #19), com o mesmo resultado do original.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { MenuItemConstructorOptions } from 'electron';
import { APP_NAME, NOTIF_FILTERS, SIZE_LABEL, SIZES, STYLES, TYPES } from '../../shared/constants';
import type { Widget, WidgetSize } from '../../shared/types/state';
import { S, type BW, type WinCtx } from './context';

type Tpl = MenuItemConstructorOptions[];
export interface ShortcutItem {
  id: string;
  name: string;
  target: string;
  kind: string;
  iconPath?: string;
}

export interface MenusDeps {
  Menu: { buildFromTemplate(t: Tpl): { popup(o: { window: BW }): void } };
  shell: {
    openExternal(u: string): unknown;
    openPath(p: string): Promise<string>;
    readShortcutLink(p: string): { icon?: string; target?: string };
  };
  dialog: {
    showOpenDialog(
      w: BW,
      o: Record<string, unknown>,
    ): Promise<{ canceled: boolean; filePaths: string[] }>;
    showErrorBox(t: string, m: string): void;
  };
  openPrompt: (spec: unknown, parent: BW) => Promise<unknown>;
  openTasksApp: () => void;
  openSettings: (tab?: string) => void;
  showWelcome: () => void;
  uid: () => string;
  env?: Record<string, string | undefined>;
  fs?: Pick<typeof fs, 'existsSync' | 'statSync'>;
}

/** "Adicionar widget": no widget, Notificações nasce médio; na bandeja, pequeno (como no original). */
export function addWidgetMenu(apply: (t: string, p?: unknown) => void, notifsMedium: boolean): Tpl {
  const medium = notifsMedium
    ? ['tasks', 'reminders', 'shortcuts', 'notifs']
    : ['tasks', 'reminders', 'shortcuts'];
  return Object.entries(TYPES).map(([t, n]) => ({
    label: n,
    click: () => apply('widget.add', { type: t, size: medium.includes(t) ? 'medium' : 'small' }),
  }));
}

/** Travar posição / Sempre no topo / Iniciar com o Windows (iguais no widget e na bandeja). */
export function toggleItems(
  s: { locked?: boolean; alwaysOnTop?: boolean; launchAtStartup?: boolean },
  apply: (t: string, p?: unknown) => void,
  lockLabel: string,
): Tpl {
  return [
    {
      label: lockLabel,
      type: 'checkbox',
      checked: !!s.locked,
      click: (m) => apply('settings', { locked: m.checked }),
    },
    {
      label: 'Sempre no topo',
      type: 'checkbox',
      checked: !!s.alwaysOnTop,
      click: (m) => apply('settings', { alwaysOnTop: m.checked }),
    },
    {
      label: 'Iniciar com o Windows',
      type: 'checkbox',
      checked: !!s.launchAtStartup,
      click: (m) => apply('settings', { launchAtStartup: m.checked }),
    },
  ];
}

/** "Sair do Kobi" (igual no widget e na bandeja). */
export const quitItem = (c: WinCtx): MenuItemConstructorOptions => ({
  label: `Sair do ${APP_NAME}`,
  click: () => {
    c.flags.quitting = true;
    c.el.app.quit();
  },
});

export function createMenus(c: WinCtx, d: MenusDeps) {
  const io = d.fs ?? fs;
  const env = d.env ?? process.env;
  const apply = (t: string, p?: unknown): void => void c.store.dispatch(t, p);
  const find = (id: string): Widget | undefined => (S(c).widgets || []).find((w) => w.id === id);
  const persist = (): void => {
    c.store.save();
    c.store.broadcast();
  };
  const items = (w: Widget): ShortcutItem[] => {
    const data = w.data as { items?: ShortcutItem[] };
    data.items = data.items || [];
    return data.items;
  };

  function openItem(it: ShortcutItem): void {
    if (it.kind === 'url') {
      if (/^https?:\/\//i.test(it.target)) d.shell.openExternal(it.target);
      return;
    }
    void d.shell.openPath(it.target).then((err) => {
      if (err) d.dialog.showErrorBox(APP_NAME, `Não foi possível abrir:\n${it.target}\n\n${err}`);
    });
  }

  function addFiles(id: string, paths: unknown): void {
    const w = find(id);
    if (!w) return;
    const list = items(w);
    for (const p of (paths as string[]) || []) {
      if (!p || !io.existsSync(p)) continue;
      const isDir = io.statSync(p).isDirectory();
      const ext = path.extname(p).toLowerCase();
      const name = isDir
        ? path.basename(p) || p
        : path.basename(p, ['.lnk', '.exe', '.url', '.bat', '.cmd'].includes(ext) ? ext : '');
      let iconPath = p;
      if (ext === '.lnk') {
        try {
          const l = d.shell.readShortcutLink(p);
          iconPath =
            (l.icon && io.existsSync(l.icon) && l.icon) ||
            (l.target && io.existsSync(l.target) && l.target) ||
            p;
        } catch {
          // atalho quebrado: usa o próprio arquivo como ícone
        }
      }
      list.push({ id: d.uid(), name, target: p, kind: isDir ? 'folder' : 'file', iconPath });
    }
    persist();
  }

  function addUrl(id: string, raw: unknown, name?: unknown): void {
    const w = find(id);
    if (!w) return;
    let u = String(raw || '').trim();
    if (!u) return;
    if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
    let url: URL;
    try {
      url = new URL(u);
    } catch {
      return; // endereço inválido: não adiciona
    }
    const host = url.hostname.replace(/^www\./, '');
    const auto = host.split('.')[0] as string;
    const label: string =
      ((name && (name as string).trim()) as string) || auto.charAt(0).toUpperCase() + auto.slice(1);
    items(w).push({ id: d.uid(), name: label, target: url.href, kind: 'url' });
    persist();
  }

  async function pickShortcutFiles(id: string, win: BW, folder: boolean): Promise<void> {
    const opts = folder
      ? { title: 'Escolha uma pasta', properties: ['openDirectory', 'multiSelections'] }
      : {
          title: 'Escolha aplicativos ou arquivos',
          properties: ['openFile', 'multiSelections'],
          defaultPath: c.isMac
            ? '/Applications'
            : c.isLinux
              ? '/usr/share/applications' // 4.9.21 (main.js:4498)
              : path.join(
                  env['ProgramData'] || 'C:\\ProgramData',
                  'Microsoft',
                  'Windows',
                  'Start Menu',
                  'Programs',
                ),
          filters: [
            {
              name: 'Aplicativos e atalhos',
              extensions: ['exe', 'lnk', 'url', 'bat', 'cmd', 'appref-ms'],
            },
            { name: 'Todos os arquivos', extensions: ['*'] },
          ],
        };
    const r = await d.dialog.showOpenDialog(win, opts);
    if (!r.canceled) addFiles(id, r.filePaths);
  }

  async function promptSite(id: string, win: BW): Promise<void> {
    const v = (await d.openPrompt(
      {
        title: 'Novo atalho de site',
        fields: [
          { key: 'url', label: 'Endereço', placeholder: 'ex.: youtube.com' },
          { key: 'name', label: 'Nome (opcional)', placeholder: 'YouTube' },
        ],
        submit: 'Adicionar',
      },
      win,
    )) as { url?: string; name?: string } | null;
    if (v && v.url) addUrl(id, v.url, v.name);
  }

  async function pickPhoto(id: string, win: BW): Promise<void> {
    const r = await d.dialog.showOpenDialog(win, {
      title: 'Escolha uma foto',
      properties: ['openFile'],
      filters: [{ name: 'Imagens', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp'] }],
    });
    if (!r.canceled && r.filePaths[0])
      apply('widget.update', { id, data: { path: r.filePaths[0] } });
  }

  const addShortcutItems = (id: string, win: BW): Tpl => [
    { label: 'Aplicativo ou arquivo…', click: () => void pickShortcutFiles(id, win, false) },
    { label: 'Pasta…', click: () => void pickShortcutFiles(id, win, true) },
    { label: 'Site…', click: () => void promptSite(id, win) },
  ];

  /** `shortcut:addMenu`: o "+" do widget de atalhos. */
  function shortcutAddMenu(id: string, win: BW): void {
    d.Menu.buildFromTemplate(addShortcutItems(id, win)).popup({ window: win });
  }

  /** O menu do widget (clique direito); `extra.sid` = clicou num atalho. */
  function widgetMenu(id: string, win: BW, extra?: { sid?: string }): void {
    const w = find(id);
    if (!w) return;
    const data = w.data as Record<string, unknown>;
    const up = (patch: unknown, dt?: unknown): void =>
      apply('widget.update', { id, patch, data: dt });
    const tpl: Tpl = [];
    if (extra && extra.sid) {
      const it = ((data['items'] as ShortcutItem[]) || []).find((i) => i.id === extra.sid);
      if (it) {
        tpl.push(
          { label: `Abrir “${it.name}”`, click: () => openItem(it) },
          {
            label: 'Renomear…',
            click: async () => {
              const v = (await d.openPrompt(
                {
                  title: 'Renomear atalho',
                  fields: [{ key: 'name', label: 'Nome', value: it.name }],
                  submit: 'Salvar',
                },
                win,
              )) as { name: string } | null;
              if (v && v.name.trim()) {
                it.name = v.name.trim();
                persist();
              }
            },
          },
          { label: 'Remover atalho', click: () => apply('shortcut.remove', { id, sid: it.id }) },
          { type: 'separator' },
        );
      }
    }
    const s = S(c).settings;
    const mod = s.modKey || 'Alt';
    tpl.push(
      {
        label: 'Tamanho',
        submenu: [
          ...(Object.keys(SIZES) as WidgetSize[]).map((sz): MenuItemConstructorOptions => ({
            label: SIZE_LABEL[sz],
            type: 'radio',
            checked: !w.cw && w.size === sz,
            click: () => up({ size: sz }),
          })),
          {
            label: `Personalizado${w.cw ? ` (${w.cw}×${w.ch})` : ' — puxe o canto ou ' + mod + ' + arrastar'}`,
            type: 'radio',
            checked: !!w.cw,
            enabled: false,
          },
        ],
      },
      {
        label: `Flutuar na frente de tudo  (${mod} + clique)`,
        type: 'checkbox',
        checked: !!w.floating,
        click: (m) => up({ floating: m.checked }),
      },
      {
        label: 'Estilo',
        submenu: STYLES.map(([sid, label]): MenuItemConstructorOptions => ({
          label,
          type: 'radio',
          checked: (w.style || 'auto') === sid,
          click: () => up({ style: sid }),
        })),
      },
    );
    if (w.type === 'clock') {
      const mode = data['mode'] || (w.size === 'small' ? 'analog' : 'digital');
      tpl.push({
        label: 'Mostrador',
        submenu: (
          [
            ['digital', 'Digital'],
            ['analog', 'Analógico'],
          ] as [string, string][]
        ).map(([m, l]): MenuItemConstructorOptions => ({
          label: l,
          type: 'radio',
          checked: mode === m,
          click: () => up(null, { mode: m }),
        })),
      });
    }
    if (w.type === 'shortcuts')
      tpl.push({ label: 'Adicionar atalho', submenu: addShortcutItems(id, win) });
    if (w.type === 'tasks')
      tpl.push(
        { label: 'Abrir app de Tarefas', click: () => d.openTasksApp() },
        { label: 'Limpar concluídas', click: () => apply('task.clearDone') },
      );
    if (w.type === 'notifs') {
      const cur = data['filter'] || 'all';
      tpl.push(
        {
          label: 'Mostrar',
          submenu: NOTIF_FILTERS.map(([f, l]): MenuItemConstructorOptions => ({
            label: l,
            type: 'radio',
            checked: cur === f,
            click: () => up(null, { filter: f }),
          })),
        },
        {
          label: 'Limpar notificações do widget',
          click: () => up(null, { clearedAt: Date.now() }),
        },
        {
          label: 'Permissões de notificação do Windows…',
          click: () => d.shell.openExternal('ms-settings:privacy-notifications'),
        },
      );
    }
    if (w.type === 'photo')
      tpl.push({ label: 'Trocar foto…', click: () => void pickPhoto(id, win) });
    if (w.type === 'countdown')
      tpl.push({ label: 'Editar evento…', click: () => win.webContents.send('cmd', 'cd.edit') });
    if (w.type === 'weather')
      tpl.push(
        { label: 'Atualizar clima', click: () => win.webContents.send('cmd', 'wx.refresh') },
        { label: 'Mudar cidade…', click: () => d.openSettings('weather') },
      );
    tpl.push(
      { type: 'separator' },
      { label: 'Abrir painel do DeskWidgets', click: () => d.openSettings('mine') },
      { label: 'Adicionar widget', submenu: addWidgetMenu(apply, true) },
      { label: 'Galeria de widgets…', click: () => d.openSettings('gallery') },
      { label: 'Aparência…', click: () => d.openSettings('look') },
      { type: 'separator' },
      ...toggleItems(s, apply, 'Travar posição dos widgets'),
      { label: 'Mostrar boas-vindas agora', click: d.showWelcome },
      { type: 'separator' },
      { label: 'Remover este widget', click: () => apply('widget.remove', { id }) },
      quitItem(c),
    );
    d.Menu.buildFromTemplate(tpl).popup({ window: win });
  }

  return {
    widgetMenu,
    shortcutAddMenu,
    openItem,
    addFiles,
    addUrl,
    pickShortcutFiles,
    promptSite,
    pickPhoto,
  };
}
export type Menus = ReturnType<typeof createMenus>;

/**
 * Registro das janelas por nome (painel, configurações, tarefas, entalho…). Substitui as variáveis
 * soltas do main.js (`panelWin`, `settingsWin`…): abrir, reaproveitar, focar e fechar seguem o mesmo padrão
 * do original. `prefs` monta as `webPreferences` padrão (isolamento de contexto, preload novo).
 */
export interface WinLike {
  isDestroyed(): boolean;
  isMinimized?(): boolean;
  restore?(): void;
  show?(): void;
  focus(): void;
  close(): void;
  webContents: { send(ch: string, ...a: unknown[]): void };
}

export type WindowName =
  | 'panel'
  | 'settings'
  | 'tasks'
  | 'onboard'
  | 'welcome'
  | 'queue'
  | 'notch'
  | 'imm'
  | 'test';

export function createWindowRegistry<W extends WinLike = WinLike>() {
  const m = new Map<WindowName, W>();

  /** A janela, se existe e não foi destruída. */
  const get = (name: WindowName): W | null => {
    const w = m.get(name);
    return w && !w.isDestroyed() ? w : null;
  };

  return {
    get,
    /** A janela guardada, mesmo destruída (o original testa `x && !x.isDestroyed()` em cada uso). */
    raw: (name: WindowName): W | null => m.get(name) ?? null,
    set: (name: WindowName, w: W | null): void => {
      if (w) m.set(name, w);
      else m.delete(name);
    },
    /** Janelas grandes (painel, configurações, tarefas): já aberta → restaura, mostra, foca e troca de aba. */
    reopen(name: WindowName, tab?: string): boolean {
      const w = get(name);
      if (!w) return false;
      if (w.isMinimized && w.isMinimized()) w.restore?.();
      w.show?.();
      w.focus();
      if (tab) w.webContents.send('tab', tab);
      return true;
    },
    /** Janelas pequenas (ativação, boas-vindas, fila): já aberta → só foca. */
    refocus(name: WindowName): boolean {
      const w = get(name);
      if (!w) return false;
      w.focus();
      return true;
    },
    close(name: WindowName): void {
      const w = get(name);
      if (w) w.close();
    },
    send(name: WindowName, ch: string, msg: unknown): void {
      const w = get(name);
      if (w) w.webContents.send(ch, msg);
    },
  };
}
export type WindowRegistry<W extends WinLike = WinLike> = ReturnType<
  typeof createWindowRegistry<W>
>;

/** `webPreferences` padrão das janelas do app: isolamento de contexto e o preload novo; extras por cima. */
export const prefs = (
  preload: string,
  extra: Record<string, unknown> = {},
): Record<string, unknown> => ({
  preload,
  contextIsolation: true,
  ...extra,
});

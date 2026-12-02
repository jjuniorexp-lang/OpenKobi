/**
 * Efeitos colaterais que o `apply()` original executava no meio do reducer (main.js:652-1077).
 * Os reducers só os descrevem; quem os executa é o `EffectHost` (as funções de janela do legado).
 * A ordem é a do original. Os efeitos marcados em `DEFERRED` rodavam num `setTimeout(…, 0)`.
 */
import type { NotchMessage } from '../../shared/types/notch';
import type { State, Widget } from '../../shared/types/state';

export type Effect =
  | { kind: 'registerKobiKeys' }
  /** settings.showWidgets: abre os que faltam ou fecha todos (adiado). */
  | { kind: 'syncWidgetWindows' }
  | { kind: 'setAlwaysOnTop'; value: boolean }
  | { kind: 'applyPinning' }
  | { kind: 'resizeAllWidgets' }
  | { kind: 'setStartup'; on: boolean }
  /** widget.add com os widgets escondidos: abre os que faltam (adiado). */
  | { kind: 'openMissingWidgets' }
  | { kind: 'openWidget'; widget: Widget }
  | { kind: 'resizeWidget'; widget: Widget }
  | { kind: 'applyFloat'; id: string }
  | { kind: 'closeWidget'; id: string }
  /** layout.reset: fecha todas as janelas de widget e limpa o mapa. */
  | { kind: 'closeAllWidgets' }
  | { kind: 'bringFront' }
  /** widgets.arrange: `save()` sem difundir o estado (tratado pelo `Store`). */
  | { kind: 'saveOnly' }
  /** widgets.arrange: `moveWin` em cada widget. */
  | { kind: 'moveWidgets' }
  /** 4.9.22: um widget andou (ímã): `moveWin`. */
  | { kind: 'moveWidget'; widget: Widget }
  /** 4.9.22: 450 ms depois do último redimensionar, empurra quem ficou embaixo (tratado pelo `Store`). */
  | { kind: 'pushAwaySoon'; id: string }
  | { kind: 'notch'; msg: NotchMessage };

const DEFERRED: ReadonlySet<Effect['kind']> = new Set(['syncWidgetWindows', 'openMissingWidgets']);
export const isDeferred = (e: Effect): boolean => DEFERRED.has(e.kind);

export interface WinLike {
  isDestroyed(): boolean;
  close(): void;
  setAlwaysOnTop(v: boolean): void;
}

export interface EffectHost {
  /** Janelas de widget abertas, por id (o `wins` do main.js). */
  wins: Map<string, WinLike>;
  registerKobiKeys(): void;
  openWidget(w: Widget): void;
  resizeWidget(w: Widget): void;
  applyPinning(): void;
  applyFloat(id: string): void;
  setStartup(on: boolean): void;
  bringFront(): void;
  /** `moveWin` do 4.9.22: `setPosition(x, y, true)` da janela do widget. */
  moveWidget(w: Widget): void;
  notch(msg: NotchMessage): void;
}

/** Executa um efeito como o original fazia. `state` é lido na hora (os adiados veem o estado atual). */
export function runEffect(e: Effect, state: State, host: EffectHost): void {
  const widgets = state.widgets as Widget[]; // null antes do boot: o original também quebraria aqui
  switch (e.kind) {
    case 'registerKobiKeys':
      return host.registerKobiKeys();
    case 'syncWidgetWindows':
      if (state.settings.showWidgets)
        widgets.forEach((w) => {
          if (!host.wins.has(w.id)) host.openWidget(w);
        });
      else for (const win of [...host.wins.values()]) if (!win.isDestroyed()) win.close();
      return;
    case 'setAlwaysOnTop':
      for (const w of host.wins.values()) w.setAlwaysOnTop(e.value);
      return;
    case 'applyPinning':
      return host.applyPinning();
    case 'resizeAllWidgets':
      widgets.forEach((w) => host.resizeWidget(w));
      return;
    case 'setStartup':
      return host.setStartup(e.on);
    case 'openMissingWidgets':
      widgets.forEach((x) => {
        if (!host.wins.has(x.id)) host.openWidget(x);
      });
      return;
    case 'openWidget':
      return host.openWidget(e.widget);
    case 'resizeWidget':
      return host.resizeWidget(e.widget);
    case 'applyFloat':
      return host.applyFloat(e.id);
    case 'closeWidget': {
      const win = host.wins.get(e.id);
      if (win && !win.isDestroyed()) win.close();
      return;
    }
    case 'closeAllWidgets':
      for (const win of host.wins.values()) if (!win.isDestroyed()) win.close();
      host.wins.clear();
      return;
    case 'bringFront':
      return host.bringFront();
    case 'saveOnly':
    case 'pushAwaySoon':
      return; // o `Store` trata (ele é dono do arquivo e do estado)
    case 'moveWidget':
      return host.moveWidget(e.widget);
    case 'moveWidgets':
      return widgets.forEach((w) => host.moveWidget(w));
    case 'notch':
      return host.notch(e.msg);
  }
}

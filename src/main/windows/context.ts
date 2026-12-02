/**
 * O que as janelas do app compartilham (o "estado de módulo" do main.js original): o Electron (injetável nos
 * testes), o store, o registro de janelas por nome, as janelas de widget por id (`wins`), as flags `hidden` e
 * `quitting`, e os caminhos do ícone, do preload e das páginas.
 */
import type {
  BrowserWindow,
  BrowserWindowConstructorOptions,
  Display,
  Point,
  Rectangle,
} from 'electron';
import type { Desktop } from '../platform/win/desktop-koffi';
import type { Store } from '../state/store';
import type { WindowRegistry } from './registry';

export type BW = BrowserWindow;

export interface ScreenLike {
  getPrimaryDisplay(): Display;
  getAllDisplays(): Display[];
  getCursorScreenPoint(): Point;
  getDisplayNearestPoint(p: Point): Display;
  dipToScreenRect(w: null, r: Rectangle): Rectangle;
  on?(ev: string, fn: (...a: unknown[]) => void): void;
}

export interface ElectronLike {
  BrowserWindow: new (o: BrowserWindowConstructorOptions) => BW;
  screen: ScreenLike;
  app: { quit(): void; relaunch(): void; exit(code?: number): void };
}

export interface WinCtx {
  el: ElectronLike;
  store: Store;
  desk: Desktop;
  isMac: boolean;
  /** 4.9.21 (ADR 015). */
  isLinux?: boolean;
  /** `process.env.DW_CAPTURE` (laboratório de testes: nada de entalho/teclas/janelas na frente). */
  captureMode: boolean;
  icon: string;
  preload: string;
  page: (f: string) => string;
  reg: WindowRegistry<BW>;
  wins: Map<string, BW>;
  flags: { hidden: boolean; quitting: boolean };
  setTimeout: (fn: () => void, ms: number) => unknown;
  clearTimeout: (h: unknown) => void;
  setInterval: (fn: () => void, ms: number) => unknown;
  clearInterval: (h: unknown) => void;
}

/** O `state` atual (o original lia a variável `state`; aqui sempre do store). */
export const S = (c: WinCtx) => c.store.state;

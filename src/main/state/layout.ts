/**
 * Geometria dos widgets (main.js:374-472), pura: a área de trabalho e a escala entram como parâmetro.
 */
import { GAP, PAD, SIZES } from '../../shared/constants';
import type { Widget, WidgetType } from '../../shared/types/state';
import type { IdGenerator } from '../../shared/util/id';
import { nextNewYear } from '../../shared/util/time';

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

type Sized = Pick<Widget, 'size' | 'tz'> & {
  type?: string;
  cw?: number | null | undefined;
  ch?: number | null | undefined;
};

export function cardToWin(cx: number, cy: number, scale: number): { x: number; y: number } {
  return { x: Math.round(cx - PAD * scale), y: Math.round(cy - PAD * scale) };
}

export function fitOf(w: Sized): { k: number; cardW: number; cardH: number } {
  // 4.9.25, igual ao `fit` do widget: letras (`tz`) e listas sem zoom gigante
  const tz = Math.max(0.5, Math.min(2, Number(w.tz) || 1));
  if (!w.cw || !w.ch) {
    const [a, b] = SIZES[w.size] || SIZES.small;
    return { k: tz, cardW: a / tz, cardH: b / tz };
  }
  const r = w.cw / w.ch;
  const cls = r >= 1.5 ? 'medium' : Math.min(w.cw, w.ch) >= 300 ? 'large' : 'small';
  const [bw, bh] = SIZES[cls];
  let k = Math.min(w.cw / bw, w.ch / bh);
  if (/^(tasks|reminders|notes)$/.test(w.type ?? '')) k = Math.min(k, 1.15);
  k *= tz;
  return { k, cardW: w.cw / k, cardH: w.ch / k };
}

export function winSize(w: Sized, scale: number): { width: number; height: number } {
  const f = fitOf(w);
  const k = (scale || 1) * f.k;
  return {
    width: Math.round((f.cardW + PAD * 2) * k),
    height: Math.round((f.cardH + PAD * 2) * k),
  };
}

/** 4.9.22 (main.js:538-560): espaço entre cartões, borda transparente da janela e retângulo do cartão visível. */
export const WGAP = 12;

export const padOf = (w: Sized, scale: number): number =>
  Math.round(PAD * (scale || 1) * fitOf(w).k);

export function cardRect(w: Sized, x: number, y: number, scale: number): Rect {
  const s = winSize(w, scale);
  const p = padOf(w, scale);
  return { x: x + p, y: y + p, width: s.width - 2 * p, height: s.height - 2 * p };
}

/**
 * `widgets.arrange` (main.js:823-848): colunas certinhas no lado direito da tela, os maiores primeiro, com
 * `WGAP` entre os cartões. Muta `x`/`y` dos widgets.
 */
export function arrangeWidgets(widgets: Widget[], wa: Rect, scale: number): void {
  const list = widgets.slice().sort((a, b) => {
    const A = cardRect(a, 0, 0, scale);
    const B = cardRect(b, 0, 0, scale);
    return B.width * B.height - A.width * A.height;
  });
  let right = wa.x + wa.width - WGAP;
  let top = wa.y + WGAP;
  let colW = 0;
  for (const w of list) {
    const c = cardRect(w, 0, 0, scale);
    const p = padOf(w, scale);
    if (top + c.height > wa.y + wa.height - WGAP && top > wa.y + WGAP) {
      right -= colW + WGAP; // coluna cheia: começa outra à esquerda
      top = wa.y + WGAP;
      colW = 0;
    }
    colW = Math.max(colW, c.width);
    w.x = Math.round(right - c.width - p);
    w.y = Math.round(top - p);
    top += c.height + WGAP;
  }
}

export function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

/** Primeira posição livre numa grade de 30 px; sem espaço, centraliza (main.js:449). Muta `w`. */
export function placeNew(w: Widget, all: readonly Widget[], wa: Rect, scale: number): void {
  const sz = winSize(w, scale);
  const others = all.map((o) => ({ x: o.x, y: o.y, ...winSize(o, scale) }));
  for (let y = wa.y + 20; y + sz.height < wa.y + wa.height; y += 30) {
    for (let x = wa.x + 20; x + sz.width < wa.x + wa.width; x += 30) {
      const r = { x, y, ...sz };
      if (!others.some((o) => rectsOverlap(r, o))) {
        w.x = x;
        w.y = y;
        return;
      }
    }
  }
  w.x = Math.round(wa.x + wa.width / 2 - sz.width / 2);
  w.y = Math.round(wa.y + wa.height / 2 - sz.height / 2);
}

/** Reposiciona se o widget não aparece em nenhum monitor (main.js:466). Muta `w`. */
export function ensureVisible(
  w: Widget,
  all: readonly Widget[],
  displays: readonly Rect[],
  primary: Rect,
  scale: number,
): void {
  const sz = winSize(w, scale);
  const ok = displays.some((d) => rectsOverlap({ x: w.x, y: w.y, ...sz }, d));
  if (!ok || typeof w.x !== 'number') placeNew(w, all, primary, scale);
}

/** Layout inicial (main.js:402-439). */
export function defaultWidgets(wa: Rect, scale: number, uid: IdGenerator): Widget[] {
  const k = scale;
  const W = 360 * k;
  const S = 170 * k;
  const G = GAP * k;
  const M = 28 * k;
  const list: Widget[] = [];
  const add = (
    type: WidgetType,
    size: Widget['size'],
    cx: number,
    cy: number,
    data: Record<string, unknown> = {},
  ): void => {
    list.push({ id: uid(), type, size, style: 'auto', data, ...cardToWin(cx, cy, scale) });
  };
  const x1 = wa.x + wa.width - M - W;
  const x2 = x1 - G - W;
  const y0 = wa.y + M;
  add('clock', 'medium', x1, y0);
  add('weather', 'small', x1, y0 + S + G);
  add('calendar', 'small', x1 + S + G, y0 + S + G);
  add('reminders', 'medium', x1, y0 + 2 * (S + G));
  add('tasks', 'large', x2, y0);
  add('shortcuts', 'medium', x2, y0 + 2 * (S + G), { items: [] });
  if (wa.height > 4 * S + 3 * G + 2 * M) {
    add('countdown', 'small', x1, y0 + 3 * (S + G), { title: 'Ano Novo', date: nextNewYear() });
    add('system', 'small', x1 + S + G, y0 + 3 * (S + G));
    add('notifs', 'medium', x2, y0 + 3 * (S + G), { filter: 'all' });
  } else {
    add('notifs', 'medium', x2 - G - W, y0, { filter: 'all' });
  }
  return list;
}

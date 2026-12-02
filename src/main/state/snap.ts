/**
 * Ímã dos widgets (4.9.22, main.js:538-821), puro: a escala e o monitor mais perto entram em `SnapEnv`.
 * Tudo é medido pelo CARTÃO visível (a janela tem uma borda transparente de `PAD` em volta para a sombra).
 * As funções que o original usava para mexer em janela (`moveWin`) viram a lista de widgets que andaram.
 */
import type { Widget } from '../../shared/types/state';
import { WGAP, cardRect, padOf, rectsOverlap, type Rect } from './layout';

export interface SnapEnv {
  widgets: readonly Widget[];
  /** `settings.scale` (0 ou ausente = 1). */
  scale: number;
  /** `screen.getDisplayNearestPoint(p).workArea`. */
  workAreaAt(p: { x: number; y: number }): Rect;
}

type Pt = { x: number; y: number };

const placed = (o: Widget): boolean => typeof o.x === 'number';
const cardOf = (o: Widget, env: SnapEnv): Rect => cardRect(o, o.x, o.y, env.scale);

const grow = (r: Rect, g: number): Rect => ({
  x: r.x - g,
  y: r.y - g,
  width: r.width + 2 * g,
  height: r.height + 2 * g,
});

/** Onde soltar o widget: encosta nas bordas dos outros cartões e da tela (com o mesmo espaço), nunca em cima de outro. */
export function snapWidget(w: Widget, x: number, y: number, env: SnapEnv, skip?: ReadonlySet<string>): Pt {
  const p = padOf(w, env.scale);
  const me = cardRect(w, x, y, env.scale);
  const wa = env.workAreaAt({ x: me.x + me.width / 2, y: me.y + me.height / 2 });
  const T = 32;
  const others = env.widgets
    .filter((o) => o.id !== w.id && placed(o) && !(skip && skip.has(o.id)))
    .map((o) => cardOf(o, env));
  const cx = [wa.x + WGAP, wa.x + wa.width - WGAP - me.width];
  const cy = [wa.y + WGAP, wa.y + wa.height - WGAP - me.height];
  for (const o of others) {
    cx.push(o.x, o.x + o.width - me.width, o.x + o.width + WGAP, o.x - me.width - WGAP);
    cy.push(o.y, o.y + o.height - me.height, o.y + o.height + WGAP, o.y - me.height - WGAP);
  }
  const near = (v: number, L: number[]): number => {
    let best = v;
    let bd = T + 1;
    for (const c of L) {
      const dd = Math.abs(c - v);
      if (dd < bd) {
        bd = dd;
        best = c;
      }
    }
    return bd <= T ? best : v;
  };
  const hits = (px: number, py: number): boolean =>
    others.some((o) =>
      rectsOverlap(
        grow({ x: px, y: py, width: me.width, height: me.height }, WGAP / 2 - 0.5),
        grow(o, WGAP / 2 - 0.5),
      ),
    );
  const inside = (px: number, py: number): boolean =>
    px >= wa.x &&
    py >= wa.y &&
    px + me.width <= wa.x + wa.width &&
    py + me.height <= wa.y + wa.height;
  let nx = near(me.x, cx);
  let ny = near(me.y, cy);
  nx = Math.max(wa.x + WGAP, Math.min(wa.x + wa.width - WGAP - me.width, nx));
  ny = Math.max(wa.y + WGAP, Math.min(wa.y + wa.height - WGAP - me.height, ny));
  if (hits(nx, ny)) {
    // caiu em cima de outro: vai para o lugar livre mais perto, encostado num vizinho
    const cand: [number, number][] = [];
    for (const o of others) {
      cand.push(
        [o.x + o.width + WGAP, ny],
        [o.x - me.width - WGAP, ny],
        [nx, o.y + o.height + WGAP],
        [nx, o.y - me.height - WGAP],
        [o.x, o.y + o.height + WGAP],
        [o.x, o.y - me.height - WGAP],
        [o.x + o.width + WGAP, o.y],
        [o.x - me.width - WGAP, o.y],
        [o.x + o.width - me.width, o.y + o.height + WGAP],
      );
    }
    const ok = cand
      .filter(([px, py]) => inside(px, py) && !hits(px, py))
      .sort((a, b) => Math.hypot(a[0] - me.x, a[1] - me.y) - Math.hypot(b[0] - me.x, b[1] - me.y));
    const first = ok[0];
    if (first) {
      [nx, ny] = first;
      const ax = near(nx, cx);
      const ay = near(ny, cy);
      if (inside(ax, ny) && !hits(ax, ny)) nx = ax;
      if (inside(nx, ay) && !hits(nx, ay)) ny = ay;
    }
  }
  return { x: Math.round(nx - p), y: Math.round(ny - p) };
}

/**
 * Ímã no redimensionar: puxando o canto, a borda direita (e a de baixo) gruda na mesma linha da borda de outro
 * widget quando chega a menos de 18 px dela, igual régua. O tamanho do cartão na tela = cw × escala. Muta `patch`.
 */
export function snapSize(w: Widget, patch: { cw?: unknown; ch?: unknown }, env: SnapEnv): void {
  const s = env.scale || 1;
  const T = 18;
  const me = cardRect(w, w.x, w.y, env.scale);
  const W = (patch.cw as number) * s;
  const H = (patch.ch as number) * s;
  const right = me.x + W;
  const bottom = me.y + H;
  let bestR: number | null = null;
  let dR = T + 1;
  let bestB: number | null = null;
  let dB = T + 1;
  for (const o of env.widgets) {
    if (o.id === w.id || !placed(o)) continue;
    const b = cardOf(o, env);
    for (const c of [b.x + b.width, b.x - WGAP]) {
      const d = Math.abs(c - right);
      if (d < dR) {
        dR = d;
        bestR = c;
      }
    } // borda direita: mesma linha do outro, ou encostando nele
    for (const c of [b.y + b.height, b.y - WGAP]) {
      const d = Math.abs(c - bottom);
      if (d < dB) {
        dB = d;
        bestB = c;
      }
    }
  }
  if (bestR != null && dR <= T && bestR - me.x > 100) patch.cw = Math.round((bestR - me.x) / s);
  if (bestB != null && dB <= T && bestB - me.y > 80) patch.ch = Math.round((bestB - me.y) / s);
}

/** Quem está grudado embaixo e à direita de um widget, em ordem (cadeia: o de baixo do de baixo também). */
export interface Follow {
  below: string[];
  right: string[];
}

/**
 * Redimensionando: quem está GRUDADO embaixo (ou à direita) do widget anda junto, em tempo real. "Grudado" =
 * encostado com o espaço padrão (±10 px) e alinhado com ele. Guarda a cadeia em `memo` na primeira chamada.
 */
export function followStart(w: Widget, env: SnapEnv, memo: Map<string, Follow>): void {
  if (memo.has(w.id)) return;
  const near = (a: number, b: number): boolean => Math.abs(a - b) <= 10;
  const vOver = (a: Rect, b: Rect): boolean => a.x < b.x + b.width && b.x < a.x + a.width;
  const hOver = (a: Rect, b: Rect): boolean => a.y < b.y + b.height && b.y < a.y + a.height;
  const find = (id: string): Widget | undefined => env.widgets.find((o) => o.id === id);
  const chain = (startId: string, dir: 'below' | 'right'): string[] => {
    const out: string[] = [];
    let cur = find(startId);
    const seen = new Set([startId]);
    for (let i = 0; i < 12 && cur; i++) {
      const a = cardOf(cur, env);
      const nx = env.widgets.find((o) => {
        if (seen.has(o.id) || !placed(o)) return false;
        const b = cardOf(o, env);
        return dir === 'below'
          ? vOver(a, b) && near(b.y, a.y + a.height + WGAP)
          : hOver(a, b) && near(b.x, a.x + a.width + WGAP);
      });
      if (!nx) break;
      seen.add(nx.id);
      out.push(nx.id);
      cur = nx;
    }
    return out;
  };
  memo.set(w.id, { below: chain(w.id, 'below'), right: chain(w.id, 'right') });
}

/** Faz os grudados acompanharem o widget que mudou de tamanho. Muta as posições e devolve quem andou. */
export function followMove(w: Widget, memo: Map<string, Follow>, env: SnapEnv): Widget[] {
  const f = memo.get(w.id);
  const moved: Widget[] = [];
  if (!f) return moved;
  const find = (id: string): Widget | undefined => env.widgets.find((o) => o.id === id);
  let prev = cardOf(w, env);
  for (const id of f.below) {
    const o = find(id);
    if (!o) break;
    const p = padOf(o, env.scale);
    const ny = prev.y + prev.height + WGAP;
    if (o.y !== ny - p) {
      o.y = Math.round(ny - p);
      moved.push(o);
    }
    prev = cardOf(o, env);
  }
  prev = cardOf(w, env);
  for (const id of f.right) {
    const o = find(id);
    if (!o) break;
    const p = padOf(o, env.scale);
    const nx = prev.x + prev.width + WGAP;
    if (o.x !== nx - p) {
      o.x = Math.round(nx - p);
      moved.push(o);
    }
    prev = cardOf(o, env);
  }
  return moved;
}

/**
 * Depois de aumentar um widget: quem ficou embaixo dele anda o MÍNIMO para sair (de preferência para baixo,
 * mantendo a coluna); se ao andar bater em outro, esse outro também anda, e assim por diante. Muta as posições e
 * devolve quem andou. Não faz nada com `snapWidgets === false` (quem chama confere).
 */
export function pushAway(id: string, env: SnapEnv): Widget[] {
  const me = env.widgets.find((o) => o.id === id);
  const moved: Widget[] = [];
  if (!me) return moved;
  const c0 = cardOf(me, env);
  const wa = env.workAreaAt({ x: c0.x, y: c0.y });
  const done = new Set([id]);
  const overl = (a: Rect, b: Rect): boolean => rectsOverlap(grow(a, WGAP / 2 - 0.5), grow(b, WGAP / 2 - 0.5));
  const inside = (r: Rect): boolean =>
    r.x >= wa.x && r.y >= wa.y && r.x + r.width <= wa.x + wa.width && r.y + r.height <= wa.y + wa.height;
  const push = (src: Widget, depth: number): void => {
    if (depth > 12) return;
    const a = cardOf(src, env);
    for (const o of env.widgets) {
      if (done.has(o.id) || !placed(o)) continue;
      const b = cardOf(o, env);
      if (!overl(a, b)) continue;
      const p = padOf(o, env.scale);
      // jeitos de sair: para baixo, para cima, para a direita, para a esquerda (encostado no que cresceu, com o espaço certinho)
      const opts = [
        { x: b.x, y: a.y + a.height + WGAP, w: 0 },
        { x: b.x, y: a.y - b.height - WGAP, w: 1 },
        { x: a.x + a.width + WGAP, y: b.y, w: 2 },
        { x: a.x - b.width - WGAP, y: b.y, w: 2 },
      ]
        .map((c) => ({ ...c, d: Math.hypot(c.x - b.x, c.y - b.y) + c.w * 40 }))
        .filter((c) => inside({ x: c.x, y: c.y, width: b.width, height: b.height }))
        .sort((m, n) => m.d - n.d);
      done.add(o.id);
      const best = opts[0];
      if (best) {
        o.x = Math.round(best.x - p);
        o.y = Math.round(best.y - p);
      } else {
        // sem espaço na tela: lugar livre mais perto
        const s = snapWidget(o, o.x, o.y, env);
        o.x = s.x;
        o.y = s.y;
      }
      moved.push(o);
      push(o, depth + 1);
    }
  };
  push(me, 0);
  return moved;
}

/**
 * Escolha da área para gravar (conversão de src/recsel.html, 4.9.21): arrasta para marcar; dá para mover e
 * ajustar pelos cantos. Enter grava, Esc cancela. Sem Node aqui (T18.13): só `window.rec.selDone`.
 */
interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}
const rec0 = (window as unknown as { rec: { selDone(r: Rect | null): void } }).rec;
const el = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;
const box = el('box'),
  dim = el('dim'),
  size = el('size'),
  go = el('go') as HTMLButtonElement,
  tip = el('tip');
let R: Rect | null = null;
let drag:
  { kind: 'new'; x0: number; y0: number } | { kind: 'move'; dx: number; dy: number } | null = null;
const done = (r: Rect | null): void => rec0.selDone(r);
function paint(): void {
  if (!R || R.width < 2 || R.height < 2) {
    box.style.display = 'none';
    dim.style.display = '';
    go.disabled = true;
    return;
  }
  dim.style.display = 'none';
  box.style.display = 'block';
  Object.assign(box.style, {
    left: R.x + 'px',
    top: R.y + 'px',
    width: R.width + 'px',
    height: R.height + 'px',
  });
  const k = devicePixelRatio || 1;
  size.textContent = Math.round(R.width * k) + ' × ' + Math.round(R.height * k);
  go.disabled = R.width < 16 || R.height < 16;
  tip.textContent = 'Ajuste pelos cantos ou arraste de novo';
}
const norm = (x1: number, y1: number, x2: number, y2: number): Rect => {
  const W = innerWidth,
    H = innerHeight;
  x1 = Math.max(0, Math.min(W, x1));
  x2 = Math.max(0, Math.min(W, x2));
  y1 = Math.max(0, Math.min(H, y1));
  y2 = Math.max(0, Math.min(H, y2));
  return {
    x: Math.min(x1, x2),
    y: Math.min(y1, y2),
    width: Math.abs(x2 - x1),
    height: Math.abs(y2 - y1),
  };
};
document.addEventListener('pointerdown', (e) => {
  const t = e.target as HTMLElement;
  if (e.button !== 0 || t.closest('#bar')) return;
  const h = t.dataset && t.dataset['h'];
  if (h && R) {
    const ax = h.includes('w') ? R.x + R.width : R.x,
      ay = h.includes('n') ? R.y + R.height : R.y;
    drag = { kind: 'new', x0: ax, y0: ay };
  } else if (R && t.closest('#box'))
    drag = { kind: 'move', dx: e.clientX - R.x, dy: e.clientY - R.y };
  else drag = { kind: 'new', x0: e.clientX, y0: e.clientY };
  if (document.body.setPointerCapture) document.body.setPointerCapture(e.pointerId);
});
document.addEventListener('pointermove', (e) => {
  if (!drag) return;
  if (drag.kind === 'new') R = norm(drag.x0, drag.y0, e.clientX, e.clientY);
  else if (R) {
    R.x = Math.max(0, Math.min(innerWidth - R.width, e.clientX - drag.dx));
    R.y = Math.max(0, Math.min(innerHeight - R.height, e.clientY - drag.dy));
  }
  paint();
});
document.addEventListener('pointerup', () => {
  drag = null;
});
const record = (): void => {
  if (R && !go.disabled)
    done({
      x: Math.round(R.x),
      y: Math.round(R.y),
      width: Math.round(R.width),
      height: Math.round(R.height),
    });
};
go.onclick = record;
el('cancel').onclick = () => done(null);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') done(null);
  if (e.key === 'Enter') record();
});

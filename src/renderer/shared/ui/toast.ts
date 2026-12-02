/** Aviso rápido (o `toast` do painel): mostra o texto no elemento `#toast` por 2 s. */
export function toast(
  msg: string,
  el: HTMLElement | null = document.getElementById('toast'),
  ms = 2000,
): void {
  if (!el) return;
  const t = el as HTMLElement & { _t?: ReturnType<typeof setTimeout> };
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(t._t);
  t._t = setTimeout(() => t.classList.remove('show'), ms);
}

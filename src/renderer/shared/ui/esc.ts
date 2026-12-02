/** Escapa `& < > " '` para HTML (as 7 cópias idênticas do original, §7.4). `null`/`undefined` viram vazio. */
export const esc = (s: unknown): string =>
  String(s == null ? '' : s).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string,
  );

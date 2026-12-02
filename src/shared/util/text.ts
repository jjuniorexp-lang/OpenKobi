/**
 * Utilitários de texto (`norm`, `nrm`, `lev`, `esc`).
 */

/** Minúsculas, sem acentos, sem espaços nas pontas. */
export const norm = (s: unknown): string =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim();

/** Como `norm`, mas só `a-z0-9` e espaço simples. */
export const nrm = (s: unknown): string =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Distância de Levenshtein. */
export function lev(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  let p = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const c = [i];
    for (let j = 1; j <= n; j++)
      c[j] = Math.min(
        (p[j] as number) + 1,
        (c[j - 1] as number) + 1,
        (p[j - 1] as number) + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    p = c;
  }
  return p[n] as number;
}

const ESC: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/** Escapa HTML (`null`/`undefined` viram vazio). */
export const esc = (s: unknown): string =>
  String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ESC[c] as string);

/** Número com 2 dígitos (`pad` em ai.js/features.js, `p2` nas páginas). */
export const pad = (n: unknown): string => String(n).padStart(2, '0');
export const p2 = pad;

/** `HH:MM` 24 h (ai.js:465, src/notch.js:133). */
export const hm = (d: Date): string => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** `HH:MM` conforme `settings.hour12` (src/tasks.js:106, src/welcome.js:41). */
export function hmSetting(d: Date, hour12: boolean): string {
  const h = d.getHours();
  return hour12
    ? `${h % 12 || 12}:${pad(d.getMinutes())} ${h >= 12 ? 'PM' : 'AM'}`
    : `${pad(h)}:${pad(d.getMinutes())}`;
}

/** Tamanho em bytes legível (`fmt` em pcscan.js:373, `fmtBytes` em ai.js:459). */
export const fmtBytes = (b: number): string =>
  b >= 1e9
    ? (b / 1e9).toFixed(1).replace('.', ',') + ' GB'
    : b >= 1e6
      ? Math.round(b / 1e6) + ' MB'
      : Math.max(1, Math.round(b / 1e3)) + ' KB';

/** Milissegundos como `MM:SS` ou `H:MM:SS` (`fmt` em src/notch.js:121). */
export const fmtDuration = (ms: number): string => {
  const s = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(s / 3600);
  return h
    ? `${h}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`
    : `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;
};

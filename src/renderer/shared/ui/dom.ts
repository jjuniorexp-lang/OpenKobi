/** Atalhos de DOM usados pelas páginas. */
export const $ = <T extends HTMLElement = HTMLElement>(id: string): T =>
  document.getElementById(id) as T;

/** Dois dígitos (`pad` do original). */
export const p2 = (n: number): string => String(n).padStart(2, '0');

/** `HH:MM` 24 h de uma data. */
export const hhmm = (d: Date): string => `${p2(d.getHours())}:${p2(d.getMinutes())}`;

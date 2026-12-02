/** Datas. Reproduz o original, inclusive o fuso local e as chaves sem zero à esquerda (§7.2 #4, #5). */
import { pad } from './text';

/** Chave do dia `"A-M-D"` sem zero à esquerda, hora local (ai.js:466, src/notch.js:117, main.js:943). */
export const todayKey = (d: Date = new Date()): string =>
  `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

/**
 * Interpreta `AAAA-MM-DD` sem hora como meia-noite local (`T00:00:00`), não UTC (F16 #4).
 */
export function parseDateInput(v: unknown): Date {
  if (typeof v === 'string') {
    const s = v.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return new Date(`${s}T00:00:00`);
  }
  return new Date(v as string | number);
}

/** `AAAA-01-01` do próximo ano local, consumido com `T00:00:00` local (main.js:398). */
export const nextNewYear = (now: Date = new Date()): string => `${now.getFullYear() + 1}-01-01`;

/**
 * "às 15h", "15:30", "amanhã às 9", "às 8 da noite" → data/hora local `AAAA-MM-DDTHH:MM`
 * (ai.js:1866-1907). Recebe o texto já normalizado (`norm`). Retorna `null` se não achar.
 */
export function parseWhen(tn: string, now: Date = new Date()): string | null {
  let d: Date | null = null;
  const m =
    tn.match(
      /\b(?:as|às|a|á)?\s*(\d{1,2})(?::(\d{2})| e (\d{1,2})| ?h(\d{2})?(?:rs|s)?| horas?)(?: da (manha|tarde|noite))?\b/,
    ) || tn.match(/\b(?:as|às)\s+(\d{1,2})(?: da (manha|tarde|noite))?\b/);
  if (m) {
    let h = Number(m[1]);
    const mi = Number(m[2] || m[3] || m[4] || 0) || 0;
    const per = m[5] || (m.length === 3 ? m[2] : '');
    if ((per === 'tarde' || per === 'noite') && h < 12) h += 12;
    if (h > 23 || mi > 59) return null;
    d = new Date(now);
    d.setHours(h, mi, 0, 0);
    if (/\bamanha\b/.test(tn)) d.setDate(d.getDate() + 1);
    else if (d <= now) {
      if (!per && h < 12 && h + 12 > now.getHours()) d.setHours(h + 12);
      else d.setDate(d.getDate() + 1);
    }
  } else if (/\bamanha\b/.test(tn)) {
    d = new Date(now);
    d.setDate(d.getDate() + 1);
    d.setHours(9, 0, 0, 0);
  }
  if (!d) return null;
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

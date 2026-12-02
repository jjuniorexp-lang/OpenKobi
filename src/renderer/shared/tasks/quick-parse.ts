/**
 * Adicionar tarefa por texto rápido (conversão de `parseQuick` do tasks.js): tira do texto a prioridade
 * ("!alta", "!!!"), a estrela ("*"), a lista ("#Trabalho"), o dia ("amanhã", "sexta", "25/12") e a hora ("15h", "9:30").
 * Função pura: as listas e o "agora" entram por parâmetro.
 */
export const DAYS_PT = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

export interface QuickList {
  id: string;
  name: string;
}
export interface Quick {
  priority: number;
  list: string | null;
  due: string | null;
  dueTime: boolean;
  starred: boolean;
  text: string;
}

export const sod = (d: Date | number | string): Date => {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
};
export const eod = (d: Date | number | string): Date => {
  const x = new Date(d);
  x.setHours(23, 59, 59, 999);
  return x;
};
export const addDays = (d: Date | number | string, n: number): Date => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};

const strip = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '');

export function parseQuick(str: string, lists: QuickList[], now: Date = new Date()): Quick {
  let text = ' ' + str + ' ';
  const out: Quick = {
    priority: 0,
    list: null,
    due: null,
    dueTime: false,
    starred: false,
    text: '',
  };
  text = text.replace(/\s(!alta|!m[eé]dia|!baixa|!!!|!!|!)(?=\s)/i, (_m, p: string) => {
    p = p.toLowerCase();
    out.priority = p === '!!!' || p === '!alta' ? 3 : p === '!!' || p.startsWith('!m') ? 2 : 1;
    return ' ';
  });
  text = text.replace(/\s\*(?=\s)/, () => {
    out.starred = true;
    return ' ';
  });
  text = text.replace(/\s#([\p{L}\d_-]+)/u, (m, name: string) => {
    const l = lists.find((x) => x.name.toLowerCase().startsWith(name.toLowerCase()));
    if (l) {
      out.list = l.id;
      return ' ';
    }
    return m;
  });
  let day = null as Date | null;
  text = text.replace(/\s(depois de amanh[ãa]|amanh[ãa]|hoje)(?=\s)/i, (_m, w: string) => {
    w = w.toLowerCase();
    day = sod(addDays(now, w.startsWith('depois') ? 2 : w.startsWith('amanh') ? 1 : 0));
    return ' ';
  });
  if (!day)
    text = text.replace(
      /\s(?:na |no |pr[óo]xim[ao] )?(domingo|segunda|ter[çc]a|quarta|quinta|sexta|s[áa]bado)(?:-feira)?(?=\s)/i,
      (m, w: string) => {
        const idx = DAYS_PT.findIndex((d) => strip(d) === strip(w.toLowerCase()));
        if (idx < 0) return m;
        let n = (idx - now.getDay() + 7) % 7;
        if (n === 0) n = 7;
        day = sod(addDays(now, n));
        return ' ';
      },
    );
  if (!day)
    text = text.replace(
      /\s(?:dia )?(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?(?=\s)/,
      (_m, d: string, mo: string, y: string | undefined) => {
        const yy = y ? Number(y.length === 2 ? '20' + y : y) : now.getFullYear();
        const x = new Date(yy, Number(mo) - 1, Number(d));
        if (!y && x < sod(now)) x.setFullYear(yy + 1);
        day = x;
        return ' ';
      },
    );
  let time = null as [number, number] | null;
  text = text.replace(
    /\s(?:[àa]s?\s)?(\d{1,2})(?:h(\d{2})?|:(\d{2}))(?=\s)/i,
    (m, h: string, m1: string | undefined, m2: string | undefined) => {
      const H = Number(h),
        M = Number(m1 || m2 || 0);
      if (H > 23 || M > 59) return m;
      time = [H, M];
      return ' ';
    },
  );
  if (day || time) {
    const d = day ? new Date(day) : sod(now);
    if (time) {
      d.setHours(time[0], time[1], 0, 0);
      if (!day && d < now) d.setDate(d.getDate() + 1);
      out.dueTime = true;
    } else d.setHours(9, 0, 0, 0);
    out.due = d.toISOString();
  }
  out.text = text.replace(/\s+/g, ' ').trim();
  return out;
}

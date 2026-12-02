/**
 * T20.27: a frase do campo do widget de Tarefas vira tarefa (4.9.25 `src/widget.js` `parseTask`):
 * "ligar pro cliente amanhã 9h !alta #Trabalho toda segunda".
 */
export interface ParsedTask {
  text: string;
  priority: number;
  list: string | null;
  due: string | null;
  dueTime: boolean;
  repeat: 'none' | 'daily' | 'weekly' | 'monthly';
}

const WEEKDAYS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const bare = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '');
const weekdayIndex = (w: string): number =>
  WEEKDAYS.findIndex((d) => bare(d) === bare(w.toLowerCase()));

export function parseSentence(
  str: string,
  lists: { id: string; name: string }[],
  now: Date = new Date(),
): ParsedTask {
  let x = ' ' + str + ' ';
  const out: Omit<ParsedTask, 'text'> = {
    priority: 0,
    list: null,
    due: null,
    dueTime: false,
    repeat: 'none',
  };
  x = x.replace(/^\s*(me\s+)?(lembr[ae]r?\s+(de\s+|que\s+)?)/i, ' ');
  x = x.replace(/\s(!alta|!m[eé]dia|!baixa|!!!|!!|!)(?=\s)/i, (_m, p0: string) => {
    const p = p0.toLowerCase();
    out.priority = p === '!!!' || p === '!alta' ? 3 : p === '!!' || p.startsWith('!m') ? 2 : 1;
    return ' ';
  });
  x = x.replace(/\s#([\p{L}\d_-]+)/u, (m, n: string) => {
    const l = lists.find((y) => y.name.toLowerCase().startsWith(n.toLowerCase()));
    if (!l) return m;
    out.list = l.id;
    return ' ';
  });
  x = x.replace(/\s(todo dia|todos os dias|diariamente)(?=\s)/i, () => {
    out.repeat = 'daily';
    return ' ';
  });
  x = x.replace(/\s(todo m[eê]s|mensalmente)(?=\s)/i, () => {
    out.repeat = 'monthly';
    return ' ';
  });
  let day = null as Date | null;
  const midnight = (): Date => {
    const d = new Date(now);
    d.setHours(0, 0, 0, 0);
    return d;
  };
  x = x.replace(
    /\s(?:toda|todo)\s(domingo|segunda|ter[çc]a|quarta|quinta|sexta|s[áa]bado)(?:-feira)?(?=\s)/i,
    (_m, w: string) => {
      out.repeat = 'weekly';
      day = midnight();
      day.setDate(day.getDate() + ((weekdayIndex(w) - now.getDay() + 7) % 7));
      return ' ';
    },
  );
  if (!day)
    x = x.replace(/\s(depois de amanh[ãa]|amanh[ãa]|hoje)(?=\s)/i, (_m, w0: string) => {
      const w = w0.toLowerCase();
      day = midnight();
      day.setDate(day.getDate() + (w.startsWith('depois') ? 2 : w.startsWith('amanh') ? 1 : 0));
      return ' ';
    });
  if (!day)
    x = x.replace(
      /\s(?:na |no |pr[óo]xim[ao] )?(domingo|segunda|ter[çc]a|quarta|quinta|sexta|s[áa]bado)(?:-feira)?(?=\s)/i,
      (_m, w: string) => {
        day = midnight();
        day.setDate(day.getDate() + ((weekdayIndex(w) - now.getDay() + 7) % 7 || 7));
        return ' ';
      },
    );
  if (!day)
    x = x.replace(/\s(?:dia\s)?(\d{1,2})\/(\d{1,2})(?=\s)/, (_m, d: string, mo: string) => {
      day = new Date(now.getFullYear(), Number(mo) - 1, Number(d));
      if (day < new Date(now.getFullYear(), now.getMonth(), now.getDate()))
        day.setFullYear(day.getFullYear() + 1);
      return ' ';
    });
  let h = null as number | null,
    mi = 0;
  x = x.replace(
    /\s(?:[àa]s?\s)?(\d{1,2})(?:h|:)(\d{2})?(?:min)?(?=\s)/i,
    (m, a: string, b: string | undefined) => {
      if (Number(a) > 23) return m;
      h = Number(a);
      mi = Number(b || 0);
      return ' ';
    },
  );
  if (h == null)
    x = x.replace(/\s[àa]s\s(\d{1,2})(?=\s)/i, (m, a: string) => {
      if (Number(a) > 23) return m;
      h = Number(a);
      return ' ';
    });
  if (h != null && !day) {
    day = midnight();
    if (h * 60 + mi <= now.getHours() * 60 + now.getMinutes()) day.setDate(day.getDate() + 1);
  }
  if (day) {
    if (h != null) {
      day.setHours(h, mi, 0, 0);
      out.dueTime = true;
    } else day.setHours(9, 0, 0, 0);
    out.due = day.toISOString();
  }
  return {
    ...out,
    text: x
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/^./, (c) => c.toUpperCase()),
  };
}

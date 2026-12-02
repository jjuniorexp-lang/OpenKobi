/**
 * Calendário do celular (conversão de phone.js:96-320): `.ics` com as tarefas com data e os lembretes
 * (`buildICS`), leitura da agenda secreta do Google (`parseICS`) e a repetição de eventos (`expandEvents`:
 * RRULE diário, semanal com BYDAY, mensal e anual, EXDATE e RECURRENCE-ID).
 * Paridade: datas sem `Z` são hora local (aproximação para TZID) e o mensal pula meses sem o dia.
 */
import type { Reminder, Task } from '../../../shared/types/state';

const icsDate = (d: number | string | Date): string =>
  new Date(d)
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');
const icsEsc = (s: unknown): string =>
  String(s || '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\n/g, '\\n');

export interface IcsState {
  settings: { notchName?: string | undefined };
  tasks: Task[];
  reminders: Reminder[];
}

/** O calendário que o iPhone assina: tarefas não feitas com data e todos os lembretes. */
export function buildICS(S: IcsState, nowMs: number): string {
  const name = S.settings.notchName || 'OpenKobi';
  const now = icsDate(nowMs);
  const L = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//OpenKobi//PT-BR',
    `X-WR-CALNAME:${icsEsc(name)}`,
    'X-PUBLISHED-TTL:PT15M',
    'REFRESH-INTERVAL;VALUE=DURATION:PT15M',
    'CALSCALE:GREGORIAN',
  ];
  const ev = (
    uid: string,
    title: string,
    start: string,
    dur: number,
    desc: unknown,
    alarmMin: number | null | undefined,
  ): void => {
    L.push(
      'BEGIN:VEVENT',
      `UID:${uid}@kobi`,
      `DTSTAMP:${now}`,
      `DTSTART:${icsDate(start)}`,
      `DTEND:${icsDate(new Date(start).getTime() + dur)}`,
      `SUMMARY:${icsEsc(title)}`,
    );
    if (desc) L.push(`DESCRIPTION:${icsEsc(desc)}`);
    if (alarmMin != null)
      L.push(
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        `DESCRIPTION:${icsEsc(title)}`,
        `TRIGGER:-PT${Math.max(0, alarmMin)}M`,
        'END:VALARM',
      );
    L.push('END:VEVENT');
  };
  for (const t of S.tasks)
    if (!t.done && t.due)
      ev(
        't-' + t.id,
        '✅ ' + t.text,
        t.due,
        t.dueTime ? 30 * 60000 : 15 * 60000,
        t.notes,
        t.remindBefore != null ? t.remindBefore : t.dueTime ? 0 : null,
      );
  for (const r of S.reminders) ev('r-' + r.id, '⏰ ' + r.text, r.when, 15 * 60000, '', 0);
  L.push('END:VCALENDAR');
  return L.join('\r\n');
}

export interface IcsEvent {
  title?: string;
  location?: string;
  start: string;
  end?: string | undefined;
  allDay?: boolean;
  rrule?: string;
  exdates: number[];
  recurId?: number;
  status?: string;
  uid?: string;
}

type Parsed = { d: Date; allDay: boolean };
function toDate(v: string): Parsed | null {
  if (/^\d{8}$/.test(v))
    return { d: new Date(+v.slice(0, 4), +v.slice(4, 6) - 1, +v.slice(6, 8)), allDay: true };
  const m = v.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/);
  if (!m) return null;
  const a = [
    +(m[1] as string),
    +(m[2] as string) - 1,
    +(m[3] as string),
    +(m[4] as string),
    +(m[5] as string),
    +(m[6] as string),
  ] as [number, number, number, number, number, number];
  return { d: m[7] ? new Date(Date.UTC(...a)) : new Date(...a), allDay: false }; // sem Z: hora local
}
const unesc = (v: string): string =>
  v.replace(/\\,/g, ',').replace(/\\;/g, ';').replace(/\\n/gi, ' ').replace(/\\\\/g, '\\');

/** Lê os `VEVENT` de um `.ics` (só os que têm DTSTART válido). */
export function parseICS(txt: string): IcsEvent[] {
  const lines = txt.replace(/\r\n[ \t]/g, '').split(/\r?\n/);
  const out: IcsEvent[] = [];
  let cur: (Partial<IcsEvent> & { exdates: number[] }) | null = null;
  for (const l of lines) {
    if (l === 'BEGIN:VEVENT') cur = { exdates: [] };
    else if (l === 'END:VEVENT') {
      if (cur && cur.start) out.push(cur as IcsEvent);
      cur = null;
    } else if (cur) {
      const i = l.indexOf(':');
      if (i < 0) continue;
      const key = l.slice(0, i);
      const val = l.slice(i + 1);
      const k = key.split(';')[0];
      if (k === 'SUMMARY') cur.title = unesc(val);
      if (k === 'LOCATION') cur.location = unesc(val);
      if (k === 'DTSTART') {
        const r = toDate(val);
        if (r) {
          cur.start = r.d.toISOString();
          cur.allDay = r.allDay;
        }
      }
      if (k === 'DTEND') {
        const r = toDate(val);
        if (r) cur.end = r.d.toISOString();
      }
      if (k === 'RRULE') cur.rrule = val;
      if (k === 'EXDATE') {
        const ex = cur.exdates;
        val.split(',').forEach((x) => {
          const r = toDate(x);
          if (r) ex.push(r.d.getTime());
        });
      }
      if (k === 'RECURRENCE-ID') {
        const r = toDate(val);
        if (r) cur.recurId = r.d.getTime();
      }
      if (k === 'STATUS') cur.status = val;
      if (k === 'UID') cur.uid = val;
    }
  }
  return out;
}

/** Repete os eventos recorrentes (RRULE) dentro da janela [from, to] (ms). */
export function expandEvents(evs: IcsEvent[], from: number, to: number): IcsEvent[] {
  const moved = new Set(evs.filter((e) => e.recurId).map((e) => (e.uid || '') + '|' + e.recurId));
  const out: IcsEvent[] = [];
  const DAY: Record<string, number> = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };
  for (const e of evs) {
    if (e.status === 'CANCELLED') continue;
    const s0 = new Date(e.start);
    const dur = e.end ? new Date(e.end).getTime() - s0.getTime() : 0;
    const push = (d: Date): void => {
      const t = d.getTime();
      if (t + dur < from || t > to) return;
      if (e.exdates.includes(t) || (!e.recurId && moved.has((e.uid || '') + '|' + t))) return;
      out.push({
        ...e,
        start: d.toISOString(),
        end: dur ? new Date(t + dur).toISOString() : undefined,
      });
    };
    if (!e.rrule) {
      push(s0);
      continue;
    }
    const R = Object.fromEntries(e.rrule.split(';').map((p) => p.split('='))) as Record<
      string,
      string
    >;
    const freq = R['FREQ'];
    const iv = Math.max(1, +(R['INTERVAL'] as string) || 1);
    const count = +(R['COUNT'] as string) || 0;
    let until = Infinity;
    if (R['UNTIL']) {
      const m = R['UNTIL'].match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})Z?)?/);
      if (m)
        until = Date.UTC(
          +(m[1] as string),
          +(m[2] as string) - 1,
          +(m[3] as string),
          +(m[4] || 23),
          +(m[5] || 59),
          +(m[6] || 59),
        );
    }
    const days = R['BYDAY']
      ? R['BYDAY']
          .split(',')
          .map((d) => DAY[d.slice(-2)])
          .filter((x): x is number => x != null)
      : null;
    let n = 0;
    const emit = (d: Date): boolean => {
      if (d.getTime() > until || (count && n >= count)) return false;
      if (d >= s0) {
        n++;
        push(d);
      }
      return d.getTime() <= to;
    };
    if (freq === 'WEEKLY') {
      const wk = new Date(s0);
      wk.setDate(wk.getDate() - wk.getDay()); // domingo da 1ª semana
      for (let w = 0; w < 600; w++) {
        let go = true;
        for (const dd of (days || [s0.getDay()]).slice().sort()) {
          const d = new Date(wk);
          d.setDate(wk.getDate() + dd);
          d.setHours(s0.getHours(), s0.getMinutes(), s0.getSeconds());
          if (!emit(d)) {
            go = false;
            break;
          }
        }
        if (!go) break;
        wk.setDate(wk.getDate() + 7 * iv);
      }
    } else if (freq === 'DAILY' || freq === 'MONTHLY' || freq === 'YEARLY') {
      for (let k = 0; k < 2000; k++) {
        const d = new Date(s0);
        if (freq === 'DAILY') d.setDate(s0.getDate() + k * iv);
        else if (freq === 'MONTHLY') d.setMonth(s0.getMonth() + k * iv);
        else d.setFullYear(s0.getFullYear() + k * iv);
        if (freq !== 'DAILY' && d.getDate() !== s0.getDate()) continue; // dia 31 em mês curto
        if (!emit(d)) break;
      }
    } else push(s0);
  }
  return out;
}

/** Link "adicionar ao Google Agenda" de uma tarefa (phone.js:362). `base` = `OTHER.googleCalendarRender`. */
export function googleAddUrl(
  t: Pick<Task, 'due' | 'text' | 'notes'>,
  nowMs: number,
  base: string,
): string {
  const start = new Date(t.due || nowMs);
  const end = new Date(start.getTime() + 30 * 60000);
  const f = (d: Date): string =>
    d
      .toISOString()
      .replace(/[-:]/g, '')
      .replace(/\.\d{3}/, '');
  return (
    base +
    new URLSearchParams({
      action: 'TEMPLATE',
      text: t.text,
      dates: `${f(start)}/${f(end)}`,
      details: (t.notes || '') + '\n— criado pelo OpenKobi',
    })
  );
}

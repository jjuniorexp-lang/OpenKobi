/** Timers, cronômetros e lembretes (main.js:643-651, 963-1062). */
import type { Reminder } from '../../../shared/types/state';
import type { Handler } from './types';
import { parseMinutes, str } from './types';

/** Avança um mês fixando no último dia válido (F16 #3: evita 31/jan → 3/mar). */
export function addMonthClamped(d: Date, anchorDay = d.getDate()): void {
  const nextMonth = d.getMonth() + 1;
  d.setDate(1);
  d.setMonth(nextMonth);
  const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(anchorDay, lastDay));
}

/** Avança um lembrete repetitivo até depois de agora (F16 #3: suporta `monthly`). */
export function advance(r: Reminder): void {
  const d = new Date(r.when);
  const anchorDay = d.getDate();
  const now = new Date();
  do {
    if (r.repeat === 'weekly') d.setDate(d.getDate() + 7);
    else if (r.repeat === 'monthly') addMonthClamped(d, anchorDay);
    else d.setDate(d.getDate() + 1);
  } while (d <= now);
  r.when = d.toISOString();
  r.notified = false;
}

/** F16 #6: rejeita `minutes` <= 0 ou inválido quando informado; padrão 5 se omitido. */
export const timerAdd: Handler = (S, p, { uid }) => {
  const name = str(p['name']).trim() || (p['stopwatch'] ? 'Cronômetro' : 'Timer');
  if (p['stopwatch'])
    S.timers.push({
      id: uid(),
      name,
      type: 'stopwatch',
      startAt: Date.now(),
      elapsed: 0,
      paused: false,
    });
  else {
    const mins = parseMinutes(p['minutes']);
    if (mins === null) return false;
    const ms = mins * 60000;
    S.timers.push({
      id: uid(),
      name,
      type: 'timer',
      total: ms,
      endAt: Date.now() + ms,
      remaining: ms,
      paused: false,
      done: false,
    });
  }
};

export const timerToggle: Handler = (S, p) => {
  const t = S.timers.find((x) => x.id === p['id']);
  if (!t) return false;
  if (t.type === 'timer') {
    if (t.paused) {
      t.endAt = Date.now() + t.remaining;
      t.paused = false;
    } else {
      t.remaining = Math.max(0, t.endAt - Date.now());
      t.paused = true;
    }
  } else if (t.paused) {
    t.startAt = Date.now();
    t.paused = false;
  } else {
    t.elapsed += Date.now() - t.startAt;
    t.paused = true;
  }
};

/** Vale também para cronômetro (ganha `endAt`/`done`), como no original. F16 #6 valida `minutes`. */
export const timerSnooze: Handler = (S, p) => {
  const mins = parseMinutes(p['minutes']);
  if (mins === null) return false;
  const t = S.timers.find((x) => x.id === p['id']) as Record<string, unknown> | undefined;
  if (t) {
    t['endAt'] = Date.now() + mins * 60000;
    t['done'] = false;
    t['paused'] = false;
  }
};

export const timerRemove: Handler = (S, p) => {
  S.timers = S.timers.filter((x) => x.id !== p['id']);
};

export const reminderAdd: Handler = (S, p, { uid }) => {
  const when = p['when'] as string;
  if (!str(p['text']).trim() || isNaN(new Date(when).getTime())) return false;
  S.reminders.push({
    id: uid(),
    text: String(p['text']).trim(),
    when: new Date(when).toISOString(),
    repeat: (p['repeat'] || 'none') as Reminder['repeat'],
    notified: false,
    alarm: !!p['alarm'],
  });
};

export const reminderSnooze: Handler = (S, p) => {
  const mins = parseMinutes(p['minutes']);
  if (mins === null) return false;
  const r = S.reminders.find((x) => x.id === p['id']);
  if (r) {
    r.when = new Date(Date.now() + mins * 60000).toISOString();
    r.notified = false;
  }
};

export const reminderRemove: Handler = (S, p) => {
  S.reminders = S.reminders.filter((x) => x.id !== p['id']);
};

/** F16 #3: repete `daily`, `weekly` e `monthly`. */
export const reminderComplete: Handler = (S, p) => {
  const r = S.reminders.find((x) => x.id === p['id']);
  if (!r) return false;
  if (r.repeat === 'daily' || r.repeat === 'weekly' || r.repeat === 'monthly') advance(r);
  else S.reminders = S.reminders.filter((x) => x !== r);
};

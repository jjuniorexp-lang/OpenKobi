/** Tarefas, subtarefas e listas (main.js:749-799, 874-934, 1023-1025, 1045-1052). */
import type { Repeat, Task, TaskList } from '../../../shared/types/state';
import type { Handler, Payload } from './types';
import { assignSafe, parseMinutes, str } from './types';
import { addMonthClamped } from './timers-reminders';
import { addXp } from './xp';

const findTask = (tasks: Task[], id: unknown): Task | undefined => tasks.find((x) => x.id === id);

export const taskAdd: Handler = (S, p, { uid }) => {
  if (!str(p['text']).trim()) return false;
  const t: Task = {
    id: uid(),
    text: String(p['text']).trim(),
    done: false,
    priority: (p['priority'] || 0) as number,
    list: (p['list'] || null) as string | null,
    due: (p['due'] || null) as string | null,
    dueTime: !!p['dueTime'],
    remindBefore: (p['remindBefore'] ?? (p['due'] && p['dueTime'] ? 0 : null)) as number | null,
    alarm: !!p['alarm'],
    repeat: (p['repeat'] || 'none') as Repeat,
    notes: (p['notes'] || '') as string,
    subtasks: [],
    starred: !!p['starred'],
    created: Date.now(),
    completedAt: null,
    notified: false,
  };
  S.tasks.push(t);
};

/** F16 #3: recorrência mensal fixa no último dia válido do mês (ex.: 31/jan → 28 ou 29/fev). */
export const taskToggle: Handler = (S, p, { effects }) => {
  const t = findTask(S.tasks, p['id']);
  if (!t) return false;
  if (!t.done && t.repeat && t.repeat !== 'none' && t.due) {
    S.completions = S.completions || [];
    S.completions.push({ at: Date.now(), list: t.list as string | null });
    const d = new Date(t.due);
    const anchorDay = d.getDate();
    const now = new Date();
    do {
      if (t.repeat === 'daily') d.setDate(d.getDate() + 1);
      else if (t.repeat === 'weekly') d.setDate(d.getDate() + 7);
      else if (t.repeat === 'monthly') addMonthClamped(d, anchorDay);
      else d.setDate(d.getDate() + 1);
    } while (d < now);
    t.due = d.toISOString();
    t.notified = false;
    t.snoozeUntil = null;
    (t.subtasks || []).forEach((s2) => {
      s2.done = false;
    });
  } else {
    t.done = !t.done;
    t.completedAt = t.done ? Date.now() : null;
  }
  if (t.done || (t.repeat && t.repeat !== 'none')) addXp(S, 10, 'tarefa', effects);
};

export const taskUpdate: Handler = (S, p) => {
  const t = findTask(S.tasks, p['id']);
  if (!t) return false;
  const patch = p['patch'] as Payload | undefined;
  assignSafe(t, patch, ['id']); // F16 #7: protege id
  if (patch && ('due' in patch || 'remindBefore' in patch || 'alarm' in patch)) {
    t.notified = false;
    t.snoozeUntil = null;
  }
};

export const taskRemove: Handler = (S, p) => {
  S.tasks = S.tasks.filter((x) => x.id !== p['id']);
};

export const taskClearDone: Handler = (S) => {
  S.tasks = S.tasks.filter((x) => !x.done);
};

export const taskSnooze: Handler = (S, p) => {
  const mins = parseMinutes(p['minutes']);
  if (mins === null) return false;
  const t = findTask(S.tasks, p['id']);
  if (t) {
    t.snoozeUntil = Date.now() + mins * 60000;
    t.notified = false;
  }
};

export const subtaskAdd: Handler = (S, p, { uid }) => {
  const t = findTask(S.tasks, p['id']);
  if (!t || !str(p['text']).trim()) return false;
  (t.subtasks = t.subtasks || []).push({ id: uid(), text: String(p['text']).trim(), done: false });
};

export const subtaskToggle: Handler = (S, p) => {
  const t = findTask(S.tasks, p['id']);
  const s2 = t && (t.subtasks || []).find((x) => x.id === p['sid']);
  if (s2) s2.done = !s2.done;
};

export const subtaskRemove: Handler = (S, p) => {
  const t = findTask(S.tasks, p['id']);
  if (t) t.subtasks = (t.subtasks || []).filter((x) => x.id !== p['sid']);
};

export const listAdd: Handler = (S, p, { uid }) => {
  if (!str(p['name']).trim()) return false;
  S.lists.push({
    id: uid(),
    name: String(p['name']).trim(),
    color: (p['color'] || '#5E5CE6') as string,
  });
};

export const listUpdate: Handler = (S, p) => {
  const l = S.lists.find((x) => x.id === p['id']);
  if (l) Object.assign(l, (p['patch'] || {}) as Partial<TaskList>);
};

export const listRemove: Handler = (S, p) => {
  S.lists = S.lists.filter((x) => x.id !== p['id']);
  S.tasks.forEach((t) => {
    if (t.list === p['id']) t.list = null;
  });
};

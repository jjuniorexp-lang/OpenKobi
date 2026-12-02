/**
 * Os 41 tipos de `action` (AUDITORIA §3.4; `apply()` em main.js:652-1075).
 * O original não valida `type` nem `payload`; tipo desconhecido é ignorado sem erro.
 */
import type { Settings } from './settings';
import type { Repeat, Task, TaskList, Widget, WidgetSize, WidgetType } from './state';

export type DeepPartial<T> = {
  [K in keyof T]?: T[K] extends readonly unknown[]
    ? T[K]
    : T[K] extends object
      ? DeepPartial<T[K]>
      : T[K];
};

export interface TaskAddPayload {
  text: string;
  priority?: number;
  list?: string | null;
  due?: string | null;
  dueTime?: boolean;
  remindBefore?: number | null;
  alarm?: boolean;
  repeat?: Repeat;
  notes?: string;
  starred?: boolean;
}

export interface ActionMap {
  settings: DeepPartial<Settings> & Record<string, unknown>;
  'widget.add': { type: WidgetType; size?: WidgetSize; data?: Record<string, unknown> };
  /** `patch` pode sobrescrever `id`/`type` (§7.2 #7). */
  'widget.update': { id: string; patch?: Partial<Widget>; data?: Record<string, unknown> };
  'widget.remove': { id: string };
  'widgets.front': undefined;
  /** 4.9.22 */
  'widgets.arrange': undefined;
  'layout.reset': undefined;
  'task.add': TaskAddPayload;
  'task.toggle': { id: string };
  /** `patch` faz `Object.assign` (§7.2 #7). */
  'task.update': { id: string; patch: Partial<Task> };
  'task.remove': { id: string };
  'task.clearDone': undefined;
  'task.snooze': { id: string; minutes?: number };
  'subtask.add': { id: string; text: string };
  'subtask.toggle': { id: string; sid: string };
  'subtask.remove': { id: string; sid: string };
  'list.add': { name: string; color?: string };
  'list.update': { id: string; patch: Partial<TaskList> };
  'list.remove': { id: string };
  'note.add': { text: string };
  'note.remove': { id: string };
  'contact.set': { name: string; phone: string };
  'contact.remove': { name: string };
  'memory.add': { text: string };
  'memory.remove': { id: string };
  'memory.star': { id: string };
  'memory.clear': undefined;
  'snippet.save': { name: string; text: string };
  'snippet.remove': { id: string };
  'focus.log': { minutes: number; task?: string | null };
  'habit.inc': { id: string; delta?: number };
  'habit.add': { name: string; icon?: string; goal?: number; unit?: string };
  'habit.remove': { id: string };
  'timer.add': { name?: string; minutes?: number; stopwatch?: boolean };
  'timer.toggle': { id: string };
  'timer.snooze': { id: string; minutes?: number };
  'timer.remove': { id: string };
  'reminder.add': { text: string; when: string; repeat?: Repeat; alarm?: boolean };
  'reminder.snooze': { id: string; minutes?: number };
  'reminder.remove': { id: string };
  'reminder.complete': { id: string };
  /** `id` é o do widget, `sid` o do item. */
  'shortcut.remove': { id: string; sid: string };
}

export type ActionType = keyof ActionMap;

/** União discriminada `{ type, payload }`. */
export type Action = {
  [K in ActionType]: { type: K; payload: ActionMap[K] };
}[ActionType];

/** Lista de todos os tipos, usada nos testes de contrato e no registro de reducers. */
export const ACTION_TYPES = [
  'settings',
  'widget.add',
  'widget.update',
  'widget.remove',
  'widgets.front',
  'widgets.arrange',
  'layout.reset',
  'task.add',
  'task.toggle',
  'task.update',
  'task.remove',
  'task.clearDone',
  'task.snooze',
  'subtask.add',
  'subtask.toggle',
  'subtask.remove',
  'list.add',
  'list.update',
  'list.remove',
  'note.add',
  'note.remove',
  'contact.set',
  'contact.remove',
  'memory.add',
  'memory.remove',
  'memory.star',
  'memory.clear',
  'snippet.save',
  'snippet.remove',
  'focus.log',
  'habit.inc',
  'habit.add',
  'habit.remove',
  'timer.add',
  'timer.toggle',
  'timer.snooze',
  'timer.remove',
  'reminder.add',
  'reminder.snooze',
  'reminder.remove',
  'reminder.complete',
  'shortcut.remove',
] as const satisfies readonly ActionType[];

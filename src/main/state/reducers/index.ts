/**
 * `apply(type, p)` do original (main.js:652-1077) dividido por domínio.
 * Ver ADR 011: os reducers não fazem I/O, mas mutam o estado recebido (como o original).
 */
import type { ActionType } from '../../../shared/types/actions';
import type { State } from '../../../shared/types/state';
import type { Effect } from '../effects';
import * as C from './collections';
import * as H from './habits-focus';
import { settings } from './settings';
import * as T from './tasks';
import * as R from './timers-reminders';
import type { Handler, Payload, ReduceCtx } from './types';
import * as W from './widgets';

export const HANDLERS = {
  settings,
  'widget.add': W.widgetAdd,
  'widget.update': W.widgetUpdate,
  'widget.remove': W.widgetRemove,
  'widgets.front': W.widgetsFront,
  'widgets.arrange': W.widgetsArrange,
  'layout.reset': W.layoutReset,
  'task.add': T.taskAdd,
  'task.toggle': T.taskToggle,
  'task.update': T.taskUpdate,
  'task.remove': T.taskRemove,
  'task.clearDone': T.taskClearDone,
  'task.snooze': T.taskSnooze,
  'subtask.add': T.subtaskAdd,
  'subtask.toggle': T.subtaskToggle,
  'subtask.remove': T.subtaskRemove,
  'list.add': T.listAdd,
  'list.update': T.listUpdate,
  'list.remove': T.listRemove,
  'note.add': C.noteAdd,
  'note.remove': C.noteRemove,
  'contact.set': C.contactSet,
  'contact.remove': C.contactRemove,
  'memory.add': C.memoryAdd,
  'memory.remove': C.memoryRemove,
  'memory.star': C.memoryStar,
  'memory.clear': C.memoryClear,
  'snippet.save': C.snippetSave,
  'snippet.remove': C.snippetRemove,
  'focus.log': H.focusLog,
  'habit.inc': H.habitInc,
  'habit.add': H.habitAdd,
  'habit.remove': H.habitRemove,
  'timer.add': R.timerAdd,
  'timer.toggle': R.timerToggle,
  'timer.snooze': R.timerSnooze,
  'timer.remove': R.timerRemove,
  'reminder.add': R.reminderAdd,
  'reminder.snooze': R.reminderSnooze,
  'reminder.remove': R.reminderRemove,
  'reminder.complete': R.reminderComplete,
  'shortcut.remove': W.shortcutRemove,
} as const satisfies Record<ActionType, Handler>;

export interface ReduceResult {
  /** `false` quando o original fazia `return` antes do `save()` (tipo desconhecido incluído). */
  persist: boolean;
  effects: Effect[];
}

/**
 * Aplica uma ação. `payload` ausente vira `{}` (o `p = {}` do original); `null` quebra como lá.
 */
export function reduce(
  state: State,
  type: string,
  payload: unknown,
  deps: Omit<ReduceCtx, 'effects'>,
): ReduceResult {
  const effects: Effect[] = [];
  const h = (HANDLERS as Record<string, Handler | undefined>)[type];
  if (!h || !Object.hasOwn(HANDLERS, type)) return { persist: false, effects };
  const p = (payload === undefined ? {} : payload) as Payload;
  const r = h(state, p, { ...deps, effects });
  return { persist: r !== false, effects };
}

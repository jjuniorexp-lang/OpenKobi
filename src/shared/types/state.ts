/** Estado persistido em `data.json`. Fonte: AUDITORIA §4.2. Opcional no original = opcional aqui. */
import type { Settings } from './settings';

export interface ChatMsg {
  role: 'user' | 'kobi';
  text: string;
  at: number;
  from?: string;
  mood?: string;
  actions?: unknown[];
}

export type RoutineStep =
  | { t: 'timer'; name: string; min: number }
  | { t: 'music'; a: string; q?: string }
  | { t: 'open'; target: string }
  | { t: 'habit'; id: string }
  | { t: 'say'; text: string }
  | { t: 'summary' }
  | { t: 'volume'; v: number }
  // 4.9.21: janelas (organizar no monitor, minimizar, trazer para a frente), minimizar tudo, VPN e esperar
  | { t: 'window'; app: string; mon?: number; pos: 'max' | 'left' | 'right' | 'min' | 'front' }
  | { t: 'minall' }
  | { t: 'vpn'; name: string }
  | { t: 'wait'; s: number }
  // 4.9.22: apresentação do dia (Protocolo Despertar), `n` cartões
  | { t: 'briefing'; n: number };

export interface Routine {
  id: string;
  name: string;
  phrase: string;
  steps: RoutineStep[];
}

export type Repeat = 'none' | 'daily' | 'weekly' | 'monthly';

export interface Subtask {
  id: string;
  text: string;
  done: boolean;
}

export interface Task {
  id: string;
  text: string;
  done: boolean;
  priority?: number;
  list?: string | null;
  due?: string | null;
  dueTime?: boolean;
  remindBefore?: number | null;
  alarm?: boolean;
  repeat?: Repeat;
  notes?: string;
  subtasks?: Subtask[];
  starred?: boolean;
  created?: number;
  completedAt?: number | null;
  notified?: boolean;
  snoozeUntil?: number | null;
}

export interface Reminder {
  id: string;
  text: string;
  when: string;
  repeat: Repeat;
  notified: boolean;
  alarm: boolean;
  /** Não existe no estado; o entalho filtra por ele mesmo assim (sempre falso). */
  done?: boolean;
}

export interface TaskList {
  id: string;
  name: string;
  color: string;
}

export type Timer =
  | {
      id: string;
      name: string;
      type: 'timer';
      total: number;
      endAt: number;
      remaining: number;
      paused: boolean;
      done: boolean;
    }
  | {
      id: string;
      name: string;
      type: 'stopwatch';
      startAt: number;
      elapsed: number;
      paused: boolean;
      /** O cronômetro nunca termina, mas as telas leem `done` de qualquer timer. */
      done?: boolean;
    };

export interface Habit {
  id: string;
  name: string;
  icon: string;
  goal: number;
  unit: string;
  /** Chave "A-M-D" sem zero à esquerda (§7.2 #5). */
  log: Record<string, number>;
}

export interface FocusEntry {
  at: number;
  minutes: number;
  task: string | null;
}

export interface Note {
  id: string;
  text: string;
  at: number;
}

export interface Contact {
  id: string;
  name: string;
  phone: string;
}

export interface Memory {
  id: string;
  text: string;
  at: number;
  star?: boolean;
}

export interface Snippet {
  id: string;
  name: string;
  text: string;
}

export interface CalendarEvent {
  uid?: string;
  status?: string;
  start: string;
  end?: string;
  recurId?: number;
  exdates?: unknown[];
  [key: string]: unknown;
}

export type WidgetType =
  | 'clock'
  | 'calendar'
  | 'weather'
  | 'tasks'
  | 'reminders'
  | 'shortcuts'
  | 'notes'
  | 'system'
  | 'countdown'
  | 'photo'
  | 'notifs'
  | 'music';

export type WidgetSize = 'small' | 'medium' | 'large';

export interface ShortcutItem {
  id: string;
  name: string;
  target: string;
  kind: 'file' | 'folder' | 'url';
  iconPath?: string;
}

export interface Widget {
  id: string;
  type: WidgetType;
  size: WidgetSize;
  style: string;
  x: number;
  y: number;
  cw?: number | null;
  /** 4.9.25: tamanho das letras (Ctrl + rodinha), de 0,5 a 2. */
  tz?: number;
  ch?: number | null;
  floating?: boolean;
  data: Record<string, unknown>;
}

export interface State {
  schemaVersion?: number;
  settings: Settings;
  chat: ChatMsg[];
  routines: Routine[];
  tasks: Task[];
  reminders: Reminder[];
  lists: TaskList[];
  focusLog: FocusEntry[];
  timers: Timer[];
  habits: Habit[];
  widgets: Widget[] | null;
  notes?: Note[];
  contacts?: Contact[];
  memories?: Memory[];
  snippets?: Snippet[];
  pet?: { xp: number; level: number };
  events?: CalendarEvent[];
  completions?: { at: number; list: string | null }[];
}

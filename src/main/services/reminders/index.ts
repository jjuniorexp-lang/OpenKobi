/**
 * Lembretes e tarefas com aviso (conversão de main.js `checkReminders`, a cada 10 s): avisa pelo Windows,
 * abre o alarme, repete os diários/semanais (`advance`) e marca como avisado. O `notify` só é chamado se o
 * sistema suporta notificações.
 */
import type { Reminder, Task } from '../../../shared/types/state';

export interface NotifyOpts {
  title: string;
  body: string;
  icon: string;
  silent?: boolean;
}

export interface RemindersDeps {
  state: () => { reminders: Reminder[]; tasks: Task[] };
  notifSupported: () => boolean;
  /** Mostra a notificação; `onClick` é o que ela faz ao clicar. */
  notify: (o: NotifyOpts, onClick?: () => void) => void;
  icon: string;
  openAlarm: (info: { kind: string; id: string; title: string; when: string }) => void;
  bringFront: () => void;
  openTasksApp: () => void;
  /** Reagenda um lembrete que se repete (`advance` do main.js). */
  advance: (r: Reminder) => void;
  save: () => void;
  broadcast: () => void;
  now?: () => number;
}

export function createReminders(d: RemindersDeps) {
  const clock = d.now ?? Date.now;
  return function checkReminders(): void {
    const S = d.state();
    const now = clock();
    let changed = false;
    for (const r of S.reminders) {
      if (!r.notified && new Date(r.when).getTime() <= now) {
        r.notified = true;
        changed = true;
        if (d.notifSupported())
          d.notify({ title: 'Lembrete', body: r.text, icon: d.icon, silent: false }, () =>
            d.bringFront(),
          );
        if (r.alarm) d.openAlarm({ kind: 'reminder', id: r.id, title: r.text, when: r.when });
        if (r.repeat === 'daily' || r.repeat === 'weekly' || r.repeat === 'monthly') d.advance(r);
      }
    }
    for (const t of S.tasks) {
      const tt = t as Task & { notified?: boolean; snoozeUntil?: number };
      if (tt.done || !tt.due || tt.notified) continue;
      const wantsAlert = tt.remindBefore != null || tt.alarm;
      if (!wantsAlert) continue;
      const at = Math.max(
        new Date(tt.due).getTime() - (tt.remindBefore || 0) * 60000,
        tt.snoozeUntil || 0,
      );
      if (at > now) continue;
      tt.notified = true;
      changed = true;
      const dueD = new Date(tt.due);
      const hhmm = `${String(dueD.getHours()).padStart(2, '0')}:${String(dueD.getMinutes()).padStart(2, '0')}`;
      if (d.notifSupported())
        d.notify(
          {
            title: 'Tarefa: ' + tt.text,
            body: tt.dueTime ? `Vence às ${hhmm}` : 'Vence hoje',
            icon: d.icon,
          },
          () => d.openTasksApp(),
        );
      if (tt.alarm) d.openAlarm({ kind: 'task', id: tt.id, title: tt.text, when: tt.due });
    }
    if (changed) {
      d.save();
      d.broadcast();
    }
  };
}
export type CheckReminders = ReturnType<typeof createReminders>;

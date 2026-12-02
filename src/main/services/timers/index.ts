/**
 * Timers que acabaram (conversão de main.js `checkTimers`, a cada 1 s): marca como feito, dá XP e libera o
 * foco se era um timer de foco, avisa pelo Windows e abre o alarme.
 */
import type { Timer } from '../../../shared/types/state';
import type { NotifyOpts } from '../reminders';

export interface TimersDeps {
  timers: () => Timer[];
  notifSupported: () => boolean;
  notify: (o: NotifyOpts) => void;
  icon: string;
  openAlarm: (info: { kind: string; id: string; title: string; when: string }) => void;
  addXp: (n: number, why: string) => void;
  /** `store.setFocusUntil(0)`. */
  clearFocus: () => void;
  save: () => void;
  broadcast: () => void;
  now?: () => number;
}

export function createTimers(d: TimersDeps) {
  const clock = d.now ?? Date.now;
  return function checkTimers(): void {
    let changed = false;
    for (const t of d.timers()) {
      if (t.type !== 'timer' || t.paused || t.done) continue;
      if (clock() >= t.endAt) {
        t.done = true;
        changed = true;
        if (/foco/i.test(t.name)) {
          d.addXp(15, 'foco');
          d.clearFocus();
        }
        if (d.notifSupported())
          d.notify({ title: '⏰ ' + t.name, body: 'O tempo acabou!', icon: d.icon });
        d.openAlarm({ kind: 'timer', id: t.id, title: t.name, when: new Date().toISOString() });
      }
    }
    if (changed) {
      d.save();
      d.broadcast();
    }
  };
}
export type CheckTimers = ReturnType<typeof createTimers>;

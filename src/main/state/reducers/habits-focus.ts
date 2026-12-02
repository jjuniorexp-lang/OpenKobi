/** Hábitos e foco (main.js:927-962). */
import { todayKey } from '../../../shared/util/time';
import type { Handler } from './types';
import { str } from './types';
import { addXp } from './xp';

export const focusLog: Handler = (S, p) => {
  S.focusLog.push({
    at: Date.now(),
    minutes: Number(p['minutes']) || 0,
    task: (p['task'] || null) as string | null,
  });
  if (S.focusLog.length > 2000) S.focusLog.shift();
};

/** F16 #5: chave "A-M-D" mantida por compatibilidade com `data.json`; `delta: 0` não soma 1 (`?? 1`). */
export const habitInc: Handler = (S, p, { effects }) => {
  const h = S.habits.find((x) => x.id === p['id']);
  if (!h) return false;
  const k = todayKey();
  h.log = h.log || {};
  const delta = (p['delta'] ?? 1) as number;
  h.log[k] = Math.max(0, (h.log[k] || 0) + delta);
  if (delta > 0) addXp(S, 5, 'hábito', effects);
};

export const habitAdd: Handler = (S, p, { uid }) => {
  if (!str(p['name']).trim()) return false;
  S.habits.push({
    id: uid(),
    name: String(p['name']).trim(),
    icon: (p['icon'] || '⭐') as string,
    goal: Math.max(1, Number(p['goal']) || 1),
    unit: (p['unit'] || 'vez') as string,
    log: {},
  });
};

export const habitRemove: Handler = (S, p) => {
  S.habits = S.habits.filter((x) => x.id !== p['id']);
};

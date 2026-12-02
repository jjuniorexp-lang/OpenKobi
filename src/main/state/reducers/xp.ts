/** XP do bichinho (`addXp`, main.js:2473-2487). */
import type { State } from '../../../shared/types/state';
import { levelOf } from '../../../shared/util/level';
import type { Effect } from '../effects';

export function addXp(S: State, n: number, why: string | undefined, effects: Effect[]): void {
  const pet = (S.pet = S.pet || { xp: 0, level: 1 });
  pet.xp += n;
  const lv = levelOf(pet.xp).level;
  if (lv > (pet.level || 1)) {
    pet.level = lv;
    effects.push({
      kind: 'notch',
      msg: {
        reply: {
          text: `🎉 Subi para o nível ${lv}! Obrigado por cuidar de mim${why ? ' (' + why + ')' : ''}!`,
          mood: 'success',
          from: 'system',
        },
      },
    });
  }
}

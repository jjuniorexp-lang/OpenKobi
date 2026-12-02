/** Nível do bichinho a partir do XP (features.js:1106-1116). */
export function levelOf(xp: number): { level: number; next: number; base: number } {
  let level = 1;
  let need = 50;
  let acc = 0;
  while (xp >= acc + need) {
    acc += need;
    level++;
    need = Math.round(need * 1.35);
  }
  return { level, next: acc + need, base: acc };
}

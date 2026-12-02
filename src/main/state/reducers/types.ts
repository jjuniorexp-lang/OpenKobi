import type { State } from '../../../shared/types/state';
import type { IdGenerator } from '../../../shared/util/id';
import type { Effect } from '../effects';
import type { Rect } from '../layout';
import type { Follow } from '../snap';

/**
 * Payload como o original o recebe: sem validação (§3.4). Os reducers leem os campos com as mesmas
 * coerções do JS original (`String(p.text || "")`, `p.minutes || 5`…), por isso o tipo é solto.
 */
export type Payload = Record<string, unknown>;

export interface ReduceCtx {
  uid: IdGenerator;
  /** Área de trabalho do monitor principal (`screen.getPrimaryDisplay().workArea`). */
  workArea: () => Rect;
  effects: Effect[];
  /** Ímã dos widgets (4.9.22): quem está grudado (vive só na memória, como o `FOLLOW`) e o monitor mais perto. */
  snap?: { follow: Map<string, Follow>; workAreaAt: (p: { x: number; y: number }) => Rect };
}

/**
 * Muta `S` (como o original; o código legado guarda referências ao estado) e acrescenta efeitos
 * em `ctx.effects`. Devolve `false` quando o original fazia `return` (não salva nem transmite).
 */
export type Handler = (S: State, p: Payload, ctx: ReduceCtx) => boolean | undefined;

export const str = (v: unknown): string => String(v || '');

/** Minutos positivos; quando omitido (`null`/`undefined`), usa `def`. Retorna `null` se inválido. F16 #6. */
export function parseMinutes(v: unknown, def = 5): number | null {
  if (v === undefined || v === null) return def;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Aplica `patch` em `target` sem sobrescrever chaves protegidas (F16 #7). */
export function assignSafe(
  target: object,
  patch: Payload | undefined,
  blocked: readonly string[],
): void {
  if (!patch) return;
  const entries = Object.entries(patch).filter(([k]) => !blocked.includes(k));
  Object.assign(target, Object.fromEntries(entries));
}

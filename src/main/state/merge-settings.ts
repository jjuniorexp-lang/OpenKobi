/**
 * Mescla `patch` em `settings` (muta in-place) e devolve o patch efetivo.
 * F16 #2: merge recursivo para sub-objetos planos (preserva irmãos de 2º+ nível).
 */
import type { Settings } from '../../shared/types/settings';

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object';
const isPlainObj = (v: unknown): v is Obj => isObj(v) && !Array.isArray(v);

function mergePlain(cur: Obj, patch: Obj): Obj {
  const out: Obj = { ...cur };
  for (const k of Object.keys(patch)) {
    const v = patch[k];
    const c = out[k];
    out[k] = isPlainObj(v) && isPlainObj(c) ? mergePlain(c, v) : v;
  }
  return out;
}

export function mergeSettings(settings: Settings, patch: Obj): Obj {
  let p = patch;
  // 4.9.23: nome liberado de novo, até 20 letras (o chamado por voz gravada reconhece qualquer nome)
  if ('notchName' in p)
    p = { ...p, notchName: String(p['notchName'] || '').trim().slice(0, 20) || 'OpenKobi' };
  const S = settings as unknown as Obj;
  for (const k of Object.keys(p)) {
    const v = p[k];
    const cur = S[k];
    S[k] = isPlainObj(v) && isPlainObj(cur) ? mergePlain(cur, v) : v;
  }
  return p;
}

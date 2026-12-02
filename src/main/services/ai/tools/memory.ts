/**
 * Memória (ai.js:1700-1743). Os `case` órfãos `minhas_memorias` e `minhas_memorias_` (sem ferramenta
 * registrada, §7.1) ficam como no original.
 */
import { norm } from '../../../../shared/util/text';
import { memoryHits } from '../memory';
import { str, type ToolEnv, type ToolMap } from './env';

const minhasMemorias_ = (x: ToolEnv): string => {
  const L = x.C().getState().memories || [];
  return L.length
    ? 'O que eu sei sobre você: ' +
        L.slice(-12)
          .map((m) => m.text)
          .join('; ') +
        '.'
    : 'Ainda não guardei nada sobre você. Diga "lembra que…" que eu guardo!';
};

export const memoryTools: ToolMap = {
  buscar_memoria(a, x) {
    const C = x.C();
    const h = memoryHits(C.getState().memories, a['consulta'] || '', 5);
    if (C.memFx) C.memFx({ q: (a['consulta'] as string) || '', hits: h.map((m) => m.id) });
    return h.length
      ? 'Achei na memória: ' + h.map((m) => m.text).join('; ')
      : 'Não achei nada sobre isso na memória.';
  },
  minhas_memorias(_a, x) {
    const C = x.C();
    const L0 = C.getState().memories || [];
    if (C.memFx && L0.length)
      C.memFx({ q: 'o que eu sei sobre você', hits: L0.slice(-4).map((m) => m.id) });
    return minhasMemorias_(x); // o original cai no case seguinte (fallthrough)
  },
  minhas_memorias_: (_a, x) => minhasMemorias_(x),
  memorizar(a, x) {
    const C = x.C();
    const f = str(a['fato']).trim();
    if (!f) return 'O que devo guardar?';
    if (C.getState().settings.memoryOn === false) return 'A memória está desligada em Cérebro.';
    C.apply('memory.add', { text: f });
    return 'Guardado na memória: ' + f;
  },
  esquecer(a, x) {
    const C = x.C();
    const q = norm(a['texto']);
    const L = (C.getState().memories || []).filter((m) => q && norm(m.text).includes(q));
    L.forEach((m) => C.apply('memory.remove', { id: m.id }));
    return L.length ? `Esqueci ${L.length} memória(s).` : 'Não achei nada parecido na memória.';
  },
};

/**
 * Texto da voz (conversão do começo do voice.js): normalização, chave fonética, distância de edição, e a comparação
 * do nome do chamado com o que o reconhecedor ouviu. Só funções puras (a sensibilidade do `wakeMatch` entra pelo
 * objeto `wakeSens`, que no original era uma propriedade da própria função).
 */
export const norm = (s: unknown): string =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Chave fonética simples para comparar nomes parecidos (kobi ≈ cobi ≈ kobe ≈ clube…) — para o texto do reconhecedor offline, que erra bastante. */
export function phon(s: unknown): string {
  return norm(s)
    .replace(/ /g, '')
    .replace(/x(?=[^aeiou]|$)/g, 's')
    .replace(/qu/g, 'k')
    .replace(/ch/g, 'x')
    .replace(/ph/g, 'f')
    .replace(/c(?=[ei])/g, 's')
    .replace(/[ckqg]/g, 'k')
    .replace(/[bpv]/g, 'b')
    .replace(/[dt]/g, 't')
    .replace(/[sz]/g, 's')
    .replace(/[uw]/g, 'o')
    .replace(/[ey]/g, 'i')
    .replace(/h/g, '')
    .replace(/l(?=[aeiou])/g, '')
    .replace(/(.)\1+/g, '$1');
}

/**
 * Chave "de escrita" para o texto do Whisper (que escreve certo): só junta o que é o mesmo nome escrito de outro jeito
 * (Kobi = Cobi = Kobe = Coby = Kobby), sem misturar com palavras diferentes (clube, copie, cobre).
 */
export function skey(s: unknown): string {
  return norm(s)
    .replace(/ /g, '')
    .replace(/ph/g, 'f')
    .replace(/qu(?=[ei])/g, 'k')
    .replace(/c(?=[ei])/g, 's')
    .replace(/[cq]/g, 'k')
    .replace(/x/g, 'ks')
    .replace(/y/g, 'i')
    .replace(/w/g, 'u')
    .replace(/h/g, '')
    .replace(/e$/, 'i')
    .replace(/(.)\1+/g, '$1');
}

export function lev(a: string, b: string): number {
  const m = a.length,
    n = b.length;
  if (!m) return n;
  if (!n) return m;
  const d: number[][] = Array.from({ length: m + 1 }, (_, i) => [i, ...Array<number>(n).fill(0)]);
  const row = (i: number): number[] => d[i] as number[];
  for (let j = 1; j <= n; j++) row(0)[j] = j;
  for (let i = 1; i <= m; i++)
    for (let j = 1; j <= n; j++)
      row(i)[j] = Math.min(
        (row(i - 1)[j] as number) + 1,
        (row(i)[j - 1] as number) + 1,
        (row(i - 1)[j - 1] as number) + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
  return row(m)[n] as number;
}

export const FILLERS = new Set([
  'ei',
  'hei',
  'hey',
  'oi',
  'e',
  'a',
  'o',
  'ai',
  'eh',
  'ow',
  'ola',
  'opa',
]);

/** Jeito aprendido só vale se parece mesmo o nome (lixo antigo tipo "e", "já", "economia" faria ele acordar com qualquer frase). */
export function goodVariant(nv: string, name: string): boolean {
  const toks = norm(nv).split(' ').filter(Boolean);
  if (!toks.length || toks.length > 3) return false;
  const core = toks.filter((w, i) => !(FILLERS.has(w) && i < toks.length - 1));
  if (core.every((w) => FILLERS.has(w))) return false;
  const ph = phon(core.join(''));
  return ph.length >= 3 && lev(ph, phon(name)) <= 2;
}

/** Sensibilidade do `wakeMatch` (no original, `wakeMatch.sens`): "strict" | "flex" | "normal" (qualquer outro valor = normal). */
export const wakeSens: { sens?: string | undefined } = {};

/** (texto do reconhecedor offline) começa com o nome? Comparação por som, com tolerância conforme a sensibilidade. */
export function wakeMatch(
  text: string,
  name: string,
  variants?: string[] | null,
): { rest: string } | null {
  const t = norm(text);
  if (!t) return null;
  for (const v of variants || []) {
    const nv = norm(v);
    if (!goodVariant(nv, name)) continue;
    if (nv && (t === nv || t.startsWith(nv + ' '))) return { rest: t.slice(nv.length).trim() };
  }
  const toks = t.split(' ');
  const key = phon(name);
  const sens = typeof wakeSens.sens === 'string' ? wakeSens.sens : 'normal';
  const tol =
    sens === 'strict'
      ? key.length >= 7
        ? 1
        : 0
      : sens === 'flex'
        ? key.length >= 4
          ? 2
          : 1
        : key.length >= 4
          ? 1
          : 0;
  for (let i = 0; i < Math.min(3, toks.length); i++) {
    if (i > 0 && !toks.slice(0, i).every((w) => FILLERS.has(w))) break;
    for (let len = 1; len <= 2 && i + len <= toks.length; len++) {
      const cand = phon(toks.slice(i, i + len).join(''));
      const tries = [cand, cand.replace(/^i+/, ''), cand.replace(/^(i|a|o)/, '')];
      if (tries.some((c) => c.length >= 2 && lev(c, key) <= tol))
        return { rest: toks.slice(i + len).join(' ') };
    }
  }
  return null;
}

/**
 * Tira o nome (e o "ei", "oi"…) do começo de um texto com pontuação: "Ei, Sexta feira, toca música." → "toca música."
 * Funciona com nome de uma ou mais palavras. `sure` = já sabemos que a frase começou com o nome (compara pelo som,
 * aceita grafia distante); senão compara pela escrita (rigoroso).
 */
export function stripName(
  text: unknown,
  name: string,
  sure?: boolean,
): { hit: boolean; rest: string } {
  const raw = String(text || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!raw.length) return { hit: false, rest: '' };
  const key = sure ? phon(name) : skey(name);
  if (!key) return { hit: false, rest: raw.join(' ') };
  const K = sure ? phon : skey;
  const tol = sure
    ? key.length >= 8
      ? 3
      : key.length >= 4
        ? 2
        : 1
    : key.length >= 9
      ? 2
      : key.length >= 6
        ? 1
        : 0;
  let best: { dist: number; end: number } | null = null;
  for (let skip = 0; skip <= 2 && skip < raw.length; skip++) {
    if (skip > 0) {
      const w = norm(raw[skip - 1])
        .split(' ')
        .filter(Boolean);
      if (!w.length || !w.every((x) => FILLERS.has(x))) break;
    }
    for (let len = 1; len <= 3 && skip + len <= raw.length; len++) {
      const cand = K(raw.slice(skip, skip + len).join(' '));
      if (cand.length < 2) continue;
      const dist = sure
        ? Math.min(lev(cand, key), lev(cand.replace(/^i+/, ''), key))
        : lev(cand, key);
      if (dist <= tol && (!best || dist < best.dist)) best = { dist, end: skip + len };
    }
  }
  if (!best) return { hit: false, rest: raw.join(' ') };
  return {
    hit: true,
    rest: raw
      .slice(best.end)
      .join(' ')
      .replace(/^[\s,.!?:;…-]+/, '')
      .trim(),
  };
}

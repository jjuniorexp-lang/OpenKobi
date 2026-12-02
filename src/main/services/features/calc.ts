/** Calculadora segura por voz (features.js:43-117): "15% de 230", "raiz quadrada de 81", "2 elevado a 10". */
import { norm } from '../../../shared/util/text';

export function calc(expr: unknown): number | null {
  const s = norm(expr)
    .replace(/quanto (e|da|sao)\s*/g, '')
    .replace(/\?/g, '')
    .replace(/(\d+(?:[.,]\d+)?)\s*(%|por cento) de\s*(\d+(?:[.,]\d+)?)/g, '($1/100*$3)')
    .replace(/(\d+(?:[.,]\d+)?)\s*(%|por cento)/g, '($1/100)')
    .replace(/\bvezes\b|\bx\b/g, '*')
    .replace(/\bmais\b/g, '+')
    .replace(/\bmenos\b/g, '-')
    .replace(/dividido por|\bsobre\b/g, '/')
    .replace(/elevado a|elevado ao/g, '^')
    .replace(/raiz quadrada de\s*(\d+(?:[.,]\d+)?)/g, 'sqrt($1)')
    .replace(/(\d),(\d)/g, '$1.$2');
  if (!/^[\d\s+\-*/^().sqrt]+$/.test(s)) return null;
  const tk = s.match(/sqrt|\d+(?:\.\d+)?|[+\-*/^()]/g);
  if (!tk) return null;
  let i = 0;
  const peek = (): string | undefined => tk[i];
  const next = (): string | undefined => tk[i++];
  const prim = (): number => {
    const t = next();
    if (t === '(') {
      const v = expr2();
      next();
      return v;
    }
    if (t === '-') return -prim();
    if (t === 'sqrt') {
      next();
      const v = expr2();
      next();
      return Math.sqrt(v);
    }
    const n = Number(t);
    if (Number.isNaN(n)) throw new Error('x');
    return n;
  };
  const pow = (): number => {
    let v = prim();
    while (peek() === '^') {
      next();
      v = Math.pow(v, prim());
    }
    return v;
  };
  const term = (): number => {
    let v = pow();
    while (peek() === '*' || peek() === '/') {
      const o = next();
      const r = pow();
      v = o === '*' ? v * r : v / r;
    }
    return v;
  };
  const expr2 = (): number => {
    let v = term();
    while (peek() === '+' || peek() === '-') {
      const o = next();
      const r = term();
      v = o === '+' ? v + r : v - r;
    }
    return v;
  };
  try {
    const v = expr2();
    if (i < tk.length || !Number.isFinite(v)) return null;
    return Math.round(v * 1e6) / 1e6;
  } catch {
    return null; // expressão mal formada
  }
}

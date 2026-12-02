/**
 * Gerador de ids do original (main.js:235): 8 caracteres de `Math.random()` em base 36 +
 * 4 finais de `Date.now()` em base 36. Usa `Math.random` e `Date.now` no momento da chamada,
 * então os testes fixam o relógio e o aleatório (ver tests/helpers).
 */
export const uid = (): string =>
  Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

export type IdGenerator = () => string;

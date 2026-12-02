/** Números por extenso em pedidos de voz (ai.js:1834-1880). Entrada já sem acentos (`norm`). */

export const NUMW: Record<string, number> = {
  um: 1,
  uma: 1,
  dois: 2,
  duas: 2,
  tres: 3,
  quatro: 4,
  cinco: 5,
  seis: 6,
  sete: 7,
  oito: 8,
  nove: 9,
  dez: 10,
  onze: 11,
  doze: 12,
  treze: 13,
  quatorze: 14,
  catorze: 14,
  quinze: 15,
  dezesseis: 16,
  dezessete: 17,
  dezoito: 18,
  dezenove: 19,
  vinte: 20,
  trinta: 30,
  quarenta: 40,
  cinquenta: 50,
  sessenta: 60,
  noventa: 90,
  cem: 100,
  cento: 100,
};

/** "vinte e cinco minutos" → "25 minutos"; "cinco horas" → "5 horas"; "2,5" → "2.5". */
export function numWords(t: unknown): string {
  return String(t)
    .replace(
      /\b(vinte|trinta|quarenta|cinquenta) e (um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove)\b/g,
      (_m, a: string, b: string) => String((NUMW[a] as number) + (NUMW[b] as number)),
    )
    .replace(
      /\b(um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|treze|quatorze|catorze|quinze|dezesseis|dezessete|dezoito|dezenove|vinte|trinta|quarenta|cinquenta|sessenta|noventa|cem)\b(?= (minutos?|min|horas?|segundos?)\b)/g,
      (m: string) => String(NUMW[m]),
    )
    .replace(/\b(\d+),(\d+)\b/g, '$1.$2');
}

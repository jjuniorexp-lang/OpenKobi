/**
 * Voz J.A.R.V.I.S. pelo servidor de voz do dono (4.9.22, ADR 018). O app só manda o NOME da voz; quem sabe qual é a
 * voz de verdade é o servidor (o original embute o id de uma voz do provedor, que aqui não existe: D5, ADR 017).
 */
export const VOZ_DEFAULT_VOICE = 'jarvis';

/** Tamanho máximo do texto de cada fala (3 a 5 frases; o resto fica só na tela). */
export const VOZ_MAX_CHARS = 520;

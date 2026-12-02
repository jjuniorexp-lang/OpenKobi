/**
 * Entender o pedido sem IA: `simpleIntent` (com o modo simples do features.js e das integrações), "tem mais de
 * um pedido na frase?" (`isMulti`, ai.js:3194-3205), "precisa da internet?" (`needsWeb`, ai.js:3474-3478),
 * apelidos de música (`expandMusic`) e a limpeza da busca do Spotify (`cleanQuery`).
 */
import { norm } from '../../../../shared/util/text';
import type { Intent } from './features';

export { featuresSimple, type Intent } from './features';
export { simpleIntent, type SimpleDeps } from './simple';
export { expandMusic, knownMusicNames } from '../tools/music';
export { cleanQuery } from '../../music/spotify';

/**
 * 4.9.21: "toca Spotify, dá uma verificada no PC": quebra nas vírgulas / "e depois" / "e também" e acha um comando
 * rápido em cada pedaço (um por ferramenta), com o `simpleIntent` de quem chama.
 */
export function splitIntents(text: unknown, intent: (t: string) => Intent | null): Intent[] {
  const parts = String(text || '')
    .split(
      /\s*(?:[,;]|\.\s|\be\s+(?:depois|tamb[eé]m|a[ií]|em seguida)\b|\bdepois\b|\be\s+(?=(?:d[aá]|faz|fa[cç]a|abre|toca|coloca|cria|verifica|limpa|olha|me)\b))\s*/i,
    )
    .map((s) => s.trim())
    .filter((s) => s.split(/\s+/).length >= 2);
  const out: Intent[] = [];
  for (const p of parts) {
    const q = intent(p);
    if (q && !out.some((o) => o[0] === q[0])) out.push(q);
  }
  return out;
}

/** Tem mais de um pedido na frase? (4.9.21: também quando a frase quebra em 2+ comandos rápidos.) */
export function isMulti(text: unknown, intent?: (t: string) => Intent | null): boolean {
  const t = norm(text).replace(/^(abre|abra|abrir) (o )?spotify (e )?/, '');
  const verbs =
    t.match(
      /\b(toca|tocar|coloca|bota|cria|crie|criar|abre|abra|abrir|lembra|lembre|lembrar|pausa|pausar|anota|anotar|liga|desliga|manda|mandar|pesquisa|pesquise|mostra|mostrar|apaga|cancela|aumenta|abaixa|marca|adiciona|organiza|gera|desenha)\b/g,
    ) || [];
  return (
    new Set(verbs).size >= 2 ||
    (verbs.length >= 2 && /[.;]\s|\be (depois|tambem|ai)\b/.test(t + ' ')) ||
    (!!intent && splitIntents(text, intent).length >= 2)
  );
}

/** O pedido precisa de informação atual da internet? */
export function needsWeb(text: unknown): boolean {
  return /\b(pesquis|procura na internet|na internet|estuda|estudar|resume o site|noticia|novidade|hoje|agora|ultim[oa]s?|atual|atualizad|preco|quanto custa|quanto ta|cotacao|dolar|euro|bitcoin|placar|resultado do jogo|quem ganhou|jogo de ontem|clima|previsao|vai chover|lancamento|lancou|site|google|youtube|link)\b/.test(
    norm(text),
  );
}

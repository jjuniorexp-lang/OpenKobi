/**
 * Pergunta (não pedido): a resposta ganha referências da internet e, se achar, uma foto do assunto (4.9.22,
 * ai.js:4184-4312). Roda junto com a IA (não atrasa a resposta); se demorar demais, a resposta sai sem.
 */
import { OTHER } from '../../../shared/endpoints';
import { norm } from '../../../shared/util/text';
import type { AiCtx, Source } from './context';

const ASK_CMD =
  /^(?:(?:kobi|jarvis|ei|oi|por favor|pfv|agora),?\s+)*(toca|tocar|coloca|colocar|bota|pausa|pausar|para|pare|continua|abre|abra|abrir|fecha|feche|fechar|cria|crie|criar|lembra|lembre|lembrar|anota|anotar|liga|desliga|aumenta|abaixa|diminui|sobe|volume|proxima|pula|volta|minimiza|maximiza|organiza|manda|mandar|apaga|cancela|marca|adiciona|gera|desenha|timer|cronometro|bloqueia|limpa|verifica|conecta|desconecta|traz|move|joga|ativa|desativa|muda|troca|silencia|mostra|mostrar)\b/;

/** Três palavras ou mais e não começa como um comando: é uma pergunta. */
export function looksQuestion(t: unknown): boolean {
  const s = norm(t)
    .replace(/[^\w\s?]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return s.split(' ').length >= 3 && !ASK_CMD.test(s);
}

// 4.9.25 (ai.js:4392-4406): só pesquisa fontes quando a pergunta é sobre o mundo (notícia, pessoa, lugar, fato);
// papo com o assistente ("como você está?") não. Foto só quando o assunto é visual.
const CHAT_Q =
  /\b(voce|vc|tu|te|contigo|seu|sua|kobi|jarvis|tudo bem|como vai|bom dia|boa tarde|boa noite|obrigad\w*|valeu)\b/;
const WEB_Q =
  /\b(noticias?|aconteceu|acontecendo|acidente|incendio|enchente|tragedia|explosao|terremoto|morreu|morte|preso|eleicao|jogo|placar|campeonato|quem (e|foi|ganhou|venceu)|o que (e|foi|aconteceu|significa)|onde (fica|e)|quando (foi|e|sai|vai)|quanto custa|preco|lancamento|filme|serie|historia|significado|capital|populacao|presidente|governo)\b/;
const IMG_Q =
  /\b(acidente|incendio|enchente|tragedia|explosao|terremoto|furacao|tempestade|noticias?|aconteceu|acontecendo|foto|imagem|onde fica|quem e|quem foi|animal|carro|lugar|cidade|famos[oa]|lancamento)\b/;

/** 0 = não pesquisa, 1 = só fontes, 2 = fontes e foto. */
export function webNeed(q: unknown): 0 | 1 | 2 {
  const t = norm(q);
  const proper = /\s[A-ZÀ-Ú][a-zà-ú]{2,}/.test(String(q || ''));
  if (CHAT_Q.test(t) && !WEB_Q.test(t)) return 0;
  if (!WEB_Q.test(t) && !proper) return 0;
  return IMG_Q.test(t) ? 2 : 1;
}

const IMG_BAD =
  /logo|icon|favicon|sprite|placeholder|default[-_.]|avatar|blank|transparent|share[-_]?default|\.svg(?:\?|$)|\.gif(?:\?|$)/i;
const hostOf = (u: string): string => {
  try {
    return new URL(u).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
};

type Fetch = typeof fetch;

/** A imagem `og:image` / `twitter:image` da página (https e que não seja logo, ícone etc.). */
export async function pageImage(url: string, fetchFn: Fetch): Promise<string> {
  try {
    const r = await fetchFn(url, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
        'Accept-Language': 'pt-BR,pt;q=0.9',
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(3500),
    });
    if (!r.ok || !/html/i.test(r.headers.get('content-type') || '')) return '';
    const h = (await r.text()).slice(0, 400000);
    for (const tag of h.match(/<meta\b[^>]*(?:og:image|twitter:image)[^>]*>/gi) || []) {
      const c = (tag.match(/content\s*=\s*["']([^"']+)["']/i) || [])[1];
      if (!c) continue;
      let u = '';
      try {
        u = new URL(c.replace(/&amp;/g, '&'), r.url || url).href;
      } catch {
        continue;
      }
      if (/^https:\/\//.test(u) && !IMG_BAD.test(u)) return u;
    }
  } catch {
    // o site bloqueou ou demorou: sem foto
  }
  return '';
}

/** A foto do assunto na Wikipédia (miniatura do primeiro resultado da busca). */
export async function wikiImage(
  q: string,
  fetchFn: Fetch,
): Promise<{ img: string; src: Source } | null> {
  try {
    const r = await fetchFn(OTHER.wikiSearch + encodeURIComponent(q), {
      headers: { 'User-Agent': 'OpenKobi/1.0 (assistente de desktop)' },
      signal: AbortSignal.timeout(3000),
    });
    const j = (await r.json()) as {
      query?: {
        pages?: Record<string, { title?: string; fullurl?: string; thumbnail?: { source?: string } }>;
      };
    };
    const p = Object.values((j.query || {}).pages || {})[0];
    if (p && p.thumbnail && p.thumbnail.source)
      return {
        img: p.thumbnail.source,
        src: { title: String(p.title || '').slice(0, 80), host: 'pt.wikipedia.org', url: p.fullurl as string },
      };
  } catch {
    // sem Wikipédia: sem foto
  }
  return null;
}

export interface Enriched {
  sources: Source[];
  img: string;
  imgFrom?: string;
}

/** Referências (até 4 sites diferentes) e uma foto (de uma delas ou da Wikipédia) para a resposta. */
export async function enrichAnswer(
  C: () => AiCtx,
  fetchFn: Fetch,
  q: string,
  withImg = true,
): Promise<Enriched> {
  const out: Enriched = { sources: [], img: '' };
  let res: { title?: string; url: string }[] = [];
  try {
    const ws = C().webSearch;
    if (ws) res = await ws(String(q).slice(0, 160), 6);
  } catch {
    // sem busca: segue sem referências
  }
  const seen = new Set<string>();
  for (const r of res || []) {
    const h = hostOf(r.url);
    if (!h || seen.has(h) || /youtube|facebook|instagram|tiktok|twitter|x\.com|pinterest/.test(h))
      continue;
    seen.add(h);
    out.sources.push({ title: String(r.title || h).slice(0, 80), host: h, url: r.url });
    if (out.sources.length >= 4) break;
  }
  if (!withImg) return out; // 4.9.25: buscar foto é o que mais demora
  const imgs = await Promise.all(out.sources.slice(0, 3).map((s) => pageImage(s.url as string, fetchFn)));
  const k = imgs.findIndex(Boolean);
  if (k >= 0) {
    out.img = imgs[k] as string;
    out.imgFrom = (out.sources[k] as Source).host;
  }
  if (!out.img) {
    const w = await wikiImage(q, fetchFn);
    if (w) {
      out.img = w.img;
      out.imgFrom = w.src.host;
      if (!out.sources.length) out.sources.push(w.src);
    }
  }
  return out;
}

const ASK_TOOLS = new Set(['estudar_web', 'pesquisar_web', 'memorizar']);
/** A resposta é de uma pergunta de verdade (não de um comando, de um cartão nem de uma sequência)? */
export const isAnswer = (r: {
  simple?: boolean;
  learned?: boolean;
  card?: unknown;
  seq?: unknown[];
  actions?: string[];
  text?: string;
} | null): boolean =>
  !!r &&
  !r.simple &&
  !r.learned &&
  !r.card &&
  !(r.seq && r.seq.length) &&
  (r.actions || []).every((a) => ASK_TOOLS.has(a)) &&
  String(r.text || '').length > 25;

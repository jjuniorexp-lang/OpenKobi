/** Modo simples do features.js (features.js:1118-1240): conta, clima, cotação, tradução, notícias, sorteio… */
import type { Args } from '../context';

export type Intent = [string, Args];

/** `t` já normalizado (`norm`), `raw` o texto como veio. Sem pedido reconhecido, pergunta às integrações. */
export function featuresSimple(
  t: string,
  raw: string,
  intSimple: (t: string, raw: string) => unknown,
): Intent | null {
  const m = (re: RegExp) => t.match(re);
  if (
    m(/^(quanto (e|da|sao)|calcula)\b/) ||
    /^\s*\d[\d\s.,]*\s*(\+|-|\*|\/|x|vezes|mais|menos|dividido)/.test(t)
  )
    return ['calcular', { expressao: raw.replace(/^(quanto (é|e|da|dá|são)|calcula)\s*/i, '') }];
  if (m(/\b(clima|previsao|tempo hoje|vai chover|temperatura)\b/))
    return ['clima', { cidade: (t.match(/em ([a-z ]+)$/) || [])[1] || '' }];
  if (m(/\b(dolar|euro|bitcoin|libra|cotacao)\b/))
    return ['cotacao', { moeda: (t.match(/dolar|euro|bitcoin|libra/) || ['dolar'])[0] }];
  if (m(/^traduz/)) {
    const l = /ingles/.test(t)
      ? 'en'
      : /espanhol/.test(t)
        ? 'es'
        : /frances/.test(t)
          ? 'fr'
          : /italiano/.test(t)
            ? 'it'
            : /alemao/.test(t)
              ? 'de'
              : /japones/.test(t)
                ? 'ja'
                : 'en';
    return [
      'traduzir',
      {
        texto: raw.replace(
          /^tradu\S*\s*(para|pro|pra)?\s*(o\s*)?(ingl[eê]s|espanhol|franc[eê]s|italiano|alem[aã]o|japon[eê]s)?\s*/i,
          '',
        ),
        para: l,
      },
    ];
  }
  {
    // 4.9.25: "resultado do jogo do Flamengo hoje", "quanto ficou o jogo do Grêmio?", "o Palmeiras ganhou?"
    const mm =
      t.match(
        /\b(?:jogo|placar|partida|resultado do jogo)\s+(?:de\s+hoje\s+)?d[oae]s?\s+([a-z0-9 .'-]{3,30}?)(?:\s+(?:hoje|ontem|agora|ai|de hoje|de ontem))*\s*\??$/,
      ) ||
      t.match(
        /^(?:o |a )?([a-z0-9 .'-]{3,25}?)\s+(?:ganhou|perdeu|empatou|venceu|joga hoje|jogou hoje|jogou ontem)\b/,
      );
    if (mm && !/\b(video ?game|jogo da velha|xadrez)\b/.test(t))
      return [
        'placar',
        {
          time: (mm[1] as string).replace(/^(o|a|do|da|de)\s+/, '').trim(),
          quando: /\bontem\b/.test(t) ? 'ontem' : 'hoje',
        },
      ];
  }
  if (m(/\bnoticias?\b/))
    return ['noticias', { tema: (t.match(/(?:sobre|de) (.+)$/) || [])[1] || '' }];
  if (m(/(historico|o que copiei|area de transferencia)/))
    return ['area_de_transferencia', { acao: 'historico' }];
  if (m(/^(anota|anote|salva uma nota)/))
    return [
      'anotar',
      { texto: raw.replace(/^(anota|anote|salva uma nota)( que| ai| aí)?\s*/i, '') },
    ];
  if (m(/minhas (notas|anotacoes)/)) return ['anotar', { listar: true }];
  if (m(/^(procura|acha|encontra) (o |a |um |uma )?arquivo/))
    return [
      'procurar_arquivo',
      {
        nome: t.replace(/^(procura|acha|encontra) (o |a |um |uma )?arquivo( de| chamado)?\s*/, ''),
      },
    ];
  if (m(/ultimo download|o que eu baixei/)) return ['ultimo_download', {}];
  if (m(/cancela (o )?desligamento/)) return ['energia', { acao: 'cancelar' }];
  if (m(/^(gera|gerar|cria) (uma )?senha/))
    return ['gerar_senha', { tamanho: Number((t.match(/(\d+)/) || [])[1]) || 16 }];
  if (m(/(cara ou coroa|joga (uma )?moeda)/)) return ['sorteio', { tipo: 'moeda' }];
  if (m(/(joga|rola) (um )?dado/)) return ['sorteio', { tipo: 'dado' }];
  if (m(/sorteia (um )?numero/)) {
    const n = t.match(/(\d+)\D+(\d+)/);
    return ['sorteio', { tipo: 'numero', min: n ? Number(n[1]) : 1, max: n ? Number(n[2]) : 100 }];
  }
  if (m(/piada/)) return ['diversao', { tipo: 'piada' }];
  if (m(/curiosidade/)) return ['diversao', { tipo: 'curiosidade' }];
  if (m(/^(pedra|papel|tesoura)$/)) return ['jogo', { escolha: t }];
  if (m(/que horas|que dia (e|eh) hoje/)) return ['data_hora', {}];
  const ate = t.match(/quantos dias (faltam )?(pro|para o|pra|ate o|ate) (.+)$/);
  if (ate) return ['data_hora', { ate: ate[3] }];
  if (m(/^(modo foco|foco|pomodoro)/))
    return ['foco', { minutos: Number((t.match(/(\d+)/) || [])[1]) || 25 }];
  // "me lembra de beber água em 20 minutos" = lembrete único (não o lembrete fixo de água)
  if (m(/lembra(r)? de beber agua/) && !/\b(em|daqui|dentro de|as|às)\b/.test(t))
    return [
      'bem_estar',
      { tipo: 'agua', ligar: true, minutos: Number((t.match(/(\d+)/) || [])[1]) || 60 },
    ];
  const cp = t.match(/^copia (o |a |meu |minha )?(.+)$/);
  if (cp) return ['texto_rapido', { nome: cp[2] }];
  const dv = t.match(/toca(r)? (no|na|em) (.+)$/);
  if (dv && !/musica/.test(dv[3] as string)) return ['dispositivos_spotify', { nome: dv[3] }];
  if (m(/(seu|teu) nivel|qual (o )?seu nivel/)) return ['nivel_kobi', {}];
  return intSimple(t, raw) as Intent | null;
}

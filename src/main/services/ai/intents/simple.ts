/**
 * Comandos rápidos sem IA (ai.js:1908-2357): entende pelo texto (já sem acentos) pedidos como "toca AC/DC",
 * "timer de 5 minutos", "me lembra de X às 15h", "abre o YouTube no monitor 2" e devolve `[ferramenta, args]`.
 * `null` = deixa para a IA.
 */
import type { State } from '../../../../shared/types/state';
import { numWords } from '../../../../shared/util/num-words';
import { norm } from '../../../../shared/util/text';
import { parseWhen } from '../../../../shared/util/time';
import type { AiCtx } from '../context';
import { learnedFind, MON_RE, monitorOf } from '../tools/apps';
import { rtPhrases } from '../tools/routines';
import type { Intent } from './features';

export interface SimpleDeps {
  getState: () => State;
  /** `features.simple(t, raw)`. */
  featuresSimple: (t: string, raw: string) => Intent | null;
}

/** 4.9.22: horários falados que saem do texto ("18h", "18hs", "18 horas", "às 6 da tarde", "18:30"). */
const TIME_STRIP = [
  /\b(as|às|a|á) \d{1,2}(:\d{2}| e \d{1,2}| ?(hs|hrs|horas?|h\d{0,2})\b)?( da (manha|tarde|noite))?/,
  /\b\d{1,2}(:\d{2}| ?(hs|hrs|horas?|h\d{0,2})\b)( da (manha|tarde|noite))?/,
];

export function simpleIntent(d: SimpleDeps, text: unknown): Intent | null {
  const t = norm(text);
  // versão com acentos e mesmo tamanho: usada para devolver o texto original (ex.: "comprar pão")
  const tl = String(text || '')
    .normalize('NFC')
    .toLowerCase()
    .trim();
  const same = tl.length === t.length;
  const keep = (...res: RegExp[]): string => {
    let masked = t;
    for (const re of res) masked = masked.replace(re, (m) => '\0'.repeat(m.length));
    const src = same ? tl : t;
    return [...src]
      .filter((_c, i) => masked[i] !== '\0')
      .join('')
      .replace(/\s+/g, ' ')
      .trim();
  };
  const num = (re: RegExp): number | null => {
    const m = t.match(re);
    return m ? Number(m[1]) : null;
  };
  const origText = (): string =>
    String(text || '')
      .normalize('NFC')
      .trim();
  {
    const m = t.match(
      /^(?:(?:kobi|faca|faz|por favor|pfv|agora),? )*(?:gera|gere|gerar|cria|crie|criar|desenha|desenhe|faz|faca|fazer) (?:uma |um )?(?:imagem|arte|desenho|foto|ilustracao|logo)(?: no (?:gpt|chatgpt))? (?:de |do |da |com |sobre )?(.+)/,
    );
    if (m && (m[1] as string).length > 2)
      return [
        'gerar_imagem',
        { descricao: same ? tl.slice(tl.length - (m[1] as string).length) : m[1] },
      ];
  }
  {
    const m = t.match(
      /^(?:(?:kobi|ei kobi),? )?(?:lembra que|lembre que|lembre-se que|lembra se que|guarda que|guarde que|memoriza que|memorize que|grava que|anota na memoria que|guarda na memoria que|nao esquece que|nao esqueca que) (.+)/,
    );
    if (m && (m[1] as string).length > 2) {
      const orig = origText();
      const src = orig.length === t.length ? orig : same ? tl : t;
      return ['memorizar', { fato: src.slice(t.length - (m[1] as string).length) }];
    }
  }
  {
    const m = t.match(
      /^(?:(?:kobi|ei kobi),? )?(?:esquece|esqueca|apaga da memoria|tira da memoria) (?:que |de |do |da )?(.+)/,
    );
    if (m && (m[1] as string).length > 2) return ['esquecer', { texto: m[1] }];
  }
  if (/^(?:(?:kobi|ei kobi),? )?o que (?:voce|vc) (?:sabe|lembra) (?:sobre|de) mim/.test(t))
    return ['minhas_memorias', {}];
  {
    const m = t.match(
      /^(?:(?:kobi|faca|por favor|pfv|agora),? )*(?:cria|crie|criar|faz|faca) (?:uma )?pasta (?:com (?:o )?nome |chamada |de nome |nomeada )?(.+?)(?: (?:na|no|nos|nas|em) (area de trabalho|desktop|documentos|downloads))?$/,
    );
    if (m && m[1]) {
      const orig = origText();
      const src = orig.length === t.length ? orig : same ? tl : t;
      const nm = src.slice(t.indexOf(m[1]), t.indexOf(m[1]) + m[1].length);
      return ['criar_pasta', { nome: nm, onde: (m[2] || 'area de trabalho').replace(/ /g, '_') }];
    }
  }
  // 4.9.21: criar/editar/apagar rotinas por voz (o texto original guarda acentos e maiúsculas do que vai ser falado)
  {
    const lo = String(text || '')
      .normalize('NFC')
      .trim()
      .replace(/^(?:ei\s+)?kobi[,!.]?\s*/i, '');
    let m = lo.match(
      /^(?:cri[ae]r?|faz(?:er)?|fa[cç]a|monta|monte)\s+(?:uma\s+)?(?:nova\s+)?rotina\s+(?:chamada\s+|com o nome\s+|de nome\s+)?["“]?(.+?)["”]?\s*(?::|\s+que\s+|\s+pra\s+|\s+para\s+|\s+onde\s+)\s*(.+)$/i,
    );
    if (m) return ['criar_rotina', { nome: String(m[1]).trim(), passos: m[2] }];
    m = lo.match(
      /^(?:adicion[ae]r?|acrescent[ae]r?|coloc[ae]r?|inclu[ia]r?)\s+(?:na|a|à)\s+rotina\s+["“]?(.+?)["”]?\s*(?::|\s+que\s+|\s+o passo\s+)\s*(.+)$/i,
    );
    if (m) return ['adicionar_na_rotina', { nome: String(m[1]).trim(), passos: m[2] }];
    m = lo.match(
      /^(?:apag[ae]r?|exclu[ia]r?|remov[ae]r?|delet[ae]r?)\s+(?:a\s+)?rotina\s+["“]?(.+?)["”]?$/i,
    );
    if (m) return ['apagar_rotina', { nome: String(m[1]).trim() }];
    if (
      /^(?:quais (?:s[aã]o )?(?:as )?minhas rotinas|list[ae]r? (?:as )?(?:minhas )?rotinas)/i.test(
        lo,
      )
    )
      return ['listar_rotinas', {}];
    // "no navegador, baixa o Spotify" / "no chrome pesquisa…": vai direto para a extensão
    m = lo.match(
      /^(?:no|pelo|usa o|usando o)\s+(?:navegador|chrome|google chrome)[,:]?\s+(.{4,})$/i,
    );
    if (m) return ['navegador', { tarefa: String(m[1]).trim() }];
  }
  const S = d.getState();
  // rotina só pela frase dela (2+ palavras), pelo nome exato ou "rotina/modo X" — "pausa a música" NÃO é a rotina Pausa
  // 4.9.22: "Jarvis" chega escrito de vários jeitos pelo reconhecimento de voz; "boa tarde/noite, Jarvis" também chama a rotina
  const tj = t
    .replace(
      /\b(d?ja[rh]? ?v[aei]s|jarbas|jarvis+|jarves|charvis|jatos|jatus|javis|jarvi|djavis|jarvs|chaves)\b/g,
      'jarvis',
    )
    .replace(/\b(boa tarde|boa noite|bom dia) jarvis\b/g, 'bom dia jarvis');
  // voz J.A.R.V.I.S escolhida: "bom dia" / "boa tarde" / "boa noite" (sozinho ou com qualquer nome) já é a rotina dele
  {
    const jr =
      S.settings.voice &&
      S.settings.voice.premium &&
      (S.routines || []).find((r) => r.id === 'jarvis-bomdia' || rtPhrases(r).includes('bom dia jarvis'));
    if (jr && /^(ei |oi |e ai )?(bom dia|boa tarde|boa noite)\b/.test(tj) && tj.split(' ').length <= 5)
      return ['rotina', { nome: jr.name }];
  }
  // cada frase de cada rotina conta separado (o campo aceita várias, por vírgula); a mais longa ganha
  const pairs: { r: (typeof S.routines)[number]; ph: string }[] = [];
  for (const r of S.routines || []) {
    const L = rtPhrases(r);
    if (!L.length) pairs.push({ r, ph: '' });
    for (const ph of L) pairs.push({ r, ph });
  }
  const hit = pairs
    .sort((a, b) => b.ph.length - a.ph.length)
    .find(({ r, ph }) => {
      const nm = norm(r.name);
      return (
        (ph && ph.split(' ').length >= 2 && tj.includes(ph)) ||
        (tj === nm && nm.split(' ').length >= 2) ||
        (tj === ph && ph.split(' ').length >= 2) ||
        tj.includes('rotina ' + nm) ||
        (nm.startsWith('modo ') ? tj.includes(nm) : tj.includes('modo ' + nm))
      );
    });
  const rt = hit && hit.r;
  if (rt) return ['rotina', { nome: rt.name }];
  const fx = d.featuresSimple(t, String(text || '').trim());
  if (fx) return fx;
  if (/^(pausa|pausar|para a musica|parar a musica)/.test(t) || /pausa(r)? a musica/.test(t))
    return ['musica', { acao: 'pausar' }];
  // só quando a frase é mesmo um comando de música ("passagem", "volta pra casa" não contam)
  const lead = '^(?:(?:open ?kobi|ei open ?kobi|kobi|ei kobi|por favor|pfv|agora|ai|ae|ah),? )*';
  const tail = '(?: (?:ai|ae|por favor|pfv|open ?kobi|kobi|pra mim))*$';
  if (
    new RegExp(
      lead +
        '(?:(?:pula|pular|passa|passar|avanca|avancar|troca|trocar)(?: (?:a|essa|esta|pra|para a))?(?: (?:musica|faixa|som|proxima))?|(?:a )?proxima(?: musica| faixa)?|outra musica)' +
        tail,
    ).test(t) ||
    /\b(?:pula|pular|passa|passar|avanca|troca|trocar) (?:a |essa |esta )?(?:musica|faixa)\b/.test(
      t,
    ) ||
    /\bproxima musica\b/.test(t)
  )
    return ['musica', { acao: 'proxima' }];
  if (
    new RegExp(
      lead + '(?:volta|voltar)(?: (?:a|essa|pra|para a))?(?: (?:musica|faixa|anterior))?' + tail,
    ).test(t) ||
    /\b(?:volta|voltar) (?:a |pra |para a )?(?:musica|faixa) anterior\b/.test(t) ||
    /\bmusica anterior\b/.test(t)
  )
    return ['musica', { acao: 'anterior' }];
  // volume: muitas formas de pedir ("aumenta aí o som", "mais alto", "abaixa a música", "volume pra 40")
  {
    const vUp =
      /\b(aumenta|aumentar|aumente|sobe|subir|suba|levanta|levantar|mais alto|mais volume)\b/.test(
        t,
      );
    const vDown =
      /\b(abaixa|abaixar|abaixe|diminui|diminuir|diminua|baixa|baixar|baixe|reduz|reduza|reduzir|mais baixo|muito alto)\b/.test(
        t,
      );
    const vWord = /\b(volume|som|audio|alto|baixo)\b/.test(t);
    const brilho = /\b(brilho|tela|luz)\b/.test(t);
    if (!brilho) {
      if (/\b(volume|som)\b.*\b(maximo|no talo|todo|cem por cento|100)\b|\bvolume maximo\b/.test(t))
        return ['volume', { porcentagem: 100 }];
      if (/\b(muta|mutar|mute|silencia|silenciar|tira o som|sem som|desmuta|desmutar)\b/.test(t))
        return ['volume', { mutar: true }];
      const n1 = num(/\b(?:volume|som)\b\D{0,14}?(\d{1,3})\b/);
      const n2 = vUp || vDown ? num(/\b(?:pra|para|em|no|ate)\s+(\d{1,3})\b/) : null;
      const pv = n1 != null ? n1 : vWord ? n2 : null;
      if (pv != null && pv <= 100) return ['volume', { porcentagem: pv }];
      const amt = /\b(bastante|muito|bem mais|um monte|demais)\b/.test(t)
        ? 25
        : /\b(pouco|pouquinho|tiquinho|tico)\b/.test(t)
          ? 5
          : 0;
      if (
        vUp &&
        (vWord ||
          /\bmusica\b/.test(t) ||
          /^(aumenta|sobe)( ai| ae| mais| um pouco| um pouquinho| ai um pouco)*$/.test(t))
      )
        return ['volume', { mudar: 'mais', quanto: amt }];
      if (
        vDown &&
        (vWord ||
          /\bmusica\b/.test(t) ||
          /^(abaixa|diminui|baixa)( ai| ae| mais| um pouco| um pouquinho| ai um pouco)*$/.test(t))
      )
        return ['volume', { mudar: 'menos', quanto: amt }];
    }
  }
  // YouTube: abre e já toca o vídeo (não fica só na busca)
  const mon = monitorOf(t);
  if (
    mon &&
    (/\b(youtube|you tube|iutube|video|videos|clipe)\b/.test(t) || /^(abre|abra|abrir)\b/.test(t))
  ) {
    const r = simpleIntent(
      d,
      String(text).replace(new RegExp(MON_RE.source, 'i'), '').replace(/\s+/g, ' ').trim() ||
        'abre o youtube',
    );
    if (r && (r[0] === 'youtube' || r[0] === 'abrir')) {
      r[1]['monitor'] = mon;
      return r;
    }
  }
  // 4.9.21: "abre o YouTube Music" é o app de música, não uma busca por "music" no YouTube (abria vídeos aleatórios)
  if (
    /\b(youtube|you tube|iutube) (music|musica|music)\b/.test(t) &&
    /^((kobi|ei kobi),? )?(abre|abra|abrir|entra|entrar|acessa|acessar|vai|va)\b/.test(t) &&
    !/\b(toca|tocar|coloca|bota)\b/.test(t)
  )
    return ['abrir', { app: 'youtube music' }];
  if (
    /\b(youtube|you tube|iutube)\b/.test(t) ||
    (/\b(video|videos|clipe)\b/.test(t) &&
      /^((kobi|ei kobi),? )?(abre|abra|abrir|coloca|coloque|bota|poe|toca|toque|tocar|passa|mostra|me mostra|quero ver|quero assistir|assistir|assiste|ve|ver|pesquisa|pesquise|procura|busca)\b/.test(
        t,
      ))
  ) {
    const pesquisar =
      /^((kobi|ei kobi),? )?(pesquisa|pesquise|procura|procure|busca|buscar)\b/.test(t) &&
      !/\b(coloca|toca|abre|assistir)\b/.test(t);
    const q = keep(
      /^((kobi|ei kobi),? )?(abre|abra|abrir|coloca|coloque|bota|poe|toca|toque|tocar|passa|mostra|me mostra|quero ver|quero assistir|assistir|assiste|ve|ver|pesquisa|pesquise|procura|procure|busca|buscar)( (ai|ae|pra mim|para mim))?( (um|uma|o|a|os|as))?( (video|videos|clipe))?( (de|do|da|dos|das|sobre|com))?\s*/,
      /\s*\b(n[oa]|pelo|do|da|o)\s+(youtube|you tube|iutube)\b/,
      /\b(youtube|you tube|iutube)\b/,
      /\b(pra|para) mim\b/,
      /\b(por favor|pfv)\b/,
    )
      .replace(/[.,!?;:]+/g, ' ')
      .replace(
        /^\s*(e\s+|e depois\s+|e ai\s+|e aí\s+)?(toca|toque|tocar|coloca|coloque|bota|poe|põe|passa|mostra|abre|abra)(\s+(ai|aí|ae))?(\s+(um|uma|o|a))?(\s+(v[ií]deo|clipe))?(\s+(de|do|da|dos|das|sobre))?\s+/i,
        '',
      )
      .replace(/^(o|a|um|uma)\s+/i, '')
      .replace(/^(video|clipe)\s+(de|do|da|sobre)?\s*/i, '')
      .replace(/\s+(ai|aí|ae)$/i, '')
      .replace(/\s+/g, ' ')
      .trim();
    const qq = q
      .replace(
        /(^|\s)(a[ií]|ae|pra mim|para mim|por favor|pfv|agora|rapidinho|kobi|l[aá]|ent[aã]o|vai|ok)(?=\s|$)/gi,
        ' ',
      )
      .replace(/\s+/g, ' ')
      .trim();
    // "preciso que você abra o YouTube pra mim": sobrou só o jeito de pedir → é só abrir o YouTube
    const soPedido = qq
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .split(' ')
      .filter(Boolean)
      .every((w) =>
        /^(eu|preciso|precisava|quero|queria|gostaria|pode|poderia|podes|consegue|que|de|voce|vc|tu|me|abra|abre|abrir|abrisse|entra|entrar|entre|acessa|acessar|acesse|no|na|o|a|ei|oi|kobi|favor|por|so|ai|la)$/.test(
          w,
        ),
      );
    if ((!/^(no|o|a)?\s*$/.test(qq) && !soPedido) || pesquisar)
      return ['youtube', { busca: qq, pesquisar }];
    return ['abrir', { app: 'youtube' }];
  }
  {
    const m = String(text || '')
      .trim()
      .match(
        /(?:toda vez que|sempre que|quando) (?:eu )?(?:pedir|falar|disser|mandar tocar|pedir pra tocar|pedir para tocar)(?: por| pra tocar| para tocar| o| a)? (.+?),? (?:e|é|eh|seria|significa|quer dizer|toca|coloca|é pra tocar|e pra tocar)(?: o| a)? (.+?)(?:[,.!]? *(?:salva|anota|grava|lembra|guarda)(?: (?:a[ií]|isso|pra mim))*)?[.!]*$/i,
      );
    if (m && norm(m[2]).length > 2 && norm(m[2]) !== norm(m[1]))
      return [
        'apelido_musica',
        { apelido: (m[1] as string).trim(), nome: (m[2] as string).trim() },
      ];
  }
  if (/^toma (uma |um |a |o )?musica\b/.test(t)) return ['musica', { acao: 'tocar' }]; // erro comum do reconhecimento de voz
  if (
    /^(toca|tocar|coloca|bota|play|solta)\b/.test(t) &&
    !/\b(timer|taimer|temporizador|cronometro|alarme|despertador|lembrete|tarefa|pasta|volume|brilho)\b/.test(
      t,
    )
  ) {
    let q = keep(
      /^(toca|tocar|coloca|bota|play|solta)( (ai|ae)\b)?( (uma|um|a|o)\b)?( musica\b)?( (do|da|de)\b)?\s*/,
    );
    // tira palavras que não são o nome da música ("aí", "no Spotify", "pra mim"…)
    q = q
      .replace(/[.,!?;:]+/g, ' ')
      .replace(/\b(n[oa]s? |pelo |pela |do |de )?spotify\b/gi, ' ')
      .replace(/\b(pra|para) (mim|nois|nos|a gente)\b/gi, ' ')
      .replace(/(^|\s)(por favor|pfv|agora|aí|ai|ae|kobi)(?=\s|$)/gi, ' ')
      .replace(/(^|\s)(aí|ai|ae)(?=\s|$)/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (
      !q ||
      /^(uma |alguma |a )?(musica|música|som|algo|alguma coisa|coisa boa|musica boa|música boa)$/i.test(
        q,
      )
    )
      return ['musica', { acao: 'tocar' }];
    return ['musica', { acao: 'buscar', busca: q }];
  }
  // números por extenso ("dois minutos", "vinte e cinco", "meia hora")
  const tn = numWords(t);
  const nm = (re: RegExp): number | null => {
    const m = tn.match(re);
    return m ? Number(m[1]) : null;
  };
  let mins = nm(/(\d+(?:\.\d+)?)\s*(?:minutos?|min)\b/);
  const hrs = nm(/(\d+(?:\.\d+)?)\s*horas?\b/);
  if (hrs != null) mins = (mins || 0) + hrs * 60 + (/horas? e meia/.test(tn) ? 30 : 0);
  if (/\bmeia hora\b/.test(tn)) mins = (mins || 0) + 30;
  const secs = nm(/(\d+)\s*segundos?\b/);
  if (secs != null) mins = (mins || 0) + secs / 60;
  // cancelar/parar timer
  if (
    /\b(cancela|cancelar|cancele|para|parar|pare|apaga|apagar|apague|remove|remover|tira|desliga|desligar|exclui|excluir|zera)\b.*\b(timer|timers|temporizador|cronometro|alarme)\b/.test(
      t,
    )
  )
    return ['cancelar_timer', { todos: /\b(todos|tudo|os timers)\b/.test(t) }];
  const timerWord =
    /\b(timer|temporizador|cronometro)\b/.test(t) ||
    (/\b(taimer|tymer|pimer|time|timee|taime|timi)\b/.test(t) && mins);
  if (timerWord) {
    const m = t.match(/(?:para|pra|de nome) (?!\d)(.+)$/);
    const nome = m ? (same ? tl.slice(t.length - (m[1] as string).length) : (m[1] as string)) : '';
    return /cronometro/.test(t) && !mins
      ? ['criar_timer', { cronometro: true }]
      : ['criar_timer', { nome: nome.replace(/^(a|o) /, ''), minutos: mins || 5 }];
  }
  if (
    /\b(mostra|mostrar|mostre|ver|abre|abrir|quais sao|quais os|lista|listar|me mostra)\b.*\b(lembretes?|tarefas?|timers?|habitos?)\b/.test(
      t,
    ) &&
    !/\b(cria|criar|adiciona|novo|nova)\b/.test(t)
  ) {
    const w = (t.match(/\b(lembretes?|tarefas?|timers?|habitos?)\b/) as RegExpMatchArray)[1];
    return ['mostrar', { o_que: w }];
  }
  if (/(me lembra|me lembre|me lembrar|lembrete|lembra de|lembrar de|me avisa|me avise)/.test(t)) {
    const rel =
      /\b(daqui|dentro de|em \d+(\.\d+)? ?(minutos?|min|horas?|h|segundos?)\b|em meia hora)/.test(
        tn,
      );
    const when = rel ? null : parseWhen(tn);
    const txt = keep(
      /^.*?(me lembrar|me lembra|me lembre|lembrete|lembra|lembrar|me avisa|me avise)( de| que| pra| para| pro)?/,
      /(em|daqui a|daqui|dentro de) \d+\s*(minutos?|min|horas?)/,
      /\b(em|daqui a|daqui|dentro de) (uns |umas )?[a-z]+( e [a-z]+)?( e meia)? ?(minutos?|min|horas?|segundos?)\b/,
      /\b(em|daqui a|daqui) meia hora\b/,
      /\b(hoje|amanha|amanhã)\b/,
      ...TIME_STRIP,
    )
      .replace(/[.,!?;:]+/g, ' ')
      .replace(/\s+/g, ' ')
      .replace(/\s+(as|às|em|daqui)$/i, '')
      .replace(/^(de|que|pra|para)\s+/i, '')
      .trim();
    if (when) return ['criar_lembrete', { texto: txt || 'Lembrete', quando: when }];
    if (rel && mins) return ['criar_lembrete', { texto: txt || 'Lembrete', minutos: mins }];
    return null; // sem horário: deixa a IA perguntar/entender
  }
  // 4.9.22: "coloca uma tarefa para as 18 horas ir no mercado" → tarefa "ir no mercado" às 18:00
  if (
    /^(cria|crie|criar|adiciona|adicione|anota|anote|coloca|coloque|bota|bote|poe|marca|marque|faz|faca|nova)( ai| ae)?( uma| a)?( nova)? tarefa\b/.test(
      t,
    )
  ) {
    const when = parseWhen(tn);
    const txt = keep(/^.*?\btarefa\b( de| para| pra| que)?/, ...TIME_STRIP)
      .replace(/[.,!?;:]+/g, ' ')
      .replace(/\s+/g, ' ')
      .replace(/^((de|que|pra|para|as|às|hoje|amanha|amanhã)\s+)+/i, '')
      .replace(/(\s+(as|às|para|pra|de|hoje))+$/i, '')
      .trim();
    if (!txt) return null;
    return ['criar_tarefa', when ? { texto: txt, quando: when } : { texto: txt }];
  }
  // "abre o Spotify e toca uma música" = já toca (abre sozinho se estiver fechado)
  {
    const ix = t.search(/\b(toca|tocar|coloca|bota|play|solta)\b/);
    if (/^(abre|abrir|abra)\b/.test(t) && ix > 0) {
      const orig = origText();
      return simpleIntent(d, orig.length === t.length ? orig.slice(ix) : t.slice(ix));
    }
  }
  // atalhos que ele ensinou ("abre o painel da TV")
  {
    const rest = t.replace(
      /^((kobi|ei kobi),? )?(abre|abra|abrir|liga|ligar|entra no|entra na|entra em|vai no|vai na|acessa|acessar|inicia|iniciar)( ai| ae)?( o| a| os| as| meu| minha)?\s*/,
      '',
    );
    const L = learnedFind({ getState: d.getState } as AiCtx, rest);
    if (L && (rest !== t || norm(L.name) === t)) return ['abrir', { app: L.name }];
  }
  // verificar / limpar o PC
  if (
    /\b(limpa|limpar|limpe|apaga|apagar|apague|exclui|excluir|deleta|deletar)\b.*\b(temporarios?|temp|lixo do pc|arquivos inuteis|cache)\b/.test(
      t,
    )
  )
    return ['limpar_pc', {}];
  if (
    /\b(verific\w*|analis\w*|escane\w*|scane\w*|chec\w*|olha|olhar|olhada|ve|ver|otimiz\w*|aceler\w*|limpa|limpar|limpada|deixa|deixar|da uma geral)\b.*\b(pc|computador|maquina|notebook)\b|\b(pc|computador|maquina|notebook)\b.*\b(lento|travando|travad[oa]|travou|pesado|devagar|lerdo|engasgando)\b|o que (esta|ta) (travando|deixando .* lento)/.test(
      t,
    ) &&
    !/\b(bloque|deslig|reinici)/.test(t)
  )
    return ['verificar_pc', {}];
  if (/^(abre|abrir|abra)\b/.test(t))
    return [
      'abrir',
      {
        app: t
          .replace(/[.,!?;:]+/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
          .replace(/^(abre|abrir|abra)( ai| ae)?( o| a| os| as)?\s*/, '')
          .replace(/\s+(pra|para) (mim|nos|nois|a gente)\b/g, '')
          .replace(/\s+(por favor|pfv|ai|ae|agora)$/g, '')
          .replace(/\s+(no|na) (pc|computador)$/g, '')
          .trim(),
      },
    ];
  if (/(como|status).*(pc|computador)|uso de (cpu|memoria)/.test(t)) return ['status_pc', {}];
  if (/organiza.*(area de trabalho|desktop)/.test(t))
    return ['organizar_area_de_trabalho', { confirmar: false }];
  if (/(bebi|tomei).*agua/.test(t)) return ['habito', { nome: 'agua' }];
  if (/(resumo|como (esta|ta) meu dia)/.test(t)) return ['resumo_do_dia', {}];
  if (/(bloqueia|bloquear) (o )?(pc|computador)/.test(t))
    return ['controle_pc', { acao: 'bloquear' }];
  if (/^(pesquisa|pesquise|procura|busca na internet)/.test(t))
    return [
      'pesquisar_web',
      {
        consulta: t.replace(/^(pesquisa|pesquise|procura|busca na internet)( sobre| por)?\s*/, ''),
      },
    ];
  if (
    /^(faz|faca|cria|crie|programa|organiza)\b.*(no pc|no computador|codigo|script|pasta|arquivo)/.test(
      t,
    )
  )
    return ['fazer_no_pc', { pedido: text }];
  if (
    /minhas tarefas|o que tenho (pra|para) fazer|tenho (alguma |algumas )?tarefas?|tarefas? pendentes?|quais (sao )?(as )?(minhas )?tarefas/.test(
      t,
    )
  )
    return ['mostrar', { o_que: 'tarefas' }];
  return null;
}

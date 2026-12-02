/**
 * "Bom dia, J.A.R.V.I.S" (4.9.22, ai.js:2011-2308): a apresentação do dia em partes. Cada parte é uma fala (até 200
 * caracteres) mais um cartão no topo da tela; o entalho toca em sequência (`seq:*`, T19.13/T19.15). Os passos da rotina
 * que vêm depois do `briefing` rodam no fim (`runAfterSeq`), junto com a subida da música.
 */
import { OTHER } from '../../../../shared/endpoints';
import { hm, norm } from '../../../../shared/util/text';
import { jvOn } from '../../premium/frases';
import type { ToolEnv } from './env';

export interface Seg {
  text: string;
  card: Record<string, unknown> | null;
  final?: boolean;
  vol?: { mTalk: number; pcTalk: number; mEnd: number; pcEnd: number };
  voice?: string;
  /** T20.16: a parte já foi falada na hora (`said`) ou tem o áudio pronto (`clip`). */
  said?: boolean;
  clip?: Uint8Array;
}
type Step = Record<string, unknown> & { t: string };
type Rt = { name: string; steps?: unknown[] } & Record<string, unknown>;

/** O que no original eram `seqNow`, `seqAfter`, `lastAskText` e `lastAskAt` (variáveis do módulo). */
export interface SeqState {
  now: Seg[] | null;
  after: { steps: Step[]; r: Rt } | null;
  lastAskText: string;
  lastAskAt: number;
  /** Saudação já falada na hora pelo chat (a apresentação não repete). */
  pre?: { t: string; at: number } | null;
}
export const newSeq = (): SeqState => ({ now: null, after: null, lastAskText: '', lastAskAt: 0 });
export const seqOf = (x: ToolEnv): SeqState => (x.seq ??= newSeq());

const pick = <T>(L: T[]): T => L[Math.floor(Math.random() * L.length)] as T;

export const JV_BOMDIA = [
  'Bom dia, senhor. Todos os sistemas operacionais, e a trilha sonora já está no ar.',
  'Bom dia, senhor. Espero que tenha descansado. O mundo não esperou por nós, então vamos ao relatório.',
  'Bom dia, senhor. Café recomendado, sistemas aquecidos. Aqui está o seu dia.',
  'Bom dia, senhor. Bem-vindo de volta. Preparei um resumo rápido antes de começarmos.',
];
export const JV_FIM = [
  'Isso é tudo, senhor. Tente não salvar o mundo antes do café.',
  'Relatório concluído. O senhor agora está oficialmente mais informado que a maioria. Não se acostume.',
  'Fim do briefing. Eu faria um resumo do resumo, mas imagino que o senhor queira a música de volta.',
  'Concluído, senhor. Sugiro começar o dia antes que ele comece sem o senhor.',
  'Pronto, senhor. Prometo não contar a ninguém que o senhor precisou de um assistente para saber o dia de hoje.',
];
const JV_FIM_APPS = [
  'Já estou abrindo seus apps de trabalho, senhor. E como sei que o senhor prefere ouvir música a me ouvir, aqui está ela.',
  'Preparando sua estação de trabalho, senhor. E já que minha voz claramente não compete com a sua playlist, aqui está a sua preferida.',
  'Seus programas já estão subindo, senhor. Enquanto isso, deixo a música falar por mim. Ela é mais popular.',
  'Abrindo tudo o que o senhor vai fingir que usa hoje. E a música, que o senhor prefere a mim, já está de volta.',
];
const JV_FIM_RESTO = [
  'Já estou cuidando do resto da rotina, senhor. E como sei que o senhor prefere ouvir música a me ouvir, aqui está ela.',
  'Deixando o resto pronto, senhor. Enquanto isso, a música assume. Ela é mais popular que eu.',
];

/** Saudação pelo relógio; se a pessoa disse a saudação errada ("bom dia" às 12:54), ele corrige com sarcasmo. */
export function jvGreeting(now: Date, seq: SeqState): string {
  const h = now.getHours();
  const real = h >= 5 && h < 12 ? 'dia' : h >= 12 && h < 18 ? 'tarde' : 'noite';
  const hora = hm(now);
  const t = Date.now() - seq.lastAskAt < 90000 ? norm(seq.lastAskText) : '';
  const said = /\bbom dia\b/.test(t)
    ? 'dia'
    : /\bboa tarde\b/.test(t)
      ? 'tarde'
      : /\bboa noite\b/.test(t)
        ? 'noite'
        : real;
  const fix: Record<string, string[]> = {
    'dia>tarde': [
      `Boa tarde, senhor. São ${hora}. O bom dia ficou lá atrás, mas admiro o otimismo.`,
      `Boa tarde, senhor. Bom dia? Já passou do meio-dia. Vou fingir que não ouvi.`,
    ],
    'dia>noite': [
      `Boa noite, senhor. Bom dia? São ${hora}. Vou supor que foi um cochilo épico.`,
      `Boa noite, senhor. O sol já foi dormir, mas o senhor claramente não recebeu o aviso.`,
    ],
    'tarde>dia': [
      `Bom dia, senhor. Ainda são ${hora}. Não apresse o dia, ele já é longo o bastante.`,
      `Bom dia, senhor. Boa tarde ainda não, mas aprecio a pressa.`,
    ],
    'tarde>noite': [
      `Boa noite, senhor. A tarde se despediu faz tempo. O tempo voa quando se é ocupado.`,
      `Boa noite, senhor. São ${hora}. A tarde mandou lembranças.`,
    ],
    'noite>dia': [
      `Bom dia, senhor. Boa noite? O sol discorda, são ${hora}.`,
      `Bom dia, senhor. Ainda não é hora de dormir, por mais tentador que pareça.`,
    ],
    'noite>tarde': [
      `Boa tarde, senhor. Ainda não anoiteceu, mas entendo a vontade de encerrar o dia.`,
      `Boa tarde, senhor. São ${hora}. A noite pode esperar um pouco.`,
    ],
  };
  const f = fix[said + '>' + real];
  if (f) return pick(f) + ' Vamos ao relatório.';
  if (real === 'dia') return pick(JV_BOMDIA);
  return real === 'tarde'
    ? pick([
        'Boa tarde, senhor. Todos os sistemas operacionais. Aqui está o seu resumo.',
        'Boa tarde, senhor. Metade do dia já foi, vamos garantir que a outra metade valha a pena.',
      ])
    : pick([
        'Boa noite, senhor. Sistemas operacionais. Um resumo rápido antes de encerrarmos.',
        'Boa noite, senhor. Trabalhando até tarde de novo? Aqui está o seu resumo.',
      ]);
}

/** Fala final: com passos depois da apresentação, junta "já estou abrindo" + a música. */
export function jvFinal(after: Step[] | undefined): string {
  const L = after || [];
  if (!L.length) return 'Agora vamos trabalhar, senhor. Ouvindo a sua preferida.';
  const A = L.some((s) => s.t === 'open' || s.t === 'window' || s.t === 'vpn')
    ? JV_FIM_APPS
    : JV_FIM_RESTO;
  return A[Math.floor(Math.random() * A.length)] as string;
}

/** Cada parte com no máximo 200 caracteres (o mesmo texto que a voz premium recebe: sai do cache). */
const cap = (t: unknown): string => {
  const s = String(t || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (s.length <= 200) return s;
  const c = s.slice(0, 198);
  return c.slice(0, Math.max(c.lastIndexOf(' '), 150)).replace(/[,;:\s]+$/, '') + '.';
};

type Card = Record<string, unknown>;

export async function briefing(x: ToolEnv, st: Step, after: Step[]): Promise<Seg[]> {
  const C = x.C();
  const S = C.getState();
  const seq = seqOf(x);
  const now = new Date();
  const comTempo = <T>(p: Promise<T>, ms: number): Promise<T | ''> =>
    Promise.race([
      Promise.resolve(p).catch(() => '' as const),
      new Promise<''>((ok) => setTimeout(() => ok(''), ms)),
    ]);
  const take = (): Card | null => (x.features.takeCard ? (x.features.takeCard() as Card | null) : null);
  const segs: Seg[] = [];
  if (seq.pre && Date.now() - seq.pre.at < 60000) {
    segs.push({ text: seq.pre.t, card: { type: 'time' }, said: true });
    seq.pre = null;
  } else segs.push({ text: jvGreeting(now, seq), card: { type: 'time' } });
  // busca tempo e notícias ao mesmo tempo (a música já está tocando enquanto isso)
  take();
  // o radar do mapa começa a ser buscado junto com o clima
  const radarP = (async (): Promise<string> => {
    try {
      const rj = (await (
        await x.fetchFn(OTHER.rainviewer, { signal: AbortSignal.timeout(3000) })
      ).json()) as { host?: string; radar?: { past?: { path: string }[] } };
      const last = rj && rj.radar && (rj.radar.past || []).slice(-1)[0];
      return last && rj.host ? `${rj.host}${last.path}/256/{z}/{x}/{y}/2/1_1.png` : '';
    } catch {
      return ''; // mapa sem radar
    }
  })();
  const wP = comTempo(
    Promise.resolve(x.features.run('clima', {})).then((t) => ({ t, c: take() })),
    6000,
  );
  const wx = await wP;
  const nP = comTempo(
    Promise.resolve(x.features.run('noticias', { tema: st['tema'] || '' })).then((t) => ({
      t,
      c: take(),
    })),
    8000,
  );
  const wc = wx && wx.c && wx.c['type'] === 'weather' ? wx.c : null;
  // mapa da região (escuro) com o radar de chuva por cima, num zoom rápido até a cidade, antes do cartão do tempo
  const city = (S.settings as unknown as { city?: { lat?: unknown; lon?: unknown } }).city;
  if (wc && city && Number.isFinite(Number(city.lat)) && Number.isFinite(Number(city.lon))) {
    const radar = await radarP;
    const map = { lat: Number(city.lat), lon: Number(city.lon), z: 7, radar };
    segs.push({
      text: `Escaneando o clima em ${String(wc['city'])}.`,
      card: {
        type: 'wxmap',
        ...map,
        city: wc['city'],
        temp: wc['temp'],
        rain: wc['rain'],
        code: wc['code'],
      },
    });
    wc['map'] = map; // o cartão do tempo usa o mesmo mapa de fundo: a troca fica contínua
  }
  if (wc) {
    const rain = Number(wc['rain']);
    segs.push({
      text: `Em ${String(wc['city'])}, agora fazem ${String(wc['temp'])} graus, ${String(wc['desc'])}. Hoje a mínima é de ${String(wc['min'])} e a máxima de ${String(wc['max'])} graus, com ${String(wc['rain'])} por cento de chance de chuva.${rain >= 60 ? ' Se me permite, senhor, leve um guarda-chuva.' : Number(wc['max']) >= 31 ? ' Vai fazer calor, senhor. Hidrate-se.' : ''}`,
      card: wc,
    });
  }
  // tarefas e lembretes de hoje (cartão com a lista)
  const hojeS = now.toDateString();
  const pend = (S.tasks || []).filter((t) => !t.done);
  const hoje = pend.filter((t) => t.due && new Date(t.due).toDateString() === hojeS);
  const rem = (S.reminders || []).filter(
    (r) => new Date(r.when) > now && new Date(r.when).toDateString() === hojeS,
  );
  const lista = [
    ...rem.map((r) => ({ t: r.text, h: hm(new Date(r.when)) })),
    ...(hoje.length ? hoje : pend).slice(0, 5).map((t) => ({ t: t.text })),
  ].slice(0, 5);
  if (lista.length) {
    // não lê a lista inteira (ela está no cartão): só quantas e a principal
    const first = rem[0];
    const fala = first ? `Primeiro compromisso: ${first.text}, às ${hm(new Date(first.when))}.` : '';
    const nT = hoje.length || pend.length;
    const top = (hoje[0] || pend[0] || { text: undefined }).text;
    const tf = nT
      ? ` ${nT === 1 ? 'Uma tarefa' : nT + ' tarefas'} ${hoje.length ? 'para hoje' : 'pendentes'}. A principal: ${String(top)}.`
      : '';
    segs.push({
      text: (fala + tf).trim().slice(0, 230),
      card: { type: 'tasks', title: rem.length || hoje.length ? 'Seu dia' : 'Pendentes', items: lista },
    });
  } else
    segs.push({
      text: 'Nenhuma tarefa ou lembrete para hoje, senhor. Agenda livre.',
      card: { type: 'tasks', title: 'Seu dia', items: [] },
    });
  const nw = await nP;
  const nc = nw && nw.c && nw.c['type'] === 'news' ? nw.c : null;
  const titles = String((nw && nw.t) || '')
    .split('\n')
    .filter((l) => l.startsWith('- '))
    .map((l) => l.slice(2).trim())
    .slice(0, Math.max(1, Math.min(5, Number(st['n']) || 4)));
  type NewsItem = { d?: string };
  const newsItems = (nc ? (nc['items'] as NewsItem[] | undefined) : undefined) || [];
  // cada notícia: título + o começo do resumo (o resumo inteiro aparece no cartão)
  titles.forEach((t, i) => {
    const it = newsItems[i];
    const res = it && it.d ? String(it.d).split(/(?<=[.!?])\s/)[0] || '' : '';
    const pre =
      i === 0 ? 'Agora, as principais notícias. ' : i === titles.length - 1 ? 'E por fim: ' : '';
    let tx = pre + t.replace(/[.!?]+$/, '') + '.';
    if (res && (tx + ' ' + res).length <= 200 && !norm(t).includes(norm(res).slice(0, 30)))
      tx += ' ' + res;
    segs.push({ text: tx, card: nc ? { ...nc, start: i, fixed: true } : null });
  });
  // fecha com uma tirada sarcástica (música ainda baixa) e, no fim, a música sobe e ele chama para o trabalho
  segs.push({
    text: pick(JV_FIM),
    card:
      nc && titles.length
        ? { ...nc, items: newsItems.slice(0, titles.length), start: titles.length, fixed: true, pile: true }
        : null,
  });
  let m: { title?: string; name?: string; artist?: string; art?: string } = {};
  try {
    m = (C.music.get() || {}) as typeof m;
  } catch {
    // sem música tocando: usa o padrão
  }
  segs.push({
    text: jvFinal(after),
    card: {
      type: 'musicup',
      title: m.title || m.name || 'Shoot to Thrill',
      artist: m.artist || 'AC/DC',
      art: m.art || '',
    },
    final: true,
  });
  // frase fixa já gravada: toca do PC, na hora
  if (jvOn(S.settings.voice, C.frases))
    for (const sg of segs) {
      const clip = sg.said ? null : C.frases?.byText(sg.text);
      if (clip) sg.clip = clip.audio;
    }
  // volumes escolhidos no passo (barras do editor da rotina): o main lê do primeiro pedaço. 0 = não mexer
  const num = (v: unknown, d: number): number =>
    Number.isFinite(Number(v)) && v !== '' && v != null ? Math.max(0, Math.min(100, Number(v))) : d;
  (segs[0] as Seg).vol = {
    mTalk: num(st['mTalk'], 50),
    pcTalk: num(st['pcTalk'], 0),
    mEnd: num(st['mEnd'], 100),
    pcEnd: num(st['pcEnd'], 0), // 4.9.23 (BUGS #46): por padrão não sobe o volume do Windows
  };
  return segs.map((s) => ({ ...s, text: cap(s.text), voice: 'jarvis' }));
}

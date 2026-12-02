/** Memória da IA: procura por palavras do pedido (`memoryHits`), regras locais (`autoMemory`) e extração por IA (`createMemLearn`, 4.9.21). */
import { AI } from '../../../shared/endpoints';
import type { Memory } from '../../../shared/types/state';
import { norm, nrm } from '../../../shared/util/text';

const MSTOP = new Set(
  'qual quais quem como onde quando quanto voce sabe lembra minha minhas meus meu sobre esse essa isso para pra que uma tem ter fala falar diz dizer openkobi kobi nome com sou faco faz voces mim ai'.split(
    ' ',
  ),
);
const MSYN: Record<string, string[]> = {
  namorada: ['namorada', 'esposa', 'mulher', 'noiva'],
  namorado: ['namorado', 'marido', 'noivo'],
  mae: ['mae', 'mamae'],
  pai: ['pai', 'papai'],
  aniversario: ['aniversario', 'nasceu', 'nascimento'],
  gosta: ['gosta', 'adora', 'favorit', 'prefere'],
  // 4.9.21: trabalho e profissão com mais jeitos de falar; "moro" como "mora"
  trabalha: [
    'trabalh',
    'empresa',
    'emprego',
    'ceo',
    'dono',
    'fundador',
    'socio',
    'cargo',
    'profiss',
    'negocio',
    'empreend',
    'chefe',
  ],
  profissao: [
    'trabalh',
    'empresa',
    'emprego',
    'ceo',
    'dono',
    'fundador',
    'socio',
    'cargo',
    'profiss',
    'negocio',
    'empreend',
  ],
  mora: ['mora', 'cidade', 'endereco', 'bairro'],
  moro: ['mora', 'cidade', 'endereco', 'bairro'],
  cachorro: ['cachorro', 'cachorra', 'dog', 'pet'],
  time: ['time', 'torce'],
};

/** "qual o nome da minha namorada?" → "namorada se chama Ana". */
export function memoryHits(
  memories: Pick<Memory, 'id' | 'text' | 'star'>[] | null | undefined,
  text: unknown,
  max = 3,
): { id: string; text: string; sc: number }[] {
  const L = memories || [];
  if (!L.length) return [];
  let ws = norm(text)
    .replace(/[^a-z0-9 ]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !MSTOP.has(w));
  ws = [
    ...new Set(
      ws.flatMap((w) => {
        const k = Object.keys(MSYN).find((s) => w.startsWith(s.slice(0, 5)));
        return k ? (MSYN[k] as string[]) : [w];
      }),
    ),
  ];
  if (!ws.length) return [];
  return L.map((m) => {
    const t = norm(m.text);
    const sc =
      ws.reduce((a, w) => a + (t.includes(w.slice(0, Math.max(4, w.length - 1))) ? 1 : 0), 0) +
      (m.star ? 0.3 : 0);
    return { id: m.id, text: m.text, sc };
  })
    .filter((x) => x.sc >= 1)
    .sort((a, b) => b.sc - a.sc)
    .slice(0, max);
}

/** É pergunta? (ai.js:2573-2577) — pergunta nunca vira memória. */
export const isQuestion = (t: string): boolean =>
  /\?\s*$/.test(t) ||
  /^(qual|quais|quem|como|onde|quando|quanto|quantos|quantas|o que|oque|voce sabe|vc sabe|voce lembra|vc lembra|lembra|lembras|me fala|me diz|sabe)\b/.test(
    norm(t),
  );

export interface AutoMemoryDeps {
  memoryOn: () => boolean | undefined;
  nowPlaying: () => { ok?: boolean; title?: string; artist?: string } | null | undefined;
  /** `C.apply("memory.add", { text })`. */
  addMemory: (text: string) => void;
}

type Rule = [RegExp, (m: RegExpMatchArray) => string];
const W = '[\\wÀ-ÿ]';
const clean = (s: string): string =>
  s
    .replace(/[.!?;]+$/, '')
    .replace(/\s+(a[ií]|t[aá]|ok|viu|beleza|blz)$/i, '')
    .trim();
const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
const g = (m: RegExpMatchArray, i: number): string => m[i] as string;
const RULES: Rule[] = [
  [
    new RegExp(
      `^(?:o |a )?(?:meu|minha|meus|minhas) (${W}+(?: (?!se\\b)${W}+)?) (?:se chama|chama|chamam|se chamam) (.+)$`,
      'i',
    ),
    (m) => `${cap(g(m, 1))} se chama ${clean(g(m, 2))}`,
  ],
  [
    new RegExp(
      `^(?:o |a )?(?:meu|minha) (anivers[aá]rio|cor favorita|comida favorita|time|filme favorito|m[uú]sica favorita|banda favorita|cantor favorito|cantora favorita|signo|apelido|carro|celular|profiss[aã]o|cargo|empresa|cidade|bairro|endere[cç]o|email|e-mail) (?:é|e|eh) (.+)$`,
      'i',
    ),
    (m) => `${cap(g(m, 1))}: ${clean(g(m, 2))}`,
  ],
  [
    /^(?:eu )?(?:tamb[eé]m )?(gosto|adoro|amo|curto|prefiro|odeio|detesto|n[aã]o gosto) (?:muito |demais |bastante |tamb[eé]m )?(?:de |do |da |dos |das )?(.+)$/i,
    (m) =>
      ((
        ({
          gosto: 'Gosta de',
          adoro: 'Adora',
          amo: 'Ama',
          curto: 'Curte',
          prefiro: 'Prefere',
          odeio: 'Odeia',
          detesto: 'Detesta',
        }) as Record<string, string>
      )[g(m, 1).toLowerCase()] || 'Não gosta de') +
      ' ' +
      clean(g(m, 2)),
  ],
  [
    /^eu (moro|trabalho|estudo|treino|acordo|durmo|torço|torco|sou alérgico|sou alergico|sou alérgica|sou alergica) (.+)$/i,
    (m) =>
      cap(
        (
          {
            moro: 'mora',
            trabalho: 'trabalha',
            estudo: 'estuda',
            treino: 'treina',
            acordo: 'acorda',
            durmo: 'dorme',
            torço: 'torce',
            torco: 'torce',
          } as Record<string, string>
        )[g(m, 1).toLowerCase()] || 'é alérgico(a)',
      ) +
      ' ' +
      clean(g(m, 2)),
  ],
  [/^eu tenho (um|uma|dois|duas|três|tres) (.+)$/i, (m) => `Tem ${g(m, 1)} ${clean(g(m, 2))}`],
];

/** Guarda sozinho o que for importante ("minha namorada se chama Ana", "eu moro em Curitiba"). */
export function autoMemory(d: AutoMemoryDeps, text: unknown): string | null {
  if (d.memoryOn() === false) return null;
  const t = String(text || '')
    .trim()
    .replace(/^(ei |oi |ô )?kobi[,!. ]*/i, '');
  if (!t || isQuestion(t) || t.length > 160) return null;
  if (
    /\b(ela|essa|esta|essa musica|essa música|essa ai|essa aí) (e|é|eh) (a )?minha (musica|música|cancao|canção) (favorita|preferida)\b/i.test(
      t,
    )
  ) {
    const mm = d.nowPlaying();
    if (mm && mm.ok && mm.title) {
      const fact = `Música favorita: ${mm.title}${mm.artist ? ' – ' + mm.artist : ''}`;
      d.addMemory(fact);
      return fact;
    }
  }
  for (const [re, f] of RULES) {
    const m = t.match(re);
    if (m) {
      const fact = f(m).slice(0, 120);
      if (fact.split(' ').length < 2) return null;
      d.addMemory(fact);
      return fact;
    }
  }
  return null;
}

export interface MemLearnDeps {
  memoryOn: () => boolean | undefined;
  secrets: () => Record<string, unknown>;
  memories: () => Pick<Memory, 'text'>[] | undefined;
  addMemory: (text: string) => void;
  fetchFn?: typeof fetch;
  now?: () => number;
}

/** Memória automática em segundo plano (`main.js:1567-1642`, 4.9.21): extrai fatos duradouros com Groq/OpenAI. */
export function createMemLearn(d: MemLearnDeps) {
  const doFetch = d.fetchFn ?? fetch;
  const clock = d.now ?? Date.now;
  let memLearnAt = 0;

  return async function memLearn(text0: unknown): Promise<void> {
    if (d.memoryOn() === false) return;
    const text = String(text0 || '').trim();
    if (text.split(/\s+/).length < 3 || text.length > 400 || clock() - memLearnAt < 4000) return;
    memLearnAt = clock();
    const s = d.secrets();
    const p = s['groq'] ? 'groq' : s['openai'] ? 'openai' : null;
    if (!p) return;
    const known = (d.memories() || [])
      .slice(-40)
      .map((m) => m.text)
      .join('; ');
    const sys = `Você extrai MEMÓRIAS sobre o usuário de um assistente pessoal, a partir do que ele acabou de dizer. Guarde só fatos duradouros e úteis: gostos (músicas, artistas, comidas, times, filmes), pessoas da vida dele e nomes, onde mora/trabalha/estuda, rotina, hábitos, metas, datas importantes, preferências de como ser atendido. Pedido de música conta como gosto ("toca AC/DC" → "Gosta de ouvir AC/DC"). NÃO guarde: perguntas genéricas, comandos sem informação pessoal (timer, volume, abrir app), coisas passageiras de hoje. Escreva cada fato curto, em 3ª pessoa, em português. Não repita o que já é conhecido. Responda SÓ JSON: {"fatos":["..."]} (lista vazia se nada importante).${known ? '\nJá conhecido: ' + known : ''}`;
    const url = p === 'groq' ? AI.groqChat : AI.openaiChat;
    // 4.9.23 (BUGS #47): o llama-3.1-8b saiu do plano grátis da Groq e a memória automática falhava calada
    const model = p === 'groq' ? 'openai/gpt-oss-20b' : 'gpt-4o-mini';
    try {
      const r = await doFetch(url, {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + String(s[p]), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          temperature: 0,
          max_tokens: /gpt-oss/.test(model) ? 550 : 150,
          ...(/gpt-oss/.test(model) ? { reasoning_effort: 'low' } : {}),
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: sys },
            { role: 'user', content: text },
          ],
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (!r.ok) return;
      const j = (await r.json()) as { choices?: { message?: { content?: string } }[] };
      const out = JSON.parse(
        (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || '{}',
      ) as { fatos?: unknown };
      for (const f of (Array.isArray(out.fatos) ? out.fatos : []).slice(0, 3)) {
        const t = String(f || '')
          .trim()
          .slice(0, 120);
        if (t.split(' ').length < 2) continue;
        const k = nrm(t);
        if (
          (d.memories() || []).some((m) => {
            const mk = nrm(m.text);
            return mk === k || mk.includes(k) || k.includes(mk);
          })
        )
          continue;
        d.addMemory(t);
      }
    } catch {
      // sem internet ou resposta estranha: tenta na próxima
    }
  };
}

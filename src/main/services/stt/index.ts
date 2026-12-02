/**
 * Reconhecimento de fala na nuvem (conversão de main.js, bloco "Reconhecimento de fala na nuvem (Whisper)"):
 * Groq, OpenAI ou a nuvem do Kobi (D5: o endereço vem da configuração, nada embutido), o vocabulário da
 * pessoa (`phonKey`, `applyVocab`, `learnFrom`) e a correção da frase pela IA rápida (`sttFix`).
 */
import { AI } from '../../../shared/endpoints';
import { lev, nrm } from '../../../shared/util/text';

export interface SttSettings {
  voice?: {
    stt?: string;
    dictation?: boolean;
    learn?: boolean;
    vocab?: Record<string, VocabEntry>;
  };
  notchName?: string;
  learned?: { name: string }[];
  musicAlias?: Record<string, string>;
}
export interface VocabEntry {
  to: string;
  n?: number;
}

export interface SttDeps {
  settings: () => SttSettings;
  contacts: () => { name: string }[] | undefined;
  secrets: () => Record<string, unknown>;
  setVocab: (v: Record<string, VocabEntry>) => void;
  env?: Record<string, string | undefined>;
  fetchFn?: typeof fetch;
  now?: () => number;
}

interface Provider {
  url: string;
  model: string;
  fallback?: string;
  name: string;
  verbose?: boolean;
}
type Err = Error & { status?: number };
export interface SttResult {
  text: string;
  lp?: number;
  nsp?: number;
  engine?: string;
  error?: string;
  segs?: unknown[];
}

// frases que o Whisper "inventa" quando só tem silêncio ou barulho (legendas de vídeo)
const STT_GHOST =
  /^(legendas?\b.*|.*amara\.org.*|obrigad[oa] por assistir.*|inscreva-se.*|até a próxima|hum+|ah+|\.+|…)[.!?…]*$/i;
// palavrinhas que também aparecem "do nada" mas que as pessoas falam de verdade: só caem quando o Whisper não tem certeza
const STT_MAYBE = /^(obrigad[oa]|tchau|valeu|e aí)[.!?…]*$/i;

const FIX_MODELS: Record<string, { url: string; models: string[] }> = {
  groq: { url: AI.groqChat, models: ['openai/gpt-oss-20b', 'openai/gpt-oss-120b'] },
  openai: { url: AI.openaiChat, models: ['gpt-4o-mini'] },
};

/** Chave de som (a mesma do reconhecedor): palavras que soam parecido ficam com chaves parecidas. */
export function phonKey(s: unknown): string {
  return nrm(s)
    .replace(/ /g, '')
    .replace(/x(?=[^aeiou]|$)/g, 's')
    .replace(/qu/g, 'k')
    .replace(/ch/g, 'x')
    .replace(/ph/g, 'f')
    .replace(/c(?=[ei])/g, 's')
    .replace(/[ckqg]/g, 'k')
    .replace(/[bpv]/g, 'b')
    .replace(/[dt]/g, 't')
    .replace(/[sz]/g, 's')
    .replace(/[uw]/g, 'o')
    .replace(/[ey]/g, 'i')
    .replace(/h/g, '')
    .replace(/l(?=[aeiou])/g, '')
    .replace(/(.)\1+/g, '$1');
}

export function createStt(d: SttDeps) {
  const doFetch = d.fetchFn ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const now = d.now ?? Date.now;
  const env = d.env ?? process.env;
  const sttBlock: Record<string, number> = {}; // serviço → até quando está no limite de uso
  let sttWarmAt = 0;
  let fixLearnAt = 0;

  const providers = (): Record<string, Provider> => ({
    groq: {
      url: AI.groqTranscriptions,
      model: 'whisper-large-v3-turbo',
      fallback: 'whisper-large-v3',
      name: 'Groq Whisper',
      verbose: true,
    },
    openai: { url: AI.openaiTranscriptions, model: 'gpt-4o-mini-transcribe', name: 'ChatGPT' },
  });

  function sttProvider(): string | null {
    const want = (d.settings().voice && d.settings().voice?.stt) || 'auto';
    const s = d.secrets();
    if (want === 'offline') return null;
    if (want === 'groq' || want === 'openai') return s[want] ? want : null;
    return s['groq'] ? 'groq' : s['openai'] ? 'openai' : null;
  }

  /** Palavras que esta pessoa usa: nome do assistente, contatos, atalhos, apelidos de música e o já corrigido. */
  function sttVocabWords(): string[] {
    const S = d.settings();
    const out = new Set<string>();
    const add = (x: unknown): void => {
      const t = String(x || '').trim();
      if (t && t.length <= 40) out.add(t);
    };
    add(S.notchName);
    (d.contacts() || []).forEach((c) => add(c.name));
    (S.learned || []).forEach((l) => add(l.name));
    Object.entries(S.musicAlias || {}).forEach(([k, v]) => {
      add(k);
      add(v);
    });
    Object.values((S.voice || {}).vocab || {})
      .sort((a, b) => (b.n || 0) - (a.n || 0))
      .forEach((v) => add(v.to));
    return [...out];
  }

  /** Um pedido ao Whisper → `{ text, lp, nsp }` (lp = certeza média; nsp = chance de ser só barulho). */
  async function sttOne(
    p: string,
    model: string,
    bytes: Uint8Array,
    prompt: string,
    ms: number,
  ): Promise<SttResult> {
    const P = providers()[p] as Provider;
    const fd = new FormData();
    fd.append('file', new Blob([Buffer.from(bytes)], { type: 'audio/wav' }), 'fala.wav');
    fd.append('model', model);
    fd.append('language', 'pt');
    fd.append('temperature', '0');
    fd.append('response_format', P.verbose ? 'verbose_json' : 'json');
    if (prompt) fd.append('prompt', prompt);
    const r = await doFetch(P.url, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + d.secrets()[p] },
      body: fd,
      signal: AbortSignal.timeout(ms),
    });
    if (!r.ok) throw Object.assign(new Error('HTTP ' + r.status), { status: r.status });
    type Seg = {
      text?: string;
      no_speech_prob?: number;
      avg_logprob?: number;
      compression_ratio?: number;
    };
    const j = (await r.json()) as { text?: string; segments?: Seg[] };
    let t = String(j.text || '').trim();
    let lp = 0,
      nsp = 0;
    const segs = j.segments;
    const graded = Array.isArray(segs) && segs.length > 0;
    if (graded) {
      // o Whisper marca os pedaços que são silêncio/barulho ou repetição sem sentido: esses saem do texto
      const keep = segs.filter(
        (g) =>
          !((g.no_speech_prob || 0) > 0.6 && (g.avg_logprob || 0) < -1) &&
          !((g.compression_ratio || 0) > 2.6),
      );
      if (keep.length !== segs.length)
        t = keep
          .map((g) => String(g.text || '').trim())
          .join(' ')
          .trim();
      lp = keep.length ? keep.reduce((a, g) => a + (g.avg_logprob || 0), 0) / keep.length : -9;
      nsp = keep.reduce((a, g) => Math.max(a, g.no_speech_prob || 0), 0);
    }
    if (STT_GHOST.test(t) || (graded && STT_MAYBE.test(t) && (nsp > 0.4 || lp < -0.8))) t = '';
    const out: SttResult = {
      text: t,
      lp: Math.round(lp * 100) / 100,
      nsp: Math.round(nsp * 100) / 100,
    };
    if (env['KOBI_STT_DEBUG'] && graded)
      out.segs = segs.map((g) => ({
        t: g.text,
        nsp: Math.round((g.no_speech_prob || 0) * 100) / 100,
        lp: Math.round((g.avg_logprob || 0) * 100) / 100,
        cr: Math.round((g.compression_ratio || 0) * 100) / 100,
      })); // (bancada de testes)
    return out;
  }

  /** O "prompt" orienta o Whisper: só português e as palavras que esta pessoa usa (aprendidas com o tempo). */
  function sttPrompt(name: unknown): string {
    const voc = sttVocabWords().slice(0, 40).join(', ');
    return `Ei, ${name || 'OpenKobi'}. Conversa em português do Brasil com o assistente ${name || 'OpenKobi'}: timer de 5 minutos, toca uma música no Spotify, próxima música, lembrete, tarefa, volume.${voc ? ' Palavras que aparecem: ' + voc + '.' : ''}`;
  }

  /** Abre a conexão com o serviço de voz antes de precisar dela (o primeiro pedido sai ~0,3 s mais rápido). */
  function sttWarm(): void {
    const p = sttProvider();
    if (!p || now() - sttWarmAt < 3000) return;
    sttWarmAt = now();
    try {
      doFetch(new URL((providers()[p] as Provider).url).origin + '/', {
        method: 'HEAD',
        signal: AbortSignal.timeout(3000),
      }).catch(() => {
        // aquecer é só uma dica: falhar não importa
      });
    } catch {
      // endereço inválido (nuvem do Kobi sem configuração)
    }
  }

  async function sttCloud(
    bytes: Uint8Array | null | undefined,
    name?: unknown,
  ): Promise<SttResult> {
    const want = sttProvider();
    if (!want || !bytes || !bytes.length) return { text: '', engine: 'offline' };
    const s = d.secrets();
    const v = d.settings().voice || {};
    const precise = !!v.dictation; // modo ditado preciso: sempre o Whisper completo
    // no automático, se um serviço falhar e a pessoa tiver a chave do outro, tenta o outro
    const order = [want].concat(
      (v.stt || 'auto') === 'auto' ? ['groq', 'openai'].filter((x) => x !== want && s[x]) : [],
    );
    const prompt = sttPrompt(name);
    const t0 = now();
    const budget = precise ? 15000 : 9000;
    let lastErr = '';
    for (const p of order) {
      if ((sttBlock[p] || 0) > now()) {
        lastErr = 'limite de uso';
        continue;
      }
      const P = providers()[p] as Provider;
      const fast = P.model,
        full = P.fallback;
      const models = full ? (precise ? [full, fast] : [fast, full]) : [fast];
      let limited = 0;
      for (let i = 0; i < models.length; i++) {
        const left = budget - (now() - t0);
        if (left < 1200) break;
        // o primeiro modelo tem menos tempo: se a internet engasgar, ainda dá para tentar o outro
        const ms = i === 0 && models.length > 1 ? Math.min(left, precise ? 9000 : 5500) : left;
        try {
          const r = await sttOne(p, models[i] as string, bytes, prompt, ms);
          return { ...r, engine: p };
        } catch (err) {
          const e = err as Err | null;
          lastErr = String((e && e.message) || err);
          if (e && e.status === 429) limited++;
          if (e && (e.status === 401 || e.status === 403)) break;
        }
      }
      if (limited && limited >= models.length) sttBlock[p] = now() + 20000;
    }
    return { text: '', engine: 'offline', error: lastErr };
  }

  /** Aplica na hora as correções que já se repetiram (funciona até sem internet). */
  function applyVocab(text: unknown): string {
    const V = (d.settings().voice || {}).vocab || {};
    let t = String(text || '');
    for (const [k, v] of Object.entries(V)) {
      if (!v || !v.to || (v.n || 0) < 2) continue;
      const re = new RegExp(
        '(^|[^\\p{L}\\p{N}])(' +
          k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+') +
          ')(?=$|[^\\p{L}\\p{N}])',
        'giu',
      );
      t = t.replace(re, (_m0, pre: string) => pre + v.to);
    }
    return t;
  }

  /**
   * Guarda as trocas que a IA fez. Só vale troca para um NOME (da lista desta pessoa ou com maiúscula no meio da
   * frase) e que soa parecido: "cobi" → "Kobi". Palavra comum por palavra comum não entra.
   */
  function learnFrom(before: unknown, after: unknown): void {
    const A = String(before).split(/\s+/).filter(Boolean),
      B = String(after).split(/\s+/).filter(Boolean);
    if (!A.length || !B.length || A.length > 40 || B.length > 40) return;
    // alinha as palavras iguais (LCS) e compara os trechos que mudaram entre elas ("festa feira" → "Sexta-Feira")
    const a = A.map(nrm),
      b = B.map(nrm),
      m = a.length,
      n = b.length;
    const L: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
    const at2 = (i: number, j: number): number => (L[i] as number[])[j] as number;
    for (let i = m - 1; i >= 0; i--)
      for (let j = n - 1; j >= 0; j--)
        (L[i] as number[])[j] =
          a[i] && a[i] === b[j] ? at2(i + 1, j + 1) + 1 : Math.max(at2(i + 1, j), at2(i, j + 1));
    const pairs: [string[], string[], number][] = [];
    let i = 0,
      j = 0,
      si = 0,
      sj = 0;
    const flush = (): void => {
      if (i > si && j > sj) pairs.push([A.slice(si, i), B.slice(sj, j), sj]);
    };
    while (i < m && j < n) {
      if (a[i] && a[i] === b[j]) {
        flush();
        i++;
        j++;
        si = i;
        sj = j;
      } else if (at2(i + 1, j) >= at2(i, j + 1)) i++;
      else j++;
    }
    i = m;
    j = n;
    flush();
    const known = new Set(sttVocabWords().map(nrm));
    const V: Record<string, VocabEntry> = { ...((d.settings().voice || {}).vocab || {}) };
    let changed = false;
    for (const [pa, pb, at] of pairs) {
      if (pa.length > 3 || pb.length > 3) continue;
      const x = nrm(pa.join(' ')),
        y = nrm(pb.join(' '));
      if (!x || !y || x === y || x.replace(/ /g, '').length < 3) continue;
      // é um nome? está na lista desta pessoa, ou tem maiúscula sem ser a primeira palavra da frase
      const proper =
        known.has(y) ||
        pb.some(
          (w, k) => /^[A-ZÀ-Ý]/.test(w) && at + k > 0 && !/[.!?…]$/.test(B[at + k - 1] || ''),
        );
      if (!proper) continue;
      const kx = phonKey(x),
        ky = phonKey(y);
      if (kx.length < 2 || ky.length < 2) continue;
      if (lev(kx, ky) > Math.max(1, Math.floor(Math.max(kx.length, ky.length) / 3))) continue; // só trocas parecidas no som
      const to = pb.join(' ').replace(/[.,!?;:]+$/, '');
      const cur = V[x] || { to, n: 0 };
      V[x] = { to, n: cur.to === to ? (cur.n || 0) + 1 : 1 };
      changed = true;
    }
    if (!changed) return;
    const keys = Object.keys(V);
    if (keys.length > 300)
      keys
        .sort((p, q) => ((V[p] as VocabEntry).n || 0) - ((V[q] as VocabEntry).n || 0))
        .slice(0, keys.length - 300)
        .forEach((k) => Reflect.deleteProperty(V, k));
    d.setVocab(V);
  }

  /**
   * mode 'apply': só aplica o que já aprendeu (na hora, sem internet) · 'learn': a IA estuda a frase em segundo
   * plano, para aprender · sem mode (ditado preciso): a IA corrige a frase antes de usar.
   */
  async function sttFix(text: unknown, name?: unknown, mode?: string): Promise<string> {
    const t = applyVocab(String(text || '').trim());
    if (!t || mode === 'apply') return t;
    const v = d.settings().voice || {};
    if (v.learn === false || t.split(' ').length < 2) return t;
    if (mode === 'learn') {
      if (t.split(' ').length < 3 || now() - fixLearnAt < 15000) return t;
      fixLearnAt = now();
    }
    const s = d.secrets();
    const p = s['groq'] ? 'groq' : s['openai'] ? 'openai' : null;
    if (!p) return t;
    const voc = sttVocabWords().slice(0, 60).join(', ');
    const sys = `Você corrige erros de reconhecimento de voz em português do Brasil. O usuário falou com o assistente "${name || 'OpenKobi'}" no PC. Corrija SÓ palavras que claramente foram transcritas errado pelo som (ex.: "festa feira" → "Sexta-Feira", "cobi" → "Kobi", "open cobi" → "OpenKobi", nomes de contatos, apps e músicas). Não traduza, não responda ao pedido, não acrescente nem tire informação, não mude o sentido. Se já estiver certo, devolva igual. Responda só com a frase corrigida, sem aspas.${voc ? '\nVocabulário desta pessoa: ' + voc : ''}`;
    const fix = FIX_MODELS[p] as { url: string; models: string[] };
    for (const model of fix.models) {
      try {
        const r = await doFetch(fix.url, {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + s[p], 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model,
            temperature: 0,
            max_tokens: /gpt-oss/.test(model) ? 600 : 200,
            ...(/gpt-oss/.test(model) ? { reasoning_effort: 'low' } : {}),
            messages: [
              { role: 'system', content: sys },
              { role: 'user', content: t },
            ],
          }),
          signal: AbortSignal.timeout(mode === 'learn' ? 8000 : 2500),
        });
        if (r.status === 404 || r.status === 400) continue;
        if (!r.ok) return t;
        const j = (await r.json()) as { choices?: { message?: { content?: string } }[] };
        const out = String(
          (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || '',
        )
          .trim()
          .replace(/^["“']|["”']$/g, '');
        // segurança: se a "correção" mudou demais (respondeu, traduziu, inventou), fica com o original
        if (!out || out.length > t.length * 1.6 + 10 || out.length < t.length * 0.5) return t;
        const wa = nrm(t).split(' '),
          wb = new Set(nrm(out).split(' '));
        const kept = wa.filter((w) => wb.has(w)).length / Math.max(1, wa.length);
        if (kept < 0.45) return t;
        if (out !== t) learnFrom(t, out);
        return out;
      } catch {
        return t; // sem internet: fica com o texto que já tinha
      }
    }
    return t;
  }

  return {
    sttProvider,
    sttCloud,
    sttWarm,
    sttFix,
    sttVocabWords,
    applyVocab,
    learnFrom,
    phonKey,
    sttPrompt,
  };
}
export type SttService = ReturnType<typeof createStt>;

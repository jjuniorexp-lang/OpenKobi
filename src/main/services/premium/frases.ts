/**
 * T20.16: frases prontas do J.A.R.V.I.S. (4.9.25 `frases.js`): falas já gravadas, em gavetas ("musica.tocar",
 * "timer.criado:25"…). Pacote em `<userData>/jarvis-frases/{index.json, audio/*.mp3}`; o app não o baixa (D20.4:
 * só vem do servidor de voz do dono). Sem pacote, nada muda. O nome do áudio não pode sair da pasta `audio`.
 */
import { readFileSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import type { Frase } from '../../../shared/types/notch';

interface Entry {
  t: string;
  f: string;
}
interface Index {
  gavetas: Record<string, Entry[]>;
}

export interface Frases {
  ready: () => boolean;
  pick: (keys: (string | null)[] | null, o?: { humor?: number }) => Frase | null;
  /** O áudio de uma fala fixa já gravada com o mesmo texto. */
  byText: (text: string) => Frase | null;
}

/** Só com a voz do J.A.R.V.I.S. ligada e o pacote presente. */
export const jvOn = (voice: unknown, f: Frases | undefined): f is Frases => {
  const v = voice as { premium?: boolean; tts?: boolean } | undefined;
  return !!(v?.premium && v.tts !== false && f?.ready());
};

export function createFrases(dir: string, now: () => number = Date.now): Frases {
  let idx: Index | null = null;
  let idxAt = -Infinity;
  let byT = new Map<string, string>();
  const recent: string[] = [];
  const load = (): Index | null => {
    if (idx && now() - idxAt < 60e3) return idx;
    try {
      idx = JSON.parse(readFileSync(join(dir, 'index.json'), 'utf8')) as Index;
      byT = new Map(Object.values(idx.gavetas).flat().map((x) => [clean(x.t), x.f]));
    } catch {
      idx = null; // sem pacote (o normal) ou índice estragado: nada muda
    }
    idxAt = now();
    return idx;
  };
  const path = (f: string): string => join(dir, 'audio', f);
  const has = (f: string): boolean => {
    try {
      return basename(f) === f && statSync(path(f)).size > 1000;
    } catch {
      return false; // áudio que o índice cita e o pacote não trouxe
    }
  };
  const sound = (t: string, f: string): Frase | null => {
    try {
      return { t, audio: new Uint8Array(readFileSync(path(f))) };
    } catch {
      return null; // apagado entre a conferência e a leitura
    }
  };

  /** Pega uma frase da primeira gaveta que existir; `humor` = chance de usar a versão engraçada. */
  const pick: Frases['pick'] = (keys, o = {}) => {
    const I = load();
    if (!I?.gavetas) return null;
    const humor = o.humor ?? 0.2;
    for (const k of (keys ?? []).filter(Boolean) as string[]) {
      let L = I.gavetas[k];
      const H = I.gavetas[k + '.humor'];
      if (!L?.length && H?.length) L = H;
      if (!L?.length) continue;
      if (H?.length && L !== H && Math.random() < humor) L = H;
      const ok = L.filter((x) => has(x.f));
      if (!ok.length) continue;
      const fresh = ok.filter((x) => !recent.includes(x.f));
      const pool = fresh.length ? fresh : ok;
      const x = pool[Math.floor(Math.random() * pool.length)] as Entry;
      recent.push(x.f);
      if (recent.length > 60) recent.shift();
      return sound(x.t, x.f);
    }
    return null;
  };

  return {
    ready: () => !!load(),
    pick,
    byText: (text) => {
      if (!load()) return null;
      const f = byT.get(clean(text));
      return f && has(f) ? sound(text, f) : null;
    },
  };
}

const nrm = (s: unknown): string =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim();
const clean = (s: unknown): string =>
  nrm(s)
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const meia = (d: Date): string =>
  d.getMinutes() === 0 || d.getMinutes() === 30
    ? `${String(d.getHours()).padStart(2, "0")}:${d.getMinutes() ? "30" : "00"}`
    : "";
export function keysFor(tool: string, a: Record<string, unknown> = {}, result: unknown = ''): string[] | null {
  const r = nrm(result);
  const fail = /^(nao (encontrei|achei|consegui)|erro|faltou)/.test(r);
  switch (tool) {
    case "abrir":
      return fail
        ? ["app.nao_encontrado"]
        : ["app.abrir:" + nrm(a.app).replace(/^(o|a) /, ""), "app.abrir"];
    case "criar_timer":
      return fail
        ? null
        : a.cronometro
          ? ["timer.criado"]
          : [
              "timer.criado:" + Math.round(Number(a.minutos) || 0),
              "timer.criado",
            ];
    case "cancelar_timer":
      return ["timer.cancelado"];
    case "criar_tarefa":
      return fail ? null : ["tarefa.criada"];
    case "concluir_tarefa":
      return fail ? null : ["tarefa.concluida"];
    case "habito":
      return fail ? null : ["habito.feito"];
    case "memorizar":
      return fail ? null : ["memoria.salvo"];
    case "esquecer":
      return fail ? null : ["memoria.esquecer"];
    case "criar_pasta":
      return fail ? null : ["pasta.criada"];
    case "criar_lembrete": {
      if (fail) return null;
      if (a.minutos)
        return [
          "lembrete.daqui:" + Math.round(Number(a.minutos)),
          "lembrete.criado",
        ];
      const d = a.quando ? new Date(a.quando as string) : null;
      if (!d || isNaN(d.getTime())) return ["lembrete.criado"];
      const hoje = new Date();
      const am = new Date(Date.now() + 864e5);
      const k = meia(d);
      if (k && d.toDateString() === hoje.toDateString())
        return ["lembrete.hoje:" + k, "lembrete.criado"];
      if (k && d.toDateString() === am.toDateString())
        return ["lembrete.amanha:" + k, "lembrete.criado"];
      return ["lembrete.criado"];
    }
    case "musica": {
      if (fail) return null;
      const ac = nrm(a.acao);
      if (/aumentar_volume/.test(ac)) return ["volume.mais"];
      if (/diminuir_volume/.test(ac)) return ["volume.menos"];
      if (/pausa|parar|pause/.test(ac)) return ["musica.pausar"];
      if (/proxim|pular|next/.test(ac)) return ["musica.proxima"];
      if (/anterior|voltar|prev/.test(ac)) return ["musica.anterior"];
      if (/continu|retom|play|resume/.test(ac)) return ["musica.continuar"];
      if (/aleat|shuffle/.test(ac)) return ["musica.aleatorio"];
      if (/repet/.test(ac)) return ["musica.repetir"];
      if (/tocar|buscar|toca/.test(ac)) return ["musica.tocar"];
      return null;
    }
    case "volume": {
      if (fail) return null;
      if (a.porcentagem != null) {
        const v = Math.round(Number(a.porcentagem) / 10) * 10;
        return v <= 0
          ? ["volume.mudo"]
          : v >= 100
            ? ["volume.max.humor", "volume:100"]
            : ["volume:" + v, "volume.ajustado"];
      }
      if (a.mutar) return ["volume.mudo"];
      if (a.mudar === "mais") return ["volume.mais"];
      if (a.mudar === "menos") return ["volume.menos"];
      return ["volume.ajustado"];
    }
    default:
      return null;
  }
}
// conversa curta que não precisa da IA ("obrigado", "tudo bem?", "quem é você?"): responde com frase pronta
export function smallTalk(text: unknown): string[] | null {
  const t = nrm(text)
    .replace(/[?!.,]/g, "")
    .replace(/^(ei |oi |o )?(kobi|jarvis)\s*/, "")
    .trim();
  if (!t || t.split(" ").length > 7) return null;
  if (
    /^(obrigad[oa]|muito obrigad[oa]|valeu|brigad[oa]|obg|vlw)( (kobi|jarvis|senhor|mesmo|ai))*$/.test(
      t,
    )
  )
    return ["obrigado"];
  if (
    /^(tchau|ate (mais|logo|amanha|depois|breve)|falou|fui|desligar|pode descansar)( (kobi|jarvis))?$/.test(
      t,
    )
  )
    return ["despedida"];
  if (
    /^(tudo bem|tudo bom|como (voce|vc) (esta|ta)|como vai|e ai tudo bem|beleza|tudo certo)( com (voce|vc))?( (kobi|jarvis))?$/.test(
      t,
    )
  )
    return ["eu.como_estou"];
  if (
    /^(quem (e|eh) (voce|vc)|qual (e )?(o )?seu nome|como (voce|vc) se chama)$/.test(
      t,
    )
  )
    return ["eu.quem_sou"];
  if (
    /^((voce|vc) e (muito )?(bom|boa|incrivel|demais|inteligente|o melhor|brabo|foda)|mandou bem|muito bem|parabens|show de bola|top demais)( (kobi|jarvis))?$/.test(
      t,
    )
  )
    return ["elogio"];
  if (
    /\b(burro|idiota|inutil|lixo|imbecil|estupido|retardado|merda|porcaria)\b/.test(
      t,
    ) &&
    t.split(" ").length <= 5
  )
    return ["xingamento"];
  if (/^(bom dia|boa tarde)( (kobi|jarvis|senhor))?$/.test(t)) {
    const h = new Date().getHours();
    return [
      h < 12 ? "saudacao.manha" : h < 18 ? "saudacao.tarde" : "saudacao.noite",
    ];
  }
  return null;
}

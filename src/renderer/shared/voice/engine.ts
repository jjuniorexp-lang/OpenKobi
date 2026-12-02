/**
 * Voz do Kobi — escuta 2.0 (conversão de voice.js; conversa fluida).
 * 1) Microfone → detector de fala com pré-gravação: o começo da frase nunca se perde.
 * 2) Chamado "Ei, <nome>": um detector offline que só procura o nome, com nota de confiança, e só aceita o nome no COMEÇO da frase.
 *    Com Whisper (Groq/ChatGPT): o detector propõe e o Whisper confirma. Sem Whisper: o detector leva junto palavras comuns ("iscas") e decide sozinho.
 * 3) Pedido: a frase inteira (do nome até você parar) vai para o Whisper. Só encerra quando o texto volta e você continua em silêncio.
 * 4) Sem chave (Groq/ChatGPT) ou sem internet: usa o reconhecedor offline.
 * A fala do Kobi (TTS) fica na segunda metade do arquivo.
 *
 * O estado compartilhado (microfone, reconhecedores, modo) é o escopo deste módulo, como era o da função anônima do original:
 * por isso o motor é um arquivo só. As funções puras de texto ficam em `text.ts`.
 * Não portada: `playNeural` (código morto no original, §7.1; `speak` usa `playNeuralBuf`).
 */
import { VOZ_DEFAULT_VOICE, VOZ_MAX_CHARS } from '../../../shared/voz';
import { api } from '../api-client';
import { createClap, type Clap, type ClapHit } from './clap';
import { FILLERS, goodVariant, lev, norm, phon, stripName, wakeMatch, wakeSens } from './text';
import {
  Detector,
  unpack,
  type Hit as VoiceHit,
  type Template,
  type VoiceDetector,
  type VoicePrints,
} from './voicematch';

interface VWord {
  word: string;
  conf: number;
  start: number;
  end: number;
}
interface VMsg {
  result?: { text?: string; partial?: string; result?: VWord[] };
}
interface VRec {
  setWords(on: boolean): void;
  on(ev: 'result' | 'partialresult' | 'error', cb: (m: VMsg) => void): void;
  acceptWaveformFloat(d: Float32Array, sr: number): void;
  retrieveFinalResult(): void;
  remove(): void;
}
interface VModel {
  KaldiRecognizer: new (sr: number, grammar?: string) => VRec;
}
declare const Vosk: { createModel(url: string): Promise<VModel> };
declare global {
  interface Window {
    VOSK_WORDS?: string;
  }
}
/** Fonte do microfone: um MediaStream de verdade ou o "celular" (som que chega pelo Wi-Fi). */
interface MicStream {
  phone?: boolean;
  getTracks(): MediaStreamTrack[];
  getAudioTracks?(): MediaStreamTrack[];
}
export interface VSettings {
  /** 4.9.23: outros nomes que também chamam (ex.: "Jarvis" para quem tem a voz do J.A.R.V.I.S.). */
  alt?: string[];
  /** Como o "Jarvis" já foi ouvido no "Ensinar o Jarvis". */
  altHeard?: string[];
  /** 4.9.23: gravações do chamado por voz (o main entrega abertas). */
  voiceprints?: VoicePrints | string | null;
  name?: string;
  variants?: string[];
  music?: boolean;
  sens?: string;
  micId?: string;
  echo?: boolean;
  noise?: boolean;
  agc?: boolean;
  stt?: string;
  chime?: boolean;
  bargeIn?: boolean;
  bargeFull?: boolean;
  dictation?: boolean;
  perf?: boolean;
  learnOn?: boolean;
  [k: string]: unknown;
}
export interface VoiceOpts {
  getSettings?: () => VSettings;
  onError?: ((m: string) => void) | undefined;
  onState?: ((s: string) => void) | undefined;
  onWake?: ((said: boolean) => void) | undefined;
  onWakeEarly?: (() => void) | undefined;
  onWakeMiss?: (() => void) | undefined;
  onHeard?: ((t: string, free?: boolean) => void) | undefined;
  onAnyPartial?: ((p: string) => void) | undefined;
  onPartial?: ((t: string, a?: boolean, b?: boolean) => void) | undefined;
  onCommand?: ((t: string) => void) | undefined;
  onTimeout?: ((wasFollow: boolean) => void) | undefined;
  onRefining?: ((on: boolean) => void) | undefined;
  onSpeaking?: ((on: boolean) => void) | undefined;
  onBarge?: (() => void) | undefined;
  onMicSwitch?: ((was: string, now: string) => void) | undefined;
  [k: string]: unknown;
}
export interface SpeakOpts {
  /** T20.16: áudio já gravado desta fala (frases prontas); toca no lugar de gerar. */
  clip?: Uint8Array;
  neural?: string;
  style?: string;
  rate?: number;
  pitch?: number;
  volume?: number;
  voiceName?: string;
  tts?: boolean;
  premium?: boolean;
  premiumVoice?: string;
  premiumSpeed?: number;
  [k: string]: unknown;
}
interface Hit {
  conf: number;
  tail: boolean;
  first: number;
  start: number;
  dur: number;
  key: string;
}
interface Audio {
  chunks: Float32Array[];
  sr: number;
}
interface Known {
  text: string;
  voiceAt: number;
  snapLen: number;
}
interface Pending {
  text: string;
  seg: string;
  snapLen: number;
  voiceAt: number;
  until: number;
}
interface FreeFinal {
  t: string;
  w: VWord[] | null;
}

// registro (últimos 400 eventos): KVoice.log
const LOG: { t: number; ev: string; d: string }[] = [];
const dbg = (ev: string, d?: unknown): void => {
  LOG.push({
    t: Math.round(performance.now()),
    ev,
    d: d == null ? '' : String(d).slice(0, 110),
  });
  if (LOG.length > 400) LOG.shift();
};
let model: VModel | null = null,
  rec: VRec | null = null,
  kws: VRec | null = null,
  ctx: AudioContext | null = null,
  stream: MicStream | null = null,
  proc: AudioNode | ScriptProcessorNode | null = null,
  loading: Promise<VModel> | null = null;
let clap = false,
  clapDet: Clap | null = null,
  clapCb: ((h: ClapHit) => void) | null = null; // "bater palma 2 vezes inicia a rotina": mantém o microfone ligado (clap.ts)
/** off | wake (esperando o chamado) | talk (ouvindo o pedido) | barge (ouvindo enquanto fala) | listen (ensinar/testar) */
let mode = 'off';
let wakeOn = false,
  speaking = false,
  talkTimer: ReturnType<typeof setTimeout> | undefined,
  opts: VoiceOpts = {},
  followMode = false;
let level = 0,
  micLabel = '',
  paused = false,
  noise = 0.01,
  lastVoiceAt = 0;
const cfg = (): VSettings => (opts.getSettings ? opts.getSettings() : {});
const implicitAlt = (): string[] => {
  const cur = norm(nameOf());
  if (cur === 'openkobi') return ['kobi', 'open kobi'];
  if (cur === 'kobi') return ['openkobi', 'open kobi'];
  return [];
};
const altNames = (): string[] =>
  [...new Set([...(cfg().alt || []), ...implicitAlt()])].filter(
    (a) => a && norm(a) !== norm(nameOf()),
  );
// o detector offline (vocabulário em português) não tem a palavra "Jarvis": ele ouve "Jarbas" ou "já vis". Essas formas
// só ACORDAM; quem confirma que foi "Jarvis" é o reconhecimento na nuvem (então "Jarbas" na TV não dispara)
const ALT_HEARD: Record<string, string[]> = {
  jarvis: ['jarbas', 'jave', 'ja vis', 'javis', 'jarves', 'jarvis'],
  kobi: ['cobi'],
  'open kobi': ['open cobi', 'cobi'],
};
const altHeard = (a: string): string[] => [...(ALT_HEARD[norm(a)] || []), ...(cfg().altHeard || [])];
export function stripAny(t: string, sure?: boolean): { hit: boolean; rest: string; alt?: boolean } {
  const st = stripName(t, nameOf(), sure as boolean);
  if (st.hit) return st;
  for (const a of altNames()) {
    const s2 = stripName(t, a, sure as boolean);
    if (s2.hit) return { ...s2, alt: true };
  }
  return st;
}
/** `wakeMatch` com o nome e, se não bater, com os outros nomes. */
const wakeAny = (p: string, name: string, variants?: string[] | null): ReturnType<typeof wakeMatch> =>
  wakeMatch(p, name, variants) ||
  altNames()
    .map((a) => wakeMatch(p, a, altHeard(a)))
    .find(Boolean) ||
  null;
const nameOf = (): string => cfg().name || 'OpenKobi';
const rate = (): number => (ctx ? ctx.sampleRate : 48000);

// Limpeza: até a 3.5.7 o reconhecedor offline guardava no navegador (IndexedDB) uma cópia do modelo de voz (54 MB) A CADA abertura
// do app, e ao abrir carregava todas na memória (gigas, com o tempo). Agora nada é guardado (ver vosk.js); isto apaga o que ficou.
try {
  indexedDB.deleteDatabase('/vosk');
} catch {
  // sem IndexedDB: nada a limpar
}
async function loadModel(): Promise<VModel> {
  if (model) return model;
  if (loading) return loading;
  const p = (async () => {
    const port = await api.voicePort();
    model = await Vosk.createModel(`http://127.0.0.1:${port}/model.tar.gz`);
    return model;
  })();
  loading = p;
  p.catch(() => {
    loading = null;
  }); // falhou ao carregar: a próxima tentativa começa de novo (antes ficava travado até reabrir o app)
  return p;
}

/* ---- detector do chamado: um reconhecedor offline que só conhece o nome ---- */
// palavras que o modelo offline conhece; carregado só quando precisa
let VOC: Map<string, string> | null = null,
  VOCX: Set<string> | null = null,
  vocLoading: Promise<Map<string, string>> | null = null; // VOC: sem acento → palavra do modelo · VOCX: as palavras do modelo, como estão
function loadVocab(): Promise<Map<string, string>> {
  if (VOC) return Promise.resolve(VOC);
  if (vocLoading) return vocLoading;
  vocLoading = new Promise((res) => {
    const done = (): void => {
      const m = new Map<string, string>(),
        x = new Set<string>();
      try {
        for (const w of String(window.VOSK_WORDS || '').split(' ')) {
          if (!w) continue;
          x.add(w);
          const n = norm(w);
          if (n && !n.includes(' ') && !m.has(n)) m.set(n, w);
        }
      } catch {
        // lista de palavras ilegível: vocabulário vazio
      }
      VOC = m;
      VOCX = x;
      res(m);
    };
    if (window.VOSK_WORDS) {
      done();
      return;
    }
    const s = document.createElement('script');
    s.src = 'vosk-words.js';
    s.onload = done;
    s.onerror = done;
    document.head.appendChild(s);
  });
  return vocLoading;
}
const voc = (): Map<string, string> => VOC as Map<string, string>;
const vocx = (): Set<string> => VOCX as Set<string>;
// palavra do modelo para um pedaço de texto (com ou sem acento)
const vocWord = (t: string): string | null => (vocx().has(t) ? t : voc().get(norm(t)) || null);
// "kobi" não existe no modelo: usa a palavra conhecida que soa igual e se escreve mais parecido ("cobi")
const pxCache = new Map<string, string | null>();
function proxy(tok: string): string | null {
  if (voc().has(tok)) return voc().get(tok) as string;
  if (pxCache.has(tok)) return pxCache.get(tok) as string | null;
  const key = phon(tok);
  let best: string | null = null,
    bd = 99;
  for (const [n, w] of voc()) {
    if (Math.abs(n.length - tok.length) > 2) continue;
    const d = lev(n, tok);
    if (d >= bd || d > 2) continue;
    if (phon(n) === key) {
      best = w;
      bd = d;
    }
  }
  pxCache.set(tok, best);
  return best;
}
let kwsPhr: string[][] = [],
  kwsSig = '',
  kwsFed = 0,
  kwsDec = false,
  kwsCheckAt = 0;
function wakePhrases(): string[][] {
  const s = cfg();
  const name = norm(s.name || 'OpenKobi');
  const out: string[][] = [];
  const add = (ws: string[]): void => {
    const k = ws.join(' ');
    if (ws.length && ws.length <= 4 && !out.some((x) => x.join(' ') === k)) out.push(ws);
  };
  const px = name.split(' ').filter(Boolean).map(proxy);
  if (px.length && px.every(Boolean)) add(px as string[]);
  for (const a of altNames()) {
    const pa = norm(a).split(' ').filter(Boolean).map(proxy);
    if (pa.length && pa.every(Boolean)) add(pa as string[]);
    for (const h of altHeard(a)) {
      const ws = h.split(' ').map(vocWord);
      if (ws.length && ws.every(Boolean)) add(ws as string[]);
    }
  }
  // jeitos aprendidos: o que o reconhecedor offline costuma ouvir quando você chama (ensinado na tela de Voz ou aprendido com o Whisper)
  for (const v of s.variants || []) {
    if (!goodVariant(v, name)) continue;
    const ws = String(v)
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean)
      .filter((w, i, a) => !(FILLERS.has(norm(w)) && i < a.length - 1))
      .map(vocWord);
    if (ws.length && ws.every(Boolean)) add(ws as string[]);
  }
  return out.slice(0, 6);
}
// palavras comuns ("iscas"): sem o Whisper para confirmar, dão ao detector outra saída quando a fala é outra coisa
const DECOYS =
  'a o e é de do da dos das em no na nos nas um uma uns umas que se por para pra pro com sem como mas mais muito pouco bem mal bom boa não sim já só também ainda agora depois antes hoje ontem amanhã sempre nunca aqui ali lá onde quando quem qual quanto porque então tipo assim isso isto esse essa este esta aquele aquela ele ela eles elas eu você vocês nós gente meu minha seu sua nosso nossa tem ter tenho tinha vai vou vamos foi fui era ser sou está estou estava estar fazer faz fez fiz pode posso quer quero queria ver vi olha fala falar falou disse dizer sabe sei acho acha vem veio dar deu dá pegar pega coloca toca abre fecha liga desliga manda passa deixa preciso precisa gosto gosta casa carro coisa coisas dia dias noite tarde manhã hora horas ano anos vez vezes tempo pessoa cara pai mãe filho filha amigo trabalho dinheiro água comida música filme jogo celular computador porta mesa conta contra comigo começa comprar corpo copo código conversa certo certa tudo nada todo toda cada outro outra mesmo mesma novo nova grande pequeno primeiro último dois três quatro cinco seis sete oito nove dez obrigado obrigada desculpa beleza tá né pois aí'.split(
    ' ',
  );
const NEAR_NAME = [
  'desculpe',
  'desculpa',
  'culpa',
  'culpe',
  'cobre',
  'cubo',
  'copo',
  'clube',
  'coube',
  'copie',
  'cuba',
  'combinado',
  'cobrar',
  'cobra',
  'cobertura',
];
// palavras reais que o Whisper escreve quando a pessoa NÃO chamou (usadas para recusar o chamado na confirmação)
// ("coube"/"e coube" fica de fora: é como o Whisper escreve um "Ei, Kobi" de verdade dito rápido)
const REAL_NEAR = new Set(
  NEAR_NAME.filter((w) => w !== 'coube').concat([
    'cobri',
    'cobriu',
    'cubos',
    'copos',
    'clubes',
    'cupom',
    'combi',
    'cubano',
    'cupido',
    'copiei',
    'nobre',
    'pobre',
    'sobre',
    'cabe',
    'coisa',
    'come',
    'cole',
    'colher',
    'curti',
    'curtir',
  ]),
);
function decoysFor(phr: string[][]): string[] {
  const keys: string[] = [];
  for (const p of phr) for (const w of p) keys.push(phon(w));
  const out: string[] = [];
  const seen = new Set(['ei', 'oi']);
  for (const w of DECOYS) {
    if (seen.has(w) || !vocx().has(w)) continue;
    seen.add(w);
    const k = phon(w);
    if (keys.some((key) => lev(k, key) <= 1)) continue;
    out.push(w);
  } // as que soam parecidas com o nome ficam de fora
  return out;
}
function makeKws(): void {
  if (!VOC || !model || !ctx) return;
  const ph = wakePhrases();
  const dec = !cloudOn;
  const sig = ph.map((p) => p.join(' ')).join('|') + '@' + ctx.sampleRate + (dec ? '+iscas' : '');
  if (sig === kwsSig && kws) return;
  kwsSig = sig;
  kwsPhr = ph;
  kwsDec = dec;
  try {
    if (kws) kws.remove();
  } catch {
    // detector já removido
  }
  kws = null;
  kwsFed = 0;
  if (!ph.length) return;
  // com iscas, o nome entra repetido para não perder a vez para as palavras comuns (medido: 12 repetições no total)
  const gram: string[] = [];
  const repeat = dec ? Math.max(3, Math.round(12 / ph.length)) : 1;
  for (let r = 0; r < repeat; r++)
    for (const p of ph) {
      const t = p.join(' ');
      gram.push(t);
      for (const f of ['ei', 'oi']) if (vocx().has(f)) gram.push(f + ' ' + t);
    }
  if (dec) gram.push(...decoysFor(ph));
  // mesmo com a nuvem: palavras do dia a dia que o detector confundia com o nome (cliente: "desculpe" acordava o Kobi)
  else {
    const keys: string[] = [];
    for (const p of ph) for (const w of p) keys.push(phon(w));
    for (const w of NEAR_NAME)
      if (vocx().has(w) && !gram.includes(w) && !keys.some((key) => lev(phon(w), key) <= 1))
        gram.push(w);
  }
  gram.push('[unk]');
  try {
    const k = new model.KaldiRecognizer(ctx.sampleRate, JSON.stringify(gram));
    k.setWords(true);
    kws = k;
    kwsSent = 0;
    kwsGot = 0;
    kwsAsk = 0;
    const got = (): boolean => {
      if (k !== kws) return false;
      kwsGot++;
      return true;
    }; // conta as respostas (e ignora as de um detector já trocado)
    k.on('result', (m) => {
      if (got()) onKwsFinal((m.result && m.result.result) || []);
    });
    k.on('partialresult', (m) => {
      if (got()) onKwsPartial((m.result && m.result.partial) || '');
    });
    k.on('error', () => {
      got();
    });
    dbg('detector', ph.map((p) => p.join(' ')).join(' | ') + (dec ? ' (+iscas)' : ''));
  } catch {
    kws = null;
  }
}
// o rascunho do detector começa com o nome?
function kwsTextHit(p: string): boolean {
  const ws = String(p || '')
    .split(' ')
    .filter(Boolean);
  let i = 0;
  while (i < ws.length && i < 2 && (ws[i] === '[unk]' || FILLERS.has(norm(ws[i])))) i++;
  return kwsPhr.some((ph) => ph.every((w, k) => ws[i + k] === w));
}
// procura o nome no resultado do detector: [{word, conf, start, end}] → { conf, tail, first, start, dur }
// (os tempos são do relógio do detector: segundos de som que ele já recebeu)
function kwsFind(words: VWord[]): Hit | null {
  for (let i = 0; i < words.length; i++) {
    for (const ph of kwsPhr) {
      if (i + ph.length > words.length) continue;
      let ok = true;
      for (let k = 0; k < ph.length; k++)
        if ((words[i + k] as VWord).word !== ph[k]) {
          ok = false;
          break;
        }
      if (!ok) continue;
      let conf = 1;
      for (let k = 0; k < ph.length; k++) conf = Math.min(conf, (words[i + k] as VWord).conf);
      const start = (words[i] as VWord).start,
        end = (words[i + ph.length - 1] as VWord).end;
      // "ei"/"oi" colado antes do nome faz parte do chamado
      let first = start;
      const prev = words[i - 1];
      if (i > 0 && prev && (prev.word === 'ei' || prev.word === 'oi') && start - prev.end < 0.35)
        first = prev.start;
      return {
        conf,
        tail: words.length > i + ph.length,
        first,
        start,
        dur: end - start,
        key: phon(ph.join(' ')),
      };
    }
  }
  return null;
}
// o nome abriu a frase? No meio segundo antes dele não pode ter fala tão alta quanto ele (senão era o meio de uma conversa).
// Um "ei"/"ô" curtinho que o detector não escreveu, estalo ou TV baixa ao fundo passam.
let vlog: [number, number, number][] = []; // [fim do pedaço (s, relógio do detector), duração (s), volume] dos pedaços desta frase
// volume médio da fala durante o nome (0 = esse trecho não é desta frase)
function nameLevel(h: Hit): number {
  let sum = 0,
    n = 0;
  for (const [t, d, l] of vlog)
    if (t > h.start && t - d < h.start + h.dur) {
      sum += l;
      n++;
    }
  return n ? sum / n : 0;
}
function hitOk(h: Hit): boolean {
  if (h.dur < Math.max(0.18, 0.05 * h.key.length)) return false; // rápido demais para ser o nome inteiro
  const lv = nameLevel(h);
  if (!lv) return false; // resultado atrasado de outra frase
  const ref = lv * 0.5;
  let busy = 0;
  const from = h.first - 0.6;
  for (const [t, d, l] of vlog) {
    if (t <= from || t - d >= h.first) continue;
    if (l >= ref) busy += Math.min(t, h.first) - Math.max(t - d, from);
  }
  return busy <= 0.3;
}
// quanto de fala já veio DEPOIS do nome (segundos): diz se a pessoa só chamou ou se já emendou o pedido
function voicedAfter(h: Hit): number {
  const ref = (nameLevel(h) || 0.05) * 0.4;
  const end = h.start + h.dur + 0.05;
  let v = 0;
  for (const [t, d, l] of vlog) if (t - d >= end && l >= ref) v += d;
  return v;
}

/* ---- microfone ---- */
async function startMic(): Promise<boolean> {
  if (stream) return true;
  try {
    await loadModel();
    const s = cfg();
    if (s.micId === 'phone') return await startPhoneMic();
    const ac: MediaTrackConstraints = {
      echoCancellation: s.echo !== false,
      noiseSuppression: s.noise !== false,
      autoGainControl: s.agc !== false,
      channelCount: 1,
    };
    if (s.micId && s.micId !== deadMic) ac.deviceId = { exact: s.micId };
    usingChosen = !!ac.deviceId;
    deadMs = 0;
    chosenAlive = false;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: ac });
    } catch (err) {
      if (!s.micId || (err as Error).name === 'NotAllowedError') throw err;
      delete ac.deviceId;
      stream = await navigator.mediaDevices.getUserMedia({ audio: ac });
    } // microfone escolhido sumiu: usa o padrão
    micLabel = ((stream as MediaStream).getAudioTracks()[0] || { label: '' }).label || '';
    // taxa do próprio aparelho de som (como sempre foi): forçar 16 kHz aqui deu problema em alguns microfones
    ctx = new AudioContext();
    try {
      if (ctx.state === 'suspended')
        ctx.resume().catch(() => {
          // retomada em segundo plano; não bloqueia sem saída de áudio
        });
    } catch {
      // sem retomada: segue
    } // (sem esperar: num PC sem saída de som isso nunca termina)
    const src = ctx.createMediaStreamSource(stream as MediaStream);
    rec = new (model as VModel).KaldiRecognizer(ctx.sampleRate);
    wireRec();
    void loadVocab().then(() => {
      if (ctx && !ua) makeKws();
    });
    await tapMic(src);
    return true;
  } catch (e) {
    if (opts.onError)
      opts.onError(
        e && (e as Error).name === 'NotAllowedError'
          ? 'O Windows bloqueou o microfone. Libere em Configurações → Privacidade → Microfone.'
          : 'Não consegui acessar o microfone.',
      );
    stopMic();
    return false;
  }
}
// Captura do microfone numa linha própria do sistema de som (AudioWorklet). Do jeito antigo (ScriptProcessor), cada vez que a página
// engasgava (desenhando a tela, PC ocupado) o som daquele instante se perdia — medido: página ocupada 0,18 s a cada 0,7 s = 23% da fala
// perdida, e aí nenhum reconhecedor entende. Assim os pedaços esperam na fila e chegam inteiros. Se não der para carregar, vale o jeito antigo.
// (junta o som em pedaços de ~85 ms e manda para a página)
const MIC_CODE =
  'class KobiMic extends AudioWorkletProcessor { constructor(o) { super(); this.size = (o && o.processorOptions && o.processorOptions.size) || 4096; this.b = new Float32Array(this.size); this.n = 0; } ' +
  'process(inputs) { const ch = inputs[0] && inputs[0][0]; if (!ch) return true; const len = ch.length; let i = 0; while (i < len) { const k = Math.min(len - i, this.size - this.n); ' +
  'if (k === len) this.b.set(ch, this.n); else this.b.set(ch.subarray(i, i + k), this.n); this.n += k; i += k; ' +
  'if (this.n === this.size) { this.port.postMessage(this.b, [this.b.buffer]); this.b = new Float32Array(this.size); this.n = 0; } } ' +
  'return true; } } registerProcessor("kobi-mic", KobiMic);';
let micUrl: string | null = null,
  micPath = '';
async function tapMic(src: MediaStreamAudioSourceNode): Promise<void> {
  const c = ctx as AudioContext;
  try {
    if (!c.audioWorklet || typeof AudioWorkletNode === 'undefined')
      throw new Error('sem AudioWorklet');
    if (!micUrl)
      micUrl = URL.createObjectURL(new Blob([MIC_CODE], { type: 'application/javascript' }));
    // no máximo 3 s para carregar: se ficar pendurado, cai no jeito antigo (senão travava o microfone E a fala, que espera o microfone abrir)
    await Promise.race([
      c.audioWorklet.addModule(micUrl),
      new Promise((_, rej) => setTimeout(() => rej(new Error('demorou para carregar')), 3000)),
    ]);
    if (ctx !== c) return; // fecharam o microfone enquanto carregava
    const node = new AudioWorkletNode(c, 'kobi-mic', {
      numberOfInputs: 1,
      numberOfOutputs: 0,
      channelCount: 1,
      channelCountMode: 'explicit',
      processorOptions: { size: Math.round(c.sampleRate * 0.085) },
    });
    let got = 0;
    node.port.onmessage = (e: MessageEvent<Float32Array>) => {
      got++;
      if (ctx === c && proc === node) frame(e.data, c.sampleRate);
    };
    src.connect(node);
    proc = node;
    micPath = 'worklet';
    // segurança: se em 2,5 s não chegou som nenhum por este caminho, volta para o jeito antigo (que sempre funcionou)
    setTimeout(() => {
      if (ctx === c && proc === node && !got) {
        try {
          node.port.onmessage = null;
          src.disconnect(node);
        } catch {
          // nó já desligado
        }
        oldTap(c, src, 'sem som pelo caminho novo');
      }
    }, 2500);
  } catch (err) {
    if (ctx !== c) return;
    oldTap(c, src, String((err && (err as Error).message) || err));
  }
}
function oldTap(c: AudioContext, src: MediaStreamAudioSourceNode, why: string): void {
  const sp = c.createScriptProcessor(c.sampleRate <= 24000 ? 1024 : 4096, 1, 1);
  sp.onaudioprocess = (e) => {
    if (ctx === c) frame(e.inputBuffer.getChannelData(0), e.inputBuffer.sampleRate);
  };
  src.connect(sp);
  sp.connect(c.destination);
  proc = sp;
  micPath = 'antigo';
  dbg('captura', 'jeito antigo: ' + String(why).slice(0, 70));
}
// celular como microfone: o som chega pelo Wi-Fi (16 kHz) e passa pelo mesmo caminho do microfone do PC
let phoneLast = 0;
function phonePcm(b: Uint8Array | ArrayBuffer): void {
  phoneLast = Date.now();
  if (!stream || !stream.phone || !ctx || !rec) return;
  const u8 = b instanceof Uint8Array ? b : new Uint8Array(b);
  const n = u8.byteLength >> 1;
  if (!n) return;
  const dv = new DataView(u8.buffer, u8.byteOffset, n * 2);
  const f = new Float32Array(n);
  for (let i = 0; i < n; i++) f[i] = dv.getInt16(i * 2, true) / 32768;
  frame(f, 16000);
}
if (window.api && api.onPhoneAudio) api.onPhoneAudio(phonePcm as never);
async function startPhoneMic(): Promise<boolean> {
  ctx = new AudioContext({ sampleRate: 16000 });
  rec = new (model as VModel).KaldiRecognizer(16000);
  wireRec();
  void loadVocab().then(() => {
    if (ctx && !ua) makeKws();
  });
  stream = { phone: true, getTracks: () => [] };
  micLabel = '📱 Celular';
  if (Date.now() - phoneLast > 5000 && opts.onError)
    opts.onError(
      '📱 O celular não está mandando som. Abra a aba Microfone no celular e escolha "Só microfone".',
    );
  return true;
}
function stopMic(): void {
  try {
    if (proc && 'port' in proc) (proc as AudioWorkletNode).port.onmessage = null;
  } catch {
    // nó já desligado
  }
  try {
    if (proc) proc.disconnect();
  } catch {
    // nó já desligado
  }
  try {
    if (stream) stream.getTracks().forEach((t) => t.stop());
  } catch {
    // trilhas já paradas
  }
  try {
    if (ctx) void ctx.close();
  } catch {
    // contexto já fechado
  }
  try {
    if (rec) rec.remove();
  } catch {
    // reconhecedor já removido
  }
  try {
    if (kws) kws.remove();
  } catch {
    // detector já removido
  }
  proc = null;
  stream = null;
  ctx = null;
  rec = null;
  kws = null;
  kwsSig = '';
  kwsFed = 0;
  level = 0;
  ua = false;
  ring = [];
  ringLv = [];
  ringLen = 0;
  vlog = [];
  recSent = 0;
  recGot = 0;
  recFlush = 0;
  recT = 0;
  recMap = null;
  recCut = -1;
  recTent = false;
  kwsSent = 0;
  kwsGot = 0;
  kwsAsk = 0;
  releasing = false;
  stretch = 0;
  gapMs = 0;
  micPath = '';
}
// O reconhecedor livre (offline) é o mais pesado: só trabalha quando o texto dele vai ser usado.
//  - esperando o chamado: quem ouve é só o detector (bem mais leve). O livre só entra se não existir detector para o nome;
//  - ouvindo o pedido: só sem Whisper (com Whisper ele é reserva: se a nuvem falhar, a gravação passa por ele na hora);
//  - "interromper" e ensinar/testar: sempre.
// Sem Whisper, ele entra assim que o detector vê o nome abrindo a frase (firstHear): ouve o trecho desde o começo e segue ao vivo,
// então quando você termina de falar o texto já está pronto. O que veio antes do fim do nome sai do texto pelo horário das palavras.
// (No teste do chamado da tela de Voz, sem Whisper, ele também ouve: é o texto que aparece em "ouvi…".)
let recTent = false; // o reconhecedor livre está ouvindo este trecho por causa de um possível chamado
const liveFree = (): boolean =>
  mode === 'barge' ||
  mode === 'listen' ||
  (mode === 'wake' ? !kws || recTent || (!!probe && !cloudOn) : !cloudOn);
// Cada mensagem enviada a um reconhecedor (pedaço de som ou pedido de resultado) volta como exatamente um evento, na ordem.
// Contando os dois lados dá para saber se ele já processou tudo e o que é resto de uma frase anterior.
let recSent = 0,
  recGot = 0,
  recFlush = 0,
  recLast = 0; // livre: enviadas · recebidas · até qual é resto antigo · hora do último evento
let kwsSent = 0,
  kwsGot = 0,
  kwsAsk = 0; // detector: enviadas · recebidas · número do último pedido de resultado
// Relógio do reconhecedor livre: ele marca o horário de cada palavra em segundos de som que já recebeu desde que foi criado.
let recT = 0; // amostras de som já enviadas a ele
let recMap: { rec0: number; det0: number } | null = null; // o mesmo instante no relógio dele e no do detector (para achar nele o fim do nome)
let recCut = -1; // depois de acordar: só valem as palavras ditas depois deste horário (fim do nome); -1 = vale tudo
function recFeed(d: Float32Array, sr: number): void {
  try {
    (rec as VRec).acceptWaveformFloat(d, sr);
    recSent++;
    recT += d.length;
  } catch {
    // reconhecedor fechado no meio
  }
}
// manda o som para os reconhecedores offline (o detector do chamado só ouve enquanto espera o chamado)
function feed(d: Float32Array, sr: number, both: boolean, lv: number): void {
  if (rec && liveFree()) recFeed(d, sr);
  if (both && kws) {
    try {
      kws.acceptWaveformFloat(d, sr);
      kwsSent++;
      kwsFed += d.length;
      vlog.push([kwsFed / sr, d.length / sr, lv]);
      if (vlog.length > 400) vlog.shift();
    } catch {
      // detector fechado no meio
    }
  }
}
// espera o reconhecedor livre terminar o que já recebeu (no máximo max ms; desiste também se ele ficar 0,6 s mudo)
function recIdle(max: number): Promise<void> {
  return new Promise((res) => {
    const t0 = performance.now();
    const tick = (): void => {
      const now = performance.now();
      if (!rec || recGot >= recSent || now - t0 >= max || now - Math.max(recLast, t0) > 600) res();
      else setTimeout(tick, 20);
    };
    tick();
  });
}
// (sem Whisper) o detector viu o nome abrindo este trecho: o reconhecedor livre, que estava parado, recebe o trecho desde o
// começo (com o nome: ele precisa do contexto) e passa a ouvir ao vivo. Se no fim não era o chamado, o que ele ouviu é descartado.
function firstHear(): void {
  if (cloudOn || !rec || !kws || recTent || probe || mode !== 'wake' || !ua) return;
  resetFree();
  const sr = rate();
  const pad = new Float32Array(Math.round(sr * 0.25));
  for (let i = 0; i < pad.length; i++) pad[i] = (Math.random() * 2 - 1) * 0.0003;
  recFeed(pad, sr); // um respiro de quase silêncio antes
  const from = Math.max(0, Math.min(segIdx, utt.length));
  let before = 0;
  for (let i = 0; i < from; i++) before += (utt[i] as Float32Array).length;
  recMap = { rec0: recT / sr, det0: uttT0 + before / sr };
  for (let i = from; i < utt.length; i++) recFeed(utt[i] as Float32Array, sr);
  recTent = true;
}
// (reserva) passa uma gravação pronta pelo reconhecedor offline → texto
function offlineDecode(audio: Audio): Promise<string> {
  return new Promise((res) => {
    let r: VRec | null = null,
      done = false,
      last = performance.now(),
      finals = 0,
      asked = false,
      iv: ReturnType<typeof setInterval> | undefined;
    const parts: string[] = [];
    let partial = '';
    const fin = (): void => {
      if (done) return;
      done = true;
      clearInterval(iv);
      try {
        if (r) r.remove();
      } catch {
        // reconhecedor já removido
      }
      res((parts.join(' ') || partial).replace(/\s+/g, ' ').trim());
    };
    try {
      r = new (model as VModel).KaldiRecognizer(audio.sr);
      r.on('result', (m) => {
        last = performance.now();
        if (asked) finals++;
        const t = ((m.result && m.result.text) || '').trim();
        if (t) parts.push(t);
        partial = '';
      });
      r.on('partialresult', (m) => {
        last = performance.now();
        partial = (m.result && m.result.partial) || partial;
      });
      for (const c of audio.chunks) r.acceptWaveformFloat(c, audio.sr);
      r.retrieveFinalResult();
      asked = true;
      const t0 = performance.now();
      iv = setInterval(() => {
        const now = performance.now();
        if ((finals > 0 && now - last > 250) || now - t0 > 12000) fin();
      }, 60);
    } catch {
      fin();
    }
  });
}
const rms = (d: Float32Array): number => {
  let s = 0;
  for (let i = 0; i < d.length; i += 16) s += (d[i] as number) * (d[i] as number);
  return Math.sqrt(s / (d.length / 16));
};
// Som "sustentado": quantos ms seguidos (em passos de ~10 ms, tolerando buraquinhos de até 20 ms) o som ficou acima do limite.
// Fala tem trechos de 60 ms ou mais (qualquer vogal); clique de mouse, tecla e bipe são mais curtos. O trecho continua de um pedaço para o outro.
let stretch = 0,
  gapMs = 0;
function sustained(d: Float32Array, sr: number, th: number): number {
  const n = Math.max(8, Math.round(sr * 0.01));
  const ms = (n / sr) * 1000;
  const t2 = th * th;
  let best = stretch;
  const step = sr > 24000 ? 4 : 2;
  for (let i = 0; i + n <= d.length; i += n) {
    let s = 0,
      k = 0;
    for (let j = i; j < i + n; j += step) {
      s += (d[j] as number) * (d[j] as number);
      k++;
    }
    if (s / k > t2) {
      stretch += ms + (stretch > 0 ? gapMs : 0);
      gapMs = 0;
      if (stretch > best) best = stretch;
    } else {
      gapMs += ms;
      if (gapMs > 20) {
        stretch = 0;
        gapMs = 0;
      }
    }
  }
  return best;
}

/* ---- cada pedacinho de som (do PC ou do celular) ---- */
let loudMs = 0,
  burstAt = 0,
  lvlEma = 0,
  talkBase = 0,
  uttPeak = 0;
let warm = false,
  pre: Float32Array[] = [],
  preLen = 0;
// microfone escolhido mudo (fone desligado, sem bateria, longe do PC): chega silêncio absoluto, zero.
// Em vez de "fale mais perto" para sempre, troca sozinho para o microfone padrão do Windows e avisa.
let deadMic = '',
  deadMs = 0,
  usingChosen = false,
  chosenAlive = false;
// Vigia do microfone: em alguns PCs a captura "morre" sem avisar (ex.: depois de abrir e fechar as Configurações) e o
// "Ei, Kobi" para de responder até reabrir o app. Se o microfone deveria estar ouvindo e parou de chegar som, reinicia ele sozinho.
let lastFrameAt = 0,
  micFixing = false,
  micRestarts = 0;
async function checkMic(force = false): Promise<void> {
  if (micFixing || !stream || stream.phone || paused) return;
  const want = wakeOn || warm || clap || mode !== 'off';
  if (!want) return;
  const tr = stream.getAudioTracks && stream.getAudioTracks()[0];
  const dead =
    !tr ||
    tr.readyState === 'ended' ||
    (ctx && ctx.state === 'closed') ||
    Date.now() - lastFrameAt > 5000;
  if (ctx && ctx.state === 'suspended') {
    try {
      await ctx.resume();
    } catch {
      // áudio bloqueado: segue com a verificação normal
    }
  }
  if (!dead && !force) return;
  if (!dead && force && Date.now() - lastFrameAt < 1500) return; // está chegando som: tudo certo
  micFixing = true;
  micRestarts++;
  dbg('captura', 'microfone parou: reiniciando');
  const w = wakeOn,
    m = mode;
  try {
    stopMic();
    await new Promise((r) => setTimeout(r, 300));
    if (w || warm || clap || m !== 'off') {
      await startMic();
      if (w && mode === 'off') setMode('wake');
    }
  } catch {
    // falha ao reiniciar microfone: tenta de novo no próximo ciclo
  }
  lastFrameAt = Date.now();
  micFixing = false;
}
setInterval(() => {
  void checkMic(false);
}, 3000);
// ---- chamado pela VOZ GRAVADA (4.9.23, voice.js:1037): compara o som ao vivo com as gravações da pessoa ----
let VM: VoiceDetector | null = null,
  VMsig = '';
function vmSync(): VoiceDetector | null {
  const p = cfg().voiceprints;
  const prints = p && typeof p === 'object' ? p : null;
  const sig = prints?.models ? prints.models.length + ':' + prints.thr : '';
  if (sig !== VMsig) {
    VMsig = sig;
    VM = null;
    if (sig && prints) {
      try {
        VM = Detector();
        VM.set(prints.models.map(unpack), prints.thr);
      } catch {
        VM = null; // gravações estragadas: o chamado por texto continua funcionando
      }
    }
  }
  return VM;
}

/** Gravação de um trecho (até a pessoa parar de falar), para virar modelo ou para o teste. */
interface Capture {
  chunks: Float32Array[];
  sr: number;
  ms: number;
  voiced: number;
  quiet: number;
  noise: number | null;
  max: number;
  done: () => void;
  onChunk?: (b: Float32Array) => void;
}
let CAP: Capture | null = null;
function capFrame(d: Float32Array, sr: number): void {
  const c = CAP as Capture;
  c.sr = sr;
  const copy = Float32Array.from(d);
  c.chunks.push(copy);
  c.onChunk?.(copy);
  const ms = (d.length / sr) * 1000;
  c.ms += ms;
  const lv = rms(d);
  c.noise = c.noise == null ? lv : Math.min(c.noise, lv * 0.5 + c.noise * 0.5);
  const loud = lv > Math.max(0.008, (c.noise || 0.002) * 3);
  if (loud) {
    c.voiced += ms;
    c.quiet = 0;
  } else if (c.voiced > 0) c.quiet += ms;
  if ((c.voiced > 200 && c.quiet > 600) || c.ms > c.max) {
    CAP = null;
    c.done();
  }
}
const capture = (max: number, onChunk?: (c: Capture, b: Float32Array) => void): Promise<Capture> =>
  new Promise((ok) => {
    const c: Capture = { chunks: [], sr: 16000, ms: 0, voiced: 0, quiet: 0, noise: null, max, done: () => ok(c) };
    if (onChunk) c.onChunk = (b) => onChunk(c, b);
    CAP = c;
  });
const releaseMic = (): void => {
  if (!wakeOn && !warm && !clap && mode === 'off') stopMic();
};
async function recordClip(maxMs = 4000): Promise<{ x: Float32Array; sr: number; voiced: number } | null> {
  if (!(await startMic())) return null;
  const c = await capture(maxMs);
  const x = new Float32Array(c.chunks.reduce((a, b) => a + b.length, 0));
  let o = 0;
  for (const b of c.chunks) {
    x.set(b, o);
    o += b.length;
  }
  releaseMic();
  return { x, sr: c.sr, voiced: c.voiced };
}
/** Teste: ouve até `ms` e diz se o som bateu com as gravações (sem acordar de verdade). */
async function vmProbe(
  models: Template[],
  thr: number | undefined,
  ms = 7000,
): Promise<{ ok: boolean; d?: number; thr?: number; best?: number }> {
  if (!(await startMic())) return { ok: false };
  const det = Detector();
  det.set(models, thr);
  let res: VoiceHit | null = null;
  await capture(ms, (c, b) => {
    const h = det.push(b, c.sr);
    if (h && !res) {
      res = h;
      c.ms = c.max + 1;
    }
  });
  releaseMic();
  const r = res as VoiceHit | null;
  return r ? { ok: true, d: r.d, thr: r.thr, best: r.d } : { ok: false, best: det.best, thr: det.limit };
}

function frame(d: Float32Array, sr: number): void {
  lastFrameAt = Date.now();
  level = rms(d);
  if (CAP) capFrame(d, sr);
  if (mode === 'wake' && !confirming) {
    const vm = vmSync();
    if (vm && vm.ready) {
      const h = vm.push(d, sr);
      if (h) {
        dbg('voz-gravada', 'bateu ' + h.d.toFixed(2) + ' / ' + h.thr.toFixed(2));
        wake(true, null, null);
        return;
      }
    }
  }
  if (usingChosen && !stream?.phone) {
    if (level < 1e-7) deadMs += (d.length / sr) * 1000;
    else {
      deadMs = 0;
      chosenAlive = true;
    }
    // fone Bluetooth leva alguns segundos para ligar o microfone (vem silêncio total no começo): antes, com 3 s, ele
    // desistia do microfone escolhido e caía no padrão do Windows (às vezes um microfone virtual mudo, ex.: DroidCam)
    if (deadMs > (chosenAlive ? 3000 : 12000)) {
      const s = cfg(),
        was = micLabel;
      deadMic = s.micId || '';
      usingChosen = false;
      deadMs = 0;
      dbg('micMudo', was);
      setTimeout(() => {
        void (async () => {
          const w = wakeOn,
            m = mode;
          stopMic();
          if (w || warm || clap || m !== 'off') await startMic();
          if (opts.onMicSwitch) opts.onMicSwitch(was, micLabel);
        })();
      }, 0);
      return;
    }
  }
  // nível de ruído do ambiente (sobe devagar, desce rápido)
  noise = level < noise ? noise * 0.9 + level * 0.1 : noise * 0.995 + level * 0.005;
  const now = Date.now();
  const mus = musicOn();
  const fdur = (d.length / sr) * 1000;
  // som de fundo logo que começou a ouvir (música abaixada): sua voz tem que ficar bem acima dele
  lvlEma = lvlEma * 0.8 + level * 0.2;
  if (mode === 'talk' && !holdOn && !talkBase && now - talkStartedAt >= 150)
    talkBase = Math.max(0.005, lvlEma);
  // som de fundo forte quando começou a ouvir (TV, novela, música de outro app): sua voz tem que ficar bem acima dele, como com a música do Kobi
  const bgLoud = mode === 'talk' && talkBase > 0.01;
  const loud =
    level >
    Math.max(
      mus ? 0.03 : 0.012,
      noise * (mus ? 3.5 : 2.6),
      (mus || bgLoud) && mode === 'talk' ? talkBase * 2.5 : 0,
    );
  // fala (mesmo baixa) liga os reconhecedores; estalos curtos (teclado, mouse, bipes) não
  const susMs = sustained(d, sr, Math.max(0.006, noise * 1.8) * 0.85);
  // "voz de verdade" = alto e sustentado (sílabas), não uma batida de bateria
  loudMs = loud ? loudMs + fdur : Math.max(0, loudMs - fdur * 0.5);
  // volume da sua voz nesta frase (cai devagar): TV e conversa ao fundo, bem mais baixas, não seguram a escuta aberta
  uttPeak = Math.max(uttPeak * 0.985, loudMs >= 170 ? lvlEma : 0);
  // depois que você já falou, só som com pelo menos 30% do volume da sua voz segura a escuta aberta (antes 15%: a TV segurava)
  if (loud && level >= uttPeak * (mode === 'talk' && uttVoiced ? 0.3 : 0.15)) lastVoiceAt = now;
  if (loudMs >= 250) {
    burstAt = now;
  }
  // microfone "aquecido" (segurar para falar): guarda o último ~0,8 s, para não perder o começo da frase
  if (warm && (mode === 'off' || mode === 'wake') && !paused && !speaking) {
    pre.push(new Float32Array(d));
    preLen += d.length;
    while (preLen > sr * 0.8 && pre.length > 1) preLen -= (pre.shift() as Float32Array).length;
  }
  // palmas: só quando o Kobi está quieto (sem falar, sem estar ouvindo um pedido)
  if (clap && clapDet) {
    if (speaking || paused || (mode !== 'off' && mode !== 'wake')) clapDet.reset();
    else clapDet.push(d, sr);
  }
  if (paused || releasing || mode === 'off' || (speaking && mode !== 'barge')) return;
  if (mode === 'wake') {
    wakeFrame(d, sr, now, susMs);
    return;
  }
  pushAudio(d);
  feed(d, sr, false, level);
  if (mode === 'talk') talkFrame(now, mus, sr);
}

/* ---- esperando o chamado: só liga os reconhecedores quando alguém fala (PC parado = quase zero de processador) ---- */
let ua = false,
  uaStart = 0,
  uaSoftAt = 0,
  uaAsked = false,
  uaAskedAt = 0,
  ring: Float32Array[] = [],
  ringLv: number[] = [],
  ringLen = 0;
let segIdx = 0,
  segStartAt = 0,
  heldHit: Hit | null = null; // trecho de fala atual (entre pausas): onde começa na gravação, quando começou, e o nome achado nele
let freeFinals: FreeFinal[] = [],
  freePartial = '';
// freeFinals: trechos já fechados pelo reconhecedor livre, { t: texto, w: palavras com horário }
// Texto do reconhecedor livre até agora. Depois de acordar (recCut), só valem as palavras ditas depois do fim do nome:
// as dos trechos fechados vêm com horário (corte exato); o rascunho ainda aberto não tem, então o nome sai dele pelo som.
// o trecho que tem o nome ainda está no rascunho (sem horário)?
const cutPending = (): boolean =>
  recCut >= 0 &&
  !freeFinals.some((f) => f.w && f.w.length && (f.w[f.w.length - 1] as VWord).end >= recCut - 0.05);
function offlineText(): string {
  const parts: string[] = [];
  for (const f of freeFinals) {
    if (recCut >= 0 && f.w) {
      const ws: string[] = [];
      for (const x of f.w) if ((x.start + x.end) / 2 > recCut) ws.push(x.word);
      if (ws.length) parts.push(ws.join(' '));
    } else if (f.t) parts.push(f.t);
  }
  if (freePartial) {
    let p = freePartial;
    if (cutPending()) {
      const st = stripAny(p, true);
      if (st.hit) p = st.rest;
    }
    if (p) parts.push(p);
  }
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}
// zera o reconhecedor livre: o que ele ainda devolver do som antigo é ignorado (não entra na frase seguinte)
function resetFree(): void {
  freeFinals = [];
  freePartial = '';
  recCut = -1;
  if (rec) {
    try {
      rec.retrieveFinalResult();
      recSent++;
    } catch {
      // reconhecedor fechado no meio
    }
    recFlush = recSent;
  }
}
// pede o texto final do que ele já ouviu e espera chegar (o rascunho vem atrasado e sem os horários das palavras)
function freeFinal(max: number): Promise<void> {
  if (!rec) return Promise.resolve();
  try {
    rec.retrieveFinalResult();
    recSent++;
  } catch {
    // reconhecedor fechado no meio
  }
  return recIdle(max);
}
function wakeFrame(d: Float32Array, sr: number, now: number, susMs: number): void {
  const sus = susMs >= 60;
  if (!ua) {
    ring.push(new Float32Array(d));
    ringLv.push(level);
    ringLen += d.length;
    while (ringLen > sr * 0.6 && ring.length > 1) {
      ringLen -= (ring.shift() as Float32Array).length;
      ringLv.shift();
    }
    // de tempos em tempos (em silêncio), confere se o nome ou os jeitos de chamar mudaram e deixa o detector pronto
    if (!sus && now - kwsCheckAt > 3000) {
      kwsCheckAt = now;
      makeKws();
    }
    if (!sus) return;
    // começou uma frase: os reconhecedores entram com o ~0,5 s de antes (não perde a primeira sílaba)
    ua = true;
    uaStart = now;
    uaSoftAt = now;
    uaAsked = false;
    freeFinals = [];
    freePartial = '';
    heldHit = null;
    partHit = 0;
    segIdx = 0;
    segStartAt = now - Math.min(susMs, 500);
    uttPeak = 0;
    if (earlyWake && now - earlyWake > 8000) earlyWake = 0;
    makeKws();
    vlog = [];
    utt = ring;
    uttLen = ringLen;
    ring = [];
    ringLen = 0;
    uttT0 = kwsFed / sr;
    if (rec && liveFree()) resetFree(); // (nome sem detector) o reconhecedor livre começa esta frase do zero
    for (let i = 0; i < utt.length; i++)
      feed(utt[i] as Float32Array, sr, true, ringLv[i] as number);
    ringLv = [];
    return;
  }
  pushAudio(d);
  feed(d, sr, true, level);
  if (sus) {
    uaSoftAt = now;
    if (uaAsked) {
      // voltou a falar depois de uma pausa: começa um trecho novo (o nome pode abrir este trecho)
      if (now - uaAskedAt > 250) {
        heldHit = null;
        partHit = 0;
        freeFinals = [];
        freePartial = '';
        recTent = false;
        segIdx = Math.max(0, utt.length - 5);
        segStartAt = now;
      }
      uaAsked = false; // a próxima pausa pede o resultado de novo
    }
  }
  const sil = now - uaSoftAt;
  if (!uaAsked && sil >= 280) {
    uaAsked = true;
    uaAskedAt = now;
    askWake();
  }
  // O detector já respondeu a esta pausa e não era o chamado (nada pendente): fecha a fala e volta a esperar, guardando o
  // finalzinho como pré-gravação da próxima. (Antes os reconhecedores ficavam ligados mais ~1 s de silêncio depois de cada frase.)
  if (uaAsked && kws && kwsGot >= kwsAsk && !confirming && !heldHit && sil >= 400) {
    endUa(true);
    return;
  }
  if ((sil >= 1200 && !confirming) || sil >= 4000 || now - uaStart > 20000) endUa();
}
// pausa na fala: pede o resultado (o detector responde com a nota de confiança; sem detector, vale o texto do reconhecedor livre)
function askWake(): void {
  if (kws) {
    try {
      kws.retrieveFinalResult();
      kwsSent++;
      kwsAsk = kwsSent;
    } catch {
      // detector fechado no meio
    }
  } else setTimeout(() => judge(null), 200);
  if (rec && liveFree()) {
    try {
      rec.retrieveFinalResult();
      recSent++;
    } catch {
      // reconhecedor fechado no meio
    }
  }
}
// fim desta fala. keep = guarda o finalzinho (até 0,6 s) como pré-gravação: a próxima fala pode começar logo em seguida
function endUa(keep?: boolean): void {
  const r: Float32Array[] = [],
    rl: number[] = [];
  let n = 0;
  if (keep) {
    const max = rate() * 0.6;
    for (
      let i = utt.length - 1, j = vlog.length - 1;
      i >= 0 && n + (utt[i] as Float32Array).length <= max;
      i--, j--
    ) {
      r.unshift(utt[i] as Float32Array);
      rl.unshift(j >= 0 ? (vlog[j] as [number, number, number])[2] : 0);
      n += (utt[i] as Float32Array).length;
    }
  }
  ua = false;
  utt = [];
  uttLen = 0;
  ring = r;
  ringLv = rl;
  ringLen = n;
  freeFinals = [];
  freePartial = '';
  heldHit = null;
  recTent = false;
}

let earlyWake = 0,
  confirming = false,
  confirmTimes: number[] = [],
  partHit = 0;
function onKwsPartial(p: string): void {
  if (mode !== 'wake' || !ua || !p) return;
  if (!(Date.now() - segStartAt < 1500 && kwsTextHit(p))) return;
  partHit = Date.now();
  warmCloud(); // o rascunho do detector tem o nome abrindo este trecho
  firstHear(); // (sem Whisper) o reconhecedor livre já começa a ouvir o pedido
  // acende assim que ouve o nome abrindo a frase (a confirmação vem na pausa)
  if (!earlyWake) {
    earlyWake = Date.now();
    dbg('wakeEarly', p);
    if (opts.onWakeEarly) opts.onWakeEarly();
  }
}
function onKwsFinal(words: VWord[]): void {
  if (mode !== 'wake' || !ua) {
    if (words.length) dbg('detector atrasado', words.map((w) => w.word).join(' '));
    return;
  }
  const hit = kwsFind(words);
  if (words.length)
    dbg('detector?', words.map((w) => w.word + ':' + Math.round(w.conf * 100) / 100).join(' '));
  else if (uaAsked) dbg('detector?', '(nada)');
  if (hit) {
    const ok = hitOk(hit);
    dbg(
      'nome',
      `nota ${hit.conf.toFixed(2)} · ${hit.dur.toFixed(2)} s · ${ok ? 'abriu a frase' : 'no meio da fala (ignorado)'}`,
    );
    if (ok && (!heldHit || hit.conf > heldHit.conf)) {
      heldHit = hit;
      firstHear();
    }
  }
  // certeza total (medido: nenhum acordar falso em frases comuns): acorda na hora, mesmo no meio da frase
  if (
    heldHit &&
    !kwsDec &&
    !confirming &&
    !cfg().music &&
    heldHit.conf >= (phon(nameOf()).length <= 5 ? 0.99 : 0.9)
  ) {
    const h = heldHit;
    heldHit = null;
    wake(!h.tail, null, h);
    return;
  }
  // o detector às vezes responde sozinho no meio da fala: guarda e decide na pausa
  if (uaAsked) {
    const h = heldHit;
    heldHit = null;
    judge(h);
  }
}
// decide se foi o chamado
function judge(hit: Hit | null): void {
  if (mode !== 'wake' || !ua || confirming) return;
  const s = cfg();
  const name = nameOf();
  const strict = !!s.music; // música tocando: mais rigoroso
  const short = phon(name).length <= 5;
  const sens = s.sens || 'normal';
  if (!kws) {
    // sem detector para este nome (não achei no modelo offline um jeito de escrever): compara o texto do reconhecedor livre, como antes
    const free = offlineText();
    if (!free) return;
    wakeSens.sens = strict ? 'strict' : sens;
    const fz = wakeAny(free, name, s.variants || []);
    wakeSens.sens = sens;
    if (!fz) return;
    if (opts.onHeard) opts.onHeard(free, true);
    if (cloudOn && canConfirm()) confirmWake(null);
    else if (!strict || !cloudOn) wake(!fz.rest);
    return;
  }
  if (!hit) {
    // chamado curtinho ("Kobi."): às vezes o detector escreve o nome no rascunho e desiste na hora de fechar. Com Whisper, vale conferir.
    if (
      !kwsDec &&
      !strict &&
      partHit >= segStartAt &&
      Date.now() - segStartAt < 2500 &&
      canConfirm()
    ) {
      partHit = 0;
      confirmWake(null);
    }
    return;
  }
  const free = offlineText();
  if (free && opts.onHeard) opts.onHeard(free, true);
  if (kwsDec) {
    // sem Whisper: o detector (com as iscas) decide sozinho
    const need = strict
      ? 0.9
      : sens === 'strict'
        ? short
          ? 0.8
          : 0.6
        : sens === 'flex'
          ? short
            ? 0.3
            : 0
          : short
            ? 0.6
            : 0.3;
    if (hit.conf >= need) wake(!hit.tail, null, hit);
    return;
  }
  // com Whisper: o detector só propõe; quem confirma é o Whisper
  if (hit.conf < (strict ? 0.6 : 0.3)) return;
  if (strict && !(burstAt && Date.now() - burstAt < 6000)) return;
  if (canConfirm()) confirmWake(hit);
  else if (hit.conf >= (short ? 0.99 : 0.9)) wake(!hit.tail, null, hit); // muitas confirmações seguidas (ou no limite da hora): só com certeza
}
function canConfirm(): boolean {
  const now = Date.now();
  confirmTimes = confirmTimes.filter((t) => now - t < 3600e3);
  return (
    !confirming &&
    confirmTimes.filter((t) => now - t < 60000).length < 8 &&
    confirmTimes.length < 90
  );
}
// o Whisper escreve o que ouviu; se a frase começa com o nome, era o chamado
function confirmWake(hit: Hit | null): void {
  confirming = true;
  confirmTimes.push(Date.now());
  cutFront(Math.max(0, segIdx));
  segIdx = 0; // só o trecho que começa no nome
  const voiceAt = lastVoiceAt;
  const snapLen = snapNow();
  const audio: Audio = { chunks: utt.slice(), sr: rate() };
  dbg('confirma', hit ? 'nota ' + hit.conf.toFixed(2) : 'pelo rascunho');
  const fallback = (): void => {
    // a nuvem falhou: decide pelo detector, só com bastante certeza
    if (mode !== 'wake' || !hit) return;
    const short = phon(nameOf()).length <= 5;
    if (hit.conf >= (short ? 0.99 : 0.9)) wake(!hit.tail, null, hit);
  };
  whisper(audio)
    .then((r) => {
      confirming = false;
      if (mode !== 'wake') return;
      if (!r.ok) {
        fallback();
        return;
      }
      let st: { hit: boolean; rest: string; alt?: boolean } = stripAny(r.text, false);
      const altHit = !!st.alt;
      if (!st.hit && hit && hit.conf >= 0.9) {
        // o detector tinha certeza e o Whisper escreveu uma palavrinha parecida ("Corêa.", "Cobe"): era o nome
        const w = norm(r.text).split(' ').filter(Boolean);
        if (w.length && w.length <= 2 && lev(phon(w.join('')), phon(nameOf())) <= 2)
          st = { hit: true, rest: '' };
      }
      if (!st.hit && hit && hit.conf >= 0.8) {
        // o detector ouviu o nome com boa nota e a nuvem escreveu a primeira palavra de outro jeito ou grudada ("Eikobi", "Kuby"): era o nome
        const raw = String(r.text || '')
          .trim()
          .split(/\s+/);
        const c = phon(raw[0] || '');
        const k = phon(nameOf());
        const tol = k.length >= 4 ? 1 : 0;
        const rest = (n: number): string =>
          raw
            .slice(n)
            .join(' ')
            .replace(/^[\s,.!?:;…-]+/, '')
            .trim();
        // ("Encore, abre o YouTube": o "ei" virou "en" grudado no nome)
        if (
          c &&
          [c, c.replace(/^i+/, ''), c.replace(/^oi/, ''), c.replace(/^(in|im|i)+/, '')].some(
            (x) => x.length >= 2 && lev(x, k) <= tol,
          )
        )
          st = { hit: true, rest: rest(1) };
        // ("E com…": a nuvem separou o "ei" e escreveu só o começo do nome) — só com nota alta do detector
        else if (hit.conf >= 0.9 && raw.length >= 2 && FILLERS.has(norm(raw[0])) && k.length >= 3) {
          const c2 = phon(raw[1]);
          if (
            c2.length >= 2 &&
            c2.length < k.length &&
            c2.slice(0, 2) === k.slice(0, 2) &&
            lev(c2, k) <= 2
          )
            st = { hit: true, rest: rest(2) };
        }
      }
      // jeitos que a pessoa ensinou em "Ensinar meu chamado" (antes só valiam no modo offline): se o Whisper escreveu um deles, é o chamado
      if (!st.hit) {
        const t = norm(r.text);
        const nv = (cfg().variants || [])
          .map(norm)
          .find((v) => v && goodVariant(v, nameOf()) && (t === v || t.startsWith(v + ' ')));
        if (nv) {
          dbg('ensinado', r.text);
          st = {
            hit: true,
            rest: String(r.text || '')
              .trim()
              .split(/\s+/)
              .slice(nv.split(' ').length)
              .join(' ')
              .replace(/^[\s,.!?:;…-]+/, '')
              .trim(),
          };
        }
      }
      // o Whisper escreve certo: se a primeira palavra (tirando "ei", "e"…) é uma palavra de verdade parecida com o nome
      // ("coube", "desculpe", "cobre", "jardins"), a pessoa disse essa palavra, não chamou o Kobi
      if (
        st.hit &&
        !altHit &&
        norm(nameOf()) === 'kobi' &&
        !/^k[oó]b/i.test(norm(r.text).replace(/^((ei|hei|hey|oi|e|a|o|ai|eh|ow|ola|opa) )+/, ''))
      ) {
        const first =
          norm(r.text)
            .split(' ')
            .filter((w) => w && !FILLERS.has(w))[0] || '';
        if (REAL_NEAR.has(first) && first !== norm(nameOf())) {
          dbg('palavra-real', r.text);
          st = { hit: false, rest: '' };
        }
      }
      if (!st.hit) {
        dbg('nao-era', r.text);
        if (earlyWake) {
          earlyWake = 0;
          if (opts.onWakeMiss) opts.onWakeMiss();
        }
        return;
      }
      const gone = !ua;
      if (gone) {
        utt = [];
        uttLen = 0;
      }
      wake(
        false,
        {
          text: r.text,
          voiceAt: gone ? lastVoiceAt : voiceAt,
          snapLen: gone ? 0 : snapLen,
        },
        gone ? null : hit,
      );
    })
    .catch(() => {
      confirming = false;
      fallback();
    });
}
let wakeUtt = false; // a gravação atual ainda começa com o nome (tira do texto depois, comparando pelo som)
let probe: ((ok: boolean) => void) | null = null; // teste do chamado (tela de Voz): só avisa que acordou, sem ouvir pedido
let uttT0 = 0; // em que segundo do relógio do detector começa a gravação atual
let uttBase = 0; // quantos pedaços já saíram do começo da gravação (para marcar "até aqui já foi transcrito" sem errar a conta)
const snapNow = (): number => uttBase + utt.length;
// tira pedaços do começo da gravação (e acerta o relógio)
function cutFront(n: number): void {
  if (n <= 0) return;
  const c = utt.splice(0, n);
  let s = 0;
  for (const x of c) s += x.length;
  uttLen -= s;
  uttT0 += s / rate();
  uttBase += c.length;
}
// tira tudo que veio antes de uma marca (snapNow) da gravação
function cutTo(mark: number): void {
  cutFront(Math.max(0, Math.min(utt.length, mark - uttBase)));
}
// tira da gravação o trecho do nome: o pedido vai para o Whisper sem o "Kobi" na frente (o nome mal entendido não suja mais o texto)
function cutName(hit: Hit | null): boolean {
  if (!hit) return false;
  const sr = rate();
  let left = Math.round((hit.start + hit.dur + 0.03 - uttT0) * sr);
  if (!(left > 0)) return false;
  let n = 0;
  while (n < utt.length && (utt[n] as Float32Array).length <= left) {
    left -= (utt[n] as Float32Array).length;
    n++;
  }
  cutFront(n);
  if (left > 0 && utt.length) {
    utt[0] = (utt[0] as Float32Array).subarray(left);
    uttLen -= left;
    uttT0 += left / sr;
  } // corta no meio do pedaço, exatamente no fim do nome
  return true;
}
// acordou. onlyName = só chamou (espera o pedido); known = texto que o Whisper já escreveu dessa frase; hit = onde o detector achou o nome
function wake(onlyName: boolean, known?: Known | null, hit?: Hit | null): void {
  dbg('wake', known ? 'confirmado: ' + known.text : onlyName ? 'só o nome' : 'com pedido');
  chime();
  warmCloud();
  earlyWake = 0;
  heldHit = null;
  if (probe) {
    const p = probe;
    probe = null;
    p(true);
    return;
  }
  const quiet = Date.now() - uaSoftAt >= 200;
  // já falou alguma coisa depois do nome? (o detector não conta: ele pode responder só "nome" com o pedido já em andamento)
  const said = hit ? voicedAfter(hit) >= 0.15 : !onlyName;
  // (sem Whisper, nome com detector) o reconhecedor livre entra neste trecho, se ainda não tinha entrado,
  // e o texto passa a valer só do fim do nome em diante (pelo horário das palavras)
  let timed = false;
  if (!known && !cloudOn && hit && kws && rec) {
    firstHear();
    if (recTent && recMap) {
      recCut = Math.max(0, recMap.rec0 + (hit.start + hit.dur - recMap.det0));
      timed = true;
    }
  }
  recTent = false;
  ua = false;
  ring = [];
  ringLv = [];
  ringLen = 0;
  followMode = false;
  holdOn = false;
  talkStartedAt = Date.now();
  talkBase = Math.max(0.005, noise);
  spec = null;
  specSeq++;
  specN = 0;
  emptyN = 0;
  pending = null;
  specDoneAt = 0;
  done = [];
  mode = 'talk';
  dbg('mode', 'talk');
  wakeUtt = true;
  uttVoiced = true;
  if (!known) {
    if (timed) {
      wakeUtt = false;
      uttVoiced = said;
      if (!said) loudMs = 0;
    } // sem Whisper: o nome sai do texto pelo horário
    else if (cloudOn && hit && cutName(hit)) {
      wakeUtt = false;
      uttVoiced = said;
      if (!said) loudMs = 0;
    } // com Whisper: o trecho do nome sai da gravação
    else if (!said && quiet) {
      dropUtt(snapNow());
      wakeUtt = false;
      uttVoiced = false;
      loudMs = 0;
    } // só chamou: joga fora o nome e espera o pedido
  }
  if (opts.onWake) opts.onWake(said || !!known);
  if (opts.onState) opts.onState('talk');
  resetTalkTimer();
  if (known) {
    handleTranscript(known.text, known.voiceAt, known.snapLen, false);
    // a frase continua (ou ficou esperando o resto): daqui em diante a gravação vai sem o nome
    if (mode === 'talk' && cloudOn && cutName(hit ?? null)) wakeUtt = false;
  }
}

/* ---- ouvindo o pedido: decide que você terminou pelo silêncio + pelo texto ---- */
let utt: Float32Array[] = [],
  uttLen = 0;
let uttVoiced = false,
  spec: { seq: number } | null = null,
  specSeq = 0,
  specDoneAt = 0,
  specN = 0,
  emptyN = 0,
  pending: Pending | null = null,
  talkStartedAt = 0;
let holdOn = false,
  lastEngine = 'offline',
  cloudOn = false,
  listenRaw = false,
  lastListenAudio: Audio | null = null;
// frase que ainda pede continuação: termina em "e", "de", "para"… ou é só um verbo que precisa de complemento
const CONNECT = new Set(
  'e de do da dos das que pra para pro o a os as um uma com porque mas entao tipo ai no na nos nas em sobre quando se meu minha como qual quais quanto onde mais tambem ou seu sua isso esse essa ate por pelo pela ao aos'.split(
    ' ',
  ),
);
const NEEDS_MORE = new Set(
  'toca tocar abre abrir coloca colocar bota botar poe liga ligar manda mandar pesquisa pesquisar procura procurar cria criar traduz traduzir calcula anota lembra quero queria preciso gostaria pode poderia'.split(
    ' ',
  ),
);
function incomplete(cmd: unknown): boolean {
  const raw = String(cmd || '').trim();
  if (/(,|…|\.\.\.|-)$/.test(raw)) return true;
  const w = norm(raw).split(' ').filter(Boolean);
  if (!w.length) return false;
  if (CONNECT.has(w[w.length - 1] as string)) return true;
  return w.length === 1 && NEEDS_MORE.has(w[0] as string);
}
// P1: silêncio para já mandar transcrever (sem parar de ouvir) · END: silêncio para dar a frase por terminada ·
// P2: quanto esperar quando a frase parece incompleta. Pergunta (termina em "?") encerra assim que o texto chega.
const P1 = (): number => {
  const s = cfg();
  const base = s.dictation ? 800 : s.perf ? 450 : 650;
  return (cloudOn ? base : Math.max(base, 900)) + (specN >= 3 ? 600 : 0);
};
const END = (): number => {
  const s = cfg();
  return s.dictation ? 1600 : s.perf ? 850 : 1150;
};
const P2 = (): number => (cfg().dictation ? 2400 : 1900);
// Trechos já escritos desta frase. Cada pausa fecha um trecho: o que vem depois é transcrito sozinho e emendado no fim
// (o Whisper não precisa reescrever tudo a cada pausa — mais rápido, e o começo da frase não muda nem some).
let done: string[] = [];
function commit(seg: string, mark: number): void {
  if (seg) done.push(seg);
  cutTo(mark);
  wakeUtt = false;
}
function talkFrame(now: number, mus: boolean, sr: number): void {
  if (holdOn) return;
  if (loudMs >= 250) uttVoiced = true;
  // voltou a falar enquanto o texto esperava: o trecho escrito fica guardado e a frase continua
  if (pending && lastVoiceAt > pending.voiceAt + 60) {
    if (cloudOn) commit(pending.seg, pending.snapLen);
    pending = null;
  }
  if (pending && now >= pending.until) {
    const t = pending.text;
    pending = null;
    finalize(t);
    return;
  }
  // limite: 40 s de frase, ou 9 s com música tocando (aí pode ser a letra da música)
  // (com som de fundo forte desde o começo, 15 s: um pedido não passa disso e a TV não segura a escuta por 40 s)
  if (
    (uttLen > sr * (talkBase > 0.01 ? 15 : 40) || (mus && now - talkStartedAt > 9000)) &&
    !spec &&
    !pending
  ) {
    if (uttVoiced) speculate(true);
    else noVoiceEnd();
    return;
  }
  if (
    uttVoiced &&
    !spec &&
    !pending &&
    now - lastVoiceAt >= P1() &&
    lastVoiceAt !== specDoneAt &&
    now - talkStartedAt > 400
  )
    speculate(false);
}
// pausa: manda o que já foi dito para transcrever, sem parar de ouvir
function speculate(force: boolean): void {
  const seq = ++specSeq;
  const voiceAt = lastVoiceAt;
  const snapLen = snapNow();
  spec = { seq };
  specN++;
  const audio: Audio = { chunks: utt.slice(), sr: rate() };
  // sem Whisper: espera o reconhecedor livre terminar de ouvir o que já recebeu. Só pede o texto final (que fecha o trecho) se o nome
  // ainda estiver no rascunho: fechar o trecho bem na hora em que você volta a falar come o começo da palavra seguinte.
  (cloudOn ? Promise.resolve() : cutPending() ? freeFinal(2500) : recIdle(2500))
    .then(() => {
      const off = offlineText();
      dbg('pausa', off);
      return transcribe(audio, off);
    })
    .then((text) => {
      if (spec && spec.seq === seq) spec = null;
      if (mode !== 'talk' || seq !== specSeq) return;
      specDoneAt = voiceAt;
      handleTranscript(text, voiceAt, snapLen, force);
    })
    .catch(() => {
      if (spec && spec.seq === seq) spec = null;
    });
}
function handleTranscript(text: string, voiceAt: number, snapLen: number, force: boolean): void {
  const resumed = lastVoiceAt > voiceAt + 60; // você voltou a falar enquanto ele transcrevia
  let seg = String(text || '').trim();
  let onlyName = false;
  if (!done.length) {
    const st = stripAny(seg, wakeUtt);
    if (st.hit) {
      seg = st.rest;
      onlyName = !seg;
    }
  } // o nome só pode estar no começo da frase
  dbg('texto', (text || '(nada)') + (resumed ? ' [continua]' : ''));
  if (!seg) {
    // só o nome (ou nada que dê para entender) neste trecho: joga fora esse pedaço
    dropUtt(snapLen);
    wakeUtt = false;
    if (resumed) return;
    if (done.length) {
      // o resto da frase já estava escrito: era só barulho depois dela
      const t = done.join(' ');
      const until = voiceAt + END();
      if (!force && until > Date.now() + 30) {
        pending = { text: t, seg: '', snapLen: 0, voiceAt, until };
        return;
      }
      finalize(t);
      return;
    }
    uttVoiced = false;
    loudMs = 0;
    if (!onlyName && ++emptyN >= 3) {
      noVoiceEnd();
      return;
    }
    resetTalkTimer();
    return;
  }
  const cmd = done.concat(seg).join(' ');
  if (opts.onPartial) opts.onPartial(cmd, false, true); // mostra o que entendeu até aqui
  if (resumed && !force) {
    if (cloudOn) commit(seg, snapLen);
    return;
  } // a frase continua: este trecho fica guardado
  if (!force) {
    // o texto chegou antes do silêncio mínimo: guarda e só entrega se você continuar calado (uma pausa de 1 s para pensar não corta a frase)
    const until = voiceAt + (incomplete(cmd) ? P2() : /\?\s*$/.test(cmd) ? 0 : END());
    if (until > Date.now() + 30) {
      pending = { text: cmd, seg, snapLen, voiceAt, until };
      return;
    }
  }
  finalize(cmd);
}
function dropUtt(mark: number): void {
  cutTo(mark);
  resetFree();
}
function finalize(cmd: string): void {
  clearTimeout(talkTimer);
  pending = null;
  spec = null;
  specSeq++;
  wakeUtt = false;
  followMode = false;
  uttVoiced = false;
  done = [];
  takeAudio();
  resetFree(); // (o reconhecedor livre é zerado: o texto deste pedido não pode aparecer no próximo)
  setMode(wakeOn ? 'wake' : 'off');
  void deliver(cmd);
}
// entrega o pedido: aplica o vocabulário já aprendido (na hora) e manda a IA estudar a frase em segundo plano (para aprender)
async function deliver(cmd: string): Promise<void> {
  let t = cmd;
  const cloud = lastEngine !== 'offline';
  const s = cfg();
  const learn = s.learnOn !== false && window.api && api.sttFix;
  try {
    if (learn) t = ((await api.sttFix(cmd, nameOf(), 'apply')) as string) || cmd;
  } catch {
    t = cmd;
  }
  dbg('command', t);
  if (opts.onCommand) opts.onCommand(t);
  try {
    if (learn && cloud)
      (api.sttFix(cmd, nameOf(), 'learn') as Promise<unknown>).catch(() => {
        // aprendizado em segundo plano é opcional
      });
  } catch {
    // aprendizado em segundo plano é opcional
  }
}
// ninguém falou de verdade (só barulho ou música): fecha quieto, sem mandar nada
function noVoiceEnd(): void {
  if (done.length) {
    finalize(done.join(' '));
    return;
  } // já tinha frase escrita: entrega o que foi dito
  clearTimeout(talkTimer);
  pending = null;
  spec = null;
  specSeq++;
  wakeUtt = false;
  uttVoiced = false;
  takeAudio();
  resetFree();
  const wasFollow = followMode;
  followMode = false;
  if (opts.onPartial) opts.onPartial('');
  setMode(wakeOn ? 'wake' : 'off');
  if (opts.onTimeout) opts.onTimeout(wasFollow);
}
function resetTalkTimer(): void {
  clearTimeout(talkTimer);
  if (holdOn) {
    talkTimer = setTimeout(releaseHold, 60000);
    return;
  }
  talkTimer = setTimeout(
    () => {
      if (mode !== 'talk') return;
      if (uttVoiced || spec || pending) {
        resetTalkTimer();
        return;
      } // está falando ou conferindo: quem encerra é o silêncio
      noVoiceEnd();
    },
    followMode ? 6500 : 8000,
  );
}
// "segurar para falar": manda tudo que foi dito enquanto a tecla estava apertada
let releasing = false; // soltou a tecla e está esperando o texto final do reconhecedor livre (o som novo não entra mais nesta frase)
function releaseHold(): void {
  if (!holdOn) return;
  holdOn = false;
  clearTimeout(talkTimer);
  if (mode !== 'talk') return;
  const seq = specSeq;
  const fin = (off: string): void => {
    releasing = false;
    if (mode !== 'talk' || specSeq !== seq) return; // cancelaram (ou começaram outra fala) enquanto esperava
    const au = takeAudio();
    followMode = false;
    wakeUtt = false;
    uttVoiced = false;
    spec = null;
    specSeq++;
    pending = null;
    done = [];
    resetFree();
    setMode(wakeOn ? 'wake' : 'off');
    if (peakOf(au.chunks) < 0.03 && !off) {
      if (opts.onPartial) opts.onPartial('');
      if (opts.onTimeout) opts.onTimeout(false);
      return;
    }
    if (opts.onRefining) opts.onRefining(true);
    transcribe(au, off)
      .then((t) => {
        if (opts.onRefining) opts.onRefining(false);
        const st = stripAny(t, false);
        const cmd = st.hit && st.rest ? st.rest : String(t || '').trim();
        if (!cmd) {
          if (opts.onPartial) opts.onPartial('');
          if (opts.onTimeout) opts.onTimeout(false);
          return;
        }
        void deliver(cmd);
      })
      .catch(() => {
        if (opts.onRefining) opts.onRefining(false);
      });
  };
  if (cloudOn || !rec) {
    fin(offlineText());
    return;
  }
  // sem Whisper: pede o texto final ao reconhecedor livre e espera ele terminar de ouvir
  // (o rascunho chega atrasado: numa frase curta ainda estaria vazio, e a frase se perdia)
  releasing = true;
  void freeFinal(2500).then(() => fin(offlineText()));
}
/* ---- reconhecedor livre (offline): reserva quando não tem Whisper, rascunho na tela e "interromper" ---- */
function wireRec(): void {
  recSent = 0;
  recGot = 0;
  recFlush = 0;
  recT = 0;
  recMap = null;
  recCut = -1;
  recTent = false;
  const r = rec as VRec;
  try {
    r.setWords(true);
  } catch {
    // sem horário por palavra
  } // cada palavra vem com o horário (para tirar do texto o que veio antes do fim do nome)
  // conta cada resposta; false = é de som já descartado (resetFree) ou de um reconhecedor que já foi trocado
  const got = (): boolean => {
    recLast = performance.now();
    return r === rec && ++recGot > recFlush;
  };
  r.on('result', (m) => {
    if (!got()) {
      if (r === rec) freePartial = '';
      return;
    }
    const t = ((m.result && m.result.text) || '').trim();
    if (t) dbg('final', t);
    onFree(t, (m.result && m.result.result) || null);
  });
  r.on('partialresult', (m) => {
    if (got()) onFreePartial((m.result && m.result.partial) || '');
  });
  r.on('error', () => {
    got();
  });
}
function onFreePartial(p: string): void {
  if (p && opts.onAnyPartial) opts.onAnyPartial(p);
  if (mode === 'barge') {
    if (p) maybeBarge(p);
    return;
  }
  if (mode === 'listen') return;
  freePartial = p;
  // sem Whisper: mostra o rascunho enquanto você fala (com Whisper, o texto certo aparece nas pausas)
  if (mode === 'talk' && p && !cloudOn && opts.onPartial) opts.onPartial(offlineText(), false);
  // sem detector para este nome: acende pelo rascunho, como antes
  if (mode === 'wake' && ua && p && !kws && !earlyWake) {
    const s = cfg();
    const nw = norm(p).split(' ').filter(Boolean).length;
    if (nw <= (s.music ? 3 : 4)) {
      wakeSens.sens = s.music ? 'strict' : s.sens || 'normal';
      const h = wakeAny(p, s.name || 'OpenKobi', s.variants || []);
      wakeSens.sens = s.sens || 'normal';
      if (h) {
        earlyWake = Date.now();
        dbg('wakeEarly', p);
        if (opts.onWakeEarly) opts.onWakeEarly();
      }
    }
  }
}
function onFree(t: string, w: VWord[] | null): void {
  if (mode === 'barge') {
    if (t) maybeBarge(t);
    return;
  }
  if (mode === 'listen') {
    const au = takeAudio();
    lastListenAudio = au;
    if (t) {
      if (listenRaw) {
        if (opts.onCommand) opts.onCommand(t);
      } else void finish(t, au);
    }
    return;
  }
  if (t) freeFinals.push({ t, w });
  freePartial = '';
  if (mode === 'wake' && ua && t && uaAsked && !kws) judge(null); // sem detector: o texto livre chegou, confere por ele
}

/* ---- gravação da frase e transcrição na nuvem (Whisper) ---- */
function peakOf(chunks: Float32Array[]): number {
  let p = 0;
  for (const ch of chunks)
    for (let i = 0; i < ch.length; i += 32) {
      const v = Math.abs(ch[i] as number);
      if (v > p) p = v;
    }
  return p;
}
function pushAudio(d: Float32Array): void {
  utt.push(new Float32Array(d));
  uttLen += d.length;
  while (uttLen > rate() * 45 && utt.length > 1) {
    cutFront(1);
    if (segIdx > 0) segIdx--;
  }
}
function takeAudio(): Audio {
  const a = utt,
    sr = rate();
  utt = [];
  uttLen = 0;
  return { chunks: a, sr };
}
// corta o silêncio do começo e do fim (áudio menor = resposta mais rápida e menos chance de "inventar" texto)
function trimAudio({ chunks, sr }: Audio): Audio {
  const th = Math.max(0.012, noise * 2.2);
  let a = 0,
    b = chunks.length - 1;
  const pk = (c: Float32Array): number => {
    let p = 0;
    for (let i = 0; i < c.length; i += 16) {
      const v = Math.abs(c[i] as number);
      if (v > p) p = v;
    }
    return p;
  };
  while (a < b && pk(chunks[a] as Float32Array) < th) a++;
  while (b > a && pk(chunks[b] as Float32Array) < th) b--;
  const pad = Math.max(
    2,
    Math.round((sr * 0.3) / Math.max(1, chunks[0] ? chunks[0].length : 4096)),
  );
  return {
    chunks: chunks.slice(Math.max(0, a - pad), Math.min(chunks.length, b + pad + 1)),
    sr,
  };
}
function toWav({ chunks, sr }: Audio): Uint8Array | null {
  let n = 0;
  for (const c of chunks) n += c.length;
  if (n < sr * 0.3) return null;
  const all = new Float32Array(n);
  let o = 0;
  for (const c of chunks) {
    all.set(c, o);
    o += c.length;
  }
  const ratio = sr / 16000,
    len = Math.floor(n / ratio),
    pcm = new Int16Array(len);
  for (let i = 0; i < len; i++) {
    const a = Math.floor(i * ratio),
      b = Math.min(n, Math.max(a + 1, Math.floor((i + 1) * ratio)));
    let s = 0;
    for (let j = a; j < b; j++) s += all[j] as number;
    const v = Math.max(-1, Math.min(1, s / Math.max(1, b - a)));
    pcm[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
  }
  const buf = new ArrayBuffer(44 + pcm.byteLength),
    dv = new DataView(buf),
    w = (p: number, s: string): void => {
      for (let i = 0; i < s.length; i++) dv.setUint8(p + i, s.charCodeAt(i));
    };
  w(0, 'RIFF');
  dv.setUint32(4, 36 + pcm.byteLength, true);
  w(8, 'WAVE');
  w(12, 'fmt ');
  dv.setUint32(16, 16, true);
  dv.setUint16(20, 1, true);
  dv.setUint16(22, 1, true);
  dv.setUint32(24, 16000, true);
  dv.setUint32(28, 32000, true);
  dv.setUint16(32, 2, true);
  dv.setUint16(34, 16, true);
  w(36, 'data');
  dv.setUint32(40, pcm.byteLength, true);
  new Uint8Array(buf, 44).set(new Uint8Array(pcm.buffer));
  return new Uint8Array(buf);
}
// Whisper (Groq/ChatGPT) no áudio → { text, ok }. ok = false quando a nuvem falhou (aí vale o texto offline)
async function whisper(audio: Audio): Promise<{ text: string; ok: boolean }> {
  if (!window.api || !api.sttCloud) return { text: '', ok: false };
  let wav: Uint8Array | null;
  try {
    wav = toWav(trimAudio(audio));
  } catch {
    wav = null;
  }
  if (!wav) return { text: '', ok: true };
  try {
    const r = (await api.sttCloud(wav, [nameOf(), ...altNames()].join(', '))) as { engine?: string; text?: string } | null;
    if (r && r.engine && r.engine !== 'offline') {
      lastEngine = r.engine;
      return { text: String(r.text || '').trim(), ok: true };
    }
    return { text: '', ok: false };
  } catch {
    return { text: '', ok: false };
  }
}
async function transcribe(audio: Audio, off: string): Promise<string> {
  if (!cloudOn) {
    lastEngine = 'offline';
    return off;
  }
  const r = await whisper(audio);
  if (r.ok) return r.text;
  // a nuvem falhou (sem internet, limite de uso): a gravação passa pelo reconhecedor offline agora
  lastEngine = 'offline';
  dbg('reserva', 'offline');
  try {
    return (await offlineDecode(trimAudio(audio))) || off;
  } catch {
    return off;
  }
}
// (ensinar/testar o chamado) troca o texto offline pelo do Whisper quando tem chave
async function better(voskText: string, audio: Audio, silent?: boolean): Promise<string> {
  if (cfg().stt === 'offline' || !cloudOn) return voskText;
  if (!silent && opts.onRefining) opts.onRefining(true);
  try {
    const r = await whisper(audio);
    return r.ok && r.text ? r.text : voskText;
  } finally {
    if (!silent && opts.onRefining) opts.onRefining(false);
  }
}
const finish = async (voskText: string, audio: Audio): Promise<void> => {
  const t = await better(voskText, audio);
  dbg('command', t);
  if (opts.onCommand) opts.onCommand(t);
};
async function refreshCloud(): Promise<void> {
  try {
    cloudOn = cfg().stt !== 'offline' && !!(window.api && api.sttWhich && (await api.sttWhich()));
  } catch {
    cloudOn = false;
  }
  if (ctx && VOC && !ua) makeKws(); // mudou com/sem Whisper: o detector já fica pronto do jeito certo (não na hora da próxima frase)
}
// abre a conexão com o serviço de voz um pouco antes de precisar (o primeiro pedido depois de um tempo parado sai mais rápido)
let warmAt = 0;
function warmCloud(): void {
  const now = Date.now();
  if (!cloudOn || now - warmAt < 3000) return;
  warmAt = now;
  try {
    if (window.api && api.sttWarm) void api.sttWarm();
  } catch {
    // aquecimento é opcional
  }
}
function setMode(m: string, keep?: boolean): void {
  if (m !== mode) {
    dbg('mode', m);
    if (!keep) {
      utt = [];
      uttLen = 0;
    }
  }
  mode = m;
  if (m === 'wake') {
    ua = false;
    ring = [];
    ringLv = [];
    ringLen = 0;
    heldHit = null;
    recTent = false;
  }
  if (opts.onState) opts.onState(m);
  if (m === 'off' && !wakeOn && !warm && !clap) stopMic();
}
/* ================= fala do Kobi (TTS) ================= */
function chime(): void {
  const s = opts.getSettings ? opts.getSettings() : {};
  if (s.chime === false) return;
  try {
    const c = new AudioContext();
    const t0 = c.currentTime;
    [880, 1320].forEach((f, i) => {
      const o = c.createOscillator(),
        g = c.createGain();
      o.frequency.value = f;
      g.gain.setValueAtTime(0, t0 + i * 0.09);
      g.gain.linearRampToValueAtTime(0.18, t0 + i * 0.09 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + i * 0.09 + 0.18);
      o.connect(g).connect(c.destination);
      o.start(t0 + i * 0.09);
      o.stop(t0 + i * 0.09 + 0.2);
    });
    setTimeout(() => void c.close(), 600);
  } catch {
    // sem áudio: o aviso fica mudo
  }
}
function softChime(): void {
  const s = opts.getSettings ? opts.getSettings() : {};
  if (s.chime === false) return;
  try {
    const c = new AudioContext();
    const t0 = c.currentTime;
    const o = c.createOscillator(),
      g = c.createGain();
    o.frequency.value = 1180;
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(0.07, t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.14);
    o.connect(g).connect(c.destination);
    o.start(t0);
    o.stop(t0 + 0.16);
    setTimeout(() => void c.close(), 400);
  } catch {
    // sem áudio: o aviso fica mudo
  }
}
function voices(): SpeechSynthesisVoice[] {
  return (speechSynthesis.getVoices() || [])
    .filter((v) => /^pt/i.test(v.lang))
    .concat((speechSynthesis.getVoices() || []).filter((v) => !/^pt/i.test(v.lang)));
}
// estilos da voz neural: lengthScale deixa a fala mais lenta e o playbackRate sobe o tom de volta à velocidade normal
// mordomo: grave, calmo e pausado, com um leve brilho "de IA" (eco curtinho metálico + ambiente)
// novos (3.4.2): locutor (voz de rádio encorpada), robotico (robô clássico), esquilo (bem fininha), gigante (bem grossa), radinho (rádio/telefone antigo)
interface VoiceStyle {
  ls: number;
  rate: number;
  ring: number;
  fx?: string;
}
const STYLES: Record<string, VoiceStyle> = {
  robo: { ls: 1.32, rate: 1.32, ring: 0.16 },
  fofo: { ls: 1.2, rate: 1.2, ring: 0 },
  natural: { ls: 1, rate: 1, ring: 0 },
  grave: { ls: 0.9, rate: 0.9, ring: 0 },
  mordomo: { ls: 1.02, rate: 0.92, ring: 0, fx: 'assist' },
  locutor: { ls: 0.97, rate: 0.95, ring: 0, fx: 'host' },
  robotico: { ls: 1.05, rate: 1.0, ring: 0.5, fx: 'metal' },
  esquilo: { ls: 1.5, rate: 1.55, ring: 0 },
  gigante: { ls: 0.8, rate: 0.78, ring: 0, fx: 'host' },
  radinho: { ls: 1, rate: 1, ring: 0, fx: 'phone' },
};
const styleOf = (name: string | undefined): VoiceStyle =>
  (name ? STYLES[name] : undefined) || (STYLES['robo'] as VoiceStyle);
function voiceChain(
  c: AudioContext,
  src: AudioBufferSourceNode,
  st: VoiceStyle,
  out: AudioNode,
): void {
  const dry = c.createGain();
  dry.gain.value = 1 - st.ring;
  if (st.fx === 'host') {
    // locutor: graves encorpados, presença e um compressor para soar "de rádio"
    const body = c.createBiquadFilter();
    body.type = 'lowshelf';
    body.frequency.value = 180;
    body.gain.value = 5;
    const pres = c.createBiquadFilter();
    pres.type = 'peaking';
    pres.frequency.value = 2800;
    pres.Q.value = 0.8;
    pres.gain.value = 3;
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -24;
    comp.ratio.value = 4;
    comp.attack.value = 0.005;
    comp.release.value = 0.2;
    src.connect(body).connect(pres).connect(comp).connect(dry).connect(out);
  } else if (st.fx === 'phone') {
    // radinho: só a faixa de voz de telefone + um leve chiado de saturação
    const hp = c.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 380;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 3200;
    const sh = c.createWaveShaper();
    const n = 1024,
      curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * 2 - 1;
      curve[i] = Math.tanh(2.2 * x) / Math.tanh(2.2);
    }
    sh.curve = curve;
    src.connect(hp).connect(lp).connect(sh).connect(dry).connect(out);
  } else if (st.fx === 'metal') {
    // robô clássico: eco metálico bem curto e realimentado (efeito "lata")
    src.connect(dry).connect(out);
    const d = c.createDelay(0.05);
    d.delayTime.value = 0.006;
    const fb = c.createGain();
    fb.gain.value = 0.55;
    const w = c.createGain();
    w.gain.value = 0.35;
    src.connect(d);
    d.connect(fb).connect(d);
    d.connect(w).connect(out);
  } else if (st.fx === 'assist') {
    const hp = c.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 95;
    const body = c.createBiquadFilter();
    body.type = 'lowshelf';
    body.frequency.value = 220;
    body.gain.value = 3;
    const pres = c.createBiquadFilter();
    pres.type = 'peaking';
    pres.frequency.value = 3200;
    pres.Q.value = 0.9;
    pres.gain.value = 3.5;
    src.connect(hp).connect(body).connect(pres).connect(dry).connect(out);
    // eco metálico curtinho (som de "voz de sistema")
    const d1 = c.createDelay(0.1);
    d1.delayTime.value = 0.011;
    const fb = c.createGain();
    fb.gain.value = 0.32;
    const w1 = c.createGain();
    w1.gain.value = 0.2;
    pres.connect(d1);
    d1.connect(fb).connect(d1);
    d1.connect(w1).connect(out);
    // ambiente leve (sala grande)
    (
      [
        [0.067, 0.11],
        [0.113, 0.07],
        [0.171, 0.045],
      ] as [number, number][]
    ).forEach(([t, g]) => {
      const d = c.createDelay(0.3);
      d.delayTime.value = t;
      const lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 2600;
      const gg = c.createGain();
      gg.gain.value = g;
      pres.connect(d).connect(lp).connect(gg).connect(out);
    });
  } else src.connect(dry).connect(out);
  if (st.ring) {
    const wet = c.createGain();
    wet.gain.value = 0;
    const osc = c.createOscillator();
    osc.frequency.value = 55;
    const depth = c.createGain();
    depth.gain.value = st.ring * 1.6;
    osc.connect(depth).connect(wet.gain);
    src.connect(wet).connect(out);
    osc.start();
  }
}
/** T20.16: URL temporária do MP3 de uma frase pronta (quem usa faz o `revokeObjectURL`). */
export const clipUrl = (audio: Uint8Array): string =>
  URL.createObjectURL(new Blob([audio as BlobPart], { type: 'audio/mpeg' }));

function playClip(clip: Uint8Array, o: SpeakOpts): Promise<boolean> {
  return new Promise((resolve) => {
    const url = clipUrl(clip);
    const audio = new Audio(url);
    audio.volume = o.volume == null ? 1 : Math.max(0, Math.min(1, o.volume as number));
    let fin = false;
    const finish = (ok: boolean) => {
      if (fin) return;
      fin = true;
      audio.pause();
      URL.revokeObjectURL(url);
      if (cur && cur.audio === audio) cur = null;
      if (curDone === stopMe) curDone = null;
      setTimeout(() => {
        if (!cur) speaking = false;
      }, 250);
      resolve(ok);
    };
    const stopMe = () => finish(true);
    audio.onended = () => finish(true);
    audio.onerror = () => finish(false);
    cur = { audio, src: { stop: stopMe }, ctx: { close() {} } };
    curDone = stopMe;
    audio.play().then(
      () => {
        speaking = true;
      },
      () => finish(false),
    );
  });
}

let cur: {
  prem?: string;
  audio?: HTMLAudioElement;
  src: { stop(): void };
  ctx: { close(): unknown };
} | null = null,
  curDone: (() => void) | null = null,
  speakActive = false;
function stop(): void {
  speakActive = false;
  pre = [];
  preLen = 0;
  try {
    speechSynthesis.cancel();
  } catch {
    // sem síntese do sistema
  }
  try {
    if (window.api && api.isMac) void api.macSayStop();
  } catch {
    // sem macOS say
  }
  if (cur) {
    try {
      cur.src.stop();
    } catch {
      // já parou
    }
    try {
      void cur.ctx.close();
    } catch {
      // já fechou
    }
    cur = null;
  }
  if (curDone) {
    const d = curDone;
    curDone = null;
    d();
  }
  speaking = false;
  stoppedAt = performance.now();
  dbg('stop');
  if (opts.onSpeaking) opts.onSpeaking(false);
}
let stoppedAt = 0;
async function playNeuralBuf(u8: Uint8Array, o: SpeakOpts): Promise<boolean> {
  const st = styleOf(o.style);
  const c = new AudioContext();
  const ab = await c.decodeAudioData(
    u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength) as ArrayBuffer,
  );
  const src = c.createBufferSource();
  src.buffer = ab;
  src.playbackRate.value = st.rate * Math.max(0.7, Math.min(1.4, o.pitch || 1));
  const vol = o.volume == null ? 1 : Math.max(0, Math.min(1, o.volume));
  const out = c.createGain();
  out.gain.value = vol;
  out.connect(c.destination);
  voiceChain(c, src, st, out);
  speaking = true;
  cur = { src, ctx: c };
  await new Promise<void>((res) => {
    curDone = res;
    src.onended = () => {
      if (curDone === res) {
        curDone = null;
        res();
      }
    };
    src.start();
  });
  setTimeout(() => {
    if (!cur) speaking = false;
  }, 250);
  try {
    void c.close();
  } catch {
    // já fechou
  }
  cur = null;
  return true;
}
/* ---- voz premium (servidor de voz): o áudio chega em pedaços (mp3) e já começa a tocar ---- */
interface PremEvent {
  id: string;
  type: 'chunk' | 'end' | 'error';
  data?: Uint8Array;
  error?: string;
  code?: number;
}
const PREM = new Map<string, (m: PremEvent) => void>();
let premWired = false;
function wirePremium(): void {
  if (premWired || !window.api || !api.onPremium) return;
  premWired = true;
  api.onPremium((raw) => {
    const m = raw as PremEvent;
    const h = PREM.get(m.id);
    if (h) h(m);
  });
}
// fala no máximo ~520 caracteres (umas 5 frases, ~35 s): frases inteiras que cabem + "O resto está na tela." (o texto inteiro continua na tela)
function fitSpeech(t: string, max = VOZ_MAX_CHARS): string {
  if (t.length <= max) return t;
  const tail = ' O resto está na tela.';
  const lim = max - tail.length;
  let out = '';
  for (const p of t.match(/[^.!?…]+[.!?…]*\s*/g) || [t]) {
    if ((out + p).trim().length > lim) break;
    out += p;
  }
  out =
    out.trim() ||
    t
      .slice(0, lim - 1)
      .replace(/\s+\S*$/, '')
      .replace(/[,;:\s]+$/, '') + '…';
  return out + tail;
}
// true = tocou (inteiro ou parte); false = não saiu nenhum áudio (aí usa a voz padrão). err = motivo
function playPremium(
  text: string,
  o: SpeakOpts,
): Promise<{ ok: boolean; error: string; code: number }> {
  wirePremium();
  if (
    !window.api ||
    !api.premiumSpeak ||
    typeof MediaSource === 'undefined' ||
    !MediaSource.isTypeSupported('audio/mpeg')
  )
    return Promise.resolve({ ok: false, error: 'sem suporte', code: 0 });
  const id = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  return new Promise((resolve) => {
    const audio = new Audio();
    audio.volume = o.volume == null ? 1 : Math.max(0, Math.min(1, o.volume));
    const ms = new MediaSource();
    const url = URL.createObjectURL(ms);
    audio.src = url;
    let sb: SourceBuffer | null = null,
      endReq = false,
      got = false,
      playing = false,
      fin = false,
      err = '',
      code = 0;
    const q: Uint8Array[] = [];
    const finish = (ok: boolean): void => {
      if (fin) return;
      fin = true;
      PREM.delete(id);
      clearTimeout(wd);
      try {
        audio.pause();
      } catch {
        // já parou
      }
      try {
        URL.revokeObjectURL(url);
      } catch {
        // url revogada
      }
      if (cur && cur.prem === id) cur = null;
      if (curDone === stopMe) curDone = null;
      setTimeout(() => {
        if (!cur) speaking = false;
      }, 250);
      resolve({ ok, error: err, code });
    };
    const stopMe = (): void => {
      try {
        void api.premiumStop(id);
      } catch {
        // canal indisponível
      }
      finish(true);
    };
    const pump = (): void => {
      if (!sb || sb.updating || fin) return;
      if (q.length) {
        try {
          sb.appendBuffer(q.shift() as BufferSource);
        } catch {
          err = 'áudio inválido';
          finish(got && playing);
        }
        return;
      }
      if (endReq && ms.readyState === 'open') {
        try {
          ms.endOfStream();
        } catch {
          // stream já encerrada
        }
      }
    };
    ms.addEventListener(
      'sourceopen',
      () => {
        try {
          sb = ms.addSourceBuffer('audio/mpeg');
          sb.addEventListener('updateend', () => {
            if (!playing && got && !fin) {
              playing = true;
              speaking = true;
              audio.play().catch(() => {
                err = 'não tocou';
                finish(false);
              });
            }
            pump();
          });
          pump();
        } catch {
          err = 'sem suporte a mp3';
          finish(false);
        }
      },
      { once: true },
    );
    audio.onended = () => finish(true);
    audio.onerror = () => {
      err = err || 'erro ao tocar';
      finish(playing);
    };
    // segurança: sem nenhum áudio em 7,5 s → voz padrão (o processo principal também desiste com 7 s)
    let wd = setTimeout(() => {
      if (!got) {
        err = 'demorou mais de 7 s';
        try {
          void api.premiumStop(id);
        } catch {
          // canal indisponível
        }
        finish(false);
      }
    }, 7500);
    PREM.set(id, (m) => {
      if (fin) return;
      if (m.type === 'chunk') {
        got = true;
        if (m.data) q.push(m.data);
        pump();
      } else if (m.type === 'end') {
        endReq = true;
        pump();
        clearTimeout(wd);
        wd = setTimeout(() => finish(true), 120000);
      } else if (m.type === 'error') {
        err = m.error || 'falhou';
        code = m.code || 0;
        if (!got) finish(false);
        else {
          endReq = true;
          pump();
        }
      }
    });
    cur = { prem: id, audio, src: { stop: stopMe }, ctx: { close() {} } };
    curDone = stopMe;
    api.premiumSpeak(id, text, o.premiumVoice, o.premiumSpeed || 1).catch(() => {
      err = 'falhou';
      finish(false);
    });
  });
}
let speakSeq = 0,
  speakWarnAt = 0,
  premMsg = '',
  premAt = 0;
async function speak(text: unknown, o: SpeakOpts = {}): Promise<unknown> {
  stop();
  const clean0 = String(text || '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
    .replace(/[*_#`>]/g, '')
    .trim();
  if (!clean0) return;
  const seq = ++speakSeq;
  const startedAt = performance.now();
  speakActive = true;
  dbg('speak', clean0);
  if (opts.onSpeaking) opts.onSpeaking(true); // o botão Parar aparece já, mesmo antes do áudio sair
  bargeStrict = !!(o.premium || o.clip);
  await startBarge(clean0);
  try {
    if (o.clip) {
      const ok = await playClip(o.clip, o);
      if (ok || seq !== speakSeq || stoppedAt > startedAt) return;
    }
    // voz premium ligada: tenta o servidor primeiro; falhou, demorou ou sem crédito → segue para a voz padrão abaixo
    if (o.premium) {
      const r = await playPremium(fitSpeech(clean0), {
        ...o,
        premiumVoice: (o.premiumVoice as string) || VOZ_DEFAULT_VOICE,
      });
      if (r.ok || seq !== speakSeq || stoppedAt > startedAt) return;
      dbg('premium', r.error);
      const msg =
        r.code === 402 || /esgotad/i.test(r.error)
          ? 'Créditos de voz esgotados. Por enquanto falo com a voz padrão.'
          : 'A voz premium não respondeu (' + r.error + '). Falei com a voz padrão.';
      if (msg !== premMsg || Date.now() - premAt > 10 * 60000) {
        premMsg = msg;
        premAt = Date.now();
        if (opts.onError) opts.onError(msg);
      }
    }
    if (o.neural) {
      try {
        const parts = clean0.match(/[^.!?…]+[.!?…]*\s*/g) || [clean0];
        const chunks: string[] = [];
        let acc = '';
        for (const p of parts) {
          acc += p;
          if (acc.length > 40) {
            chunks.push(acc.trim());
            acc = '';
          }
        }
        if (acc.trim()) chunks.push(acc.trim());
        const st = styleOf(o.style);
        const ls = st.ls * (1 / Math.max(0.6, o.rate || 1));
        const synth = (t: string) =>
          api.ttsSynth(t, o.neural as string, ls) as Promise<
            Uint8Array | { error?: string } | null
          >;
        let next = synth(chunks[0] as string);
        let okAny = false;
        for (let i = 0; i < chunks.length; i++) {
          const u8 = await next;
          if (i + 1 < chunks.length) next = synth(chunks[i + 1] as string);
          if (seq !== speakSeq || stoppedAt > startedAt) break;
          if (!u8 || !('byteLength' in u8) || !u8.byteLength) {
            if (!okAny) {
              const errMsg = u8 && 'error' in u8 && u8.error ? u8.error : 'sem áudio';
              throw new Error(errMsg);
            }
            break;
          }
          okAny = true;
          await playNeuralBuf(u8, o);
          if (seq !== speakSeq || stoppedAt > startedAt) break;
        }
        if (okAny) return;
      } catch (e) {
        // volta para a voz do Windows, mas AVISA (antes trocava calado e parecia que a escolha da voz não funcionava)
        const why = String((e && (e as Error).message) || e);
        dbg('neural', why);
        if (Date.now() - speakWarnAt > 10 * 60000) {
          speakWarnAt = Date.now();
          if (opts.onError)
            opts.onError(
              'A voz escolhida não funcionou neste PC (' +
                why +
                '). Por enquanto falo com a voz do Windows.',
            );
        }
      }
    }
    return await speakWindows(clean0, o);
  } finally {
    endBarge();
    dbg('speakEnd');
    if (seq === speakSeq) {
      speakActive = false;
      if (opts.onSpeaking) opts.onSpeaking(false);
    }
  }
}
/* ---- interromper: se a pessoa começa a falar enquanto o Kobi fala, ele para e escuta ---- */
// 4.9.25: com a voz premium o microfone transcrevia a própria voz errado e cortava a fala; aí só interrompe se
// chamar pelo nome ou disser "para/chega/valeu"
let bargeStrict = false;
let bargePrev = 'off',
  sayingWords = new Set<string>();
async function startBarge(text: string): Promise<void> {
  const s = cfg();
  if (!s.bargeIn || mode === 'talk') return;
  if (!(await startMic())) return;
  sayingWords = new Set(
    norm(text)
      .split(' ')
      .filter((w) => w.length > 2),
  );
  bargePrev = mode;
  mode = 'barge';
  utt = [];
  uttLen = 0;
  ua = false;
  resetFree();
}
function endBarge(): void {
  if (mode === 'barge') setMode(bargePrev);
}
function musicOn(): boolean {
  try {
    return !!cfg().music;
  } catch {
    return false;
  }
}
function maybeBarge(p: string): void {
  const w = norm(p).split(' ').filter(Boolean);
  if (musicOn() || !cfg().bargeFull || bargeStrict) {
    const s = cfg();
    wakeSens.sens = 'strict';
    const named = wakeAny(p, s.name || 'OpenKobi', s.variants || []);
    wakeSens.sens = s.sens || 'normal';
    if (!named && !/^(para|pare|chega|valeu|obrigad|brigad|silencio|cala)/.test(w[0] || '')) return;
  }
  if (
    w.length < 2 &&
    !/^(valeu|obrigad|brigad|beleza|chega|para|pare|tchau|ok|show|silencio)/.test(w[0] || '')
  )
    return;
  const long = w.filter((x) => x.length > 2);
  const echo = long.length && long.filter((x) => sayingWords.has(x)).length / long.length >= 0.4;
  if (echo) return; // é a própria voz do Kobi voltando pelo microfone
  dbg('barge', p);
  stop();
  // fica só com o finalzinho da gravação (a sua voz), sem a fala do Kobi
  const sr = rate();
  while (uttLen > sr * 2.5 && utt.length > 1) cutFront(1);
  freeFinals = [];
  freePartial = p;
  done = [];
  mode = 'talk';
  followMode = true;
  wakeUtt = false;
  uttVoiced = true;
  talkStartedAt = Date.now();
  talkBase = 0;
  uttPeak = 0;
  spec = null;
  specSeq++;
  pending = null;
  specN = 0;
  emptyN = 0;
  specDoneAt = 0;
  lastVoiceAt = Date.now();
  if (opts.onBarge) opts.onBarge();
  if (opts.onState) opts.onState('talk');
  if (opts.onPartial) opts.onPartial(cloudOn ? '' : p, cloudOn);
  resetTalkTimer();
}
// Mac: fala com a voz do próprio macOS (comando "say")
async function speakMac(text: string, o: SpeakOpts = {}): Promise<void> {
  speaking = true;
  let done!: () => void;
  const p = new Promise<void>((r) => {
    done = r;
  });
  curDone = done;
  void (api.macSay(text, o.rate || 1.05, o.voiceName || undefined) as Promise<unknown>).then(
    () => {
    if (curDone === done) {
      curDone = null;
      done();
    }
  });
  await p;
  setTimeout(() => {
    speaking = false;
  }, 250);
}
function speakWindows(text: string, o: SpeakOpts = {}): Promise<void> {
  if (window.api && api.isMac) return speakMac(text, o);
  return new Promise<void>((res) => {
    try {
      speechSynthesis.cancel();
      const clean = text;
      if (!clean) {
        res();
        return;
      }
      curDone = res;
      const u = new SpeechSynthesisUtterance(clean);
      const all = voices();
      u.voice =
        all.find((v) => v.name === o.voiceName) || all.find((v) => /^pt-BR/i.test(v.lang)) || null;
      u.lang = (u.voice && u.voice.lang) || 'pt-BR';
      u.rate = o.rate || 1.05;
      u.pitch = o.pitch || 1.1;
      u.volume = o.volume == null ? 1 : Math.max(0, Math.min(1, o.volume));
      speaking = true;
      u.onend = u.onerror = () => {
        setTimeout(() => {
          speaking = false;
        }, 250);
        if (curDone === res) curDone = null;
        res();
      };
      speechSynthesis.speak(u);
    } catch {
      speaking = false;
      res();
    }
  });
}
/** `KVoice.wakeMatch`: a função com a propriedade `sens`, como no original (testes e tela de Voz a ajustam). */
const wakeMatchApi = Object.defineProperty(
  (text: string, name: string, variants?: string[] | null) => wakeMatch(text, name, variants),
  'sens',
  {
    enumerable: true,
    get: (): string | undefined => wakeSens.sens,
    set: (v: string | undefined) => {
      wakeSens.sens = v;
    },
  },
) as ((text: string, name: string, variants?: string[] | null) => { rest: string } | null) & {
  sens?: string;
};
export const KVoice = {
  init(o?: VoiceOpts | null): void {
    opts = o || {};
  },
  beep(): void {
    softChime();
  }, // comando silencioso com a voz premium: só um bipe local (não gasta crédito)
  fitSpeech,
  // quanto da fala premium já saiu (0–1) — o cartão do clima anima no ritmo; null = sem como saber
  progress(): number | null {
    const a = cur && cur.audio;
    if (!a || !(a.duration > 0) || !isFinite(a.duration)) return null;
    return Math.min(1, a.currentTime / a.duration);
  },
  async setWake(on: boolean): Promise<boolean> {
    wakeOn = !!on;
    if (on) void refreshCloud();
    if (on) {
      if (await startMic()) {
        if (mode === 'off') setMode('wake');
      } else wakeOn = false;
    } else if (mode === 'wake') setMode('off');
    else if (mode === 'off' && !warm && !clap) stopMic();
    return wakeOn;
  },
  // o = { followUp: true } -> continuação da conversa: som mais discreto e espera menos; { hold: true } -> segurar para falar
  async talk(o: { followUp?: boolean; hold?: boolean } = {}): Promise<boolean> {
    if (!model && opts.onState) opts.onState('loading');
    void refreshCloud();
    warmCloud();
    if (!(await startMic())) {
      if (opts.onState) opts.onState('off');
      return false;
    }
    followMode = !!o.followUp;
    holdOn = !!o.hold;
    talkBase = 0;
    loudMs = 0;
    uttPeak = 0;
    talkStartedAt = Date.now();
    wakeUtt = false;
    uttVoiced = false;
    spec = null;
    specSeq++;
    pending = null;
    done = [];
    specN = 0;
    emptyN = 0;
    specDoneAt = 0;
    heldHit = null;
    earlyWake = 0;
    setMode('talk');
    utt = [];
    uttLen = 0;
    resetFree();
    // segurando: começa com o pedacinho de antes de apertar (o começo da frase não se perde)
    if (holdOn && warm && pre.length) {
      utt = pre;
      uttLen = preLen;
      for (const c of pre) feed(c, rate(), false, 0);
    }
    pre = [];
    preLen = 0;
    resetTalkTimer();
    if (followMode) softChime();
    else chime();
    return true;
  },
  release(): void {
    releaseHold();
  },
  // foi só um toque no atalho: continua ouvindo normal e termina sozinho quando você parar de falar
  unhold(): void {
    if (mode !== 'talk' || !holdOn) return;
    holdOn = false;
    resetTalkTimer();
  },
  // segurar para falar: deixa o microfone pronto (só fica no PC; nada é enviado enquanto você não aperta)
  async setWarm(on: boolean): Promise<void> {
    on = !!on;
    if (on === warm) return;
    warm = on;
    pre = [];
    preLen = 0;
    if (on) {
      if (!(await startMic())) warm = false;
    } else if (mode === 'off' && !wakeOn && !clap) stopMic();
  },
  // duas palmas → cb(). Liga o microfone (mesmo com o "Ei, Kobi" desligado); 30 s de descanso entre um disparo e outro
  recordClip,
  vmProbe,
  async setClap(on: boolean, cb?: ((h: ClapHit) => void) | null): Promise<boolean> {
    on = !!on;
    if (cb) clapCb = cb;
    if (on === clap) return clap;
    clap = on;
    if (on) {
      clapDet = createClap({
        cooldownMs: 30000,
        onClap: (h) => {
          dbg('palmas', 'duas palmas (' + h.gap.toFixed(2) + ' s)');
          try {
            if (clapCb) clapCb(h);
          } catch {
            // callback de palmas falhou
          }
        },
      });
      if (!(await startMic())) {
        clap = false;
        clapDet = null;
      }
    } else {
      clapDet = null;
      if (mode === 'off' && !wakeOn && !warm) stopMic();
    }
    return clap;
  },
  // frase que chegou de fora (microfone do celular): segue o mesmo caminho de uma frase falada aqui
  inject(t: string): void {
    if (mode === 'talk') {
      clearTimeout(talkTimer);
      holdOn = false;
      followMode = false;
      pending = null;
      done = [];
      spec = null;
      specSeq++;
      wakeUtt = false;
      uttVoiced = false;
      setMode(wakeOn ? 'wake' : 'off');
    }
    if (opts.onCommand) opts.onCommand(t);
  },
  get holding(): boolean {
    return holdOn && mode === 'talk';
  },
  cancel(): void {
    clearTimeout(talkTimer);
    followMode = false;
    holdOn = false;
    pending = null;
    done = [];
    spec = null;
    specSeq++;
    wakeUtt = false;
    uttVoiced = false;
    setMode(wakeOn ? 'wake' : 'off');
  },
  get following(): boolean {
    return followMode && mode === 'talk';
  },
  // ouve uma frase (para ensinar o chamado / testar)
  // onPart(texto parcial) mostra o que está ouvindo enquanto a pessoa fala
  // raw = true: devolve o texto do reconhecimento offline (usado para ensinar/testar o chamado)
  async listenOnce(
    ms = 6000,
    onPart?: ((t: string) => void) | null,
    raw?: boolean,
  ): Promise<string | null> {
    if (!(await startMic())) return null;
    listenRaw = !!raw;
    await refreshCloud();
    return new Promise<string>((res) => {
      const prevMode = mode;
      const prevCb = opts.onCommand,
        prevPart = opts.onAnyPartial;
      let fin1 = false,
        last = '';
      const fin = (t: string): void => {
        if (fin1) return;
        fin1 = true;
        opts.onCommand = prevCb;
        opts.onAnyPartial = prevPart;
        clearTimeout(tm);
        clearTimeout(talkTimer);
        mode = prevMode === 'talk' ? 'off' : prevMode;
        ua = false;
        utt = [];
        uttLen = 0;
        if (mode === 'off' && !wakeOn && !clap) stopMic();
        res(t || last);
      };
      opts.onCommand = (t) => fin(t);
      opts.onAnyPartial = (p) => {
        last = p;
        if (onPart)
          onPart(cloudOn && !raw ? '🎙️ Ouvindo… (escrevo quando você parar de falar)' : p);
      };
      ua = false;
      utt = [];
      uttLen = 0;
      pending = null;
      done = [];
      spec = null;
      specSeq++;
      resetFree();
      mode = 'listen';
      const tm = setTimeout(() => fin(''), ms);
      // modo 'listen': o resultado final vem pelo reconhecedor livre (onFree)
    });
  },
  // teste de verdade do chamado (tela de Voz): liga o mesmo detector que fica ouvindo no dia a dia e diz se acordou
  // → { ok, heard } · null se o microfone não abriu
  async wakeProbe(
    ms = 8000,
    onPart?: ((t: string) => void) | null,
  ): Promise<{ ok: boolean; heard: string } | null> {
    if (!(await startMic())) return null;
    await refreshCloud();
    await loadVocab();
    return new Promise((res) => {
      const prevMode = mode;
      const prevHeard = opts.onHeard,
        prevPart = opts.onAnyPartial,
        prevEarly = opts.onWakeEarly;
      let fin1 = false,
        heard = '';
      const fin = (ok: boolean): void => {
        if (fin1) return;
        fin1 = true;
        clearTimeout(tm);
        probe = null;
        opts.onHeard = prevHeard;
        opts.onAnyPartial = prevPart;
        opts.onWakeEarly = prevEarly;
        ua = false;
        utt = [];
        uttLen = 0;
        heldHit = null;
        earlyWake = 0;
        mode = prevMode === 'talk' || prevMode === 'listen' ? 'off' : prevMode;
        if (mode === 'off' && !wakeOn && !warm && !clap) stopMic();
        res({ ok, heard });
      };
      opts.onHeard = (t) => {
        heard = t;
      };
      opts.onAnyPartial = (p) => {
        heard = p;
        if (onPart) onPart(p);
      };
      opts.onWakeEarly = () => {};
      probe = fin;
      ua = false;
      ring = [];
      ringLv = [];
      ringLen = 0;
      utt = [];
      uttLen = 0;
      heldHit = null;
      mode = 'wake';
      const tm = setTimeout(() => fin(false), ms);
    });
  },
  // reinicia o microfone (depois de trocar de microfone ou filtros)
  // trocou o microfone na tela: dá outra chance a ele (antes, um microfone marcado como "mudo" nunca mais era usado até reabrir o Kobi)
  restart(): void {
    const w = wakeOn,
      m = mode;
    deadMic = '';
    stopMic();
    if (w || warm || clap || m !== 'off') void startMic();
  },
  micCheck(force?: boolean): Promise<void> {
    return checkMic(!!force);
  },
  get micRestarts(): number {
    return micRestarts;
  },
  _testKill(): void {
    try {
      stream?.getTracks?.().forEach((t) => t.stop());
    } catch {
      // ignorado em teste
    }
  }, // só para testes
  async devices(): Promise<{ id: string; label: string }[]> {
    try {
      const l = await navigator.mediaDevices.enumerateDevices();
      return l
        .filter((d) => d.kind === 'audioinput' && d.deviceId !== 'communications')
        .map((d) => ({
          id: d.deviceId === 'default' ? '' : d.deviceId,
          label:
            d.deviceId === 'default'
              ? 'Padrão do Windows — ' + d.label.replace(/^Default - |^Padrão - /i, '')
              : d.label || 'Microfone',
        }))
        .concat([
          {
            id: 'phone',
            label:
              '📱 Celular (pelo Wi-Fi)' + (Date.now() - phoneLast < 5000 ? ' — conectado' : ''),
          },
        ]);
    } catch {
      return [{ id: 'phone', label: '📱 Celular (pelo Wi-Fi)' }];
    }
  },
  get micLabel(): string {
    return micLabel;
  },
  get engine(): string {
    return lastEngine;
  },
  get log(): typeof LOG {
    return LOG;
  },
  // texto certinho (Whisper) do que acabou de ser ouvido no listenOnce; '' se não tiver Whisper
  async transcribeLast(): Promise<string> {
    if (!cloudOn || !lastListenAudio) return '';
    const r = await better('', lastListenAudio, true);
    return r || '';
  },
  resetEarly(): void {
    earlyWake = 0;
  },
  // pausa a escuta deste ouvido (ex.: o painel está ensinando o chamado)
  setPaused(on: boolean): void {
    paused = !!on;
    if (on) {
      clearTimeout(talkTimer);
      pending = null;
      done = [];
      spec = null;
      specSeq++;
      wakeUtt = false;
      uttVoiced = false;
      if (mode === 'talk') setMode(wakeOn ? 'wake' : 'off');
      utt = [];
      uttLen = 0;
      ua = false;
    }
  },
  get cloud(): boolean {
    return cloudOn;
  },
  toWav,
  speak,
  stop,
  voices,
  chime,
  wakeMatch: wakeMatchApi,
  phon,
  loadModel,
  stripName,
  // (testes e microfone do celular) som em PCM 16 bits, 16 kHz, como se viesse do microfone
  feedPcm: phonePcm,
  get speaking(): boolean {
    return speaking || speakActive;
  },
  // está no meio de uma frase que pode ser o chamado (ouvindo ou confirmando)
  get hearing(): boolean {
    return mode === 'wake' && (ua || confirming);
  },
  // (testes) retrato do estado interno
  state(): Record<string, unknown> {
    return {
      // só quando há gravações (assim o resto do estado continua igual ao do original)
      ...(VM
        ? {
            vozGravada: {
              pronta: VM.ready,
              regua: Math.round(VM.limit * 100) / 100,
              melhor: Number.isFinite(VM.best) ? Math.round(VM.best * 100) / 100 : null,
            },
          }
        : {}),
      mode,
      ua,
      confirming,
      cloudOn,
      kws: !!kws,
      iscas: kwsDec,
      phrases: kwsPhr.map((p) => p.join(' ')),
      wakeUtt,
      uttVoiced,
      pending: !!pending,
      spec: !!spec,
      noise: Math.round(noise * 1e4) / 1e4,
      engine: lastEngine,
      confirms: confirmTimes.length,
      captura: stream && stream.phone ? 'celular' : micPath,
      livre: !!rec && liveFree(),
    };
  },
  refreshCloud,
  get mode(): string {
    return mode;
  },
  get level(): number {
    return level;
  },
  get wakeOn(): boolean {
    return wakeOn;
  },
};

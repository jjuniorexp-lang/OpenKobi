/** Aba Voz: microfone, teste do microfone (`runMicProbe`), chamado "Ei, Kobi", ensinar chamado, STT e voz/TTS. */
import { api } from '../../../shared/api-client';
import { runMicProbe } from '../../../shared/setup';
import { esc } from '../../../shared/ui/esc';
import { KVoice } from '../../../shared/voice/engine';
import { $, FMT, P, name, render, rng, sec, setS, sw, toast } from '../ctx';
import { vpCardHTML } from './voice-print';
import type { MicRes, TeachState, TtsStatus, VozContaRes, VozEvent, WakeRes } from '../types';

let micBusy = false;
let wakeBusy = false;
let MIC_RES: MicRes | null = null;
let WAKE_RES: WakeRes | null = null;
let MORDOMO_WAIT = false;
let teachMeter: ReturnType<typeof setInterval> | null = null;
let VSEL_WAIT = '';
let VCFG = '';
let VOZ: VozContaRes | null = null;
let VOZACEITE = true;
let VOZBUY = '';
let VOZOPEN = false;
let hearIdx = -1;

export const hasVoiceServer = (): boolean => !!P.KOBI_SITE;

export function isVozModalOpen(): boolean {
  return VOZOPEN;
}
export function closeVozModal(): void {
  VOZOPEN = false;
  render(true);
}
export function openVozModal(): void {
  if (!hasVoiceServer()) return;
  VOZOPEN = true;
  if (!VOZ || !VOZ.ok) vozLoad();
  render(true);
}
export function setVozAceite(v: boolean): void {
  VOZACEITE = v;
  render(true);
}
export function toggleVcfg(id: string): void {
  VCFG = VCFG === id ? '' : id;
  render(true);
}
export function resetVoiceState(): void {
  VSEL_WAIT = '';
  VCFG = '';
  VOZ = null;
  VOZACEITE = true;
  VOZBUY = '';
  VOZOPEN = false;
  hearIdx = -1;
}
export function onVozEvent(m: VozEvent): void {
  if (m.conta) VOZ = m.conta;
  if (m.gasto && VOZ && VOZ.ok) {
    VOZ.chars = (VOZ.chars || 0) - m.gasto;
    VOZ.falas = Math.floor(Math.max(0, VOZ.chars) / (VOZ.fala || 150));
  }
  if (m.liberada)
    toast(`✅ Voz do J.A.R.V.I.S. liberada! +${Number(m.liberada).toLocaleString('pt-BR')} falas`);
  if (P.tab === 'voice' && (m.conta || m.liberada)) render(true);
}
export async function clearVoiceAudioCache(): Promise<void> {
  await api.vozLimparCache().catch(() => false);
  toast('Áudios em cache apagados');
}

interface MacVoice {
  name: string;
  lang: string;
}
let MACV: MacVoice[] | null = null;

export function reloadMacVoices(): void {
  MACV = null;
  render(true);
}

export function resetMacVoices(): void {
  MACV = null;
}

const TEACH: TeachState = {
  running: false,
  phase: 'idle',
  step: 0,
  N: 4,
  samples: [],
  msg: '',
  testOk: null,
  testHeard: '',
};

export const PCT = (x: number): string => Math.round(x * 100) + '%';
const sens = () => P.S.settings.voice.sens || 'normal';

export function initVoice(): void {
  KVoice.init({
    getSettings: () => {
      const v = P.S.settings.voice;
      return {
        name: name(),
        variants: v.wakeVariants || [],
        sens: v.sens || 'normal',
        learnOn: false,
        dictation: false,
        music: false,
        chime: true,
        micId: v.micId || '',
        noise: v.noise,
        echo: v.echo,
        agc: v.agc,
        stt: v.stt || 'auto',
        voiceprints: v.voiceprints ?? null,
        alt: v.premium && v.jarvisOwned && v.jarvisWake !== false ? ['Jarvis'] : [],
        altHeard: v.jarvisHeard || [],
      };
    },
  });
  if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) {
    navigator.mediaDevices.addEventListener('devicechange', loadMics);
  }
}

export async function loadMics(): Promise<void> {
  P.MICS = await KVoice.devices();
  if (P.tab === 'voice') render(true);
}

export async function loadStt(): Promise<void> {
  [P.KEYS, P.STTW] = await Promise.all([api.aiKeys(), api.sttWhich()]);
  if (P.tab === 'voice' || P.tab === 'brain') render(true);
}

export function loadVoices(): void {
  P.VOICES = KVoice.voices().map((v) => ({ name: v.name, lang: v.lang }));
  if (!P.VOICES.length)
    speechSynthesis.onvoiceschanged = () => {
      P.VOICES = KVoice.voices().map((v) => ({ name: v.name, lang: v.lang }));
      if (P.tab === 'voice') render(true);
    };
}

export function onTtsStatus(x: TtsStatus): void {
  P.TTS = x;
  const waitVoice = VSEL_WAIT ? x.voices?.[VSEL_WAIT] : undefined;
  if (waitVoice?.ready && !(x.job && x.job.busy)) {
    const id = VSEL_WAIT;
    VSEL_WAIT = '';
    void voiceSelect(id);
    return;
  }
  if (VSEL_WAIT && x.job && x.job.error) VSEL_WAIT = '';
  if (MORDOMO_WAIT && x.voices && x.voices.faber && x.voices.faber.ready) {
    MORDOMO_WAIT = false;
    void applyMordomo();
    return;
  }
  if (P.tab === 'voice') render(true);
  if (x.job && x.job.status && x.job.status.startsWith('Voz pronta'))
    toast('Voz pronta! Toque em Usar 🎙️');
}

export async function applyMordomo(): Promise<void> {
  await setS('voice.neural', 'faber');
  await setS('voice.style', 'mordomo');
  await setS('voice.tts', true);
  await setS('ai.personality', 'mordomo');
  render(true);
  toast('Modo assistente ativado 🎩');
  void KVoice.speak(`Às suas ordens, senhor. Sistemas prontos. Em que posso ajudar?`, {
    ...P.S.settings.voice,
    neural: 'faber',
    style: 'mordomo',
  });
}

export function triggerMordomo(): void {
  if (P.TTS && P.TTS.voices && P.TTS.voices.faber && P.TTS.voices.faber.ready) {
    void applyMordomo();
  } else {
    MORDOMO_WAIT = true;
    api.ttsInstall('faber');
    const job = { busy: true, status: 'Baixando a voz…', pct: 0, error: '' };
    P.TTS = P.TTS ? { ...P.TTS, job } : { engineReady: false, voices: {}, job };
    render(true);
  }
}

export async function clearTeachVariants(): Promise<void> {
  await setS('voice.wakeVariants', []);
  Object.assign(TEACH, { phase: 'idle', samples: [], msg: '' });
  render(true);
}

export async function removeTeachVariant(i: number): Promise<void> {
  const l = [...(P.S.settings.voice.wakeVariants || [])];
  l.splice(i, 1);
  await setS('voice.wakeVariants', l);
  render(true);
}

const JARVIS_LINE =
  'Às suas ordens, senhor. J.A.R.V.I.S. online. Todos os sistemas operacionais.';
const VPIC: Record<string, string> = {
  cadu: '🧑',
  faber: '🎩',
  jeff: '😄',
  edresson: '⚡',
  tuga: '⛵',
};
export const JPRESETS: [string, string, [number, number, number]][] = [
  ['classico', '🎩 Clássico', [3, 3, 4]],
  ['sarcastico', '😏 Sarcástico', [8, 6, 4]],
  ['intenso', '🔥 Intenso', [2, 1, 9]],
  ['calmo', '🧘 Calmo', [1, 2, 1]],
  ['engracado', '😄 Engraçado', [5, 9, 5]],
];
const VSTYLES: [string, string][] = [
  ['robo', '🤖 Robozinho'],
  ['fofo', '🥰 Fofinho'],
  ['natural', '🙂 Natural'],
  ['grave', '😎 Grave'],
  ['mordomo', '🎩 Mordomo'],
  ['locutor', '📻 Locutor'],
  ['robotico', '🦾 Robô clássico'],
  ['esquilo', '🐿️ Esquilo'],
  ['gigante', '🗿 Gigante'],
  ['radinho', '☎️ Radinho'],
];

const brl = (n: number): string => 'R$ ' + Number(n).toFixed(2).replace('.', ',');

export function vozLoad(): void {
  if (!hasVoiceServer()) return;
  VOZ = { loading: true };
  void api
    .vozConta()
    .then((c) => {
      VOZ = (c as VozContaRes | null) || { ok: false };
      if (P.tab === 'voice') render(true);
    })
    .catch(() => {
      VOZ = { ok: false };
    });
}

function vozCardBtn(): string {
  if (VOZ === null) vozLoad(); // o saldo aparece no botão mesmo com o balão fechado
  const ok = !!(VOZ && VOZ.ok);
  const f = ok ? Math.max(0, (VOZ && VOZ.falas) || 0) : 0;
  const tem = ok && f > 0;
  return `${tem ? `<small class="vozsaldo">🎙️ ${f.toLocaleString('pt-BR')} falas restantes</small>` : ''}<button class="btn sm ${tem ? '' : 'pri'} vozcard" data-act="vozver">💳 ${tem ? 'Comprar / ver uso' : 'Comprar falas'}</button>`;
}

function vozCreditosHTML(): string {
  if (VOZ === null || (VOZ.esperando && P.S.settings.voice.premium)) vozLoad();
  const opc =
    '<p class="vozfix">A voz premium é opcional. O OpenKobi continua funcionando normalmente sem ela.</p>';
  if (!VOZ || VOZ.loading)
    return '<div class="vozbox"><b>🤖 Créditos do J.A.R.V.I.S.</b><span class="muted">Carregando seus créditos…</span></div>';
  if (!VOZ.ok)
    return `<div class="vozbox"><b>🤖 Créditos do J.A.R.V.I.S.</b><span class="muted">Sem conexão com o servidor agora.</span><button class="btn sm" data-act="vozrefresh">Tentar de novo</button>${opc}</div>`;
  const tot = Math.max(VOZ.total || 0, VOZ.falas || 0);
  const falas = Math.max(0, VOZ.falas || 0);
  const pct = tot ? Math.max(0, Math.min(100, (falas / tot) * 100)) : 0;
  const low = tot > 0 && falas <= tot * 0.1;
  const fmtN = (n: number) => Number(n).toLocaleString('pt-BR');
  const dura = (f: number) => {
    const d = Math.round(f / 30);
    const m = Math.floor(d / 30);
    const r = d % 30;
    return (
      'Dura ~' +
      (m ? m + (m > 1 ? ' meses' : ' mês') + (r ? ' e ' : '') : '') +
      (r || !m ? r + (r === 1 ? ' dia' : ' dias') : '') +
      ' falando com ele todo dia'
    );
  };
  const usadas = Math.max(0, (VOZ.total || 0) - falas);
  const hero = `<div class="vz-hero"><div class="vz-orb"><i></i><b></b></div><div class="vz-ht"><small>VOZ PREMIUM</small><h2>J.A.R.V.I.S.</h2><p>O OpenKobi passa a falar com a voz realista do J.A.R.V.I.S. Pague só pelo que usar — sem mensalidade.</p>
    <div class="vz-hb"><button class="btn sm vz-ouvir" data-vhear="jarvis">▶ Ouvir amostra grátis</button><button class="btn sm vz-ghost" data-act="vozrefresh" title="Atualizar saldo">🔄</button></div></div></div>`;
  const compras = (VOZ.hist || [])
    .slice(0, 3)
    .map(
      (h) =>
        `<div class="vozh-i"><span>${esc(new Date(h.at).toLocaleDateString('pt-BR'))}</span><b>${esc(
          String(h.motivo || '')
            .replace(/\s*\(MP [^)]*\)/, '')
            .replace(/^compra /, 'Compra: '),
        )}</b><em class="${h.falas < 0 ? 'neg' : ''}">${h.falas > 0 ? '+' : ''}${fmtN(h.falas)} falas</em></div>`,
    )
    .join('');
  const saldo = tot
    ? `<div class="vz-saldo"><div class="vz-sn"><b>${fmtN(falas)}</b><span>de ${fmtN(tot)} respostas restantes</span></div><div class="vozbar${low ? ' low' : ''}"><i style="width:${pct.toFixed(1)}%"></i></div>
      <div class="vozuso"><span>✅ Já usou <b>${fmtN(usadas)}</b></span><span>🛒 Comprou <b>${fmtN(VOZ.total || 0)}</b></span></div>
      ${low ? `<span class="tag warn">${falas ? '⚠️ Seus créditos estão acabando.' : 'Créditos esgotados — o OpenKobi segue com a voz normal.'}</span>` : ''}${compras ? `<div class="vozhist"><small>Suas compras</small>${compras}</div>` : ''}</div>`
    : '<div class="vz-saldo vz-novo"><b>Escolha um pacote 👇</b><span>Pagou, liberou: a voz liga sozinha em segundos, sem chave para digitar.</span></div>';
  const L = VOZ.pacotes || [];
  const porFala = (p: { preco: number; falas: number }) => p.preco / p.falas;
  const melhor = L.length ? L.reduce((a, b) => (porFala(b) < porFala(a) ? b : a)) : null;
  const packs = L.map((p, i) => {
    const top = L.length >= 3 && i === 1;
    const badge = top
      ? '<i class="vz-badge">⭐ Mais escolhido</i>'
      : melhor && p.id === melhor.id && L.length > 1
        ? '<i class="vz-badge vz-b2">💎 Melhor preço</i>'
        : '';
    const centavos = (porFala(p) * 100).toFixed(1).replace('.', ',');
    return `<div class="vz-plan${top ? ' top' : ''}">${badge}<span class="vz-pn">${esc(p.nome)}</span><b class="vz-pf">${fmtN(p.falas)}<small> respostas</small></b>
      <div class="vz-pp"><em>${brl(p.preco)}</em><small>${centavos} centavos por resposta</small></div>
      <ul><li>${dura(p.falas)}</li><li>Libera na hora, sem digitar chave</li><li>Não expira</li></ul>
      <button class="vz-cta${top ? ' top' : ''}" data-vozbuy="${esc(p.id)}"${VOZBUY ? ' disabled' : ''}>${VOZBUY === p.id ? '⏳ Abrindo o pagamento…' : 'Comprar ' + esc(p.nome)}</button></div>`;
  }).join('');
  const espera = VOZ.esperando
    ? '<div class="vz-espera">⏳ Esperando o pagamento… quando cair, a voz do J.A.R.V.I.S. liga sozinha (o Pix às vezes leva 1 minuto).</div>'
    : '';
  const bonus = `<div class="vz-bonus"><div class="vz-bh">🎁 Bônus em qualquer pacote</div>
    <div class="vz-bi"><span class="vz-bic">☀️</span><div><b>Protocolo Despertar</b><small>A rotina de bom dia dos vídeos do Instagram, já configurada: sua música começa, o J.A.R.V.I.S. escaneia o clima no mapa, mostra suas tarefas, conta as notícias e te chama para trabalhar.</small></div></div>
    <div class="vz-bi"><span class="vz-bic">🧠</span><div><b>Novas habilidades do J.A.R.V.I.S.</b><small>Vamos lançar habilidades novas com o tempo — quem tem a voz recebe todas de presente, sem pagar nada a mais.</small></div></div>
    <p class="vz-porque">Por que não é de graça? A voz realista é gerada num servidor de voz que cobra por cada fala. Por isso você paga só o que usar — sem mensalidade.</p></div>`;
  return `<div class="vozbox vz2">${hero}${saldo}<div class="vz-plans">${packs}</div>${espera}${bonus}
    <label class="vozok"><input type="checkbox" data-vozaceite${VOZACEITE ? ' checked' : ''}> Entendo que os créditos são consumidos conforme o uso.</label>
    <div class="vz-pay"><span>🔒 Pagamento seguro pelo Mercado Pago</span><span class="vz-mt">Pix</span><span class="vz-mt">Cartão</span><span class="vz-mt">Boleto</span></div>${opc}</div>`;
}

function curVoice(): string {
  const v = P.S.settings.voice;
  const TTS = P.TTS;
  if (v.premium && hasVoiceServer()) return 'jarvis';
  if (api.isMac || !v.neural) return 'sys';
  const entry = TTS && TTS.voices && TTS.voices[v.neural] as { ready?: boolean } | undefined;
  return entry && !entry.ready ? 'sys' : v.neural;
}

function voiceCfgHTML(x: { id: string; name: string }): string {
  const v = P.S.settings.voice as unknown as Record<string, unknown>;
  const n10 = (k: string, d: number) => (v[k] == null ? d : Number(v[k]));
  const head = `<div class="vcfg-h"><b>⚙ Ajustes: ${esc(x.name)}</b><button class="btn sm" data-vcfg="">Fechar</button></div>`;
  if (x.id === 'jarvis') {
    const cur = [n10('jSarc', 3), n10('jHumor', 3), n10('jInten', 4)].join(',');
    return `<div class="vcfg">${head}
      <div class="row" style="flex-wrap:wrap"><div class="lbl"><b>Atalhos</b><span>Um toque ajusta tudo abaixo. Vale para o jeito de responder do J.A.R.V.I.S.</span></div><div class="seg" style="flex-wrap:wrap">${JPRESETS.map(([id, l, p]) => `<button class="${p.join(',') === cur ? 'on' : ''}" data-jpre="${id}">${l}</button>`).join('')}</div></div>
      <div class="row"><div class="lbl"><b>😏 O quão sarcástico</b><span>0 = nada de ironia · 10 = alfinetadas elegantes o tempo todo</span></div>${rng('voice.jSarc', 0, 10, 1, n10('jSarc', 3), FMT.num)}</div>
      <div class="row"><div class="lbl"><b>😄 O quão engraçado</b><span>0 = sério · 10 = piadinhas sempre que der</span></div>${rng('voice.jHumor', 0, 10, 1, n10('jHumor', 3), FMT.num)}</div>
      <div class="row"><div class="lbl"><b>🔥 O quão intenso</b><span>0 = sereno · 10 = energia de missão crítica</span></div>${rng('voice.jInten', 0, 10, 1, n10('jInten', 4), FMT.num)}</div>
      <div class="row"><div class="lbl"><b>⏩ Velocidade da fala</b></div>${rng('voice.premiumSpeed', 0.8, 1.3, 0.05, Number(v['premiumSpeed'] || 1), FMT.x)}</div>
      <div class="row"><div class="lbl"><b>👏 Bater palma 2 vezes inicia a rotina</b><span>Duas palmas seguidas começam o "Bom dia, J.A.R.V.I.S". O microfone fica ligado ouvindo as palmas (funciona mesmo com o "Ei, ${esc(name())}" desligado). Funciona melhor com a música baixa ou parada; depois de disparar, espera 30 s para poder disparar de novo.</span></div>${sw('voice.clap', !!v['clap'])}</div></div>`;
  }
  const style =
    x.id === 'sys'
      ? ''
      : `<div class="row" style="flex-wrap:wrap"><div class="lbl"><b>Estilo</b><span>Toque para ouvir na hora</span></div><div class="seg" style="flex-wrap:wrap">${VSTYLES.map(([s, l]) => `<button class="${((v['style'] as string) || 'robo') === s ? 'on' : ''}" data-vstyle="${x.id}|${s}">${l}</button>`).join('')}</div></div>`;
  return `<div class="vcfg">${head}${style}
    <div class="row"><div class="lbl"><b>⏩ Velocidade</b></div>${rng('voice.rate', 0.6, 1.8, 0.05, Number(v['rate'] || 1), FMT.x)}</div>
    <div class="row"><div class="lbl"><b>🎵 Tom</b><span>Mais alto = voz mais fininha</span></div>${rng('voice.pitch', 0.5, 2, 0.05, Number(v['pitch'] || 1), FMT.x)}</div></div>`;
}

function voiceGridHTML(): string {
  const cur = curVoice();
  const TTS = P.TTS;
  const busy = !!(TTS && TTS.job && TTS.job.busy);
  const L: { id: string; name: string; desc: string; pic: string; tag?: string; ready: boolean }[] = [];
  if (hasVoiceServer())
    L.push({
      id: 'jarvis',
      name: 'J.A.R.V.I.S',
      desc: 'Voz premium realista. Ele também passa a falar como o J.A.R.V.I.S.',
      pic: 'J.A.R.V.I.S',
      tag: 'PREMIUM',
      ready: true,
    });
  if (!api.isMac && TTS && TTS.voices)
    for (const [id, x] of Object.entries(TTS.voices)) {
      const vx = x as { name: string; desc: string; ready?: boolean };
      L.push({
        id,
        name: vx.name,
        desc: vx.desc + ' · grátis, funciona sem internet',
        pic: VPIC[id] || '🗣️',
        ready: !!vx.ready,
      });
    }
  L.push({
    id: 'sys',
    name: api.isMac ? 'Voz do Mac' : 'Voz do Windows',
    desc: 'Já vem no computador, sem baixar nada',
    pic: '💻',
    ready: true,
  });
  const cfgItem = VCFG ? L.find((x) => x.id === VCFG) : undefined;
  return `<div class="vgrid">${L.map((x) => {
    const on = cur === x.id;
    const wait = VSEL_WAIT === x.id && busy;
    const sel = on
      ? '<button class="btn sm" disabled>✓ Em uso</button>'
      : `<button class="btn sm pri" data-vsel="${x.id}"${busy ? ' disabled' : ''}>${wait ? '⏳ ' + ((TTS && TTS.job && TTS.job.pct) || 0) + '%' : x.ready ? 'Selecionar' : 'Baixar e usar'}</button>`;
    const cfgOn = VCFG === x.id;
    return `<div class="vcard${x.id === 'jarvis' ? ' jv' : ''}${on ? ' on' : ''}"><div class="vbtns"><button class="btn sm" data-vhear="${x.id}"${x.ready ? '' : ' disabled title="Baixe a voz primeiro (60 MB)"'}>▶ Ouvir</button>${sel}<button class="btn sm vgear${cfgOn ? ' pri' : ''}" data-vcfg="${x.id}" title="Ajustes desta voz">⚙</button></div>
      <div class="vpic">${x.pic}${x.tag ? `<i class="vtag">${x.tag}</i>` : ''}</div><b>${esc(x.name)}</b><span>${esc(x.desc)}</span>${x.id === 'jarvis' ? vozCardBtn() : ''}</div>`;
  }).join('')}${cfgItem ? voiceCfgHTML(cfgItem) : ''}</div>${TTS && TTS.job && TTS.job.error ? `<div class="row"><span class="tag warn">${esc(TTS.job.error)}</span></div>` : ''}${hasVoiceServer() && VOZOPEN ? `<div class="vozmodal"><div class="vozmodal-c"><button class="btn sm vozx" data-act="vozfechar" title="Fechar">✕</button>${vozCreditosHTML()}</div></div>` : ''}`;
}

export function voiceHear(id: string): unknown {
  const o = { ...P.S.settings.voice };
  if (id === 'jarvis') {
    try {
      const AM = [
        'jarvis-amostra.mp3',
        'jarvis-amostra-2.mp3',
        'jarvis-amostra-3.mp3',
        'jarvis-amostra-4.mp3',
      ];
      hearIdx = (hearIdx + 1) % AM.length;
      const a = new Audio(AM[hearIdx]);
      a.volume = o.volume == null ? 1 : Math.max(0, Math.min(1, o.volume));
      return a.play().catch(() => KVoice.speak(JARVIS_LINE, { ...o, premium: false }));
    } catch {
      return undefined;
    }
  }
  return KVoice.speak(`Oi! Eu sou o ${name()}. Esta é a minha voz.`, {
    ...o,
    premium: false,
    neural: id === 'sys' ? '' : id,
    style: id === o.neural ? o.style : 'natural',
  });
}

export async function voiceSelect(id: string): Promise<void> {
  const v = P.S.settings.voice;
  const a = P.S.settings.ai;
  const TTS = P.TTS;
  if (id === 'jarvis') {
    if (!hasVoiceServer()) return;
    if (
      !(await api.premiumHasKey().catch(() => '')) &&
      (!VOZ || !VOZ.ok || !((VOZ.falas || 0) > 0))
    ) {
      if (!VOZ || !VOZ.ok) vozLoad();
      toast('Escolha um pacote de falas para ativar o J.A.R.V.I.S.');
      VOZOPEN = true;
      render(true);
      return;
    }
    if (a.personality !== 'jarvis')
      await setS('voice.prevPersona', a.personality || 'divertido');
    await setS('voice.premium', true);
    await setS('voice.tts', true);
    await setS('ai.personality', 'jarvis');
    render(true);
    toast('J.A.R.V.I.S ativado');
    void KVoice.speak(JARVIS_LINE, { ...P.S.settings.voice, premium: true });
    return;
  }
  const entry = TTS && TTS.voices && (TTS.voices[id] as { ready?: boolean } | undefined);
  if (id !== 'sys' && entry && !entry.ready) {
    VSEL_WAIT = id;
    api.ttsInstall(id);
    if (TTS) TTS.job = { busy: true, status: 'Baixando a voz…', pct: 0, error: '' };
    render(true);
    return;
  }
  if (v.premium) await setS('voice.premium', false);
  if (a.personality === 'jarvis')
    await setS(
      'ai.personality',
      v.prevPersona && v.prevPersona !== 'jarvis' ? v.prevPersona : 'divertido',
    );
  if (id !== 'sys' && id !== v.neural) await setS('voice.style', 'natural');
  await setS('voice.neural', id === 'sys' ? '' : id);
  await setS('voice.tts', true);
  render(true);
  void KVoice.speak('Oi! Agora eu falo assim. Gostou da minha voz nova?', {
    ...P.S.settings.voice,
    premium: false,
  });
}

export async function vozComprar(pacote: string): Promise<void> {
  if (!hasVoiceServer()) return;
  if (!VOZACEITE) {
    toast('Marque que entende que os créditos são consumidos conforme o uso.');
    return;
  }
  VOZBUY = pacote;
  render(true);
  const r = (await api.vozComprar(pacote).catch(() => null)) as {
    ok?: boolean;
    error?: string;
  } | null;
  VOZBUY = '';
  if (r && r.ok) {
    if (VOZ) VOZ.esperando = true;
    toast('Abrimos o pagamento no navegador. Quando cair, a voz liga sozinha.');
  } else {
    toast('Não deu para abrir o pagamento agora. Tente de novo.');
  }
  render(true);
}

function macVoicesHTML(): string {
  const v = P.S.settings.voice;
  if (MACV === null && !P.IDXING) {
    MACV = [];
    void api
      .macVoices()
      .then((L) => {
        MACV = (L as MacVoice[] | null) || [];
        if (P.tab === 'voice') render(true);
      })
      .catch(() => {
        // ignora erro ao listar vozes do macOS
      });
  }
  const list = MACV || [];
  const pt = list.filter((x) => /^pt/i.test(x.lang));
  const outras = list.filter((x) => !/^pt/i.test(x.lang));
  const opt = (x: MacVoice) =>
    `<option value="${esc(x.name)}"${v.voiceName === x.name ? ' selected' : ''}>${esc(x.name)} (${esc(x.lang)})</option>`;
  return `<div class="row" style="flex-wrap:wrap"><div class="lbl"><b>Voz do Mac</b><span>${list.length ? `${pt.length} voz(es) em português no seu Mac` : 'Procurando as vozes do Mac…'}</span></div>
      <select class="inp" data-selchange="voice.voiceName"><option value="">Automática (Luciana, português)</option>${pt.map(opt).join('')}${outras.length ? `<optgroup label="Outros idiomas">${outras.map(opt).join('')}</optgroup>` : ''}</select><button class="btn sm" data-act="speaktest">▶ Ouvir</button></div>
    <div class="row"><div class="lbl"><b>Quer uma voz mais bonita?</b><span>No Mac, abra <b>Ajustes do Sistema → Acessibilidade → Conteúdo Falado → Voz do Sistema → Gerenciar Vozes</b>, procure <b>Português (Brasil)</b> e baixe a <b>Luciana (Aprimorada)</b> ou a <b>Felipe (Aprimorada)</b>. Depois toque em 🔄 e escolha aqui.</span></div><button class="btn sm" data-act="macvreload">🔄</button></div>
    <div class="row"><div class="lbl"><b>Velocidade</b></div>${rng('voice.rate', 0.6, 1.8, 0.05, v.rate, FMT.x)}</div>`;
}

function ttsSecHTML(): string {
  const v = P.S.settings.voice;
  if (api.isMac) return macVoicesHTML();
  const TTS = P.TTS;
  return `${TTS && TTS.job.busy ? `<div class="row" style="display:block"><b>${esc(TTS.job.status)}</b><div class="prog"><i style="width:${TTS.job.pct}%"></i></div></div>` : ''}
    <div class="row" style="flex-wrap:wrap"><div class="lbl"><b>Estilo</b><span>Para as vozes do PC (Cadu, Faber, Jeff…). Depois de escolher, toque em ▶ Ouvir</span></div><div class="seg" style="flex-wrap:wrap">${[
      ['robo', '🤖 Robozinho fofo'],
      ['fofo', '🥰 Fofinho'],
      ['natural', '🙂 Natural'],
      ['grave', '😎 Grave'],
      ['mordomo', '🎩 Mordomo'],
      ['locutor', '📻 Locutor'],
      ['robotico', '🦾 Robô clássico'],
      ['esquilo', '🐿️ Esquilo'],
      ['gigante', '🗿 Gigante'],
      ['radinho', '☎️ Radinho'],
    ]
      .map(
        ([s, l]) =>
          `<button class="${(v.style || 'robo') === s ? 'on' : ''}" data-set="voice.style" data-v="${s}">${l}</button>`,
      )
      .join('')}<button class="btn sm" data-act="speaktest">▶ Ouvir</button></div></div>
    ${v.neural || v.premium ? '' : `<div class="row"><div class="lbl"><b>Qual voz do Windows</b></div><select class="inp" data-selchange="voice.voiceName"><option value="">Automática (português)</option>${P.VOICES.map((x) => `<option value="${esc(x.name)}"${v.voiceName === x.name ? ' selected' : ''}>${esc(x.name)} (${x.lang})</option>`).join('')}</select><button class="btn sm" data-act="speaktest">▶ Ouvir</button></div>`}
    <div class="row"><div class="lbl"><b>Velocidade</b></div>${rng('voice.rate', 0.6, 1.8, 0.05, v.rate, FMT.x)}</div>
    <div class="row"><div class="lbl"><b>Tom</b><span>Mais alto = voz mais fofinha</span></div>${rng('voice.pitch', 0.5, 2, 0.05, v.pitch, FMT.x)}</div>`;
}

function talkSecHTML(): string {
  const v = P.S.settings.voice;
  const n = esc(name());
  return `<div class="row"><div class="lbl"><b>🤫 Modo só executar</b><span>Ele faz o que você pede e não fala nada (nem continua ouvindo depois). Quando faz algo, só pisca o entalho. Se for uma pergunta, a resposta aparece escrita, sem áudio.</span></div>${sw('voice.silent', !!v.silent)}</div>
    <div class="row"><div class="lbl"><b>Ações rápidas em silêncio</b><span>Quando você só manda fazer (dar play, próxima música, volume, marcar hábito), o ${n} faz sem responder falando</span></div>${sw('voice.quiet', v.quiet !== false)}</div>
    <div class="row"><div class="lbl"><b>Falar também quando eu escrevo</b></div>${sw('voice.ttsAlways', !!v.ttsAlways)}</div>`;
}

function micRowHTML(): string {
  const v = P.S.settings.voice;
  if (!P.MICS && !P.IDXING) void loadMics();
  const opts = (P.MICS || [])
    .map(
      (m) =>
        `<option value="${esc(m.id)}"${(v.micId || '') === m.id ? ' selected' : ''}>${esc(m.label)}</option>`,
    )
    .join('');
  return `<div class="row"><div class="lbl"><b>🎙️ Microfone</b><span>Se ele não te ouve, quase sempre é o microfone errado. Escolha e toque em Testar.</span></div>
      <select class="inp" data-selchange="voice.micId" style="max-width:230px">${opts || '<option value="">Padrão do Windows</option>'}</select><button class="btn ${micBusy ? 'red' : ''} sm" data-act="mictest">${micBusy ? '■ Parar' : '▶ Testar'}</button></div>
    ${
      micBusy || MIC_RES
        ? `<div class="row" style="display:block">
      <div class="lbl" style="margin-bottom:10px"><span id="micHint">${micBusy ? 'Fale qualquer coisa… estou ouvindo' : 'Resultado do teste:'}</span></div>
      <div class="meterbig"><i id="bigMeter"></i><b id="peakMeter"${MIC_RES && !micBusy ? ` style="left:${Math.min(99, MIC_RES.peak * 500)}%"` : ''}></b></div>
      <div class="live-txt${micBusy || (MIC_RES && !MIC_RES.text) ? ' empty' : ''}" id="liveTxt">${micBusy ? '…' : MIC_RES && MIC_RES.text ? '“' + esc(MIC_RES.text) + '”' : 'Não entendi nenhuma palavra'}</div>
      <div id="micVerdict" style="margin-top:10px">${!micBusy && MIC_RES ? MIC_RES.html : ''}</div></div>`
        : ''
    }`;
}

function micSecHTML(): string {
  const v = P.S.settings.voice;
  return `<div class="row"><div class="lbl"><b>Reduzir barulho</b><span>Tira ventilador, teclado e ruído de fundo</span></div>${sw('voice.noise', v.noise !== false)}</div>
    <div class="row"><div class="lbl"><b>Cancelar eco</b><span>Evita que ele ouça a própria voz pelas caixas de som</span></div>${sw('voice.echo', v.echo !== false)}</div>
    <div class="row"><div class="lbl"><b>Volume automático</b><span>Aumenta sozinho quando você fala baixo. Desligue se o som ficar distorcido.</span></div>${sw('voice.agc', v.agc !== false)}</div>`;
}

export async function micTest(): Promise<void> {
  if (micBusy) {
    micBusy = false;
    KVoice.cancel();
    render(true);
    return;
  }
  micBusy = true;
  MIC_RES = null;
  render(true);
  api.voicePause(true);
  const { result: t, peak } = await runMicProbe({
    onLevel: (l, pk) => {
      const m = $('bigMeter');
      if (m) m.style.width = Math.min(100, l * 500) + '%';
      const p = $('peakMeter');
      if (p) p.style.left = Math.min(99, pk * 500) + '%';
    },
    run: () =>
      KVoice.listenOnce(9000, (part) => {
        const el = $('liveTxt');
        if (el) {
          el.textContent = part;
          el.classList.remove('empty');
        }
      }),
  });
  const was = micBusy;
  micBusy = false;
  api.voicePause(false);
  if (!was) return;
  const mic = KVoice.micLabel ? ` (${esc(KVoice.micLabel)})` : '';
  let html: string;
  if (t === null)
    html =
      '<span class="vflag wait">✗ Não consegui abrir o microfone. Veja Configurações do Windows → Privacidade → Microfone.</span>';
  else if (peak < 0.015)
    html = `<span class="vflag wait">✗ Silêncio total${mic}. Esse microfone não está captando — escolha outro na lista acima.</span>`;
  else if (peak < 0.05 && !t)
    html = `<span class="vflag wait">⚠ Som muito baixo${mic}. Chegue mais perto ou ligue "Volume automático" em Microfone.</span>`;
  else if (peak > 0.9)
    html = `<span class="vflag wait">⚠ Som estourado${mic}. Afaste um pouco o microfone.</span>`;
  else if (!t)
    html = `<span class="vflag wait">⚠ Ouvi som${mic}, mas nenhuma palavra. Fale mais devagar e claro.</span>`;
  else
    html = `<span class="vflag ok">✓ Perfeito! Seu microfone está funcionando${mic}.</span> <span class="muted" style="font-size:12px">Entendido por: ${KVoice.engine === 'offline' ? 'reconhecimento do PC' : KVoice.engine === 'groq' ? 'Whisper (Groq)' : 'Whisper (ChatGPT)'}</span>`;
  MIC_RES = { text: t || '', html, peak };
  render(true);
}

const tnorm = (s: string | null): string =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

function tlev(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  let p = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const c = [i];
    for (let j = 1; j <= n; j++)
      c[j] = Math.min(
        (p[j] as number) + 1,
        (c[j - 1] as number) + 1,
        (p[j - 1] as number) + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    p = c;
  }
  return p[n] as number;
}

const TFILL = new Set(['ei', 'hei', 'hey', 'oi', 'e', 'a', 'o', 'ai', 'eh', 'ow', 'ou', 'he']);
const TCOMMON = new Set([
  'e que',
  'e que o',
  'e que a',
  'o que',
  'o que e',
  'que',
  'que e',
  'e o',
  'e a',
  'e um',
  'e uma',
  'eu',
  'e eu',
  'entao',
  'e ai',
  'e isso',
  'isso',
  'ok',
  'sim',
  'nao',
  'ate',
  'aqui',
  'agora',
  'olha',
  'cade',
  'como',
  'quem',
]);

function cleanVariant(raw: string): string | null {
  const toks = tnorm(raw).split(' ').filter(Boolean).slice(0, 3);
  if (!toks.length) return null;
  const key = KVoice.phon(name());
  for (let len = 1; len <= toks.length; len++) {
    const part = toks.slice(0, len);
    const core = part.filter((w, i) => !(i < part.length - 1 && TFILL.has(w)) || part.length === 1);
    if (core.every((w) => TFILL.has(w))) continue;
    const ph = KVoice.phon(core.join(''));
    if (ph.length < 3) continue;
    const v = part.join(' ');
    if (TCOMMON.has(v)) continue;
    if (tlev(ph, key) <= (key.length <= 4 ? 1 : 2)) return v;
  }
  return null;
}

function niceSaysName(nice: string): boolean {
  if (!nice) return true;
  KVoice.wakeMatch.sens = 'flex';
  const t = tnorm(nice);
  const key = KVoice.phon(name());
  return (
    !!KVoice.wakeMatch(t, name(), []) ||
    t.split(' ').some((w) => w.length > 2 && tlev(KVoice.phon(w), key) <= 2)
  );
}

function teachMeterOn(on: boolean): void {
  if (teachMeter) clearInterval(teachMeter);
  teachMeter = null;
  if (!on) return;
  teachMeter = setInterval(() => {
    const el = $('teachRing');
    if (el) el.style.setProperty('--lv', Math.min(1, KVoice.level * 6).toFixed(2));
  }, 60);
}

const tsleep = (ms?: number) => new Promise((r) => setTimeout(r, ms));
async function teachListen(): Promise<{ raw: string; nice: string } | null> {
  KVoice.chime();
  await tsleep(380);
  const raw = await KVoice.listenOnce(
    6500,
    (p) => {
      const el = $('teachLive');
      if (el && p) el.textContent = '“' + p + '”';
    },
    true,
  );
  if (!TEACH.running) return null;
  const nice = raw ? await KVoice.transcribeLast() : '';
  return { raw: tnorm(raw), nice: (nice || '').trim() };
}

export async function teach(): Promise<void> {
  if (TEACH.running) {
    TEACH.running = false;
    TEACH.phase = TEACH.samples.length ? 'done' : 'idle';
    TEACH.msg = 'Cancelado.';
    KVoice.cancel();
    teachMeterOn(false);
    render(true);
    return;
  }
  Object.assign(TEACH, {
    running: true,
    phase: 'rec',
    step: 0,
    samples: [],
    msg: '',
    testOk: null,
    testHeard: '',
  });
  WAKE_RES = null;
  api.voicePause(true);
  teachMeterOn(true);
  try {
    await teachLoop();
  } finally {
    teachMeterOn(false);
    api.voicePause(false);
  }
}

async function teachLoop(): Promise<void> {
  const T = TEACH;
  let miss = 0;
  while (T.running && T.samples.length < T.N) {
    T.step = T.samples.length;
    render(true);
    const r = await teachListen();
    if (!r || !T.running) return;
    const fail = (m: string) => {
      T.msg = m;
      miss++;
      render(true);
    };
    if (!r.raw) {
      fail('Não ouvi nada. Chegue um pouco mais perto do microfone e fale de novo.');
    } else if (!niceSaysName(r.nice))
      fail(`Entendi "${r.nice}" — não parece "Ei, ${name()}". Vamos de novo.`);
    else {
      const v = cleanVariant(r.raw);
      T.samples.push({ raw: r.raw, nice: r.nice, v });
      miss = 0;
      T.msg = `✓ ${r.nice ? '“' + r.nice + '”' : 'Ouvi'}${v ? '' : ' (esse eu já reconheço sozinho)'}`;
      render(true);
    }
    if (miss >= 4) {
      T.running = false;
      T.phase = T.samples.length ? 'done' : 'idle';
      T.msg = 'Não consegui te ouvir bem. Teste o microfone acima e tente de novo.';
      render(true);
      return;
    }
    await tsleep(650);
  }
  if (!T.running) return;
  KVoice.wakeMatch.sens = sens();
  // guarda o jeito que o detector offline ouviu E o jeito que a nuvem escreveu (ex.: "e coube"), para os dois modos
  const fresh = T.samples
    .flatMap((s) => [s.v || '', cleanVariant(tnorm(s.nice || ''))])
    .filter((v) => v && !KVoice.wakeMatch(v, name(), []));
  const all = [...new Set([...(P.S.settings.voice.wakeVariants || []), ...fresh])].slice(-12);
  await setS('voice.wakeVariants', all);
  T.phase = 'test';
  T.msg = '';
  render(true);
  KVoice.chime();
  await tsleep(380);
  let pr: { ok?: boolean; heard?: string } | null;
  try {
    pr = await KVoice.wakeProbe(7000, (x) => {
      const el = $('teachLive');
      if (el && x) el.textContent = '“' + x + '”';
    });
  } catch {
    pr = null;
  }
  if (!T.running) return;
  const ok = !!(pr && pr.ok);
  T.testOk = ok;
  T.testHeard = (pr && pr.heard) || '';
  T.running = false;
  T.phase = 'done';
  T.msg = '';
  render(true);
  if (ok) {
    if (api.kobiMood) api.kobiMood('love');
    toast('Aprendi seu chamado! 🎉');
  }
}

export async function wakeTest(): Promise<void> {
  if (wakeBusy || TEACH.running) return;
  wakeBusy = true;
  WAKE_RES = null;
  render(true);
  KVoice.chime();
  api.voicePause(true);
  teachMeterOn(true);
  let r: { ok?: boolean; heard?: string } | null;
  try {
    r = await KVoice.wakeProbe(8000, (p) => {
      const el = $('teachLive');
      if (el && p) el.textContent = '“' + p + '”';
    });
  } catch {
    r = null;
  }
  teachMeterOn(false);
  wakeBusy = false;
  api.voicePause(false);
  WAKE_RES = { ok: !!(r && r.ok), text: (r && r.heard) || '' };
  render(true);
  if (r && r.ok && api.kobiMood) api.kobiMood('happy');
}

export function vVoice(): string {
  const v = P.S.settings.voice;
  const n = esc(name());
  if (P.STTW === undefined && !P.IDXING) void loadStt();
  const cur = v.stt || 'auto';
  const STTW = P.STTW;
  const hasW = STTW === 'groq' || STTW === 'openai';
  const known = STTW !== undefined;
  const st =
    cur === 'offline'
      ? {
          ok: false,
          t: 'Entendendo só no PC (sem internet)',
          s: 'Privado, mas erra bem mais. Para ele entender a frase inteira, abra "Entendimento da fala" abaixo e escolha Melhor qualidade.',
        }
      : STTW === 'kobi'
        ? {
            ok: true,
            t: 'Entendendo sua voz pela nuvem do ' + name(),
            s: 'Já vem incluso, sem chave: entende a frase inteira, com pontuação, sempre em português.',
          }
        : hasW
          ? {
              ok: true,
              t: 'Entendendo sua voz com o Whisper',
              s: `É o reconhecimento usado no ChatGPT${STTW === 'groq' ? ' (pela Groq, grátis)' : ''}: entende a frase inteira, com pontuação, sempre em português.`,
            }
          : known
            ? {
                ok: false,
                t: 'Entendendo no modo simples',
                s: 'Sem a chave grátis da Groq ele usa o reconhecimento do próprio PC, que erra bastante. Conectar leva 1 minuto.',
                btn: true,
              }
            : { ok: true, t: 'Conferindo…', s: '' };
  const wakeMsg = wakeBusy
    ? `Diga agora: <b>"Ei, ${n}"</b>…`
    : WAKE_RES
      ? WAKE_RES.ok
        ? '<b style="color:var(--acc)">✓ Acordei!</b> Está funcionando.'
        : WAKE_RES.text
          ? `<b style="color:#FF7A70">✗ Não acordei</b> (entendi "${esc(WAKE_RES.text)}"). Chegue mais perto do microfone ou escolha "Acorda mais fácil" logo abaixo.`
          : '<b style="color:#FF7A70">✗ Não ouvi nada.</b> Confira o microfone no bloco 2.'
      : `Toque em Testar e diga "Ei, ${n}".`;
  const music = v.musicWhileListening || 'pause';
  const head = (num: number, ic: string, t: string, s: string) =>
    `<div class="vhd"><span class="vn">${num}</span><div><b>${ic} ${t}</b><span>${s}</span></div></div>`;
  const sttFix =
    cur === 'offline'
      ? '<button class="btn pri sm" data-set="voice.stt" data-v="auto">Usar a melhor qualidade</button>'
      : st.btn
        ? '<button class="btn pri sm" data-tab="brain">Conectar a Groq</button>'
        : '';
  const clap = !hasVoiceServer()
    ? `<div class="row"><div class="lbl"><b>👏 Bater palma 2 vezes inicia a rotina</b><span>Duas palmas seguidas começam o "Bom dia, J.A.R.V.I.S". O microfone fica ligado ouvindo as palmas (funciona mesmo com o "Ei, ${n}" desligado). Funciona melhor com a música baixa ou parada; depois de disparar, espera 30 s para poder disparar de novo.</span></div>${sw('voice.clap', !!(v as unknown as { clap?: boolean }).clap)}</div>`
    : '';
  return `<h1>Voz</h1><div class="lead">Escolha a voz do ${n}. Toque em ▶ Ouvir para escutar antes.</div>
  ${st.ok ? '' : `<div class="bstatus warn"><span class="bi">!</span><div style="flex:1"><b>${st.t}</b><span>${cur === 'offline' ? 'Privado, mas erra bem mais.' : st.s}</span></div>${sttFix}</div>`}
  ${voiceGridHTML()}
  <div class="group">
    <div class="row"><div class="lbl"><b>Responder falando</b><span>Quando você pergunta por voz. Para ele parar de falar: Esc, ou clique nele.</span></div>${sw('voice.tts', v.tts)}</div>
    <div class="row"><div class="lbl"><b>Volume da voz</b><span>Só a voz do ${n}, não muda o volume do PC</span></div>${rng('voice.volume', 0, 1, 0.05, v.volume == null ? 1 : v.volume, PCT)}</div>
  </div>

  ${head(1, '👋', `Chamar o ${n} pela voz`, `Diga "Ei, ${n}" de qualquer lugar, sem tocar no PC.`)}
  <div class="group">
    <div class="row"><div class="lbl"><b>Ouvir quando eu disser "Ei, ${n}"</b><span>Já pode emendar o pedido: "Ei, ${n}, toca uma música".</span></div>${sw('voice.wake', v.wake)}</div>
    <div class="row"><div class="lbl"><b>Testar</b><span>${wakeMsg}</span></div><button class="btn ${wakeBusy ? '' : 'pri'} sm" data-act="waketest">${wakeBusy ? '⏳ Ouvindo…' : '▶ Testar'}</button></div>
    ${v.premium && v.jarvisOwned ? `<div class="row"><div class="lbl"><b>🗣️ Chamar também de "Jarvis"</b><span>Além do "Ei, ${n}", ele atende quando você diz "Jarvis" ou "Ei, Jarvis".</span></div>${sw('voice.jarvisWake', v.jarvisWake !== false)}</div>` : ''}
    <div class="row" style="display:block">${vpCardHTML()}</div>
  </div>

  ${head(2, '🎙️', 'Microfone', 'Qual microfone ele usa para te ouvir.')}
  <div class="group">
    ${micRowHTML()}
  </div>

  <h2 style="margin-top:26px">Avançado</h2>
  ${sec(
    'wakeadv',
    '👋',
    'Ajustes do chamado',
    'facilidade para acordar e som ao acordar',
    `<div class="row"><div class="lbl"><b>Ele acorda…</b><span>Acordando sozinho sem você chamar? Escolha "menos fácil". Não acorda quando você chama? "Mais fácil".</span></div>
      <div class="seg">${[
        ['strict', 'Menos fácil'],
        ['normal', 'Normal'],
        ['flex', 'Mais fácil'],
      ]
        .map(
          ([x, l]) =>
            `<button class="${sens() === x ? 'on' : ''}" data-set="voice.sens" data-v="${x}">${l}</button>`,
        )
        .join('')}</div></div>
    <div class="row"><div class="lbl"><b>Tocar um som quando ele acordar</b><span>Para você saber que ele está te ouvindo.</span></div>${sw('voice.chime', v.chime)}</div>${clap}`,
  )}
  ${sec('mic', '🎙️', 'Ajustes do microfone', 'tirar barulho de fundo, eco e volume automático', micSecHTML())}
  ${sec('tts', '🗣️', 'Ajustes da voz', api.isMac ? 'voz do Mac e velocidade' : 'estilo, velocidade e tom (vozes do PC)', ttsSecHTML())}
  ${sec(
    'conv',
    '💬',
    'Conversa',
    'continuar ouvindo, interromper, música, modo silencioso',
    `<div class="row"><div class="lbl"><b>Continuar ouvindo depois de responder</b><span>Assim você responde a ele sem precisar dizer "Ei, ${n}" de novo.</span></div>
      <div class="seg">${[
        ['always', 'Sempre'],
        ['question', 'Só se ele perguntar'],
        ['off', 'Nunca'],
      ]
        .map(
          ([x, l]) =>
            `<button class="${(v.followUp || 'always') === x ? 'on' : ''}" data-set="voice.followUp" data-v="${x}">${l}</button>`,
        )
        .join('')}</div></div>
    <div class="row"><div class="lbl"><b>Interromper falando por cima</b><span>Se você começar a falar enquanto ele fala, ele para e te escuta. Funciona melhor com fone.</span></div>${sw('voice.bargeIn', v.bargeIn !== false)}</div>
    <div class="row"><div class="lbl"><b>Música enquanto ele te ouve</b><span>${music === 'pause' ? 'A música pausa e volta sozinha depois (ele te entende melhor).' : 'A música fica baixinha enquanto ele te ouve.'}</span></div>
      <div class="seg">${[
        ['pause', 'Pausar'],
        ['duck', 'Abaixar'],
      ]
        .map(
          ([k, l]) =>
            `<button class="${music === k ? 'on' : ''}" data-set="voice.musicWhileListening" data-v="${k}">${l}</button>`,
        )
        .join('')}</div></div>
    ${talkSecHTML()}`,
  )}
  <div class="group" style="margin-top:14px">
    <div class="row"><div class="lbl"><b>🔒 Privacidade da voz</b><span>Quando a voz J.A.R.V.I.S. está ativa com saldo, o texto falado pelo ${n} é enviado ao servidor para gerar o áudio. Os áudios em cache podem ser apagados a qualquer momento.</span></div><button class="btn sm" data-act="vozclearcache">Limpar áudios</button></div>
  </div>`;
}

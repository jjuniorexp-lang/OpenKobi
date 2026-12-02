/** Aba Cérebro: provedores de IA (automático grátis, escolha manual, IA local Ollama), teste e memórias. */
import { api } from '../../../shared/api-client';
import { connectAiKey } from '../../../shared/setup';
import { esc } from '../../../shared/ui/esc';
import { $, FMT, P, name, qs, render, rng, sec, setS, sw, toast } from '../ctx';
import type { AiStatus, CloudModels, TestRes } from '../types';
import { memoryRows } from './mem';
import { loadStt } from './voice';

export const PROVIDERS: [string, string, string][] = [
  ['ollama', '🧠 IA local', 'Grátis, no seu PC'],
  ['claude', '✳️ Claude', 'Anthropic'],
  ['openai', '🤖 ChatGPT', 'OpenAI'],
  ['gemini', '✨ Gemini', 'Google · tem grátis'],
  ['groq', '⚡ Groq', 'Rápido · tem grátis'],
  ['perplexity', '🔎 Perplexity', 'Pesquisa com fontes · paga'],
];
const KEY_LINKS: Record<string, string> = {
  claude: 'https://platform.claude.com/settings/keys',
  openai: 'https://platform.openai.com/api-keys',
  gemini: 'https://aistudio.google.com/apikey',
  groq: 'https://console.groq.com/keys',
  perplexity: 'https://www.perplexity.ai/account/api',
};
export const PNAME: Record<string, string> = {
  groq: 'Groq',
  gemini: 'Gemini',
  claude: 'Claude',
  openai: 'ChatGPT',
  perplexity: 'Perplexity',
  ollama: 'IA do PC',
};
const KEY_HOW: Record<string, string> = {
  groq: 'Entre (pode ser com o Google) e clique em <b>Create API Key</b>.',
  gemini: 'Entre com sua conta Google e clique em <b>Criar chave de API</b>.',
  claude: 'Entre na sua conta e clique em <b>Create Key</b>. É pago por uso.',
  openai: 'Entre na sua conta e clique em <b>Create new secret key</b>. É pago por uso.',
  perplexity:
    'Entre na sua conta, adicione créditos e clique em <b>Generate API key</b>. É pago por uso (quem assina o Perplexity Pro ganha US$ 5 por mês).',
};
const MODELS = [
  ['qwen2.5:3b', 'Equilibrado', '~2 GB · recomendado'],
  ['qwen2.5:1.5b', 'Leve', '~1 GB · mais rápido'],
  ['qwen2.5:7b', 'Inteligente', '~5 GB · precisa de PC forte'],
  ['llama3.2:3b', 'Llama 3.2', '~2 GB · alternativa'],
];
const PERSONAS: [string, string][] = [
  ['divertido', '😄 Divertido'],
  ['fofo', '🥰 Fofo'],
  ['profissional', '💼 Profissional'],
  ['sarcastico', '😏 Sarcástico'],
  ['zen', '🧘 Zen'],
  ['mordomo', '🎩 Mordomo'],
  ['jarvis', '🤖 J.A.R.V.I.S.'],
];
const PERMS: [string, string, string][] = [
  ['music', '🎵 Música', 'Tocar, pausar, pular, volume e buscar músicas'],
  ['tasks', '✅ Tarefas, lembretes e timers', 'Criar, listar e concluir'],
  ['apps', '🚀 Abrir apps e sites', 'Procura no menu Iniciar'],
  ['pc', '🖥️ Controle do PC', 'Status, volume, brilho, bloquear, captura de tela'],
  ['organize', '🧹 Organizar área de trabalho', 'Sempre pede confirmação e pode desfazer'],
  ['web', '🌐 Pesquisar na internet', 'Busca e resume os resultados'],
  ['claude', '✨ Claude Code', 'Delegar tarefas complexas de computador'],
  ['routines', '⚡ Rotinas', 'Rodar suas rotinas por voz'],
  ['messages', '💬 WhatsApp', 'Mandar mensagens para seus contatos (sempre confirma antes)'],
  ['email', '📧 Ler e-mails', 'Ler e resumir sua caixa de entrada (só leitura)'],
];

let justConnected = '';
let keyErr = '';
let keyErrP = '';
let savingKey: string | false = false;
let changingKey: string | false = false;
let pullingModel = '';
let AUTOSET: string | null = null;
const TEST: { busy: boolean; res: TestRes | null; q: string } = {
  busy: false,
  res: null,
  q: 'Oi! Me conta uma curiosidade rápida.',
};

export function setPullingModel(m: string): void {
  pullingModel = m;
}
export function setChangingKey(v: string | false): void {
  changingKey = v;
}
export function clearKeyErr(): void {
  keyErr = '';
}
export function resetTestRes(): void {
  TEST.res = null;
}
export function deleteCloudModel(p: string): void {
  Reflect.deleteProperty(P.CMODELS, p);
}
export function initBrainAutoSetup(): void {
  if (!api.onAutoSetup) return;
  api.onAutoSetup((t) => {
    AUTOSET = t;
    if (t.startsWith('ok:')) {
      toast('IA do PC configurada! 🧠');
      if (api.aiStatus) {
        api.aiStatus().then((x) => {
          P.AI = x as AiStatus;
          render(true);
        });
      }
    }
    render(true);
  });
}
export function startAutoSetup(): void {
  AUTOSET = 'Começando…';
  api.aiAutoSetup();
}
export function ensureAutoSetupIfNeeded(): void {
  const ai0 = P.AI || ({} as AiStatus);
  const ok0 = ai0.running && (ai0.models || []).length;
  if (!ok0 && !AUTOSET) {
    AUTOSET = 'Começando…';
    api.aiAutoSetup();
  }
}

export async function refreshAI(): Promise<void> {
  P.AI = (await api.aiStatus()) as AiStatus;
  if (['brain', 'home', 'chat'].includes(P.tab)) render(true);
}
export async function refreshBrain(): Promise<void> {
  [P.KEYS, P.CLOUD] = await Promise.all([api.aiKeys(), api.aiCloud()]);
  const p = P.S.settings.ai.provider;
  if (p && p !== 'ollama' && P.KEYS[p] && !P.CMODELS[p])
    P.CMODELS[p] = (await api.aiModels(p)) as CloudModels;
  if (P.tab === 'brain') render(true);
}

function keyCard(p: string, desc: string): string {
  const key = P.KEYS[p];
  const free = p === 'groq' || p === 'gemini';
  if (key && changingKey !== p)
    return `<div class="kcard ok${justConnected === p ? ' pop' : ''}"><i>✓</i><div class="kt"><b>${PNAME[p]} conectada</b><span>${desc}</span></div><button class="btn sm" data-act="changekey" data-p="${p}">Trocar</button><button class="btn sm red" data-act="delkey" data-p="${p}">Remover</button></div>`;
  return `<div class="kcard"><div class="kh"><b>${PNAME[p]}</b><span class="tag ${free ? 'ok' : ''}">${free ? 'Grátis' : 'Pago'}</span><span class="muted">${desc}</span></div>
    ${p === 'groq' ? groqTip() : ''}
    <div class="kstep"><span class="kn">1</span><div>${KEY_HOW[p]}</div><button class="btn sm" data-ext="${KEY_LINKS[p]}">Pegar a chave${free ? ' grátis' : ''} ↗</button></div>
    <div class="kstep"><span class="kn">2</span><div>Copie a chave e cole aqui (conecta sozinho):</div></div>
    <div class="krow"><input class="inp" id="apikey-${p}" type="password" placeholder="Cole a chave aqui"><button class="btn pri sm" data-act="savekey" data-p="${p}">${savingKey === p ? 'Conectando…' : 'Conectar'}</button>${key ? '<button class="btn sm" data-act="cancelkey">Cancelar</button>' : ''}</div>
    ${keyErr && keyErrP === p ? `<div class="tag warn" style="margin-top:8px">${esc(keyErr)}</div>` : ''}</div>`;
}
// aviso no cartão da Groq (quando ela ainda não está conectada): é com ela que o Kobi entende melhor a voz
const groqTip = () =>
  `<div class="ktip">🎙️ <span><b>É com a Groq que o ${esc(name())} entende melhor o que você fala.</b> Mesmo com outra IA conectada, vale conectar a Groq também: é grátis e leva 1 minuto.</span></div>`;

export function brainMode(): 'auto' | 'local' | 'pick' {
  const a = P.S.settings.ai;
  return a.autoFree ? 'auto' : (a.provider || 'ollama') === 'ollama' ? 'local' : 'pick';
}

export function brainStatus(): { ok: boolean; t: string; s: string } {
  const a = P.S.settings.ai;
  const m = brainMode();
  const prov = a.provider || 'ollama';
  if (m === 'auto') {
    const n = ['groq', 'gemini'].filter((p) => P.KEYS[p]);
    return n.length
      ? {
          ok: true,
          t: 'Funcionando no automático grátis',
          s:
            n.map((p) => PNAME[p]).join(' + ') +
            (n.length < 2
              ? n[0] === 'groq'
                ? ' · conecte também o Gemini para nunca ficar sem'
                : ' · conecte também a Groq: é com ela que o OpenKobi entende melhor a sua voz'
              : ' · se uma bater no limite, ele troca sozinho'),
        }
      : {
          ok: false,
          t: 'Falta conectar uma IA grátis',
          s: 'Conecte a Groq abaixo — leva 1 minuto e é grátis.',
        };
  }
  if (m === 'local')
    return P.AI && P.AI.running && (P.AI.models || []).length
      ? { ok: true, t: 'Funcionando no seu PC', s: 'Modelo: ' + a.model }
      : {
          ok: false,
          t: 'A IA do PC ainda não está pronta',
          s: 'Siga os passos abaixo (instalar e baixar o cérebro).',
        };
  return P.KEYS[prov]
    ? {
        ok: true,
        t: 'Funcionando com ' + PNAME[prov],
        s: a.cloudModel ? 'Modelo: ' + a.cloudModel : 'Escolha o modelo abaixo',
      }
    : {
        ok: false,
        t: 'Falta conectar o ' + PNAME[prov],
        s: 'Cole a chave abaixo.',
      };
}

function testBoxHTML(): string {
  const r = TEST.res;
  return `<div class="row" style="display:block"><div class="lbl" style="margin-bottom:8px"><b>Testar esta IA</b><span>Mande uma mensagem e veja a resposta e o tempo. Troque de IA ou de modelo e compare.</span></div>
    <div style="display:flex;gap:8px"><input class="inp" id="aitestq" data-key="aitestq" value="${esc(TEST.q)}" style="flex:1"><button class="btn pri sm" data-act="aitest">${TEST.busy ? '⏳ Pensando…' : '▶ Testar'}</button></div>
    ${r ? `<div class="testres ${r.ok ? 'ok' : 'bad'}"><div class="th"><b>${r.ok ? '✓ Funcionando' : '✗ Deu erro'}</b><span>${esc(r.model || '')}${r.ms ? ' · ' + (r.ms / 1000).toFixed(1) + ' s' : ''}</span></div><p>${esc(r.text || r.error || '')}</p></div>` : ''}</div>`;
}

export async function aiTest(): Promise<void> {
  if (TEST.busy) return;
  const q = $('aitestq');
  TEST.q = (q && q.value.trim()) || TEST.q;
  TEST.busy = true;
  TEST.res = null;
  render(true);
  const a = P.S.settings.ai;
  TEST.res = {
    ...((await api.aiTest(a.provider, a.cloudModel, TEST.q)) as TestRes),
    provider: a.provider,
  };
  TEST.busy = false;
  render(true);
}

function celebrate(): void {
  const b = qs(document, '.keybar i') || qs(document, '.connected');
  if (!b) return;
  const r = b.getBoundingClientRect();
  const cols = ['#9BF35A', '#5AD8FF', '#FF7AC8', '#FFD25A', '#B78CFF'];
  for (let i = 0; i < 28; i++) {
    const s = document.createElement('i');
    s.className = 'sparkle';
    s.style.left = r.left + r.width / 2 + 'px';
    s.style.top = r.top + r.height / 2 + 'px';
    s.style.background = cols[i % cols.length] as string;
    const a = Math.random() * Math.PI * 2;
    const d = 40 + Math.random() * 90;
    s.style.setProperty('--dx', Math.cos(a) * d + 'px');
    s.style.setProperty('--dy', Math.sin(a) * d + 'px');
    document.body.appendChild(s);
    setTimeout(() => s.remove(), 1000);
  }
}

export async function saveKey(pp?: string): Promise<void> {
  if (savingKey) return;
  const p = pp || P.S.settings.ai.provider;
  const inp = $('apikey-' + p) || $('apikey');
  const k = inp ? inp.value.trim() : '';
  if (!k) {
    toast('Cole a chave primeiro');
    return;
  }
  savingKey = p;
  keyErr = '';
  keyErrP = p;
  toast('Conectando…');
  render(true);
  const hadKey = !!P.KEYS[p];
  const out = await connectAiKey(p, k, { hadKey });
  savingKey = false;
  P.KEYS = out.keys;
  if (!out.ok) {
    keyErr = out.error || '';
    keyErrP = p;
    render(true);
    return;
  }
  const res = out.res as CloudModels & { models: { id: string }[] };
  P.CMODELS[p] = res;
  P.STTW = undefined;
  justConnected = p;
  changingKey = false;
  TEST.res = null;
  // modo automático sem IA principal conectada: esta vira a principal
  if (P.S.settings.ai.autoFree && !P.KEYS[P.S.settings.ai.provider]) await setS('ai.provider', p);
  const cur = P.S.settings.ai.cloudModel;
  if (
    p === P.S.settings.ai.provider &&
    (!cur || !res.models.some((m: { id: string }) => m.id === cur))
  )
    await setS(
      'ai.cloudModel',
      p === 'claude'
        ? 'claude-opus-5-5'
        : (
            res.models.find(
              (m: { id: string }) => p === 'groq' && /gpt-oss-120b|llama-3\.3-70b/.test(m.id),
            ) ||
            res.models.find((m: { id: string }) => /mini|flash|instant|8b/i.test(m.id)) ||
            (res.models[0] as { id: string })
          ).id,
    );
  render(true);
  celebrate();
  api.kobiMood('success');
  toast('Conectado! 🎉');
  setTimeout(() => {
    justConnected = '';
  }, 1500);
}

function brainLocal(): string {
  const ai = P.AI || {
    installed: false,
    running: false,
    models: [],
    pull: {},
    install: {},
  };
  const inst = ai.install || {};
  const pull = ai.pull || {};
  const a = P.S.settings.ai;
  const has = (m?: string) =>
    (ai.models || []).some((x) => x.name === m || x.name === m + ':latest');
  const step1 = ai.installed
    ? `<span class="tag ok">✓ Ollama instalado${ai.running ? ' e rodando' : ''}</span>`
    : inst.busy
      ? `<div style="flex:1"><b>${esc(inst.status)}</b><div class="prog"><i style="width:${inst.pct}%"></i></div></div>`
      : `<button class="btn pri" data-act="install">Instalar Ollama (gratuito)</button>`;
  const ready =
    ai.running &&
    (ai.models || []).some(
      (x) => x.name === a.model || (x.name || '').startsWith(a.model + ':'),
    );
  const auto = `<div class="kcard${ready ? ' ok' : ''}" style="margin-bottom:10px">${
    ready
      ? `<i>✓</i><div class="kt"><b>IA do PC pronta</b><span>Cérebro: ${esc(a.model)}</span></div>`
      : `<div class="kh"><b>✨ Configurar tudo sozinho</b><span class="tag ok">1 clique</span><span class="muted">O ${esc(name())} instala o Ollama, escolhe o cérebro certo para o seu PC, baixa e liga. Pode levar alguns minutos (o download aparece no entalho).</span></div>
    ${AUTOSET && !/^(ok|erro):/.test(AUTOSET) ? `<div class="kstep"><span class="kn">⏳</span><div>${esc(AUTOSET)}</div></div>${inst.busy || pull.busy ? `<div class="prog"><i style="width:${(inst.busy ? inst.pct : pull.pct) || 0}%"></i></div>` : ''}` : `<button class="btn pri" data-act="autosetup">✨ Configurar tudo pra mim</button>${AUTOSET && AUTOSET.startsWith('erro:') ? `<div class="tag warn" style="margin-top:8px">${esc(AUTOSET.slice(5))}</div>` : ''}`}`
  }</div>`;
  const hyb = `<div class="group"><div class="row"><div class="lbl"><b>⚡ Híbrido: usar a internet quando precisar</b><span>A IA do PC responde o que ela sabe. Para pesquisar, notícias, preços, clima — ou quando ela não souber — o ${esc(name())} passa na hora para a IA grátis da nuvem${P.KEYS.groq || P.KEYS.gemini ? '' : ' (conecte a Groq ou o Gemini em "Automático grátis")'}.</span></div>${sw('ai.hybrid', a.hybrid !== false)}</div></div>`;
  return (
    auto +
    hyb +
    `<details class="adv"${ready ? '' : ' open'}><summary>Fazer passo a passo (avançado)</summary><h2>IA local (grátis, sem internet)</h2>
  ${inst.error ? `<div class="tag warn" style="margin-bottom:10px">${esc(inst.error)}</div>` : ''}${pull.error ? `<div class="tag warn" style="margin-bottom:10px">${esc(pull.error)}</div>` : ''}
  <h2>1 · Programa</h2><div class="group"><div class="row"><div class="lbl"><b>Ollama</b><span>O motor que roda a IA no Windows (~1 GB). Instala sozinho.</span></div>${step1}</div></div>
  <h2>2 · Cérebro</h2><div class="group">${MODELS.map(
    ([
      m,
      l,
      d,
    ]) => `<div class="row"><div class="lbl"><b>${l} <span class="muted" style="display:inline;font-weight:500">· ${m}</span></b><span>${d}</span></div>
    ${has(m) ? (a.model === m ? '<span class="tag ok">✓ Em uso</span>' : `<button class="btn sm" data-model="${m}">Usar este</button>`) : pull.busy && pullingModel === m ? `<div style="width:220px"><b style="font-size:12px">${esc(pull.status)} ${pull.pct || 0}%</b><div class="prog"><i style="width:${pull.pct || 0}%"></i></div></div>` : `<button class="btn sm${a.model === m ? ' pri' : ''}" data-pull="${m}" ${!ai.installed || pull.busy ? 'disabled' : ''}>Baixar</button>`}</div>`,
  ).join('')}
    <div class="row"><div class="lbl"><b>Criatividade</b><span>Mais baixo = respostas mais previsíveis</span></div>${rng('ai.temperature', 0, 1.2, 0.05, a.temperature ?? 0.6, FMT.x)}</div></div></details>`
  );
}

export function vBrain(): string {
  const a = P.S.settings.ai;
  const prov = a.provider || 'ollama';
  const m = brainMode();
  const st = brainStatus();
  if (P.STTW === undefined && !P.IDXING) void loadStt();
  const modes: [string, string, string, string, boolean?][] = [
    [
      'auto',
      '⚡',
      'Automático grátis',
      'Usa a Groq e o Gemini de graça e troca sozinho quando uma chega no limite.',
      true,
    ],
    [
      'pick',
      '🎯',
      'Eu escolho a IA',
      'Claude, ChatGPT, Gemini, Groq ou Perplexity, no modelo que você quiser.',
    ],
    ['local', '🧠', 'No meu PC', 'Funciona sem internet. Precisa de um PC mais forte.'],
  ];
  let body: string;
  if (m === 'auto')
    body = `<h2>Conectar as IAs grátis</h2><div class="kcards">${keyCard('groq', 'A principal: muito rápida. Também deixa o OpenKobi entender sua voz igual ao ChatGPT.')}${keyCard('gemini', 'A reserva: entra quando a Groq chega no limite do dia.')}</div>`;
  else if (m === 'pick') {
    const cm = P.CMODELS[prov];
    const key = P.KEYS[prov];
    body = `<h2>Qual IA</h2><div class="group"><div class="row" style="display:block"><div class="tiles" style="grid-template-columns:repeat(5,1fr)">${PROVIDERS.filter(
      ([k]) => k !== 'ollama',
    )
      .map(
        ([k, l, d]) =>
          `<button class="tile${prov === k ? ' on' : ''}" data-set="ai.provider" data-v="${k}">${P.KEYS[k] ? '<span class="badge" title="Conectada">✓</span>' : ''}<span style="font-size:22px">${l.split(' ')[0]}</span><b style="color:var(--fg)">${l.split(' ').slice(1).join(' ')}</b><span>${d}</span></button>`,
      )
      .join('')}</div></div></div>
      ${!P.KEYS['groq'] && prov !== 'groq' ? `<div class="kcards">${keyCard('groq', 'Grátis. Deixa o OpenKobi entender bem a sua voz.')}</div>` : ''}
      <div class="kcards">${keyCard(prov, prov === 'claude' ? 'A mais inteligente.' : prov === 'openai' ? 'O ChatGPT que você já conhece.' : prov === 'gemini' ? 'Do Google, tem uso grátis.' : prov === 'perplexity' ? 'Pesquisa na internet e responde com fontes. Paga à parte, com a sua chave.' : 'Muito rápida, tem uso grátis.')}</div>
      ${
        key
          ? `<div class="group"><div class="row"><div class="lbl"><b>Modelo</b><span>${prov === 'claude' ? 'Opus = mais inteligente · Haiku = mais barato e rápido' : 'Os marcados como "rápido e barato" são ótimos no dia a dia'}</span></div>
        ${cm && cm.ok ? `<select class="inp" data-selchange="ai.cloudModel"><option value="">Escolha…</option>${(cm.models as { id: string; label?: string }[]).map((x: { id: string; label?: string }) => `<option value="${esc(x.id)}"${a.cloudModel === x.id ? ' selected' : ''}>${esc(x.label)}</option>`).join('')}</select>` : `<span class="muted">${cm && cm.error ? esc(cm.error) : ''}</span>`}<button class="btn sm" data-act="loadmodels">${cm ? 'Atualizar' : 'Ver modelos'}</button></div>
        ${
          prov === 'claude'
            ? `<div class="row"><div class="lbl"><b>Capricho</b><span>Mais capricho = respostas mais pensadas, porém mais lentas e caras</span></div><div class="seg">${[
                ['low', 'Rápido'],
                ['medium', 'Equilibrado'],
                ['high', 'Caprichado'],
              ]
                .map(
                  ([v, l]) =>
                    `<button class="${(a.effort || 'low') === v ? 'on' : ''}" data-set="ai.effort" data-v="${v}">${l}</button>`,
                )
                .join('')}</div></div>`
            : ''
        }</div>`
          : ''
      }`;
  } else body = brainLocal();
  return `<h1>Cérebro</h1><div class="lead">É a inteligência artificial que o ${esc(name())} usa para conversar e entender pedidos difíceis. Os comandos simples (música, volume, timers, abrir apps) funcionam mesmo sem ela.</div>
    <div class="bstatus ${st.ok ? 'ok' : 'warn'}"><span class="bi">${st.ok ? '✓' : '!'}</span><div><b>${st.t}</b><span>${st.s}</span></div></div>
    <h2>Como o ${esc(name())} pensa</h2>
    <div class="bmodes">${modes.map(([k, i, t, d, rec]) => `<button class="bmode${m === k ? ' on' : ''}" data-act="brainmode" data-v="${k}"><span class="bmi">${i}</span><b>${t}${rec ? '<em>Recomendado</em>' : ''}</b><span>${d}</span></button>`).join('')}</div>
    ${body}
    <h2>Mais opções</h2>
    ${st.ok && m !== 'local' ? sec('test', '▶️', 'Testar esta IA', 'mande uma mensagem e veja a resposta e o tempo', testBoxHTML()) : ''}
    ${sec('perf', '⚡', 'Velocidade', P.S.settings.perf ? 'modo desempenho ligado' : 'modo desempenho desligado', `<div class="row"><div class="lbl"><b>⚡ Modo desempenho</b><span>O ${esc(name())} responde mais rápido: a IA pensa menos antes de responder, ele percebe mais cedo que você terminou de falar, faz no máximo 1 pesquisa na internet, usa a IA da nuvem em vez da IA do PC e não mostra a animação do cérebro. Em perguntas difíceis ele pode ficar um pouco menos caprichado.</span></div>${sw('perf', !!P.S.settings.perf)}</div>`)}
    ${sec(
      'persona',
      '🎭',
      'Personalidade',
      esc((PERSONAS.find(([v]) => v === a.personality) || ['', 'jeito de falar'])[1]) +
        (a.custom ? ' · com instruções extras' : ''),
      `<div class="row"><div class="seg">${PERSONAS.map(([v, l]) => `<button class="${a.personality === v ? 'on' : ''}" data-set="ai.personality" data-v="${v}">${l}</button>`).join('')}</div></div>
      <div class="row" style="display:block"><div class="lbl" style="margin-bottom:8px"><b>Instruções extras</b><span>Ex.: "Me chame de chefe", "Seja breve", "Fale como pirata"</span></div><textarea class="inp" data-setchange="ai.custom" placeholder="Opcional">${esc(a.custom)}</textarea></div>`,
    )}
    ${sec('mem', '🧠', 'Memória', P.S.settings.memoryOn === false ? 'desligada' : `${(P.S.memories || []).length} coisa(s) guardada(s)`, memoryRows())}
    ${sec('perms', '🔐', `O que o ${esc(name())} pode fazer sozinho`, 'permissões', PERMS.map(([k, l, d]) => `<div class="row"><div class="lbl"><b>${l}</b><span>${d}</span></div>${sw('ai.perms.' + k, (a.perms as unknown as Record<string, boolean>)[k] !== false)}</div>`).join(''))}
    <div class="group" style="margin-top:8px"><div class="row"><div class="lbl"><b>🎙️ Voz</b><span>Microfone, chamado "Ei, ${esc(name())}", como ele entende sua fala e a voz dele ficam na aba Voz.</span></div><button class="btn sm" data-tab="voice">Abrir Voz</button></div></div>`;
}

export function brainTag(): string {
  const p = P.S.settings.ai.provider || 'ollama';
  if (P.S.settings.ai.autoFree && (P.KEYS.groq || P.KEYS.gemini))
    return '<span class="tag ok">🧠 Automático grátis (Groq + Gemini)</span>';
  if (p !== 'ollama') {
    const label = String((P.CLOUD[p] && P.CLOUD[p].name) || p);
    return P.KEYS[p]
      ? `<span class="tag ok">🧠 Usando ${esc((label.split(' (')[0] || label).split(' —')[0])}${P.S.settings.ai.cloudModel && p !== 'claude' ? ' · ' + esc(P.S.settings.ai.cloudModel) : ''}</span>`
      : '<span class="tag warn">Cole a chave da IA em Cérebro</span>';
  }
  return P.AI && !P.AI.running
    ? '<span class="tag warn">Modo simples — instale o cérebro para conversar de verdade</span>'
    : '';
}

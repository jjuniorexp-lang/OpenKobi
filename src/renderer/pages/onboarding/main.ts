/* Primeira vez: "Vamos configurar o Kobi" (conversão de onboarding.js).
   Passos, nesta ordem: boas-vindas → conectar a IA (Groq e Gemini, grátis) → escolher a tecla de falar (segurar e soltar)
   → testar a tecla → microfone + "Ei, Kobi" → configuração completa. O nome fica fixo em Kobi por enquanto. */
import { api } from '../../shared/api-client';
import { applyAppTheme } from '../../shared/app-theme';
import { KVoice } from '../../shared/voice/engine';
import { KOBI, type KobiOpts, installKobiPage } from '../../shared/kobi-mascot';
import { connectAiKey, runMicProbe } from '../../shared/setup';
import { $ } from '../../shared/ui/dom';
import { esc } from '../../shared/ui/esc';
import { accelOf } from '../../shared/ui/hotkey-capture';

// como o kobi.js original: CSS do mascote e piscada ao carregar a página
installKobiPage();

interface ObState {
  settings: {
    appTheme?: string;
    notchCfg?: { accent?: string };
    kobi?: KobiOpts;
    voice?: { micId?: string } & Record<string, unknown>;
    talkKey?: string;
  };
}
interface Verdict {
  ok: boolean;
  text: string;
}

const stage = $('stage');
let S: ObState | null = null,
  step = 0;
const NAME = 'OpenKobi';
const cfg = { micId: '', talkKey: 'Ctrl+Alt+Space' };
const STEPS = ['welcome', 'ai', 'key', 'test', 'mic', 'done'];
const cur = (): string => STEPS[step] as string;

/* ---- estado de cada passo ---- */
let KEYS: Record<string, unknown> = {},
  saving = '',
  keyErr = '',
  keyErrP = ''; // IA: chaves conectadas, qual está conectando, erro
let capturing = false,
  keyMsg = ''; // tecla: esperando você apertar
let holding = false,
  testHeard = '',
  testOk: boolean | null = null,
  testMsg = ''; // teste da tecla
let MICS: { id: string; label: string }[] = [],
  probing = false,
  micHeard = '',
  micVerdict: Verdict | null = null,
  welcomed = false; // microfone
let keyOff = false; // a tecla de falar está desligada no sistema enquanto você escolhe/testa aqui

const FREE = [
  {
    p: 'groq',
    name: 'Groq',
    link: 'https://console.groq.com/keys',
    how: 'Entre (pode ser com o Google) e clique em <b>Create API Key</b>.',
  },
  {
    p: 'gemini',
    name: 'Gemini',
    link: 'https://aistudio.google.com/apikey',
    how: 'Entre com sua conta Google e clique em <b>Criar chave de API</b>.',
  },
];
const kobi = (size: number, mood?: string): string =>
  KOBI.svg({
    ...(S ? S.settings.kobi : {}),
    size,
    mood: mood || 'happy',
    uid: 'ob' + size,
  });
const keyTxt = (acc: string): string =>
  String(acc || '')
    .split('+')
    .map((k) => `<kbd>${esc(k === 'Space' ? 'Espaço' : k)}</kbd>`)
    .join('<i>+</i>');

/* ---- voz: os ouvintes desta tela (nada do que você falar aqui é executado) ---- */
KVoice.init({
  getSettings: () => ({
    name: NAME,
    variants: [],
    chime: true,
    micId: cfg.micId,
    stt: 'auto',
    sens: 'normal',
    noise: true,
    echo: true,
    agc: true,
    learnOn: false,
    bargeIn: false,
  }),
  onPartial: (t: string) => {
    if (cur() === 'test' && t) {
      const el = document.getElementById('theard');
      if (el) {
        el.textContent = t;
        el.classList.remove('muted');
      }
    }
  },
  onCommand: (t: string) => {
    if (cur() !== 'test') return;
    holding = false;
    testHeard = t;
    testOk = true;
    testMsg = '✓ Funcionou! Foi isso que eu entendi.';
    render();
  },
  onTimeout: () => {
    if (cur() !== 'test') return;
    holding = false;
    testOk = false;
    testMsg = 'Não ouvi nada. Segure a tecla, fale e só então solte.';
    render();
  },
  onRefining: () => {},
  onState: () => {},
  onError: (m: string) => {
    if (cur() === 'test') {
      holding = false;
      testOk = false;
      testMsg = m;
      render();
    }
  },
});

function confetti(): void {
  const cols = ['#9BF35A', '#5AD8FF', '#FF7AC8', '#FFD25A', '#B78CFF'];
  for (let i = 0; i < 70; i++) {
    const c = document.createElement('div');
    c.className = 'confetti';
    c.style.left = Math.random() * 100 + '%';
    c.style.background = cols[i % cols.length] as string;
    c.style.animationDuration = 2 + Math.random() * 2.5 + 's';
    c.style.animationDelay = Math.random() * 0.8 + 's';
    (document.querySelector('.win') as Element).appendChild(c);
    setTimeout(() => c.remove(), 5500);
  }
}

/* ---- telas ---- */
function aiCard(f: (typeof FREE)[number]): string {
  const on = !!KEYS[f.p];
  if (on)
    return `<div class="kc ok"><b>✓ ${f.name} conectada</b><span>Pronto, não precisa fazer mais nada aqui.</span></div>`;
  return `<div class="kc"><div class="kh"><b>${f.name}</b><span class="free">Grátis</span></div>
    <div class="ks"><em>1</em><span>${f.how}</span><button class="btn sm" data-ext="${f.link}">Pegar a chave grátis ↗</button></div>
    <div class="ks"><em>2</em><span>Copie a chave e cole aqui:</span></div>
    <div class="kr"><input class="inp sm" id="key-${f.p}" type="password" placeholder="Cole a chave aqui" autocomplete="off" spellcheck="false"><button class="btn pri sm" data-save="${f.p}">${saving === f.p ? 'Conectando…' : 'Conectar'}</button></div>
    ${keyErr && keyErrP === f.p ? `<div class="flag bad">${esc(keyErr)}</div>` : ''}</div>`;
}
function render(): void {
  const s = cur();
  let h = '';
  if (s === 'welcome')
    h = `<div class="bot">${kobi(180, 'laugh')}</div><h1>Bem-vindo! Eu sou o <span>${NAME}</span></h1><p>Vou morar no topo da sua tela para te ajudar: tocar música, lembrar das suas coisas, cuidar das tarefas e conversar com você. Vamos me configurar em 4 passos rápidos?</p>`;
  if (s === 'ai') {
    const n = FREE.filter((f) => KEYS[f.p]).length;
    h = `<div class="bot">${kobi(84, n === FREE.length ? 'love' : 'think')}</div><h1>${n === FREE.length ? 'Minha inteligência está conectada!' : 'Primeiro, conecte minha inteligência'}</h1>
      <p>${n === FREE.length ? 'As duas já estão ligadas. Pode continuar.' : 'São duas inteligências <b>gratuitas</b>. É só clicar, copiar a chave e colar. Com as duas eu respondo melhor, entendo sua voz direito e nunca fico sem.'}</p>
      <div class="kcs">${FREE.map(aiCard).join('')}</div>`;
  }
  if (s === 'key')
    h = `<div class="bot">${kobi(96, capturing ? 'listen' : 'cool')}</div><h1>Vamos configurar uma tecla para falar comigo</h1>
    <p>Funciona assim: você <b>segura</b> a tecla, fala, e <b>solta</b>. Pode ser uma tecla só (como F8) ou uma combinação. Dá para trocar depois em Ajustes.</p>
    <div class="keybox${capturing ? ' cap' : ''}">${capturing ? '<span class="capt">Aperte agora a tecla ou a combinação que você quer…</span>' : keyTxt(cfg.talkKey)}</div>
    <div class="krow2">${capturing ? '<button class="btn" id="kcancel">Cancelar</button>' : '<button class="btn" id="kchange">Escolher outra tecla</button>'}</div>
    ${keyMsg ? `<div class="flag bad">${esc(keyMsg)}</div>` : ''}`;
  if (s === 'test')
    h = `<div class="bot">${kobi(96, holding ? 'listen' : testOk ? 'love' : 'happy')}</div><h1>Vamos testar: segure a tecla</h1>
    <p>Segure ${keyTxt(cfg.talkKey)}, diga alguma coisa (por exemplo <b>"que horas são?"</b>) e solte.</p>
    <div class="mic"><div class="mrow"><div class="meter"><i id="lv"></i></div><span class="pill${holding ? ' on' : ''}">${holding ? '🔴 Ouvindo… solte quando terminar' : 'Esperando você segurar a tecla'}</span></div>
      <div class="heard${testHeard ? '' : ' muted'}" id="theard">${testHeard ? esc(testHeard) : 'O que você falar aparece aqui'}</div>
      ${testMsg ? `<span class="flag ${testOk ? 'ok' : 'bad'}">${esc(testMsg)}</span>` : ''}</div>`;
  if (s === 'mic')
    h = `<div class="bot">${kobi(96, probing ? 'listen' : micVerdict && micVerdict.ok ? 'love' : 'happy')}</div><h1>Por último, seu microfone</h1>
    <p>Escolha o microfone que você usa. Depois toque em <b>Testar</b> e diga <b>"Ei, ${NAME}"</b>.</p>
    <div class="mic"><select id="micSel">${(MICS.length ? MICS : [{ id: '', label: 'Padrão do Windows' }]).map((m) => `<option value="${esc(m.id)}"${cfg.micId === m.id ? ' selected' : ''}>${esc(m.label)}</option>`).join('')}</select>
      <div class="mrow"><div class="meter"><i id="lv"></i></div><button class="btn ${probing ? '' : 'pri'}" id="mtest">${probing ? `🔴 Diga "Ei, ${NAME}"…` : micVerdict ? '🎙️ Testar de novo' : '🎙️ Testar'}</button></div>
      <div class="heard${micHeard ? '' : ' muted'}" id="mheard">${micHeard ? esc(micHeard) : `Quando eu ouvir "Ei, ${NAME}", aviso aqui`}</div>
      ${micVerdict ? `<span class="flag ${micVerdict.ok ? 'ok' : 'bad'}">${esc(micVerdict.text)}</span>` : ''}</div>`;
  if (s === 'done') {
    h = `<div class="bot">${kobi(180, 'success')}</div><h1>Configuração completa! 💚</h1><p>Vou ficar aqui no entalho, no topo da tela. Para falar comigo, diga <b>"Ei, ${NAME}"</b> ou segure ${keyTxt(cfg.talkKey)}. Experimente: "toca uma música", "timer de 10 minutos" ou "como está o clima?".</p>`;
    setTimeout(confetti, 200);
  }
  stage.innerHTML = h;
  stage.style.animation = 'none';
  void stage.offsetWidth;
  stage.style.animation = '';
  $('dots').innerHTML = STEPS.map((_, i) => `<i class="${i === step ? 'on' : ''}"></i>`).join('');
  $('back').style.visibility = step && s !== 'done' ? 'visible' : 'hidden';
  const next = $<HTMLButtonElement>('next');
  const nAi = FREE.filter((f) => KEYS[f.p]).length;
  next.textContent =
    s === 'welcome'
      ? 'Vamos lá!'
      : s === 'done'
        ? 'Abrir o OpenKobi'
        : s === 'ai'
          ? nAi
            ? 'Continuar'
            : 'Conectar depois'
          : s === 'key'
            ? 'Ok, essa mesmo'
            : s === 'test'
              ? testOk
                ? 'Continuar'
                : 'Pular o teste'
              : s === 'mic'
                ? micVerdict && micVerdict.ok
                  ? 'Continuar'
                  : 'Continuar mesmo assim'
                : 'Continuar';
  next.classList.toggle(
    'pri',
    !(s === 'ai' && !nAi) &&
      !(s === 'test' && !testOk) &&
      !(s === 'mic' && !(micVerdict && micVerdict.ok)),
  );
  next.disabled = s === 'key' && capturing;
}

/* ---- IA: conectar as chaves grátis (mesmo caminho da tela Cérebro) ---- */
async function saveKey(p: string): Promise<void> {
  const el = document.getElementById('key-' + p) as HTMLInputElement | null;
  const k = el ? el.value.trim() : '';
  if (!k || saving) return;
  saving = p;
  keyErr = '';
  render();
  const out = await connectAiKey(p, k);
  saving = '';
  if (!out.ok) {
    keyErr = out.error || '';
    keyErrP = p;
  }
  KEYS = out.keys;
  render();
}

/* ---- tecla de falar ---- */
// enquanto você escolhe e testa a tecla aqui, ela fica desligada no sistema (senão o Kobi de verdade abriria junto)
async function sysKey(on: boolean): Promise<void> {
  if (on === !keyOff) return;
  keyOff = !on;
  try {
    await api.action('settings', on ? { talkKey: cfg.talkKey, talkMode: 'hold' } : { talkKey: '' });
  } catch {
    // sem conexão com o main: a tecla fica como estava
  }
}
let heldCode = '';
document.addEventListener('keydown', (e) => {
  if (cur() === 'key' && capturing) {
    e.preventDefault();
    e.stopPropagation();
    if (e.key === 'Escape') {
      capturing = false;
      keyMsg = '';
      return render();
    }
    const acc = accelOf(e);
    if (acc === '') return;
    if (acc === null) {
      keyMsg = 'Essa tecla não pode ser usada. Tente outra.';
      return render();
    }
    if (acc === false) {
      keyMsg =
        'Uma letra ou número sozinho atrapalharia sua digitação. Use com Ctrl ou Alt, ou escolha uma tecla F (F8, F9…).';
      return render();
    }
    cfg.talkKey = acc;
    capturing = false;
    keyMsg = '';
    return render();
  }
  if (cur() === 'test') {
    if (e.repeat) {
      e.preventDefault();
      return;
    }
    const acc = accelOf(e);
    if (acc !== cfg.talkKey) return;
    e.preventDefault();
    if (holding) return;
    holding = true;
    heldCode = e.code;
    testHeard = '';
    testOk = null;
    testMsg = '';
    render();
    void KVoice.talk({ hold: true }).then((ok) => {
      if (!ok) {
        holding = false;
        testOk = false;
        testMsg = 'Não consegui abrir o microfone. Confira no próximo passo.';
        render();
      }
    });
    return;
  }
  const t = e.target as HTMLElement;
  if (e.key === 'Enter' && t.tagName !== 'SELECT' && t.tagName !== 'INPUT') $('next').click();
});
document.addEventListener('keyup', (e) => {
  if (cur() !== 'test' || !holding) return;
  if (e.code === heldCode || ['Control', 'Alt', 'Shift', 'Meta'].includes(e.key)) {
    holding = false;
    render();
    KVoice.release();
  }
});
window.addEventListener('blur', () => {
  if (holding) {
    holding = false;
    KVoice.release();
    render();
  }
});

/* ---- microfone: "diga Ei, Kobi" ---- */
// barrinha de volume (teste da tecla e do microfone)
async function micTest(): Promise<void> {
  if (probing) return;
  probing = true;
  micHeard = '';
  micVerdict = null;
  render();
  const { result: r, peak } = await runMicProbe({
    onLevel: (l) => {
      const el = document.getElementById('lv');
      if (el) el.style.width = Math.min(100, l * 500) + '%';
    },
    run: async () => {
      try {
        return await KVoice.wakeProbe(9000, (p) => {
          micHeard = p;
          const el = document.getElementById('mheard');
          if (el && p) {
            el.textContent = '“' + p + '”';
            el.classList.remove('muted');
          }
        });
      } catch {
        return null;
      }
    },
  });
  probing = false;
  if (r === null)
    micVerdict = {
      ok: false,
      text: '✗ Não consegui abrir o microfone. Libere em Configurações do Windows → Privacidade → Microfone.',
    };
  else if (r.ok) {
    micVerdict = { ok: true, text: '✓ Te ouvi me chamando!' };
    micHeard = micHeard || 'Ei, ' + NAME;
  } else if (peak < 0.015)
    micVerdict = {
      ok: false,
      text: '✗ Silêncio total. Esse microfone não está captando: escolha outro na lista.',
    };
  else
    micVerdict = {
      ok: false,
      text: `Ouvi som, mas não o chamado. Tente de novo, falando "Ei, ${NAME}" com calma.`,
    };
  render();
  if (r && r.ok && !welcomed) {
    welcomed = true;
    // primeira vez que ele ouve: dá as boas-vindas em voz alta e mostra a configuração completa
    try {
      await KVoice.speak(`Bem-vindo ao ${NAME}, senhor. Ficarei aqui no entalho, no topo.`, {
        ...(S ? S.settings.voice : {}),
        tts: true,
      });
    } catch {
      // sem voz neste PC: segue para o fim
    }
    if (cur() === 'mic') {
      step = STEPS.indexOf('done');
      render();
    }
  }
}
setInterval(() => {
  if (probing) return;
  const el = document.getElementById('lv');
  if (!el) return;
  const l = KVoice.level || 0;
  el.style.width = (holding ? Math.min(100, l * 500) : 0) + '%';
}, 60);

/* ---- navegação ---- */
async function enter(): Promise<void> {
  const s = cur();
  if (s === 'ai') {
    try {
      KEYS = (await api.aiKeys()) as Record<string, unknown>;
    } catch {
      // sem conexão com o main: mantém as chaves da tela
    }
  }
  if (s === 'key' || s === 'test') await sysKey(false);
  else await sysKey(true);
  if (s === 'test') {
    testHeard = '';
    testOk = null;
    testMsg = '';
    try {
      KVoice.setWarm(true);
    } catch {
      // voz ainda não carregou
    }
  } else {
    try {
      KVoice.setWarm(false);
    } catch {
      // voz ainda não carregou
    }
  }
  if (s === 'mic' && !MICS.length)
    KVoice.devices()
      .then((l) => {
        MICS = l;
        if (cur() === 'mic') render();
      })
      .catch(() => {
        // sem lista de microfones: fica o "Padrão do Windows"
      });
  render();
}
async function finish(): Promise<void> {
  await sysKey(true);
  const any = FREE.some((f) => KEYS[f.p]);
  await api.action('settings', {
    notch: true,
    notchName: NAME,
    launchAtStartup: true,
    talkKey: cfg.talkKey,
    talkMode: 'hold',
    voice: { wake: true, tts: true, micId: cfg.micId },
    ...(any ? { ai: { autoFree: true } } : {}),
  });
  try {
    void api.voicePause(false);
  } catch {
    // sem conexão com o main
  }
  void api.onboardDone();
}
stage.addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLElement>('button');
  if (!b) return;
  const d = b.dataset;
  if (d['ext']) return void api.openExternal(d['ext']);
  if (d['save']) return void saveKey(d['save']);
  if (b.id === 'kchange') {
    capturing = true;
    keyMsg = '';
    return render();
  }
  if (b.id === 'kcancel') {
    capturing = false;
    keyMsg = '';
    return render();
  }
  if (b.id === 'mtest') return void micTest();
});
stage.addEventListener('keydown', (e) => {
  const t = e.target as HTMLElement;
  if (e.key === 'Enter' && t.id && t.id.startsWith('key-')) {
    e.preventDefault();
    void saveKey(t.id.slice(4));
  }
});
stage.addEventListener('paste', (e) => {
  const t = e.target as HTMLElement | null;
  if (t && t.id && t.id.startsWith('key-')) setTimeout(() => void saveKey(t.id.slice(4)), 60);
}); // colou a chave: já conecta
stage.addEventListener('change', (e) => {
  const t = e.target as HTMLSelectElement;
  if (t.id === 'micSel') {
    cfg.micId = t.value;
    try {
      KVoice.restart();
    } catch {
      // voz ainda não carregou
    }
    micVerdict = null;
    micHeard = '';
    render();
  }
});
$('next').onclick = () => {
  if (cur() === 'done') return void finish();
  if (capturing) return;
  step = Math.min(STEPS.length - 1, step + 1);
  void enter();
};
$('back').onclick = () => {
  capturing = false;
  step = Math.max(0, step - 1);
  void enter();
};
$('x').onclick = async () => {
  await sysKey(true);
  try {
    void api.voicePause(false);
  } catch {
    // sem conexão com o main
  }
  void api.onboardDone();
};

void (async function () {
  S = (await api.getState()) as unknown as ObState;
  applyAppTheme({
    appTheme: S.settings.appTheme,
    accent: S.settings.notchCfg && S.settings.notchCfg.accent,
  });
  cfg.micId = (S.settings.voice && S.settings.voice.micId) || '';
  cfg.talkKey = S.settings.talkKey || 'Ctrl+Alt+Space';
  try {
    void api.voicePause(true);
  } catch {
    // sem conexão com o main
  } // o Kobi do entalho fica quieto enquanto você configura
  try {
    KEYS = (await api.aiKeys()) as Record<string, unknown>;
  } catch {
    // sem conexão com o main: segue sem as chaves
  }
  const q = new URLSearchParams(location.search).get('step');
  if (q && STEPS.includes(q)) step = STEPS.indexOf(q); // (testes) abre direto num passo
  await enter();
  if (cur() === 'welcome') setTimeout(confetti, 300);
})();

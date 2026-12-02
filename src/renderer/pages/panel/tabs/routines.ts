/** Abas Rotinas e Funções (ensinar apps/sites, pedidos aprendidos, bem-estar, textos rápidos e notas). */
import { api } from '../../../shared/api-client';
import { esc } from '../../../shared/ui/esc';
import type { Routine, RoutineStep } from '../../../../shared/types/state';
import { $, P, cl, hub, hubTab, name, pl, setS, sw, toast } from '../ctx';

const STEP_TYPES = [
  ['open', '🚀 Abrir app/site'],
  ['window', '🪟 Organizar janela'],
  ['minall', '➖ Minimizar tudo'],
  ['vpn', '🔒 Conectar VPN'],
  ['wait', '⏳ Esperar'],
  ['say', '💬 Falar'],
  ['music', '🎵 Música'],
  ['timer', '⏱ Timer'],
  ['habit', '💧 Hábito'],
  ['summary', '📋 Resumo do dia'],
  ['briefing', '🎩 Apresentação J.A.R.V.I.S'],
  ['volume', '🔊 Volume'],
];

// Apresentação J.A.R.V.I.S: volumes da música (Spotify) e do PC enquanto ele fala e no final. 0 = não mexer
const BF_VOL: [string, string, number][] = [
  ['pcStart', '🔊 PC no início', 0],
  ['mTalk', '🎵 Música enquanto ele fala', 50],
  ['pcTalk', '🔊 PC enquanto ele fala', 0],
  ['mEnd', '🎵 Música no final', 100],
  ['pcEnd', '🔊 PC no final', 0], // 4.9.23 (BUGS #46)
];
export const bfPct = (v: number): string => (v > 0 ? v + '%' : 'não mexer');
function bfVolHTML(st: RoutineStep & Record<string, unknown>, ri: number, si: number): string {
  return `<div class="bfvol">${BF_VOL.map(([k, l, d]) => {
    const v = st[k] == null ? d : Number(st[k]);
    return `<label><span>${l}</span><b data-bfv="${ri}|${si}|${k}">${bfPct(v)}</b><input type="range" min="0" max="100" step="5" value="${v}" data-stf="${ri}|${si}|${k}" style="--p:${v}%"></label>`;
  }).join('')}</div>`;
}

const FEATS = [
  [
    '▶️',
    'YouTube',
    '"abre um vídeo do Cariani no YouTube", "coloca o clipe de Natanzinho Lima" (já toca o vídeo)',
  ],
  [
    '🔍',
    'Verificar o PC',
    '"meu PC está lento", "o que está travando?", "limpa os arquivos temporários"',
  ],
  [
    '🔊',
    'Volume',
    '"aumenta o som", "mais alto", "abaixa a música", "volume em 40", "volume no máximo"',
  ],
  [
    '🎨',
    'Artes e imagens',
    '"cria uma arte de um gato astronauta", "faz uma logo para minha loja"',
  ],
  ['🎵', 'Música', '"toca Henrique e Juliano", "próxima", "volume em 30", "toca na sala"'],
  ['⏱', 'Timers e foco', '"timer de 10 minutos para a pizza", "modo foco 25", "cronômetro"'],
  [
    '⏰',
    'Lembretes e tarefas',
    '"me lembra de ligar pro cliente em 30 minutos", "cria uma tarefa comprar pão"',
  ],
  ['🌤', 'Clima', '"vai chover hoje?", "como está o clima em Curitiba"'],
  ['💵', 'Cotações', '"quanto está o dólar?", "cotação do bitcoin"'],
  ['🧮', 'Calculadora', '"quanto é 15% de 230", "12 vezes 7 mais 3"'],
  ['🌍', 'Tradutor', '"traduz para inglês bom dia meu amigo"'],
  ['📰', 'Notícias', '"notícias de hoje", "notícias sobre tecnologia"'],
  ['📋', 'Copiados', '"o que eu copiei?", "resume o texto que eu copiei" (com IA)'],
  ['📝', 'Notas', '"anota que preciso comprar café", "minhas notas"'],
  ['📂', 'Arquivos', '"procura o arquivo relatório", "abre meu último download"'],
  ['🧹', 'Organizar', '"organiza minha área de trabalho" (pede confirmação e dá para desfazer)'],
  [
    '🖥',
    'PC',
    '"como está meu PC?", "bloqueia o PC", "desliga o PC em 30 minutos", "cancela o desligamento"',
  ],
  ['❌', 'Apps travados', '"fecha o chrome" (pede confirmação)'],
  ['🔐', 'Senhas', '"gera uma senha de 20" (copia sem falar em voz alta)'],
  ['📎', 'Textos rápidos', '"copia meu pix", "copia meu email"'],
  [
    '🎲',
    'Sorteios e jogos',
    '"cara ou coroa", "joga um dado", "sorteia um número de 1 a 50", "pedra"',
  ],
  ['😂', 'Diversão', '"conta uma piada", "me conta uma curiosidade"'],
  ['📅', 'Datas', '"que horas são?", "quantos dias faltam pro Natal?"'],
  ['🌐', 'Pesquisa', '"pesquisa receita de bolo de cenoura"'],
  ['🚀', 'Abrir coisas', '"abre o YouTube", "abre a calculadora"'],
  ['✨', 'Claude Code', '"organiza meus arquivos por ano no PC" → abre o Claude Code'],
  ['⚡', 'Rotinas', '"modo estudo", "bom dia", "hora da pausa"'],
  ['⭐', 'Bichinho virtual', 'Ganhe XP completando tarefas, hábitos e focos. "qual seu nível?"'],
];

function stepEditor(st: RoutineStep, ri: number, si: number): string {
  const s = st as RoutineStep & {
    app?: string;
    pos?: string;
    mon?: number;
    name?: string;
    s?: number;
    n?: number;
    tema?: string;
    [k: string]: unknown;
  };
  const sel = `<select class="inp" data-stt="${ri}|${si}">${STEP_TYPES.map(([v, l]) => `<option value="${v}"${st.t === v ? ' selected' : ''}>${l}</option>`).join('')}</select>`;
  let f = '';
  if (st.t === 'timer')
    f = `<input class="inp" data-stf="${ri}|${si}|name" value="${esc(st.name || '')}" placeholder="Nome" style="width:140px"><input class="inp" type="number" data-stf="${ri}|${si}|min" value="${st.min || 25}" style="width:80px"> min`;
  if (st.t === 'briefing')
    f = `<span class="muted" style="font-size:12.5px">Bom dia + tempo + tarefas + notícias, em cartões</span><input class="inp" type="number" min="1" max="5" data-stf="${ri}|${si}|n" value="${s.n || 4}" style="width:64px" title="Quantas notícias"><input class="inp" data-stf="${ri}|${si}|tema" value="${esc(s.tema || '')}" placeholder="Tema das notícias (opcional)" style="width:190px">`;
  if (st.t === 'music')
    f = `<select class="inp" data-stf="${ri}|${si}|a">${[
      ['play', 'Tocar'],
      ['pause', 'Pausar'],
      ['next', 'Próxima'],
      ['search', 'Buscar e tocar'],
    ]
      .map(([v, l]) => `<option value="${v}"${st.a === v ? ' selected' : ''}>${l}</option>`)
      .join(
        '',
      )}</select>${st.a === 'search' ? `<input class="inp" data-stf="${ri}|${si}|q" value="${esc(st.q || '')}" placeholder="Música ou artista">` : ''}`;
  if (st.t === 'open')
    f = `<input class="inp" data-stf="${ri}|${si}|target" value="${esc(st.target || '')}" placeholder="Nome do app, https://site ou arquivo" style="width:260px"><button class="btn sm" data-stpick="${ri}|${si}|file" title="Escolher um programa, atalho ou arquivo do PC">📁 Escolher app ou arquivo</button><button class="btn sm" data-stpick="${ri}|${si}|folder" title="Escolher uma pasta">📂 Pasta</button>`;
  if (st.t === 'say')
    f = `<input class="inp" data-stf="${ri}|${si}|text" value="${esc(st.text || '')}" placeholder="O que o ${esc(name())} fala" style="width:300px">`;
  if (st.t === 'habit')
    f = `<select class="inp" data-stf="${ri}|${si}|id">${P.S.habits.map((h) => `<option value="${h.id}"${st.id === h.id ? ' selected' : ''}>${esc(h.icon + ' ' + h.name)}</option>`).join('')}</select>`;
  if (st.t === 'volume')
    f = `<input class="inp" type="number" min="0" max="100" data-stf="${ri}|${si}|v" value="${st.v ?? 30}" style="width:80px"> %`;
  if (st.t === 'window')
    f = `<input class="inp" data-stf="${ri}|${si}|app" value="${esc(s.app || '')}" placeholder="App (ex.: Chrome)" style="width:150px"><select class="inp" data-stf="${ri}|${si}|pos">${[
      ['max', 'Tela cheia'],
      ['left', 'Metade esquerda'],
      ['right', 'Metade direita'],
      ['min', 'Minimizar'],
      ['front', 'Trazer pra frente'],
    ]
      .map(([v, l]) => `<option value="${v}"${(s.pos || 'max') === v ? ' selected' : ''}>${l}</option>`)
      .join(
        '',
      )}</select>${['max', 'left', 'right'].includes(s.pos || 'max') ? `<select class="inp" data-stf="${ri}|${si}|mon">${[1, 2, 3].map((n) => `<option value="${n}"${Number(s.mon || 1) === n ? ' selected' : ''}>Monitor ${n}</option>`).join('')}</select>` : ''}`;
  if (st.t === 'vpn')
    f = `<input class="inp" data-stf="${ri}|${si}|name" value="${esc(s.name || '')}" placeholder="Nome da VPN (Configurações → VPN)" style="width:260px">`;
  if (st.t === 'wait')
    f = `<input class="inp" type="number" min="1" max="60" data-stf="${ri}|${si}|s" value="${s.s || 2}" style="width:80px"> segundos`;
  if (st.t === 'minall') f = '<span class="muted" style="font-size:12.5px">Minimiza todas as janelas</span>';
  const bf = st.t === 'briefing' ? bfVolHTML(s, ri, si) : '';
  return `<div class="step${bf ? ' stepbf' : ''}"><span class="n">${si + 1}</span>${sel}${f}<span style="flex:1"></span><button class="btn sm" data-strm="${ri}|${si}">✕</button>${bf}</div>`;
}

function resumoHTML(): string {
  const R: Record<string, boolean | string> = {
    saudacao: true,
    tarefas: true,
    ontem: true,
    agenda: true,
    clima: true,
    emails: true,
    noticias: true,
    tratamento: 'senhor',
    temaNoticias: '',
    ...(P.S.settings.resumo || {}),
  };
  const row = (k: string, t: string, s: string) =>
    `<div class="row"><div class="lbl"><b>${t}</b><span>${s}</span></div>${sw('resumo.' + k, R[k] !== false)}</div>`;
  return `<h2>📋 Resumo do dia</h2><div class="lead" style="margin-top:-4px">O que o ${esc(name())} fala quando você pede "resumo do dia" (ou numa rotina de bom dia).</div><div class="group">
    ${row('saudacao', 'Bom dia, boa tarde ou boa noite', 'Começa cumprimentando')}
    <div class="row"><div class="lbl"><b>Como ele te chama</b></div><div class="seg">${[
      ['senhor', 'Senhor'],
      ['senhora', 'Senhora'],
      ['nome', 'Pelo nome'],
      ['nenhum', 'Nada'],
    ]
      .map(
        ([v, l]) =>
          `<button class="${R['tratamento'] === v ? 'on' : ''}" data-set="resumo.tratamento" data-v="${v}">${l}</button>`,
      )
      .join('')}</div></div>
    ${row('tarefas', 'Tarefas e lembretes de hoje', 'O que está marcado para o dia')}
    ${row('ontem', 'O que ficou de antes', 'Tarefas atrasadas, que passaram para hoje')}
    ${row('agenda', 'Agenda', 'Compromissos de hoje do Google Agenda, Outlook ou iCloud (conecte em Celular)')}
    ${row('clima', 'Clima', 'Temperatura e chance de chuva ou temporal na sua cidade')}
    ${row('emails', 'E-mails', 'Os últimos e-mails importantes (conecte o e-mail em Celular)')}
    ${row('noticias', 'Notícias', 'As principais notícias do dia')}
    ${R['noticias'] !== false ? `<div class="row"><div class="lbl"><b>Notícias sobre</b><span>Deixe vazio para as principais do dia</span></div><input class="inp" data-setchange="resumo.temaNoticias" value="${esc(String(R['temaNoticias'] || ''))}" placeholder="Ex.: tecnologia, futebol, economia" style="width:240px"></div>` : ''}
  </div>`;
}

export function vRoutines(): string {
  if (!P.RT) P.RT = JSON.parse(JSON.stringify(P.S.routines || []));
  return `<div style="display:flex;align-items:center;gap:10px"><h1 style="flex:1">Rotinas</h1><button class="btn" data-act="rtadd">+ Nova rotina</button><button class="btn pri" data-act="rtsave">Salvar</button></div>
  <div class="lead">Uma frase faz várias coisas de uma vez: abrir apps, arquivos e sites, organizar as janelas nos monitores, minimizar, conectar a VPN, tocar música e falar quando terminar. Escolha a <b>frase</b> que inicia a rotina e diga "Ei, ${esc(name())}, <i>frase</i>" (funciona sem internet), ou toque em Rodar.<br><span class="muted">Também dá para criar por voz: "cria uma rotina chamada iniciar meu trabalho: abre o Teams, coloca o Chrome no monitor 2 e diz tudo pronto".</span></div>
  ${(P.RT as Routine[])
    .map(
      (
        r,
        ri,
      ) => `<div class="rt"><div class="rt-h"><span style="font-size:22px">⚡</span><input class="inp" data-rtf="${ri}|name" value="${esc(r.name)}" style="width:200px"><span class="muted" title="Pode colocar várias, separadas por vírgula">frases:</span><input class="inp" data-rtf="${ri}|phrase" value="${esc(r.phrase)}" placeholder="Várias? Separe por vírgula: bom dia jarvis, acorda jarvis" title="Pode colocar várias frases, separadas por vírgula" style="flex:1"><button class="btn sm pri" data-rtrun="${esc(r.name)}">▶ Rodar</button><button class="btn sm red" data-rtdel="${ri}">Excluir</button></div>
    ${(r.steps || []).map((st, si) => stepEditor(st, ri, si)).join('')}<button class="btn sm" data-stadd="${ri}" style="margin-top:6px">+ Ação</button></div>`,
    )
    .join('')}
  ${resumoHTML()}`;
}

function learnHTML(): string {
  const L = P.S.settings.learned || [];
  return `<h2>🎓 Ensinar o ${esc(name())} a abrir</h2><div class="group">
    <div class="row" style="display:block"><div class="lbl"><b>Dê um nome e mostre o que abrir</b><span>Ex.: <b>painel da TV</b> → o site da sua TV, ou um programa, ícone ou pasta do PC. Depois é só falar <b>"abre o painel da TV"</b>.</span></div>
      <div class="learnbox" id="learnDrop">
        <input class="inp" id="lname" data-key="lname" placeholder="Nome (ex.: painel da TV)">
        <input class="inp" id="ltarget" data-key="ltarget" placeholder="Site (ex.: 192.168.0.10) — ou arraste um ícone aqui">
        <div class="lbtns"><button class="btn sm" data-act="lpick">📂 Escolher programa ou ícone…</button><button class="btn sm" data-act="lfolder">📁 Pasta…</button><button class="btn pri sm" data-act="lsave">🎓 Ensinar</button></div>
      </div></div>
    ${L.length ? L.map((x) => `<div class="row"><span style="font-size:18px">${/^(https?:|www\.)|^[\w-]+(\.[\w-]+)+/i.test(x.target) ? '🌐' : '🖥️'}</span><div class="lbl"><b>"${esc(x.name)}"</b><span class="mono" style="word-break:break-all">${esc(x.target)}</span></div><button class="btn sm" data-ltest="${esc(x.id)}">▶ Testar</button><button class="btn sm" data-ldel="${esc(x.id)}" title="Esquecer">✕</button></div>`).join('') : '<div class="row muted">Nada ensinado ainda.</div>'}
  </div>`;
}

function learnedCmdsHTML(): string {
  const L = Object.entries(P.S.settings.cmdCache || {})
    .filter(([, c]) => c && c.n >= 2)
    .sort((a, b) => b[1].n - a[1].n)
    .slice(0, 12);
  if (!L.length) return '';
  return `<h2>⚡ Pedidos que ele já aprendeu</h2><div class="group"><div class="row"><div class="lbl"><b>Faz na hora, sem pensar</b><span>Você pediu essas coisas várias vezes, então o ${esc(name())} já sabe o que fazer e responde mais rápido.</span></div></div>
    ${L.map(([k, c]) => `<div class="row"><span style="font-size:16px">⚡</span><div class="lbl"><b>"${esc(c.said || k)}"</b><span>${c.n}× · ${esc(c.tool)}</span></div><button class="btn sm" data-cmddel="${esc(k)}" title="Esquecer">✕</button></div>`).join('')}</div>`;
}

export async function learnSave(): Promise<void> {
  const n = $('lname');
  const t = $('ltarget');
  const nome = n && n.value.trim();
  const alvo = t && t.value.trim().replace(/^"|"$/g, '');
  if (!nome) {
    toast('Dê um nome (ex.: painel da TV)');
    return;
  }
  if (!alvo) {
    toast('Escolha o programa ou escreva o site');
    return;
  }
  const L = (P.S.settings.learned || [])
    .filter((x) => x.name.toLowerCase() !== nome.toLowerCase())
    .concat([{ id: Date.now().toString(36), name: nome, target: alvo }]);
  await setS('learned', L);
  n.value = '';
  t.value = '';
  toast(`Aprendi! Fale "abre ${nome}" 🎓`);
  if (api.kobiMood) api.kobiMood('success');
}

export function initLearnDrop(): void {
  document.addEventListener('dragover', (e) => {
    if ((e.target as HTMLInputElement).closest && cl(e.target, '#learnDrop')) {
      e.preventDefault();
      cl(e.target, '#learnDrop').classList.add('over');
    }
  });
  document.addEventListener('dragleave', (e) => {
    const d = (e.target as HTMLInputElement).closest && cl(e.target, '#learnDrop');
    if (d) d.classList.remove('over');
  });
  document.addEventListener('drop', (e) => {
    const d = (e.target as HTMLInputElement).closest && cl(e.target, '#learnDrop');
    if (!d) return;
    e.preventDefault();
    d.classList.remove('over');
    const t = $('ltarget');
    const n = $('lname');
    const f = (e.dataTransfer as DataTransfer).files && (e.dataTransfer as DataTransfer).files[0];
    let v: string = f && api.pathForFile ? api.pathForFile(f) : '';
    if (!v)
      v = (
        (e.dataTransfer as DataTransfer).getData('text/uri-list') ||
        (e.dataTransfer as DataTransfer).getData('text/plain') ||
        ''
      )
        .split('\n')
        .slice(0, 1)
        .join('')
        .trim();
    if (v && t) {
      t.value = v;
      if (n && !n.value && f) n.value = f.name.replace(/\.(lnk|url|exe)$/i, '');
      toast('Agora é só dar um nome e clicar em Ensinar');
    }
  });
}

export function vFeats(): string {
  const w = P.S.settings.wellness || {};
  const sn = P.S.snippets || [];
  const notes = (P.S.notes || []).slice().reverse();
  return `<h1>Funções</h1><div class="lead">Tudo o que o ${esc(name())} sabe fazer. Fale ou escreva do seu jeito — estes são só exemplos.</div>
  <div class="hubs">
    ${hubTab('routines', 'Várias ações com uma frase · ' + pl((P.S.routines || []).length, 'rotina', 'rotinas'))}
    ${hubTab('integr', 'Webhooks, Todoist, casa inteligente, Telegram')}
    ${hubTab('chat', 'Converse por texto com o ' + esc(name()))}
    ${hub('data-act="tasksapp"', 'check', '#9BF35A', 'App de Tarefas', 'Listas, prioridades, alarmes, subtarefas, foco e estatísticas')}
    ${hub('data-tab="widgets"', 'widgets', '#5AD8FF', 'Widgets', 'Relógio, clima, calendário, música, notas e mais na área de trabalho')}
    ${hub('data-tab="integr"', 'music', '#1ED760', 'Música', 'Escolha onde tocar: Spotify, YouTube Music, Deezer ou navegador')}
  </div>
  ${learnHTML()}
  ${learnedCmdsHTML()}
  <h2>O que ele sabe fazer</h2>
  <div class="cards" style="grid-template-columns:repeat(2,1fr)">${FEATS.map(([i, t, ex]) => `<div class="mcard" style="padding:14px 16px"><div style="display:flex;gap:10px;align-items:center"><span style="font-size:22px">${i}</span><b style="margin:0">${t}</b></div><span>${esc(ex)}</span></div>`).join('')}</div>
  <h2>Bem-estar</h2><div class="group">
    <div class="row"><div class="lbl"><b>💧 Lembrar de beber água</b></div>${sw('wellness.water.on', w.water && w.water.on)}<select class="inp" data-selnum="wellness.water.every">${[30, 45, 60, 90, 120].map((m) => `<option value="${m}"${((w.water || {}).every || 60) === m ? ' selected' : ''}>a cada ${m} min</option>`).join('')}</select></div>
    <div class="row"><div class="lbl"><b>🧘 Pausa para alongar e descansar os olhos</b></div>${sw('wellness.stretch.on', w.stretch && w.stretch.on)}<select class="inp" data-selnum="wellness.stretch.every">${[25, 50, 60, 90].map((m) => `<option value="${m}"${((w.stretch || {}).every || 50) === m ? ' selected' : ''}>a cada ${m} min</option>`).join('')}</select></div>
    <div class="row"><div class="lbl"><b>🔥 Alertas do PC</b><span>Avisa quando o processador, a memória ou o disco ficam no limite</span></div>${sw('alerts.on', (P.S.settings.alerts || {}).on !== false)}</div>
  </div>
  <h2>Textos rápidos</h2><div class="group">
    ${sn.map((s) => `<div class="row"><div class="lbl"><b>${esc(s.name)}</b><span>${esc(s.text.slice(0, 80))}</span></div><button class="btn sm red" data-snrm="${s.id}">Excluir</button></div>`).join('')}
    <div class="row"><input class="inp" id="snn" data-key="snn" placeholder="Nome (ex.: meu pix)" style="width:180px"><input class="inp" id="snt" data-key="snt" placeholder="Texto que será copiado" style="flex:1"><button class="btn pri sm" data-act="snadd">Salvar</button></div>
  </div>
  <h2>Notas</h2><div class="group">${
    notes.length
      ? notes
          .slice(0, 20)
          .map(
            (n) =>
              `<div class="row"><div class="lbl"><b style="font-weight:500">${esc(n.text)}</b><span>${new Date(n.at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</span></div><button class="btn sm red" data-ntrm="${n.id}">Excluir</button></div>`,
          )
          .join('')
      : `<div class="row muted">Diga "anota que…" para o ${esc(name())}.</div>`
  }</div>`;
}

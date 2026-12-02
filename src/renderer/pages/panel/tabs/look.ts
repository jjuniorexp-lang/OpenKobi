/** Abas Visual e Entalho: personalização do mascote (corpo, olhos, acessório) e do entalho (layout, notificações, cartões). */
import { nameCtl } from './voice-print';
import { api } from '../../../shared/api-client';
import { KOBI } from '../../../shared/kobi-mascot';
import { esc } from '../../../shared/ui/esc';
import { defaultHomeCfg } from '../../../../shared/defaults';
import { APP_THEME_LIST, getAppTheme } from '../../../../shared/themes';
import type { NotchCfg } from '../../../../shared/types/settings';
import { FMT, K, P, kobi, name, render, rng, sw } from '../ctx';

const ACCENTS = ['#F2F4F8', '#5AD8FF', '#9BF35A', '#FF7AC8', '#FFD25A', '#B78CFF', '#F2A24A', '#181A22'];

const HOME_CARDS: [string, string, string][] = [
  ['reminders', '⏰', 'Lembretes'],
  ['water', '💧', 'Água'],
  ['tasks', '✅', 'Tarefas'],
  ['alert', '🔔', 'Próximo aviso'],
  ['timers', '⏱', 'Timers'],
  ['clock', '🕐', 'Hora e data'],
  ['habits', '🔥', 'Hábitos do dia'],
  ['cpu', '💻', 'Uso do PC'],
  ['xp', '⭐', 'Nível do OpenKobi'],
  ['music', '🎵', 'Música'],
  ['memory', '💭', 'Memórias'],
  ['chat', '💬', 'Conversa'],
];

const LAYOUTS: [string, string, string][] = [
  ['classic', 'Clássico', 'Conversa, player e cartões'],
  ['bento', 'Bento', 'Blocos de tamanhos diferentes'],
  ['focus', 'Conversa no centro', 'Estilo assistente'],
  ['strip', 'Faixa compacta', 'Sem menu lateral, mais baixo'],
  ['minimal', 'Minimalista', 'Só o essencial'],
  ['dash', 'Painel', 'Até 6 cartões grandes'],
  ['apps', 'Atalhos', 'Botões grandes das funções'],
  ['musicx', 'Música em destaque', 'Player grande com capa'],
  ['clock', 'Relógio', 'Hora grande e próximos avisos'],
];

const NAV_FNS: [string, string, string][] = [
  ['chat', '💬', 'Conversa'],
  ['memory', '🧠', 'Memória'],
  ['tasks', '✅', 'Tarefas'],
  ['reminders', '⏰', 'Lembretes'],
  ['habits', '🔥', 'Hábitos'],
  ['timers', '⏱', 'Timers'],
  ['clip', '📋', 'Copiados'],
  ['routines', '⚡', 'Rotinas'],
  ['pc', '💻', 'Meu PC'],
  ['imm', '🖥️', 'Modo imersivo'],
];

const LAYOUT_PREV: Record<string, string> = {
  dash: '<i style="left:0;top:0;width:100%;height:14%"></i><i style="left:0;top:20%;width:31%;height:30%"></i><i style="left:34.5%;top:20%;width:31%;height:30%"></i><i style="left:69%;top:20%;width:31%;height:30%" class="gr"></i><i style="left:0;top:54%;width:31%;height:30%"></i><i style="left:34.5%;top:54%;width:31%;height:30%"></i><i style="left:69%;top:54%;width:31%;height:30%"></i><i style="left:0;top:88%;width:100%;height:12%"></i>',
  apps: '<i style="left:0;top:0;width:100%;height:14%"></i><i style="left:0;top:22%;width:22%;height:36%"></i><i style="left:26%;top:22%;width:22%;height:36%" class="gr"></i><i style="left:52%;top:22%;width:22%;height:36%"></i><i style="left:78%;top:22%;width:22%;height:36%"></i><i style="left:0;top:64%;width:22%;height:36%"></i><i style="left:26%;top:64%;width:22%;height:36%"></i><i style="left:52%;top:64%;width:22%;height:36%"></i><i style="left:78%;top:64%;width:22%;height:36%"></i>',
  musicx:
    '<i style="left:0;top:0;width:100%;height:56%" class="gr"></i><i style="left:0;top:62%;width:100%;height:14%"></i><i style="left:0;top:82%;width:31%;height:18%"></i><i style="left:34.5%;top:82%;width:31%;height:18%"></i><i style="left:69%;top:82%;width:31%;height:18%"></i>',
  clock:
    '<i style="left:20%;top:6%;width:60%;height:34%" class="gr"></i><i style="left:30%;top:44%;width:40%;height:8%"></i><i style="left:0;top:60%;width:31%;height:20%"></i><i style="left:34.5%;top:60%;width:31%;height:20%"></i><i style="left:69%;top:60%;width:31%;height:20%"></i><i style="left:0;top:86%;width:100%;height:14%"></i>',
  classic:
    '<i style="left:0;top:0;width:28%;height:100%"></i><i style="left:32%;top:0;width:68%;height:18%"></i><i style="left:32%;top:24%;width:40%;height:44%"></i><i style="left:76%;top:24%;width:24%;height:44%" class="gr"></i><i style="left:32%;top:74%;width:68%;height:26%"></i>',
  bento:
    '<i style="left:0;top:0;width:100%;height:18%"></i><i style="left:0;top:24%;width:38%;height:76%" class="gr"></i><i style="left:42%;top:24%;width:27%;height:36%"></i><i style="left:73%;top:24%;width:27%;height:36%"></i><i style="left:42%;top:64%;width:58%;height:36%"></i>',
  focus:
    '<i style="left:22%;top:4%;width:16%;height:22%;border-radius:40%"></i><i style="left:6%;top:32%;width:48%;height:20%"></i><i style="left:2%;top:80%;width:56%;height:18%"></i><i style="left:64%;top:0;width:36%;height:44%" class="gr"></i><i style="left:64%;top:50%;width:36%;height:22%"></i><i style="left:64%;top:78%;width:36%;height:22%"></i>',
  strip:
    '<i style="left:0;top:0;width:100%;height:14%"></i><i style="left:0;top:22%;width:31%;height:48%" class="gr"></i><i style="left:35%;top:22%;width:20%;height:48%"></i><i style="left:58%;top:22%;width:20%;height:48%"></i><i style="left:81%;top:22%;width:19%;height:48%"></i><i style="left:0;top:78%;width:100%;height:22%"></i>',
  minimal:
    '<i style="left:0;top:4%;width:14%;height:26%;border-radius:40%"></i><i style="left:18%;top:6%;width:82%;height:22%"></i><i style="left:0;top:40%;width:100%;height:20%"></i><i style="left:0;top:68%;width:100%;height:30%" class="gr"></i>',
};

let NAPPS: string[] | null = null;
let COMPAT: boolean | null = null;

export function getCompat(): boolean {
  return !!COMPAT;
}

export function resetLookState(): void {
  NAPPS = null;
  COMPAT = null;
}

export function homeCfg(c?: NotchCfg) {
  return defaultHomeCfg((c || P.S.settings.notchCfg).home);
}

function notifEditorHTML(c: NotchCfg): string {
  const n = c.notifs || {};
  const sel = n.apps || [];
  if (NAPPS === null && !P.IDXING) {
    NAPPS = [];
    api.notifApps().then((L) => {
      NAPPS = L;
      if (P.tab === 'notch') render(true);
    });
  }
  const base = ['WhatsApp', 'Gmail', 'Outlook', 'Telegram', 'Instagram', 'Discord', 'Teams'];
  const all = [...new Set(base.concat(NAPPS || []))];
  return `<h2>🔔 Notificações no entalho</h2><div class="group">
    <div class="row"><div class="lbl"><b>Mostrar notificações no entalho</b><span>Quando chega uma notificação dos apps escolhidos, o ${esc(name())} chega para o lado e ela aparece no topo. Clique para abrir o app.</span></div>${sw('notchCfg.notifs.on', !!n.on)}</div>
    ${
      n.on
        ? `<div class="row"><div class="lbl"><b>Mostrar o texto da mensagem</b><span>Desligado: aparece só o nome de quem mandou</span></div>${sw('notchCfg.notifs.preview', n.preview !== false)}</div>
    <div class="row" style="display:block"><div class="lbl" style="margin-bottom:8px"><b>Quais apps</b><span>${sel.length ? 'Só os marcados' : 'Nenhum marcado = todos os apps'}</span></div>
      <div class="chipsel">${all.map((a) => `<button class="chip${sel.includes(a) ? ' on' : ''}" data-napp="${esc(a)}">${sel.includes(a) ? '✓ ' : ''}${esc(a)}</button>`).join('')}</div></div>`
        : ''
    }
  </div>`;
}

function homeEditorHTML(c: NotchCfg): string {
  const h = homeCfg(c);
  const cur = c.layout || 'classic';
  const navOff = c.navOff || [];
  return `<h2>Layout do Início</h2><div class="group"><div class="row" style="display:block">
      <div class="tiles" style="grid-template-columns:repeat(5,1fr)">${LAYOUTS.map(([id, l, d]) => `<button class="tile${cur === id ? ' on' : ''}" data-set="notchCfg.layout" data-v="${id}"><span class="lprev">${LAYOUT_PREV[id]}</span><b style="color:var(--fg)">${l}</b><span>${d}</span></button>`).join('')}</div></div></div>
  <h2>Funções no menu do entalho</h2><div class="group"><div class="row" style="display:block">
      <div class="lbl" style="margin-bottom:10px"><b>Escolha o que aparece</b><span>Toque para mostrar/esconder. Escondida, a função continua funcionando por voz. O Início sempre aparece.</span></div>
      <div class="tiles" style="grid-template-columns:repeat(6,1fr)">${NAV_FNS.map(
        ([id, ico, l]) => {
          const on = !navOff.includes(id);
          return `<button class="tile${on ? ' on' : ''}" data-navfn="${id}"><span style="font-size:22px">${ico}</span><span>${l}</span></button>`;
        },
      ).join('')}</div></div></div>
  ${['classic', 'dash', 'musicx'].includes(cur) ? '' : '<p class="muted" style="margin:6px 4px 0;font-size:12px">Os cartões abaixo aparecem nos layouts Clássico, Painel e Música em destaque.</p>'}
  <h2>Tela inicial do entalho</h2><div class="group">
    <div class="row"><div class="lbl"><b>Saudação ("Olá, ${esc(P.S.settings.userName || 'você')}!")</b></div>${sw('notchCfg.home.greet', h.greet)}</div>
    <div class="row"><div class="lbl"><b>Conversa</b><span>As últimas mensagens</span></div>${sw('notchCfg.home.convo', h.convo)}</div>
    <div class="row"><div class="lbl"><b>Player de música</b><span>Aparece quando tem música tocando</span></div>${sw('notchCfg.home.player', h.player)}</div>
    <div class="row" style="display:block"><div class="lbl" style="margin-bottom:10px"><b>Cartões de baixo</b><span>Toque para ligar/desligar (até 6: o Clássico mostra 4, o Painel mostra 6, a Música mostra 3). A ordem é a ordem em que você escolhe.</span></div>
      <div class="tiles" style="grid-template-columns:repeat(6,1fr)">${HOME_CARDS.map(
        ([id, ico, l]) => {
          const i = h.cards.indexOf(id);
          return `<button class="tile${i >= 0 ? ' on' : ''}" data-hcard="${id}">${i >= 0 ? `<span class="badge">${i + 1}</span>` : ''}<span style="font-size:22px">${ico}</span><span>${l}</span></button>`;
        },
      ).join('')}</div>
      <div style="margin-top:10px;display:flex;gap:8px"><button class="btn sm" data-act="homereset">Voltar ao padrão</button></div></div>
  </div>`;
}

export function vLook(): string {
  const k = K();
  const c = P.S.settings.notchCfg;
  const curTheme = getAppTheme(P.S.settings.appTheme);
  const shape = k.shape && KOBI.SHAPES[k.shape] ? k.shape : 'mochi';
  const finish = k.finish && KOBI.FINISHES[k.finish] ? k.finish : 'clay';
  return `<h1>Personalizar ${esc(name())}</h1><div class="lead">Deixe o ${esc(name())} do seu jeito — tema, forma, acabamento e expressão mudam na hora.</div>
  <div class="custom"><div class="pv"><div class="stage" id="pvKobi">${kobi(200, P.previewMood, 'pv')}</div>
    <div class="moods">${Object.entries(KOBI.MOODS)
      .map(
        ([m, l]) =>
          `<button class="${P.previewMood === m ? 'on' : ''}" data-mood="${m}">${l}</button>`,
      )
      .join('')}</div></div>
  <div>
    <div class="group"><div class="row"><div class="lbl"><b>Nome</b><span>Você chama ele assim: "Ei, ${esc(name())}". Trocou? Grave o chamado novo em Voz → Gravar meu chamado.</span></div>${nameCtl('nameInp')}</div></div>
    <h2>Tema do aplicativo</h2><div class="group">
      <div class="row" style="display:block"><div class="thgrid">${APP_THEME_LIST.map(
        (th) => `<button class="thcard${curTheme.id === th.id ? ' on' : ''}" data-apptheme="${th.id}">
          <div class="thmini" style="background:${th.bg}"><div class="mside" style="background:${th.side}"></div><div class="mmain"><div class="mcard" style="background:${th.card};border:1px solid ${th.line}"></div><div class="mpill" style="background:${th.acc}"></div></div></div>
          <b>${th.name}</b><small>${th.desc}</small>
        </button>`,
      ).join('')}</div></div>
      <div class="row"><div class="lbl"><b>Cor de destaque</b><span>Botões principais, anéis e brilho no painel e no entalho</span></div><div class="swatches">${ACCENTS.map((a) => `<button class="swb${(c.accent || '').toLowerCase() === a.toLowerCase() ? ' on' : ''}" style="background:${a}" data-set="notchCfg.accent" data-v="${a}"></button>`).join('')}<input type="color" class="colorin" data-color="notchCfg.accent" value="${c.accent}"></div></div>
    </div>
    <h2>Forma</h2><div class="group"><div class="row" style="display:block"><div class="tiles">${Object.entries(
      KOBI.SHAPES,
    )
      .map(
        ([s, l]) =>
          `<button class="tile${shape === s ? ' on' : ''}" data-kset="shape|${s}">${KOBI.svg({ ...k, size: 54, shape: s, finish, accessory: 'none', antenna: false, uid: 'sh' + s, blink: false })}${l}</button>`,
      )
      .join('')}</div></div></div>
    <h2>Acabamento e Corpo</h2><div class="group"><div class="row" style="display:block"><div class="tiles">${Object.entries(
      KOBI.FINISHES,
    )
      .map(
        ([f, l]) =>
          `<button class="tile${finish === f ? ' on' : ''}" data-kset="finish|${f}">${KOBI.svg({ ...k, size: 54, shape, finish: f, accessory: 'none', antenna: false, uid: 'fn' + f, blink: false })}${l}</button>`,
      )
      .join('')}</div></div>
      <div class="row" style="display:block"><div class="swatches">${KOBI.BODIES.map(([n, a, b]) => `<button class="swb${k.body === a ? ' on' : ''}" title="${n}" style="background:linear-gradient(180deg,${a},${b})" data-body="${a}|${b}"></button>`).join('')}
      <input type="color" class="colorin" data-color="kobi.body" value="${k.body}" title="Cor de cima"><input type="color" class="colorin" data-color="kobi.body2" value="${k.body2}" title="Cor de baixo"></div></div></div>
    <h2>Olhos</h2><div class="group"><div class="row"><div class="lbl"><b>Cor</b></div><div class="swatches">${KOBI.EYE_COLORS.map((c) => `<button class="swb${k.eye === c ? ' on' : ''}" style="background:${c}" data-kset="eye|${c}"></button>`).join('')}<input type="color" class="colorin" data-color="kobi.eye" value="${k.eye}"></div></div>
      <div class="row" style="display:block"><div class="tiles">${Object.entries(KOBI.EYES)
        .map(
          ([e, l]) =>
            `<button class="tile${k.eyeStyle === e ? ' on' : ''}" data-kset="eyeStyle|${e}">${KOBI.svg({ ...k, size: 54, shape, finish, eyeStyle: e, accessory: 'none', antenna: false, uid: 'e' + e, blink: false })}${l}</button>`,
        )
        .join('')}</div></div></div>
    <h2>Acessório</h2><div class="group"><div class="row" style="display:block"><div class="tiles">${Object.entries(
      KOBI.ACCESSORIES,
    )
      .map(
        ([a, l]) =>
          `<button class="tile${k.accessory === a ? ' on' : ''}" data-kset="accessory|${a}">${KOBI.svg({ ...k, size: 54, shape, finish, accessory: a, uid: 'a' + a, blink: false })}${l}</button>`,
      )
      .join('')}</div></div>
      <div class="row"><div class="lbl"><b>Antena</b><span>Opcional nas formas sem orelhas ou caule</span></div>${sw('kobi.antenna', k.antenna)}</div></div>
    <h2>Jeito de ser</h2><div class="group">
      <div class="row"><div class="lbl"><b>Tamanho no entalho</b></div><div class="seg">${[
        ['s', 'Pequeno'],
        ['m', 'Médio'],
        ['l', 'Grande'],
      ]
        .map(
          ([v, l]) =>
            `<button class="${k.size === v ? 'on' : ''}" data-kset="size|${v}">${l}</button>`,
        )
        .join('')}</div></div>
      <div class="row"><div class="lbl"><b>Animações</b><span>Desligue para pausar todas as animações</span></div>${sw('kobi.anim', k.anim)}</div>
      <div class="row"><div class="lbl"><b>Piscar</b></div>${sw('kobi.blink', k.blink)}</div>
      <div class="row"><div class="lbl"><b>Brincadeiras quando parado</b><span>Às vezes persegue uma mosquinha ou brinca com uma bolinha, e cochila se você some por um tempo</span></div>${sw('kobi.idlePlay', k.idlePlay)}</div>
      <div class="row"><div class="lbl"><b>Olhos seguem o mouse</b></div>${rng('kobi.follow', 0, 2, 0.1, k.follow, FMT.x)}</div>
    </div>
    <div class="group" style="margin-top:14px"><div class="row"><div class="lbl"><b>🖥️ Visual do entalho</b><span>Layout, cor de destaque, brilho e o que aparece ao lado do ${esc(name())}: fica em "Entalho", no menu da esquerda.</span></div><button class="btn sm" data-tab="notch">Personalizar o entalho</button></div></div>
  </div></div>`;
}

/* 4.9.23: cartões de estilo e opções do entalho no canto */
const cardStyle = (on: boolean): string =>
  `padding:10px 10px 8px;border-radius:14px;border:1.5px solid ${on ? 'var(--acc)' : 'var(--line)'};background:${on ? 'color-mix(in srgb,var(--acc) 9%,transparent)' : 'transparent'};color:inherit;cursor:pointer;display:flex;flex-direction:column;gap:8px;align-items:center`;
const preview = (shape: string, y1: number, y2: number): string =>
  `<div style="position:relative;width:100%;height:78px;border-radius:9px;background:linear-gradient(160deg,#3b6cff,#1d3fb8);overflow:hidden">${shape}<div style="position:absolute;left:14%;right:30%;top:${y1}px;height:5px;border-radius:3px;background:#ffffff66"></div><div style="position:absolute;left:14%;right:45%;top:${y2}px;height:5px;border-radius:3px;background:#ffffff40"></div></div>`;
const dotSeg = (key: string, cur: string, opts: [string, string, string][], dot: string): string =>
  `<div class="seg">${opts
    .map(
      ([v, l, color]) =>
        `<button class="${cur === v ? 'on' : ''}" data-set="${key}" data-v="${v}"><i style="display:inline-block;${dot};border-radius:50%;background:${color};vertical-align:-1px"></i>${l}</button>`,
    )
    .join('')}</div>`;
function cornerRows(c: NotchCfg): string {
  const hint = c.cornerHint || 'line';
  return `<div class="row"><div class="lbl"><b>No canto, quando parado</b><span>Risquinho: uma linha fina na beirada mostra onde ele está</span></div><div class="seg">${[
    ['line', 'Risquinho'],
    ['none', 'Invisível'],
  ]
    .map(
      ([v, l]) =>
        `<button class="${hint === v ? 'on' : ''}" data-set="notchCfg.cornerHint" data-v="${v}">${l}</button>`,
    )
    .join('')}</div></div>${
    hint !== 'none'
      ? `<div class="row"><div class="lbl"><b>Cor do cantinho</b><span>A cor do "L" que mostra onde o entalho está</span></div>${dotSeg(
          'notchCfg.cornerColor',
          c.cornerColor || '',
          [
            ['', 'Do tema', 'var(--acc)'],
            ['#ffffff', 'Branco', '#ffffff'],
            ['#4FD8FF', 'Azul', '#4FD8FF'],
            ['#8B5CF6', 'Roxo', '#8B5CF6'],
            ['#FF5CA8', 'Rosa', '#FF5CA8'],
            ['#FF9F43', 'Laranja', '#FF9F43'],
          ],
          'width:9px;height:9px;margin-right:5px',
        )}</div>`
      : ''
  }`;
}

export function vNotch(): string {
  const c = P.S.settings.notchCfg;
  if (COMPAT === null && !P.IDXING && typeof api.compatGet === 'function') {
    COMPAT = false;
    void api
      .compatGet()
      .then((x) => {
        COMPAT = !!x;
        if (P.tab === 'notch') render(true);
      })
      .catch(() => {
        // ignora erro ao consultar modo de compatibilidade
      });
  }
  const corner = c.corner === 'left' || c.corner === 'right';
  return `<h1>Entalho</h1><div class="lead">A casinha do ${esc(name())} no topo da tela.</div>
  <div class="group">
    <div class="row"><div class="lbl"><b>Mostrar o entalho</b></div>${sw('notch', P.S.settings.notch)}</div>
    <div class="row" style="display:block"><div class="lbl" style="margin-bottom:10px"><b>Estilo ✨ novo</b><span>Colado no topo da tela, ou solto como uma ilha flutuante</span></div>
      <div style="display:grid;grid-template-columns:repeat(5,1fr);gap:10px;max-width:1000px">${[
        ['notch', 'Entalho', 'top:0;border-radius:0 0 9px 9px'],
        ['island', 'Ilha', 'top:9px;border-radius:9px'],
        [
          'jarvis',
          'J.A.R.V.I.S.',
          'top:0;border-radius:0 0 9px 9px;background:linear-gradient(180deg,#0a2a3a,#02080c);box-shadow:inset 0 -1px 0 #4FD8FF,0 0 10px #4FD8FF66;color:#4FD8FF;font:700 7.5px/18px Segoe UI,sans-serif;letter-spacing:1.6px;text-align:center;text-shadow:0 0 5px #4FD8FF',
        ],
      ]
        .map(([v, l, sh]) => {
          // 4.9.23: o estilo J.A.R.V.I.S. vem com a voz comprada
          const lock = v === 'jarvis' && !P.S.settings.voice.jarvisOwned;
          const on = (c.style || 'notch') === v && !lock && !corner;
          return `<button ${lock ? 'data-act="jvlock" title="Vem com a voz do J.A.R.V.I.S."' : `data-set="notchCfg.style" data-v="${v}"`} style="${cardStyle(on)}">${preview(`<div style="position:absolute;left:50%;transform:translateX(-50%);width:42%;height:18px;background:#000;${sh}">${v === 'jarvis' ? 'J.A.R.V.I.S.' : ''}</div>`, 44, 56)}<b style="font-size:13.5px">${lock ? '🔒 ' : ''}${l}${on ? ' ✓' : ''}</b>${lock ? '<small style="font-size:11px;opacity:.65;margin-top:-4px">Vem com a voz do J.A.R.V.I.S.</small>' : ''}</button>`;
        })
        .join('')}${[
        ['left', 'Canto esquerdo'],
        ['right', 'Canto direito'],
      ]
        .map(([v, l]) => {
          const on = c.corner === v;
          const side = v === 'left' ? 'left:0;border-radius:0 0 9px 0' : 'right:0;border-radius:0 0 0 9px';
          const line = v === 'left' ? 'left:0;border-radius:0 2px 2px 0' : 'right:0;border-radius:2px 0 0 2px';
          return `<button data-notchpos="${v}" style="${cardStyle(on)}">${preview(`<div style="position:absolute;top:0;${side};width:34%;height:16px;background:#000;opacity:.9"></div><div style="position:absolute;top:24px;${line};width:3px;height:16px;background:var(--acc);box-shadow:0 0 5px var(--acc)"></div>`, 48, 60)}<b style="font-size:13.5px">${l}${on ? ' ✓' : ''}</b></button>`;
        })
        .join('')}</div></div>
    <div class="row"><div class="lbl"><b>Visual ✨ novo</b><span>Aurora: borda de luz animada, brilho colorido e painel de vidro</span></div><div class="seg">${[
      ['classic', 'Clássico'],
      ['aurora', 'Aurora'],
    ]
      .map(
        ([v, l]) =>
          `<button class="${(c.skin || 'classic') === v ? 'on' : ''}" data-set="notchCfg.skin" data-v="${v}">${l}</button>`,
      )
      .join('')}</div></div>
    <div class="row"><div class="lbl"><b>Cor do entalho ✨ novo</b><span>Preto, como a câmera do celular, ou branco</span></div>${dotSeg(
      'notchCfg.tone',
      c.tone || 'dark',
      [
        ['dark', 'Preto', '#000'],
        ['light', 'Branco', '#fff'],
      ],
      'width:10px;height:10px;border:1px solid #ffffff55;margin-right:6px',
    )}</div>
    <div class="row"><div class="lbl"><b>Abrir o painel</b></div><div class="seg">${[
      ['hover', 'Passando o mouse'],
      ['click', 'Clicando'],
    ]
      .map(
        ([v, l]) =>
          `<button class="${c.open === v ? 'on' : ''}" data-set="notchCfg.open" data-v="${v}">${l}</button>`,
      )
      .join('')}</div></div>
    <div class="row"><div class="lbl"><b>Tempo para abrir</b></div>${rng('notchCfg.hoverDelay', 0, 1200, 20, c.hoverDelay, FMT.ms)}</div>
    <div class="row"><div class="lbl"><b>Tempo para fechar</b></div>${rng('notchCfg.closeDelay', 100, 2500, 50, c.closeDelay, FMT.ms)}</div>
    ${corner ? cornerRows(c) : `<div class="row"><div class="lbl"><b>Posição</b><span>Mover para os lados</span></div>${rng('notchCfg.offsetX', -600, 600, 10, c.offsetX || 0, FMT.px)}</div>`}
    <div class="row"><div class="lbl"><b>Entalho invisível</b><span>Quando parado ele some e não atrapalha as abas do navegador; encoste o mouse bem no topo para chamar</span></div>${sw('notchCfg.ghost', !!c.ghost)}</div>
    <div class="row"><div class="lbl"><b>Travar o entalho no lugar</b><span>Ligado, ele não sai do lugar se você arrastar sem querer. Desligado, dá para arrastar para os lados e para baixo (ex.: abaixo da barra de menus do Mac)</span></div>${sw('notchCfg.lockPos', !!c.lockPos)}<button class="btn sm" data-act="notchcenter">Voltar ao centro</button></div>
    <div class="row"><div class="lbl"><b>O entalho não aparece?</b><span>Ligue o modo de compatibilidade: o ${esc(name())} reinicia e passa a desenhar sem a placa de vídeo (resolve em alguns PCs).</span></div><button class="btn sm${COMPAT ? '' : ' pri'}" data-act="compat">${COMPAT ? 'Desligar compatibilidade' : 'Ligar compatibilidade'}</button></div>
    <div class="row"><div class="lbl"><b>Esconder sozinho em cima de janelas</b><span>Se uma janela (ex.: as abas do Chrome) estiver embaixo do entalho, ele some sozinho; encoste o mouse no topo para chamar. Minimizou ou saiu da janela, ele volta.</span></div>${sw('notchCfg.autoHide', c.autoHide !== false)}</div>
    <div class="row"><div class="lbl"><b>Esconder em tela cheia</b><span>Some durante jogos e vídeos em tela cheia</span></div>${sw('notchCfg.hideFullscreen', c.hideFullscreen)}</div>
  </div>
  ${notifEditorHTML(c)}
  ${homeEditorHTML(c)}
  <h2>Ao lado do ${esc(name())}</h2><div class="group">
    <div class="row"><div class="lbl"><b>⏱ Timer ativo</b></div>${sw('notchCfg.live.timer', c.live.timer)}</div>
    <div class="row"><div class="lbl"><b>🎵 Música tocando</b></div>${sw('notchCfg.live.music', c.live.music)}</div>
    <div class="row"><div class="lbl"><b>🔔 Próximo aviso (até 1 hora antes)</b></div>${sw('notchCfg.live.reminder', c.live.reminder)}</div>
    <div class="row"><div class="lbl"><b>🕐 Relógio</b><span>Quando não tiver nada acontecendo</span></div>${sw('notchCfg.live.clock', c.live.clock)}</div>
    <div class="row"><div class="lbl"><b>🕐 Relógio sempre visível</b><span>O relógio fica sempre no entalho, mesmo com música ou timer do lado</span></div>${sw('notchCfg.live.clockAlways', !!c.live.clockAlways)}</div>
  </div>
  <h2>Visual</h2><div class="group">
    <div class="row"><div class="lbl"><b>Cor de destaque</b></div><div class="swatches">${ACCENTS.map((a) => `<button class="swb${c.accent === a ? ' on' : ''}" style="background:${a}" data-set="notchCfg.accent" data-v="${a}"></button>`).join('')}<input type="color" class="colorin" data-color="notchCfg.accent" value="${c.accent}"></div></div>
    <div class="row"><div class="lbl"><b>Brilho em volta</b></div>${sw('notchCfg.glow', c.glow)}</div>
    <div class="row"><div class="lbl"><b>Tempo das respostas na tela</b></div>${rng('notchCfg.bubbleSecs', 3, 20, 1, c.bubbleSecs, FMT.s)}</div>
  </div>`;
}

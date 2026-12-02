/** Configurações (conversão de settings.js): galeria, meus widgets, aparência, clima, música, entalho e geral. */
import { api } from '../../shared/api-client';
import { $, p2 } from '../../shared/ui/dom';
import { esc } from '../../shared/ui/esc';
import { accelOf } from '../../shared/ui/hotkey-capture';
import { toast as toastBase } from '../../shared/ui/toast';
import { applyTheme as applyThemeBase } from '../../shared/ui/theme';
import { getAppTheme } from '../../../shared/themes';
import {
  cardClass,
  cardHTML,
  tick,
  TYPES,
  wIcon,
  type Ctx,
  type Music,
  type Notif,
  type St,
  type W,
  type Weather,
} from '../../shared/widget-renderer';

interface City {
  name: string;
  admin?: string;
  lat: number;
  lon: number;
}
interface SSettings {
  theme: string;
  appTheme?: string;
  accent: string;
  opacity: number;
  radius: number;
  scale: number;
  hour12?: boolean;
  showSeconds?: boolean;
  city?: City | null;
  unit?: string;
  launchAtStartup?: boolean;
  pinDesktop?: boolean;
  alwaysOnTop?: boolean;
  locked?: boolean;
  welcome?: boolean;
  userName?: string;
  frontKey?: string;
  modKey?: string;
  notch?: boolean;
  notchName?: string;
  claudeDir?: string;
}
interface Wid {
  id: string;
  type: string;
  size: string;
  style?: string;
  data: {
    mode?: string;
    title?: string;
    date?: string;
    items?: unknown[];
    filter?: string;
    text?: string;
  };
}
interface SState {
  settings: SSettings;
  widgets: Wid[];
  tasks?: unknown[];
  reminders?: unknown[];
}
interface Info {
  sizes: Record<string, [number, number]>;
  styles: [string, string][];
  version: string;
}
interface GeoResult {
  name: string;
  admin1?: string;
  country?: string;
  latitude: number;
  longitude: number;
}
interface Spotify {
  connected: boolean;
  user?: string;
  redirect: string;
  clientId: string;
}

const view = $('view');
let S: SState | null = null,
  INFO: Info | null = null;
let tab = new URLSearchParams(location.search).get('tab') || 'gallery';
let interacting = false,
  pending = false;
let search: { q: string; results: GeoResult[] | null; loading: boolean; error: string } = {
  q: '',
  results: null,
  loading: false,
  error: '',
};
const st = (): SState => S as SState;
const info = (): Info => INFO as Info;
const gsz: Record<string, string> = {
  clock: 'medium',
  calendar: 'medium',
  weather: 'medium',
  tasks: 'medium',
  reminders: 'medium',
  shortcuts: 'medium',
  notes: 'small',
  system: 'medium',
  countdown: 'small',
  photo: 'small',
  notifs: 'medium',
  music: 'medium',
};
const SZ: Record<string, string> = { small: 'P', medium: 'M', large: 'G' };
const SZL: Record<string, string> = { small: 'Pequeno', medium: 'Médio', large: 'Grande' };
const SWATCH: Record<string, string> = {
  auto: 'linear-gradient(90deg,#fff 50%,#1c1c1e 50%)',
  light: '#ffffff',
  dark: '#1c1c1e',
  glass: 'linear-gradient(160deg,rgba(255,255,255,.7),rgba(200,200,220,.4))',
  blue: 'linear-gradient(160deg,#4BA3FF,#0A60E0)',
  indigo: 'linear-gradient(160deg,#7D7AFF,#4A47D6)',
  purple: 'linear-gradient(160deg,#C77DFF,#8A3FD9)',
  pink: 'linear-gradient(160deg,#FF7AA2,#E8336B)',
  red: 'linear-gradient(160deg,#FF6B5E,#E0302A)',
  orange: 'linear-gradient(160deg,#FFB347,#FF7A1A)',
  yellow: 'linear-gradient(160deg,#FFD95A,#F5A800)',
  green: 'linear-gradient(160deg,#4CD97B,#18A34D)',
  teal: 'linear-gradient(160deg,#4DE0D2,#0A9E9A)',
  graphite: 'linear-gradient(160deg,#56565C,#2A2A2E)',
};
const ACCENTS = [
  '#0A84FF',
  '#5E5CE6',
  '#BF5AF2',
  '#FF375F',
  '#FF3B30',
  '#FF9F0A',
  '#FFCC00',
  '#34C759',
  '#00C7BE',
  '#8E8E93',
];

/* ---------- dados de demonstração ---------- */
function demoWeather(): Weather {
  try {
    const c = st().settings.city as City;
    const cached = JSON.parse(
      localStorage.getItem(`wx:${c.lat},${c.lon},${st().settings.unit}`) || 'null',
    ) as { d: Weather } | null;
    if (cached) return cached.d;
  } catch {
    // sem cidade ou cache ilegível: usa os dados de demonstração
  }
  const now = new Date();
  const day = now.toISOString().slice(0, 10);
  const time: string[] = [],
    temperature_2m: number[] = [],
    weather_code: number[] = [],
    is_day: number[] = [];
  for (let d = 0; d < 2; d++)
    for (let h = 0; h < 24; h++) {
      const dt = new Date(now);
      dt.setDate(now.getDate() + d);
      time.push(`${dt.getFullYear()}-${p2(dt.getMonth() + 1)}-${p2(dt.getDate())}T${p2(h)}:00`);
      temperature_2m.push(18 + 8 * Math.sin(((h - 9) / 24) * Math.PI * 2) * 0.8 + 4);
      weather_code.push([0, 1, 2, 1, 3, 61][(h + d) % 6] as number);
      is_day.push(h >= 6 && h < 19 ? 1 : 0);
    }
  const dts: string[] = [],
    max: number[] = [],
    min: number[] = [],
    codes: number[] = [];
  for (let i = 0; i < 7; i++) {
    const dt = new Date(now);
    dt.setDate(now.getDate() + i);
    dts.push(`${dt.getFullYear()}-${p2(dt.getMonth() + 1)}-${p2(dt.getDate())}`);
    max.push(26 + (i % 3) * 2 - (i === 4 ? 4 : 0));
    min.push(16 + (i % 2) * 2);
    codes.push([1, 2, 61, 0, 3, 80, 1][i] as number);
  }
  return {
    current: {
      time: `${day}T${p2(now.getHours())}:00`,
      temperature_2m: 24,
      weather_code: 1,
      is_day: now.getHours() >= 6 && now.getHours() < 19 ? 1 : 0,
    },
    hourly: { time, temperature_2m, weather_code, is_day },
    daily: {
      time: dts,
      temperature_2m_max: max,
      temperature_2m_min: min,
      weather_code: codes,
    },
  };
}
function demoState(): SState {
  const d = new Date();
  const at = (dd: number, h: number, m: number): string => {
    const x = new Date(d);
    x.setDate(d.getDate() + dd);
    x.setHours(h, m, 0, 0);
    return x.toISOString();
  };
  return {
    ...st(),
    tasks: [
      { id: 'a', text: 'Enviar relatório', done: false },
      { id: 'b', text: 'Comprar café', done: false },
      { id: 'c', text: 'Academia às 19h', done: false },
      { id: 'd', text: 'Responder e-mails', done: true },
    ],
    reminders: [
      {
        id: 'r1',
        text: 'Reunião de equipe',
        when: at(0, Math.min(23, d.getHours() + 2), 0),
        repeat: 'none',
      },
      { id: 'r2', text: 'Dentista', when: at(1, 9, 30), repeat: 'none' },
      { id: 'r3', text: 'Pagar contas', when: at(3, 10, 0), repeat: 'weekly' },
    ],
  };
}
const demoNotifs = (): { access: string; items: Notif[] } => ({
  access: 'Allowed',
  items: [
    {
      id: 'n1',
      app: 'WhatsApp',
      title: 'Mãe',
      body: 'Vem jantar aqui hoje?',
      time: Date.now() - 2 * 60e3,
    },
    {
      id: 'n2',
      app: 'Outlook',
      title: 'Relatório mensal',
      body: 'Segue em anexo o relatório de outubro',
      time: Date.now() - 25 * 60e3,
    },
    {
      id: 'n3',
      app: 'WhatsApp',
      title: 'Grupo da Família',
      body: 'João: Fotos do fim de semana 📸',
      time: Date.now() - 65 * 60e3,
    },
    {
      id: 'n4',
      app: 'Gmail',
      title: 'Sua fatura chegou',
      body: 'Vencimento em 20/11',
      time: Date.now() - 3 * 3600e3,
    },
  ],
});
const demoMusic = (): Music => ({
  ok: true,
  app: 'Spotify.exe',
  title: 'Noites de Verão',
  artist: 'Banda Exemplo',
  album: 'Demo',
  status: 4,
  pos: 72,
  dur: 214,
  upd: Date.now(),
  art: null,
});
const demoCtx = (): Ctx => ({
  preview: true,
  notifs: demoNotifs(),
  music: demoMusic(),
  weather: demoWeather(),
  sys: {
    cpu: 0.23,
    memTotal: 16 * 2 ** 30,
    memFree: 7.2 * 2 ** 30,
    uptime: 3 * 3600 + 720,
    host: 'Meu PC',
    cores: 8,
    model: 'Processador',
  },
  battery: { level: 0.82, charging: false },
  icons: {},
});
const DEMO_DATA: Record<string, Wid['data']> = {
  shortcuts: {
    items: [
      'Chrome',
      'Spotify',
      'VS Code',
      'Arquivos',
      'WhatsApp',
      'Fotos',
      'Discord',
      'Notion',
      'Steam',
      'Figma',
      'Excel',
      'Word',
      'Teams',
      'Netflix',
      'Gmail',
      'Agenda',
    ].map((n, i) => ({ id: 'd' + i, name: n, kind: 'demo' })),
  },
  countdown: {
    title: 'Férias',
    date: (() => {
      const x = new Date();
      x.setDate(x.getDate() + 23);
      return x.toISOString().slice(0, 10);
    })(),
  },
  notes: { text: '' },
};

function preview(w: Wid, scale: number, s0: SState, cx: Ctx): string {
  const [cw, ch] = info().sizes[w.size] as [number, number];
  const s = s0.settings;
  const vars = `--accent:${s.accent};--radius:${s.radius}px;--op:${(s as unknown as { opacity: number }).opacity}`;
  return `<div class="pv" style="width:${cw * scale}px;height:${ch * scale}px"><div class="pv-in" style="width:${cw}px;height:${ch}px;transform:scale(${scale})"><div class="${cardClass(w as W, s, cx)}" style="${vars}">${cardHTML(w as W, s0 as unknown as St, cx)}</div></div></div>`;
}

/* ---------- abas ---------- */
const PV_SCALE: Record<string, number> = { small: 0.95, medium: 0.62, large: 0.52 };
function vGallery(): string {
  const s0 = demoState();
  const cx = demoCtx();
  return `<h1>Galeria de widgets</h1><p class="lead">Escolha um widget e o tamanho, depois clique em Adicionar. Ele aparece na sua área de trabalho — é só arrastar para onde quiser.</p>
  <div class="gal">${Object.entries(TYPES)
    .map(([t, m]) => {
      const size = gsz[t] as string;
      const w: Wid = {
        id: 'g-' + t,
        type: t,
        size,
        style: 'auto',
        data: DEMO_DATA[t] || {},
      };
      return `<div class="gi"><div class="stage">${preview(w, PV_SCALE[size] as number, s0, cx)}</div><div class="gi-b"><div class="gi-t"><b>${m.name}</b><span>${m.desc}</span></div>
      <div class="gi-a"><div class="seg">${Object.keys(SZ)
        .map(
          (z) =>
            `<button class="${z === size ? 'on' : ''}" data-gsz="${t}" data-v="${z}" title="${SZL[z]}">${SZL[z]}</button>`,
        )
        .join(
          '',
        )}</div><button class="btn pri sm" data-add="${t}">Adicionar</button></div></div></div>`;
    })
    .join('')}</div>`;
}

function vMine(): string {
  const list = st().widgets;
  const cx: Ctx = {
    preview: true,
    weather: demoWeather(),
    sys: demoCtx().sys as NonNullable<Ctx['sys']>,
    notifs: demoNotifs(),
    music: demoMusic(),
    icons: {},
  };
  const MS: Record<string, number> = { small: 0.36, medium: 0.24, large: 0.17 };
  const rows = list
    .map((w) => {
      const m = TYPES[w.type] || { name: w.type };
      let extra = '';
      if (w.type === 'clock') {
        const mode = w.data.mode || (w.size === 'small' ? 'analog' : 'digital');
        extra = `<div class="seg">${[
          ['digital', 'Digital'],
          ['analog', 'Analógico'],
        ]
          .map(
            ([v, l]) =>
              `<button class="${mode === v ? 'on' : ''}" data-wdata="${w.id}" data-k="mode" data-v="${v}">${l}</button>`,
          )
          .join('')}</div>`;
      }
      if (w.type === 'countdown')
        extra = `<input class="inp" data-wchange="${w.id}" data-k="title" value="${esc(w.data.title || '')}" placeholder="Evento" style="width:150px"><input class="inp" type="date" data-wchange="${w.id}" data-k="date" value="${esc(w.data.date || '')}">`;
      if (w.type === 'tasks')
        extra = `<input class="inp" data-wchange="${w.id}" data-k="title" value="${esc(w.data.title || '')}" placeholder="Título: Tarefas" style="width:170px">`;
      if (w.type === 'shortcuts')
        extra = `<span class="muted sm">${(w.data.items || []).length} atalho(s) · arraste arquivos para o widget ou use o botão +</span>`;
      if (w.type === 'notifs') {
        const f = w.data.filter || 'all';
        extra = `<div class="seg">${[
          ['all', 'Todos'],
          ['wa+mail', 'WhatsApp + e-mail'],
          ['wa', 'WhatsApp'],
          ['mail', 'E-mail'],
        ]
          .map(
            ([v, l]) =>
              `<button class="${f === v ? 'on' : ''}" data-wdata="${w.id}" data-k="filter" data-v="${v}">${l}</button>`,
          )
          .join('')}</div>`;
      }
      if (w.type === 'weather')
        extra = `<span class="muted sm">${esc(st().settings.city ? st().settings.city?.name : '')}</span> <button class="btn sm" data-tab="weather">Mudar cidade</button>`;
      return `<div class="mw"><div class="mw-pv">${preview(w, MS[w.size] as number, st(), { ...cx, preview: true, icons: {} })}</div>
      <div class="mw-info"><b>${m.name}</b>
        <div class="mw-ctl"><div class="seg">${Object.keys(SZ)
          .map(
            (z) =>
              `<button class="${z === w.size ? 'on' : ''}" data-wpatch="${w.id}" data-k="size" data-v="${z}">${SZL[z]}</button>`,
          )
          .join('')}</div>
        <div class="sws">${info()
          .styles.map(
            ([sid, l]) =>
              `<button class="swc${(w.style || 'auto') === sid ? ' on' : ''}" title="${l}" style="background:${SWATCH[sid]}" data-wpatch="${w.id}" data-k="style" data-v="${sid}"></button>`,
          )
          .join('')}</div></div>
        ${extra ? `<div class="mw-extra">${extra}</div>` : ''}
      </div><button class="btn sm red" data-remove="${w.id}">Remover</button></div>`;
    })
    .join('');
  return `<h1>Meus widgets</h1><p class="lead">Mude o tamanho, a cor e as opções de cada widget que está na sua tela.</p>
    <div style="display:flex;gap:8px;margin-bottom:16px"><button class="btn" data-act="front">Trazer para frente</button><button class="btn" data-tab="gallery">+ Adicionar widget</button><span style="flex:1"></span><button class="btn" data-act="reset">Restaurar layout padrão</button></div>
    <div class="group">${rows || '<div class="empty-box">Nenhum widget na tela. Vá até a <b>Galeria</b> para adicionar.</div>'}</div>`;
}

function slider(
  key: string,
  min: number,
  max: number,
  step: number,
  val: number,
  fmt: (v: number) => string,
): string {
  const p = ((val - min) / (max - min)) * 100;
  return `<span class="val" id="v-${key}">${fmt(val)}</span><input type="range" min="${min}" max="${max}" step="${step}" value="${val}" data-range="${key}" style="--p:${p}%">`;
}
const FMT: Record<string, (v: number) => string> = {
  opacity: (v) => Math.round(v * 100) + '%',
  radius: (v) => v + ' px',
  scale: (v) => Math.round(v * 100) + '%',
};
function lookStage(): string {
  const s0 = demoState();
  const cx = demoCtx();
  const ws: Wid[] = [
    { id: 'l1', type: 'clock', size: 'medium', style: 'auto', data: {} },
    { id: 'l2', type: 'calendar', size: 'small', style: 'auto', data: {} },
    { id: 'l3', type: 'tasks', size: 'small', style: 'auto', data: {} },
  ];
  return ws.map((w) => preview(w, 0.84, s0, cx)).join('');
}
function sw(key: string, on: boolean | undefined, invert?: boolean): string {
  return `<label class="sw"><input type="checkbox" data-switch="${key}" ${invert ? 'data-invert="1"' : ''} ${on ? 'checked' : ''}><i></i></label>`;
}
function vLook(): string {
  const s = st().settings;
  return `<h1>Aparência</h1><p class="lead">Deixe os widgets com a sua cara. As mudanças aparecem na hora.</p>
  <div class="look-stage" id="look-stage">${lookStage()}</div>
  <h2>Tema</h2><div class="group"><div class="themes">${[
    ['auto', 'Automático', 'a'],
    ['light', 'Claro', 'l'],
    ['dark', 'Escuro', 'd'],
  ]
    .map(
      ([v, l, c]) =>
        `<button class="th${s.theme === v ? ' on' : ''}" data-set="theme" data-v="${v}"><div class="th-img ${c}"></div>${l}</button>`,
    )
    .join('')}</div></div>
  <h2>Cor de destaque</h2><div class="group"><div class="row"><div class="accents">${ACCENTS.map((c) => `<button class="acc${s.accent.toLowerCase() === c.toLowerCase() ? ' on' : ''}" style="background:${c}" data-set="accent" data-v="${c}"></button>`).join('')}<input type="color" class="acc-custom" data-color="accent" value="${s.accent}" title="Cor personalizada"></div></div></div>
  <h2>Estilo dos widgets</h2><div class="group">
    <div class="row"><div class="lbl"><b>Opacidade do fundo</b><span>Mais baixo = mais transparente</span></div>${slider('opacity', 0.35, 1, 0.01, s.opacity, FMT['opacity'] as (v: number) => string)}</div>
    <div class="row"><div class="lbl"><b>Cantos arredondados</b></div>${slider('radius', 8, 36, 1, s.radius, FMT['radius'] as (v: number) => string)}</div>
    <div class="row"><div class="lbl"><b>Tamanho dos widgets</b><span>Aumenta ou diminui todos de uma vez</span></div>${slider('scale', 0.75, 1.5, 0.05, s.scale, FMT['scale'] as (v: number) => string)}</div>
  </div>
  <h2>Relógio</h2><div class="group">
    <div class="row"><div class="lbl"><b>Formato 24 horas</b><span>Desligado mostra AM/PM</span></div>${sw('hour12', !s.hour12, true)}</div>
    <div class="row"><div class="lbl"><b>Mostrar segundos</b><span>No relógio digital</span></div>${sw('showSeconds', s.showSeconds)}</div>
  </div>`;
}

function vWeather(): string {
  const s = st().settings;
  const c = s.city;
  let res = '';
  if (search.loading) res = '<div class="row muted">Buscando…</div>';
  else if (search.error) res = `<div class="row muted">${esc(search.error)}</div>`;
  else if (search.results)
    res = search.results.length
      ? search.results
          .map(
            (r, i) =>
              `<div class="row res"><button data-city="${i}"><span><b>${esc(r.name)}</b> <small>${esc([r.admin1, r.country].filter(Boolean).join(', '))}</small></span><span class="btn sm pri">Usar</span></button></div>`,
          )
          .join('')
      : '<div class="row muted">Nenhuma cidade encontrada.</div>';
  return `<h1>Clima</h1><p class="lead">Escolha a cidade usada no widget de clima. Os dados vêm do Open-Meteo (gratuito, sem cadastro).</p>
  <h2>Cidade atual</h2><div class="group"><div class="row"><div class="city-now">${wIcon('partly', 1, 40)}<div><div class="big">${esc(c ? c.name : 'Nenhuma')}</div><div class="muted">${esc(c && c.admin ? c.admin : '')}</div></div></div></div></div>
  <h2>Buscar cidade</h2><div class="group"><form class="search" id="sform"><input class="inp" id="q" data-key="q" placeholder="Digite o nome da cidade…" value="${esc(search.q)}" autocomplete="off"><button class="btn pri" type="submit">Buscar</button></form>${res}</div>
  <h2>Unidade</h2><div class="group"><div class="row"><div class="lbl"><b>Temperatura</b></div><div class="seg">${[
    ['C', 'Celsius (°C)'],
    ['F', 'Fahrenheit (°F)'],
  ]
    .map(
      ([v, l]) =>
        `<button class="${s.unit === v ? 'on' : ''}" data-set="unit" data-v="${v}">${l}</button>`,
    )
    .join('')}</div></div></div>`;
}

let capturing = false;
function vGeneral(): string {
  const s = st().settings;
  return `<h1>Geral</h1><p class="lead">Comportamento do aplicativo.</p>
  <div class="group">
    <div class="row"><div class="lbl"><b>Iniciar com o Windows</b><span>Os widgets aparecem sozinhos quando você liga o PC</span></div>${sw('launchAtStartup', s.launchAtStartup)}</div>
    <div class="row"><div class="lbl"><b>Fixar na área de trabalho</b><span>Widgets ficam no fundo da tela e nunca passam na frente dos apps</span></div>${sw('pinDesktop', s.pinDesktop !== false)}</div>
    <div class="row"><div class="lbl"><b>Sempre no topo</b><span>Widgets ficam por cima das outras janelas</span></div>${sw('alwaysOnTop', s.alwaysOnTop)}</div>
    <div class="row"><div class="lbl"><b>Travar posição</b><span>Evita mover os widgets sem querer</span></div>${sw('locked', s.locked)}</div>
  </div>
  <h2>Tela de boas-vindas</h2><div class="group">
    <div class="row"><div class="lbl"><b>Mostrar boas-vindas ao ligar o PC</b><span>Tela cheia com saudação e depois seus lembretes e tarefas do dia (liga também "Iniciar com o Windows")</span></div>${sw('welcome', s.welcome)}</div>
    <div class="row"><div class="lbl"><b>Seu nome</b><span>Aparece na saudação</span></div><input class="inp" data-setchange="userName" value="${esc(s.userName || '')}" placeholder="Seu nome" style="width:180px"></div>
    <div class="row"><div class="lbl"><b>Ver como fica</b></div><button class="btn sm pri" data-act="welcome">Testar agora</button></div>
  </div>
  <h2>Atalhos de teclado</h2><div class="group">
    <div class="row"><div class="lbl"><b>Trazer widgets para frente</b><span>Clique no botão e aperte a combinação (ou uma tecla só, ex.: F8)</span></div>
      <button class="btn sm${capturing ? ' pri' : ''}" data-act="hotkey" id="hk">${capturing ? 'Pressione as teclas…' : esc((s.frontKey || 'Desativado').replace(/\+/g, ' + '))}</button>${s.frontKey ? '<button class="btn sm" data-act="hotkey-off" title="Desativar">✕</button>' : ''}</div>
    <div class="row"><div class="lbl"><b>Tecla de flutuar e redimensionar</b><span>Segure e: <b>clique</b> no widget = flutua na frente de tudo · <b>arraste</b> = muda o tamanho livremente · <b>rodinha</b> = aumenta/diminui</span></div>
      <div class="seg">${['Alt', 'Ctrl', 'Shift'].map((k) => `<button class="${(s.modKey || 'Alt') === k ? 'on' : ''}" data-set="modKey" data-v="${k}">${k}</button>`).join('')}</div></div>
  </div>
  <h2>Ações</h2><div class="group">
    <div class="row"><div class="lbl"><b>Restaurar layout padrão</b><span>Recoloca os widgets iniciais (tarefas e lembretes são mantidos)</span></div><button class="btn sm" data-act="reset">Restaurar</button></div>
    <div class="row"><div class="lbl"><b>Pasta de dados</b><span>Onde ficam suas tarefas, notas e configurações</span></div><button class="btn sm" data-act="data">Abrir pasta</button></div>
    <div class="row"><div class="lbl"><b>Sair do DeskWidgets</b><span>Fecha todos os widgets. Fechar esta janela não fecha o app — ele fica no ícone perto do relógio.</span></div><button class="btn sm red" data-act="quit">Sair</button></div>
  </div>
  <p class="muted" style="margin:22px 14px 0;font-size:12px">DeskWidgets ${esc(info().version)}</p>`;
}

let SP: Spotify | null = null,
  spBusy = false,
  spMsg = '';
function vMusic(): string {
  if (!SP) {
    void (api.spotifyStatus() as Promise<Spotify>).then((x) => {
      SP = x;
      render(true);
    });
    return '<h1>Música</h1><p class="lead">Carregando…</p>';
  }
  const sp = SP;
  return `<h1>Música</h1><p class="lead">O widget <b>Música</b> mostra o que está tocando no Spotify e controla play, pausa, faixas e volume — isso já funciona sem fazer nada.</p>
  <h2>Conta do Spotify (capa do álbum e fila)</h2>
  <div class="group">
    <div class="row"><div class="lbl"><b>${sp.connected ? 'Conectado ✅' : 'Não conectado'}</b><span>${sp.connected ? (sp.user ? 'Conta: ' + esc(sp.user) : 'Capa e fila ativadas') : 'Conecte para ver a capa do álbum e a fila de músicas'}</span></div>
      ${sp.connected ? '<button class="btn sm red" data-act="sp-off">Desconectar</button>' : ''}</div>
    ${
      sp.connected
        ? ''
        : `<div class="row" style="display:block">
      <div class="lbl" style="margin-bottom:10px"><b>Como conectar (uma vez só, ~2 minutos):</b></div>
      <ol style="margin:0 0 12px 18px;padding:0;line-height:1.8;color:var(--fg2);font-size:13px">
        <li>Abra o <button class="btn sm" data-act="sp-dev">painel de desenvolvedor do Spotify ↗</button> e entre com sua conta.</li>
        <li>Clique em <b>Create app</b>. Nome: <i>DeskWidgets</i>. Marque <b>Web API</b>.</li>
        <li>Em <b>Redirect URI</b> coloque exatamente: <code class="inp" style="padding:2px 8px;user-select:text">${esc(sp.redirect)}</code> <button class="btn sm" data-act="sp-copy">Copiar</button></li>
        <li>Salve, copie o <b>Client ID</b> e cole abaixo.</li>
      </ol>
      <div style="display:flex;gap:8px"><input class="inp" id="spid" data-key="spid" placeholder="Client ID (32 caracteres)" style="flex:1" value="${esc(sp.clientId)}"><button class="btn pri" data-act="sp-on"${spBusy ? ' disabled' : ''}>${spBusy ? 'Aguardando o navegador…' : 'Conectar'}</button></div>
      ${spMsg ? `<div style="margin-top:8px;font-size:12.5px;color:#FF453A">${esc(spMsg)}</div>` : ''}
    </div>`
    }
  </div>
  <h2>Dicas do widget</h2><div class="group">
    <div class="row"><div class="lbl"><b>Rodinha do mouse</b><span>Em cima do widget aumenta/diminui o volume</span></div></div>
    <div class="row"><div class="lbl"><b>Deixe o mouse parado 2 segundos</b><span>Abre a fila — clique numa música para pular até ela</span></div></div>
  </div>`;
}
function vNotch(): string {
  const s = st().settings;
  return `<h1>Modo entalho</h1><p class="lead">Um "entalho" no topo da tela, como nos celulares. Passe o mouse para abrir seu painel rápido: tarefas, hábitos, cronômetros, música e um assistente que manda tarefas para o Claude Code.</p>
  <div class="group">
    <div class="row"><div class="lbl"><b>Ativar modo entalho</b><span>Aparece no topo, no meio da tela principal</span></div>${sw('notch', s.notch)}</div>
    <div class="row"><div class="lbl"><b>Nome do mascote</b></div><input class="inp" data-setchange="notchName" value="${esc(s.notchName || 'Bolt')}" style="width:160px"></div>
    <div class="row"><div class="lbl"><b>Pasta onde o Claude Code trabalha</b><span>${esc(s.claudeDir || 'Pasta do usuário (padrão)')}</span></div><button class="btn sm" data-act="claude-dir">Escolher pasta</button></div>
  </div>
  <h2>Como usar</h2><div class="group">
    <div class="row"><div class="lbl"><b>Passe o mouse no entalho</b><span>Ele abre o painel. Tire o mouse e ele fecha.</span></div></div>
    <div class="row"><div class="lbl"><b>Cronômetros e timers</b><span>Crie um timer com nome — ele fica correndo ao lado do mascote</span></div></div>
    <div class="row"><div class="lbl"><b>🎤 Microfone</b><span>Clique no microfone e fale (usa a digitação por voz do Windows). Depois escolha: virar tarefa, lembrete ou mandar para o Claude Code fazer no PC.</span></div></div>
  </div>`;
}
const VIEWS: Record<string, () => string> = {
  gallery: vGallery,
  mine: vMine,
  look: vLook,
  weather: vWeather,
  music: vMusic,
  notch: vNotch,
  general: vGeneral,
};

/* ---------- render ---------- */
function applyTheme(): void {
  const s = st().settings;
  const t = getAppTheme(s.appTheme);
  applyThemeBase(s, { dark: t.card, light: t.side }, (o) => void api.titlebar(o));
}
function render(keepScroll: boolean): void {
  applyTheme();
  document
    .querySelectorAll<HTMLElement>('#nav button')
    .forEach((b) => b.classList.toggle('on', b.dataset['tab'] === tab));
  const main = document.querySelector('.main') as HTMLElement;
  const sc = main.scrollTop;
  const ae = document.activeElement as HTMLInputElement | null;
  const keep =
    ae && ae.dataset && ae.dataset['key']
      ? { k: ae.dataset['key'], v: ae.value, a: ae.selectionStart as number }
      : null;
  view.innerHTML = (VIEWS[tab] as () => string)();
  if (keepScroll) {
    main.scrollTop = sc;
    view.style.animation = 'none';
  } else {
    main.scrollTop = 0;
    view.style.animation = '';
  }
  if (keep) {
    const el = view.querySelector<HTMLInputElement>(`[data-key="${keep.k}"]`);
    if (el) {
      el.value = keep.v;
      el.focus();
      try {
        el.setSelectionRange(keep.a, keep.a);
      } catch {
        // campo sem seleção
      }
    }
  }
  tick(view, st().settings);
}
function go(t: string): void {
  tab = t;
  render(false);
}
const toast = (msg: string): void => toastBase(msg, undefined, 1800);
function setS(patch: Record<string, unknown>): Promise<void> {
  Object.assign(st().settings, patch);
  return api.action('settings', patch as never);
}
const act = (type: string, payload?: Record<string, unknown>): Promise<void> =>
  api.action(type as never, payload as never);

/* ---------- eventos ---------- */
$('nav').addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLElement>('[data-tab]');
  if (b) go(b.dataset['tab'] as string);
});
view.addEventListener('click', async (e) => {
  const b = (e.target as Element).closest<HTMLElement>('button');
  if (!b) return;
  const d = b.dataset;
  const k = d['k'] as string;
  if (d['tab']) return go(d['tab']);
  if (d['gsz']) {
    gsz[d['gsz']] = d['v'] as string;
    return render(true);
  }
  if (d['add']) {
    await act('widget.add', { type: d['add'], size: gsz[d['add']] });
    return toast(`${(TYPES[d['add']] as { name: string }).name} adicionado à área de trabalho`);
  }
  if (d['wpatch']) return void act('widget.update', { id: d['wpatch'], patch: { [k]: d['v'] } });
  if (d['wdata']) return void act('widget.update', { id: d['wdata'], data: { [k]: d['v'] } });
  if (d['remove']) return void act('widget.remove', { id: d['remove'] });
  if (d['set']) {
    void setS({ [d['set']]: d['v'] });
    return render(true);
  }
  if (d['city'] !== undefined && search.results) {
    const r = search.results[Number(d['city'])] as GeoResult;
    void setS({
      city: {
        name: r.name,
        admin: [r.admin1, r.country].filter(Boolean).join(', '),
        lat: r.latitude,
        lon: r.longitude,
      },
    });
    search = { q: '', results: null, loading: false, error: '' };
    render(true);
    return toast(`Cidade alterada para ${r.name}`);
  }
  if (d['act'] === 'front') return void act('widgets.front');
  if (d['act'] === 'reset') {
    if (confirm('Restaurar o layout padrão dos widgets? Suas tarefas e lembretes serão mantidos.'))
      await act('layout.reset');
    return;
  }
  if (d['act'] === 'data') return void api.openData();
  if (d['act'] === 'welcome') return void api.showWelcome();
  if (d['act'] === 'hotkey') {
    capturing = true;
    return render(true);
  }
  if (d['act'] === 'hotkey-off') {
    await api.setHotkey('');
    return toast('Atalho desativado');
  }
  if (d['act'] === 'sp-dev') {
    e.preventDefault();
    return void api.openExternal('https://developer.spotify.com/dashboard');
  }
  if (d['act'] === 'sp-copy') {
    void navigator.clipboard.writeText((SP as Spotify).redirect);
    return toast('Copiado!');
  }
  if (d['act'] === 'sp-off') {
    await api.spotifyDisconnect();
    SP = (await api.spotifyStatus()) as Spotify;
    render(true);
    return toast('Spotify desconectado');
  }
  if (d['act'] === 'sp-on') {
    const id = (document.getElementById('spid') as HTMLInputElement | null)?.value || '';
    spBusy = true;
    spMsg = '';
    render(true);
    const r = (await api.spotifyConnect(id)) as { ok: boolean; error?: string };
    spBusy = false;
    spMsg = r.ok ? '' : (r.error as string);
    SP = (await api.spotifyStatus()) as Spotify;
    render(true);
    if (r.ok) toast('Spotify conectado! 🎧');
    return;
  }
  if (d['act'] === 'claude-dir') {
    const p = await api.pickFolder();
    if (p) void setS({ claudeDir: p });
    return render(true);
  }
  if (d['act'] === 'quit') return void api.quit();
});
view.addEventListener('change', (e) => {
  const t = e.target as HTMLInputElement;
  const ds = t.dataset;
  if (ds['switch']) {
    const v = ds['invert'] ? !t.checked : t.checked;
    void setS({ [ds['switch']]: v });
    return;
  }
  if (ds['setchange']) {
    void setS({ [ds['setchange']]: t.value.trim() });
    return;
  }
  if (ds['wchange']) {
    void act('widget.update', { id: ds['wchange'], data: { [ds['k'] as string]: t.value } });
    return;
  }
  if (ds['range'] === 'scale') {
    void setS({ scale: Number(t.value) });
  }
  if (ds['color']) {
    void setS({ accent: t.value });
    render(true);
  }
});
let rangeT: ReturnType<typeof setTimeout> | undefined;
view.addEventListener('input', (e) => {
  const t = e.target as HTMLInputElement;
  const ds = t.dataset;
  if (ds['range']) {
    const k = ds['range'];
    const v = Number(t.value);
    (st().settings as unknown as Record<string, unknown>)[k] = v;
    t.style.setProperty('--p', ((v - Number(t.min)) / (Number(t.max) - Number(t.min))) * 100 + '%');
    $('v-' + k).textContent = (FMT[k] as (v: number) => string)(v);
    const stage = document.getElementById('look-stage');
    if (stage) {
      stage.innerHTML = lookStage();
      tick(stage, st().settings);
    }
    if (k !== 'scale') {
      clearTimeout(rangeT);
      rangeT = setTimeout(() => void act('settings', { [k]: v }), 60);
    }
  }
  if (ds['color']) {
    st().settings.accent = t.value;
    document.documentElement.style.setProperty('--accent', t.value);
    const stage = document.getElementById('look-stage');
    if (stage) stage.innerHTML = lookStage();
  }
  if (t.id === 'q') search.q = t.value;
});
view.addEventListener('pointerdown', (e) => {
  if ((e.target as Element).matches('input[type=range]')) interacting = true;
});
window.addEventListener('pointerup', () => {
  if (interacting) {
    interacting = false;
    if (pending) {
      pending = false;
      render(true);
    }
  }
});
view.addEventListener('submit', async (e) => {
  e.preventDefault();
  const q = search.q.trim();
  if (!q) return;
  search.loading = true;
  search.error = '';
  render(true);
  try {
    const r = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=8&language=pt&format=json`,
    );
    const j = (await r.json()) as { results?: GeoResult[] };
    search.results = j.results || [];
  } catch {
    search.error = 'Não foi possível buscar agora. Verifique sua conexão.';
    search.results = null;
  }
  search.loading = false;
  render(true);
});

// captura do atalho de teclado (diferença do accelOf compartilhado: aqui o ScrollLock vale, como "Scrolllock")
document.addEventListener(
  'keydown',
  async (e) => {
    if (!capturing) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === 'Escape') {
      capturing = false;
      return render(true);
    }
    let acc = accelOf(e);
    if (acc === '') return; // espera a tecla principal
    if (acc === null && e.code === 'ScrollLock') {
      const mods = [
        e.ctrlKey && 'Ctrl',
        e.altKey && 'Alt',
        e.shiftKey && 'Shift',
        e.metaKey && 'Super',
      ].filter(Boolean);
      acc = [...mods, 'Scrolllock'].join('+');
    }
    if (acc === null) return toast('Essa tecla não pode ser usada');
    if (acc === false) {
      toast('Uma letra sozinha atrapalharia a digitação. Use com Ctrl/Alt ou uma tecla F.');
      return;
    }
    capturing = false;
    const r = (await api.setHotkey(acc)) as { ok: boolean };
    toast(
      r.ok
        ? `Atalho definido: ${acc.replace(/\+/g, ' + ')}`
        : 'Essa combinação já é usada por outro programa',
    );
    render(true);
  },
  true,
);

api.onState((s: unknown) => {
  S = s as SState;
  if (interacting) {
    pending = true;
    return;
  }
  render(true);
});
api.onTab((t: string) => go(t));
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => render(true));
setInterval(() => {
  if (S) tick(view, S.settings);
}, 1000);

void (async function init() {
  const [s, i] = await Promise.all([api.getState(), api.info()]);
  S = s as unknown as SState;
  INFO = i as unknown as Info;
  render(false);
})();

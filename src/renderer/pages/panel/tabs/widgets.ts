/**
 * Aba Widgets dentro das Configurações (porta de `src/panel-widgets.js` 4.9.22):
 * Galeria, Meus widgets, Aparência, Clima, Geral e cartão "Conectar o Spotify".
 * Reutiliza `shared/widget-renderer` e `shared/ui/hotkey-capture` sem duplicação.
 */
import type { AppInfo } from '../../../../shared/ipc';
import type { WidgetSize } from '../../../../shared/types/state';
import { api } from '../../../shared/api-client';
import { p2 } from '../../../shared/ui/dom';
import { esc } from '../../../shared/ui/esc';
import { accelOf } from '../../../shared/ui/hotkey-capture';
import {
  TYPES,
  cardClass,
  cardHTML,
  tick,
  type Ctx,
  type Settings,
  type St,
  type W,
  type Weather,
} from '../../../shared/widget-renderer';
import { $, P, render, toast } from '../ctx';

export type WidgetsSub = 'gallery' | 'mine' | 'look' | 'weather' | 'general';

interface GeoResult {
  name: string;
  admin1?: string;
  country?: string;
  latitude: number;
  longitude: number;
}
interface SpotifyStatus {
  connected: boolean;
  user?: string;
  redirect: string;
  clientId?: string;
}

const SUBS: [WidgetsSub, string, string][] = [
  ['gallery', '🧩', 'Galeria'],
  ['mine', '🗂️', 'Meus widgets'],
  ['look', '🎨', 'Aparência'],
  ['weather', '🌤️', 'Clima'],
  ['general', '⚙️', 'Geral'],
];

const DEFAULT_GSZ: Record<string, WidgetSize> = {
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

const SZ: Record<WidgetSize, string> = { small: 'Pequeno', medium: 'Médio', large: 'Grande' };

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

const PW_FMT: Record<'opacity' | 'radius' | 'scale', (v: number) => string> = {
  opacity: (v) => Math.round(v * 100) + '%',
  radius: (v) => v + ' px',
  scale: (v) => Math.round(v * 100) + '%',
};

const PV: Record<WidgetSize, number> = { small: 0.95, medium: 0.62, large: 0.52 };
const MS: Record<WidgetSize, number> = { small: 0.36, medium: 0.24, large: 0.17 };

let subTab: WidgetsSub = 'gallery';
let gsz: Record<string, WidgetSize> = { ...DEFAULT_GSZ };
let INFO: AppInfo | null = null;
let infoLoading = false;
let search: { q: string; results: GeoResult[] | null; loading: boolean; error: string } = {
  q: '',
  results: null,
  loading: false,
  error: '',
};
let SP: SpotifyStatus | null = null;
let spLoading = false;
let spBusy = false;
let spMsg = '';
let capturing = false;
let inited = false;
let rangeTimer: ReturnType<typeof setTimeout> | null = null;

export function getWidgetsSub(): WidgetsSub {
  return subTab;
}
export function setWidgetsSub(s: string): void {
  if (s === 'gallery' || s === 'mine' || s === 'look' || s === 'weather' || s === 'general') {
    subTab = s;
  }
}
export function resetWidgetsState(): void {
  subTab = 'gallery';
  gsz = { ...DEFAULT_GSZ };
  INFO = null;
  infoLoading = false;
  search = { q: '', results: null, loading: false, error: '' };
  SP = null;
  spLoading = false;
  spBusy = false;
  spMsg = '';
  capturing = false;
  if (rangeTimer) clearTimeout(rangeTimer);
  rangeTimer = null;
}

function setRootSettings(patch: Record<string, unknown>): void {
  if (P.S) Object.assign(P.S.settings, patch);
  void api.action('settings', patch as never);
}

function ensureInfo(): void {
  if (INFO || infoLoading || P.IDXING || typeof api.info !== 'function') return;
  infoLoading = true;
  void api
    .info()
    .then((x) => {
      INFO = x;
      if (P.tab === 'widgets') render(true);
    })
    .catch(() => {
      // ignora erro temporário em teste ou shutdown
    })
    .finally(() => {
      infoLoading = false;
    });
}

function demoWeather(): Weather {
  try {
    const s = P.S.settings;
    const c = s.city;
    if (c) {
      const cached = JSON.parse(
        localStorage.getItem(`wx:${c.lat},${c.lon},${s.unit}`) || 'null',
      ) as { d?: Weather } | null;
      if (cached && cached.d) return cached.d;
    }
  } catch {
    // sem cache legível
  }
  const now = new Date();
  const day = now.toISOString().slice(0, 10);
  const time: string[] = [];
  const temperature_2m: number[] = [];
  const weather_code: number[] = [];
  const is_day: number[] = [];
  for (let d = 0; d < 2; d++) {
    for (let h = 0; h < 24; h++) {
      const dt = new Date(now);
      dt.setDate(now.getDate() + d);
      time.push(`${dt.getFullYear()}-${p2(dt.getMonth() + 1)}-${p2(dt.getDate())}T${p2(h)}:00`);
      temperature_2m.push(22 + 6 * Math.sin(((h - 9) / 24) * Math.PI * 2));
      weather_code.push([0, 1, 2, 1, 3, 61][(h + d) % 6] as number);
      is_day.push(h >= 6 && h < 19 ? 1 : 0);
    }
  }
  const dts: string[] = [];
  const max: number[] = [];
  const min: number[] = [];
  const codes: number[] = [];
  for (let i = 0; i < 7; i++) {
    const dt = new Date(now);
    dt.setDate(now.getDate() + i);
    dts.push(`${dt.getFullYear()}-${p2(dt.getMonth() + 1)}-${p2(dt.getDate())}`);
    max.push(26 + (i % 3) * 2);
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

function demoState(): St {
  const d = new Date();
  const at = (dd: number, h: number, m: number) => {
    const x = new Date(d);
    x.setDate(d.getDate() + dd);
    x.setHours(h, m, 0, 0);
    return x.toISOString();
  };
  return {
    settings: (P.S ? P.S.settings : {}) as unknown as Settings,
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
    ],
  };
}

function demoCtx(): Ctx {
  return {
    preview: true,
    notifs: {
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
          app: 'Gmail',
          title: 'Sua fatura chegou',
          body: 'Vencimento em 20/11',
          time: Date.now() - 3 * 3600e3,
        },
      ],
    },
    music: {
      ok: true,
      app: 'Spotify.exe',
      title: 'Noites de Verão',
      artist: 'Banda Exemplo',
      status: 4,
      pos: 72,
      dur: 214,
      upd: Date.now(),
      art: null,
    },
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
  };
}

const demoCountdownDate = (): string => {
  const x = new Date();
  x.setDate(x.getDate() + 23);
  return x.toISOString().slice(0, 10);
};

const DEMO_DATA: Record<string, W['data']> = {
  shortcuts: {
    items: ['Chrome', 'Spotify', 'VS Code', 'Arquivos', 'WhatsApp', 'Fotos', 'Discord', 'Notion'].map(
      (n, i) => ({ id: 'd' + i, name: n, target: '', kind: 'demo' }),
    ),
  },
  countdown: { title: 'Férias', date: demoCountdownDate() },
  notes: { text: '' },
};

function preview(w: W, scale: number, s: St, cx: Ctx): string {
  if (!INFO) return '<div class="pv" style="width:120px;height:80px"></div>';
  const sz = (w.size as WidgetSize) in INFO.sizes ? (w.size as WidgetSize) : 'medium';
  const [cw, ch] = INFO.sizes[sz] || [200, 200];
  const ss = s.settings;
  return `<div class="pv" style="width:${cw * scale}px;height:${ch * scale}px"><div class="pv-in" style="width:${cw}px;height:${ch}px;transform:scale(${scale})"><div class="${cardClass(w, ss, cx)}" style="--accent:${esc(ss.accent || '#0A84FF')};--radius:${ss.radius ?? 24}px;--op:${ss.opacity ?? 0.95}">${cardHTML(w, s, cx)}</div></div></div>`;
}

const pwSw = (key: string, on: boolean, invert?: boolean): string =>
  `<label class="pwsw"><input type="checkbox" data-pw-switch="${key}"${invert ? ' data-invert="1"' : ''}${on ? ' checked' : ''}><i></i></label>`;

const pwSlider = (key: 'opacity' | 'radius' | 'scale', min: number, max: number, step: number, val: number): string =>
  `<span class="pwval" id="pwv-${key}">${PW_FMT[key](val)}</span><input type="range" class="pwrange" min="${min}" max="${max}" step="${step}" value="${val}" data-pw-range="${key}" style="--p:${((val - min) / (max - min)) * 100}%">`;

function vGallery(): string {
  const s = demoState();
  const cx = demoCtx();
  return `<div class="lead" style="margin-top:-6px">Escolha um widget e o tamanho e clique em Adicionar. Ele aparece na sua área de trabalho: é só arrastar para onde quiser (ele gruda alinhado nos outros).</div>
  <div class="pwgal">${Object.entries(TYPES)
    .map(([t, m]) => {
      const size: WidgetSize = gsz[t] || 'medium';
      const w: W = {
        id: 'g-' + t,
        type: t,
        size,
        style: 'auto',
        data: DEMO_DATA[t] || {},
      };
      return `<div class="pwgi"><div class="pwstage">${preview(w, PV[size], s, cx)}</div><div class="pwgi-b"><div><b>${esc(m.name)}</b><span>${esc(m.desc)}</span></div>
      <div class="pwgi-a"><div class="seg">${(Object.keys(SZ) as WidgetSize[])
        .map(
          (z) =>
            `<button class="${z === size ? 'on' : ''}" data-pw-gsz="${t}" data-v="${z}">${SZ[z]}</button>`,
        )
        .join('')}</div><button class="btn pri sm" data-pw-add="${t}">Adicionar</button></div></div></div>`;
    })
    .join('')}</div>`;
}

function vMine(): string {
  const s = demoState();
  const list = P.S.widgets || [];
  const cx = demoCtx();
  const styles = INFO?.styles || [];
  const rows = list
    .map((w) => {
      const m = TYPES[w.type] || { name: w.type };
      const wd = (w.data || {}) as NonNullable<W['data']>;
      let extra = '';
      if (w.type === 'clock') {
        const mode = wd.mode || (w.size === 'small' ? 'analog' : 'digital');
        extra = `<div class="seg">${[
          ['digital', 'Digital'],
          ['analog', 'Analógico'],
        ]
          .map(
            ([v, l]) =>
              `<button class="${mode === v ? 'on' : ''}" data-pw-wdata="${esc(w.id)}" data-k="mode" data-v="${v}">${l}</button>`,
          )
          .join('')}</div>`;
      }
      if (w.type === 'countdown')
        extra = `<input class="inp" data-pw-wchange="${esc(w.id)}" data-k="title" value="${esc(wd.title || '')}" placeholder="Evento" style="width:150px"><input class="inp" type="date" data-pw-wchange="${esc(w.id)}" data-k="date" value="${esc(wd.date || '')}">`;
      if (w.type === 'tasks')
        extra = `<input class="inp" data-pw-wchange="${esc(w.id)}" data-k="title" value="${esc(wd.title || '')}" placeholder="Título: Tarefas" style="width:170px">`;
      if (w.type === 'notifs') {
        const f = wd.filter || 'all';
        extra = `<div class="seg">${[
          ['all', 'Todos'],
          ['wa+mail', 'WhatsApp + e-mail'],
          ['wa', 'WhatsApp'],
          ['mail', 'E-mail'],
        ]
          .map(
            ([v, l]) =>
              `<button class="${f === v ? 'on' : ''}" data-pw-wdata="${esc(w.id)}" data-k="filter" data-v="${v}">${l}</button>`,
          )
          .join('')}</div>`;
      }
      if (w.type === 'weather')
        extra = `<span class="muted" style="font-size:12px">${esc(P.S.settings.city ? P.S.settings.city.name : '')}</span> <button class="btn sm" data-pw-sub="weather">Mudar cidade</button>`;
      const wsz: WidgetSize = w.size === 'small' || w.size === 'large' ? w.size : 'medium';
      return `<div class="pwmw"><div class="pwmw-pv">${preview(w as W, MS[wsz], s, cx)}</div><div class="pwmw-info"><b>${esc(m.name)}</b>
      <div class="pwmw-ctl"><div class="seg">${(Object.keys(SZ) as WidgetSize[])
        .map(
          (z) =>
            `<button class="${z === w.size ? 'on' : ''}" data-pw-wpatch="${esc(w.id)}" data-k="size" data-v="${z}">${SZ[z]}</button>`,
        )
        .join('')}</div>
      <div class="pwsws">${styles.map(([sid, l]) => `<button class="pwswc${(w.style || 'auto') === sid ? ' on' : ''}" title="${esc(l)}" style="background:${SWATCH[sid] || '#888'}" data-pw-wpatch="${esc(w.id)}" data-k="style" data-v="${esc(sid)}"></button>`).join('')}</div></div>
      ${extra ? `<div class="pwmw-ctl">${extra}</div>` : ''}</div><button class="btn sm red" data-pw-remove="${esc(w.id)}">Remover</button></div>`;
    })
    .join('');
  return `<div style="display:flex;gap:8px;margin:-4px 0 14px;flex-wrap:wrap"><button class="btn sm" data-pw-act="front">Trazer para frente</button><button class="btn sm" data-pw-act="arrange">✨ Organizar automaticamente</button><button class="btn sm" data-pw-sub="gallery">+ Adicionar widget</button><span style="flex:1"></span><button class="btn sm" data-pw-act="reset">Restaurar layout padrão</button></div>
    <div class="group">${rows || '<div class="row"><div class="lbl"><b>Nenhum widget na tela</b><span>Vá até a Galeria para adicionar.</span></div><button class="btn sm pri" data-pw-sub="gallery">Abrir a Galeria</button></div>'}</div>`;
}

function lookStage(): string {
  const s = demoState();
  const cx = demoCtx();
  const items: W[] = [
    { id: 'l1', type: 'clock', size: 'medium', style: 'auto', data: {} },
    { id: 'l2', type: 'calendar', size: 'small', style: 'auto', data: {} },
    { id: 'l3', type: 'tasks', size: 'small', style: 'auto', data: {} },
  ];
  return items.map((w) => preview(w, 0.8, s, cx)).join('');
}

function vLook(): string {
  const s = P.S.settings;
  return `<div class="pwstage pwlook" id="pwlook">${lookStage()}</div>
  <h2>Tema dos widgets</h2><div class="group"><div class="row"><div class="seg">${[
    ['auto', 'Automático'],
    ['light', 'Claro'],
    ['dark', 'Escuro'],
  ]
    .map(
      ([v, l]) =>
        `<button class="${s.theme === v ? 'on' : ''}" data-pw-set="theme" data-v="${v}">${l}</button>`,
    )
    .join('')}</div></div></div>
  <h2>Cor de destaque</h2><div class="group"><div class="row"><div class="pwacc">${ACCENTS.map((c) => `<button class="pwac${String(s.accent || '').toLowerCase() === c.toLowerCase() ? ' on' : ''}" style="background:${c}" data-pw-set="accent" data-v="${c}"></button>`).join('')}<input type="color" class="pwac-custom" data-pw-color="accent" value="${esc(s.accent || '#0A84FF')}" title="Cor personalizada"></div></div></div>
  <h2>Estilo</h2><div class="group">
    <div class="row"><div class="lbl"><b>Opacidade do fundo</b><span>Mais baixo = mais transparente</span></div>${pwSlider('opacity', 0.35, 1, 0.01, s.opacity ?? 0.95)}</div>
    <div class="row"><div class="lbl"><b>Cantos arredondados</b></div>${pwSlider('radius', 8, 36, 1, s.radius ?? 24)}</div>
    <div class="row"><div class="lbl"><b>Tamanho dos widgets</b><span>Aumenta ou diminui todos de uma vez</span></div>${pwSlider('scale', 0.75, 1.5, 0.05, s.scale ?? 1)}</div></div>
  <h2>Relógio</h2><div class="group">
    <div class="row"><div class="lbl"><b>Formato 24 horas</b><span>Desligado mostra AM/PM</span></div>${pwSw('hour12', !s.hour12, true)}</div>
    <div class="row"><div class="lbl"><b>Mostrar segundos</b><span>No relógio digital</span></div>${pwSw('showSeconds', !!s.showSeconds)}</div></div>`;
}

function vWeather(): string {
  const s = P.S.settings;
  const c = s.city;
  let res = '';
  if (search.loading) res = '<div class="row"><span class="muted">Buscando…</span></div>';
  else if (search.error) res = `<div class="row"><span class="muted">${esc(search.error)}</span></div>`;
  else if (search.results)
    res = search.results.length
      ? search.results
          .map(
            (r, i) =>
              `<div class="row"><div class="lbl"><b>${esc(r.name)}</b><span>${esc([r.admin1, r.country].filter(Boolean).join(', '))}</span></div><button class="btn sm pri" data-pw-city="${i}">Usar</button></div>`,
          )
          .join('')
      : '<div class="row"><span class="muted">Nenhuma cidade encontrada.</span></div>';
  return `<div class="lead" style="margin-top:-6px">A cidade usada no widget de clima, na tela de boas-vindas e no Modo imersivo.</div>
  <div class="group"><div class="row"><div class="lbl"><b>Cidade atual</b><span>${esc(c ? c.name + (c.admin ? ' · ' + c.admin : '') : 'Nenhuma')}</span></div></div></div>
  <h2>Buscar cidade</h2><div class="group"><div class="row"><input class="inp" id="pwq" placeholder="Digite o nome da cidade…" value="${esc(search.q)}" autocomplete="off" style="flex:1"><button class="btn pri sm" data-pw-act="citysearch">Buscar</button></div>${res}</div>
  <h2>Unidade</h2><div class="group"><div class="row"><div class="lbl"><b>Temperatura</b></div><div class="seg">${[
    ['C', 'Celsius (°C)'],
    ['F', 'Fahrenheit (°F)'],
  ]
    .map(
      ([v, l]) =>
        `<button class="${s.unit === v ? 'on' : ''}" data-pw-set="unit" data-v="${v}">${l}</button>`,
    )
    .join('')}</div></div></div>`;
}

function vGeneral(): string {
  const s = P.S.settings;
  return `<div class="group">
    <div class="row"><div class="lbl"><b>Mostrar os widgets na área de trabalho</b><span>Desligado, eles somem (continuam salvos)</span></div>${pwSw('showWidgets', s.showWidgets !== false)}</div>
    <div class="row"><div class="lbl"><b>Fixar na área de trabalho</b><span>Os widgets ficam no fundo e nunca passam na frente dos apps</span></div>${pwSw('pinDesktop', s.pinDesktop !== false)}</div>
    <div class="row"><div class="lbl"><b>Sempre no topo</b><span>Os widgets ficam por cima das outras janelas</span></div>${pwSw('alwaysOnTop', !!s.alwaysOnTop)}</div>
    <div class="row"><div class="lbl"><b>Travar posição</b><span>Evita mover os widgets sem querer</span></div>${pwSw('locked', !!s.locked)}</div>
    <div class="row"><div class="lbl"><b>Grudar alinhado</b><span>Ao soltar, o widget encosta nas bordas dos outros e da tela, sem ficar torto nem um em cima do outro</span></div>${pwSw('snapWidgets', s.snapWidgets !== false)}</div></div>
  <h2>Atalhos</h2><div class="group">
    <div class="row"><div class="lbl"><b>Trazer os widgets para frente</b><span>Clique e aperte a combinação (ou uma tecla só, ex.: F8)</span></div><button class="btn sm${capturing ? ' pri' : ''}" data-pw-act="hotkey">${capturing ? 'Pressione as teclas…' : esc((s.frontKey || 'Desativado').replace(/\+/g, ' + '))}</button>${s.frontKey ? '<button class="btn sm" data-pw-act="hotkey-off" title="Desativar">✕</button>' : ''}</div>
    <div class="row"><div class="lbl"><b>Tecla de flutuar e redimensionar</b><span>Segure e: clique no widget = flutua na frente · arraste = muda o tamanho · rodinha = aumenta/diminui</span></div><div class="seg">${['Alt', 'Ctrl', 'Shift'].map((k) => `<button class="${(s.modKey || 'Alt') === k ? 'on' : ''}" data-pw-set="modKey" data-v="${k}">${k}</button>`).join('')}</div></div></div>`;
}

const WIDGET_VIEWS: Record<WidgetsSub, () => string> = {
  gallery: vGallery,
  mine: vMine,
  look: vLook,
  weather: vWeather,
  general: vGeneral,
};

export function spotifyHTML(): string {
  if (!SP) {
    if (!spLoading && !P.IDXING && typeof api.spotifyStatus === 'function') {
      spLoading = true;
      void api
        .spotifyStatus()
        .then((x) => {
          SP = (x as SpotifyStatus | null) || { connected: false, redirect: '' };
          if (P.tab === 'music' || P.tab === 'widgets') render(true);
        })
        .catch(() => {
          SP = { connected: false, redirect: '' };
        })
        .finally(() => {
          spLoading = false;
        });
    }
    return '<div class="group"><div class="row"><span class="muted">Carregando…</span></div></div>';
  }
  return `<div class="group" id="pwRoot">
    <div class="row"><div class="lbl"><b>${SP.connected ? 'Conta do Spotify conectada ✅' : 'Conta do Spotify'}</b><span>${SP.connected ? (SP.user ? 'Conta: ' + esc(SP.user) + ' · ' : '') + 'Capa do álbum, fila e volume do Spotify ativados' : 'Conectando, o OpenKobi mostra a capa do álbum e a fila e controla o volume só do Spotify.'}</span></div>
      ${SP.connected ? '<button class="btn sm red" data-pw-act="sp-off">Desconectar</button>' : ''}</div>
    ${
      SP.connected
        ? ''
        : `<div class="row" style="display:block">
      <div class="lbl" style="margin-bottom:8px"><b>Como conectar (uma vez só, uns 2 minutos)</b></div>
      <ol class="pwsteps"><li>Abra o <button class="btn sm" data-pw-act="sp-dev">painel de desenvolvedor do Spotify ↗</button> e entre com sua conta.</li>
        <li>Clique em <b>Create app</b>. Nome: <i>OpenKobi</i>. Marque <b>Web API</b>.</li>
        <li>Em <b>Redirect URI</b>, cole exatamente: <code class="inp" style="padding:2px 8px;user-select:text">${esc(SP.redirect)}</code> <button class="btn sm" data-pw-act="sp-copy">Copiar</button></li>
        <li>Salve, copie o <b>Client ID</b> e cole aqui embaixo.</li></ol>
      <div style="display:flex;gap:8px"><input class="inp" id="pwspid" placeholder="Client ID (32 caracteres)" style="flex:1" value="${esc(SP.clientId || '')}"><button class="btn pri sm" data-pw-act="sp-on"${spBusy ? ' disabled' : ''}>${spBusy ? 'Aguardando o navegador…' : 'Conectar'}</button></div>
      ${spMsg ? `<div style="margin-top:8px;font-size:12.5px;color:#FF6B6B">${esc(spMsg)}</div>` : ''}</div>`
    }</div>`;
}

export function vWidgets(): string {
  ensureInfo();
  const sub = subTab in WIDGET_VIEWS ? subTab : 'gallery';
  if (!P.IDXING) {
    setTimeout(() => {
      const r = document.getElementById('pwRoot');
      if (r && P.S) tick(r, P.S.settings as unknown as Settings);
    }, 0);
  }
  return `<h1>Widgets</h1><div class="lead">Relógio, clima, calendário, tarefas, música e mais na sua área de trabalho.</div>
    <div class="seg pwtabs">${SUBS.map(([k, ic, l]) => `<button class="${sub === k ? 'on' : ''}" data-pw-sub="${k}">${ic} ${l}</button>`).join('')}</div>
    <div id="pwRoot" class="pwroot">${WIDGET_VIEWS[sub]()}</div>`;
}

export async function citySearch(): Promise<void> {
  const inp = document.getElementById('pwq') as HTMLInputElement | null;
  const q = ((inp && inp.value) || '').trim();
  search.q = q;
  if (!q) return;
  search.loading = true;
  search.error = '';
  render(true);
  try {
    const res = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=8&language=pt&format=json`,
    );
    const j = (await res.json()) as { results?: GeoResult[] };
    search.results = j.results || [];
  } catch {
    search.error = 'Não deu para buscar agora. Confira a internet.';
    search.results = null;
  }
  search.loading = false;
  render(true);
}

export async function handleWidgetsClick(e: Event): Promise<boolean> {
  const b = (e.target as HTMLElement | null)?.closest(
    '[data-pw-sub],[data-pw-gsz],[data-pw-add],[data-pw-wpatch],[data-pw-wdata],[data-pw-remove],[data-pw-set],[data-pw-city],[data-pw-act]',
  ) as HTMLElement | null;
  if (!b) return false;
  e.stopPropagation();
  e.preventDefault();
  const d = b.dataset;
  if (d['pwSub']) {
    setWidgetsSub(d['pwSub']);
    render(true);
    return true;
  }
  if (d['pwGsz'] && d['v']) {
    gsz[d['pwGsz']] = d['v'] as WidgetSize;
    render(true);
    return true;
  }
  if (d['pwAdd']) {
    await api.action('widget.add', { type: d['pwAdd'], size: gsz[d['pwAdd']] } as never);
    toast(`${(TYPES[d['pwAdd']] || {}).name || 'Widget'} adicionado à área de trabalho`);
    return true;
  }
  if (d['pwWpatch'] && d['k']) {
    await api.action('widget.update', {
      id: d['pwWpatch'],
      patch: { [d['k']]: d['v'] },
    } as never);
    return true;
  }
  if (d['pwWdata'] && d['k']) {
    await api.action('widget.update', {
      id: d['pwWdata'],
      data: { [d['k']]: d['v'] },
    } as never);
    return true;
  }
  if (d['pwRemove']) {
    await api.action('widget.remove', { id: d['pwRemove'] } as never);
    return true;
  }
  if (d['pwSet']) {
    setRootSettings({ [d['pwSet']]: d['v'] });
    render(true);
    return true;
  }
  if (d['pwCity'] !== undefined && search.results) {
    const r = search.results[Number(d['pwCity'])];
    if (r) {
      setRootSettings({
        city: {
          name: r.name,
          admin: [r.admin1, r.country].filter(Boolean).join(', '),
          lat: r.latitude,
          lon: r.longitude,
        },
      });
      search = { q: '', results: null, loading: false, error: '' };
      render(true);
      toast(`Cidade alterada para ${r.name}`);
    }
    return true;
  }
  const a = d['pwAct'];
  if (a === 'front') {
    await api.action('widgets.front');
    return true;
  }
  if (a === 'arrange') {
    await api.action('widgets.arrange');
    toast('Widgets organizados ✨');
    return true;
  }
  if (a === 'reset') {
    if (
      confirm('Restaurar o layout padrão dos widgets? Suas tarefas e lembretes continuam.')
    )
      await api.action('layout.reset');
    return true;
  }
  if (a === 'citysearch') {
    await citySearch();
    return true;
  }
  if (a === 'hotkey') {
    capturing = true;
    render(true);
    return true;
  }
  if (a === 'hotkey-off') {
    await api.setHotkey('');
    if (P.S) P.S.settings.frontKey = '';
    toast('Atalho desativado');
    render(true);
    return true;
  }
  if (a === 'sp-dev') {
    api.openExternal('https://developer.spotify.com/dashboard');
    return true;
  }
  if (a === 'sp-copy' && SP) {
    void navigator.clipboard?.writeText(SP.redirect || '');
    toast('Copiado!');
    return true;
  }
  if (a === 'sp-off') {
    await api.spotifyDisconnect();
    SP = (await api.spotifyStatus()) as SpotifyStatus | null;
    render(true);
    toast('Spotify desconectado');
    return true;
  }
  if (a === 'sp-on') {
    const id = ($('pwspid') && $('pwspid').value) || '';
    spBusy = true;
    spMsg = '';
    render(true);
    const r = (await api.spotifyConnect(id)) as { ok?: boolean; error?: string } | null;
    spBusy = false;
    spMsg = r && r.ok ? '' : (r && r.error) || '';
    SP = (await api.spotifyStatus()) as SpotifyStatus | null;
    render(true);
    if (r && r.ok) toast('Spotify conectado! 🎧');
    return true;
  }
  return false;
}

export function handleWidgetsChange(e: Event): boolean {
  const t = e.target as HTMLInputElement | null;
  if (!t || !t.closest || !t.closest('#pwRoot')) return false;
  e.stopPropagation();
  const d = t.dataset;
  if (d['pwSwitch']) {
    const v = d['invert'] ? !t.checked : t.checked;
    setRootSettings({ [d['pwSwitch']]: v });
    return true;
  }
  if (d['pwWchange'] && d['k']) {
    void api.action('widget.update', {
      id: d['pwWchange'],
      data: { [d['k']]: t.value },
    } as never);
    return true;
  }
  if (d['pwRange'] === 'scale') {
    setRootSettings({ scale: Number(t.value) });
    return true;
  }
  if (d['pwColor']) {
    setRootSettings({ accent: t.value });
    render(true);
    return true;
  }
  return false;
}

export function handleWidgetsInput(e: Event): boolean {
  const t = e.target as HTMLInputElement | null;
  if (!t || !t.closest || !t.closest('#pwRoot')) return false;
  e.stopPropagation();
  const k = t.dataset['pwRange'] as 'opacity' | 'radius' | 'scale' | undefined;
  if (!k) return false;
  const v = Number(t.value);
  (P.S.settings as unknown as Record<string, unknown>)[k] = v;
  const min = Number(t.min);
  const max = Number(t.max);
  t.style.setProperty('--p', ((v - min) / (max - min)) * 100 + '%');
  const el = document.getElementById('pwv-' + k);
  if (el) el.textContent = PW_FMT[k](v);
  const stage = document.getElementById('pwlook');
  if (stage) {
    stage.innerHTML = lookStage();
    tick(stage, P.S.settings as unknown as Settings);
  }
  if (k !== 'scale') {
    if (rangeTimer) clearTimeout(rangeTimer);
    rangeTimer = setTimeout(() => void api.action('settings', { [k]: v } as never), 60);
  }
  return true;
}

export async function handleWidgetsKeydown(e: KeyboardEvent): Promise<boolean> {
  const target = e.target as HTMLElement | null;
  if (target && target.id === 'pwq' && e.key === 'Enter') {
    e.preventDefault();
    await citySearch();
    return true;
  }
  if (!capturing) return false;
  e.preventDefault();
  e.stopPropagation();
  if (e.key === 'Escape') {
    capturing = false;
    render(true);
    return true;
  }
  const acc = accelOf(e);
  if (acc === '') return true;
  if (acc === null) {
    toast('Essa tecla não pode ser usada');
    return true;
  }
  if (acc === false) {
    toast('Uma letra sozinha atrapalharia a digitação. Use com Ctrl/Alt ou uma tecla F.');
    return true;
  }
  capturing = false;
  const r = await api.setHotkey(acc);
  if (r && r.ok && P.S) P.S.settings.frontKey = acc;
  toast(
    r && r.ok
      ? `Atalho: ${acc.replace(/\+/g, ' + ')}`
      : 'Essa combinação já é usada por outro programa',
  );
  render(true);
  return true;
}

export function initWidgets(): void {
  if (inited) return;
  inited = true;
  document.addEventListener('click', (e) => void handleWidgetsClick(e), true);
  document.addEventListener('change', (e) => void handleWidgetsChange(e), true);
  document.addEventListener('input', (e) => void handleWidgetsInput(e), true);
  document.addEventListener('keydown', (e) => void handleWidgetsKeydown(e), true);
  setInterval(() => {
    const r = document.getElementById('pwRoot');
    if (r && P.S) tick(r, P.S.settings as unknown as Settings);
  }, 1000);
}

/**
 * Contexto compartilhado do painel: estado em tela, constantes das abas, helpers de DOM e de configurações.
 */
import { api } from '../../shared/api-client';
import { KOBI } from '../../shared/kobi-mascot';
import { toast as toastBase } from '../../shared/ui/toast';
import type { Routine, State } from '../../../shared/types/state';
import type {
  AiStatus,
  Aviso,
  ChatMsgView,
  CloudModels,
  Dict,
  FaceSt,
  Mic,
  PhoneInfo,
  TtsStatus,
  Upd,
  VoiceOpt,
  Xp,
} from './types';

/** Elementos por id (como o `document.getElementById` do original; vários são campos com `.value`). */
export const $ = <T extends HTMLElement = HTMLInputElement>(id: string): T =>
  document.getElementById(id) as T;

/** `querySelector` do original; o resultado é usado direto em vários lugares, como lá. */
export const qs = (root: ParentNode, sel: string): HTMLInputElement =>
  root.querySelector(sel) as HTMLInputElement;

/** `e.target.closest(...)` do original. */
export const cl = (t: EventTarget | null, sel: string): HTMLInputElement =>
  (t as HTMLElement).closest(sel) as HTMLInputElement;

export const view = $('view');

export const P: {
  S: State;
  tab: string;
  AI: AiStatus | null;
  CHAT: ChatMsgView[];
  PH: PhoneInfo | null;
  KEYS: Record<string, string>;
  CLOUD: Record<string, { name?: string; [k: string]: unknown }>;
  CMODELS: Record<string, CloudModels | undefined>;
  TTS: TtsStatus | null;
  UPD: Upd | null;
  XP: Xp | null;
  FST: FaceSt | null;
  AVISOS: Aviso[] | null;
  FW: boolean | null | undefined;
  MICS: Mic[] | null;
  VOICES: VoiceOpt[];
  STTW: unknown;
  LOOKSUB: string;
  RT: Routine[] | null;
  capturing: string | null;
  interacting: boolean;
  pending: boolean;
  chatBusy: boolean;
  IDXING: boolean;
  previewMood: string;
  KOBI_SITE: string;
} = {
  S: null as unknown as State,
  tab: new URLSearchParams(location.search).get('tab') || 'home',
  AI: null,
  CHAT: [],
  PH: null,
  KEYS: {},
  CLOUD: {},
  CMODELS: {},
  TTS: null,
  UPD: null,
  XP: null,
  FST: null,
  AVISOS: null,
  FW: null,
  MICS: null,
  VOICES: [],
  STTW: undefined,
  LOOKSUB: 'kobi',
  RT: null,
  capturing: null,
  interacting: false,
  pending: false,
  chatBusy: false,
  IDXING: false,
  previewMood: 'happy',
  KOBI_SITE: '',
};

export const TAB_COLOR: Record<string, string> = {
  avisos: '#FFD25A',
  suporte: '#5AD8FF',
  home: '#9BF35A',
  chat: '#5AD8FF',
  look: '#FF7AC8',
  kobi: '#FF7AC8',
  brain: '#B78CFF',
  feats: '#FF8A5A',
  voice: '#FF5A6E',
  routines: '#FFD25A',
  widgets: '#5AD8FF',
  notch: '#7A8CFF',
  phone: '#3DDC97',
  integr: '#FFB340',
  upd: '#9BF35A',
  secure: '#5AD8FF',
  keys: '#9AA0B4',
  more: '#C9CED9',
};

export const TAB_SUB: Record<string, string> = {
  avisos: 'Novidades e recados da equipe do OpenKobi',
  suporte: 'Fale com a equipe do OpenKobi',
  integr: 'Conecte o OpenKobi a outros apps',
  upd: 'Versão nova e novidades',
  home: 'Resumo do seu OpenKobi',
  chat: 'Converse por texto',
  look: 'Cores, acessórios e jeito do OpenKobi',
  brain: 'Qual IA o OpenKobi usa para pensar',
  feats: 'O que o OpenKobi sabe fazer',
  voice: 'Microfone, chamado e voz',
  routines: 'Várias ações com uma frase',
  notch: 'Layout, notificações e visual do entalho',
  phone: 'Celular, iPhone e Google Agenda',
  secure: 'Destravar o PC com o seu rosto',
  keys: 'Teclas de atalho',
  more: 'Entalho, atalhos, proteção, atualizações e opções gerais',
};

export const SEARCH: [string, string][] = [
  [
    'mcp',
    'mcp conexoes conexao conector conectores notion github zapier home assistant arquivos context7 deepwiki servidor',
  ],
  ['avisos', 'aviso avisos novidade novidades recado recados comunicado'],
  ['suporte', 'suporte ajuda problema bug erro falar equipe atendimento duvida'],
  [
    'integr',
    'integracao integracoes conector conectores webhook zapier make ifttt n8n todoist home assistant casa inteligente luz telegram',
  ],
  ['brain', 'ia cerebro chave api groq claude chatgpt gemini ollama modelo memoria personalidade'],
  [
    'voice',
    'voz microfone chamado ei openkobi ei kobi whisper falar ouvir volume interromper conversa continua',
  ],
  [
    'notch',
    'entalho layout notificacao whatsapp invisivel cor brilho posicao tela inicial cartoes',
  ],
  ['look', 'visual aparencia cor olhos acessorio corpo personalizar roupa'],
  [
    'feats',
    'funcoes clima cotacao agua pausa alertas textos notas tarefas ensinar',
  ],
  [
    'widgets',
    'widgets galeria meus widgets aparencia tema cor opacidade clima cidade geral organizar alinhar imã atalho',
  ],
  ['music', 'musica spotify youtube music deezer capa album fila'],
  ['routines', 'rotina modo estudo bom dia'],
  ['phone', 'celular qr iphone google agenda calendario email'],
  ['secure', 'rosto face id webcam camera senha bloqueio protecao seguranca'],
  ['keys', 'atalho tecla teclado'],
  [
    'more',
    'ajustes configuracoes geral nome iniciar windows boas vindas pasta dados claude code sobre sair',
  ],
  ['upd', 'atualizacao atualizar versao nova novidades'],
  ['chat', 'conversar chat mensagem'],
  ['conta', 'conta perfil foto nome'],
];

export const TABS: Record<string, [string, string]> = {
  home: ['home', 'Início'],
  avisos: ['bell', 'Avisos'],
  suporte: ['help', 'Suporte'],
  brain: ['brain', 'Cérebro'],
  mem: ['star', 'Memória'],
  voice: ['mic', 'Voz'],
  feats: ['grid', 'Funções'],
  look: ['palette', 'Visual'],
  kobi: ['palette', 'Meu OpenKobi'],
  phone: ['phone', 'Celular'],
  music: ['music', 'Música'],
  mcp: ['plug', 'Conexões'],
  more: ['gear', 'Ajustes'],
  chat: ['message', 'Conversar'],
  routines: ['bolt', 'Rotinas'],
  widgets: ['widgets', 'Widgets'],
  integr: ['plug', 'Integrações'],
  notch: ['monitor', 'Entalho'],
  keys: ['keyboard', 'Atalhos'],
  secure: ['lock', 'Proteção com rosto'],
  upd: ['up', 'Atualizações'],
  conta: ['user', 'Minha conta'],
};

export const NAVS = ['home', 'kobi', 'notch', 'suporte', 'brain', 'mem', 'mcp', 'voice', 'feats', 'music'];
export const NAV_FOOT = ['more'];

export const PARENT: Record<string, string> = {
  chat: 'home',
  routines: 'feats',
  widgets: 'feats',
  integr: 'feats',
  look: 'kobi',
  phone: 'more',
  keys: 'more',
  secure: 'more',
  upd: 'more',
  conta: 'more',
};

export const ICON: Record<string, string> = {
  home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 8-3 8h18s-3-1-3-8"/><path d="M10 20a2 2 0 0 0 4 0"/>',
  help: '<path d="M21 12a8 8 0 0 1-12 7l-5 1 1-4a8 8 0 1 1 16-4z"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  brain:
    '<path d="M9 3a3 3 0 0 0-3 3 3 3 0 0 0-2 5 3 3 0 0 0 2 5 3 3 0 0 0 6 1V4a3 3 0 0 0-3-1z"/><path d="M15 3a3 3 0 0 1 3 3 3 3 0 0 1 2 5 3 3 0 0 1-2 5 3 3 0 0 1-6 1"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  grid: '<rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/>',
  palette:
    '<path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.93 0 1.65-.75 1.65-1.69 0-.44-.18-.83-.44-1.12-.29-.29-.44-.65-.44-1.13a1.64 1.64 0 0 1 1.67-1.67h2c3.05 0 5.56-2.5 5.56-5.55C21.97 6.01 17.46 2 12 2z"/><circle cx="13.5" cy="6.5" r=".6"/><circle cx="17.5" cy="10.5" r=".6"/><circle cx="8.5" cy="7.5" r=".6"/><circle cx="6.5" cy="12.5" r=".6"/>',
  phone: '<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  message:
    '<path d="M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-9l-5 4v-4H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z"/>',
  bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
  plug: '<path d="M9 2v6M15 2v6M6 8h12v3a6 6 0 0 1-12 0zM12 17v5"/>',
  monitor: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
  keyboard:
    '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  up: '<circle cx="12" cy="12" r="9"/><path d="M12 16V8M8.5 11.5L12 8l3.5 3.5"/>',
  check: '<path d="M5 12l5 5 9-10"/>',
  music:
    '<path d="M9 18V5l11-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
  widgets:
    '<rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="5" rx="2"/><rect x="13" y="12" width="8" height="9" rx="2"/><rect x="3" y="15" width="8" height="6" rx="2"/>',
  back: '<path d="M15 6l-6 6 6 6"/>',
  play: '<path d="M8 5l11 7-11 7z"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  prev: '<path d="M19 6l-9 6 9 6zM6 6v12"/>',
  next: '<path d="M5 6l9 6-9 6zM18 6v12"/>',
  timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9 2h6"/>',
  cloud: '<path d="M7 18a4 4 0 0 1-.5-7.97A6 6 0 0 1 18 9.5a4.25 4.25 0 0 1-.5 8.5z"/>',
  cpu: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>',
  star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
};

export const ic = (n: string): string => `<svg class="i" viewBox="0 0 24 24">${ICON[n] || ''}</svg>`;
export const tabName = (t: string): string => (TABS[t] || ['', t])[1];
export const pl = (n: string | number, um: string, varios: string): string =>
  n + ' ' + (n === 1 ? um : varios);

export const K = () => P.S.settings.kobi;
export const name = (): string => P.S.settings.notchName || 'OpenKobi';
export const kobi = (size: number, mood: string, extra: string): string =>
  KOBI.svg({
    ...K(),
    size,
    mood: mood || 'idle',
    uid: 'p' + size + (extra || ''),
    blink: K().blink,
  });

export function sw(path: string, on?: boolean): string {
  return `<label class="sw"><input type="checkbox" data-sw="${path}" ${on ? 'checked' : ''}><i></i></label>`;
}

export function rng(
  path: string,
  min: number,
  max: number,
  step: number,
  val: number,
  fmt: (v: number) => unknown,
): string {
  const p = ((val - min) / (max - min)) * 100;
  return `<span class="val" data-v="${path}">${fmt(val)}</span><input type="range" min="${min}" max="${max}" step="${step}" value="${val}" data-rng="${path}" data-fmt="${fmt.name || ''}" style="--p:${p}%">`;
}

export function get(path: string): unknown {
  return path
    .split('.')
    .reduce((o: unknown, k: string) => (o == null ? o : (o as Dict)[k]), P.S.settings as unknown);
}

export function patchOf(path: string, v: unknown): Dict {
  const ks = path.split('.');
  const o: Dict = {};
  let c = o;
  ks.forEach((k: string, i: number) => {
    if (i === ks.length - 1) c[k] = v;
    else {
      c[k] = {};
      c = c[k] as Dict;
    }
  });
  return o;
}

export function localSet(path: string, v?: unknown): void {
  const ks = path.split('.');
  let c = P.S.settings as unknown as Dict;
  ks.slice(0, -1).forEach((k: string) => {
    c[k] = c[k] || {};
    c = c[k] as Dict;
  });
  c[ks[ks.length - 1] as string] = v;
}

export function setS(path: string, v?: unknown) {
  localSet(path, v);
  return api.action('settings', patchOf(path, v) as never);
}

export const toast = (msg: string | null): void => toastBase(msg as string);

export const OPEN = new Set<string>();
export function sec(id: string, icon: string, title: string, sub: string, body: string): string {
  return `<details class="sec" data-sec="${id}"${OPEN.has(P.tab + ':' + id) ? ' open' : ''}><summary><span class="si">${icon}</span><div class="st"><b>${title}</b>${sub ? `<span>${sub}</span>` : ''}</div><i class="chev">›</i></summary><div class="secb">${body}</div></details>`;
}

export const FMT = {
  pct: (v: number) => Math.round(v * 100) + '%',
  ms: (v: number) => v + ' ms',
  s: (v: number) => v + ' s',
  x: (v: number) => Number(v).toFixed(2) + 'x',
  px: (v: number) => v + ' px',
  num: (v: number) => String(v),
};

export function hub(
  attr: string,
  icon: string,
  c: string,
  title: string,
  sub: string,
  tag?: string,
): string {
  return `<button class="hub" ${attr}><span class="tic" style="--c:${c}">${ic(icon)}</span><div class="ht"><b>${title}</b><span>${sub}</span></div>${tag ? `<em class="hnew">${tag}</em>` : ''}<i class="chev">›</i></button>`;
}

export const hubTab = (t: string, sub: string, tag?: string): string =>
  hub(
    `data-tab="${t}"`,
    (TABS[t] as [string, string])[0],
    TAB_COLOR[t] as string,
    (TABS[t] as [string, string])[1],
    sub,
    tag,
  );

interface PanelActions {
  render: (keepScroll: boolean) => void;
  softRender: () => void;
  renderNav: () => void;
  go: (t?: string) => void;
}
let actions: PanelActions = {
  render: () => {},
  softRender: () => {},
  renderNav: () => {},
  go: () => {},
};
export function setPanelActions(a: PanelActions): void {
  actions = a;
}
export const render = (keepScroll: boolean): void => actions.render(keepScroll);
export const softRender = (): void => actions.softRender();
export const renderNav = (): void => actions.renderNav();
export const go = (t?: string): void => actions.go(t);

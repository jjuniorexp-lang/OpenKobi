/** Formatos dos dados que o entalho recebe do main (IPC) e guarda na tela. Só o que o entalho lê. */
import type { Frase } from '../../../shared/types/notch';
import type { Music } from '../../shared/widget-renderer';

export type { Music };
export type Timeout = ReturnType<typeof setTimeout>;

export interface Sys {
  cpu: number;
  mem: number;
  diskFree?: number;
  uptime?: string;
  memUsed?: string;
  memTotal?: number;
}
export interface ChatLine {
  role: string;
  text: string;
  at?: number;
  mem?: string[] | null;
}
export interface Bubble {
  kind: string;
  text?: string;
}
export interface Working {
  at: number;
  eta: number;
  icon?: string;
  label?: string;
  ia?: boolean;
}
export interface NotifMsg {
  id?: string | number;
  app?: string;
  title?: string;
  body?: string;
  time?: number;
  icon?: string;
  pic?: string;
  aumid?: string;
  src?: string;
  _fresh?: boolean;
  [k: string]: unknown;
}
export interface NotifHistSent {
  t: string;
  at: number;
  st: 'sending' | 'ok' | 'erro';
  err?: string;
}
export interface NotifHistItem {
  id: string;
  app: string;
  title: string;
  body: string;
  icon: string;
  pic: string;
  at: number;
  aumid?: string | undefined;
  src?: string | undefined;
  prev?: string[];
  trans?: string;
  sent?: NotifHistSent[];
}
export interface WaReply {
  name: string;
  draft?: string;
  needPhone?: boolean;
  msg?: string;
  busy?: boolean;
  phone?: string;
}
export type { UpdaterStatus as Upd } from '../../../shared/types/updater';
export interface HourCard {
  h: number;
  code: number;
  day: boolean | number;
  temp: number;
  rain?: number | null;
}
export interface DayCard {
  d?: string;
  code: number;
  max: number;
  min: number;
  rain?: number | null;
  [k: string]: unknown;
}
export interface NewsItemCard {
  t: string;
  d?: string;
  img?: string;
  src?: string;
}
export interface MapCfg {
  lat?: number;
  lon?: number;
  z?: number;
  radar?: string;
}
/** Cartão de resposta da IA (clima, timer, sistema, mapa, notícias, tarefas, música subindo...). */
export interface KCard {
  type: string;
  hours?: HourCard[];
  days?: DayCard[];
  code?: number;
  day?: boolean | number;
  temp?: number;
  desc?: string;
  city?: string;
  max?: number;
  min?: number;
  rain?: number | null;
  feels?: number;
  name?: string;
  label?: string;
  total?: number;
  endAt?: number;
  startAt?: number;
  stopwatch?: boolean;
  cpu?: number;
  mem?: number;
  memUsed?: string;
  memTotal?: number;
  diskFree?: number;
  uptime?: string;
  battery?: { level?: number; charging?: boolean } | null;
  date?: string;
  /** 4.9.22 Despertar */
  map?: MapCfg;
  lat?: number;
  lon?: number;
  z?: number;
  radar?: string;
  fixed?: boolean;
  pile?: boolean;
  start?: number;
  items?: (NewsItemCard & { h?: string })[];
  title?: string;
  art?: string | null;
  artist?: string;
  [k: string]: unknown;
}
export interface KCardHold {
  text: string;
  card: KCard;
}
export interface MusicCard {
  state: string;
  track?: { name?: string; artist?: string; art?: string | null } | null;
  q?: string;
  text?: string;
  title?: string;
  artist?: string;
  art?: string | null;
  query?: string;
  [k: string]: unknown;
}
export interface Ask {
  text: string;
  at: number;
}
export interface VolFx {
  from: number;
  to: number;
  go?: boolean;
}
export interface MemFx {
  saved: boolean;
  q: string;
  hits: string[];
  texts: string[];
  found: boolean;
  at: number;
  minUntil: number;
  inChat?: boolean;
}
export interface Download {
  label: string;
  name?: string;
  pct?: number | null;
  done?: boolean;
  bytes?: number;
  speed?: number;
  [k: string]: unknown;
}
export interface MusicDevs {
  ok: boolean;
  devices: { id: string; name: string; icon: string; active?: boolean }[];
  error?: string;
}
export interface MusicQueue {
  connected?: boolean;
  items: { name: string; artist: string; art?: string | null }[];
}
export interface SeqStep {
  text: string;
  card?: KCard | null;
  final?: boolean;
  said?: boolean;
  clip?: Uint8Array;
}
export interface Reply {
  say?: Frase;
  from?: string;
  text: string;
  mood?: string;
  rid?: number;
  actions?: string[];
  sources?: { title?: string; url?: string; host?: string }[];
  list?: unknown[];
  card?: KCard | null;
  img?: string;
  imgFrom?: string;
  seq?: SeqStep[] | null;
  forceTalk?: boolean;
  [k: string]: unknown;
}
/** O que o main manda pelo canal `notch` (cada mensagem traz só alguns campos). */
export interface NotchMsg {
  preSay?: Frase[];
  filler?: Frase;
  eye?: { dx: number; dy: number };
  open?: boolean;
  view?: string;
  talk?: boolean;
  hold?: boolean;
  volChanged?: { from: number; to: number };
  volShow?: { from: number; to: number };
  dragEnd?: boolean;
  pcscanStart?: boolean;
  memfx?: { saved?: boolean; q?: string; hits?: string[] };
  download?: Download | null;
  phoneMic?: boolean;
  autoGhost?: boolean;
  away?: boolean;
  cornerWake?: boolean;
  phoneWake?: boolean;
  phoneHeard?: string;
  talkRelease?: boolean;
  thinking?: boolean;
  reply?: Reply;
  mood?: string;
  musicCard?: MusicCard;
  notif?: NotifMsg;
  voicePause?: boolean;
  clips?: string[];
  work?: Working | null;
  rec?: Record<string, unknown>;
  micCheck?: boolean;
  shelfProg?: { step?: string; pct?: number; bytes?: number };
  shelfHot?: boolean;
  imm?: boolean;
  hwNotch?: { h: number } | false;
}
/** Arrastar o mascote para fora do entalho. */
export interface KDrag {
  el: HTMLElement;
  clone: HTMLElement | null;
  x: number;
  y: number;
  x0: number;
  y0: number;
  vx?: number;
  vy?: number;
  t?: number;
  shiftX?: number;
  id?: number;
}
/** Verificação do PC (resultado de `notch:cmd pcscan`). */
export interface ScanAction {
  kind: string;
  name: string;
}
export interface ScanIssue {
  sev: string;
  icon: string;
  title: string;
  text: string;
  action?: ScanAction | null;
}
export interface ScanHeavy {
  label: string;
  name: string;
  count: number;
  mem: number;
  cpu?: string;
}
export interface ScanResult {
  score: number;
  issues: ScanIssue[];
  heavy: ScanHeavy[];
  temp: { bytes: number };
  recycle?: number;
  error?: boolean;
  memPct?: number;
  cpu?: number;
  disk?: { free?: number; [k: string]: unknown };
  when?: number;
  [k: string]: unknown;
}
export interface PcScanState {
  phase: string;
  step: number;
  pct: number;
  res: ScanResult | null;
  files: string[];
  fi: number;
  freed: number;
  /** 4.9.22: `wait` (pediu), `done`, `stuck` (não quis fechar: oferece Forçar) e `confirm` (Kobi-ts: confirmar antes de forçar). */
  closed: Record<string, 'wait' | 'done' | 'stuck' | 'confirm'>;
  t: ReturnType<typeof setInterval> | undefined;
  ft: ReturnType<typeof setInterval> | undefined;
  startedAt: number;
}

/** IAs do PC detectadas (agents:detect / agents:chat). */
export interface AgentInfo {
  id: string;
  name: string;
  by?: string;
  color: string;
  found: boolean;
  logged?: boolean;
  desk?: boolean;
}
export interface AgentFile {
  path: string;
  name: string;
  web?: boolean;
}
export interface AgentAction {
  tipo: string;
  para?: string;
  assunto?: string;
  texto?: string;
  minutos?: number;
  url?: string;
  done?: string;
  ok?: boolean;
  [k: string]: unknown;
}
export interface AgentMsg {
  role: 'user' | 'ai';
  text: string;
  err?: boolean;
  files?: AgentFile[];
  actions?: AgentAction[];
}
export interface AgentLive {
  steps: [string, string][];
  say: string;
  files: AgentFile[];
  at: number;
  lastTalk: number;
}
export interface AgentProg {
  step?: [string, string];
  say?: string;
  file?: AgentFile;
}
export interface AgentChatRes {
  ok: boolean;
  text?: string;
  error?: string;
  files?: AgentFile[];
  actions?: AgentAction[];
}
export interface AgentState {
  list: AgentInfo[] | null;
  sel: string;
  msgs: Record<string, AgentMsg[]>;
  busy: boolean;
  voice?: string | null;
  pending?: AgentAction[] | null;
  loading?: boolean;
  checked?: boolean;
  at?: number;
  live?: AgentLive | null;
}

/** Gaveta de arquivos (shelf:*). */
export interface ShelfItem {
  name: string;
  size: number;
  folder: boolean;
  img?: boolean;
  thumb?: string;
}
export interface ShelfYt {
  id: string;
  title: string;
  /** 4.9.25: Reels do Instagram; `clip`: veio de um link copiado. */
  ig?: string;
  clip?: boolean;
}
export interface ShelfDl {
  kind: 'video' | 'audio';
  pct: number;
  step: string;
  title: string;
  id: string;
}
export interface ShelfState {
  items: ShelfItem[];
  sel: Set<string>;
  loaded: boolean;
  busy: number;
  msg: string;
  yt?: ShelfYt | null;
  dl?: ShelfDl | null;
  dragOut?: boolean;
}

/** Gravador de tela (rec:*). */
export interface RecOpt {
  mode?: 'full' | 'area';
  mic: boolean;
  sys: boolean;
  hide: boolean;
  fps: number;
  res: string;
  cam: boolean;
  camShape: string;
  camPos: string;
  camSize: string;
  fmt: string;
  adv?: boolean;
}
export interface RecFile {
  name: string;
  size: number;
}
export interface RecState {
  ok: boolean;
  on: boolean;
  at: number;
  saved: string;
  savedAt: number;
  err: string;
  list: RecFile[];
  listAt?: number;
  busy: boolean;
  mode?: string;
  paused?: boolean;
  pausedMs?: number;
  pauseAt?: number;
  mic?: boolean;
  muted?: boolean;
  canceled?: boolean;
  opt: RecOpt;
}

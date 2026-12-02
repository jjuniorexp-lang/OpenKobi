/** Formatos dos dados que o painel recebe do main (IPC) e guarda na tela. Só o que o painel lê. */
export type { UpdaterStatus as Upd } from '../../../shared/types/updater';
export type { PhoneInfo } from '../../../shared/types/phone';
export type { TtsStatus } from '../../../shared/types/tts';

/** `ai:status` (Ollama). */
export interface AiStatus {
  running?: boolean;
  models?: { name?: string; size?: number; [k: string]: unknown }[];
  installed?: boolean;
  install?: { busy?: boolean; pct?: number; status?: string; error?: string };
  pull?: { busy?: boolean; pct?: number; status?: string; error?: string; model?: string };
  [k: string]: unknown;
}
export interface ChatMsgView {
  role: string;
  text: string;
  from?: string;
  mood?: string;
  actions?: unknown[];
  at?: number;
}
export interface Aviso {
  id?: string;
  title?: string;
  text?: string;
  at?: number;
  [k: string]: unknown;
}
export interface Cam {
  id: string;
  label: string;
}
export interface VozPacote {
  id: string;
  nome: string;
  falas: number;
  preco: number;
}
export interface VozHist {
  at: number;
  motivo?: string;
  falas: number;
}
export interface VozContaRes {
  ok?: boolean;
  loading?: boolean;
  esperando?: boolean;
  error?: string;
  chars?: number;
  falas?: number;
  fala?: number;
  total?: number;
  hist?: VozHist[];
  pacotes?: VozPacote[];
}
export interface VozEvent {
  conta?: VozContaRes;
  gasto?: number;
  liberada?: number;
}
export interface Flash {
  tab: string;
  key: string;
  at: number;
}
export interface FaceSt {
  enrolled: number;
  pin: boolean;
  on?: boolean;
  onBoot?: boolean;
  onUnlock?: boolean;
  locked?: boolean;
}
export interface IdxItem {
  tab: string;
  top?: boolean;
  key?: string;
  sec?: string;
  label: string;
  path: string;
  hay: string;
  kw: string;
}
export interface Mic {
  id: string;
  label: string;
}
export interface MicRes {
  text: string;
  html: string;
  peak: number;
}
export interface VoiceOpt {
  name: string;
  lang: string;
}
export interface WakeRes {
  ok: boolean;
  text: string;
}
export interface Weather {
  temp?: number;
  code?: number;
  day?: boolean | number;
  max?: number;
  min?: number;
  err?: boolean;
}
export interface Xp {
  xp: number;
  level?: number;
  base?: number;
  next?: number;
  [k: string]: unknown;
}
/** Lista de modelos de um provedor na nuvem (`ai:models`). */
export interface CloudModels {
  ok?: boolean;
  models?: { id: string; label?: string; name?: string; [k: string]: unknown }[];
  error?: string;
  [k: string]: unknown;
}
/** `sys` do main (uso do PC na tela larga do Início). */
export interface PanelSys {
  cpu?: number;
  memTotal: number;
  memFree: number;
  [k: string]: unknown;
}
export interface TestRes {
  ok?: boolean;
  model?: string;
  ms?: number;
  text?: string;
  error?: string;
  [k: string]: unknown;
}
export interface TeachSample {
  raw: string;
  nice?: string;
  text?: string;
  v?: string | null;
}
export interface Enroll {
  on: boolean;
  step?: number;
  descs: number[][];
  msg: string;
  stream: MediaStream | null;
  busy: boolean;
}
export type Dict = Record<string, unknown>;
export interface HomeItem {
  ok: boolean;
  c: string;
  icon: string;
  t?: string;
  s?: string;
  t0?: string;
  s0?: string;
  tab?: string;
  act?: string;
  sw?: string;
  btn?: string;
}
export interface TeachState {
  running: boolean;
  phase: string;
  step: number;
  N: number;
  samples: TeachSample[];
  msg: string;
  testOk: boolean | null;
  testHeard: string;
}
export interface IntStatusEntry {
  ok?: boolean;
  msg?: string;
  busy?: boolean;
  error?: string;
}


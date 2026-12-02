/** Configurações (`state.settings`). Fonte: AUDITORIA §4.2 e `DEFAULT_SETTINGS` (main.js:67-192). */

export type Provider = 'ollama' | 'claude' | 'openai' | 'gemini' | 'groq' | (string & {});

export interface City {
  name: string;
  admin: string;
  lat: number;
  lon: number;
}

export interface KobiLook {
  shape?: string;
  finish?: string;
  body: string;
  body2: string;
  visor: string;
  eye: string;
  eyeStyle: string;
  accessory: string;
  antenna: boolean;
  size: string;
  anim: boolean;
  idlePlay: boolean;
  follow: number;
  blink: boolean;
}

export interface NotchCfg {
  /** 4.9.25: `light` = entalho branco (sem valor = escuro). */
  tone?: string;
  /** 4.9.23: `left`/`right` = escondido no canto; `cornerHint` `none` tira o risquinho; `cornerColor` a cor dele. */
  corner?: string;
  cornerHint?: string;
  cornerColor?: string;
  /** 4.9.21: posição do entalho travada (não arrasta). */
  lockPos: boolean;
  /** 4.9.21: funções escondidas do menu do entalho (Configurações → Visual → Entalho). */
  navOff: string[];
  /** 4.9.21: `notch` (colado no topo) ou `island` (Ilha). */
  style: string;
  open: string;
  hoverDelay: number;
  closeDelay: number;
  live: { timer: boolean; music: boolean; reminder: boolean; clock: boolean; clockAlways?: boolean };
  offsetX: number;
  /** 4.9.22, sem padrão: distância do topo ao arrastar o entalho (main.js:1541,1569). */
  offsetY?: number;
  hideFullscreen: boolean;
  accent: string;
  bubble: boolean;
  bubbleSecs: number;
  glow: boolean;
  skin: string;
  /** Sem padrão em DEFAULT_SETTINGS (§7.2 #21). */
  displayId?: string;
  /** Avisos do entalho: sem padrão em DEFAULT_SETTINGS (o painel cria ao ligar). */
  notifs?: { on?: boolean; apps?: string[]; preview?: boolean };
  /** Sem padrão (§7.2 #21): ficar transparente quando o mouse sai, esconder sobre janelas, layout da tela inicial e cartões dela (notch.js / panel.js). */
  ghost?: boolean;
  autoHide?: boolean;
  layout?: string;
  home?: NotchHome;
}

export interface NotchHome {
  greet?: boolean;
  convo?: boolean;
  player?: boolean;
  cards?: string[];
  remAdded?: boolean;
}

export interface FaceLock {
  on: boolean;
  onBoot: boolean;
  onUnlock: boolean;
  camId: string;
}

export interface VoiceSettings {
  wake: boolean;
  engine: string;
  tts: boolean;
  voiceName: string;
  rate: number;
  pitch: number;
  chime: boolean;
  wakeVariants: string[];
  autoSend: boolean;
  neural: string;
  style: string;
  micId: string;
  sens: string;
  noise: boolean;
  echo: boolean;
  agc: boolean;
  volume: number;
  followUp: string;
  stt: string;
  bargeIn: boolean;
  quiet: boolean;
  duck: boolean;
  dictation: boolean;
  learn: boolean;
  vocab: Record<string, unknown>;
  /** Sem padrão (§7.2 #21), usado em notch.js. */
  bargeFull?: boolean;
  /** Sem padrão (§7.2 #21), lidos pelo entalho e pelo painel. */
  ttsAlways?: boolean;
  silent?: boolean;
  musicWhileListening?: string;
  /** 4.9.22, sem padrão (§7.2 #21): voz J.A.R.V.I.S. pelo servidor, voz e velocidade, e a personalidade a restaurar ao desligar. */
  premium?: boolean;
  premiumVoice?: string;
  premiumSpeed?: number;
  prevPersona?: string;
  /** ⚙ do cartão J.A.R.V.I.S (0 a 10): sarcasmo, humor e intensidade (padrões 3, 3 e 4 no tom). */
  /**
   * 4.9.23: gravações do chamado pela voz (dado biométrico). No `data.json` é um texto cifrado (`enc1:`, D20.3);
   * as janelas recebem o objeto aberto.
   */
  voiceprints?: { models: { ms: number; f: number[][] }[]; thr?: number; [k: string]: unknown } | string | null;
  /** 4.9.23: quem comprou a voz J.A.R.V.I.S.; chamar também de "Jarvis" (ligado por padrão) e como ele foi ouvido. */
  jarvisOwned?: boolean;
  jarvisWake?: boolean;
  jarvisHeard?: string[];
  jSarc?: number;
  jHumor?: number;
  jInten?: number;
  /** 4.9.22, sem padrão: bater palma 2 vezes inicia a rotina "Bom dia, J.A.R.V.I.S". */
  clap?: boolean;
}

export interface WellnessItem {
  on: boolean;
  every: number;
}

export interface AiPerms {
  music: boolean;
  tasks: boolean;
  apps: boolean;
  pc: boolean;
  organize: boolean;
  claude: boolean;
  web: boolean;
  routines: boolean;
  messages: boolean;
  integrations: boolean;
  /** 4.9.21: ferramentas dos conectores MCP. Kobi-ts: desligada por padrão (ADR 014); no original, ligada. */
  mcp: boolean;
}

/** 4.9.21 (`mcp.js:4`): um conector MCP. O formato fino entra na T18.18 (tokens fora do data.json). */
export type McpServer = Record<string, unknown>;

export interface AiSettings {
  provider: string;
  cloudModel: string;
  effort: string;
  model: string;
  personality: string;
  custom: string;
  temperature: number;
  perms: AiPerms;
  /** Só aparece depois que o onboarding liga o modo "grátis automático"; o original não o declara nos padrões. */
  autoFree?: boolean;
  hybrid?: boolean;
}

export interface PhoneSettings {
  enabled: boolean;
  token: string;
  /** Marcadores de "visto" gravados por phone.js:396. */
  seenIcs?: unknown;
  seenIcsDevice?: unknown;
  seenPage?: unknown;
  seenPageDevice?: unknown;
}

export interface Webhook {
  [key: string]: unknown;
}

export interface IntegrSettings {
  webhooks: Webhook[];
  todoist: { token: string; configured?: boolean };
  ha: { url: string; token: string; configured?: boolean };
  telegram: { token: string; chatId: string; configured?: boolean };
  /** 4.9.22: sem padrão (nasce ao escanear o QR); tokens cifrados no `data.json`. */
  smartlife?: SmartLifeCfg;
}

export interface SmartLifeCfg {
  userCode?: string;
  endpoint?: string;
  uid?: string;
  terminalId?: string;
  user?: string;
  accessToken?: string;
  refreshToken?: string;
  configured?: boolean;
  expireAt?: number;
  lastSync?: number;
  /** id do aparelho "principal" ("acende a luz" sem nome). */
  main?: string;
  devices?: { id: string; name: string; cat: string; light: boolean; sw: string }[];
}

export interface MailSettings {
  user: string;
  provider: string;
  passEnc: string;
  connected?: boolean;
  /** email.js:61-62 */
  host?: string;
  port?: number;
}

export interface LearnedApp {
  id: string;
  name: string;
  target: string;
}

export interface CmdCacheEntry {
  tool: string;
  args: unknown;
  n: number;
  at: number;
  said: string;
}

/** Os campos que `DEFAULT_SETTINGS` define. */
export interface DefaultSettings {
  theme: string;
  appTheme?: string;
  accent: string;
  opacity: number;
  radius: number;
  scale: number;
  hour12: boolean;
  showSeconds: boolean;
  alwaysOnTop: boolean;
  locked: boolean;
  launchAtStartup: boolean;
  unit: 'C' | 'F';
  welcome: boolean;
  userName: string;
  pinDesktop: boolean;
  frontKey: string;
  modKey: string;
  openKey: string;
  talkKey: string;
  city: City;
  kobi: KobiLook;
  notchCfg: NotchCfg;
  memoryOn: boolean;
  faceLock: FaceLock;
  showWidgets: boolean;
  voice: VoiceSettings;
  wellness: { water: WellnessItem; stretch: WellnessItem };
  alerts: { on: boolean };
  ai: AiSettings;
  phone: PhoneSettings;
  gcal: { ics: string; lastSync: number; configured?: boolean };
  integr: IntegrSettings;
  mail: MailSettings;
  notch: boolean;
  notchName: string;
  claudeDir: string;
  // 4.9.21 (T18.3): sem padrão no original (§7.2 #21); aqui com o padrão que equivale ao `undefined` de lá
  /** WhatsApp no Kobi (WhatsApp Web escondido) ligado. */
  waWeb: boolean;
  /** Conexões MCP. */
  mcp: { servers: McpServer[] };
  /** Partes do resumo do dia; os padrões ficam em quem lê (ai.js:1866-1879, panel.js:2257). */
  resumo: Record<string, boolean | string>;
  /** Espaço da tela inicial do painel (nota, atalho…). */
  homeSpace: Record<string, unknown>;
  /** A apresentação das IAs do PC já foi vista no entalho. */
  iaIntroSeen: boolean;
}

export interface Settings extends DefaultSettings {
  /** Sem padrão (§7.2 #21): avisos e suporte já vistos, foto do perfil, música enquanto ouve (panel.js). */
  avisosVistos?: string[];
  supVisto?: number;
  avatar?: string;
  onboarded?: boolean;
  talkMode?: string;
  focusUntil?: number;
  musicApp?: string;
  musicAlias?: Record<string, string>;
  musicHist?: Record<string, number>;
  learned?: LearnedApp[];
  cmdCache?: Record<string, CmdCacheEntry>;
  perf?: boolean;
  claudeVisible?: boolean;
  /** Marcadores de migração do `load()`. */
  kobiMigrated?: boolean;
  voice2?: boolean;
  fk49?: boolean;
  def493?: boolean;
  cacheLimpo358?: boolean;
  /** 4.9.22: marcadores da rotina "Bom dia, J.A.R.V.I.S" (main.js:336-350); os passos 6 do Kobi-ts os consomem. */
  jvRoutine?: boolean;
  jvRoutine2?: boolean;
  /** 4.9.22: ímã dos widgets; sem padrão, só `false` desliga (main.js:771,912,1126). */
  snapWidgets?: boolean;
}

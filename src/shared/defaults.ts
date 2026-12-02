/** Padrões de `settings` e sementes do `load()` (main.js:67-192, 239-353). */
import type { DefaultSettings } from './types/settings';
import type { Habit, Routine, Task, TaskList } from './types/state';

/** Padrões de `settings` e sementes do `load()` (main.js:67-192, 239-353). F16 #1 restaura `notch`, `notchName`, `claudeDir`. */
export const DEFAULT_SETTINGS: DefaultSettings = {
  notch: true,
  notchName: 'OpenKobi',
  claudeDir: '',
  theme: 'auto',
  appTheme: 'grok',
  accent: '#0A84FF',
  opacity: 0.95,
  radius: 24,
  scale: 1,
  hour12: false,
  showSeconds: false,
  alwaysOnTop: false,
  locked: false,
  launchAtStartup: false,
  unit: 'C',
  welcome: false,
  userName: '',
  pinDesktop: true,
  frontKey: '',
  modKey: 'Alt',
  openKey: 'Ctrl+Alt+K',
  talkKey: 'Ctrl+Alt+Space',
  city: {
    name: 'São Paulo',
    admin: 'São Paulo, Brasil',
    lat: -23.5475,
    lon: -46.6361,
  },
  kobi: {
    shape: 'mochi',
    finish: 'clay',
    body: '#FFF9F0',
    body2: '#D9CFC1',
    visor: '#141824',
    eye: '#151822',
    eyeStyle: 'pill',
    accessory: 'none',
    antenna: false,
    size: 'm',
    anim: true,
    idlePlay: true,
    follow: 1,
    blink: true,
  },
  notchCfg: {
    open: 'hover',
    hoverDelay: 120,
    closeDelay: 450,
    live: { timer: true, music: true, reminder: true, clock: false },
    offsetX: 0,
    hideFullscreen: true,
    accent: '#F2F4F8',
    bubble: true,
    bubbleSecs: 7,
    glow: true,
    skin: 'classic',
    lockPos: false,
    navOff: [],
    style: 'notch',
  },
  memoryOn: true,
  faceLock: { on: false, onBoot: true, onUnlock: false, camId: '' },
  showWidgets: false,
  voice: {
    wake: false,
    engine: 'offline',
    tts: true,
    voiceName: '',
    rate: 1.05,
    pitch: 1.1,
    chime: true,
    wakeVariants: [],
    autoSend: true,
    neural: '',
    style: 'robo',
    micId: '',
    sens: 'normal',
    noise: true,
    echo: true,
    agc: true,
    volume: 1,
    followUp: 'always',
    stt: 'auto',
    bargeIn: true,
    quiet: true,
    duck: true,
    dictation: false,
    learn: true,
    vocab: {},
  },
  wellness: {
    water: { on: false, every: 60 },
    stretch: { on: false, every: 50 },
  },
  alerts: { on: true },
  ai: {
    provider: 'ollama',
    cloudModel: '',
    effort: 'low',
    model: 'qwen2.5:3b',
    personality: 'divertido',
    custom: '',
    temperature: 0.6,
    perms: {
      music: true,
      tasks: true,
      apps: true,
      pc: true,
      organize: true,
      claude: true,
      web: true,
      routines: true,
      messages: true,
      integrations: true,
      mcp: false, // ADR 014: o original liga; o Kobi-ts deixa desligado até a pessoa ligar
    },
  },
  phone: { enabled: false, token: '' },
  gcal: { ics: '', lastSync: 0 },
  integr: {
    webhooks: [],
    todoist: { token: '' },
    ha: { url: '', token: '' },
    telegram: { token: '', chatId: '' },
  },
  mail: { user: '', provider: '', passEnc: '' },
  // 4.9.21 (T18.3)
  waWeb: false,
  mcp: { servers: [] },
  resumo: {},
  homeSpace: {},
  iaIntroSeen: false,
};

/** Sementes de uma instalação nova (`load()`: `s.routines || [...]`). */
export function seedRoutines(): Routine[] {
  return [
    {
      id: 'estudo',
      name: 'Modo estudo',
      phrase: 'modo estudo',
      steps: [
        { t: 'music', a: 'pause' },
        { t: 'timer', name: 'Estudo', min: 25 },
        { t: 'say', text: 'Bora focar! Te aviso em 25 minutos.' },
      ],
    },
    { id: 'bomdia', name: 'Bom dia', phrase: 'bom dia', steps: [{ t: 'summary' }] },
    {
      id: 'pausa',
      name: 'Pausa',
      phrase: 'hora da pausa',
      steps: [
        { t: 'timer', name: 'Pausa', min: 5 },
        { t: 'habit', id: 'agua' },
        { t: 'say', text: 'Pausa de 5 minutos. Bebe uma água!' },
      ],
    },
  ];
}

/** Os ids das tarefas de boas-vindas vêm de `uid()` (chamado 3 vezes, nesta ordem). */
export function seedTasks(uid: () => string): Task[] {
  return [
    { id: uid(), text: 'Bem-vindo! Clique no círculo para concluir', done: false },
    { id: uid(), text: 'Clique com o botão direito num widget para personalizar', done: false },
    { id: uid(), text: 'Arraste os widgets para onde quiser', done: false },
  ];
}

export function seedLists(): TaskList[] {
  return [
    { id: 'pessoal', name: 'Pessoal', color: '#0A84FF' },
    { id: 'trabalho', name: 'Trabalho', color: '#FF9F0A' },
    { id: 'compras', name: 'Compras', color: '#30D158' },
  ];
}

/** F16 #37: padrão único dos cartões/itens da tela inicial entre o painel e o entalho. */
export function defaultHomeCfg(home?: Partial<{ greet: boolean; convo: boolean; player: boolean; cards: string[]; remAdded?: boolean }>) {
  return {
    greet: true,
    convo: true,
    player: true,
    ...home,
    cards: Array.isArray(home?.cards) ? home.cards.slice() : ['reminders', 'tasks', 'alert', 'timers'],
  };
}

export function seedHabits(): Habit[] {
  return [
    { id: 'agua', name: 'Água', icon: '💧', goal: 8, unit: 'copos', log: {} },
    { id: 'ler', name: 'Ler', icon: '📖', goal: 1, unit: 'vez', log: {} },
    { id: 'exercicio', name: 'Exercício', icon: '🏃', goal: 1, unit: 'vez', log: {} },
  ];
}

/**
 * Coisas específicas do macOS (conversão de mac.js). D4: mantido com paridade de código, **sem teste manual**.
 * Como no original, as funções existem em qualquer plataforma (fora do Mac o `osascript` simplesmente falha
 * e elas devolvem `null`/`-1`); quem decide usá-las é o `IS_MAC`.
 */
import { execFile, execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const IS_MAC = process.platform === 'darwin';

export function osa(script: string, timeout = 5000): Promise<string | null> {
  return new Promise((res) =>
    execFile('osascript', ['-e', script], { timeout }, (e, out) =>
      res(e ? null : String(out || '').trim()),
    ),
  );
}
const q = (s: unknown): string => String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"');

/* ---------- música (Spotify pelo AppleScript) ---------- */
export interface MacMusicState {
  ok: boolean;
  app?: string;
  title?: string;
  artist?: string;
  album?: string;
  artMac?: string | null;
  status?: number;
  pos?: number;
  dur?: number;
  upd?: number;
  key?: string;
  id?: string;
}

let musicT: ReturnType<typeof setInterval> | null = null;
async function musicPoll(cb: (s: MacMusicState) => void): Promise<void> {
  const r = await osa(`if application "Spotify" is running then
  tell application "Spotify"
    if player state is stopped then return "STOP"
    set t to current track
    return (name of t) & "||" & (artist of t) & "||" & (album of t) & "||" & (artwork url of t) & "||" & ((duration of t) / 1000) & "||" & (player position) & "||" & (player state as string) & "||" & (id of t)
  end tell
else
  return ""
end if`);
  if (!r || r === 'STOP') {
    cb({ ok: false });
    return;
  }
  const [title, artist, album, art, dur, pos, st, id] = r.split('||') as [
    string,
    string,
    string,
    string,
    string,
    string,
    string,
    string,
  ];
  const num = (x: string): number => Number(String(x).replace(',', '.')) || 0;
  cb({
    ok: true,
    app: 'Spotify',
    title,
    artist,
    album,
    artMac: art,
    status: st === 'playing' ? 4 : 5,
    pos: num(pos),
    dur: num(dur),
    upd: Date.now(),
    key: `${title}|${artist}`,
    id,
  });
}
export function musicStart(cb: (s: MacMusicState) => void): void {
  if (musicT) return;
  void musicPoll(cb);
  musicT = setInterval(() => void musicPoll(cb), 1500);
}
export function musicStop(): void {
  if (musicT) clearInterval(musicT);
  musicT = null;
}
export function musicSend(cmd: unknown): void {
  const m = (
    {
      toggle: 'playpause',
      play: 'play',
      pause: 'pause',
      next: 'next track',
      prev: 'previous track',
    } as Record<string, string>
  )[String(cmd).trim()];
  if (m) void osa(`tell application "Spotify" to ${m}`);
}
export function spotifyPlayUri(uri: string): Promise<boolean> {
  return osa(
    `tell application "Spotify"
  activate
  delay 0.4
  play track "${q(uri)}"
end tell`,
    15000,
  ).then((r) => r !== null);
}
export function spotifyHide(): void {
  void osa('tell application "System Events" to set visible of process "Spotify" to false');
}
export function spotifyBg(): void {
  spawn('open', ['-g', '-j', '-a', 'Spotify'], { detached: true, stdio: 'ignore' }).unref();
}

/* ---------- volume do sistema ---------- */
export async function volGet(): Promise<number> {
  const r = await osa('output volume of (get volume settings)');
  const n = Number(r);
  return Number.isFinite(n) ? n : -1;
}
export async function volSet(p: unknown): Promise<number> {
  const v = Math.max(0, Math.min(100, Math.round(Number(p) || 0)));
  await osa(`set volume output volume ${v}` + (v > 0 ? ' without output muted' : ''));
  return volGet();
}
export async function volStep(d: number): Promise<number> {
  const v = await volGet();
  if (v >= 0) return volSet(v + d);
  return -1;
}
export async function muteToggle(): Promise<void> {
  const m = await osa('output muted of (get volume settings)');
  await osa(`set volume output muted ${m === 'true' ? 'false' : 'true'}`);
}

/* ---------- apps ---------- */
const MAC_APPS: Record<string, string> = {
  calculadora: 'Calculator',
  'bloco de notas': 'TextEdit',
  notepad: 'TextEdit',
  explorador: 'Finder',
  arquivos: 'Finder',
  finder: 'Finder',
  configuracoes: 'System Settings',
  ajustes: 'System Settings',
  paint: 'Preview',
  'gerenciador de tarefas': 'Activity Monitor',
  'monitor de atividade': 'Activity Monitor',
  spotify: 'Spotify',
  terminal: 'Terminal',
  safari: 'Safari',
  chrome: 'Google Chrome',
  'google chrome': 'Google Chrome',
  whatsapp: 'WhatsApp',
  notas: 'Notes',
  calendario: 'Calendar',
  mensagens: 'Messages',
  musica: 'Music',
  fotos: 'Photos',
  mail: 'Mail',
};
const plain = (s: unknown): string =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');

export function findApp(name: unknown): string | null {
  const n = plain(name);
  if (MAC_APPS[n]) return MAC_APPS[n];
  for (const dir of [
    '/Applications',
    '/System/Applications',
    '/System/Applications/Utilities',
    path.join(os.homedir(), 'Applications'),
  ]) {
    try {
      const hit = fs
        .readdirSync(dir)
        .filter((f) => f.endsWith('.app'))
        .find((f) =>
          plain(f)
            .replace(/\.app$/, '')
            .includes(n),
        );
      if (hit) return path.join(dir, hit);
    } catch {
      // pasta inexistente neste Mac: tenta a próxima
    }
  }
  return null;
}
export function openApp(name: unknown): Promise<string | null> {
  return new Promise((res) => {
    const a = findApp(name);
    if (!a) return res(null);
    execFile('open', a.startsWith('/') ? [a] : ['-a', a], (e) =>
      res(e ? null : path.basename(a).replace(/\.app$/, '')),
    );
  });
}
export function quitApp(name: string): Promise<boolean> {
  const a = findApp(name) || name;
  const n = path.basename(a).replace(/\.app$/, '');
  return osa(`tell application "${q(n)}" to quit`).then((r) => r !== null);
}
export const emptyTrash = (): Promise<string | null> =>
  osa('tell application "Finder" to empty trash');
export const lock = (): void => {
  spawn('pmset', ['displaysleepnow'], { detached: true, stdio: 'ignore' }).unref();
};
export const power = (what: 'off' | 'restart' | 'sleep'): Promise<string | null> =>
  osa(
    `tell application "System Events" to ${{ off: 'shut down', restart: 'restart', sleep: 'sleep' }[what]}`,
  );

/* ---------- Claude Code ---------- */
/**
 * 4.9.21: aberto pelo Dock o app não tem o PATH do Terminal. Pergunta ao zsh de login+interativo (lê .zprofile e
 * .zshrc) e, se não vier, procura nas pastas de costume (Homebrew, npm, nvm).
 */
export function whichClaude(): string {
  try {
    const p = execFileSync('/bin/zsh', ['-ilc', 'command -v claude'], {
      encoding: 'utf8',
      timeout: 8000,
    })
      .split('\n')
      .map((s) => s.trim())
      .filter((s) => s.startsWith('/'))
      .pop();
    if (p) return p;
  } catch {
    // zsh sem o claude no PATH: procura nas pastas de costume
  }
  const H = os.homedir();
  const L = [
    '/opt/homebrew/bin/claude',
    '/usr/local/bin/claude',
    path.join(H, '.local', 'bin', 'claude'),
    path.join(H, '.claude', 'local', 'claude'),
    path.join(H, '.npm-global', 'bin', 'claude'),
  ];
  try {
    const nv = path.join(H, '.nvm', 'versions', 'node');
    fs.readdirSync(nv)
      .sort()
      .reverse()
      .forEach((v) => L.push(path.join(nv, v, 'bin', 'claude')));
  } catch {
    // sem nvm
  }
  return (
    L.find((f) => {
      try {
        return fs.statSync(f).isFile();
      } catch {
        return false;
      }
    }) || ''
  );
}
export function claudeVisible(file: string, dir: string): Promise<string | null> {
  return osa(`tell application "Terminal"
  activate
  do script "cd " & quoted form of "${q(dir)}" & " && claude \\"$(cat " & quoted form of "${q(file)}" & ")\\""
end tell`);
}
export function claudeHidden(file: string, dir: string): ChildProcess {
  return spawn(
    '/bin/zsh',
    ['-ilc', `claude -p "$(cat '${file.replace(/'/g, "'\\''")}')" --permission-mode acceptEdits`],
    { cwd: dir },
  );
}

/* ---------- fala (say) ---------- */
let sayProc: ChildProcess | null = null;
let sayStopped = false;
/** Voz em português (Luciana); se ela não existir no Mac, usa a voz padrão do sistema. */
export function say(text: unknown, rate?: number, voice?: string): Promise<void> {
  return new Promise((res) => {
    sayStop();
    sayStopped = false;
    const run = (v: string): void => {
      const args = (v ? ['-v', v] : []).concat([
        '-r',
        String(Math.round(175 * (rate || 1))),
        String(text || ''),
      ]);
      const me = spawn('say', args);
      sayProc = me;
      me.on('exit', (code) => {
        if (sayProc === me) sayProc = null;
        if (code && v && !sayStopped) run('');
        else res();
      });
      me.on('error', () => res());
    };
    run(voice === undefined ? 'Luciana' : voice);
  });
}
export function sayStop(): void {
  sayStopped = true;
  if (sayProc) {
    try {
      sayProc.kill();
    } catch {
      // o processo já tinha terminado
    }
    sayProc = null;
  }
}

/* ---------- "segurar para falar" no Mac (4.9.21) ----------
   Saber se uma tecla / o botão do mouse ainda está apertado: CoreGraphics (CGEventSourceKeyState /
   CGEventSourceButtonState) pelo koffi. Se o macOS não deixar ler (sem permissão), quem chama percebe e volta
   para o modo "fala até parar". */
interface CoreGraphics {
  key: (state: number, key: number) => boolean;
  btn: (state: number, button: number) => boolean;
}
type KoffiLib = { func: (sig: string) => (...a: number[]) => boolean };
let CG: CoreGraphics | false | null = null;
function cg(): CoreGraphics | false {
  if (CG !== null) return CG;
  CG = false;
  if (!IS_MAC) return CG;
  try {
    const koffi = createRequire(import.meta.url ?? __filename)('koffi') as {
      load: (p: string) => KoffiLib;
    };
    const lib = koffi.load('/System/Library/Frameworks/CoreGraphics.framework/CoreGraphics');
    CG = {
      key: lib.func('bool CGEventSourceKeyState(int32 state, uint16 key)'),
      btn: lib.func('bool CGEventSourceButtonState(int32 state, uint32 button)'),
    };
  } catch {
    CG = false; // sem koffi ou sem CoreGraphics: não dá para segurar
  }
  return CG;
}
/** Teclas do atalho (como no Electron: "Ctrl+Alt+Space", "PageDown"…) → códigos de tecla do Mac (mac.js 4.9.21). */
export const MAC_KEYS: Record<string, number> = {
  ctrl: 59,
  control: 59,
  alt: 58,
  option: 58,
  shift: 56,
  cmd: 55,
  command: 55,
  super: 55,
  meta: 55,
  commandorcontrol: 55,
  cmdorctrl: 55,
  space: 49,
  enter: 36,
  return: 36,
  tab: 48,
  backspace: 51,
  delete: 117,
  escape: 53,
  home: 115,
  end: 119,
  pageup: 116,
  pagedown: 121,
  up: 126,
  down: 125,
  left: 123,
  right: 124,
  f1: 122,
  f2: 120,
  f3: 99,
  f4: 118,
  f5: 96,
  f6: 97,
  f7: 98,
  f8: 100,
  f9: 101,
  f10: 109,
  f11: 103,
  f12: 111,
  a: 0,
  s: 1,
  d: 2,
  f: 3,
  h: 4,
  g: 5,
  z: 6,
  x: 7,
  c: 8,
  v: 9,
  b: 11,
  q: 12,
  w: 13,
  e: 14,
  r: 15,
  y: 16,
  t: 17,
  1: 18,
  2: 19,
  3: 20,
  4: 21,
  6: 22,
  5: 23,
  9: 25,
  7: 26,
  8: 28,
  0: 29,
  o: 31,
  u: 32,
  i: 34,
  p: 35,
  l: 37,
  j: 38,
  k: 40,
  n: 45,
  m: 46,
};
export const macKeysOf = (acc: unknown): number[] =>
  String(acc || '')
    .split('+')
    .map((k) => MAC_KEYS[k.trim().toLowerCase()])
    .filter((x): x is number => x !== undefined);
export function holdable(): boolean {
  return !!cg();
}
export function keysDown(acc: unknown): boolean {
  const c = cg();
  if (!c) return false;
  const ks = macKeysOf(acc);
  if (!ks.length) return false;
  try {
    return ks.every((k) => c.key(0, k) || c.key(1, k));
  } catch {
    return false; // o macOS negou a leitura agora
  }
}
export function mouseDown(): boolean {
  const c = cg();
  if (!c) return false;
  try {
    return c.btn(0, 0) || c.btn(1, 0);
  } catch {
    return false; // o macOS negou a leitura agora
  }
}

/** Vozes instaladas ("say -v ?"), português primeiro (mac.js 4.9.21). */
export function parseSayVoices(out: string): { name: string; lang: string }[] {
  const L = String(out || '')
    .split('\n')
    .map((l) => l.match(/^(.+?)\s{2,}([a-z]{2}[_-][A-Z]{2})\s/))
    .filter((m): m is RegExpMatchArray => !!m)
    .map((m) => ({ name: (m[1] as string).trim(), lang: (m[2] as string).replace('_', '-') }));
  return L.filter((v) => /^pt/i.test(v.lang)).concat(L.filter((v) => !/^pt/i.test(v.lang)));
}
export function voices(): Promise<{ name: string; lang: string }[]> {
  return new Promise((res) =>
    execFile('say', ['-v', '?'], { timeout: 6000 }, (e, out) =>
      res(e ? [] : parseSayVoices(String(out || ''))),
    ),
  );
}

/** Mesma forma do `module.exports` de mac.js, para o legado. */
export const MAC = {
  holdable,
  keysDown,
  mouseDown,
  voices,
  spotifyPlayUri,
  spotifyHide,
  say,
  sayStop,
  IS_MAC,
  osa,
  musicStart,
  musicStop,
  musicSend,
  spotifyBg,
  volGet,
  volSet,
  volStep,
  muteToggle,
  findApp,
  openApp,
  quitApp,
  emptyTrash,
  lock,
  power,
  whichClaude,
  claudeVisible,
  claudeHidden,
};
export type MacApi = typeof MAC;

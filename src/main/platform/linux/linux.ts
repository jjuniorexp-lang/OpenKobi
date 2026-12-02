/**
 * Linux (4.9.21, `linux.js`; ADR 015: convertido sem teste manual). Ferramentas que vêm na maioria das
 * distribuições: playerctl (música, MPRIS), pactl/amixer (volume), loginctl (bloquear) e um `.desktop` em
 * ~/.config/autostart. Se uma delas faltar, o recurso fica quieto (nada quebra), como no original.
 */
import { execFile as nodeExecFile, spawn as nodeSpawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { MacMusicState } from '../mac/mac';

export const IS_LINUX = process.platform === 'linux';

export interface LinuxDeps {
  execFile?: (
    cmd: string,
    args: string[],
    o: { timeout: number },
    cb: (e: Error | null, out: string) => void,
  ) => unknown;
  spawn?: typeof nodeSpawn;
  fs?: Pick<typeof fs, 'readFileSync' | 'writeFileSync' | 'mkdirSync' | 'rmSync'>;
  homedir?: () => string;
  env?: NodeJS.ProcessEnv;
  now?: () => number;
  setInterval?: (fn: () => void, ms: number) => unknown;
  clearInterval?: (h: unknown) => void;
}

/** Uma linha do `playerctl metadata --format ...` → estado da música (mesma forma do leitor do Mac). */
export function parsePlayerctl(r: string | null, now: number): MacMusicState {
  if (!r) return { ok: false };
  const [st, title, artist, album, art, len, pos, player] = r.split('||') as (string | undefined)[];
  if (!title || st === 'Stopped') return { ok: false };
  const us = (x: unknown): number => (Number(x) || 0) / 1e6;
  const app = player ? player.charAt(0).toUpperCase() + player.slice(1) : 'Música';
  return {
    ok: true,
    app,
    title,
    artist: artist as string,
    album: album as string,
    artMac: /^https?:/.test(art as string) ? (art as string) : null,
    status: st === 'Playing' ? 4 : 5,
    pos: us(pos),
    dur: us(len),
    upd: now,
    key: `${title}|${artist}`,
  };
}

/** `pactl get-sink-volume` (primeiro "NN%") e `amixer get Master` ("[NN%]"). */
export const pactlPercent = (r: string | null): number | null => {
  const m = r && r.match(/(\d+)%/);
  return m ? Number(m[1]) : null;
};
export const amixerPercent = (r: string | null): number | null => {
  const m = r && r.match(/\[(\d+)%\]/);
  return m ? Number(m[1]) : null;
};

/** Conteúdo do `.desktop` de autostart (`linux.js:143`). */
export const desktopEntry = (bin: string): string =>
  `[Desktop Entry]\nType=Application\nName=OpenKobi\nExec="${bin}" --hidden\nX-GNOME-Autostart-enabled=true\n`;

const MUSIC_FORMAT =
  '{{status}}||{{title}}||{{artist}}||{{album}}||{{mpris:artUrl}}||{{mpris:length}}||{{position}}||{{playerName}}';

export function createLinux(deps: LinuxDeps = {}) {
  const execFile =
    deps.execFile ??
    ((cmd, args, o, cb) => nodeExecFile(cmd, args, o, (e, out) => cb(e, String(out ?? ''))));
  const doSpawn = deps.spawn ?? nodeSpawn;
  const io = deps.fs ?? fs;
  const home = deps.homedir ?? os.homedir;
  const env = deps.env ?? process.env;
  const now = deps.now ?? Date.now;
  const every = deps.setInterval ?? ((fn, ms) => setInterval(fn, ms));
  const unevery = deps.clearInterval ?? ((h) => clearInterval(h as ReturnType<typeof setInterval>));

  /** Roda e devolve a saída aparada; `null` em erro (ferramenta ausente, saída != 0, tempo esgotado). */
  const run = (cmd: string, args: string[], timeout = 4000): Promise<string | null> =>
    new Promise((res) => {
      try {
        execFile(cmd, args, { timeout }, (e, out) => res(e ? null : String(out || '').trim()));
      } catch {
        res(null); // execFile lança se o comando não puder nem ser chamado
      }
    });

  let musicT: unknown = null;
  async function musicPoll(cb: (s: MacMusicState) => void): Promise<void> {
    cb(parsePlayerctl(await run('playerctl', ['metadata', '--format', MUSIC_FORMAT]), now()));
  }
  function musicStart(cb: (s: MacMusicState) => void): void {
    if (musicT) return;
    void musicPoll(cb);
    musicT = every(() => void musicPoll(cb), 1500);
  }
  function musicStop(): void {
    unevery(musicT);
    musicT = null;
  }
  function musicSend(cmd: unknown): void {
    const m = (
      {
        toggle: 'play-pause',
        play: 'play',
        pause: 'pause',
        next: 'next',
        prev: 'previous',
      } as Record<string, string>
    )[String(cmd).trim()];
    if (m) void run('playerctl', [m]);
  }

  async function volGet(): Promise<number> {
    const p = pactlPercent(await run('pactl', ['get-sink-volume', '@DEFAULT_SINK@']));
    if (p !== null) return p;
    return amixerPercent(await run('amixer', ['get', 'Master'])) ?? -1;
  }
  async function volSet(p: unknown): Promise<number> {
    const v = Math.max(0, Math.min(100, Math.round(Number(p) || 0)));
    if ((await run('pactl', ['set-sink-volume', '@DEFAULT_SINK@', v + '%'])) !== null) {
      if (v > 0) await run('pactl', ['set-sink-mute', '@DEFAULT_SINK@', '0']);
    } else await run('amixer', ['set', 'Master', v + '%', v > 0 ? 'unmute' : 'mute']);
    return volGet();
  }
  async function volStep(d: number): Promise<number> {
    const v = await volGet();
    return v >= 0 ? volSet(v + d) : -1;
  }
  async function muteToggle(): Promise<void> {
    if ((await run('pactl', ['set-sink-mute', '@DEFAULT_SINK@', 'toggle'])) === null)
      await run('amixer', ['set', 'Master', 'toggle']);
  }

  function machineId(): string {
    for (const f of ['/etc/machine-id', '/var/lib/dbus/machine-id']) {
      try {
        const s = String(io.readFileSync(f, 'utf8')).trim();
        if (s) return s;
      } catch {
        // arquivo ausente: tenta o próximo
      }
    }
    return '';
  }

  function lock(): void {
    try {
      doSpawn('loginctl', ['lock-session'], { detached: true, stdio: 'ignore' })
        .on('error', () => undefined) // sem loginctl: não bloqueia, como o original
        .unref();
    } catch {
      // spawn lançou (sem permissão): segue sem bloquear
    }
  }

  /**
   * Abrir com o OpenKobi ao ligar o PC: `.desktop` em ~/.config/autostart. `name` é o nome do arquivo
   * (`openkobi`; em dev, `openkobi-dev`, D9). AppImage: o caminho do próprio arquivo (`APPIMAGE`).
   */
  function setAutostart(on: boolean, exe: string, name = 'openkobi'): void {
    const dir = path.join(home(), '.config', 'autostart');
    const f = path.join(dir, name + '.desktop');
    try {
      if (!on) {
        io.rmSync(f, { force: true });
        return;
      }
      io.mkdirSync(dir, { recursive: true });
      io.writeFileSync(f, desktopEntry(env['APPIMAGE'] || exe));
    } catch {
      // pasta sem permissão: fica sem autostart, como o original
    }
  }

  return {
    IS_LINUX,
    musicStart,
    musicStop,
    musicSend,
    volGet,
    volSet,
    volStep,
    muteToggle,
    machineId,
    lock,
    setAutostart,
  };
}

export const LINUX = createLinux();
export type LinuxApi = ReturnType<typeof createLinux>;

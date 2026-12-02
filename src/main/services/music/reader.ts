/**
 * Leitor de música do Windows (conversão de music.js:1-185): um PowerShell escondido (`music.ps1`, controles de
 * mídia GSMTC) que fica aberto, imprime uma linha JSON a cada mudança e aceita comandos pela entrada padrão.
 * Se ele fechar ou travar (mudo há mais de 25 s), o Kobi abre outro sozinho. No Mac (`osascript`) e no Linux
 * (`playerctl`, 4.9.21) usa o leitor do próprio sistema: o `NATIVE` de music.js:39-41.
 */
import { spawn as nodeSpawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import fs from 'node:fs';
import { z } from 'zod';
import type { MusicNow } from '../../../shared/types/music';
import type { NativeApi } from '../../platform/types';

/** Uma linha do leitor: `{ok, app, title, ...}` ou o sinal de vida `{hb:1}`. Qualquer objeto JSON é aceito (como no original). */
export const ReaderLine = z
  .object({ hb: z.unknown().optional(), ok: z.unknown().optional(), key: z.string().optional() })
  .passthrough();
export type ReaderLine = z.infer<typeof ReaderLine> & Partial<MusicNow>;

/** Devolve o objeto da linha, ou `null` se não começa com `{` ou não é JSON de objeto. */
export function parseReaderLine(line: string): ReaderLine | null {
  if (!line.startsWith('{')) return null;
  try {
    const r = ReaderLine.safeParse(JSON.parse(line));
    return r.success ? (r.data as ReaderLine) : null;
  } catch {
    return null; // linha cortada ou ruído do PowerShell
  }
}

/** Estado compartilhado entre o leitor e o Spotify (o `now`, `artKey`, `artUrl` e `onChange` do original). */
export interface MusicState {
  now: MusicNow;
  artKey: string;
  artUrl: string | null;
  onChange: (n: MusicNow) => void;
}
export const newMusicState = (): MusicState => ({
  now: { ok: false },
  artKey: '',
  artUrl: null,
  onChange: () => {},
});

export interface ReaderDeps {
  state: MusicState;
  isConnected: () => boolean;
  /** Busca a capa no Spotify quando a faixa muda. */
  fetchArt: (j: ReaderLine) => void;
  /** Leitor do sistema (Mac ou Linux); `null` no Windows, que usa o `music.ps1`. */
  native: Pick<NativeApi, 'musicStart' | 'musicStop' | 'musicSend'> | null;
  /** Caminho de `music.ps1`. */
  scriptPath: string;
  pid: number;
  spawn?: typeof nodeSpawn;
  fs?: Pick<typeof fs, 'readFileSync'>;
  now?: () => number;
  setTimeout?: (fn: () => void, ms: number) => unknown;
  setInterval?: (fn: () => void, ms: number) => unknown;
  clearInterval?: (h: unknown) => void;
}

export function createReader(deps: ReaderDeps) {
  const { state } = deps;
  const io = deps.fs ?? fs;
  const doSpawn = deps.spawn ?? nodeSpawn;
  const clock = deps.now ?? Date.now;
  const later = deps.setTimeout ?? ((fn, ms) => setTimeout(fn, ms));
  const every = deps.setInterval ?? ((fn, ms) => setInterval(fn, ms));
  const unevery = deps.clearInterval ?? ((h) => clearInterval(h as ReturnType<typeof setInterval>));

  let proc: ChildProcessWithoutNullStreams | null = null;
  let wantRun = false;
  let lastBeat = 0;
  let restarts = 0;
  let watchT: unknown = null;

  const get = (): MusicNow => ({ ...state.now, connected: deps.isConnected() });

  function spawnReader(): void {
    if (proc || deps.native) return;
    let script: string;
    try {
      script = String(io.readFileSync(deps.scriptPath, 'utf8')).replace(
        '__PPID__',
        String(deps.pid),
      );
    } catch {
      return; // music.ps1 ausente: sem leitor
    }
    let p: ChildProcessWithoutNullStreams;
    try {
      p = doSpawn(
        'powershell.exe',
        [
          '-NoProfile',
          '-NonInteractive',
          '-ExecutionPolicy',
          'Bypass',
          '-EncodedCommand',
          Buffer.from(script, 'utf16le').toString('base64'),
        ],
        { windowsHide: true },
      ) as ChildProcessWithoutNullStreams;
    } catch {
      return; // PowerShell indisponível
    }
    proc = p;
    lastBeat = clock();
    let buf = '';
    p.stdout.setEncoding('utf8');
    p.stdout.on('data', (d: string) => {
      lastBeat = clock();
      buf += d;
      let i: number;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        const j = parseReaderLine(line);
        if (!j) continue;
        if (j['hb']) {
          restarts = 0;
          continue; // só o "estou vivo" do leitor
        }
        if (j.ok && j.key !== state.artKey) {
          state.artKey = j.key as string;
          state.artUrl = null;
          deps.fetchArt(j);
        }
        state.now = {
          ...j,
          art: j.ok ? state.artUrl : null,
          connected: deps.isConnected(),
        } as MusicNow;
        state.onChange(state.now);
      }
    });
    p.on('error', () => {
      // o 'exit' cuida do reinício
    });
    p.stdin.on('error', () => {
      // o leitor fechou no meio de um comando
    });
    p.on('exit', () => {
      if (proc === p) proc = null;
      if (wantRun)
        later(
          () => {
            if (wantRun && !proc) spawnReader();
          },
          Math.min(30000, 1500 * ++restarts),
        );
    });
  }

  function start(cb?: (n: MusicNow) => void): void {
    state.onChange = cb || state.onChange;
    if (deps.native) {
      deps.native.musicStart((j) => {
        if (j.ok && j.key !== state.artKey) {
          state.artKey = j.key as string;
          state.artUrl = j.artMac || null;
        }
        state.now = {
          ...j,
          art: j.ok ? state.artUrl : null,
          connected: deps.isConnected(),
        } as MusicNow;
        state.onChange(state.now);
      });
      return;
    }
    wantRun = true;
    // vigia: leitor mudo há mais de 25 s = travou (ele manda um sinal a cada ~5 s) → fecha, e o 'exit' abre outro
    if (!watchT)
      watchT = every(() => {
        if (wantRun && proc && clock() - lastBeat > 25000) {
          try {
            proc.kill();
          } catch {
            // já tinha saído
          }
        } else if (wantRun && !proc) spawnReader();
      }, 10000);
    spawnReader();
  }

  function stop(): void {
    if (deps.native) {
      deps.native.musicStop();
      return;
    }
    wantRun = false;
    if (watchT) unevery(watchT);
    watchT = null;
    if (proc) {
      try {
        proc.stdin.end();
        proc.kill();
      } catch {
        // já tinha saído
      }
      proc = null;
    }
  }

  function send(cmd: string): void {
    if (deps.native) {
      deps.native.musicSend(cmd);
      return;
    }
    if (!proc && wantRun) spawnReader(); // o leitor tinha fechado: abre de novo e o comando entra na fila dele
    try {
      if (proc && proc.stdin.writable) proc.stdin.write(cmd + '\n');
    } catch {
      // o leitor fechou no meio da escrita
    }
  }

  return { start, stop, send, get, running: (): boolean => !!proc };
}
export type Reader = ReturnType<typeof createReader>;

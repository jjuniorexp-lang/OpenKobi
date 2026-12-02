/**
 * Volume do Windows (0–100) por um PowerShell que fica aberto e fala com o Core Audio
 * (conversão da parte Windows de volume.js). O processo é lançado na primeira chamada.
 */
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { VOLUME_SCRIPT } from './volume-script';

export interface WinVolume {
  get(): Promise<number>;
  set(p: unknown): Promise<number>;
  /** Volume de um app só no mixer do Windows. `set = -1` só lê; devolve -1 se o app não tem som aberto. */
  app(name: string, set?: number): Promise<number>;
  readonly last: number;
  warm(): void;
  stop(): void;
}

export type SpawnFn = (
  cmd: string,
  args: string[],
  opts: { windowsHide: boolean },
) => ChildProcessWithoutNullStreams;

type Waiter = ((n: number) => void) & { app?: boolean };

export function createWinVolume(spawnFn: SpawnFn = spawn as SpawnFn): WinVolume {
  let proc: ChildProcessWithoutNullStreams | null = null;
  let buf = '';
  const waiters: Waiter[] = [];
  let ready: Promise<boolean> | null = null;
  let last = -1;

  function start(): Promise<boolean> | null {
    if (proc) return ready;
    const p = spawnFn(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy',
        'Bypass',
        '-EncodedCommand',
        Buffer.from(VOLUME_SCRIPT, 'utf16le').toString('base64'),
      ],
      { windowsHide: true },
    );
    proc = p;
    ready = new Promise((res) => {
      p.stdout.on('data', (d: Buffer | string) => {
        buf += d.toString();
        let i: number;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i).trim();
          buf = buf.slice(i + 1);
          if (line === 'ready') {
            res(true);
            continue;
          }
          const n = Number(line);
          const w = waiters.shift();
          if (Number.isFinite(n) && n >= 0 && !(w && w.app)) last = n;
          if (w) w(Number.isFinite(n) ? n : -1);
        }
      });
    });
    p.on('exit', () => {
      proc = null;
      waiters.splice(0).forEach((w) => w(-1));
    });
    p.on('error', () => {
      proc = null;
    });
    return ready;
  }

  async function cmd(line: string): Promise<number> {
    await start();
    if (!proc) return -1;
    const p = proc;
    return new Promise((res) => {
      const w: Waiter = res;
      w.app = line.startsWith('app ');
      waiters.push(w);
      try {
        p.stdin.write(line + '\n');
      } catch {
        waiters.pop();
        res(-1);
      }
    });
  }

  return {
    get: () => cmd('get'),
    set: (p) => cmd('set ' + Math.round(Number(p) || 0)),
    app: (name, set = -1) =>
      cmd('app ' + String(name).replace(/[^\w.-]/g, '') + ' ' + Math.round(set)),
    get last() {
      return last;
    },
    warm: () => void start(),
    stop: () => {
      try {
        proc?.kill();
      } catch {
        // já tinha encerrado
      }
      proc = null;
    },
  };
}

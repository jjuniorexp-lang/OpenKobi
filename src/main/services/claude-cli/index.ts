/**
 * Delegar ao Claude Code (conversão de main.js `hasClaude` e `runClaude`): grava o pedido num arquivo temporário
 * e roda `claude` em segundo plano (avisa no entalho ao terminar) ou numa janela do terminal (Windows) / do
 * Terminal (Mac, via `platform/mac`).
 */
import {
  execFileSync as nodeExecFileSync,
  spawn as nodeSpawn,
  type ChildProcess,
} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// eslint-disable-next-line no-control-regex
const ANSI = /[[0-9;]*m/g; // cores do terminal na saída do claude

export interface ClaudeCliDeps {
  isMac: boolean;
  /** 4.9.21 (ADR 015): no Linux acha o `claude` pelo shell de login e roda sempre em segundo plano. */
  isLinux?: boolean;
  mac: {
    whichClaude: () => string;
    claudeVisible: (file: string, dir: string) => unknown;
    claudeHidden: (file: string, dir: string) => ChildProcess;
  };
  settings: () => { claudeDir?: string; claudeVisible?: boolean };
  /** `notch({ reply })`. */
  notch: (m: { reply: string }) => void;
  execFileSync?: typeof nodeExecFileSync;
  spawn?: typeof nodeSpawn;
  fs?: Pick<typeof fs, 'writeFileSync' | 'existsSync' | 'unlinkSync'>;
  tmpdir?: () => string;
  homedir?: () => string;
  now?: () => number;
  setTimeout?: (fn: () => void, ms: number) => unknown;
  clearTimeout?: (h: unknown) => void;
}

export function createClaudeCli(d: ClaudeCliDeps) {
  const io = d.fs ?? fs;
  const exec = d.execFileSync ?? nodeExecFileSync;
  const doSpawn = d.spawn ?? nodeSpawn;
  const tmp = d.tmpdir ?? os.tmpdir;
  const home = d.homedir ?? os.homedir;
  const now = d.now ?? Date.now;
  const later = d.setTimeout ?? ((fn, ms) => setTimeout(fn, ms));
  const unlater = d.clearTimeout ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>));

  let claudeBin: string | null = null; // null = não verificado

  /** O `claude` está instalado? (lembra por 60 s, depois verifica de novo, caso instale). */
  function hasClaude(): string {
    if (claudeBin !== null) return claudeBin;
    try {
      if (d.isMac) claudeBin = d.mac.whichClaude();
      else if (d.isLinux)
        claudeBin = exec('/bin/sh', ['-lc', 'command -v claude'], {
          encoding: 'utf8',
          timeout: 5000,
        }).trim();
      else {
        const out = exec('where.exe', ['claude'], {
          windowsHide: true,
          encoding: 'utf8',
          timeout: 4000,
        });
        claudeBin = out.split(/\r?\n/).find(Boolean) || '';
      }
    } catch {
      claudeBin = ''; // where.exe sai com erro quando não acha
    }
    later(() => {
      if (!claudeBin) claudeBin = null;
    }, 60e3);
    return claudeBin;
  }

  function runClaude(text0: unknown): {
    ok: boolean;
    missing?: boolean;
    dir?: string;
    hidden?: boolean;
  } {
    const text = String(text0 || '').trim();
    if (!text) return { ok: false };
    if (!hasClaude()) return { ok: false, missing: true };
    const file = path.join(tmp(), `kobi-claude-${now()}.txt`);
    io.writeFileSync(file, text, 'utf8');
    const s = d.settings();
    const dir = s.claudeDir && io.existsSync(s.claudeDir) ? s.claudeDir : home();
    const lit = file.replace(/'/g, "''");
    if (d.isMac && s.claudeVisible) {
      d.mac.claudeVisible(file, dir);
      return { ok: true, dir };
    }
    // Linux: sempre em segundo plano. O original zera `state.settings.claudeVisible` direto (main.js:4241,
    // sem apply); aqui vale só para esta chamada (o estado muda só pelo store; BUGS.md #40)
    const visible = !!s.claudeVisible && !d.isLinux;
    if (!visible) {
      // em segundo plano, sem janela; avisa no entalho quando terminar
      const ps = d.isMac
        ? d.mac.claudeHidden(file, dir)
        : d.isLinux
          ? doSpawn(
              '/bin/sh',
              [
                '-lc',
                `claude -p "$(cat '${file.replace(/'/g, "'\\''")}')" --permission-mode acceptEdits`,
              ],
              { cwd: dir },
            )
          : doSpawn(
              'powershell.exe',
              [
                '-NoProfile',
                '-NonInteractive',
                '-ExecutionPolicy',
                'Bypass',
                '-Command',
                `[Console]::OutputEncoding=[Text.Encoding]::UTF8; & claude -p (Get-Content -Raw -Encoding UTF8 -LiteralPath '${lit}') --permission-mode acceptEdits`,
              ],
              { cwd: dir, windowsHide: true },
            );
      let out = '';
      ps.stdout?.on('data', (b: Buffer) => {
        out += b.toString('utf8');
      });
      ps.stderr?.on('data', (b: Buffer) => {
        out += b.toString('utf8');
      });
      const kill = later(() => {
        try {
          ps.kill();
        } catch {
          // já terminou
        }
      }, 10 * 60e3);
      ps.on('exit', (code) => {
        unlater(kill);
        try {
          io.unlinkSync(file);
        } catch {
          // o arquivo temporário já foi apagado
        }
        const msg = out.trim().replace(ANSI, '').slice(-600);
        d.notch({
          reply:
            code === 0
              ? '✅ Claude Code terminou: ' + (msg || 'feito!')
              : '⚠️ O Claude Code não conseguiu: ' + (msg || 'erro desconhecido'),
        });
      });
      return { ok: true, dir, hidden: true };
    }
    const cmd = `& claude (Get-Content -Raw -Encoding UTF8 -LiteralPath '${lit}')`;
    try {
      doSpawn(
        'wt.exe',
        ['-d', dir, 'powershell.exe', '-NoExit', '-ExecutionPolicy', 'Bypass', '-Command', cmd],
        { detached: true, stdio: 'ignore' },
      ).unref();
    } catch {
      doSpawn(
        'cmd.exe',
        [
          '/c',
          'start',
          '""',
          'powershell.exe',
          '-NoExit',
          '-ExecutionPolicy',
          'Bypass',
          '-Command',
          cmd,
        ],
        { cwd: dir, detached: true, stdio: 'ignore', windowsHide: false },
      ).unref();
    }
    return { ok: true, dir };
  }

  return { hasClaude, runClaude };
}
export type ClaudeCli = ReturnType<typeof createClaudeCli>;

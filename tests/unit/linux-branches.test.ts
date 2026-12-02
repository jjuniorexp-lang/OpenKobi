import { describe, expect, test } from 'vitest';
import { createClaudeCli } from '../../src/main/services/claude-cli';
import { systemTools } from '../../src/main/services/features/system';
import { createPcscan, realDeps } from '../../src/main/services/pcscan';

/** Ramos de Linux da 4.9.21 fora do linux.js (ADR 015: sem teste manual; aqui, o comportamento). */

function sysEnv(approve: boolean) {
  const log: unknown[][] = [];
  const timers: (() => void)[] = [];
  const child = { on: () => child, unref: () => log.push(['unref']) };
  const x = {
    platform: 'linux',
    isMac: false,
    C: () => ({ confirmAction: async () => approve }),
    st: { macPowerT: null as unknown },
    setTimeout: (fn: () => void, ms: number) => (
      log.push(['timer', ms]),
      timers.push(fn),
      timers.length
    ),
    clearTimeout: (h: unknown) => log.push(['clear', h]),
    spawn: (cmd: string, args: string[], o: unknown) => (log.push(['spawn', cmd, args, o]), child),
    execFile: (cmd: string, args: string[], _o: unknown, cb: (e: Error | null) => void) => {
      log.push(['execFile', cmd, args]);
      cb(cmd === 'pkill' && args[1] === 'nada' ? new Error('1') : null);
    },
  };
  return { x: x as never, log, timers };
}
const call = (name: string, a: Record<string, unknown>, x: never) =>
  (systemTools[name] as (a: Record<string, unknown>, x: never) => Promise<unknown>)(a, x);

describe('Linux na 4.9.21 (T18.5)', () => {
  test('energia: systemctl num timer do Kobi; cancelar; confirmação real (T16.6)', async () => {
    const s = sysEnv(true);
    expect(await call('energia', { acao: 'desligar', minutos: 2 }, s.x)).toBe(
      'Desligando o PC em 2 minutos.',
    );
    expect(s.log).toContainEqual(['timer', 120000]);
    s.timers[0]?.();
    expect(s.log).toContainEqual([
      'spawn',
      'systemctl',
      ['poweroff'],
      { detached: true, stdio: 'ignore' },
    ]);
    expect(await call('energia', { acao: 'reiniciar' }, s.x)).toBe(
      'Reiniciando o PC em instantes.',
    );
    expect(await call('energia', { acao: 'dormir' }, s.x)).toBe('Suspendendo o PC em instantes.');
    expect(await call('energia', { acao: 'cancelar' }, s.x)).toBe('Desligamento cancelado.');
    const no = sysEnv(false);
    expect(await call('energia', { acao: 'desligar' }, no.x)).toBe('Ação cancelada pelo usuário.');
    expect(no.timers).toHaveLength(0);
  });

  test('fechar app com pkill e esvaziar a lixeira com gio', async () => {
    const s = sysEnv(true);
    expect(await call('fechar_app', { app: 'Firefox' }, s.x)).toBe('Fechei o firefox.');
    expect(await call('fechar_app', { app: 'nada' }, s.x)).toBe('Não encontrei "nada" aberto.');
    expect(await call('esvaziar_lixeira', {}, s.x)).toBe('Lixeira esvaziada 🗑️');
    expect(s.log).toContainEqual(['execFile', 'pkill', ['-x', 'firefox']]);
    expect(s.log).toContainEqual(['execFile', 'gio', ['trash', '--empty']]);
  });

  test('pcscan: Linux segue o caminho do Mac e fecha app com pkill (4.9.22: confere com pgrep)', async () => {
    const log: unknown[][] = [];
    const pc = createPcscan({
      ...realDeps(),
      isMac: false,
      isWin: false,
      run: async (cmd: string, args: string[]) => (log.push([cmd, args]), ''),
      sleep: async () => undefined,
    });
    expect(await pc.closeApp('code; rm')).toEqual({ ok: true });
    expect(log).toEqual([
      ['pkill', ['-x', 'code rm']],
      ['pgrep', ['-x', 'code; rm']],
    ]);
  });

  test('Claude: acha pelo shell de login e roda sempre em segundo plano', () => {
    const spawned: unknown[][] = [];
    const proc = { stdout: { on() {} }, stderr: { on() {} }, on() {}, kill() {} };
    const cli = createClaudeCli({
      isMac: false,
      isLinux: true,
      mac: {} as never,
      settings: () => ({ claudeVisible: true }),
      notch: () => {},
      execFileSync: ((cmd: string, args: string[]) =>
        cmd === '/bin/sh' && args[1] === 'command -v claude' ? '/usr/bin/claude\n' : '') as never,
      spawn: ((cmd: string, args: string[]) => (spawned.push([cmd, args[0]]), proc)) as never,
      fs: { writeFileSync() {}, existsSync: () => false, unlinkSync() {} } as never,
      tmpdir: () => '/tmp',
      homedir: () => '/home/k',
      now: () => 7,
      setTimeout: () => 1,
      clearTimeout: () => {},
    });
    expect(cli.runClaude('arruma o bug')).toMatchObject({ ok: true, hidden: true });
    expect(spawned).toEqual([['/bin/sh', '-lc']]);
  });
});

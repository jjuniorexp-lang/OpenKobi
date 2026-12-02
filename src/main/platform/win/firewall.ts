/**
 * Firewall do Windows para o celular (main.js `phone:firewall` e `phone:fwcheck`).
 * T16.5 (S5): abre TCP 8766-8767 apenas para o perfil privado e sub-rede local,
 * e remove a regra ao desligar o celular. NUNCA é chamado por testes com `execFile` real.
 */
import { execFile as nodeExecFile } from 'node:child_process';

export const RULE_NAME = 'OpenKobi - celular';
export const RULE_ARGS = `advfirewall firewall add rule name="${RULE_NAME}" dir=in action=allow protocol=TCP localport=8766-8767 profile=private remoteip=localsubnet`;

type ExecFile = (
  file: string,
  args: string[],
  opts: { windowsHide: boolean },
  cb: (err: Error | null, stdout?: string) => void,
) => unknown;

export interface FirewallDeps {
  platform: string;
  execFile?: ExecFile;
}

export function createFirewall(deps: FirewallDeps) {
  const exec = deps.execFile ?? (nodeExecFile as unknown as ExecFile);
  return {
    /** Pede ao Windows (com UAC) para criar a regra. `true` se o `netsh` terminou sem erro. */
    open: (): Promise<boolean> =>
      new Promise((res) => {
        if (deps.platform !== 'win32') return res(true);
        const ps = `$p = Start-Process netsh -ArgumentList '${RULE_ARGS.replace(/'/g, "''")}' -Verb RunAs -WindowStyle Hidden -Wait -PassThru; exit $p.ExitCode`;
        exec('powershell.exe', ['-NoProfile', '-Command', ps], { windowsHide: true }, (err) =>
          res(!err),
        );
      }),
    /** Remove a regra do firewall ao desligar o celular (S5). */
    close: (): Promise<boolean> =>
      new Promise((res) => {
        if (deps.platform !== 'win32') return res(true);
        exec(
          'netsh',
          ['advfirewall', 'firewall', 'delete', 'rule', `name=${RULE_NAME}`],
          { windowsHide: true },
          (err) => res(!err),
        );
      }),
    /** A regra já existe e cobre a porta 8766? */
    check: (): Promise<boolean> =>
      new Promise((res) => {
        if (deps.platform !== 'win32') return res(true);
        exec(
          'netsh',
          ['advfirewall', 'firewall', 'show', 'rule', `name=${RULE_NAME}`],
          { windowsHide: true },
          (err, out) => res(!err && /8766/.test(String(out))),
        );
      }),
  };
}
export type Firewall = ReturnType<typeof createFirewall>;

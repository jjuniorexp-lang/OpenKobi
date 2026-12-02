/**
 * Identificador cru do computador, por plataforma (license.js:122-157; Linux: 4.9.21 `linux.js:106-116`).
 * Nunca sai do PC: só o hash vai ao servidor.
 */
import { execSync } from 'node:child_process';
import fs from 'node:fs';

export interface MachineIdDeps {
  platform: string;
  exec?: (cmd: string) => string;
  readFile?: (file: string) => string;
  /** 4.9.22: tempo do `reg`/`ioreg` (5 s; o `deviceId` tenta de novo com 15 s). */
  timeoutMs?: number;
}

export function readMachineId({ platform, exec, readFile, timeoutMs = 5000 }: MachineIdDeps): string {
  const run =
    exec ??
    ((cmd: string) => execSync(cmd, { encoding: 'utf8', windowsHide: true, timeout: timeoutMs }));
  const read = readFile ?? ((f: string) => fs.readFileSync(f, 'utf8'));
  let raw = '';
  try {
    if (platform === 'win32')
      raw =
        (/MachineGuid\s+REG_SZ\s+(\S+)/.exec(
          run('reg query "HKLM\\SOFTWARE\\Microsoft\\Cryptography" /v MachineGuid'),
        ) || [])[1] || '';
    else if (platform === 'darwin')
      raw =
        (/"IOPlatformUUID" = "([^"]+)"/.exec(run('ioreg -rd1 -c IOPlatformExpertDevice')) ||
          [])[1] || '';
    else
      for (const f of ['/etc/machine-id', '/var/lib/dbus/machine-id']) {
        try {
          raw = read(f).trim();
        } catch {
          raw = ''; // arquivo ausente: tenta o próximo
        }
        if (raw) break;
      }
  } catch {
    // sem registro/ioreg/arquivo: o chamador cai no id derivado do hostname
  }
  return raw;
}

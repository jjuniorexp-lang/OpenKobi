/**
 * Uso do PC (conversão de main.js `cpuSnap`, `sysInfo` e o estado `lastCpu`): CPU em % entre duas leituras,
 * memória, espaço livre em C: e tempo ligado. O estado da CPU (`cpu`) é compartilhado com os widgets, que
 * também o leem e atualizam (por isso é um objeto exposto, como as variáveis do módulo no original).
 */
import fs from 'node:fs';
import os from 'node:os';

export interface SysInfoDeps {
  os?: Pick<typeof os, 'cpus' | 'uptime' | 'freemem' | 'totalmem'>;
  statfs?: (p: string) => Promise<{ bavail: number; bsize: number }>;
}

export interface CpuState {
  last: { idle: number; total: number };
  val: number;
  at: number;
}

export function createSysInfo(d: SysInfoDeps = {}) {
  const sys = d.os ?? os;
  const statfs = d.statfs ?? ((p: string) => fs.promises.statfs(p));

  function cpuSnap(): { idle: number; total: number } {
    let idle = 0,
      total = 0;
    for (const c of sys.cpus()) {
      for (const k in c.times) total += c.times[k as keyof typeof c.times];
      idle += c.times.idle;
    }
    return { idle, total };
  }
  const cpu: CpuState = { last: cpuSnap(), val: 0, at: 0 };

  async function sysInfo() {
    const s2 = cpuSnap();
    const di = s2.idle - cpu.last.idle,
      dt = s2.total - cpu.last.total;
    if (dt > 0) cpu.val = Math.max(0, 1 - di / dt);
    cpu.last = s2;
    let diskFree: number | string = '?';
    try {
      const st = await statfs('C:\\');
      diskFree = Math.round((st.bavail * st.bsize) / 1073741824);
    } catch {
      // sem C: (Mac/Linux): fica "?"
    }
    const up = sys.uptime();
    const h = Math.floor(up / 3600),
      m = Math.floor((up % 3600) / 60);
    return {
      cpu: Math.round(cpu.val * 100),
      mem: Math.round((1 - sys.freemem() / sys.totalmem()) * 100),
      memUsed: ((sys.totalmem() - sys.freemem()) / 1073741824).toFixed(1),
      memTotal: Math.round(sys.totalmem() / 1073741824),
      diskFree,
      uptime: h >= 24 ? `${Math.floor(h / 24)}d ${h % 24}h` : `${h}h ${m}min`,
    };
  }

  return { cpuSnap, sysInfo, cpu };
}
export type SysInfoService = ReturnType<typeof createSysInfo>;

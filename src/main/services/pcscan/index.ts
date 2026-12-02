/**
 * Verificação do PC (conversão de pcscan.js): o que está pesando (processos, memória, CPU), programas
 * que abrem com o sistema, arquivos temporários, lixeira e disco, e a limpeza dos temporários.
 * Windows por PowerShell; Mac por `ps` (D4, sem teste manual).
 */
import { execFile, spawn as nodeSpawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fmtBytes } from '../../../shared/util/text';

/** Processos do sistema: nunca oferecer "fechar". */
export const SYSTEM =
  /^(system|registry|idle|smss|csrss|wininit|winlogon|services|lsass|lsaiso|svchost|fontdrvhost|dwm|explorer|memory compression|msmpeng|nissrv|securityhealthservice|audiodg|sihost|ctfmon|runtimebroker|searchhost|searchindexer|startmenuexperiencehost|shellexperiencehost|textinputhost|conhost|dllhost|taskhostw|spoolsv|wmiprvse|wudfhost|smartscreen|applicationframehost|lockapp|unsecapp|powershell|kobi|electron|kernel_task|launchd|windowserver|wlanext|igfx\w*|nvcontainer|nvdisplay\.container|amdrsserv|atiesrxx|atieclxx|rtkaudu\w*|dashost|sgrmbroker|vmmem\w*|mpdefendercoreservice|msedgewebview2|widgets|phoneexperiencehost|crossdeviceservice|useroobebroker)$/i;

const NICE: Record<string, string> = {
  chrome: 'Google Chrome',
  msedge: 'Microsoft Edge',
  firefox: 'Firefox',
  opera: 'Opera',
  brave: 'Brave',
  discord: 'Discord',
  spotify: 'Spotify',
  steam: 'Steam',
  steamwebhelper: 'Steam',
  teams: 'Microsoft Teams',
  'ms-teams': 'Microsoft Teams',
  code: 'VS Code',
  whatsapp: 'WhatsApp',
  'whatsapp.root': 'WhatsApp',
  onedrive: 'OneDrive',
  epicgameslauncher: 'Epic Games',
  obs64: 'OBS',
  winword: 'Word',
  excel: 'Excel',
  powerpnt: 'PowerPoint',
  outlook: 'Outlook',
  photoshop: 'Photoshop',
  claude: 'Claude',
  slack: 'Slack',
  zoom: 'Zoom',
  telegram: 'Telegram',
};
export const nice = (n: string): string =>
  NICE[n.toLowerCase()] || n.replace(/\.exe$/i, '').replace(/^\w/, (x) => x.toUpperCase());

/** Só mexe em temporários com mais de 7 dias (como a Limpeza de Disco do Windows). */
export const OLD = 7 * 864e5;

export interface ProcRow {
  Name?: string;
  PercentProcessorTime?: number;
  WorkingSetPrivate?: number;
}

export interface Snapshot {
  /** O PowerShell devolve um objeto (não um array) quando há um só item. */
  p: ProcRow | ProcRow[];
  s: { Name?: string }[] | { Name?: string };
  up: number;
  cpu: number | null;
  rb: number;
  cores: number;
}

export interface Issue {
  sev: 'bad' | 'warn';
  icon: string;
  title: string;
  text: string;
  action: { kind: string; name?: string; label?: string } | null;
}

export interface PcDeps {
  isMac: boolean;
  /** 4.9.21: o Linux usa o caminho do Mac (ps, /); padrão: Windows se não for Mac e o processo for win32. */
  isWin?: boolean;
  fs: Pick<typeof fs, 'readdirSync' | 'statSync' | 'rmSync' | 'rmdirSync' | 'statfsSync'>;
  os: Pick<typeof os, 'tmpdir' | 'homedir' | 'totalmem' | 'freemem' | 'cpus' | 'uptime'>;
  env: Record<string, string | undefined>;
  /** Roda um comando e devolve a saída (texto vazio se falhar). */
  run: (cmd: string, args: string[], ms?: number) => Promise<string>;
  spawn: typeof nodeSpawn;
  /** Espera entre as conferências do `closeApp` (500 ms). */
  sleep?: (ms: number) => Promise<void>;
  now: () => number;
  random: () => number;
}

const defaultRun =
  (): PcDeps['run'] =>
  (cmd, args, ms = 25000) =>
    new Promise((res) =>
      execFile(cmd, args, { windowsHide: true, timeout: ms, maxBuffer: 16e6 }, (_e, out) =>
        res(String(out || '')),
      ),
    );

export const realDeps = (): PcDeps => ({
  isMac: process.platform === 'darwin',
  fs,
  os,
  env: process.env,
  run: defaultRun(),
  spawn: nodeSpawn,
  now: Date.now,
  random: Math.random,
});

export function createPcscan(deps: PcDeps = realDeps()) {
  const { isMac } = deps;
  const isWin = deps.isWin ?? (!isMac && process.platform === 'win32');
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const ps = (script: string, ms?: number): Promise<string> =>
    deps.run(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
      ms,
    );

  function tempDirs(): string[] {
    const L = [deps.os.tmpdir()];
    if (isWin) {
      L.push(path.join(deps.env['SystemRoot'] || 'C:\\Windows', 'Temp'));
      const la = deps.env['LOCALAPPDATA'];
      if (la) {
        L.push(path.join(la, 'CrashDumps'));
        L.push(path.join(la, 'D3DSCache'));
        L.push(path.join(la, 'Microsoft', 'Windows', 'INetCache', 'IE'));
      }
    } else {
      L.push(path.join(deps.os.homedir(), 'Library', 'Caches', 'com.apple.Safari', 'fsCachedData'));
    }
    return [...new Set(L)].filter((d) => {
      try {
        return deps.fs.statSync(d).isDirectory();
      } catch {
        return false;
      }
    });
  }

  /** 4.9.25: nunca entra em pasta de projeto (`.git`/`package.json`), nas do Claude nem no código do Kobi. */
  function isProtected(p: string, name: string): boolean {
    if (/^(claude|kobi-merge|\.git|node_modules)$/i.test(name)) return true;
    return ['.git', 'package.json'].some((f) => {
      try {
        deps.fs.statSync(path.join(p, f));
        return true;
      } catch (e) {
        return (e as NodeJS.ErrnoException)?.code !== 'ENOENT'; // sem permissão para olhar: não mexe
      }
    });
  }

  /** Percorre as pastas temporárias (sem seguir atalhos); até 150 mil arquivos e 10 níveis. */
  function walk(
    dir: string,
    onFile: (p: string, st: fs.Stats) => void,
    budget = { n: 0, max: 150000 },
    depth = 0,
  ): void {
    if (depth > 10 || budget.n > budget.max) return;
    let ents: fs.Dirent[];
    try {
      ents = deps.fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of ents) {
      if (budget.n > budget.max) return;
      const p = path.join(dir, e.name);
      if (e.isSymbolicLink()) continue;
      if (e.isDirectory()) {
        if (!isProtected(p, e.name)) walk(p, onFile, budget, depth + 1);
      } else if (e.isFile()) {
        budget.n++;
        let st: fs.Stats;
        try {
          st = deps.fs.statSync(p);
        } catch {
          continue;
        }
        onFile(p, st);
      }
    }
  }

  function tempInfo(sampleMax = 60) {
    let bytes = 0;
    let files = 0;
    const sample: string[] = [];
    const now = deps.now();
    for (const d of tempDirs())
      walk(d, (p, st) => {
        if (now - st.mtimeMs < OLD) return;
        bytes += st.size;
        files++;
        if (sample.length < sampleMax && deps.random() < 0.3) sample.push(path.basename(p));
      });
    return { bytes, files, sample };
  }

  /** Nomes de arquivos para a animação (rápido). */
  function sample(): string[] {
    const out: string[] = [];
    for (const d of tempDirs()) {
      let ents: string[];
      try {
        ents = deps.fs.readdirSync(d);
      } catch {
        continue;
      }
      out.push(...ents.slice(0, 40));
      if (out.length > 80) break;
    }
    return out.sort(() => deps.random() - 0.5).slice(0, 60);
  }

  async function winSnapshot(): Promise<Snapshot | null> {
    // CPU de cada programa: mede o tempo de processador em 1 segundo (rápido, sem os contadores lentos do Windows)
    const out = await ps(
      `$ErrorActionPreference='SilentlyContinue'
$a = @{}; Get-Process | ForEach-Object { $a[$_.Id] = $_.CPU }
Start-Sleep -Milliseconds 1000
$p = Get-Process | ForEach-Object { $c = 0; if ($a.ContainsKey($_.Id) -and $_.CPU -ne $null) { $c = ($_.CPU - $a[$_.Id]) * 100 }; [pscustomobject]@{ Name = $_.ProcessName; PercentProcessorTime = [math]::Round($c, 1); WorkingSetPrivate = $_.WorkingSet64 } }
$s = Get-CimInstance Win32_StartupCommand | Select-Object Name,Command
$o = Get-CimInstance Win32_OperatingSystem
$cpu = (Get-CimInstance Win32_Processor | Measure-Object LoadPercentage -Average).Average
$rb = 0; try { $sh = New-Object -ComObject Shell.Application; foreach ($i in $sh.Namespace(10).Items()) { $rb += [double]$i.Size } } catch {}
[pscustomobject]@{ p = $p; s = $s; up = ((Get-Date) - $o.LastBootUpTime).TotalHours; cpu = $cpu; rb = $rb; cores = [Environment]::ProcessorCount } | ConvertTo-Json -Depth 3 -Compress`,
      40000,
    );
    try {
      return JSON.parse(out.trim()) as Snapshot;
    } catch {
      return null;
    }
  }

  async function macSnapshot(): Promise<Snapshot> {
    const out = await deps.run('ps', ['-Ao', 'comm=,%cpu=,rss=']);
    const p = out
      .split('\n')
      .map((l) => l.trim().match(/^(.*?)\s+([\d.]+)\s+(\d+)$/))
      .filter((m): m is RegExpMatchArray => !!m)
      .map((m) => ({
        Name: path.basename(m[1] as string),
        PercentProcessorTime: Number(m[2]),
        WorkingSetPrivate: Number(m[3]) * 1024,
      }));
    return { p, s: [], up: deps.os.uptime() / 3600, cpu: null, rb: 0, cores: 1 };
  }

  /** Reduz o resultado do snapshot (já lido) às notas e problemas. Separado para testar sem PowerShell. */
  function analyze(
    snap: Snapshot | null,
    temp: { bytes: number; files: number; sample: string[] },
    t0: number,
  ) {
    const memTotal = deps.os.totalmem();
    const memFree = deps.os.freemem();
    const memPct = Math.round((1 - memFree / memTotal) * 100);
    let disk: { free: number; total: number } | null = null;
    try {
      const st = deps.fs.statfsSync(!isWin ? '/' : (deps.env['SystemDrive'] || 'C:') + '\\');
      disk = { free: st.bavail * st.bsize, total: st.blocks * st.bsize };
    } catch {
      // sem informação de disco (volume indisponível)
    }
    const cores = (snap && snap.cores) || deps.os.cpus().length || 1;
    // junta "chrome", "chrome#1", "chrome#2"… num app só
    const by: Record<
      string,
      { name: string; label: string; mem: number; cpu: number; count: number }
    > = {};
    for (const x of ([] as ProcRow[]).concat((snap && snap.p) || [])) {
      const n = String(x.Name || '').replace(/#\d+$/, '');
      if (!n) continue;
      const k = n.toLowerCase();
      const g = by[k] || (by[k] = { name: n, label: nice(n), mem: 0, cpu: 0, count: 0 });
      g.mem += Number(x.WorkingSetPrivate) || 0;
      g.cpu += (Number(x.PercentProcessorTime) || 0) / (!isWin ? 1 : cores);
      g.count++;
    }
    const all = Object.values(by).map((g) => ({
      ...g,
      cpu: Math.round(g.cpu),
      closable: !SYSTEM.test(g.name),
    }));
    const heavy = all
      .filter((g) => g.closable)
      .sort((a, b) => b.mem - a.mem)
      .slice(0, 6);
    const hot = all
      .filter((g) => g.closable && g.cpu >= 15)
      .sort((a, b) => b.cpu - a.cpu)
      .slice(0, 3);
    const startup = ([] as { Name?: string }[])
      .concat((snap && snap.s) || [])
      .map((x) => x && x.Name)
      .filter((n): n is string => !!n && !/^desktop\.ini$/i.test(n));
    const cpu = snap && snap.cpu != null ? Math.round(snap.cpu) : null;
    const up = snap ? Math.round(snap.up) : Math.round(deps.os.uptime() / 3600);
    const rb = snap ? Math.round(snap.rb || 0) : 0;

    // problemas + nota de 0 a 100
    let score = 100;
    const issues: Issue[] = [];
    const add = (
      sev: Issue['sev'],
      minus: number,
      icon: string,
      title: string,
      text: string,
      action: Issue['action'],
    ): void => {
      score -= minus;
      issues.push({ sev, icon, title, text, action });
    };
    const top3 = heavy.slice(0, 3).map((h) => h.label);
    if (memPct >= 85)
      add(
        'bad',
        20,
        '🧠',
        `Memória quase cheia (${memPct}%)`,
        `O que mais está usando: ${top3.join(', ')}. Fechar o que você não está usando deixa o PC mais leve.`,
        null,
      );
    else if (memPct >= 70)
      add(
        'warn',
        8,
        '🧠',
        `Memória bem usada (${memPct}%)`,
        `Quem mais usa: ${top3.join(', ')}.`,
        null,
      );
    const h0 = hot[0];
    if (h0)
      add(
        (cpu as number) >= 80 ? 'bad' : 'warn',
        (cpu as number) >= 80 ? 15 : 6,
        '🔥',
        `${h0.label} está puxando o processador (${h0.cpu}%)`,
        'Se ele não precisa estar aberto agora, feche para o PC ficar mais rápido.',
        { kind: 'kill', name: h0.name, label: h0.label },
      );
    if (temp.bytes >= 1e9)
      add(
        'bad',
        10,
        '🗑️',
        `${fmtBytes(temp.bytes)} de arquivos temporários`,
        'Arquivos que os programas deixaram para trás. Dá para apagar sem medo.',
        { kind: 'clean' },
      );
    else if (temp.bytes >= 2e8)
      add(
        'warn',
        5,
        '🗑️',
        `${fmtBytes(temp.bytes)} de arquivos temporários`,
        'Dá para apagar sem medo e liberar espaço.',
        { kind: 'clean' },
      );
    if (rb >= 1e9)
      add(
        'warn',
        5,
        '♻️',
        `Lixeira com ${fmtBytes(rb)}`,
        'Se não precisa de nada lá, esvaziar libera espaço.',
        {
          kind: 'recycle',
        },
      );
    if (startup.length >= 10)
      add(
        'bad',
        10,
        '🚀',
        `${startup.length} programas abrem junto com o PC`,
        'Isso deixa o PC lento para ligar. Desative os que você não usa sempre.',
        { kind: 'startup' },
      );
    else if (startup.length >= 6)
      add(
        'warn',
        5,
        '🚀',
        `${startup.length} programas abrem junto com o PC`,
        'Desativar alguns deixa o PC ligar mais rápido.',
        { kind: 'startup' },
      );
    if (disk && disk.free / disk.total < 0.1)
      add(
        'bad',
        20,
        '💽',
        `Disco quase cheio (${fmtBytes(disk.free)} livres)`,
        'Com o disco cheio o PC fica muito lento. Limpe arquivos e desinstale o que não usa.',
        { kind: 'storage' },
      );
    else if (disk && disk.free / disk.total < 0.2)
      add(
        'warn',
        8,
        '💽',
        `Disco ficando cheio (${fmtBytes(disk.free)} livres)`,
        'Vale liberar espaço.',
        {
          kind: 'storage',
        },
      );
    if (up >= 72)
      add(
        'warn',
        5,
        '🔄',
        `Ligado há ${up >= 48 ? Math.round(up / 24) + ' dias' : up + ' horas'} sem reiniciar`,
        'Reiniciar de vez em quando deixa o PC mais esperto.',
        null,
      );
    score = Math.max(5, Math.min(100, score));
    return {
      ms: deps.now() - t0,
      score,
      memPct,
      memUsed: memTotal - memFree,
      memTotal,
      cpu,
      disk,
      up,
      heavy,
      startup,
      temp: { bytes: temp.bytes, files: temp.files, sample: temp.sample.slice(0, 40) },
      recycle: rb,
      issues,
    };
  }

  async function scan() {
    const t0 = deps.now();
    const [snap, temp] = await Promise.all([
      !isWin ? macSnapshot() : winSnapshot(),
      new Promise<ReturnType<typeof tempInfo>>((r) => setImmediate(() => r(tempInfo()))),
    ]);
    return analyze(snap, temp, t0);
  }

  function removeEmpty(dir: string, root: boolean): void {
    let ents: fs.Dirent[];
    try {
      ents = deps.fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of ents) {
      if (!e.isDirectory() || e.isSymbolicLink()) continue;
      const p = path.join(dir, e.name);
      if (!isProtected(p, e.name)) removeEmpty(p, false);
    }
    if (!root) {
      try {
        if (!deps.fs.readdirSync(dir).length && deps.now() - deps.fs.statSync(dir).mtimeMs > OLD)
          deps.fs.rmdirSync(dir);
      } catch {
        // pasta em uso ou sem permissão: fica
      }
    }
  }

  /** Limpa os temporários (só os com mais de 7 dias; os que estão em uso ficam). `dryRun` só conta. */
  async function clean({
    dryRun = false,
    recycle = false,
  }: { dryRun?: boolean; recycle?: boolean } = {}) {
    let bytes = 0;
    let files = 0;
    let skipped = 0;
    const now = deps.now();
    for (const d of tempDirs()) {
      walk(d, (p, st) => {
        if (now - st.mtimeMs < OLD) return;
        if (dryRun) {
          bytes += st.size;
          files++;
          return;
        }
        try {
          deps.fs.rmSync(p, { force: true });
          bytes += st.size;
          files++;
        } catch {
          skipped++;
        }
      });
      if (!dryRun) removeEmpty(d, true);
    }
    let rb = 0;
    if (recycle && !dryRun && isWin) {
      await ps('Clear-RecycleBin -Force -ErrorAction SilentlyContinue');
      rb = 1;
    }
    return { bytes, files, skipped, recycle: !!rb };
  }

  /** O programa ainda está rodando? (`tasklist` no Windows, `pgrep` no resto) */
  async function running(name: string): Promise<boolean> {
    if (isWin) {
      const o = await deps.run('tasklist.exe', ['/FI', `IMAGENAME eq ${name}.exe`, '/NH', '/FO', 'CSV'], 8000);
      return o.toLowerCase().includes(`"${name.toLowerCase()}.exe"`);
    }
    return !!(await deps.run('pgrep', ['-x', name], 8000)).trim();
  }

  /**
   * Fecha um programa pelo nome (4.9.22, pcscan.js:435-514). Sem `force`, pede para fechar (o próprio programa
   * pergunta se há algo sem salvar); programas que ficam só na bandeja ignoram o pedido: aí devolve `ok:false` e a
   * tela oferece "Forçar". Espera até 4 s (2 s com `force`) conferindo se o processo saiu.
   */
  async function closeApp(name: string, force = false): Promise<{ ok: boolean; still?: boolean }> {
    if (!name || SYSTEM.test(name)) return { ok: false };
    const n = isWin ? name.replace(/\.exe$/i, '') : name;
    if (isMac && !force)
      await deps.run('osascript', ['-e', `tell application "${n.replace(/"/g, '')}" to quit`], 8000);
    else if (!isWin)
      await deps.run('pkill', [...(force ? ['-9'] : []), '-x', n.replace(/[^\w .-]/g, '')], 8000);
    else {
      // o taskkill sem /F é ignorado por vários apps (o Bloco de Notas novo, por ex.); fechar a janela principal
      // funciona como clicar no X
      if (!force)
        await deps.run(
          'powershell.exe',
          [
            '-NoProfile',
            '-NonInteractive',
            '-Command',
            `Get-Process -Name '${n.replace(/'/g, '')}' -ErrorAction SilentlyContinue | ForEach-Object { [void]$_.CloseMainWindow() }`,
          ],
          8000,
        );
      await deps.run('taskkill.exe', ['/IM', n + '.exe', '/T', ...(force ? ['/F'] : [])], 8000);
    }
    for (let i = 0; i < (force ? 4 : 8); i++) {
      await sleep(500);
      if (!(await running(n))) return { ok: true };
    }
    return { ok: false, still: true };
  }

  return { scan, clean, sample, closeApp, analyze, tempInfo, tempDirs, fmt: fmtBytes };
}
export type PcScan = ReturnType<typeof createPcscan>;

/**
 * Roda a verificação/limpeza num processo separado (percorrer milhares de arquivos não trava o Kobi).
 * O filho é o `pcscan-worker.js` (segunda entrada do build do main) com `ELECTRON_RUN_AS_NODE`.
 */
export function createPcscanClient(workerFile: string, execPath: string = process.execPath) {
  const inChild = (cmd: 'scan' | 'clean', arg?: unknown): Promise<Record<string, unknown> | null> =>
    new Promise((res) => {
      const env = { ...process.env, ELECTRON_RUN_AS_NODE: '1' };
      const ch = nodeSpawn(execPath, [workerFile, cmd, JSON.stringify(arg || {})], {
        env,
        windowsHide: true,
      });
      let out = '';
      ch.stdout.on('data', (d: Buffer | string) => {
        out += d;
      });
      const t = setTimeout(() => {
        try {
          ch.kill();
        } catch {
          // já tinha terminado
        }
      }, 120000);
      ch.on('close', () => {
        clearTimeout(t);
        try {
          res(JSON.parse(out.slice(out.indexOf('{'))) as Record<string, unknown>);
        } catch {
          res(null);
        }
      });
      ch.on('error', () => {
        clearTimeout(t);
        res(null);
      });
    });
  const local = createPcscan();
  return {
    scan: () => inChild('scan'),
    clean: (o?: { dryRun?: boolean; recycle?: boolean }) => inChild('clean', o),
    sample: local.sample,
    closeApp: local.closeApp,
    fmt: fmtBytes,
  };
}

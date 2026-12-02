/**
 * Downloads no entalho (conversão de main.js `dlOllama` e `watchDownloads`): o Ollama/cérebro mostra a
 * porcentagem; os downloads do navegador (arquivos `.crdownload`, `.part`…) mostram tamanho e velocidade.
 */
import fs from 'node:fs';
import path from 'node:path';

const DLX = /\.(crdownload|part|partial|download|opdownload)$/i;

export interface DownloadsWatchDeps {
  notch: (m: Record<string, unknown>) => void;
  /** `app.getPath("downloads")`: pode lançar se o app ainda não tem a pasta. */
  downloadsDir: () => string;
  fs?: Pick<typeof fs, 'readdirSync' | 'statSync' | 'existsSync'>;
  now?: () => number;
  setInterval?: (fn: () => void, ms: number) => unknown;
  setTimeout?: (fn: () => void, ms: number) => unknown;
}

interface Progress {
  busy?: boolean;
  pct?: number;
  status?: string;
}

export function createDownloadsWatch(d: DownloadsWatchDeps) {
  const io = d.fs ?? fs;
  const now = d.now ?? Date.now;
  const every = d.setInterval ?? ((fn, ms) => setInterval(fn, ms));
  const later = d.setTimeout ?? ((fn, ms) => setTimeout(fn, ms));
  let dlLast = 0;
  let dlWatch = { file: '', size: 0, at: 0, speed: 0, gone: 0 as number | undefined };

  /** Progresso da instalação do Ollama ou do download do cérebro (com %), com no máximo 1 aviso a cada 0,4 s. */
  function dlOllama(s: { install?: Progress; pull?: Progress }, label: string): void {
    const st = s.install && s.install.busy ? s.install : s.pull && s.pull.busy ? s.pull : null;
    if (st) {
      if (now() - dlLast < 400) return;
      dlLast = now();
      d.notch({
        download: {
          label,
          pct: Math.max(0, Math.min(100, Number(st.pct) || 0)),
          status: st.status || '',
        },
      });
    } else {
      d.notch({ download: { label, done: true } });
      later(() => d.notch({ download: null }), 4000);
    }
  }

  /** Olha a pasta Downloads a cada segundo: arquivo parcial recente = download em andamento. */
  function watchDownloads(): void {
    let dir = '';
    try {
      dir = d.downloadsDir();
    } catch {
      return; // sem pasta de downloads
    }
    every(() => {
      let best: { f: string; m: number; size: number } | null = null;
      try {
        for (const f of io.readdirSync(dir)) {
          if (!DLX.test(f)) continue;
          let st: { mtimeMs: number; size: number };
          try {
            st = io.statSync(path.join(dir, f));
          } catch {
            continue; // o arquivo sumiu no meio
          }
          if (now() - st.mtimeMs > 60000) continue;
          if (!best || st.mtimeMs > best.m) best = { f, m: st.mtimeMs, size: st.size };
        }
      } catch {
        return;
      }
      const t = now();
      if (best) {
        const same = best.f === dlWatch.file;
        const dt = (t - dlWatch.at) / 1000;
        const sp = same && dt > 0 ? Math.max(0, (best.size - dlWatch.size) / dt) : 0;
        dlWatch = {
          file: best.f,
          size: best.size,
          at: t,
          speed: same ? dlWatch.speed * 0.6 + sp * 0.4 : 0,
          gone: 0,
        };
        const name = best.f.replace(DLX, '').replace(/^Unconfirmed \d+$/i, 'arquivo');
        d.notch({ download: { label: name, bytes: best.size, speed: dlWatch.speed } });
      } else if (dlWatch.file) {
        const name = dlWatch.file.replace(DLX, '');
        dlWatch = { file: '', size: 0, at: 0, speed: 0, gone: undefined };
        const ok = io.existsSync(path.join(dir, name));
        d.notch({ download: ok ? { label: name, done: true } : null });
        if (ok) later(() => d.notch({ download: null }), 4000);
      }
    }, 1000);
  }

  return { dlOllama, watchDownloads };
}
export type DownloadsWatch = ReturnType<typeof createDownloadsWatch>;

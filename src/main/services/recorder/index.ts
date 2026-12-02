/**
 * Gravador de tela do entalho (4.9.21, recorder.js): grava a tela toda ou uma área escolhida arrastando, com
 * microfone, som do PC e webcam. O vídeo vai para Vídeos\Kobi.
 *
 * Diferença deliberada (segurança da F16, ADR 014): no original as janelas de gravação usam `nodeIntegration`
 * sem isolamento e escrevem o arquivo direto do renderer. Aqui elas têm preload próprio (`preload/recorder.ts`),
 * `contextIsolation` e `sandbox`; o renderer manda os pedaços do vídeo (`rec:chunk`) e o main grava em ordem.
 * Os canais dessas janelas só valem durante a gravação/escolha e só da própria janela, como no original.
 */
import fs from 'node:fs';
import path from 'node:path';

export interface RecDisplay {
  id: number | string;
  bounds: { x: number; y: number; width: number; height: number };
  size: { width: number; height: number };
  scaleFactor?: number;
}
interface RecWebContents {
  send(channel: string, ...a: unknown[]): void;
  session?: {
    setPermissionRequestHandler(
      h: (wc: unknown, perm: string, cb: (ok: boolean) => void) => void,
    ): void;
    setPermissionCheckHandler(h: (wc: unknown, perm: string) => boolean): void;
  };
}
export interface RecWin {
  webContents: RecWebContents;
  isDestroyed(): boolean;
  destroy(): void;
  close(): void;
  show(): void;
  focus(): void;
  on(ev: string, f: (...a: unknown[]) => void): unknown;
  once(ev: string, f: (...a: unknown[]) => void): unknown;
  loadFile(f: string): Promise<unknown>;
  setAlwaysOnTop(on: boolean, level?: string): void;
  setBounds(b: RecDisplay['bounds']): void;
}
type IpcListener = (e: { sender: unknown }, ...a: unknown[]) => void;

export interface RecorderDeps {
  BrowserWindow: new (o: Record<string, unknown>) => RecWin;
  screen: {
    getCursorScreenPoint(): { x: number; y: number };
    getDisplayNearestPoint(p: { x: number; y: number }): RecDisplay;
  };
  desktopCapturer: {
    getSources(o: {
      types: string[];
      thumbnailSize: { width: number; height: number };
    }): Promise<{ id: string; display_id?: string }[]>;
  };
  shell: { showItemInFolder(p: string): void; openPath(p: string): unknown };
  /** `ipcMain` (só os canais das janelas do gravador, com checagem do remetente). */
  ipc: {
    on(ch: string, l: IpcListener): unknown;
    removeListener(ch: string, l: IpcListener): unknown;
  };
  videosDir: () => string;
  /** Mensagem ao entalho (`{ rec: ... }`). */
  notch: (m: Record<string, unknown>) => void;
  notchWin: () => { isDestroyed(): boolean; setContentProtection(on: boolean): void } | null;
  page: (f: string) => string;
  preload: string;
  platform: string;
  env?: Record<string, string | undefined>;
  fs?: Pick<
    typeof fs,
    'mkdirSync' | 'existsSync' | 'appendFileSync' | 'unlinkSync' | 'readdirSync' | 'statSync'
  >;
  now?: () => number;
  setTimeout?: (fn: () => void, ms: number) => unknown;
  clearTimeout?: (h: unknown) => void;
}

interface RecState {
  at: number;
  mode: 'area' | 'full';
  display: number | string;
  hide: boolean;
  file?: string;
  paused?: boolean;
  pausedMs?: number;
  pauseAt?: number;
  mic?: boolean;
  muted?: boolean;
}
export interface RecArea {
  x: number;
  y: number;
  width: number;
  height: number;
}

const p2 = (n: number): string => String(n).padStart(2, '0');

export function createRecorder(d: RecorderDeps) {
  const io = d.fs ?? fs;
  const now = d.now ?? Date.now;
  const later = d.setTimeout ?? ((fn, ms) => setTimeout(fn, ms));
  const unlater = d.clearTimeout ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>));
  let recWin: RecWin | null = null;
  let selWin: RecWin | null = null;
  let REC: RecState | null = null;

  const tell = (o: Record<string, unknown>): void => d.notch({ rec: o });
  // liberado para todo mundo desde a 4.9.20 ("Gravar a tela")
  const can = (): boolean => true;
  function dir(): string {
    const p = path.join(d.videosDir(), 'OpenKobi');
    io.mkdirSync(p, { recursive: true });
    return p;
  }
  function newFile(ext: string): string {
    const t = new Date(now());
    const base = `Gravação de Tela ${t.getFullYear()}-${p2(t.getMonth() + 1)}-${p2(t.getDate())} às ${p2(t.getHours())}.${p2(t.getMinutes())}.${p2(t.getSeconds())}`;
    let f = path.join(dir(), base + ext),
      i = 2;
    while (io.existsSync(f)) f = path.join(dir(), `${base} (${i++})${ext}`);
    return f;
  }
  const winPrefs = (extra: Record<string, unknown> = {}): Record<string, unknown> => ({
    preload: d.preload,
    contextIsolation: true,
    sandbox: true,
    ...extra,
  });

  /** Janela transparente por cima da tela: arrasta para marcar a área. Devolve a área (relativa à tela) ou null. */
  function pickArea(display: RecDisplay): Promise<RecArea | null> {
    return new Promise((resolve) => {
      if (selWin && !selWin.isDestroyed()) selWin.close();
      const b = display.bounds;
      const w = new d.BrowserWindow({
        x: b.x,
        y: b.y,
        width: b.width,
        height: b.height,
        frame: false,
        transparent: true,
        resizable: false,
        movable: false,
        skipTaskbar: true,
        alwaysOnTop: true,
        fullscreenable: false,
        hasShadow: false,
        show: false,
        enableLargerThanScreen: true,
        webPreferences: winPrefs(),
      });
      selWin = w;
      w.setAlwaysOnTop(true, 'screen-saver');
      w.setBounds(b);
      let done = false;
      const fin = (r: RecArea | null): void => {
        if (done) return;
        done = true;
        d.ipc.removeListener('recsel:done', onDone);
        try {
          w.close();
        } catch {
          // a janela já tinha fechado
        }
        selWin = null;
        resolve(r);
      };
      const onDone: IpcListener = (e, r) => {
        const a = r as RecArea | null;
        if (e.sender === w.webContents) fin(a && a.width >= 16 && a.height >= 16 ? a : null);
      };
      d.ipc.on('recsel:done', onDone);
      w.on('closed', () => fin(null));
      void w.loadFile(d.page('recsel.html'));
      w.once('ready-to-show', () => {
        w.show();
        w.focus();
      });
    });
  }

  /** "Esconder o Kobi do vídeo": o entalho continua na tela, mas não aparece na gravação. */
  function protect(on: boolean): void {
    const w = d.notchWin();
    try {
      if (w && !w.isDestroyed()) w.setContentProtection(!!on);
    } catch {
      // entalho fechando no meio
    }
  }

  async function start(opts0: unknown): Promise<Record<string, unknown>> {
    const opts = (opts0 || {}) as Record<string, unknown>;
    if (!can()) return { ok: false, error: 'Função ainda não liberada.' };
    if (REC) return { ok: false, error: 'Já está gravando.' };
    const display = d.screen.getDisplayNearestPoint(d.screen.getCursorScreenPoint());
    // testes: área já escolhida
    let area =
      opts['area'] && (d.env ?? process.env)['KOBI_REC'] === '1' ? (opts['area'] as RecArea) : null;
    if (opts['mode'] === 'area' && !area) {
      area = await pickArea(display);
      if (!area) return { ok: false, cancel: true };
      await new Promise((r) => later(() => r(undefined), 200)); // a tela escura sumir antes de gravar
    }
    const srcs = await d.desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width: 0, height: 0 },
    });
    const src = srcs.find((s) => String(s.display_id) === String(display.id)) || srcs[0];
    if (!src) return { ok: false, error: 'Não achei a tela para gravar.' };
    const sf = display.scaleFactor || 1;
    const fps = [24, 30, 60].includes(Number(opts['fps'])) ? Number(opts['fps']) : 30;
    const res = ['1080', '720', '480'].includes(String(opts['res'])) ? Number(opts['res']) : 0; // 0 = original
    const cam0 = opts['cam'];
    const cam =
      cam0 && typeof cam0 === 'object'
        ? {
            shape: String((cam0 as Record<string, unknown>)['shape'] || 'circle'),
            pos: String((cam0 as Record<string, unknown>)['pos'] || 'br'),
            size: String((cam0 as Record<string, unknown>)['size'] || 'm'),
          }
        : null;
    const fileBase = newFile('');
    const cfg = {
      sourceId: src.id,
      w: Math.round(display.size.width * sf),
      h: Math.round(display.size.height * sf),
      sf,
      area,
      mic: !!opts['mic'],
      sys: opts['sys'] !== false && d.platform === 'win32',
      fps,
      res,
      fmt: opts['fmt'] === 'webm' ? 'webm' : 'mp4',
      cam,
    };
    const rec: RecState = {
      at: 0,
      mode: area ? 'area' : 'full',
      display: display.id,
      hide: !!opts['hideKobi'],
    };
    REC = rec;
    const w = new d.BrowserWindow({
      show: false,
      width: 320,
      height: 200,
      skipTaskbar: true,
      webPreferences: winPrefs({ backgroundThrottling: false, partition: 'kobi-rec' }),
    });
    recWin = w;
    // sessão só desta janela (não mexe nas permissões do resto do Kobi): libera tela e microfone
    w.webContents.session?.setPermissionRequestHandler((_wc, perm, cb) => cb(perm === 'media'));
    w.webContents.session?.setPermissionCheckHandler((_wc, perm) => perm === 'media');
    // os pedaços do vídeo chegam em ordem; o main escreve na hora (se o Kobi fechar no meio, o que já foi fica)
    const onChunk: IpcListener = (e, b) => {
      if (e.sender !== w.webContents || !rec.file || !(b instanceof Uint8Array)) return;
      try {
        io.appendFileSync(rec.file, b);
      } catch {
        // disco cheio ou arquivo apagado no meio: o vídeo fica com o que deu para gravar
      }
    };
    d.ipc.on('rec:chunk', onChunk);
    w.on('closed', () => {
      d.ipc.removeListener('rec:chunk', onChunk);
      if (recWin === w) recWin = null;
      if (REC === rec) {
        REC = null;
        if (rec.hide) protect(false);
        tell({ on: false, error: rec.at ? '' : 'A gravação parou.' });
      }
    });
    await w.loadFile(d.page('recorder.html'));
    const r = await new Promise<Record<string, unknown>>((resolve) => {
      const onStarted: IpcListener = (e, x) => {
        if (e.sender !== w.webContents) return;
        unlater(t);
        d.ipc.removeListener('rec:started', onStarted);
        const v = (x || {}) as Record<string, unknown>;
        if (v['ok']) rec.file = fileBase + (v['ext'] === '.webm' ? '.webm' : '.mp4');
        resolve(v);
      };
      const t = later(() => {
        d.ipc.removeListener('rec:started', onStarted);
        resolve({ ok: false, error: 'A gravação não começou.' });
      }, 15000);
      d.ipc.on('rec:started', onStarted);
      w.webContents.send('rec:go', cfg);
    });
    if (!r['ok']) {
      REC = null;
      if (!w.isDestroyed()) w.destroy();
      return { ok: false, error: (r['error'] as string) || 'Não consegui gravar.' };
    }
    rec.at = now();
    rec.paused = false;
    rec.pausedMs = 0;
    rec.pauseAt = 0;
    rec.mic = !!r['mic'];
    rec.muted = false;
    if (rec.hide) protect(true);
    tell({ ...snap(), audio: r['audio'] || '' });
    return { ok: true, at: rec.at };
  }

  /** Estado que o entalho mostra (tempo descontando as pausas, pausa, microfone). */
  function snap(): Record<string, unknown> {
    return REC && REC.at
      ? {
          on: true,
          at: REC.at,
          mode: REC.mode,
          paused: !!REC.paused,
          pausedMs: REC.pausedMs || 0,
          pauseAt: REC.pauseAt || 0,
          mic: !!REC.mic,
          muted: !!REC.muted,
        }
      : { on: false };
  }
  function pause(on0: unknown): Record<string, unknown> {
    if (!REC || !recWin || !REC.at) return { on: false };
    const on = on0 == null ? !REC.paused : !!on0;
    if (on === REC.paused) return snap();
    if (on) REC.pauseAt = now();
    else {
      REC.pausedMs = (REC.pausedMs || 0) + now() - (REC.pauseAt || 0);
      REC.pauseAt = 0;
    }
    REC.paused = on;
    recWin.webContents.send('rec:pause', on);
    const s = snap();
    tell(s);
    return s;
  }
  function mute(on: unknown): Record<string, unknown> {
    if (!REC || !recWin || !REC.mic) return snap();
    REC.muted = on == null ? !REC.muted : !!on;
    recWin.webContents.send('rec:mute', REC.muted);
    const s = snap();
    tell(s);
    return s;
  }

  /** `cancel` = para e apaga o vídeo (botão ✕ do entalho). */
  function stop(cancel?: boolean): Promise<Record<string, unknown>> {
    const r = REC;
    const w = recWin;
    if (!r || !w) return Promise.resolve({ ok: false });
    return new Promise((resolve) => {
      const finish = (x: Record<string, unknown> | null): void => {
        unlater(t);
        d.ipc.removeListener('rec:stopped', onStop);
        REC = null;
        if (r.hide) protect(false);
        recWin = null;
        if (!w.isDestroyed()) w.destroy();
        const file = r.file;
        const ms = now() - r.at - (r.pausedMs || 0) - (r.paused ? now() - (r.pauseAt || 0) : 0);
        if (cancel) {
          try {
            if (file) io.unlinkSync(file);
          } catch {
            // o arquivo nem chegou a ser criado
          }
          tell({ on: false, canceled: true });
          resolve({ ok: true, canceled: true });
          return;
        }
        tell({
          on: false,
          saved: file && io.existsSync(file) ? file : '',
          ms,
          error: x && x['error'] ? x['error'] : '',
        });
        resolve({ ok: !!file, file, ms });
      };
      const t = later(() => finish({ ok: true }), 8000);
      const onStop: IpcListener = (e, x) => {
        if (e.sender === w.webContents) finish((x || null) as Record<string, unknown> | null);
      };
      d.ipc.on('rec:stopped', onStop);
      w.webContents.send('rec:stop');
    });
  }

  function list(): { name: string; size: number; at: number }[] {
    try {
      const p = dir();
      return io
        .readdirSync(p)
        .filter((n) => /\.(mp4|webm)$/i.test(n))
        .map((n) => {
          const st = io.statSync(path.join(p, n));
          return { name: n, size: st.size, at: st.mtimeMs };
        })
        .sort((a, b) => b.at - a.at)
        .slice(0, 6);
    } catch {
      return [];
    }
  }
  function open(name: unknown, folder: unknown): boolean {
    const p0 = dir();
    const p = name ? path.join(p0, path.basename(String(name))) : '';
    if (folder || !p || !io.existsSync(p)) {
      if (p && io.existsSync(p)) d.shell.showItemInFolder(p);
      else void d.shell.openPath(p0);
      return true;
    }
    void d.shell.openPath(p);
    return true;
  }
  /** Ao fechar o Kobi no meio: pede para a janela parar (o que já foi gravado fica). */
  function beforeQuit(): void {
    if (REC && recWin) {
      try {
        recWin.webContents.send('rec:stop');
      } catch {
        // janela já destruída
      }
    }
  }

  return {
    can,
    start: (o: unknown) =>
      start(o).catch((err: unknown) => {
        REC = null;
        return { ok: false, error: String((err as Error | undefined)?.message || err) };
      }),
    stop: () => stop(),
    cancel: () => stop(true),
    pause,
    mute,
    state: snap,
    list,
    open,
    beforeQuit,
  };
}
export type Recorder = ReturnType<typeof createRecorder>;

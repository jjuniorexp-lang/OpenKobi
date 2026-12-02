/**
 * Gaveta do entalho (4.9.21, shelf.js): você arrasta arquivos (ou imagens de qualquer site) para o entalho, eles
 * ficam guardados numa pasta do Kobi, e depois você arrasta de volta para onde quiser (WhatsApp, pasta, e-mail...).
 * Os arquivos são COPIADOS: o original continua onde estava. Vídeos do YouTube: vídeo, música, capa ou link, pelo
 * yt-dlp (e o ffmpeg para juntar vídeo e som), baixados com origem e hash conferidos (`tools.ts`, T18.14).
 */
import { execFileSync as nodeExecFileSync, spawn as nodeSpawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { Instagram } from './instagram';
import { ffmpegSource, fetchVerified, ytdlpSource } from './tools';

export const MAX_BYTES = 200 * 1024 * 1024; // uma imagem/arquivo baixado de site: até 200 MB
const IMG = /\.(png|jpe?g|gif|webp|bmp|ico|avif|heic|svg)$/i;

interface Img {
  isEmpty(): boolean;
  getSize(): { width: number; height: number };
  resize(o: { width?: number; height?: number }): Img;
  toDataURL(): string;
}
export interface ShelfDeps {
  userData: () => string;
  nativeImage: {
    createFromPath(p: string): Img;
    createFromDataURL(u: string): Img;
  };
  getFileIcon: (p: string) => Promise<Img | null>;
  shell: { openPath(p: string): Promise<string> | string };
  iconPath: string;
  platform: string;
  /** T20.20: login do Instagram para baixar Reels. */
  instagram?: Pick<Instagram, 'logged' | 'cookieFile' | 'remove'>;
  fetchFn?: typeof fetch;
  spawn?: typeof nodeSpawn;
  execFileSync?: typeof nodeExecFileSync;
  fs?: typeof fs;
  now?: () => Date;
}
export interface ShelfItem {
  name: string;
  size: number;
  folder: boolean;
  at: number;
  img: boolean;
  thumb: string;
}
export type ShelfProg = { step: 'prep' | 'ffmpeg' | 'start' } | { step: 'down'; pct: number };

/** Nome seguro de arquivo (shelf.js:17-24). */
export function safeName(n: unknown): string {
  const s = String(n || '')
    // eslint-disable-next-line no-control-regex -- igual ao original: tira os caracteres de controle
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, '_')
    .replace(/^\.+/, '')
    .trim()
    .slice(0, 120);
  return s || 'arquivo';
}

const EXT: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'image/bmp': '.bmp',
  'image/svg+xml': '.svg',
  'image/avif': '.avif',
  'application/pdf': '.pdf',
  'video/mp4': '.mp4',
  'audio/mpeg': '.mp3',
};

export function createShelf(d: ShelfDeps) {
  const io = d.fs ?? fs;
  const doFetch = d.fetchFn ?? fetch;
  const doSpawn = d.spawn ?? nodeSpawn;
  const execSync = d.execFileSync ?? nodeExecFileSync;
  const now = d.now ?? (() => new Date());

  function dir(): string {
    const p = path.join(d.userData(), 'gaveta');
    io.mkdirSync(p, { recursive: true });
    return p;
  }
  /** Nome livre na gaveta: "foto.png", "foto (2).png"... */
  function freeName(n0: unknown): string {
    const p = dir();
    const n = safeName(n0);
    const ext = path.extname(n),
      base = n.slice(0, n.length - ext.length);
    let out = n,
      i = 2;
    while (io.existsSync(path.join(p, out))) out = `${base} (${i++})${ext}`;
    return out;
  }
  /** Só aceita nomes que estão dentro da gaveta (nada de "../"). */
  function inShelf(name: unknown): string {
    const p = path.join(dir(), path.basename(String(name || '')));
    return p.startsWith(dir()) && io.existsSync(p) ? p : '';
  }

  const thumbs = new Map<string, string>(); // caminho|mtime -> dataURL
  async function thumb(p: string, st: fs.Stats): Promise<string> {
    const k = p + '|' + st.mtimeMs;
    const hit = thumbs.get(k);
    if (hit !== undefined) return hit;
    let url = '';
    try {
      if (IMG.test(p) && !/\.svg$/i.test(p) && st.size < 40 * 1024 * 1024) {
        const im = d.nativeImage.createFromPath(p);
        if (!im.isEmpty()) {
          const s = im.getSize();
          url = (
            s.width > s.height ? im.resize({ width: 160 }) : im.resize({ height: 160 })
          ).toDataURL();
        }
      }
      if (!url) {
        const ic = await d.getFileIcon(p);
        if (ic && !ic.isEmpty()) url = ic.toDataURL();
      }
    } catch {
      // sem miniatura
    }
    thumbs.set(k, url);
    return url;
  }

  async function list(): Promise<ShelfItem[]> {
    const p0 = dir();
    const out: ShelfItem[] = [];
    for (const name of io.readdirSync(p0)) {
      try {
        const p = path.join(p0, name);
        const st = io.statSync(p);
        out.push({
          name,
          size: st.isDirectory() ? 0 : st.size,
          folder: st.isDirectory(),
          at: st.mtimeMs,
          img: IMG.test(name),
          thumb: await thumb(p, st),
        });
      } catch {
        // arquivo que sumiu no meio
      }
    }
    return out.sort((a, b) => b.at - a.at);
  }

  function touch(p: string): void {
    try {
      const t = now();
      io.utimesSync(p, t, t);
    } catch {
      // sem permissão: fica a data antiga
    }
  }
  function add(paths: unknown): number {
    let n = 0;
    for (const src of ([] as unknown[]).concat(paths || []).slice(0, 50)) {
      try {
        if (typeof src !== 'string' || !src || !io.existsSync(src)) continue;
        if (path.dirname(path.resolve(src)) === dir()) continue; // já está na gaveta
        const dst = path.join(dir(), freeName(path.basename(src)));
        if (io.statSync(src).isDirectory()) io.cpSync(src, dst, { recursive: true });
        else io.copyFileSync(src, dst);
        touch(dst);
        n++;
      } catch {
        // pula esse
      }
    }
    return n;
  }
  function addBytes(name: unknown, bytes: unknown): number {
    const b = Buffer.from((bytes as Uint8Array) || []);
    if (!b.length || b.length > MAX_BYTES) return 0;
    io.writeFileSync(path.join(dir(), freeName(name || 'imagem.png')), b);
    return 1;
  }
  /** Imagem/arquivo de um site (link http/https ou imagem embutida data:). */
  async function addUrl(url0: unknown): Promise<number> {
    const url = String(url0 || '').trim();
    const m = /^data:([\w/+.-]+);base64,(.+)$/s.exec(url);
    if (m)
      return addBytes(
        'imagem' + (EXT[m[1] as string] || '.bin'),
        Buffer.from(m[2] as string, 'base64'),
      );
    if (!/^https?:\/\//i.test(url)) return 0;
    const r = await doFetch(url, { signal: AbortSignal.timeout(30000), redirect: 'follow' });
    if (!r.ok) return 0;
    const len = Number(r.headers.get('content-length') || 0);
    if (len > MAX_BYTES) return 0;
    const type = String(r.headers.get('content-type') || '')
      .split(';')[0]
      ?.trim()
      .toLowerCase() as string;
    if (type === 'text/html') return 0; // era um link de página, não um arquivo
    const buf = Buffer.from(await r.arrayBuffer());
    let name = '';
    try {
      name = decodeURIComponent(path.basename(new URL(r.url || url).pathname));
    } catch {
      // nome com % inválido: fica sem
    }
    const cd = /filename\*?=(?:UTF-8'')?"?([^";]+)/i.exec(
      r.headers.get('content-disposition') || '',
    );
    if (cd) {
      try {
        name = decodeURIComponent(cd[1] as string);
      } catch {
        name = cd[1] as string;
      }
    }
    if (!name || !path.extname(name))
      name =
        (name || 'imagem') +
        (EXT[type] || (type.startsWith('image/') ? '.' + type.slice(6) : '.bin'));
    return addBytes(name, buf);
  }
  function addText(t0: unknown): number {
    const t = String(t0 || '').trim();
    if (!t) return 0;
    const first = (t.split('\n')[0] as string).slice(0, 40).trim() || 'texto';
    io.writeFileSync(path.join(dir(), freeName(first + '.txt')), t, 'utf8');
    return 1;
  }
  function remove(names: unknown): number {
    let n = 0;
    for (const name of ([] as unknown[]).concat(names || [])) {
      const p = inShelf(name);
      if (p) {
        try {
          io.rmSync(p, { recursive: true, force: true });
          n++;
        } catch {
          // em uso: fica
        }
      }
    }
    return n;
  }
  function open(name: unknown): Promise<string> | string {
    if (!name) return d.shell.openPath(dir());
    const p = inShelf(name);
    return p ? d.shell.openPath(p) : '';
  }

  /** Arrastar para fora: o sistema leva os arquivos de verdade (o WhatsApp recebe como foto/documento). */
  let dragIcon: Img | null = null;
  function startDrag(wc: { startDrag(o: Record<string, unknown>): void }, names: unknown): void {
    const files = ([] as unknown[])
      .concat(names || [])
      .map(inShelf)
      .filter(Boolean);
    if (!files.length) return;
    let icon: Img | null = null;
    try {
      const f0 = files[0] as string;
      if (files.length === 1 && IMG.test(f0) && !/\.svg$/i.test(f0)) {
        const im = d.nativeImage.createFromPath(f0);
        if (!im.isEmpty()) icon = im.resize({ width: 64 });
      }
    } catch {
      // sem miniatura: usa o ícone do Kobi
    }
    if (!icon) {
      if (!dragIcon) {
        try {
          dragIcon = d.nativeImage.createFromPath(d.iconPath);
          if (!dragIcon.isEmpty()) dragIcon = dragIcon.resize({ width: 48 });
        } catch {
          dragIcon = null;
        }
      }
      icon = dragIcon;
    }
    if (!icon || icon.isEmpty())
      icon = d.nativeImage.createFromDataURL(
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
      );
    wc.startDrag(files.length === 1 ? { file: files[0], icon } : { file: files[0], files, icon });
  }

  // ---- YouTube (yt-dlp + ffmpeg, baixados uma vez para userData\bin com origem e hash conferidos) ----
  const binDir = (): string => path.join(d.userData(), 'bin');
  async function ensureYtdlp(onProg?: (p: ShelfProg) => void): Promise<string> {
    const src = ytdlpSource(d.platform);
    const p = path.join(binDir(), src.name);
    if (io.existsSync(p) && io.statSync(p).size > 1e6) return p;
    io.mkdirSync(binDir(), { recursive: true });
    onProg?.({ step: 'prep' });
    const buf = await fetchVerified(src, doFetch, 120000, 'yt-dlp');
    const tmp = p + '.part';
    io.writeFileSync(tmp, buf);
    io.renameSync(tmp, p);
    if (d.platform !== 'win32') io.chmodSync(p, 0o755);
    return p;
  }
  function findFile(p0: string, name: string): string {
    for (const n of io.readdirSync(p0)) {
      const p = path.join(p0, n);
      if (io.statSync(p).isDirectory()) {
        const r = findFile(p, name);
        if (r) return r;
      } else if (n === name) return p;
    }
    return '';
  }
  async function ensureFfmpeg(onProg?: (p: ShelfProg) => void): Promise<string> {
    const src = ffmpegSource(d.platform);
    if (!src) return ''; // Mac: sem ffmpeg conferível (só música e o melhor MP4 que já vem com som)
    const bin = binDir();
    const out = path.join(bin, src.exe);
    if (io.existsSync(out) && io.statSync(out).size > 1e6) return out;
    io.mkdirSync(bin, { recursive: true });
    onProg?.({ step: 'ffmpeg' });
    const buf = await fetchVerified(src, doFetch, 10 * 60000, 'ffmpeg');
    const arc = path.join(bin, src.file);
    io.writeFileSync(arc, buf);
    const tmp = path.join(bin, 'ffmpeg-tmp');
    io.rmSync(tmp, { recursive: true, force: true });
    io.mkdirSync(tmp);
    try {
      execSync('tar', [d.platform === 'linux' ? '-xJf' : '-xf', arc, '-C', tmp], {
        windowsHide: true,
      });
      const f = findFile(tmp, src.exe);
      if (!f) throw new Error('ffmpeg não encontrado no pacote');
      io.copyFileSync(f, out);
      if (d.platform !== 'win32') io.chmodSync(out, 0o755);
    } finally {
      io.rmSync(tmp, { recursive: true, force: true });
      io.rmSync(arc, { force: true });
    }
    return out;
  }

  let ytBusy: { kill(): void } | null = null;
  async function youtube(
    id: unknown,
    kind: unknown,
    onProg?: (p: ShelfProg) => void,
  ): Promise<{ ok: boolean; name?: string; error?: string }> {
    // id = código de 11 letras do YouTube, ou `ig:<código>` de um Reels/post do Instagram (4.9.25)
    const s = String(id || '');
    const ig = /^ig:([\w-]{5,40})$/.exec(s);
    if (!ig && !/^[\w-]{11}$/.test(s)) return { ok: false, error: 'id' };
    if (ytBusy) return { ok: false, error: 'busy' };
    if (ig && !(await d.instagram?.logged())) return { ok: false, error: 'iglogin' };
    const bin = await ensureYtdlp(onProg);
    // vídeo: H.264 + AAC até 1080p, juntado em MP4 (abre no WhatsApp e em qualquer PC). Música: M4A
    // Instagram: sempre com o ffmpeg (alguns posts não têm o áudio separado: tira o som do vídeo)
    const ff = kind === 'audio' && !ig ? '' : await ensureFfmpeg(onProg);
    const vid = ff
      ? [
          '-f',
          'bv*+ba/b',
          '-S',
          'vcodec:h264,res:1080,acodec:m4a',
          '--merge-output-format',
          'mp4',
          '--ffmpeg-location',
          ff,
        ]
      : ['-f', 'best[vcodec!=none][acodec!=none]'];
    const aud = ig
      ? ['-f', 'ba[ext=m4a]/ba/b', '-x', '--audio-format', 'm4a', '--ffmpeg-location', ff]
      : ['-f', 'bestaudio[ext=m4a]/bestaudio'];
    const fmtArgs = kind === 'audio' ? aud : vid;
    onProg?.({ step: 'start' });
    // o arquivo de login só nasce aqui, na hora do download, e sai em qualquer final (D20.5)
    const ck = ig ? ((await d.instagram?.cookieFile()) ?? '') : '';
    if (ig && !ck) return { ok: false, error: 'iglogin' };
    const args = [
      '--no-playlist',
      '--newline',
      '--progress',
      '--no-mtime',
      ...fmtArgs,
      ...(ck ? ['--cookies', ck] : []),
      '-P',
      dir(),
      '-o',
      ig ? 'Instagram %(uploader|)s %(id)s.%(ext)s' : '%(title).90B.%(ext)s',
      '--windows-filenames',
      '--print',
      'after_move:filepath',
      ig ? 'https://www.instagram.com/p/' + ig[1] + '/' : 'https://www.youtube.com/watch?v=' + s,
    ];
    const done = (): void => d.instagram?.remove(ck);
    return new Promise((res) => {
      let ch: ReturnType<typeof doSpawn>;
      try {
        ch = doSpawn(bin, args, { windowsHide: true });
      } catch (e) {
        done();
        throw e;
      }
      ytBusy = ch;
      let out = '',
        err = '';
      const onLine = (l: string): void => {
        const m = /\[download\]\s+([\d.]+)%/.exec(l);
        if (m) onProg?.({ step: 'down', pct: Number(m[1]) });
        else if (l.trim() && !l.startsWith('[')) out = l.trim();
      };
      let buf = '';
      ch.stdout?.on('data', (b: Buffer) => {
        buf += b;
        const L = buf.split(/\r?\n/);
        buf = L.pop() as string;
        L.forEach(onLine);
      });
      let ebuf = '';
      ch.stderr?.on('data', (b: Buffer) => {
        err += b;
        ebuf += b;
        const L = ebuf.split(/\r?\n/);
        ebuf = L.pop() as string;
        for (const l of L) {
          const m = /\[download\]\s+([\d.]+)%/.exec(l);
          if (m) onProg?.({ step: 'down', pct: Number(m[1]) });
        }
      });
      const t = setTimeout(() => {
        try {
          ch.kill();
        } catch {
          // já tinha saído
        }
      }, 15 * 60000);
      ch.on('error', (e) => {
        clearTimeout(t);
        ytBusy = null;
        done();
        res({ ok: false, error: e.message });
      });
      ch.on('close', (code) => {
        clearTimeout(t);
        ytBusy = null;
        done();
        if (buf) onLine(buf);
        // o caminho impresso pelo yt-dlp precisa estar dentro da gaveta
        const f = out && path.dirname(path.resolve(out)) === dir() && io.existsSync(out) ? out : '';
        if (f) touch(f);
        if (ig && !(code === 0 && f) && /login|cookies|rate-limit|not granting/i.test(err))
          return res({ ok: false, error: 'iglogin' }); // o login venceu: conecta de novo
        res(
          code === 0 && f
            ? { ok: true, name: path.basename(f) }
            : {
                ok: false,
                error: (err.split('\n').filter(Boolean).pop() || 'erro ' + code).slice(0, 200),
              },
        );
      });
    });
  }
  function youtubeCancel(): void {
    if (ytBusy) {
      try {
        ytBusy.kill();
      } catch {
        // já tinha saído
      }
    }
  }

  return {
    dir,
    list,
    add,
    addBytes,
    addUrl,
    addText,
    remove,
    open,
    startDrag,
    youtube,
    youtubeCancel,
  };
}
export type Shelf = ReturnType<typeof createShelf>;

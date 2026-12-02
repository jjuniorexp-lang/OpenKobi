/**
 * Captura automatizada de telas completas do OpenKobi (com scroll costurado em PNG único por aba).
 * Zero dependências externas: codifica PNG RGBA diretamente com `node:zlib`.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = (CRC_TABLE[(c ^ (buf[i] ?? 0)) & 0xff] ?? 0) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const ty = Buffer.from(type, 'ascii');
  const body = Buffer.concat([ty, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

/** Codifica um bitmap BGRA bruto (formato `NativeImage.toBitmap()`) em PNG lossless RGBA. */
export function encodeBgraPng(width: number, height: number, bgra: Buffer): Buffer {
  const stride = width * 4;
  const raw = Buffer.alloc(height * (1 + stride));
  for (let y = 0; y < height; y++) {
    const rowOut = y * (1 + stride);
    raw[rowOut] = 0; // filter None
    const rowIn = y * stride;
    for (let x = 0; x < width; x++) {
      const i = rowIn + x * 4;
      const o = rowOut + 1 + x * 4;
      raw[o] = bgra[i + 2] ?? 0; // R
      raw[o + 1] = bgra[i + 1] ?? 0; // G
      raw[o + 2] = bgra[i] ?? 0; // B
      raw[o + 3] = bgra[i + 3] ?? 255; // A
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const compressed = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

export interface CaptureSlice {
  scrollTopPx: number;
  width: number;
  height: number;
  bitmap: Buffer;
}

export interface MainBoxPx {
  left: number;
  top: number;
  right: number;
  height: number;
}

/** Costura fatias verticais roladas em um único bitmap BGRA contínuo sem repetir o cabeçalho fixo. */
export function stitchVerticalSlices(slices: readonly CaptureSlice[], box: MainBoxPx): {
  width: number;
  height: number;
  bgra: Buffer;
} {
  const first = slices[0];
  if (!first || first.width <= 0 || first.height <= 0) {
    return { width: 1, height: 1, bgra: Buffer.from([0, 0, 0, 255]) };
  }
  const w = first.width;
  const maxScroll = Math.max(0, ...slices.map((s) => s.scrollTopPx));
  const totalH = Math.max(first.height, first.height + maxScroll);
  const out = Buffer.alloc(w * totalH * 4);
  const rowBytes = w * 4;

  // Base inicial inteira (barra lateral, topo e primeiro trecho da área rolável)
  for (let y = 0; y < first.height; y++) {
    first.bitmap.copy(out, y * rowBytes, y * rowBytes, (y + 1) * rowBytes);
  }
  // Estende a coluna lateral e fundo usando a penúltima linha da primeira fatia
  if (totalH > first.height) {
    const srcY = Math.max(0, first.height - 2);
    const srcOff = srcY * rowBytes;
    for (let y = first.height; y < totalH; y++) {
      first.bitmap.copy(out, y * rowBytes, srcOff, srcOff + rowBytes);
    }
  }

  const clipL = Math.max(0, Math.min(w, Math.round(box.left)));
  const clipR = Math.max(clipL, Math.min(w, Math.round(box.right)));
  const clipT = Math.max(0, Math.min(first.height, Math.round(box.top)));
  const copyStart = clipL * 4;
  const copyEnd = clipR * 4;

  for (let i = 1; i < slices.length; i++) {
    const s = slices[i];
    if (!s || s.width !== w) continue;
    const visH = Math.min(s.height - clipT, Math.round(box.height));
    for (let dy = 0; dy < visH; dy++) {
      const destY = clipT + s.scrollTopPx + dy;
      if (destY < clipT || destY >= totalH) continue;
      const srcY = clipT + dy;
      if (srcY >= s.height) break;
      s.bitmap.copy(out, destY * rowBytes + copyStart, srcY * rowBytes + copyStart, srcY * rowBytes + copyEnd);
    }
  }

  return { width: w, height: totalH, bgra: out };
}

export interface CapturableWebContents {
  executeJavaScript: <T = unknown>(code: string) => Promise<T>;
  capturePage: () => Promise<{
    getSize: () => { width: number; height: number };
    toBitmap: () => Buffer;
  }>;
}

export interface CapturableWindow {
  isDestroyed: () => boolean;
  webContents: CapturableWebContents;
}

export interface CaptureOptions {
  tabs?: string[] | undefined;
  themes?: string[] | undefined;
  baseDir?: string | undefined;
}

export interface CaptureResult {
  ok: boolean;
  dir?: string;
  count?: number;
  files?: string[];
  error?: string;
}

interface DomMetrics {
  winW: number;
  winH: number;
  scrollTop: number;
  scrollHeight: number;
  clientHeight: number;
  rect: { left: number; top: number; right: number; height: number };
}

const DEFAULT_TABS = [
  'home',
  'look',
  'notch',
  'brain',
  'mem',
  'mcp',
  'voice',
  'feats',
  'music',
  'more',
  'suporte',
  'avisos',
  'chat',
  'routines',
  'widgets',
  'integr',
  'keys',
  'phone',
  'secure',
  'upd',
  'conta',
];

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

const safeSlug = (s: string): string => s.replace(/[^a-zA-Z0-9_-]/g, '_');

async function captureTabFull(wc: CapturableWebContents, tab: string): Promise<Buffer> {
  await wc.executeJavaScript(`window.__kobiCaptureGo && window.__kobiCaptureGo(${JSON.stringify(tab)})`);
  await wait(140);

  const firstMetrics = await wc.executeJavaScript<DomMetrics | null>(
    `window.__kobiCaptureMetrics && window.__kobiCaptureMetrics(0)`,
  );
  if (!firstMetrics) {
    const img = await wc.capturePage();
    const sz = img.getSize();
    return encodeBgraPng(sz.width, sz.height, img.toBitmap());
  }

  const slices: CaptureSlice[] = [];
  const firstImg = await wc.capturePage();
  const firstSz = firstImg.getSize();
  const scaleX = firstMetrics.winW > 0 ? firstSz.width / firstMetrics.winW : 1;
  const scaleY = firstMetrics.winH > 0 ? firstSz.height / firstMetrics.winH : 1;

  slices.push({
    scrollTopPx: 0,
    width: firstSz.width,
    height: firstSz.height,
    bitmap: firstImg.toBitmap(),
  });

  const stepCss = Math.max(120, Math.floor(firstMetrics.clientHeight * 0.85));
  const maxCss = Math.max(0, firstMetrics.scrollHeight - firstMetrics.clientHeight);
  let yCss = stepCss;
  let guard = 0;

  while (maxCss > 4 && guard < 22) {
    const targetCss = Math.min(yCss, maxCss);
    const m = await wc.executeJavaScript<DomMetrics | null>(
      `window.__kobiCaptureMetrics && window.__kobiCaptureMetrics(${targetCss})`,
    );
    await wait(70);
    const img = await wc.capturePage();
    const sz = img.getSize();
    slices.push({
      scrollTopPx: Math.round((m?.scrollTop ?? targetCss) * scaleY),
      width: sz.width,
      height: sz.height,
      bitmap: img.toBitmap(),
    });
    if (targetCss >= maxCss) break;
    yCss += stepCss;
    guard++;
  }

  const stitched = stitchVerticalSlices(slices, {
    left: firstMetrics.rect.left * scaleX,
    top: firstMetrics.rect.top * scaleY,
    right: firstMetrics.rect.right * scaleX,
    height: firstMetrics.rect.height * scaleY,
  });
  return encodeBgraPng(stitched.width, stitched.height, stitched.bgra);
}

function buildGalleryHtml(files: readonly string[]): string {
  const cards = files
    .map(
      (f) =>
        `<div class="c"><div class="t">${f}</div><a href="${f}" target="_blank"><img src="${f}" loading="lazy"></a></div>`,
    )
    .join('\n');
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>OpenKobi Prints</title>
<style>body{margin:0;padding:24px;background:#0b0c10;color:#f4f5f7;font:14px system-ui,sans-serif}h1{margin:0 0 16px;font-size:20px}.g{display:grid;grid-template-columns:repeat(auto-fill,minmax(340px,1fr));gap:16px}.c{background:#14161d;border:1px solid rgba(255,255,255,.1);border-radius:14px;overflow:hidden}.t{padding:10px 14px;font-weight:700;font-size:12px;border-bottom:1px solid rgba(255,255,255,.08)}img{display:block;width:100%;height:auto}</style>
</head><body><h1>OpenKobi — Capturas (${files.length})</h1><div class="g">${cards}</div></body></html>`;
}

/** Captura todas as abas completas do painel (com scroll) e opcionalmente múltiplos temas. */
export async function captureAllPanelScreens(
  win: CapturableWindow | null | undefined,
  outRoot: string,
  opts: CaptureOptions = {},
): Promise<CaptureResult> {
  if (!win || win.isDestroyed()) return { ok: false, error: 'Janela do painel indisponível' };
  const tabs = (opts.tabs && opts.tabs.length ? opts.tabs : DEFAULT_TABS).map(safeSlug);
  const themes = opts.themes && opts.themes.length ? opts.themes.map(safeSlug) : [''];
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const outDir = opts.baseDir || path.join(outRoot, 'OpenKobi-Prints', stamp);
  fs.mkdirSync(outDir, { recursive: true });

  const wc = win.webContents;
  const saved: string[] = [];

  try {
    const snap = await wc.executeJavaScript<{ tab: string; scrollTop: number; appTheme?: string; accent?: string; theme?: string } | null>(
      `window.__kobiCaptureBegin && window.__kobiCaptureBegin()`,
    );
    await wait(90);

    for (const th of themes) {
      const subDir = th ? path.join(outDir, th) : outDir;
      if (th) {
        fs.mkdirSync(subDir, { recursive: true });
        await wc.executeJavaScript(`window.__kobiCaptureTheme && window.__kobiCaptureTheme(${JSON.stringify(th)})`);
        await wait(160);
      }
      for (let i = 0; i < tabs.length; i++) {
        const tab = tabs[i] ?? 'home';
        const png = await captureTabFull(wc, tab);
        const relName = `${String(i + 1).padStart(2, '0')}-${tab}.png`;
        fs.writeFileSync(path.join(subDir, relName), png);
        saved.push(th ? `${th}/${relName}` : relName);
      }
    }

    if (snap) {
      await wc.executeJavaScript(
        `window.__kobiCaptureEnd && window.__kobiCaptureEnd(${JSON.stringify(snap)})`,
      );
    }

    fs.writeFileSync(path.join(outDir, 'index.html'), buildGalleryHtml(saved), 'utf8');
    return { ok: true, dir: outDir, count: saved.length, files: saved };
  } catch (err) {
    try {
      await wc.executeJavaScript(`window.__kobiCaptureEnd && window.__kobiCaptureEnd(null)`);
    } catch {
      // ignora erro secundário ao restaurar janela após falha de captura
    }
    return { ok: false, dir: outDir, error: String((err as Error | undefined)?.message || err) };
  }
}

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import {
  type CapturableWindow,
  captureAllPanelScreens,
  encodeBgraPng,
  stitchVerticalSlices,
} from '../../src/main/services/screen-capture';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'openkobi-cap-'));
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

function solidBgra(w: number, h: number, b: number, g: number, r: number): Buffer {
  const buf = Buffer.alloc(w * h * 4);
  for (let i = 0; i < buf.length; i += 4) {
    buf[i] = b;
    buf[i + 1] = g;
    buf[i + 2] = r;
    buf[i + 3] = 255;
  }
  return buf;
}

describe('screen-capture (prints completos automatizados)', () => {
  it('codifica PNG válido e costura fatias com scroll preservando cabeçalho fixo', () => {
    const s1 = solidBgra(10, 10, 20, 30, 40);
    const s2 = solidBgra(10, 10, 90, 100, 110);
    const out = stitchVerticalSlices(
      [
        { scrollTopPx: 0, width: 10, height: 10, bitmap: s1 },
        { scrollTopPx: 4, width: 10, height: 10, bitmap: s2 },
      ],
      { left: 3, top: 2, right: 9, height: 8 },
    );

    expect(out.width).toBe(10);
    expect(out.height).toBe(14);
    // Linha do cabeçalho fixo (y=0, x=5) mantém pixel de s1
    expect(out.bgra[5 * 4]).toBe(20);
    // Barra lateral esquerda (y=8, x=1) mantém s1; área rolada (y=8, x=5) recebe s2
    expect(out.bgra[(8 * 10 + 1) * 4]).toBe(20);
    expect(out.bgra[(8 * 10 + 5) * 4]).toBe(90);

    const png = encodeBgraPng(out.width, out.height, out.bgra);
    expect(png.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  });

  it('captureAllPanelScreens percorre abas e temas, gera index.html e restaura estado', async () => {
    let scroll = 0;
    const scripts: string[] = [];
    const fakeWin = {
      isDestroyed: () => false,
      webContents: {
        executeJavaScript: vi.fn(async (code: string) => {
          scripts.push(code);
          if (code.includes('__kobiCaptureBegin')) {
            return { tab: 'home', scrollTop: 15, appTheme: 'grok', accent: '#F2F4F8' };
          }
          if (code.includes('__kobiCaptureMetrics')) {
            const m = /__kobiCaptureMetrics\((\d+)/.exec(code);
            scroll = m ? Number(m[1]) : 0;
            return {
              winW: 10,
              winH: 10,
              scrollTop: scroll,
              scrollHeight: 16,
              clientHeight: 8,
              rect: { left: 2, top: 2, right: 10, height: 8 },
            };
          }
          return null;
        }),
        capturePage: vi.fn(async () => ({
          getSize: () => ({ width: 10, height: 10 }),
          toBitmap: () => solidBgra(10, 10, scroll > 0 ? 200 : 10, 50, 80),
        })),
      },
    } as unknown as CapturableWindow;

    const res = await captureAllPanelScreens(fakeWin, tmp, {
      tabs: ['home', 'kobi'],
      themes: ['grok', 'porcelain'],
    });

    expect(res.ok).toBe(true);
    expect(res.count).toBe(4);
    expect(res.dir).toBeTruthy();
    expect(fs.existsSync(path.join(res.dir as string, 'grok', '01-home.png'))).toBe(true);
    expect(fs.existsSync(path.join(res.dir as string, 'porcelain', '02-kobi.png'))).toBe(true);
    expect(fs.existsSync(path.join(res.dir as string, 'index.html'))).toBe(true);
    expect(scripts.some((s) => s.includes('__kobiCaptureEnd'))).toBe(true);
  });
});

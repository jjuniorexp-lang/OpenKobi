/** T20.19: saindo de tela cheia curta o entalho volta; depois de mais de 15 s, a janela é recriada. */
import { expect, test } from 'vitest';
import { createFullscreen } from '../../src/main/services/fullscreen';

test('tela cheia longa recria o entalho; curta só mostra de novo', () => {
  let full = true,
    t = 1000;
  const log: string[] = [];
  const fs = createFullscreen({
    notchWin: () => ({
      isDestroyed: () => false,
      hide: () => log.push('hide'),
      showInactive: () => log.push('show'),
      webContents: { invalidate: () => log.push('invalidate') },
    }),
    notchCfg: () => ({ hideFullscreen: true, autoHide: false }),
    ownHwnds: () => [],
    fullscreenRect: () => (full ? { left: 0, top: 0, right: 100, bottom: 100 } : null),
    notchDisplay: () => ({ scaleFactor: 1, bounds: { x: 0, y: 0, width: 100, height: 100 } }),
    notch: () => undefined,
    recreate: () => log.push('recreate'),
    now: () => t,
  });
  const leave = (after: number) => {
    full = true;
    fs.pollFullscreen();
    t += after;
    full = false;
    fs.pollFullscreen();
  };
  leave(5000);
  expect(log.splice(0)).toEqual(['hide', 'show', 'invalidate']);
  leave(16000);
  expect(log).toEqual(['hide', 'recreate']);
});

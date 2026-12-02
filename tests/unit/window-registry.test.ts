import { describe, expect, test } from 'vitest';
import { createWindowRegistry, prefs, type WinLike } from '../../src/main/windows/registry';

function fake(log: unknown[], o: { destroyed?: boolean; minimized?: boolean } = {}): WinLike {
  return {
    isDestroyed: () => !!o.destroyed,
    isMinimized: () => !!o.minimized,
    restore: () => void log.push('restore'),
    show: () => void log.push('show'),
    focus: () => void log.push('focus'),
    close: () => void log.push('close'),
    webContents: { send: (ch, m) => void log.push(['send', ch, m]) },
  };
}

describe('registro de janelas (T10.1)', () => {
  test('reabrir: restaura se minimizada, mostra, foca e troca de aba (o padrão de openPanel/openSettings/openTasksApp)', () => {
    const log: unknown[] = [];
    const r = createWindowRegistry();
    expect(r.reopen('panel', 'home')).toBe(false);
    r.set('panel', fake(log, { minimized: true }));
    expect(r.reopen('panel', 'ia')).toBe(true);
    expect(r.reopen('panel')).toBe(true);
    expect(log).toEqual([
      'restore',
      'show',
      'focus',
      ['send', 'tab', 'ia'],
      'restore',
      'show',
      'focus',
    ]);
  });

  test('janela destruída conta como fechada; refocar, fechar e mandar só se viva', () => {
    const log: unknown[] = [];
    const r = createWindowRegistry();
    r.set('queue', fake(log, { destroyed: true }));
    expect(r.get('queue')).toBeNull();
    expect(r.raw('queue')).not.toBeNull();
    expect(r.refocus('queue')).toBe(false);
    r.close('queue');
    r.send('queue', 'x', 1);
    expect(log).toEqual([]);
    r.set('queue', fake(log));
    expect(r.refocus('queue')).toBe(true);
    r.send('queue', 'music', { a: 1 });
    r.close('queue');
    r.set('queue', null);
    expect(r.raw('queue')).toBeNull();
    expect(log).toEqual(['focus', ['send', 'music', { a: 1 }], 'close']);
  });

  test('prefs: isolamento de contexto, preload novo, sem nodeIntegration', () => {
    expect(prefs('P')).toEqual({ preload: 'P', contextIsolation: true });
    expect(prefs('P', { backgroundThrottling: false })).toEqual({
      preload: 'P',
      contextIsolation: true,
      backgroundThrottling: false,
    });
    expect(prefs('P')).not.toHaveProperty('nodeIntegration');
  });
});

import path from 'node:path';
import { afterEach, describe, expect, test, vi } from 'vitest';

const appData = path.join('C:', 'Users', 'x', 'AppData', 'Roaming');
const state = { isPackaged: false };
vi.mock('electron', () => ({
  app: {
    get isPackaged() {
      return state.isPackaged;
    },
    getPath: () => appData,
  },
}));

const KEYS = ['DW_DATA', 'DW_CAPTURE', 'DW_TOOL_LOG'];
const saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));

async function load(packaged: boolean, env: Record<string, string>): Promise<void> {
  state.isPackaged = packaged;
  for (const k of KEYS) Reflect.deleteProperty(process.env, k);
  Object.assign(process.env, env);
  vi.resetModules();
  await import('../../src/main/dev-identity');
}

afterEach(() => {
  for (const k of KEYS) {
    if (saved[k] === undefined) Reflect.deleteProperty(process.env, k);
    else process.env[k] = saved[k];
  }
});

describe('dev-identity (D6/D9)', () => {
  test('em dev, sem DW_DATA, usa %APPDATA%\\OpenKobi-dev', async () => {
    await load(false, {});
    expect(process.env['DW_DATA']).toBe(path.join(appData, 'OpenKobi-dev'));
  });

  test('em dev, recusa DW_DATA apontando para os dados reais (Kobi ou OpenKobi)', async () => {
    await expect(load(false, { DW_DATA: path.join(appData, 'kobi') })).rejects.toThrow(/dados reais/);
    await expect(load(false, { DW_DATA: path.join(appData, 'OpenKobi') })).rejects.toThrow(/dados reais/);
  });

  test('empacotado: ignora os ganchos de laboratório e não força a pasta de dev', async () => {
    await load(true, { DW_DATA: 'C:\\tmp\\x', DW_CAPTURE: 'a|b|c', DW_TOOL_LOG: 'log' });
    for (const k of KEYS) expect(process.env[k]).toBeUndefined();
  });
});

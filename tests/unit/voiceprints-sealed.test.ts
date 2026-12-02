/** T20.14 (D20.3): a assinatura da voz fica cifrada no data.json; as janelas recebem a versão aberta; apagar remove. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from 'vitest';
import { filterStateForRenderer } from '../../src/main/state/filter-state';
import { Store } from '../../src/main/state/store';
import type { SafeStorageLike } from '../../src/main/services/secrets';

const ss: SafeStorageLike = {
  isEncryptionAvailable: () => true,
  encryptString: (s) => Buffer.from('cifrado:' + [...s].reverse().join('')),
  decryptString: (b) => [...b.toString().slice('cifrado:'.length)].reverse().join(''),
};

test('data.json sem os quadros em texto puro; janelas recebem aberto; apagar limpa', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kobi-voz-'));
  try {
    const file = path.join(dir, 'data.json');
    const store = new Store({ dataFile: () => file, safeStorage: ss, platform: 'win32' });
    store.load();
    // os efeitos da ação (janelas, bandeja) não importam aqui
    store.attach(new Proxy({}, { get: () => () => undefined }) as never);
    const prints = { models: [{ ms: 500, f: [[1.25, -3.5]] }], thr: 5.5 };
    const patch = { voice: { voiceprints: prints } };
    store.dispatch('settings' as never, patch as never);
    store.writeNow();
    const raw = fs.readFileSync(file, 'utf8');
    expect(raw).not.toContain('"models"');
    expect(raw).not.toContain('-3.5');
    expect(JSON.parse(raw).settings.voice.voiceprints).toMatch(/^enc1:/);
    expect(patch.voice.voiceprints).toBe(prints); // não mexe no pedido original
    expect(filterStateForRenderer(store.state, ss).settings.voice.voiceprints).toEqual(prints);
    expect(filterStateForRenderer(store.state).settings.voice.voiceprints).toBeNull();
    store.dispatch('settings' as never, { voice: { voiceprints: null } } as never);
    store.writeNow();
    expect(JSON.parse(fs.readFileSync(file, 'utf8')).settings.voice.voiceprints).toBeNull();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

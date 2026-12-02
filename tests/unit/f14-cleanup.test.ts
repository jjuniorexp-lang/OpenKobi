// @vitest-environment jsdom
import { afterEach, describe, expect, test } from 'vitest';

describe('limpeza da F14 (T14.4)', () => {
  afterEach(() => {
    delete (window as { KOBI?: unknown }).KOBI;
    document.head.innerHTML = '';
  });

  test('kobi-entry (celular) registra window.KOBI e injeta #kobi-css', async () => {
    await import('../../src/renderer/phone/kobi-entry');
    const K = (window as { KOBI?: { svg: (o?: unknown) => string; lookAt: unknown } }).KOBI;
    expect(K).toBeDefined();
    expect(typeof K?.svg).toBe('function');
    expect(typeof K?.lookAt).toBe('function');
    expect(K?.svg({ size: 40, mood: 'happy' })).toContain('<svg');
    expect(document.getElementById('kobi-css')).not.toBeNull();
  });

  test('registros em window.* de transição (WR, KVoice) foram removidos', async () => {
    const wr = await import('../../src/renderer/shared/widget-renderer');
    const voice = await import('../../src/renderer/shared/voice/engine');
    expect('registerWRGlobal' in wr).toBe(false);
    expect('registerKVoiceGlobal' in voice).toBe(false);
  });
});

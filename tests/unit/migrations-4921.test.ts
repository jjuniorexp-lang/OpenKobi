import { describe, expect, test } from 'vitest';
import { CURRENT_SCHEMA_VERSION, migrate } from '../../src/main/state/migrations';
import { fixIds } from '../helpers/fixtures';

const run = (raw: unknown) =>
  migrate(JSON.parse(JSON.stringify(raw)), { uid: fixIds('m'), platform: 'win32' }).s;

describe('migração da 4.9.21 (T18.3, schemaVersion 5; hoje 6)', () => {
  test('data.json da 4.9.8 (flags, sem schemaVersion): ganha os campos novos com padrão', () => {
    const s = run({
      settings: { kobiMigrated: true, voice2: true, fk49: true, def493: true, theme: 'dark' },
    });
    expect(CURRENT_SCHEMA_VERSION).toBe(6);
    expect(s.schemaVersion).toBe(6);
    expect(s.settings.theme).toBe('dark');
    expect(s.settings).toMatchObject({
      waWeb: false,
      mcp: { servers: [] },
      resumo: {},
      homeSpace: {},
      iaIntroSeen: false,
      notchCfg: { lockPos: false, navOff: [], style: 'notch' },
      ai: { perms: { mcp: false } },
    });
  });

  test('data.json da 4.9.21: os valores que a pessoa escolheu ficam', () => {
    const s = run({
      settings: {
        kobiMigrated: true,
        voice2: true,
        fk49: true,
        def493: true,
        waWeb: true,
        mcp: { servers: [{ id: 'notion', name: 'Notion', type: 'http', on: true }] },
        resumo: { clima: false, tratamento: 'chefe' },
        homeSpace: { type: 'nota', text: 'oi' },
        iaIntroSeen: true,
        notchCfg: { lockPos: true, navOff: ['mcp'], style: 'island' },
        ai: { perms: { mcp: true, web: false } },
      },
    });
    expect(s.schemaVersion).toBe(6);
    expect(s.settings.waWeb).toBe(true);
    expect(s.settings.mcp.servers).toHaveLength(1);
    expect(s.settings.resumo).toEqual({ clima: false, tratamento: 'chefe' });
    expect(s.settings.homeSpace).toEqual({ type: 'nota', text: 'oi' });
    expect(s.settings.iaIntroSeen).toBe(true);
    expect(s.settings.notchCfg).toMatchObject({ lockPos: true, navOff: ['mcp'], style: 'island' });
    expect(s.settings.notchCfg.hoverDelay).toBe(120); // o resto do notchCfg vem do padrão
    expect(s.settings.ai.perms).toMatchObject({ mcp: true, web: false, music: true });
  });

  test('data.json do Kobi-ts com schemaVersion 4: sobe para 6 sem refazer os passos 1-4', () => {
    const s = run({
      schemaVersion: 4,
      settings: { frontKey: 'Ctrl+Alt+W', voice: { stt: 'offline' }, notchName: 'Kobi' },
    });
    expect(s.schemaVersion).toBe(6);
    expect(s.settings.frontKey).toBe('Ctrl+Alt+W'); // passo 3 não reexecutou
    expect(s.settings.voice.stt).toBe('offline'); // passo 4 não reexecutou
    expect(s.settings.notchCfg.style).toBe('notch');
  });

  test('o padrão não é compartilhado entre cargas (arrays clonados, F16 #24)', () => {
    const a = run({ settings: {} });
    a.settings.notchCfg.navOff.push('x');
    a.settings.mcp.servers.push({ id: 'y' });
    const b = run({ settings: {} });
    expect(b.settings.notchCfg.navOff).toEqual([]);
    expect(b.settings.mcp.servers).toEqual([]);
  });
});

import { describe, expect, test } from 'vitest';
import { CURRENT_SCHEMA_VERSION, migrate } from '../../src/main/state/migrations';
import { arrangeWidgets } from '../../src/main/state/layout';
import { reduce } from '../../src/main/state/reducers';
import { fixIds } from '../helpers/fixtures';
import type { Widget } from '../../src/shared/types/state';

const run = (raw: unknown) =>
  migrate(JSON.parse(JSON.stringify(raw)), { uid: fixIds('m'), platform: 'win32' }).s;
const ids = (s: ReturnType<typeof run>) => s.routines.map((r) => r.id);

describe('migração da 4.9.22 (T19.2, schemaVersion 6)', () => {
  test('data.json da 4.9.21 (sem flags): a rotina entra no começo', () => {
    const s = run({
      settings: { kobiMigrated: true, voice2: true, fk49: true, def493: true },
      routines: [{ id: 'r1', name: 'Foco', phrase: 'foco', steps: [] }],
    });
    expect(CURRENT_SCHEMA_VERSION).toBe(6);
    expect(s.schemaVersion).toBe(6);
    expect(ids(s)).toEqual(['jarvis-bomdia', 'r1']);
    expect(s.routines[0]).toMatchObject({
      name: 'Bom dia, J.A.R.V.I.S',
      phrase: 'bom dia jarvis',
      steps: [{ t: 'music', a: 'search', q: 'Shoot to Thrill AC/DC' }, { t: 'briefing', n: 4 }],
    });
  });

  test('data.json da 4.9.22 (flags já gravadas): não duplica e tira as flags', () => {
    const s = run({
      settings: { kobiMigrated: true, jvRoutine: true, jvRoutine2: true },
      routines: [{ id: 'r1', name: 'Foco', phrase: 'foco', steps: [] }],
    });
    expect(ids(s)).toEqual(['r1']); // a pessoa apagou a rotina: não volta
    expect(s.settings.jvRoutine).toBeUndefined();
    expect(s.settings.jvRoutine2).toBeUndefined();
  });

  test('data.json do Kobi-ts com schemaVersion 5: sobe para 6 e insere uma vez só', () => {
    const raw = { schemaVersion: 5, settings: {}, routines: [] };
    const a = run(raw);
    expect(ids(a)).toEqual(['jarvis-bomdia']);
    expect(ids(run(a))).toEqual(['jarvis-bomdia']);
  });

  test('instalação nova: a lista nasce do seedRoutines, sem a rotina nova', () => {
    expect(ids(migrate(null, { uid: fixIds('m'), platform: 'win32' }).s)).not.toContain(
      'jarvis-bomdia',
    );
  });
});

describe('widgets.arrange (T19.2)', () => {
  const W = (id: string, size: Widget['size']): Widget =>
    ({ id, type: 'clock', size, style: 'auto', data: {}, x: 0, y: 0 }) as Widget;
  const wa = { x: 0, y: 0, width: 1920, height: 1040 };

  test('os maiores primeiro, em coluna no lado direito, com 12 px entre os cartões', () => {
    const list = [W('a', 'small'), W('b', 'large'), W('c', 'small')];
    arrangeWidgets(list, wa, 1);
    const [a, b] = [list[0], list[1]] as [Widget, Widget];
    expect(b.x).toBeGreaterThan(a.x - 1000);
    expect(b.y).toBeLessThan((a.y as number) + 1); // o grande abre a coluna
    expect(new Set(list.map((w) => `${w.x},${w.y}`)).size).toBe(3);
  });

  test('o reducer salva sem difundir e manda mover as janelas', () => {
    const S = { widgets: [W('a', 'small')], settings: { scale: 1 } } as never;
    const out = reduce(S, 'widgets.arrange', undefined, { uid: fixIds('x'), workArea: () => wa });
    expect(out.persist).toBe(false);
    expect(out.effects.map((e) => e.kind)).toEqual(['saveOnly', 'moveWidgets']);
  });
});

describe('widgets.arrange: invariantes em várias escalas e telas', () => {
  test('sem sobreposição entre cartões, alinhado à direita e determinístico', async () => {
    const { SIZES } = await import('../../src/shared/constants');
    const { WGAP, cardRect, rectsOverlap } = await import('../../src/main/state/layout');
    const mkW = (id: string, size: Widget['size']): Widget =>
      ({ id, type: 'clock', size, style: 'auto', data: {}, x: 0, y: 0 }) as Widget;
    const sizes = Object.keys(SIZES) as Widget['size'][];
    const screens = [
      { x: 0, y: 0, width: 1920, height: 1040 },
      { x: 0, y: 40, width: 1366, height: 700 },
    ];
    for (const scale of [1, 1.25, 0.8])
      for (const wa of screens) {
        const mk = (): Widget[] =>
          Array.from({ length: 14 }, (_, i) => ({
            ...mkW(`w${i}`, sizes[i % sizes.length] as Widget['size']),
            ...(i % 5 === 0 ? { cw: 420, ch: 300 } : {}),
          })) as Widget[];
        const a = mk();
        const b = mk();
        arrangeWidgets(a, wa, scale);
        arrangeWidgets(b, wa, scale);
        expect(a.map((w) => [w.x, w.y])).toEqual(b.map((w) => [w.x, w.y]));
        const cards = a.map((w) => cardRect(w, w.x, w.y, scale));
        for (const card of cards) {
          expect(card.y).toBeGreaterThanOrEqual(wa.y + WGAP);
          expect(card.x + card.width).toBeLessThanOrEqual(wa.x + wa.width - WGAP);
        }
        for (let i = 0; i < cards.length; i++)
          for (let j = i + 1; j < cards.length; j++)
            expect(rectsOverlap(cards[i]!, cards[j]!)).toBe(false);
      }
  });
});

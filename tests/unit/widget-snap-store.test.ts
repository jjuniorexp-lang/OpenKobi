import { afterEach, describe, expect, test, vi } from 'vitest';
import { reduce } from '../../src/main/state/reducers';
import type { Follow } from '../../src/main/state/snap';
import type { State, Widget } from '../../src/shared/types/state';
import { fixIds } from '../helpers/fixtures';

afterEach(() => vi.useRealTimers());

const wa = { x: 0, y: 0, width: 1920, height: 1040 };
const W = (id: string, x: number, y: number): Widget =>
  ({ id, type: 'clock', size: 'small', style: 'auto', data: {}, x, y }) as Widget;
const mk = (snap?: boolean): State =>
  ({
    widgets: [W('a', 100, 100), W('b', 100, 282)], // b está logo embaixo de a (cartão 170 + 12 de espaço)
    settings: { scale: 1, ...(snap === false ? { snapWidgets: false } : {}) },
  }) as unknown as State;
const run = (S: State, payload: unknown, follow = new Map<string, Follow>()) =>
  reduce(S, 'widget.update', payload, {
    uid: fixIds('x'),
    workArea: () => wa,
    snap: { follow, workAreaAt: () => wa },
  });

describe('widget.update com o ímã (T19.23)', () => {
  test('aumentar o de cima: o grudado embaixo acompanha e o empurrão é agendado', () => {
    const S = mk();
    const r = run(S, { id: 'a', patch: { cw: 300, ch: 300 } });
    expect(r.effects.map((e) => e.kind)).toEqual(['resizeWidget', 'moveWidget', 'pushAwaySoon']);
    expect((S.widgets as Widget[])[1]?.y).toBeGreaterThan(282);
  });

  test('snapWidgets:false: ninguém acompanha (o empurrão agendado vira nada no Store)', () => {
    const S = mk(false);
    const r = run(S, { id: 'a', patch: { cw: 300, ch: 300 } });
    expect(r.effects.map((e) => e.kind)).toEqual(['resizeWidget', 'pushAwaySoon']);
    expect((S.widgets as Widget[])[1]?.y).toBe(282);
  });

  test('mudar só o tamanho de lista (size) também guarda a cadeia, sem ímã no cw/ch', () => {
    const S = mk();
    const follow = new Map<string, Follow>();
    run(S, { id: 'a', patch: { size: 'large' } }, follow);
    expect(follow.get('a')).toEqual({ below: ['b'], right: [] });
  });

  test('sem mudança de tamanho: sem efeitos de ímã', () => {
    const r = run(mk(), { id: 'a', patch: { floating: true } });
    expect(r.effects.map((e) => e.kind)).toEqual(['applyFloat']);
  });
});

describe('Store: empurrão 450 ms depois do último redimensionar (T19.23)', () => {
  test('agenda uma vez só, empurra quem ficou embaixo, move a janela e salva', async () => {
    const { migrate } = await import('../../src/main/state/migrations');
    const { Store } = await import('../../src/main/state/store');
    vi.useFakeTimers();
    const calls: string[] = [];
    const store = new Store({ dataFile: () => 'x', uid: fixIds('u'), platform: 'win32' });
    const st = migrate(null, { uid: fixIds('s'), platform: 'win32' }).s;
    st.widgets = [W('a', 100, 100), W('b', 100, 130)]; // b sobrepõe a
    store.replace(st);
    vi.spyOn(store, 'save').mockImplementation(() => void calls.push('save'));
    vi.spyOn(store, 'broadcast').mockImplementation(() => undefined);
    store.attach({
      wins: new Map(),
      workArea: () => wa,
      defer: (f) => f(),
      registerKobiKeys: () => undefined,
      openWidget: () => undefined,
      resizeWidget: () => undefined,
      moveWidget: (w) => void calls.push('move:' + w.id),
      applyPinning: () => undefined,
      applyFloat: () => undefined,
      setStartup: () => undefined,
      bringFront: () => undefined,
      notch: () => undefined,
      afterApply: () => undefined,
      updateTray: () => undefined,
    });
    store.dispatch('widget.update', { id: 'a', patch: { cw: 200, ch: 200 } });
    store.dispatch('widget.update', { id: 'a', patch: { cw: 210, ch: 210 } }); // reinicia os 450 ms
    calls.length = 0;
    vi.advanceTimersByTime(449);
    expect(calls).toEqual([]);
    vi.advanceTimersByTime(2);
    expect(calls).toEqual(['move:b', 'save']);
    expect(store.state.widgets?.[1]?.y).not.toBe(130);
    // posição solta pelo arraste: o ímã devolve onde grudar (e nada com snapWidgets:false)
    expect(store.snapPosition('b', 103, 400)).not.toBeNull();
    store.state.settings.snapWidgets = false;
    expect(store.snapPosition('b', 103, 400)).toBeNull();
  });
});

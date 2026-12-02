// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { migrate } from '../../src/main/state/migrations';
import { installKobiPage, KOBI } from '../../src/renderer/shared/kobi-mascot';
import { DEFAULT_SETTINGS } from '../../src/shared/defaults';

describe('OpenKobi Grok Bot avatars (kobi-mascot)', () => {
  it('renderiza todas as 12 formas com SVG 3D radial e sem antena por padrão', () => {
    for (const shape of Object.keys(KOBI.SHAPES)) {
      const out = KOBI.svg({ shape, size: 120, mood: 'idle', uid: 't_' + shape });
      expect(out).toContain('<svg');
      expect(out).toContain(`kb-sh-${shape}`);
      expect(out).toContain('radialGradient');
      expect(out).toContain('clipPath');
      expect(out).not.toContain('kb-ant');
      expect(out).not.toContain('NaN');
      expect(out).not.toContain('undefined');
    }
  });

  it('renderiza todos os 4 acabamentos Grok (Clay, Vinil, Aurora, Néon)', () => {
    expect(Object.keys(KOBI.FINISHES)).toEqual(['clay', 'gloss', 'aurora', 'neon']);
    for (const finish of Object.keys(KOBI.FINISHES)) {
      const out = KOBI.svg({ finish, uid: 'fn_' + finish });
      expect(out).toContain(`kb-fn-${finish}`);
      if (finish === 'aurora') expect(out).toContain('url(#fn_auroraau)');
      if (finish === 'neon') expect(out).toContain('url(#fn_neonn)');
    }
  });

  it('renderiza todos os 13 humores, 6 estilos de olho e 12 acessórios', () => {
    for (const mood of Object.keys(KOBI.MOODS)) {
      const out = KOBI.svg({ mood, blink: true, uid: 'm_' + mood });
      expect(out).toContain(`kb-${mood}`);
    }
    for (const eyeStyle of Object.keys(KOBI.EYES)) {
      const out = KOBI.svg({ eyeStyle, uid: 'e_' + eyeStyle });
      expect(out).toContain('data-eyes');
    }
    for (const accessory of Object.keys(KOBI.ACCESSORIES)) {
      const out = KOBI.svg({ accessory, uid: 'a_' + accessory });
      expect(out).toContain('<svg');
    }
  });

  it('aplica contorno automático quando corpo e olho têm baixo contraste', () => {
    const low = KOBI.svg({
      finish: 'clay',
      body: '#FFF9F0',
      body2: '#D9CFC1',
      eye: '#9BF35A',
      uid: 'lc',
    });
    expect(low).toContain('rgba(10,12,20,.92)');

    const highInk = KOBI.svg({
      finish: 'clay',
      body: '#FFF9F0',
      body2: '#D9CFC1',
      eye: '#151822',
      uid: 'hi',
    });
    expect(highInk).not.toContain('rgba(10,12,20,.92)');
  });

  it('usa padrões Grok Bot puros e migra o padrão antigo intocado do Kobi sem sobrescrever personalizados', () => {
    expect(DEFAULT_SETTINGS.kobi.shape).toBe('mochi');
    expect(DEFAULT_SETTINGS.kobi.finish).toBe('clay');
    expect(DEFAULT_SETTINGS.kobi.eyeStyle).toBe('pill');
    expect(DEFAULT_SETTINGS.kobi.antenna).toBe(false);

    const { s: upgraded } = migrate(
      {
        schemaVersion: 6,
        settings: {
          kobi: {
            body: '#F4F7FF',
            body2: '#BFCDF5',
            visor: '#1B1E2B',
            eye: '#9BF35A',
            eyeStyle: 'round',
            antenna: true,
          },
        },
      },
      { uid: () => 'id1', platform: 'win32' },
    );
    expect(upgraded.settings.kobi.shape).toBe('mochi');
    expect(upgraded.settings.kobi.eyeStyle).toBe('pill');
    expect(upgraded.settings.kobi.antenna).toBe(false);
    expect(upgraded.settings.kobi.body).toBe('#FFF9F0');

    const { s: custom } = migrate(
      {
        schemaVersion: 6,
        settings: {
          kobi: {
            body: '#4D2C7A',
            body2: '#22113D',
            eye: '#FF7AC8',
            eyeStyle: 'round',
          },
        },
      },
      { uid: () => 'id2', platform: 'win32' },
    );
    expect(custom.settings.kobi.body).toBe('#4D2C7A');
    expect(custom.settings.kobi.eyeStyle).toBe('round');
  });

  it('lookAt move/zera [data-eyes] e installKobiPage injeta #kobi-css', () => {
    installKobiPage();
    expect(document.getElementById('kobi-css')?.textContent).toContain('.kb-orbit');
    const wrap = document.createElement('div');
    wrap.innerHTML = KOBI.svg({ uid: 'lk' });
    const eyes = wrap.querySelector('[data-eyes]') as HTMLElement;
    KOBI.lookAt(wrap, 120, -60, 1);
    expect(eyes.style.transform).toContain('translate(');
    KOBI.lookAt(wrap, 120, -60, 0);
    expect(eyes.style.transform).toBe('');
  });
});

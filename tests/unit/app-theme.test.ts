// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { applyAppTheme } from '../../src/renderer/shared/app-theme';
import { DEFAULT_SETTINGS } from '../../src/shared/defaults';
import { APP_THEME_LIST, contrastInk, getAppTheme } from '../../src/shared/themes';

describe('OpenKobi sistema unificado de temas', () => {
  it('expõe os 4 temas principais e padrão Grok Mono', () => {
    expect(APP_THEME_LIST.map((t) => t.id)).toEqual(['grok', 'midnight', 'porcelain', 'hearth']);
    expect(DEFAULT_SETTINGS.appTheme).toBe('grok');
    expect(DEFAULT_SETTINGS.notchCfg.accent).toBe('#F2F4F8');
    expect(getAppTheme('desconhecido').id).toBe('grok');
  });

  it('calcula cor de texto contrastante automaticamente para destaques claros e escuros', () => {
    expect(contrastInk('#F2F4F8')).toBe('#090A0D');
    expect(contrastInk('#5AD8FF')).toBe('#090A0D');
    expect(contrastInk('#181A22')).toBe('#FFFFFF');
    expect(contrastInk('#2563EB')).toBe('#FFFFFF');
  });

  it('applyAppTheme aplica variáveis CSS, classe app-light e titlebar em modo claro e escuro', () => {
    const tb = vi.fn();

    const dark = applyAppTheme({ appTheme: 'midnight' }, tb);
    expect(dark.id).toBe('midnight');
    expect(document.documentElement.dataset['appTheme']).toBe('midnight');
    expect(document.documentElement.classList.contains('app-light')).toBe(false);
    expect(document.documentElement.style.getPropertyValue('--bg')).toBe('#080D18');
    expect(document.documentElement.style.getPropertyValue('--acc')).toBe('#5AD8FF');
    expect(document.documentElement.style.getPropertyValue('--acc-ink')).toBe('#090A0D');
    expect(tb).toHaveBeenLastCalledWith({ color: '#0B1120', symbol: '#ffffff' });

    const light = applyAppTheme({ appTheme: 'porcelain' }, tb);
    expect(light.id).toBe('porcelain');
    expect(document.documentElement.dataset['appTheme']).toBe('porcelain');
    expect(document.documentElement.classList.contains('app-light')).toBe(true);
    expect(document.documentElement.style.getPropertyValue('--acc-ink')).toBe('#FFFFFF');
    expect(tb).toHaveBeenLastCalledWith({ color: '#EAE8E1', symbol: '#14161D' });
  });
});

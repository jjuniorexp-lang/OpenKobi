/**
 * Aplica o tema ativo do OpenKobi nas variáveis CSS da janela e atualiza a barra de título no main.
 */
import { type AppTheme, contrastInk, getAppTheme } from '../../shared/themes';

export interface AppThemeOpts {
  appTheme?: string | undefined;
  accent?: string | undefined;
  preserveCard?: boolean | undefined;
}

export function applyAppTheme(
  opts: AppThemeOpts,
  titlebar?: (o: { color: string; symbol: string }) => void,
): AppTheme {
  const t = getAppTheme(opts.appTheme);
  const acc = opts.accent || t.acc;
  const accInk = contrastInk(acc);
  const st = document.documentElement.style;

  st.setProperty('--bg', t.bg);
  st.setProperty('--side', t.side);
  if (!opts.preserveCard) st.setProperty('--card', t.card);
  st.setProperty('--card2', t.card2);
  st.setProperty('--line', t.line);
  st.setProperty('--fg', t.fg);
  st.setProperty('--fg2', t.fg2);
  st.setProperty('--fg3', t.fg3);
  st.setProperty('--ink', t.fg);
  st.setProperty('--dim', t.fg2);
  st.setProperty('--dim2', t.fg3);
  st.setProperty('--acc', acc);
  st.setProperty('--acc-ink', accInk);
  st.setProperty('--accent', acc);
  st.setProperty('--warn', t.warn);
  st.setProperty('--red', t.red);
  st.setProperty('--tint1', t.tint1);
  st.setProperty('--tint2', t.tint2);
  st.setProperty('--tint3', t.tint3);
  st.setProperty('--tint4', t.tint4);
  st.setProperty('--overlay-bg', t.overlayBg);
  st.colorScheme = t.light ? 'light' : 'dark';

  document.documentElement.dataset['appTheme'] = t.id;
  document.documentElement.classList.toggle('app-light', t.light);

  if (titlebar) {
    titlebar({ color: t.side, symbol: t.light ? '#14161D' : '#ffffff' });
  }
  return t;
}

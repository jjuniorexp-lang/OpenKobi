/**
 * Tema claro/escuro das janelas de configurações e tarefas (`applyTheme` do original): liga a classe `dark`,
 * põe a cor de destaque e avisa o main para pintar a barra de título. `colors` muda de uma janela para outra.
 */
export interface ThemeSettings {
  theme?: string;
  accent?: string;
}

export function applyTheme(
  s: ThemeSettings,
  colors: { dark: string; light: string },
  titlebar: (o: { color: string; symbol: string }) => void,
  mm: (q: string) => { matches: boolean } = (q) => matchMedia(q),
): boolean {
  const dark =
    s.theme === 'dark' || (s.theme === 'auto' && mm('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
  document.documentElement.style.setProperty('--accent', s.accent as string);
  titlebar({ color: dark ? colors.dark : colors.light, symbol: dark ? '#ffffff' : '#1d1d1f' });
  return dark;
}

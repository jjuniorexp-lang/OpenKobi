/**
 * OpenKobi — sistema unificado de temas para o painel, entalho, telas e widgets.
 * Compartilhado entre main (cor inicial da janela/titlebar) e renderer (variáveis CSS).
 */

export interface AppTheme {
  id: string;
  name: string;
  desc: string;
  light: boolean;
  bg: string;
  side: string;
  card: string;
  card2: string;
  line: string;
  fg: string;
  fg2: string;
  fg3: string;
  acc: string;
  warn: string;
  red: string;
  tint1: string;
  tint2: string;
  tint3: string;
  tint4: string;
  overlayBg: string;
  notchCard: string;
}

export const APP_THEME_LIST: readonly AppTheme[] = [
  {
    id: 'grok',
    name: 'Grok Mono',
    desc: 'Obsidiana profundo e contraste limpo',
    light: false,
    bg: '#090A0D',
    side: '#0D0E12',
    card: '#12141A',
    card2: '#1A1D26',
    line: 'rgba(255, 255, 255, 0.075)',
    fg: '#F6F7FA',
    fg2: 'rgba(246, 247, 250, 0.60)',
    fg3: 'rgba(246, 247, 250, 0.34)',
    acc: '#F2F4F8',
    warn: '#FFB340',
    red: '#FF6B6B',
    tint1: 'rgba(255, 255, 255, 0.04)',
    tint2: 'rgba(255, 255, 255, 0.07)',
    tint3: 'rgba(255, 255, 255, 0.12)',
    tint4: 'rgba(255, 255, 255, 0.17)',
    overlayBg: 'rgba(9, 10, 13, 0.94)',
    notchCard: '#13151B',
  },
  {
    id: 'midnight',
    name: 'Midnight Glass',
    desc: 'Azul-ardósia noturno com destaque ciano',
    light: false,
    bg: '#080D18',
    side: '#0B1120',
    card: '#10182B',
    card2: '#17223B',
    line: 'rgba(148, 184, 255, 0.11)',
    fg: '#F1F5FF',
    fg2: 'rgba(226, 236, 255, 0.64)',
    fg3: 'rgba(200, 218, 255, 0.36)',
    acc: '#5AD8FF',
    warn: '#FFC453',
    red: '#FF6E7A',
    tint1: 'rgba(180, 206, 255, 0.045)',
    tint2: 'rgba(180, 206, 255, 0.08)',
    tint3: 'rgba(180, 206, 255, 0.13)',
    tint4: 'rgba(180, 206, 255, 0.19)',
    overlayBg: 'rgba(8, 13, 24, 0.94)',
    notchCard: '#101727',
  },
  {
    id: 'porcelain',
    name: 'Porcelana Claro',
    desc: 'Modo claro quente, minimalista e diurno',
    light: true,
    bg: '#F4F3EF',
    side: '#EAE8E1',
    card: '#FFFFFF',
    card2: '#ECEAE3',
    line: 'rgba(20, 22, 30, 0.09)',
    fg: '#14161D',
    fg2: 'rgba(20, 22, 30, 0.64)',
    fg3: 'rgba(20, 22, 30, 0.42)',
    acc: '#181A22',
    warn: '#C87500',
    red: '#D93838',
    tint1: 'rgba(20, 22, 30, 0.035)',
    tint2: 'rgba(20, 22, 30, 0.07)',
    tint3: 'rgba(20, 22, 30, 0.12)',
    tint4: 'rgba(20, 22, 30, 0.18)',
    overlayBg: 'rgba(244, 243, 239, 0.95)',
    notchCard: '#14151A',
  },
  {
    id: 'hearth',
    name: 'Lareira',
    desc: 'Madeira escura acolhedora e brasa âmbar',
    light: false,
    bg: '#110E0C',
    side: '#16110E',
    card: '#1C1612',
    card2: '#261E18',
    line: 'rgba(245, 210, 175, 0.10)',
    fg: '#F5EDE4',
    fg2: '#A6978A',
    fg3: '#7A6D62',
    acc: '#F2A24A',
    warn: '#F7B866',
    red: '#FF8F7D',
    tint1: 'rgba(245, 224, 200, 0.04)',
    tint2: 'rgba(245, 224, 200, 0.075)',
    tint3: 'rgba(245, 224, 200, 0.12)',
    tint4: 'rgba(245, 224, 200, 0.18)',
    overlayBg: 'rgba(17, 14, 12, 0.94)',
    notchCard: '#1A1512',
  },
];

const THEME_MAP: Record<string, AppTheme> = Object.fromEntries(
  APP_THEME_LIST.map((t) => [t.id, t]),
);

const DEFAULT_THEME = APP_THEME_LIST[0] as AppTheme;

export function getAppTheme(id?: string): AppTheme {
  return (id && THEME_MAP[id]) || DEFAULT_THEME;
}

/** Retorna cor de texto contrastante (`#090A0D` ou `#FFFFFF`) para fundo na cor `hex`. */
export function contrastInk(hex: string | undefined): string {
  const s = (hex || '').trim().replace('#', '');
  if (!/^([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(s)) return '#090A0D';
  const r =
    s.length === 3
      ? parseInt((s[0] ?? '0') + (s[0] ?? '0'), 16)
      : parseInt(s.slice(0, 2), 16) || 0;
  const g =
    s.length === 3
      ? parseInt((s[1] ?? '0') + (s[1] ?? '0'), 16)
      : parseInt(s.slice(2, 4), 16) || 0;
  const b =
    s.length === 3
      ? parseInt((s[2] ?? '0') + (s[2] ?? '0'), 16)
      : parseInt(s.slice(4, 6), 16) || 0;
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return lum > 0.56 ? '#090A0D' : '#FFFFFF';
}

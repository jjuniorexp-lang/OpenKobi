/** Constantes do main usadas também pelo renderer (main.js:21-66). Strings idênticas ao original. */
import type { WidgetSize, WidgetType } from './types/state';

export const APP_NAME = 'OpenKobi';

export const SIZES: Record<WidgetSize, [number, number]> = {
  small: [170, 170],
  medium: [360, 170],
  large: [360, 360],
};

/** Margem transparente para a sombra. */
export const PAD = 16;
export const GAP = 20;

export const TYPES: Record<WidgetType, string> = {
  clock: 'Relógio',
  calendar: 'Calendário',
  weather: 'Clima',
  tasks: 'Tarefas',
  reminders: 'Lembretes',
  shortcuts: 'Atalhos',
  notes: 'Notas',
  system: 'Sistema',
  countdown: 'Contagem regressiva',
  photo: 'Foto',
  notifs: 'Notificações',
  music: 'Música',
};

export const NOTIF_FILTERS: [string, string][] = [
  ['all', 'Todos os apps'],
  ['wa+mail', 'WhatsApp e e-mail'],
  ['wa', 'Só WhatsApp'],
  ['mail', 'Só e-mail'],
];

export const STYLES: [string, string][] = [
  ['auto', 'Automático'],
  ['light', 'Claro'],
  ['dark', 'Escuro'],
  ['glass', 'Vidro'],
  ['blue', 'Azul'],
  ['indigo', 'Índigo'],
  ['purple', 'Roxo'],
  ['pink', 'Rosa'],
  ['red', 'Vermelho'],
  ['orange', 'Laranja'],
  ['yellow', 'Amarelo'],
  ['green', 'Verde'],
  ['teal', 'Menta'],
  ['graphite', 'Grafite'],
];

export const SIZE_LABEL: Record<WidgetSize, string> = {
  small: 'Pequeno',
  medium: 'Médio',
  large: 'Grande',
};

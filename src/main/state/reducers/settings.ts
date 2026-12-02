/** `settings` (main.js:655-693). */
import { mergeSettings } from '../merge-settings';
import type { Handler } from './types';

export const settings: Handler = (S, payload, { effects }) => {
  const p = mergeSettings(S.settings, payload);
  if ('openKey' in p || 'talkKey' in p) effects.push({ kind: 'registerKobiKeys' });
  if ('showWidgets' in p) effects.push({ kind: 'syncWidgetWindows' });
  if ('alwaysOnTop' in p) effects.push({ kind: 'setAlwaysOnTop', value: !!p['alwaysOnTop'] });
  if ('alwaysOnTop' in p || 'pinDesktop' in p) effects.push({ kind: 'applyPinning' });
  if ('scale' in p) effects.push({ kind: 'resizeAllWidgets' });
  if (p['welcome']) {
    S.settings.launchAtStartup = true;
    effects.push({ kind: 'setStartup', on: true });
  }
  if ('launchAtStartup' in p) effects.push({ kind: 'setStartup', on: !!p['launchAtStartup'] });
};

/**
 * Captura de atalho de teclado (Ctrl, Shift, Alt, Win + tecla): converte o evento de teclado no nome que o
 * Electron entende ("Ctrl+Alt+K"). Devolve `''` para só um modificador (espera a tecla principal), `null` para
 * uma tecla sem nome conhecido e `false` para letra/número sozinhos (atrapalhariam a digitação).
 */
const NAMED: Record<string, string> = {
  Space: 'Space',
  Backquote: '`',
  Insert: 'Insert',
  Home: 'Home',
  End: 'End',
  PageUp: 'PageUp',
  PageDown: 'PageDown',
  Pause: 'Pause',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  Delete: 'Delete',
};

export interface KeyLike {
  key: string;
  code: string;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
}

export function accelOf(e: KeyLike): string | null | false {
  if (['Control', 'Alt', 'Shift', 'Meta'].includes(e.key)) return '';
  const mods: string[] = [];
  if (e.ctrlKey) mods.push('Ctrl');
  if (e.altKey) mods.push('Alt');
  if (e.shiftKey) mods.push('Shift');
  if (e.metaKey) mods.push('Super');
  let k: string | null = e.code;
  if (/^Key[A-Z]$/.test(k)) k = k.slice(3);
  else if (/^Digit\d$/.test(k)) k = k.slice(5);
  else if (/^F\d{1,2}$/.test(k)) {
    // F1…F24: o próprio code
  } else if (/^Numpad\d$/.test(k)) k = 'num' + k.slice(6);
  else k = Object.prototype.hasOwnProperty.call(NAMED, k) ? (NAMED[k] as string) : null;
  if (!k) return null;
  if (!mods.length && /^[A-Z0-9]$/.test(k)) return false;
  return [...mods, k].join('+');
}

/**
 * Handlers do domínio `store` (estado), já em TS: `state:get`, `info`, `action`, `chat:get`,
 * `routine:save`, `xp` e `stt:vocab`. Mesmo comportamento das versões de main.js (4203-4212, 2220-2225,
 * 2326-2329, 2433, 2440-2443).
 */
import { PAD, SIZES, STYLES, TYPES } from '../../shared/constants';
import type { AppInfo } from '../../shared/ipc';
import { levelOf } from '../../shared/util/level';
import { filterStateForRenderer } from '../state/filter-state';
import type { SafeStorageLike } from '../services/secrets';
import type { Store } from '../state/store';
import type { IpcRegistry } from './register';

export interface StoreIpcDeps {
  appVersion: () => string;
  userDataPath: () => string;
  /** `licenseApi` da configuração (D5). */
  site: () => string;
  /** Para abrir a assinatura da voz na cópia que vai à janela (T20.14). */
  safeStorage?: SafeStorageLike;
}

export function registerStoreIpc(reg: IpcRegistry, store: Store, deps: StoreIpcDeps): void {
  reg.handle('state:get', () => filterStateForRenderer(store.state, deps.safeStorage));

  reg.handle('info', (): AppInfo => ({
    sizes: SIZES,
    pad: PAD,
    styles: STYLES,
    types: TYPES,
    version: deps.appVersion(),
    dataPath: deps.userDataPath(),
    site: deps.site(),
  }));

  /** O original devolve sempre `undefined`; o efeito aparece pelo push `state`. */
  reg.handle('action', (_e, type, payload) => {
    store.dispatch(type, payload);
    return undefined;
  });

  reg.handle('chat:get', () => store.state.chat);

  reg.handle('routine:save', (_e, list) => {
    store.setRoutines(list);
    return true;
  });

  reg.handle('xp', () => {
    const pet = store.state.pet || { xp: 0 };
    return { ...pet, ...levelOf(pet.xp) };
  });

  reg.handle('stt:vocab', (_e, op) => {
    if (op === 'clear') store.setVocab({});
    return Object.keys((store.state.settings.voice || {}).vocab || {}).length;
  });
}

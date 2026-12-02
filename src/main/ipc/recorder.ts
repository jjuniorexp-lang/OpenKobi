/** Canais `rec:*` do entalho (4.9.21, recorder.js:331-346): o gravador de tela. */
import type { Recorder } from '../services/recorder';
import type { IpcRegistry } from './register';

export function registerRecorderIpc(reg: IpcRegistry, rec: Recorder): void {
  reg.handle('rec:can', () => rec.can());
  reg.handle('rec:start', (_e, o) => rec.start(o));
  reg.handle('rec:stop', () => rec.stop());
  reg.handle('rec:cancel', () => rec.cancel());
  reg.handle('rec:pause', (_e, on) => rec.pause(on));
  reg.handle('rec:mute', (_e, on) => rec.mute(on));
  reg.handle('rec:state', () => rec.state());
  reg.handle('rec:list', () => rec.list());
  reg.handle('rec:open', (_e, name, folder) => rec.open(name, folder));
}

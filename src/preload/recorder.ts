/**
 * Preload das janelas do gravador de tela (`recorder` e `recsel`, T18.13). No original elas usavam
 * `nodeIntegration`; aqui só existem os canais de `RECORDER_CHANNELS`.
 */
import { contextBridge, ipcRenderer } from 'electron';

const on = (ch: string) => (cb: (v: unknown) => void) => {
  ipcRenderer.on(ch, (_e, v) => cb(v));
};

contextBridge.exposeInMainWorld('rec', {
  onGo: on('rec:go'),
  onPause: on('rec:pause'),
  onMute: on('rec:mute'),
  onStop: on('rec:stop'),
  started: (x: unknown) => ipcRenderer.send('rec:started', x),
  chunk: (b: Uint8Array) => ipcRenderer.send('rec:chunk', b),
  stopped: (x: unknown) => ipcRenderer.send('rec:stopped', x),
  selDone: (r: unknown) => ipcRenderer.send('recsel:done', r),
});

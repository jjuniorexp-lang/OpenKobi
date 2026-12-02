import { contextBridge, ipcRenderer, webUtils } from 'electron';
import { buildApi } from './api';

contextBridge.exposeInMainWorld(
  'api',
  buildApi({
    ipcRenderer,
    getPathForFile: (f) => webUtils.getPathForFile(f),
    platform: process.platform,
  }),
);

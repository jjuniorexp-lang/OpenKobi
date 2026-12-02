/**
 * Handlers IPC da música (F7): leitor de mídia, fila e conta Spotify, volume da barra do player e o
 * "abaixar a música enquanto o Kobi ouve" (`duck`). Mesmo comportamento de main.js:2137, 2150-2172, 2234-2238
 * e 4326-4353 do 4.9.8.
 */
import type { SystemVolume } from '../platform/types';
import type { Ducking } from '../services/music/ducking';
import type { MusicService } from '../services/music';
import type { IpcEvent, IpcRegistry } from './register';

export interface MusicIpcDeps {
  music: MusicService;
  ducking: Ducking;
  volume: SystemVolume;
  isMac: boolean;
  desk: { tapKey(vk: number): void };
  openExternal: (url: string) => void;
  /** Abre a janela da fila perto da janela que pediu (ou perto do canto, se não houver). */
  openQueue: (e: IpcEvent) => void;
  closeQueue: () => void;
}

const VK: Record<string, number> = { volup: 0xaf, voldown: 0xae, mute: 0xad };

export function registerMusicIpc(reg: IpcRegistry, d: MusicIpcDeps): void {
  const { music, ducking, volume } = d;
  reg.handle('music:devices', () => music.devices());
  reg.handle('music:transfer', (_e, id) => music.transfer(id));
  reg.handle('music:get', () => music.get());
  reg.on('music:cmd', (_e, c) => {
    const vk = VK[c];
    if (vk !== undefined) {
      d.desk.tapKey(vk);
      if (c !== 'mute') d.desk.tapKey(vk);
      return;
    }
    if (c === 'open') {
      d.openExternal('spotify:');
      return;
    }
    if (['toggle', 'next', 'prev'].includes(c) || /^seek \d+$/.test(c)) music.send(c);
  });
  reg.on('music:queue', (e) => d.openQueue(e));
  reg.handle('music:queueData', () => music.queue());
  reg.on('music:skipTo', (_e, i) => {
    music.skipTo(Math.max(0, Math.min(30, Number(i) || 0)));
  });
  reg.on('queue:close', () => d.closeQueue());
  reg.handle('spotify:status', () => music.status());
  reg.handle('spotify:connect', (_e, id) => music.connect(id));
  reg.handle('spotify:disconnect', () => music.disconnect());
  // barra do player: mexe só no volume do Spotify (mixer do Windows ou pela conta do Spotify); sem Spotify, volume geral
  reg.handle('vol:music', async (_e, set) => {
    const s = set == null ? -1 : Number(set);
    if (!d.isMac) {
      const a = await volume.app('Spotify', s);
      if (a >= 0) return { v: a, src: 'spotify' };
    }
    const w = await music.spVolume(s);
    if (w >= 0) return { v: w, src: 'spotify' };
    return { v: s >= 0 ? await volume.set(s) : await volume.get(), src: 'sistema' };
  });
  reg.on('duck', (_e, on) => {
    if (on) ducking.duckOn();
    else ducking.duckOff(ducking.state.paused ? 900 : 1500);
  });
}

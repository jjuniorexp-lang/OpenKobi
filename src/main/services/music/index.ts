/**
 * Música (conversão de music.js): leitor de mídia do Windows (`reader.ts`) + conta Spotify (`spotify.ts`).
 * Monta os dois com o estado compartilhado e entrega a forma do `module.exports` do original.
 */
import type { MusicNow } from '../../../shared/types/music';
import { createReader, newMusicState, type ReaderDeps } from './reader';
import { createSpotify, type SpotifyDeps } from './spotify';

export { cleanQuery, nrm } from './spotify';
export { parseReaderLine } from './reader';

export type MusicDeps = Omit<ReaderDeps, 'state' | 'isConnected' | 'fetchArt'> &
  Omit<SpotifyDeps, 'state' | 'send' | 'get'>;

export function createMusic(deps: MusicDeps) {
  const state = newMusicState();
  // o leitor e o Spotify dependem um do outro (capa, "send"); a ligação é feita depois que os dois existem
  const link: { send: (c: string) => void; get: () => MusicNow } = {
    send: () => {},
    get: () => state.now,
  };
  const spotify = createSpotify({
    ...deps,
    state,
    send: (c) => link.send(c),
    get: () => link.get(),
  });
  const reader = createReader({
    ...deps,
    state,
    isConnected: spotify.isConnected,
    fetchArt: (j) => void spotify.fetchArt(j),
  });
  link.send = reader.send;
  link.get = reader.get;
  return {
    start: reader.start,
    stop: reader.stop,
    send: reader.send,
    get: reader.get,
    status: spotify.status,
    connect: spotify.connect,
    disconnect: spotify.disconnect,
    queue: spotify.queue,
    skipTo: spotify.skipTo,
    playSearch: spotify.playSearch,
    resume: spotify.resume,
    devices: spotify.devices,
    transfer: spotify.transfer,
    setWebSearch: spotify.setWebSearch,
    spVolume: spotify.spVolume,
  };
}
export type MusicService = ReturnType<typeof createMusic>;

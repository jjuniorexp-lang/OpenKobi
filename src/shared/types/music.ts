/** Música: objeto `now` do music.js (AUDITORIA §6.3-6.4). Campos do music.ps1 + `art` + `connected`. */
export interface MusicNow {
  ok?: boolean;
  app?: string;
  title?: string;
  artist?: string;
  album?: string;
  /** 4 = tocando, 5 = pausado (valor do Windows e do Mac). */
  status?: number;
  pos?: number;
  dur?: number;
  upd?: number;
  key?: string;
  art?: string | null;
  connected?: boolean;
  /** Só no Mac. */
  artMac?: string;
  id?: string;
}

/** Comandos de `music:cmd` (string livre no original). */
export type MusicCmd = string;

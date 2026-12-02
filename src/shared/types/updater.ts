/** Status do updater (push `upd`, `upd:status`; updater.js:18-31). */
export interface LatestJson {
  version?: string;
  macVersion?: string;
  date?: string;
  url?: string;
  sha512?: string;
  sha256?: string;
  urlMacArm64?: string;
  macArm64Sha512?: string;
  macArm64Sha256?: string;
  urlMacX64?: string;
  macX64Sha512?: string;
  macX64Sha256?: string;
  /** 4.9.21: versão e AppImage do Linux. Kobi-ts: o AppImage só é trocado com `linuxSha512`/`linuxSha256` (T17.2). */
  linuxVersion?: string;
  urlLinux?: string;
  linuxSha512?: string;
  linuxSha256?: string;
  page?: string;
  notes?: string[];
  [key: string]: unknown;
}

export interface UpdaterStatus {
  current: string;
  /** O `latest.json` lido do servidor (inteiro). */
  latest: LatestJson | null;
  available: boolean;
  checking: boolean;
  lastCheck: number;
  error: string;
  downloading: boolean;
  pct: number;
  /** Há `updateFeed` configurado? */
  feed: boolean;
  /** `kobi.changelog` do package.json. */
  history: unknown[];
}

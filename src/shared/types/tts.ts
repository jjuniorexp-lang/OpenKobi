/** Status do TTS Piper (push `tts`, `tts:status`; tts.js:56-72). */
export interface TtsVoice {
  ready: boolean;
  name?: string;
  file?: string;
  desc?: string;
  url?: string;
  [key: string]: unknown;
}

/** Instalação em andamento (`job`). */
export interface TtsJob {
  busy: boolean;
  status: string;
  pct: number;
  error: string;
}

export interface TtsStatus {
  engineReady: boolean;
  voices: Record<string, TtsVoice>;
  job: TtsJob;
}

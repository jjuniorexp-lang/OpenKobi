/** Servidor do celular (phone.js; main.js:2366 `phone:info`). */
export interface PhoneSeen {
  ics: number;
  icsDevice: string;
  page: number;
  pageDevice: string;
  mic: number;
  https: boolean;
}

export interface PhoneInfo {
  page: string;
  mic: string;
  ics: string;
  icsHttp: string;
  qrPage: string;
  qrMic: string;
  qrIcs: string;
  ip: string;
  enabled: boolean;
  seen: PhoneSeen;
}

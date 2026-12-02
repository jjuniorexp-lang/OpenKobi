/**
 * Filtra campos sensíveis do `State` antes de enviá-lo ao renderer (D7, T16.3, SEGURANCA.md S16):
 * remove tokens (`phone.token`, `gcal.ics`, `integr.*.token`), `mail.passEnc` e eventual campo legado `license`.
 */
import type { MailSettings, Settings } from '../../shared/types/settings';
import type { State } from '../../shared/types/state';
import { revealVoiceprints, type SafeStorageLike } from '../services/secrets';

export function filterStateForRenderer(s: State, ss?: SafeStorageLike): State {
  const st = s.settings;
  const { todoist, ha, telegram, smartlife } = st.integr;
  const mail: MailSettings = {
    ...st.mail,
    passEnc: '',
    connected: !!st.mail.passEnc,
  };
  // data.json antigo pode ainda conter `license`: nunca expõe ao renderer
  const { license: _dropped, ...baseSettings } = st as Settings & { license?: unknown };
  void _dropped;
  const filteredSettings: Settings = {
    ...baseSettings,
    phone: { ...st.phone, token: '' },
    gcal: { ...st.gcal, ics: '', configured: !!st.gcal.ics },
    integr: {
      ...st.integr,
      todoist: { token: '', configured: !!todoist?.token },
      ha: { url: ha?.url || '', token: '', configured: !!ha?.token },
      telegram: {
        token: '',
        chatId: telegram?.chatId || '',
        configured: !!telegram?.token,
      },
      ...(smartlife
        ? {
            smartlife: {
              ...smartlife,
              accessToken: '',
              refreshToken: '',
              configured: !!smartlife.refreshToken,
            },
          }
        : {}),
    },
    mail,
    // T20.14: aberta só na cópia que vai às janelas; sem o safeStorage, não vai
    ...(st.voice?.voiceprints
      ? { voice: { ...st.voice, voiceprints: revealVoiceprints(st.voice.voiceprints, ss) as never } }
      : {}),
  };
  return { ...s, settings: filteredSettings };
}

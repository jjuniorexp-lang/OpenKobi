/**
 * Handlers IPC do domínio `kobi` migrados na F5: atualização (`upd:*`), voz neural (`tts:*`), volume do
 * sistema (`vol:get`, `vol:set`) e fala do macOS (`mac:say`, `mac:sayStop`). Mesmo comportamento de
 * main.js:2196-2209, 2226, 2248-2250 do 4.9.8. Os demais canais do domínio migram nas fases F8-F10.
 */
import type { UpdaterService } from '../services/updater';
import type { SystemVolume } from '../platform/types';
import type { MacApi } from '../platform/mac/mac';
import type { TtsService } from '../services/tts';
import type { IpcRegistry } from './register';

export interface ServicesIpcDeps {
  updater: UpdaterService;
  tts: TtsService;
  volume: SystemVolume;
  mac: Pick<MacApi, 'say' | 'sayStop' | 'voices'>;
  /** `toPanel("tts", tts.status())`: manda o status à janela do painel. */
  pushTtsStatus: () => void;
  /** Avisos públicos do servidor configurado (`news:get`). */
  news?: (() => Promise<unknown>) | undefined;
}

/**
 * 4.9.25 (main.js:3987): o progresso do download da voz vai no máximo a cada ~350 ms (ou quando o estado muda);
 * antes ia um aviso por pedaço baixado e a tela piscava.
 */
export function ttsPusher(
  status: () => unknown,
  send: (s: unknown) => void,
  now: () => number = Date.now,
): () => void {
  let at = 0,
    key = '';
  return () => {
    const s = status();
    const j = ((s as { job?: Record<string, unknown> }).job || {}) as Record<string, unknown>;
    const k = [j['busy'], j['status'], j['error']].join('|');
    const t = now();
    if (k === key && t - at < 350) return;
    key = k;
    at = t;
    send(s);
  };
}

export function registerServicesIpc(reg: IpcRegistry, d: ServicesIpcDeps): void {
  reg.handle('tts:status', () => d.tts.status());
  reg.on('tts:install', (_e, id) => void d.tts.install(id, d.pushTtsStatus));
  reg.handle('tts:synth', async (_e, text, id, ls) => {
    try {
      return await d.tts.synth(text, id, ls as number | undefined);
    } catch (err) {
      // 4.9.21: devolve o motivo (antes `null`) para a tela mostrar por que a voz neural falhou
      return { error: String((err as Error | undefined)?.message || err) };
    }
  });
  reg.handle('upd:status', () => d.updater.status());
  reg.handle('upd:check', () => d.updater.check(true));
  reg.on('upd:install', () => void d.updater.install());
  reg.handle('vol:get', () => d.volume.get());
  reg.handle('vol:set', (_e, p) => d.volume.set(p));
  // 4.9.21: escolhe a voz do Mac; o nome passa só com letras, números, espaço, ( ) . -
  reg.handle('mac:say', (_e, t, rate, voice) =>
    d.mac.say(t, rate, voice ? String(voice).replace(/[^\w ().-]/g, '') : undefined),
  );
  reg.handle('mac:voices', () => d.mac.voices()); // 4.9.21: vozes do Mac, português primeiro
  reg.on('mac:sayStop', () => d.mac.sayStop());
  reg.handle('news:get', () => (d.news ? d.news() : Promise.resolve({ error: 'offline' })));
}

export interface KobiAppIpcDeps {
  /** O entalho (`notch(msg)`). */
  notch: (m: Record<string, unknown>) => void;
  apply: (t: string, p?: unknown) => void;
  settings: () => { notch?: boolean; notchName?: string };
  openPanel: (tab?: string) => void;
  openSettings: (tab?: string) => void;
  closeOnboarding: () => void;
  sysInfo: () => Promise<unknown>;
  capturePanel?: (sender: unknown, opts?: unknown) => Promise<unknown>;
  quit: () => void;
  setTimeout: (fn: () => void, ms: number) => unknown;
}

/**
 * Handlers do domínio `kobi` ligados às janelas (F10): fim do onboarding, falar e humor do Kobi, sair, abrir
 * painel/configurações e o uso do PC. Mesmo comportamento de `kobiIpc` do main.js (registrados no meio dele).
 */
export function registerKobiAppIpc(reg: IpcRegistry, d: KobiAppIpcDeps): void {
  reg.on('onboard:done', () => {
    d.apply('settings', { onboarded: true });
    d.closeOnboarding();
    d.openPanel('home');
    d.setTimeout(
      () =>
        d.notch({
          reply: {
            text: `Oba! Eu sou o ${d.settings().notchName || 'OpenKobi'} e já estou aqui em cima. Passe o mouse em mim! 💚`,
            mood: 'love',
          },
        }),
      1200,
    );
  });
  reg.on('kobi:say', (_e, msg) => d.notch({ reply: msg }));
  reg.on('kobi:talk', () => {
    if (!d.settings().notch) d.apply('settings', { notch: true });
    d.setTimeout(() => d.notch({ talk: true }), 300);
  });
  reg.on('app:quit', () => d.quit());
  reg.on('onboard:close', () => d.closeOnboarding());
  reg.on('kobi:mood', (_e, m) => d.notch({ mood: m }));
  reg.on('panel:open', (_e, tab) => d.openPanel(tab as string | undefined));
  reg.on('widgets:open', (_e, tab) => d.openSettings(tab as string | undefined));
  reg.handle('sysinfo', () => d.sysInfo() as never);
  reg.handle('panel:capture', (e, opts) =>
    (d.capturePanel ? d.capturePanel(e.sender, opts) : Promise.resolve({ ok: false })) as never,
  );
}

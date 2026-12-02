/**
 * Handlers IPC da voz no main e das teclas (F9): voz na nuvem (`stt:*`), porta do servidor local, pausa da voz,
 * "ouvi" para o painel, tecla frontal e "segurar o microfone com o mouse". Mesmo comportamento de main.js do 4.9.8.
 */
import type { Hotkeys } from '../services/hotkeys';
import type { LocalAssets } from '../services/local-assets';
import type { SttService } from '../services/stt';
import type { IpcRegistry } from './register';

export interface VoiceIpcDeps {
  stt: SttService;
  localAssets: Pick<LocalAssets, 'port'>;
  hotkeys: Pick<Hotkeys, 'setHotkey' | 'holdMouse'>;
  notch: (m: Record<string, unknown>) => void;
  toPanel: (ch: string, msg: unknown) => void;
  /** Grava `userData/voz-log.txt` (para o suporte pedir ao cliente). */
  writeVoiceLog: (text: string) => void;
}

/**
 * 4.9.25 (`voice:log`), com a D20.6: guarda só o estado da escuta. Dos eventos fica o momento e o nome; o detalhe
 * (`d`), que leva o que a pessoa falou e o que o assistente respondeu, é descartado aqui, no main. `null` = não é o
 * registro esperado.
 */
export function cleanVoiceLog(text: string): string | null {
  let j: Record<string, unknown>;
  try {
    j = JSON.parse(text) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (!j || typeof j !== 'object') return null;
  const events = Array.isArray(j['eventos']) ? (j['eventos'] as Record<string, unknown>[]) : [];
  return JSON.stringify(
    {
      em: j['em'],
      config: j['config'] ?? null,
      estado: j['estado'] ?? null,
      eventos: events.slice(-200).map((e) => ({ t: e?.['t'], ev: String(e?.['ev']).slice(0, 40) })),
    },
    null,
    1,
  ).slice(0, 300000);
}

export function registerVoiceIpc(reg: IpcRegistry, d: VoiceIpcDeps): void {
  const { stt } = d;
  reg.handle('stt:cloud', (_e, bytes, name) => stt.sttCloud(bytes as Uint8Array, name) as never);
  reg.handle('stt:which', () => stt.sttProvider());
  reg.on('stt:warm', () => stt.sttWarm());
  reg.handle('stt:fix', (_e, text, name, mode) =>
    stt.sttFix(text, name, mode as string | undefined),
  );
  reg.on('hold:mouse', () => d.hotkeys.holdMouse());
  reg.handle('voice:port', () => d.localAssets.port());
  reg.on('voice:log', (_e, t) => {
    const clean = cleanVoiceLog(String(t || ''));
    if (clean) d.writeVoiceLog(clean);
  });
  reg.on('voice:pause', (_e, on) => d.notch({ voicePause: !!on }));
  reg.on('voice:heard', (_e, t) => d.toPanel('heard', t));
  reg.handle('hotkey:set', (_e, acc) => d.hotkeys.setHotkey(acc as string | undefined));
}

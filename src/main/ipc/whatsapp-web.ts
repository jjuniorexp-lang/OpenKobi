/** Canais `waweb:*` do WhatsApp no Kobi (4.9.21, main.js:3155-3171). */
import type { WaWeb } from '../services/whatsapp-web';
import type { IpcRegistry } from './register';

export function registerWaWebIpc(reg: IpcRegistry, wa: WaWeb): void {
  // ligar mostra a janela com o QR; desligar fecha e sai da conta
  reg.handle('waweb:status', () => wa.status());
  reg.handle('waweb:on', (_e, on) => wa.setOn(on));
  reg.on('waweb:show', () => wa.show());
  // 4.9.22: botão "Transcrever" da notificação de áudio
  reg.handle('wa:transcribe', (_e, name) => wa.transcribe(name));
}

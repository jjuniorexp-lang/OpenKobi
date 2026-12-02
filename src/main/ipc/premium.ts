/**
 * Canais da voz J.A.R.V.I.S. (4.9.22, main.js:3750-3868): falar, parar, "a fala já está no cache?", saldo e compra.
 * Sem os canais do dono (`premium:setKey/voices/log/clearCache`, ADR 017): `premium:hasKey` responde sempre `false`
 * (não há chave do provedor no app), e a voz só fala pelo servidor.
 */
import type { Premium, WcLike } from '../services/premium';
import type { VozContaService } from '../services/premium/conta';
import type { IpcRegistry } from './register';

export function registerPremiumIpc(
  reg: IpcRegistry,
  d: {
    premium: Premium;
    conta: VozContaService;
    /** `settings.voice` (voz e velocidade escolhidas). */
    voice: () => { premiumVoice?: string; premiumSpeed?: number } | undefined;
  },
): void {
  reg.handle('premium:speak', (e, id, text, voice, speed) => {
    // a janela que pediu recebe o áudio em pedaços (`premium:ev`); nunca joga erro
    void d.premium.speak(e.sender as WcLike, String(id), text, voice, speed);
    return true;
  });
  reg.handle('premium:stop', (_e, id) => d.premium.stop(String(id)));
  // a fala da rotina já foi gerada (está no cache)? o entalho espera por ela em vez de cair na voz normal
  reg.handle('premium:ready', (_e, text) => {
    const v = d.voice() || {};
    return d.premium.ready(text, v.premiumVoice || d.premium.DEFAULT_VOICE, v.premiumSpeed || 1);
  });
  reg.handle('premium:hasKey', () => false);
  reg.handle('voz:conta', () => d.conta.conta());
  reg.handle('voz:comprar', (_e, pacote) => d.conta.comprar(pacote));
  // ADR 018: botão "Limpar áudios" nas Configurações (canal próprio, fora dos 4 do dono ADR 017)
  reg.handle('voz:limparCache', () => d.premium.clearCache());
}

/**
 * Handlers IPC do domínio `phone` (F6): `phone:info`, `phone:firewall`, `phone:fwcheck`, `phone:toggle`,
 * `gcal:sync` e `gcal:add`. Mesmo comportamento de main.js:2366-2427 do 4.9.8. O firewall só é aberto
 * quando o usuário clica (o Windows pede o UAC).
 */
import type { PhoneInfo } from '../../shared/types/phone';
import type { Firewall } from '../platform/win/firewall';
import type { PhoneService } from '../services/phone/server';
import type { Store } from '../state/store';
import type { IpcRegistry } from './register';

export interface PhoneIpcDeps {
  store: Store;
  phone: PhoneService;
  firewall: Firewall;
  openExternal: (url: string) => void;
}

export function registerPhoneIpc(reg: IpcRegistry, d: PhoneIpcDeps): void {
  const { store, phone } = d;
  reg.handle('phone:info', async () => {
    const u = phone.urls();
    return {
      ...u,
      qrPage: await phone.qr(u.page),
      qrMic: await phone.qr(u.mic),
      qrIcs: await phone.qr(u.ics),
      ip: phone.lanIP(),
      enabled: !!store.state.settings.phone.enabled,
      seen: phone.status(),
    } as PhoneInfo;
  });
  // libera as portas do celular no Firewall do Windows (o próprio Windows pede a confirmação do usuário)
  reg.handle('phone:firewall', () => d.firewall.open());
  reg.handle('phone:fwcheck', () => d.firewall.check());
  reg.handle('phone:toggle', (_e, on) => {
    store.dispatch('settings', { phone: { enabled: !!on } });
    if (on) phone.start();
    else {
      phone.stop();
      void d.firewall.close?.();
    }
    return true;
  });
  reg.handle('gcal:sync', () => phone.syncGoogle());
  reg.on('gcal:add', (_e, id) => {
    const t = store.state.tasks.find((x) => x.id === id);
    if (t) d.openExternal(phone.googleAddUrl(t));
  });
}

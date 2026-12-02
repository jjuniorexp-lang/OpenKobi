/**
 * Handlers IPC das notificações do Windows e da resposta do WhatsApp (F7). Mesmo comportamento de
 * main.js:2150-2162 e 4364-4369 do 4.9.8.
 */
import type { NotificationsService } from '../services/notifications';
import type { IpcRegistry } from './register';

export interface NotifsIpcDeps {
  notifications: NotificationsService;
  openExternal: (url: string) => void;
}

export function registerNotifsIpc(reg: IpcRegistry, d: NotifsIpcDeps): void {
  const n = d.notifications;
  reg.handle('notif:apps', () => n.appsList());
  reg.on('notif:open', (_e, x) => {
    try {
      n.openNotif(x as never);
    } catch {
      // notificação sem os campos esperados: ignora, como o original
    }
  });
  reg.handle('wa:reply', (_e, name, text, phone) => n.waReply(name, text, phone));
  reg.handle('notifs:get', () => n.getNotifs());
  reg.on('notifs:open', (_e, x) => {
    if (x) n.openNotif(x as never);
  });
  reg.on('notifs:settings', () => d.openExternal('ms-settings:privacy-notifications'));
}

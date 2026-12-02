/** Notificações do Windows (notifs.ps1, main.js:4524-4732). */
export interface NotifItem {
  id: string;
  app: string;
  aumid: string;
  title: string;
  body: string;
  time: number;
}

/** Push `notifs` e retorno de `notifs:get`. */
export interface NotifsPayload {
  access: string;
  items: NotifItem[];
}

export type NotifFilter = 'all' | 'wa+mail' | 'wa' | 'mail';

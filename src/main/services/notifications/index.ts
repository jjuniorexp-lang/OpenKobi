/**
 * Notificações do Windows e WhatsApp (conversão de main.js:4524-4732). Lê a central de notificações por um
 * PowerShell residente (`notifs.ps1`, `UserNotificationListener`), manda ao widget de notificações e, se o
 * usuário escolheu, mostra as novas no entalho. `waReply` responde o WhatsApp abrindo a conversa pelo NÚMERO
 * e, no Windows com o app instalado, aperta Enter. Só o Windows lê notificações; no Mac nada é lançado.
 */
import { spawn as nodeSpawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import fs from 'node:fs';
import type { NotchMessage } from '../../../shared/types/notch';
import type { NotifItem, NotifsPayload } from '../../../shared/types/notifs';
import type { Contact } from '../../../shared/types/state';
import { OTHER } from '../../../shared/endpoints';
import { createToastAvatar, type ToastAvatar } from './toast-avatar';

export interface NotchNotifsCfg {
  on?: boolean;
  apps?: string[];
  preview?: boolean;
}

export interface NotificationsDeps {
  /** `settings.notchCfg.notifs`. */
  cfg: () => NotchNotifsCfg | undefined;
  /** `settings.notch`. */
  notchOn: () => boolean;
  /** Há algum widget do tipo `notifs`? */
  hasNotifsWidget: () => boolean;
  /** Manda o estado aos widgets de notificações (push `notifs`). */
  sendToWidgets: (n: NotifsPayload) => void;
  notch: (m: NotchMessage) => void;
  /** Caminho de `notifs.ps1`. */
  scriptPath: string;
  pid: number;
  spawn?: typeof nodeSpawn;
  fs?: Pick<typeof fs, 'readFileSync'>;
  now?: () => number;
  // --- WhatsApp ---
  contacts: () => Contact[] | undefined;
  /** `store.upsertContactPhone(found, name, tel)`: atualiza ou cria o contato, grava e transmite. */
  upsertContactPhone: (found: Contact | undefined, name: string, tel: string) => Contact;
  openExternal: (url: string) => void;
  /** `app.getApplicationNameForProtocol("whatsapp://")` (vazio se o WhatsApp de PC não está instalado). */
  appForProtocol: (p: string) => string;
  platform: string;
  desk: { available(): boolean; foregroundTitle(): string; pressKey(vk: number): void };
  wait?: (ms: number) => Promise<void>;
  /** 4.9.21: WhatsApp no Kobi (T18.15); `ready()` = ligado e conectado. */
  waWeb: {
    ready(): boolean;
    /** 4.9.22: ligado nas Configurações (mesmo dormindo, sob demanda). */
    enabled(): boolean;
    ensure(): Promise<boolean>;
    idle(): void;
    reply(name: string, text: string): Promise<{ ok: boolean; text: string }>;
  };
  openPanel: (tab: string) => void;
  /** 4.9.22: foto de quem mandou pelo histórico de notificações do Windows. */
  toast?: ToastAvatar;
}

export const waNorm = (s: unknown): string =>
  String(s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Telefone para o WhatsApp: só dígitos, sem zeros à esquerda, com 55 se vier só DDD+número; `''` se inválido. */
export function waPhone(s: unknown): string {
  let d = String(s || '')
    .replace(/\D/g, '')
    .replace(/^0+/, '');
  if (d.length === 10 || d.length === 11) d = '55' + d;
  return d.length >= 12 && d.length <= 13 ? d : '';
}

export function createNotifications(deps: NotificationsDeps) {
  const io = deps.fs ?? fs;
  const doSpawn = deps.spawn ?? nodeSpawn;
  const clock = deps.now ?? Date.now;
  const wait = deps.wait ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const toast = deps.toast ?? createToastAvatar({ platform: deps.platform, env: process.env });

  let notifProc: ChildProcessWithoutNullStreams | null = null;
  let notifs: NotifsPayload = { access: 'Pending', items: [] };
  let notifSeen: Set<string> | null = null;
  const notifApps = new Set<string>();

  /** Liga ou desliga o leitor conforme haja widget de notificações ou o entalho precise. */
  function syncNotifWatcher(): void {
    const nc = deps.cfg() || {};
    // 4.9.21: só o Windows lê notificações (no Linux também não)
    const need =
      deps.platform === 'win32' && (deps.hasNotifsWidget() || (!!nc.on && deps.notchOn()));
    if (need && !notifProc) {
      let script: string;
      try {
        script = String(io.readFileSync(deps.scriptPath, 'utf8')).replace(
          '__PPID__',
          String(deps.pid),
        );
      } catch {
        return; // notifs.ps1 ausente
      }
      const enc = Buffer.from(script, 'utf16le').toString('base64');
      const p = doSpawn(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', enc],
        { windowsHide: true },
      ) as ChildProcessWithoutNullStreams;
      notifProc = p;
      let buf = '';
      p.stdout.setEncoding('utf8');
      p.stdout.on('data', (d: string) => {
        buf += d;
        let i: number;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i).trim();
          buf = buf.slice(i + 1);
          if (!line.startsWith('{')) continue;
          try {
            const j = JSON.parse(line) as { access: string; items?: NotifItem | NotifItem[] };
            const items = (Array.isArray(j.items) ? j.items : j.items ? [j.items] : []).filter(
              (n) => !/deskwidgets|electron/i.test(n.app || ''),
            );
            notifs = { ...j, items } as NotifsPayload;
            deps.sendToWidgets(notifs);
            notchNotifs(items);
          } catch {
            // linha com JSON ruim: ignora
          }
        }
      });
      p.on('exit', () => {
        notifProc = null;
      });
    } else if (!need && notifProc) {
      notifProc.kill();
      notifProc = null;
    }
  }

  /** Notificações novas dos apps escolhidos aparecem no entalho. */
  function notchNotifs(items: NotifItem[]): void {
    for (const n of items) if (n.app) notifApps.add(n.app);
    if (!notifSeen) {
      notifSeen = new Set(items.map((n) => n.id));
      return; // na 1ª leitura só marca o que já existia
    }
    const seen = notifSeen;
    const nc = deps.cfg() || {};
    if (!nc.on) {
      items.forEach((n) => seen.add(n.id));
      return;
    }
    const allow = (nc.apps || []).map((a) => a.toLowerCase());
    for (const n of items) {
      if (seen.has(n.id)) continue;
      seen.add(n.id);
      if (clock() - (n.time || 0) > 60000) continue; // só as de agora
      if (allow.length && !allow.some((a) => (n.app || '').toLowerCase().includes(a))) continue;
      if (deps.waWeb.ready() && /whatsapp/i.test(n.app || '')) continue; // já chega pelo WhatsApp no Kobi (sem repetir)
      const base = {
        id: n.id,
        app: n.app,
        title: n.title,
        body: nc.preview === false ? '' : n.body,
        aumid: n.aumid,
      };
      // 4.9.22: WhatsApp do Windows: busca a foto de quem mandou no histórico de notificações (sem precisar do
      // "WhatsApp no Kobi")
      if (/whatsapp/i.test(n.app || '') && n.title) {
        const isPic = /📷|foto|imagem|photo|figurinha|sticker/i.test(String(n.body || ''));
        void Promise.all([
          toast.avatar(n.title).catch(() => ''),
          isPic ? toast.pic(n.title).catch(() => '') : '',
        ]).then(([icon, pic]) => deps.notch({ notif: { ...base, icon, pic } }));
      } else deps.notch({ notif: base });
    }
  }

  /** Responde o WhatsApp: abre a conversa pelo número (`whatsapp://send?phone=…&text=…`) e, se der, aperta Enter. */
  async function waReply(name0: unknown, text0: unknown, phone?: unknown) {
    const name = String(name0 || '')
      .replace(/\s*\(\d+ mensage[nm]s?\)\s*$/i, '')
      .trim()
      .slice(0, 80);
    const text = String(text0 || '')
      .trim()
      .slice(0, 1000);
    if (!name || !text) return { ok: false, text: 'Faltou a mensagem.' };
    if (deps.waWeb.enabled() && (await deps.waWeb.ensure())) {
      const r = await deps.waWeb.reply(name, text);
      deps.waWeb.idle();
      return r;
    } // WhatsApp no Kobi: conversa exata, sem número (liga na hora se estava dormindo)
    const L = deps.contacts() || [];
    const q = waNorm(name);
    let c = L.find((x) => waNorm(x.name) === q);
    if (!phone && !(c && c.phone)) {
      // 4.9.21: sem o WhatsApp no Kobi e sem contato salvo: não pede número, explica como ligar
      deps.openPanel('phone');
      return {
        ok: false,
        text: 'Para responder pelo entalho, ligue o "WhatsApp no OpenKobi" em Celular (é só escanear o QR uma vez). Abri a tela para você.',
      };
    }
    if (phone) {
      const tel = waPhone(phone);
      if (!tel)
        return {
          ok: false,
          needPhone: true,
          text: 'Esse número não parece certo. Use DDD + número, ex.: 11 91234-5678.',
        };
      c = deps.upsertContactPhone(c, name, tel);
    }
    if (!c || !c.phone)
      return {
        ok: false,
        needPhone: true,
        text: `Qual o WhatsApp de ${name}? (só na primeira vez)`,
      };
    const hasApp = (() => {
      try {
        return !!deps.appForProtocol('whatsapp://');
      } catch {
        return false;
      }
    })();
    const t = encodeURIComponent(text);
    if (!hasApp) {
      deps.openExternal(`${OTHER.whatsappWebSend}${c.phone}&text=${t}`);
      return {
        ok: true,
        text: `Abri o WhatsApp Web com a mensagem para ${name}. É só apertar Enviar.`,
      };
    }
    deps.openExternal(`whatsapp://send?phone=${c.phone}&text=${t}`);
    if (deps.platform !== 'win32' || !deps.desk.available())
      return {
        ok: true,
        text: `Abri a conversa com ${name} com a mensagem pronta. É só apertar Enviar.`,
      };
    for (let i = 0; i < 16; i++) {
      await wait(500);
      if (/whatsapp/i.test(deps.desk.foregroundTitle())) {
        await wait(1300); // a conversa carregar com o texto
        if (!/whatsapp/i.test(deps.desk.foregroundTitle())) break;
        deps.desk.pressKey(0x0d);
        return { ok: true, text: `Mandei para ${name} no WhatsApp ✅` };
      }
    }
    return {
      ok: true,
      text: `Abri a conversa com ${name} com a mensagem pronta, mas não consegui apertar Enviar sozinho. Aperta Enviar lá.`,
    };
  }

  /** Clique numa notificação: WhatsApp abre `whatsapp://`; o resto abre o app pelo AUMID. */
  function openNotif(n: { app?: string; title?: string; body?: string; aumid?: string }): void {
    const text = `${n.app} ${n.title} ${n.body}`;
    if (/whatsapp/i.test(text) && /whatsapp/i.test(n.app || '')) {
      deps.openExternal('whatsapp://');
      return;
    }
    if (n.aumid && /^[\w.!\-{}\\]+$/.test(n.aumid)) {
      doSpawn('explorer.exe', ['shell:AppsFolder\\' + n.aumid], {
        detached: true,
        stdio: 'ignore',
      }).unref();
    }
  }

  return {
    syncNotifWatcher,
    notchNotifs,
    waReply,
    openNotif,
    /** Para o leitor (no encerramento do app). */
    stop: (): void => {
      if (notifProc) notifProc.kill();
    },
    getNotifs: (): NotifsPayload => notifs,
    /** `notif:apps`: religa o leitor se precisar e devolve os apps vistos, em ordem. */
    appsList: (): string[] => {
      syncNotifWatcher();
      return [...notifApps].sort();
    },
  };
}
export type NotificationsService = ReturnType<typeof createNotifications>;

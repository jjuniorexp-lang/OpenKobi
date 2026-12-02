/**
 * E-mail (conversão de email.js): lê a caixa de entrada por IMAP (Gmail, Yahoo, iCloud, Outlook…) com
 * "senha de app". A senha fica cifrada com `safeStorage`, nunca em texto puro no `data.json`.
 * Só lê (não apaga, não envia, não marca como lido). Nenhum login acontece sem o usuário pedir.
 */
import { createRequire } from 'node:module';
import { OTHER } from '../../../shared/endpoints';
import type { MailSettings } from '../../../shared/types/settings';
import type { SafeStorageLike } from '../secrets';

export const PROVIDERS: Record<
  string,
  { host: string; port: number; label: string; help: string }
> = {
  gmail: { host: 'imap.gmail.com', port: 993, label: 'Gmail', help: OTHER.appPasswords.google },
  yahoo: { host: 'imap.mail.yahoo.com', port: 993, label: 'Yahoo', help: OTHER.appPasswords.yahoo },
  icloud: { host: 'imap.mail.me.com', port: 993, label: 'iCloud', help: OTHER.appPasswords.apple },
  outlook: {
    host: 'outlook.office365.com',
    port: 993,
    label: 'Outlook / Hotmail',
    help: OTHER.appPasswords.microsoft,
  },
};

/** O mínimo que o serviço usa do `imapflow` (a biblioteca real é carregada só na hora de conectar). */
export interface ImapClient {
  on(event: string, cb: (...a: unknown[]) => void): void;
  connect(): Promise<void>;
  logout(): Promise<void>;
  status(box: string, q: Record<string, boolean>): Promise<{ messages: number; unseen: number }>;
  getMailboxLock(box: string): Promise<{ release(): void }>;
  search(q: Record<string, unknown>, o: { uid: boolean }): Promise<number[] | false>;
  fetch(range: string, q: Record<string, unknown>): AsyncIterable<{ uid: number }>;
  fetchOne(
    seq: string,
    q: Record<string, unknown>,
    o: { uid: boolean },
  ): Promise<
    | {
        uid?: number;
        envelope: { from?: { name?: string; address?: string }[]; subject?: string; date?: Date };
        flags?: Set<string>;
        source: Buffer;
      }
    | false
  >;
  mailbox: { exists: number };
}
export type ImapClientCtor = new (opts: Record<string, unknown>) => ImapClient;
export type MailParser = (src: Buffer) => Promise<{ text?: string; html?: unknown }>;
/** O pedaço do `nodemailer` que o envio usa. */
export interface Mailer {
  createTransport(o: Record<string, unknown>): {
    sendMail(m: Record<string, unknown>): Promise<unknown>;
  };
}

export interface EmailDeps {
  /** `settings.mail` atual. */
  mail: () => Partial<MailSettings>;
  /** `apply("settings", …)` do store. */
  applySettings: (patch: Record<string, unknown>) => void;
  safeStorage: SafeStorageLike;
  /** Injetáveis nos testes; por padrão carregam `imapflow` e `mailparser` sob demanda. */
  ImapFlow?: () => ImapClientCtor;
  simpleParser?: () => MailParser;
  /** 4.9.21 (T18.19): por padrão carrega o `nodemailer` sob demanda. */
  nodemailer?: () => Mailer;
  now?: () => number;
}

export interface MailItem {
  uid: number;
  from: string;
  subject: string;
  date: Date | undefined;
  seen: boolean | undefined;
  snippet: string;
}

const nodeRequire = createRequire(import.meta.url ?? __filename);
const clean = (s: unknown): string =>
  String(s || '')
    .replace(/\s+/g, ' ')
    .trim();

/** Servidor de envio de cada provedor (4.9.21, email.js:229-234). */
export const SMTP: Record<string, string> = {
  gmail: 'smtp.gmail.com',
  yahoo: 'smtp.mail.yahoo.com',
  icloud: 'smtp.mail.me.com',
  outlook: 'smtp-mail.outlook.com',
};

export function guessProvider(user: unknown): string {
  const d = String(user || '').split('@')[1] || '';
  if (/gmail|googlemail/.test(d)) return 'gmail';
  if (/yahoo/.test(d)) return 'yahoo';
  if (/icloud|me\.com|mac\.com/.test(d)) return 'icloud';
  if (/outlook|hotmail|live|msn/.test(d)) return 'outlook';
  return 'gmail';
}

export function createEmail(deps: EmailDeps) {
  const now = deps.now ?? Date.now;
  const getImap =
    deps.ImapFlow ??
    ((): ImapClientCtor => (nodeRequire('imapflow') as { ImapFlow: ImapClientCtor }).ImapFlow);
  const getParser =
    deps.simpleParser ??
    ((): MailParser => (nodeRequire('mailparser') as { simpleParser: MailParser }).simpleParser);
  /** Última lista mostrada (para "lê o e-mail 2"). */
  let last: MailItem[] = [];

  function getPass(): string {
    const enc = deps.mail().passEnc;
    if (!enc) return '';
    try {
      return deps.safeStorage.decryptString(Buffer.from(enc, 'base64'));
    } catch {
      return ''; // cifra de outro usuário/máquina: tratado como "não conectado"
    }
  }

  async function withClient<T>(
    fn: (c: ImapClient) => Promise<T>,
    override?: { user: string; pass: string; provider: string; host?: string; port?: number },
  ): Promise<T> {
    const ImapFlow = getImap();
    const c = override || deps.mail();
    const P = PROVIDERS[c.provider as string] || (PROVIDERS['gmail'] as (typeof PROVIDERS)[string]);
    const pass = override ? override.pass : getPass();
    if (!c.user || !pass) throw new Error('E-mail não conectado');
    const client = new ImapFlow({
      host: c.host || P.host,
      port: c.port || P.port,
      secure: true,
      auth: { user: c.user, pass },
      logger: false,
      emitLogs: false,
      socketTimeout: 30000,
    });
    client.on('error', () => {}); // o erro de rede também chega pela promise de connect()/fn
    await client.connect();
    try {
      return await fn(client);
    } finally {
      try {
        await client.logout();
      } catch {
        // a conexão já tinha caído
      }
    }
  }

  /** Testa o login e salva (senha cifrada). */
  async function connect(input: { user?: unknown; pass?: unknown; provider?: string }) {
    const user = String(input.user || '').trim();
    const pass = String(input.pass || '').replace(/\s+/g, '');
    const provider = input.provider || guessProvider(user);
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(user))
      return { ok: false, error: 'Digite o seu e-mail completo.' };
    if (!pass) return { ok: false, error: 'Cole a senha de app.' };
    if (!deps.safeStorage.isEncryptionAvailable())
      return { ok: false, error: 'Este computador não permite guardar a senha com segurança.' };
    try {
      const n = await withClient((cl) => cl.status('INBOX', { messages: true, unseen: true }), {
        user,
        pass,
        provider,
      });
      deps.applySettings({
        mail: {
          user,
          provider,
          passEnc: deps.safeStorage.encryptString(pass).toString('base64'),
          at: now(),
        },
      });
      return { ok: true, total: n.messages, unseen: n.unseen };
    } catch (e) {
      const err = e as { responseText?: string; message?: string };
      const m = String(err.responseText || err.message || e);
      if (/auth|invalid|credentials|login|password|AUTHENTICATIONFAILED/i.test(m))
        return {
          ok: false,
          error:
            provider === 'gmail'
              ? 'O Gmail recusou. Use uma SENHA DE APP (não a senha normal) e confira se o IMAP está ligado.'
              : 'O servidor recusou o login. Use uma senha de app do seu provedor.',
        };
      return { ok: false, error: 'Não consegui conectar: ' + m.slice(0, 120) };
    }
  }

  function disconnect(): void {
    deps.applySettings({ mail: { user: '', passEnc: '', provider: '' } });
    last = [];
  }

  async function parse(src: Buffer): Promise<string> {
    const m = await getParser()(src);
    return clean(
      m.text ||
        (m.html
          ? String(m.html)
              .replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gi, '')
              .replace(/<[^>]+>/g, ' ')
              .replace(/&nbsp;/g, ' ')
          : ''),
    );
  }
  const who = (env: { from?: { name?: string; address?: string }[] }): string => {
    const f = (env.from || [])[0] || {};
    return f.name ? `${f.name} <${f.address}>` : f.address || '?';
  };

  /** Lista os últimos e-mails da caixa de entrada (1 a 15; filtros por não lidos, remetente e texto). */
  async function list(
    o: { quantos?: unknown; nao_lidos?: unknown; de?: unknown; busca?: unknown } = {},
  ): Promise<MailItem[]> {
    const n = Math.max(1, Math.min(15, Number(o.quantos) || 8));
    return withClient(async (cl) => {
      const lock = await cl.getMailboxLock('INBOX');
      try {
        const q: Record<string, unknown> = {};
        if (o.nao_lidos) q['seen'] = false;
        if (o.de) q['from'] = String(o.de);
        if (o.busca) q['body'] = String(o.busca);
        let uids: number[] | null | false = Object.keys(q).length
          ? await cl.search(q, { uid: true })
          : null;
        if (!uids) {
          const st = cl.mailbox.exists;
          if (!st) return [];
          const from = Math.max(1, st - n + 1);
          uids = [];
          for await (const m of cl.fetch(`${from}:*`, { uid: true })) uids.push(m.uid);
        }
        uids = (uids || []).slice(-n).reverse();
        if (!uids.length) return [];
        const out: MailItem[] = [];
        for (const uid of uids) {
          const m = await cl.fetchOne(
            String(uid),
            { uid: true, envelope: true, flags: true, source: { start: 0, maxLength: 60000 } },
            { uid: true },
          );
          if (!m) continue;
          let txt = '';
          try {
            txt = await parse(m.source);
          } catch {
            // e-mail com corpo que o mailparser não leu: segue sem prévia
          }
          out.push({
            uid,
            from: who(m.envelope),
            subject: clean(m.envelope.subject) || '(sem assunto)',
            date: m.envelope.date,
            seen: m.flags && m.flags.has('\\Seen'),
            snippet: txt.slice(0, 220),
          });
        }
        last = out;
        return out;
      } finally {
        lock.release();
      }
    });
  }

  /** Lê o e-mail de número `numero` (1 = o primeiro da última lista mostrada). */
  async function read(numero?: unknown): Promise<(MailItem & { text: string }) | null> {
    const it = last[Math.max(0, (Number(numero) || 1) - 1)];
    if (!it) return null;
    return withClient(async (cl) => {
      const lock = await cl.getMailboxLock('INBOX');
      try {
        const m = await cl.fetchOne(
          String(it.uid),
          { uid: true, envelope: true, source: { start: 0, maxLength: 400000 } },
          { uid: true },
        );
        if (!m) throw new Error('mensagem não encontrada'); // o original quebraria com TypeError aqui
        return { ...it, text: (await parse(m.source)).slice(0, 5000) };
      } finally {
        lock.release();
      }
    });
  }

  // envia um e-mail pela mesma conta (SMTP com a senha de app). Só é chamado depois que a pessoa toca em "Enviar".
  async function send(m: {
    to?: unknown;
    subject?: unknown;
    text?: unknown;
    attachments?: string[];
  }) {
    const c = deps.mail();
    const pass = getPass();
    if (!c.user || !pass) return { ok: false, notConnected: true };
    const mailer = (deps.nodemailer ?? ((): Mailer => nodeRequire('nodemailer') as Mailer))();
    const host = SMTP[c.provider || ''] || SMTP['gmail'];
    const ssl = host === 'smtp.gmail.com' || host === 'smtp.mail.yahoo.com';
    const tr = mailer.createTransport({
      host,
      port: ssl ? 465 : 587,
      secure: ssl,
      auth: { user: c.user, pass },
    });
    try {
      await tr.sendMail({
        from: c.user,
        to: m.to || c.user,
        subject: String(m.subject || '(sem assunto)'),
        text: String(m.text || ''),
        attachments: (m.attachments || []).map((p) => ({ path: p })),
      });
      return { ok: true };
    } catch (e) {
      const x = e as { response?: unknown; message?: unknown };
      return {
        ok: false,
        error: 'Não consegui enviar: ' + String(x.response || x.message || e).slice(0, 140),
      };
    }
  }

  const status = () => {
    const c = deps.mail();
    return { user: c.user || '', provider: c.provider || '', connected: !!(c.user && c.passEnc) };
  };

  return { PROVIDERS, connect, disconnect, list, read, send, status };
}
export type EmailService = ReturnType<typeof createEmail>;

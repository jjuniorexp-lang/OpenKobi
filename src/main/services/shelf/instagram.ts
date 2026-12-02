/**
 * T20.20: login do Instagram para o yt-dlp (4.9.25 `shelf.js:341-436`). A pessoa entra numa janela própria
 * (sessão `persist:kobi-ig`; a senha fica só com o Instagram) e os cookies viram um arquivo só durante o download.
 * D20.5: o arquivo fica em `userData/ig-cookies` (só do usuário), é apagado ao terminar, no erro e na abertura do
 * app (se o app caiu no meio), e "Sair do Instagram" limpa a sessão.
 */
import fs from 'node:fs';
import path from 'node:path';

export const IG_PARTITION = 'persist:kobi-ig';
const LOGIN_URL = 'https://www.instagram.com/accounts/login/';

export interface IgCookie {
  name: string;
  value: string;
  domain?: string;
  path?: string;
  secure?: boolean;
  expirationDate?: number;
}

export interface IgSessionLike {
  cookies: { get: (filter: object) => Promise<IgCookie[]> };
  clearStorageData: () => Promise<void>;
}

export interface IgWindowLike {
  isDestroyed: () => boolean;
  focus: () => void;
  close: () => void;
  on: (ev: 'closed', fn: () => void) => void;
  loadURL: (url: string) => unknown;
}

export interface InstagramDeps {
  userData: () => string;
  session: () => IgSessionLike;
  createWindow: () => IgWindowLike;
}

const isInstagram = (c: IgCookie): boolean =>
  /(^|\.)instagram\.com$/.test(String(c.domain || '').replace(/^\./, ''));

export function createInstagram(d: InstagramDeps) {
  const dir = (): string => path.join(d.userData(), 'ig-cookies');
  const cookies = async (): Promise<IgCookie[]> =>
    (await d.session().cookies.get({})).filter(isInstagram);

  async function logged(): Promise<boolean> {
    try {
      return (await cookies()).some((c) => c.name === 'sessionid');
    } catch {
      return false; // sessão indisponível: trata como deslogado
    }
  }

  /** Arquivo no formato Netscape para o `--cookies`. Quem chama apaga com `remove`. */
  async function cookieFile(): Promise<string> {
    const cs = await cookies();
    if (!cs.some((c) => c.name === 'sessionid')) return '';
    const lines = ['# Netscape HTTP Cookie File'];
    for (const c of cs) {
      const domain = c.domain as string;
      lines.push(
        [
          domain.startsWith('.') ? domain : '.' + domain,
          'TRUE',
          c.path || '/',
          c.secure ? 'TRUE' : 'FALSE',
          Math.round(c.expirationDate || Date.now() / 1000 + 86400 * 30),
          c.name,
          c.value,
        ].join('\t'),
      );
    }
    fs.mkdirSync(dir(), { recursive: true, mode: 0o700 });
    const f = path.join(dir(), 'ig-' + process.pid + '-' + Date.now() + '.txt');
    fs.writeFileSync(f, lines.join('\n') + '\n', { mode: 0o600 });
    return f;
  }

  const remove = (file: string): void => {
    if (file) fs.rmSync(file, { force: true });
  };

  let win: IgWindowLike | null = null;
  /** Abre a janela de login; resolve `true` quando a conta entra (ou `false` se a pessoa fechar antes). */
  function login(): Promise<boolean> {
    if (win && !win.isDestroyed()) {
      win.focus();
      return Promise.resolve(false);
    }
    return new Promise((res) => {
      const w = d.createWindow();
      win = w;
      let done = false;
      const end = (ok: boolean): void => {
        if (done) return;
        done = true;
        clearInterval(t);
        if (!w.isDestroyed()) w.close();
        win = null;
        res(ok);
      };
      const t = setInterval(() => {
        void logged().then((ok) => {
          if (ok) end(true);
        });
      }, 1500);
      w.on('closed', () => void logged().then(end));
      void w.loadURL(LOGIN_URL);
    });
  }

  return {
    logged,
    cookieFile,
    remove,
    login,
    /** Na abertura do app: apaga o que sobrou de um download interrompido por queda. */
    cleanup: (): void => fs.rmSync(dir(), { recursive: true, force: true }),
    logout: async (): Promise<boolean> => {
      await d.session().clearStorageData();
      fs.rmSync(dir(), { recursive: true, force: true });
      return true;
    },
  };
}
export type Instagram = ReturnType<typeof createInstagram>;

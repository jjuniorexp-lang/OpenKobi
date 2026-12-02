/**
 * Guardas globais do Electron (T16.7):
 *  - `will-navigate` e `setWindowOpenHandler` em todos os webContents criados;
 *  - negação padrão de permissões na sessão `persist:kobi-web` (navegador escondido).
 */
import { pageFromSenderUrl } from '../ipc/sender';

export interface WebContentsSecurityLike {
  session?: unknown;
  setWindowOpenHandler(h: (details: { url: string }) => { action: 'deny' }): void;
  on(event: 'will-navigate', cb: (e: { preventDefault(): void }, url: string) => void): void;
}

export interface AppSecurityLike {
  on(event: 'web-contents-created', cb: (_e: unknown, wc: WebContentsSecurityLike) => void): void;
}

export interface SessionPermissionsLike {
  setPermissionRequestHandler(
    h: (wc: unknown, perm: string, cb: (allow: boolean) => void) => void,
  ): void;
  setPermissionCheckHandler(h: (wc: unknown, perm: string) => boolean): void;
}

export function isInstagramLoginUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && /(^|\.)(instagram|facebook)\.com$/.test(u.hostname);
  } catch {
    return false; // URL inválida bloqueada
  }
}

export function installNavigationGuards(
  app: AppSecurityLike,
  pagesDir: string,
  webPartitionSession?: unknown,
  /** 4.9.21 (T18.15): a janela do WhatsApp no Kobi só navega dentro da origem do WhatsApp Web. */
  wa?: { session: unknown; origin: string },
  /** Só em dev: origem do servidor do Vite. */
  devOrigin?: string,
  /** T20.20: a janela de login do Instagram (o login pode passar pelo Facebook). */
  igSession?: unknown,
): void {
  app.on('web-contents-created', (_e, contents) => {
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    const isWeb = webPartitionSession !== undefined && contents.session === webPartitionSession;
    const isWa = wa !== undefined && contents.session === wa.session;
    const isIg = igSession !== undefined && contents.session === igSession;
    contents.on('will-navigate', (event, url) => {
      if (isIg) {
        if (!isInstagramLoginUrl(url)) event.preventDefault();
        return;
      }
      if (isWa) {
        try {
          if (new URL(url).origin === wa.origin) return;
        } catch {
          // URL inválida bloqueada
        }
        event.preventDefault();
        return;
      }
      if (isWeb) {
        try {
          const p = new URL(url).protocol;
          if (p === 'https:' || p === 'http:') return;
        } catch {
          // URL inválida bloqueada
        }
        event.preventDefault();
        return;
      }
      if (!pageFromSenderUrl(url, pagesDir, devOrigin)) event.preventDefault();
    });
  });
}

export function lockWebPartitionPermissions(ses: SessionPermissionsLike): void {
  ses.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
  ses.setPermissionCheckHandler(() => false);
}

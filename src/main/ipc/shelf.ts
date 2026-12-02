/** Canais `shelf:*` da gaveta do entalho (4.9.21, main.js:3074-3115). */
import type { Shelf } from '../services/shelf';
import type { Instagram } from '../services/shelf/instagram';
import type { IpcRegistry } from './register';

type Sender = { send(c: string, m: unknown): void; startDrag(o: Record<string, unknown>): void };

export function registerShelfIpc(
  reg: IpcRegistry,
  shelf: Shelf,
  logError: (msg: string, e: unknown) => void,
  instagram: Pick<Instagram, 'login' | 'logout'>,
): void {
  reg.handle('shelf:igLogin', () => instagram.login().catch(() => false));
  reg.handle('shelf:igLogout', () => instagram.logout());
  reg.handle('shelf:list', () => shelf.list().catch(() => []));
  reg.handle('shelf:add', (_e, p) => shelf.add(p));
  reg.handle('shelf:addBytes', (_e, n, b) => {
    try {
      return shelf.addBytes(n, b);
    } catch {
      return 0; // pasta da gaveta sem permissão
    }
  });
  reg.handle('shelf:addUrl', (_e, u) => shelf.addUrl(u).catch(() => 0));
  reg.handle('shelf:addText', (_e, t) => {
    try {
      return shelf.addText(t);
    } catch {
      return 0; // pasta da gaveta sem permissão
    }
  });
  reg.handle('shelf:remove', (_e, n) => shelf.remove(n));
  reg.handle('shelf:open', (_e, n) => shelf.open(n));
  // o progresso do download vai para a própria janela que pediu (o entalho)
  reg.handle('shelf:yt', (e, id, kind) =>
    shelf
      .youtube(id, kind, (p) => {
        try {
          (e.sender as Sender).send('notch', { shelfProg: p });
        } catch {
          // a janela fechou no meio do download
        }
      })
      .catch((err: unknown) => ({ ok: false, error: (err as Error).message })),
  );
  reg.handle('shelf:ytCancel', () => shelf.youtubeCancel());
  reg.on('shelf:drag', (e, n) => {
    try {
      shelf.startDrag(e.sender as Sender, n);
    } catch (err) {
      logError('shelf drag', err);
    }
  });
}

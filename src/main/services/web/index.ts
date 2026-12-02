/**
 * Navegador escondido (conversão de main.js: `webSearch`, `readPage`, `makePdf`): o Kobi pesquisa e lê sites
 * numa janela invisível (sessão `persist:kobi-web`, sem imagens, som mudo) e monta PDFs em Documentos/Kobi.
 * Os scripts que rodam dentro das páginas são idênticos aos do original.
 */
import fs from 'node:fs';
import path from 'node:path';
import { SEARCH } from '../../../shared/endpoints';

export interface WebWindow {
  webContents: {
    setAudioMuted: (m: boolean) => void;
    setWindowOpenHandler: (h: () => { action: 'deny' }) => void;
    executeJavaScript: (code: string) => Promise<unknown>;
    printToPDF: (o: Record<string, unknown>) => Promise<Buffer>;
  };
  loadURL: (url: string, o?: { userAgent: string }) => Promise<void>;
  isDestroyed: () => boolean;
  destroy: () => void;
}

export interface WebDeps {
  createWindow: (opts: Record<string, unknown>) => WebWindow;
  documentsPath: () => string;
  openPath: (p: string) => unknown;
  /** `process.env.DW_CAPTURE`: no laboratório de testes não abre o PDF. */
  captureMode?: boolean;
  fs?: Pick<typeof fs, 'mkdirSync' | 'existsSync' | 'writeFileSync'>;
  now?: () => number;
  wait?: (ms: number) => Promise<void>;
}

export interface WebResult {
  title: string;
  url: string;
  snippet: string;
}

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

export function createWeb(d: WebDeps) {
  const io = d.fs ?? fs;
  const now = d.now ?? Date.now;
  const wait = d.wait ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const searchCache = new Map<string, { at: number; res: WebResult[] }>();

  const destroy = (w: WebWindow | null): void => {
    try {
      if (w && !w.isDestroyed()) w.destroy();
    } catch {
      // a janela já foi fechada
    }
  };

  /** Pesquisa como uma pessoa (navegador escondido, Bing): os buscadores bloqueiam pedidos "de robô". */
  async function webSearch(q: string, max = 8): Promise<WebResult[]> {
    const key = String(q).toLowerCase().trim();
    const c = searchCache.get(key);
    if (c && now() - c.at < 10 * 60e3) return c.res;
    let w: WebWindow | null = null;
    try {
      w = d.createWindow({
        show: false,
        width: 1200,
        height: 900,
        webPreferences: {
          partition: 'persist:kobi-web',
          sandbox: true,
          contextIsolation: true,
          images: false,
        },
      });
      w.webContents.setAudioMuted(true);
      w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      await Promise.race([
        w.loadURL(SEARCH.bing + encodeURIComponent(q) + '&setlang=pt-BR&cc=BR', { userAgent: UA }).catch(
          () => {
            // erro de carregamento tratado pelo timeout/tentativas abaixo
          },
        ),
        wait(12000),
      ]);
      let res: WebResult[] = [];
      for (let i = 0; i < 6 && !res.length; i++) {
        res = (await w.webContents
          .executeJavaScript(
            `(() => {
        const dec = (h) => { try { const u = new URL(h); if (/\\/ck\\/a/.test(u.pathname)) { let s = u.searchParams.get('u') || ''; if (s.startsWith('a1')) s = s.slice(2); s = s.replace(/-/g, '+').replace(/_/g, '/'); return atob(s); } } catch (e) {} return h; };
        return [...document.querySelectorAll('li.b_algo')].map((li) => { const a = li.querySelector('h2 a'); const p = li.querySelector('.b_caption p, p, .b_lineclamp2, .b_lineclamp3'); return a ? { title: (a.textContent || '').trim(), url: dec(a.href), snippet: p ? (p.textContent || '').replace(/\\\\s+/g, ' ').trim() : '' } : null; }).filter(Boolean);
      })()`,
          )
          .catch(() => [])) as WebResult[];
        if (!res.length) await wait(500);
      }
      // resultados que não têm nada a ver (o Bing às vezes devolve páginas genéricas): fica só com os que falam do assunto
      const nq = (s: unknown): string =>
        String(s || '')
          .toLowerCase()
          .normalize('NFD')
          .replace(/[̀-ͯ]/g, '');
      // F16 #36: `words` separado de `key` para o cache guardar/ler pela mesma chave normalizada
      const words = nq(q)
        .replace(/[^a-z0-9 ]/g, ' ')
        .split(/\s+/)
        .filter(
          (x) =>
            x.length >= 4 &&
            !/^(musica|musicas|qual|quais|toca|tocar|cena|video|videos|aquela|aquele|onde|quando|como|para|sobre|naquela|daquela|essa|esse)$/.test(
              x,
            ),
        );
      const rel = (r: WebResult): boolean => {
        if (!words.length) return true;
        const t = nq(r.title + ' ' + r.snippet);
        return words.filter((k) => t.includes(k)).length >= Math.min(2, words.length);
      };
      res = res.filter(rel);
      // reserva: DuckDuckGo (pelo navegador escondido também)
      if (res.length < 3) {
        await Promise.race([
          w.loadURL(SEARCH.duckBrowser + encodeURIComponent(q), { userAgent: UA }).catch(() => {
            // erro de carregamento tratado pelas tentativas abaixo
          }),
          wait(10000),
        ]);
        for (let i = 0; i < 8; i++) {
          const more = (await w.webContents
            .executeJavaScript(
              `[...document.querySelectorAll('article[data-testid=result]')].map((a) => { const t = a.querySelector('h2'); const l = a.querySelector('a[data-testid=result-title-a]') || a.querySelector('h2 a'); const s = a.querySelector('[data-result=snippet]'); return l ? { title: (t ? t.textContent : l.textContent).trim(), url: l.href, snippet: s ? s.textContent.replace(/\\s+/g, ' ').trim() : '' } : null; }).filter(Boolean)`,
            )
            .catch(() => [])) as WebResult[];
          if (more.length) {
            res = res.concat(more.filter(rel));
            break;
          }
          await wait(400);
        }
      }
      res = res.filter((r) => /^https?:/.test(r.url)).slice(0, max);
      if (res.length) searchCache.set(key, { at: now(), res });
      return res;
    } catch {
      return [];
    } finally {
      destroy(w);
    }
  }

  /** Cria um PDF (a IA escreve, o Kobi monta, salva em Documentos/Kobi e abre). */
  async function makePdf(title: unknown, html: string, open = true): Promise<string | null> {
    let w: WebWindow | null = null;
    try {
      const dir = path.join(d.documentsPath(), 'OpenKobi');
      io.mkdirSync(dir, { recursive: true });
      const safe =
        String(title || 'Documento')
          .replace(/[\\/:*?"<>|]+/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 80) || 'Documento';
      let file = path.join(dir, safe + '.pdf');
      for (let i = 2; io.existsSync(file); i++) file = path.join(dir, `${safe} (${i}).pdf`);
      w = d.createWindow({ show: false, webPreferences: { sandbox: true, javascript: false } });
      await w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
      const pdf = await w.webContents.printToPDF({
        printBackground: true,
        pageSize: 'A4',
        margins: { marginType: 'custom', top: 0.6, bottom: 0.6, left: 0.6, right: 0.6 },
      });
      io.writeFileSync(file, pdf);
      if (open && !d.captureMode) d.openPath(file);
      return file;
    } catch {
      return null;
    } finally {
      destroy(w);
    }
  }

  /** Lê um site escondido (o Kobi estuda sem abrir aba na sua frente): espera carregar e pega o texto. */
  async function readPage(
    url: string,
    ms = 15000,
  ): Promise<{ title: string; text: string; url: string } | null> {
    let w: WebWindow | null = null;
    try {
      w = d.createWindow({
        show: false,
        width: 1280,
        height: 900,
        webPreferences: {
          partition: 'persist:kobi-web',
          sandbox: true,
          contextIsolation: true,
          images: false,
          backgroundThrottling: false,
        },
      });
      w.webContents.setAudioMuted(true);
      w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      const load = w.loadURL(url, { userAgent: UA }).catch(() => {
        // segue mesmo com erro parcial de subrecurso; executeJavaScript lê o que carregou
      });
      await Promise.race([load, wait(ms)]);
      await wait(900); // sites que montam o texto com JavaScript
      const r = (await Promise.race([
        w.webContents.executeJavaScript(`(() => {
      document.querySelectorAll('script,style,noscript,nav,footer,header,aside,form,iframe,svg,[role=navigation],[aria-hidden=true],.cookie,.ads,.advert').forEach((e) => e.remove());
      const main = document.querySelector('article') || document.querySelector('main') || document.querySelector('[role=main]') || document.body;
      const t = (main ? (main.innerText || main.textContent || '') : '').replace(/\\n{3,}/g, '\\n\\n').replace(/[ \\t]{2,}/g, ' ').trim();
      return { title: document.title || '', text: t.slice(0, 7000), url: location.href };
    })()`),
        wait(4000).then(() => null),
      ])) as { title: string; text: string; url: string } | null;
      return r && r.text ? r : null;
    } catch {
      return null;
    } finally {
      destroy(w);
    }
  }

  return { webSearch, makePdf, readPage };
}
export type WebService = ReturnType<typeof createWeb>;

/**
 * Foto de quem mandou, SEM o "WhatsApp no Kobi" (4.9.22, main.js:6540-6665). O app do WhatsApp para Windows põe a
 * foto de perfil na notificação (`<image placement="appLogoOverride" src="https://…whatsapp.net/…">`) e o Windows
 * guarda a notificação no histórico dele (`%LOCALAPPDATA%\Microsoft\Windows\Notifications\wpndatabase.db`). Lemos
 * só o trecho da notificação dessa pessoa (sem banco de dados: procura o texto dentro do arquivo), pegamos o link da
 * foto e baixamos. Só se baixa de `https://*.whatsapp.net/` (a foto abre sem login) e nada sai do PC além desse
 * pedido de imagem; o que se lê do histórico fica na memória (cache só do nome → foto, até 200 pessoas).
 */
import nodeFs from 'node:fs';
import path from 'node:path';

export interface ToastDeps {
  platform: string;
  env: Record<string, string | undefined>;
  fs?: Pick<typeof nodeFs, 'openSync' | 'fstatSync' | 'readSync' | 'closeSync'>;
  fetchFn?: typeof fetch;
}

const decode = (s: string): string =>
  s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'");

const WA_IMG = /^https:\/\/[^/]*whatsapp\.net\//;

/**
 * Procura no histórico do Windows a notificação mais nova dessa pessoa: foto de perfil (`appLogoOverride`) e, se a
 * mensagem for uma foto, a própria imagem (vem como `<image>` sem `placement`). `rd` lê um arquivo do histórico.
 */
export function waToastScan(name: unknown, rd: (f: string) => string): { logo: string; pic: string } {
  const out = { logo: '', pic: '' };
  for (const txt of [rd('wpndatabase.db-wal'), rd('wpndatabase.db')]) {
    // o -wal tem as mais novas
    const re = /<toast launch="action=Click&amp;key=msg[\s\S]{0,4000}?<\/toast>/g;
    let m: RegExpExecArray | null;
    let logo = '';
    let pic = '';
    while ((m = re.exec(txt))) {
      const t = (m[0].match(/<text>([^<]*)<\/text>/) || [])[1];
      if (!t || decode(t).trim() !== String(name).trim()) continue;
      const imgs = [...m[0].matchAll(/<image\b([^>]*)>/g)].map((x) => x[1] as string);
      const lg = imgs.find((a) => /placement="appLogoOverride"/.test(a));
      const inl = imgs.find((a) => !/placement=/.test(a));
      const src = (a: string): string => decode((a.match(/src="(https:[^"]+)"/) || [])[1] || '');
      if (lg) logo = src(lg);
      pic = inl ? src(inl) : ''; // a foto da mensagem vale só para a notificação mais nova
    }
    if (logo || pic) {
      out.logo = logo;
      out.pic = pic;
      break;
    }
  }
  return out;
}

export function createToastAvatar(d: ToastDeps) {
  const io = d.fs ?? nodeFs;
  const doFetch = d.fetchFn ?? fetch;
  const cache = new Map<string, string>(); // nome → data:image

  const rd = (f: string): string => {
    try {
      const fd = io.openSync(
        path.join(d.env['LOCALAPPDATA'] || '', 'Microsoft', 'Windows', 'Notifications', f),
        'r',
      );
      try {
        const st = io.fstatSync(fd);
        const b = Buffer.alloc(Math.min(st.size, 64e6));
        io.readSync(fd, b, 0, b.length, 0);
        return b.toString('utf8');
      } finally {
        io.closeSync(fd);
      }
    } catch {
      return ''; // sem histórico (outro Windows, arquivo em uso): sem foto
    }
  };

  async function fetchImg(url: string, max: number): Promise<string> {
    if (!WA_IMG.test(url)) return '';
    try {
      const r = await doFetch(url, { signal: AbortSignal.timeout(6000) });
      if (!r.ok) return '';
      const b = Buffer.from(await r.arrayBuffer());
      if (b.length > max) return '';
      return 'data:' + (r.headers.get('content-type') || 'image/jpeg') + ';base64,' + b.toString('base64');
    } catch {
      return ''; // sem rede: sem foto
    }
  }

  /** Foto de perfil de quem mandou ('' se não achou). */
  async function avatar(name: unknown): Promise<string> {
    if (d.platform !== 'win32' || !name) return '';
    const key = String(name);
    const hit = cache.get(key);
    if (hit !== undefined) return hit;
    const url = waToastScan(name, rd).logo;
    if (!WA_IMG.test(url)) return '';
    const data = await fetchImg(url, 300000);
    if (!data) return '';
    cache.set(key, data);
    if (cache.size > 200) cache.delete(cache.keys().next().value as string);
    return data;
  }

  /** A foto que a pessoa mandou (mensagem "📷 Foto"): pega a imagem da notificação do Windows. */
  async function pic(name: unknown): Promise<string> {
    if (d.platform !== 'win32' || !name) return '';
    const { pic: p } = waToastScan(name, rd);
    return p ? fetchImg(p, 900000) : '';
  }

  return { avatar, pic };
}
export type ToastAvatar = ReturnType<typeof createToastAvatar>;

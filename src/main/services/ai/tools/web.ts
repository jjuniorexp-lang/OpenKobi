/** Pesquisar, estudar sites escondido e gerar imagem (ai.js:1482-1641, 1652-1699). */
import path from 'node:path';
import { AI, SEARCH } from '../../../../shared/endpoints';
import { str, type ToolMap } from './env';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const hostOf = (u: string): string => new URL(u).hostname;

export const webTools: ToolMap = {
  async estudar_web(a, x) {
    const C = x.C();
    const q = String(a['pergunta'] || a['consulta'] || '').trim();
    let urls: string[] = [];
    if (a['url'])
      urls = [/^https?:/i.test(a['url'] as string) ? (a['url'] as string) : 'https://' + a['url']];
    else {
      if (!q) return 'O que você quer que eu estude?';
      if (C.webSearch) {
        const res = await C.webSearch(q, 8);
        for (const r of res) {
          try {
            const u = r.url;
            if (
              !/youtube\.com|facebook\.com|instagram\.com|tiktok\.com/.test(u) &&
              !urls.some((y) => hostOf(y) === hostOf(u))
            )
              urls.push(u);
          } catch {
            // endereço inválido no resultado: pula
          }
        }
      }
      if (!urls.length)
        try {
          const r = await x.fetchFn(SEARCH.duckHtml + encodeURIComponent(q) + '&kl=br-pt', {
            headers: { 'User-Agent': UA },
            signal: AbortSignal.timeout(9000),
          });
          const h = await r.text();
          const re = /class="result__a"[^>]*href="([^"]+)"/g;
          let m: RegExpExecArray | null;
          while ((m = re.exec(h)) && urls.length < 6) {
            let u = (m[1] as string).replace(/&amp;/g, '&');
            const g = u.match(/[?&]uddg=([^&]+)/);
            if (g) u = decodeURIComponent(g[1] as string);
            if (u.startsWith('//')) u = 'https:' + u;
            if (
              /^https?:\/\//.test(u) &&
              !/duckduckgo\.com\/y\.js|youtube\.com|facebook\.com|instagram\.com|tiktok\.com/.test(
                u,
              ) &&
              !urls.some((y) => hostOf(y) === hostOf(u))
            )
              urls.push(u);
          }
        } catch {
          // sem internet: segue sem resultados
        }
      if (!urls.length) return 'Não consegui pesquisar agora (sem internet ou a busca bloqueou).';
      urls = urls.slice(0, 3);
    }
    if (!C.readPage) return 'Não consigo ler sites neste modo.';
    let n = 0;
    const host = (u: string): string => {
      try {
        return new URL(u).hostname.replace(/^www\./, '');
      } catch {
        return u;
      }
    };
    const readPage = C.readPage;
    const pages = await Promise.all(
      urls.map(async (u) => {
        const p = await readPage(u);
        n++;
        try {
          if (C.onWork)
            C.onWork({
              icon: '📚',
              label: `Li ${n} de ${urls.length} sites`,
              eta: 4,
              at: Date.now(),
            });
        } catch {
          // o aviso de progresso é opcional
        }
        return p ? { ...p, host: host(p.url || u) } : null;
      }),
    );
    const ok = pages.filter((p) => !!p) as {
      url?: string;
      title?: string;
      text: string;
      host: string;
    }[];
    if (!ok.length) return 'Não consegui abrir os sites agora.';
    ok.forEach((p) =>
      x.turn.researchNow.push({
        title: String(p.title || p.host).slice(0, 80),
        host: p.host,
        url: p.url as string,
      }),
    );
    const per = Math.floor(9000 / ok.length);
    return (
      `Li ${ok.length} site(s) escondido sobre "${q || urls[0]}". Use o conteúdo abaixo para responder/resumir em português, de forma clara, e no fim cite as fontes (só os nomes dos sites).\n\n` +
      ok.map((p, i) => `[${i + 1}] ${p.title} — ${p.host}\n${p.text.slice(0, per)}`).join('\n\n')
    );
  },

  async pesquisar_web(a, x) {
    const C = x.C();
    const q = str(a['consulta']).trim();
    if (!q) return 'O que pesquisar?';
    if (C.webSearch) {
      const res = await C.webSearch(q, 6);
      res.slice(0, 3).forEach((r) => {
        try {
          x.turn.researchNow.push({
            title: String(r.title).slice(0, 80),
            host: new URL(r.url).hostname.replace(/^www\./, ''),
            url: r.url,
          });
        } catch {
          // endereço inválido: não vira fonte
        }
      });
      if (res.length)
        return (
          `Resultados para "${q}":\n` + res.map((r) => `- ${r.title}: ${r.snippet}`).join('\n')
        );
    }
    try {
      const r = await x.fetchFn(SEARCH.duckHtml + encodeURIComponent(q), {
        headers: { 'User-Agent': 'Mozilla/5.0 OpenKobi' },
        signal: AbortSignal.timeout(8000),
      });
      const h = await r.text();
      const out: string[] = [];
      const re =
        /<a[^>]+class="result__a"[^>]*>([\s\S]*?)<\/a>[\s\S]*?<a[^>]+class="result__snippet"[^>]*>([\s\S]*?)<\/a>/g;
      let m: RegExpExecArray | null;
      const strip = (s: string): string =>
        s
          .replace(/<[^>]+>/g, '')
          .replace(/&amp;/g, '&')
          .replace(/&quot;/g, '"')
          .replace(/&#x27;/g, "'")
          .replace(/\s+/g, ' ')
          .trim();
      while ((m = re.exec(h)) && out.length < 5)
        out.push(`- ${strip(m[1] as string)}: ${strip(m[2] as string)}`);
      return out.length
        ? `Resultados para "${q}":\n${out.join('\n')}`
        : 'Não encontrei resultados.';
    } catch {
      return 'Sem internet para pesquisar agora.';
    }
  },

  async gerar_imagem(a, x) {
    const C = x.C();
    const desc = str(a['descricao']).trim();
    if (!desc) return 'O que você quer que eu desenhe?';
    const key = C.getKey('openai');
    if (!key) {
      x.shell.openExternal(SEARCH.chatgptQuery + encodeURIComponent('Gere uma imagem: ' + desc));
      return 'Abri o ChatGPT no navegador com o pedido da imagem. (Para eu gerar sozinho, conecte a chave do ChatGPT em Cérebro.)';
    }
    const r = await x.fetchFn(AI.openaiImages, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify({ model: 'gpt-image-1', prompt: desc, size: '1024x1024', n: 1 }),
      signal: AbortSignal.timeout(180000),
    });
    const j = (await r.json().catch(() => ({}))) as {
      error?: { message?: string };
      data?: { b64_json?: string }[];
    };
    if (!r.ok) return 'Não consegui gerar a imagem: ' + ((j.error && j.error.message) || r.status);
    const b64 = j.data && j.data[0] && j.data[0].b64_json;
    if (!b64) return 'A imagem veio vazia, tente de novo.';
    const dir = path.join(x.getPath('pictures'), 'OpenKobi');
    x.fs.mkdirSync(dir, { recursive: true });
    const file = path.join(
      dir,
      'openkobi-' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + '.png',
    );
    x.fs.writeFileSync(file, Buffer.from(b64, 'base64'));
    x.shell.openPath(file);
    return 'Pronto! Sua imagem abriu na tela e ficou salva em Imagens\\OpenKobi.';
  },
};

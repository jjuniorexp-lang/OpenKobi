/**
 * Abrir apps, sites, vídeos e atalhos ensinados (ai.js:434-456, 471-586, 1125-1273): menu Iniciar, sites
 * conhecidos, outro monitor e a busca do YouTube que já toca o primeiro vídeo.
 */
import path from 'node:path';
import { norm } from '../../../../shared/util/text';
import { OTHER, SEARCH } from '../../../../shared/endpoints';
import { learnedList } from '../prompt';
import type { AiCtx } from '../context';
import { str, type ToolEnv, type ToolMap } from './env';

export const monLabel = (m: unknown): string =>
  ({ left: 'da esquerda', right: 'da direita' })[m as string] || String(m);

/** "no monitor 2", "na outra tela", "na tela da direita" → qual monitor. */
export function monitorOf(t: string): string | null {
  const m =
    t.match(
      /\b(?:n[oa]|pr[oa]|para o|para a|pelo|pela) (?:monitor|tela)(?: (?:numero|n))? (\d|um|dois|tres|segund[oa]|secundari[oa]|terceir[oa]|outr[oa]|principal|da direita|da esquerda)\b/,
    ) || t.match(/\b(?:n[oa]|pr[oa]) (segund[oa]|outr[oa]|terceir[oa]) (?:monitor|tela)\b/);
  if (!m) return null;
  const w = m[1] as string;
  return /^(2|dois|segund|secundari|outr)/.test(w)
    ? '2'
    : /^(3|tres|terceir)/.test(w)
      ? '3'
      : /direita/.test(w)
        ? 'right'
        : /esquerda/.test(w)
          ? 'left'
          : '1';
}
export const MON_RE =
  /\s*\b(?:n[oa]|pr[oa]|para o|para a|pelo|pela) (?:(?:monitor|tela)(?: (?:numero|n))? (?:\d|um|dois|tres|segund[oa]|secundari[oa]|terceir[oa]|outr[oa]|principal|da direita|da esquerda)|(?:segund[oa]|outr[oa]|terceir[oa]) (?:monitor|tela))\b/;

export const KNOWN_SITES: Record<string, string> = {
  // 4.9.21: o YouTube Music antes do YouTube
  'youtube music': 'https://music.youtube.com',
  'youtube musica': 'https://music.youtube.com',
  youtube: 'https://www.youtube.com',
  gmail: 'https://mail.google.com',
  whatsapp: 'https://web.whatsapp.com',
  netflix: 'https://www.netflix.com',
  google: 'https://www.google.com',
  instagram: 'https://www.instagram.com',
  github: 'https://github.com',
  'mercado livre': 'https://www.mercadolivre.com.br',
  chatgpt: 'https://chat.openai.com',
  twitter: 'https://x.com',
  x: 'https://x.com',
};
export const KNOWN_APPS: Record<string, string> = {
  calculadora: 'calc.exe',
  'bloco de notas': 'notepad.exe',
  notepad: 'notepad.exe',
  explorador: 'explorer.exe',
  arquivos: 'explorer.exe',
  paint: 'mspaint.exe',
  configuracoes: 'ms-settings:',
  'gerenciador de tarefas': 'taskmgr.exe',
  spotify: 'spotify:',
};

/** O atalho do menu Iniciar mais parecido com o nome (`.lnk`/`.url`, até 3 pastas de profundidade). */
export function findStartMenuApp(x: Pick<ToolEnv, 'env' | 'fs'>, name: string): string | null {
  const roots = [
    path.join(
      x.env['ProgramData'] || 'C:\\ProgramData',
      'Microsoft',
      'Windows',
      'Start Menu',
      'Programs',
    ),
    path.join(x.env['APPDATA'] || '', 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
  ];
  const q = norm(name);
  let best: string | null = null,
    bestScore = 0;
  const walk = (dir: string, depth: number): void => {
    if (depth > 3) return;
    let ents: { name: string; isDirectory(): boolean }[];
    try {
      ents = x.fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return; // pasta sem acesso
    }
    for (const e of ents) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p, depth + 1);
      else if (/\.(lnk|url)$/i.test(e.name)) {
        const n = norm(e.name.replace(/\.(lnk|url)$/i, ''));
        if (/uninstall|desinstal/.test(n)) continue;
        const score =
          n === q
            ? 100
            : n.startsWith(q)
              ? 80
              : n.includes(q)
                ? 60
                : q.split(' ').every((w) => n.includes(w))
                  ? 40
                  : 0;
        if (
          score > bestScore ||
          (score === bestScore && best && n.length < norm(path.basename(best)).length)
        ) {
          best = p;
          bestScore = score;
        }
      }
    }
  };
  roots.forEach((r) => walk(r, 0));
  return bestScore ? best : null;
}

export function learnedFind(
  C: AiCtx | null,
  q0: unknown,
): { name: string; target?: string } | null {
  const q = norm(q0)
    .replace(/[.,!?;:]+/g, ' ')
    .replace(/^(o|a|os|as|meu|minha) /, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!q) return null;
  const L = learnedList(stateOf(C));
  return (
    L.find((y) => norm(y.name) === q) ||
    L.find(
      (y) =>
        norm(y.name).length >= 3 &&
        (q.includes(norm(y.name)) || (q.length >= 4 && norm(y.name).includes(q))),
    ) ||
    null
  );
}
/** `C.getState()` com a mesma tolerância do original (`learnedList` engole o erro). */
const stateOf = (C: AiCtx | null) => {
  try {
    return (C as AiCtx).getState() as never;
  } catch {
    return null;
  }
};

export const isUrl = (t: string): boolean =>
  /^(https?:\/\/|www\.)/i.test(t) || /^[\w-]+(\.[\w-]+)+(:\d+)?(\/\S*)?$/.test(t);

/** Site sem "http": IP/aparelho da casa abre em http; "www…" em https. */
export function openLearned(
  x: Pick<ToolEnv, 'shell'>,
  it: { name: string; target?: string },
): string {
  const t = String(it.target).trim();
  if (isUrl(t))
    x.shell.openExternal(
      /^https?:/i.test(t) ? t : (/^www\./i.test(t) ? 'https://' : 'http://') + t,
    );
  else x.shell.openPath(t);
  return 'Abri ' + it.name + '.';
}

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

export const appTools: ToolMap = {
  async abrir(a, x) {
    const C = x.C();
    const mon = a['monitor'];
    if (a['url']) {
      let u = String(a['url']);
      if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
      if (mon && C.openOnMonitor) {
        const r = await C.openOnMonitor(u, mon);
        return r === 'sem-monitor'
          ? 'Só achei um monitor ligado, então abri aqui mesmo.'
          : r === 'ok'
            ? 'Abri no monitor ' + monLabel(mon) + '.'
            : 'Abri, mas não consegui levar para o monitor ' + monLabel(mon) + '.';
      }
      x.shell.openExternal(u);
      return 'Abri ' + u;
    }
    if (mon && C.openOnMonitor && KNOWN_SITES[norm(a['app'])]) {
      const r = await C.openOnMonitor(KNOWN_SITES[norm(a['app'])] as string, mon);
      return r === 'sem-monitor'
        ? 'Só achei um monitor ligado, então abri aqui mesmo.'
        : r === 'ok'
          ? `Abri ${a['app']} no monitor ${monLabel(mon)}.`
          : `Abri ${a['app']}, mas não consegui levar para o monitor ${monLabel(mon)}.`;
    }
    const q = norm(a['app']);
    if (!q) return 'Qual app?';
    {
      const L = learnedFind(C, q);
      if (L) return openLearned(x, L);
    }
    if (/^(youtube|you tube)$/.test(q)) {
      if (mon && C.openOnMonitor) {
        const r = await C.openOnMonitor('https://www.youtube.com', mon);
        return r === 'sem-monitor'
          ? 'Só achei um monitor, então abri o YouTube aqui.'
          : r === 'ok'
            ? 'Abri o YouTube no monitor ' + monLabel(mon) + '.'
            : 'Abri o YouTube, mas não consegui levar para o monitor ' + monLabel(mon) + '.';
      }
      x.shell.openExternal('https://www.youtube.com');
      return 'Abri o YouTube.';
    }
    if (KNOWN_SITES[q]) {
      x.shell.openExternal(KNOWN_SITES[q] as string);
      return 'Abri ' + a['app'] + '.';
    }
    // 4.9.22: "abre o site da receita federal" é um site, não um programa: vai ao primeiro resultado da busca
    {
      const m = /^(o |a )?(site|pagina|portal)( (do|da|de|dos|das|oficial))? (.+)$/.exec(q);
      if (m && (m[5] as string).trim().length >= 2) {
        const s = (m[5] as string).trim();
        x.shell.openExternal(OTHER.duckDucky + encodeURIComponent('!ducky ' + s));
        return (
          'Abri o site ' + (/^(do|da|de|dos|das)$/.test(m[4] || '') ? m[4] + ' ' : 'de ') + s + '.'
        );
      }
    }
    if (x.isMac) {
      const nm = await x.mac.openApp(q);
      return nm ? 'Abri ' + nm + '.' : `Não encontrei o app "${a['app']}" em Aplicativos.`;
    }
    if (KNOWN_APPS[q]) {
      const k = KNOWN_APPS[q] as string;
      if (k.includes(':')) x.shell.openExternal(k);
      else x.spawn(k, [], { detached: true, stdio: 'ignore' }).unref();
      return 'Abri ' + a['app'] + '.';
    }
    const lnk = findStartMenuApp(x, q);
    if (lnk) {
      x.shell.openPath(lnk);
      return 'Abri ' + path.basename(lnk).replace(/\.(lnk|url)$/i, '') + '.';
    }
    return `Não encontrei o app "${a['app']}" no menu Iniciar.`;
  },

  async youtube(a, x) {
    const C = x.C();
    const mon = a['monitor'];
    const q = str(a['busca']).trim();
    const go = async (u: string): Promise<string> => {
      if (mon && C.openOnMonitor) {
        const r = await C.openOnMonitor(u, mon);
        return r === 'sem-monitor'
          ? ' (só achei um monitor, abri aqui)'
          : r === 'ok'
            ? ' no monitor ' + monLabel(mon)
            : ' (abri, mas não consegui levar para o monitor ' + monLabel(mon) + ')';
      }
      x.shell.openExternal(u);
      return '';
    };
    if (!q) return 'Abri o YouTube' + (await go('https://www.youtube.com')) + '.';
    const sUrl = SEARCH.youtubeResults + encodeURIComponent(q);
    if (a['pesquisar']) return `Pesquisei "${q}" no YouTube${await go(sUrl)}.`;
    try {
      const r = await x.fetchFn(sUrl + '&hl=pt-BR&gl=BR', {
        headers: { 'User-Agent': UA, 'Accept-Language': 'pt-BR,pt;q=0.9' },
        signal: AbortSignal.timeout(8000),
      });
      const h = await r.text();
      const i = h.indexOf('"videoRenderer":{"videoId":"');
      const id = i >= 0 ? h.slice(i + 28, i + 39) : (h.match(/"videoId":"([\w-]{11})"/) || [])[1];
      if (id && /^[\w-]{11}$/.test(id)) {
        let title = '';
        if (i >= 0) {
          const m = h.slice(i, i + 4000).match(/"title":\{"runs":\[\{"text":"((?:[^"\\]|\\.)*)"/);
          if (m) {
            try {
              title = JSON.parse('"' + m[1] + '"') as string;
            } catch {
              title = m[1] as string; // escape estranho: usa o texto cru
            }
          }
        }
        const w = await go('https://www.youtube.com/watch?v=' + id);
        return `Coloquei${title ? ' "' + title + '"' : ' o vídeo'} no YouTube${w} ▶️`;
      }
    } catch {
      // sem internet ou YouTube mudou: abre a busca
    }
    return `Abri a busca de "${q}" no YouTube${await go(sUrl)}.`;
  },

  ensinar_atalho(a, x) {
    const C = x.C();
    const nome = str(a['nome']).trim(),
      alvo = str(a['alvo']).trim().replace(/^"|"$/g, '');
    if (!nome || !alvo) return 'Me diga o nome e o que abrir (um site ou um programa).';
    if (!isUrl(alvo) && !x.fs.existsSync(alvo))
      return `Não achei "${alvo}" no PC. Você pode me ensinar em Configurações → Ensinar o ${C.getState().settings.notchName || 'OpenKobi'}, escolhendo o programa.`;
    const L = learnedList(stateOf(C))
      .filter((y) => norm(y.name) !== norm(nome))
      .concat([{ id: Date.now().toString(36), name: nome, target: alvo } as never]);
    C.apply('settings', { learned: L });
    return `Aprendi! Quando você pedir "abre ${nome}", eu abro.`;
  },
};

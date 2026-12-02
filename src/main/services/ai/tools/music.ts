/** Ferramentas de música e volume (ai.js:864-958, 1325-1338) e os apelidos (ai.js:620-672). */
import { lev, norm } from '../../../../shared/util/text';
import { musicAliases, type PromptState } from '../prompt';
import { str, type ToolMap } from './env';

/** Nomes de artistas/músicas que ele conhece (apelidos + memória), para corrigir o reconhecimento de voz. */
export function knownMusicNames(S: PromptState): string[] {
  const out = new Set(Object.values(musicAliases(S)));
  for (const m of S.memories || []) {
    for (const x of String(m.text).matchAll(
      /\b([A-ZÀ-Ý][\wÀ-ÿ'&.]+(?: (?:[A-ZÀ-Ý][\wÀ-ÿ'&.]+|de|da|do|e)){0,3})/g,
    )) {
      const s = (x[1] as string).replace(/ (de|da|do|e)$/, '');
      if (
        s.split(' ').length >= 2 &&
        !/^(Gosta|Mora|Trabalha|Música|Usuário|Curte|Ama|Adora|Prefere|Tem)\b/.test(s)
      )
        out.add(s);
    }
  }
  return [...out];
}

/** "Natanzinho" → "Natanzinho Lima" (apelido) ou o nome conhecido mais parecido. */
export function expandMusic(S: PromptState, q: string): string {
  const n = norm(q)
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!n) return q;
  const A = musicAliases(S);
  if (A[n]) return A[n] as string;
  for (const [k, v] of Object.entries(A)) {
    const kk = k.replace(/[^a-z0-9 ]/g, '');
    if (kk && new RegExp('(^| )' + kk + '( |$)').test(n) && !n.includes(norm(v)))
      return n.replace(new RegExp('(^| )' + kk + '( |$)'), '$1' + v + '$2').trim();
  }
  // parecido com um nome que ele já conhece ("latãozinho lindo" → "Natanzinho Lima")
  let best: string | null = null,
    bd = 9;
  for (const name of knownMusicNames(S)) {
    const nn = norm(name);
    if (nn.split(' ').length !== n.split(' ').length) continue;
    const d = lev(n, nn) / Math.max(n.length, nn.length);
    if (d < bd) {
      bd = d;
      best = name;
    }
  }
  if (best && bd > 0 && bd <= 0.4) return best;
  return q;
}

const MAP: Record<string, string> = {
  tocar: 'toggle',
  play: 'toggle',
  pausar: 'toggle',
  pause: 'toggle',
  proxima: 'next',
  anterior: 'prev',
  aumentar_volume: 'volup',
  diminuir_volume: 'voldown',
};
const SAID: Record<string, string> = {
  proxima: 'Próxima música ⏭',
  anterior: 'Voltei para a música anterior ⏮',
  aumentar_volume: 'Aumentei o volume 🔊',
  diminuir_volume: 'Abaixei o volume 🔉',
  tocar: 'Dando play ▶',
  play: 'Dando play ▶',
  pausar: 'Pausei ⏸',
  pause: 'Pausei ⏸',
};

export const musicTools: ToolMap = {
  async musica(a, x) {
    const C = x.C();
    const ac = norm(a['acao']);
    if ((ac === 'buscar' || a['busca']) && a['busca'])
      return await C.musicPlay(expandMusic(C.getState(), a['busca'] as string));
    const m = C.music.get();
    if (C.duckPaused && C.duckPaused()) {
      if (ac === 'pausar' || ac === 'pause') {
        C.duckKeepPaused();
        return 'Pausei ⏸';
      }
      if (ac === 'tocar' || ac === 'play') {
        C.duckKeepPaused();
        C.musicCmd('play');
        return 'Dando play ▶';
      }
    }
    if ((ac === 'tocar' || ac === 'play') && m.ok && m.status === 4)
      return 'A música já está tocando.';
    if ((ac === 'pausar' || ac === 'pause') && m.ok && m.status !== 4)
      return 'A música já está pausada.';
    if (!MAP[ac]) return 'Ação de música desconhecida.';
    if ((!m.ok || m.status !== 4) && (ac === 'tocar' || ac === 'play') && C.musicResume) {
      const r = await C.musicResume();
      if (r) return r;
    }
    if (!m.ok && MAP[ac] === 'toggle') {
      x.shell.openExternal('spotify:');
      return 'Abri o Spotify.';
    }
    if (ac.includes('volume')) {
      const up = ac.startsWith('aument');
      const v = await C.volAdjust({ rel: up ? 1 : -1 });
      return v < 0
        ? 'Não consegui mexer no volume.'
        : up
          ? `Aumentei o volume para ${v}% 🔊`
          : `Abaixei o volume para ${v}% 🔉`;
    }
    C.musicCmd(MAP[ac] as string);
    const playing = m.ok && m.status === 4;
    return SAID[ac] || (playing ? 'Pausei ⏸' : 'Dando play ▶');
  },

  async volume(a, x) {
    const C = x.C();
    if (a['mutar']) {
      if (x.isMac) await x.mac.muteToggle();
      else C.desk.tapKey(0xad);
      return 'Som mutado/desmutado.';
    }
    const md = norm(a['mudar'] || a['direcao'] || '');
    if (/mais|aument|sobe|alto|up|cima/.test(md)) {
      const v = await C.volAdjust({ rel: 1, step: Number(a['quanto']) || 0 });
      return `Volume em ${v}% 🔊`;
    }
    if (/menos|abaix|diminu|baix|down/.test(md)) {
      const v = await C.volAdjust({ rel: -1, step: Number(a['quanto']) || 0 });
      return `Volume em ${v}% 🔉`;
    }
    const p = a['porcentagem'];
    if (p == null || p === '' || isNaN(Number(p))) return 'Quer que eu aumente ou abaixe o volume?';
    const v = await C.volAdjust({ abs: Math.max(0, Math.min(100, Math.round(Number(p)))) });
    return `Volume em ${v}%.`;
  },

  apelido_musica(a, x) {
    const ap = str(a['apelido']).trim(),
      nm = str(a['nome']).trim();
    if (!ap || !nm) return 'Me diga o apelido e o nome certo.';
    x.C().apply('settings', {
      musicAlias: {
        [norm(ap)
          .replace(/[^a-z0-9 ]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()]: nm,
      },
    });
    return `Combinado! Quando você pedir "${ap}", eu toco ${nm} 🎵`;
  },
};

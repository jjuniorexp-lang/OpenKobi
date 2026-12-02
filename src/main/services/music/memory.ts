/**
 * Música "mais esperta" (conversão de main.js:3504-3630): guarda os artistas que tocaram (o gosto da pessoa),
 * abre a busca em outro app (YouTube Music, Deezer, YouTube, navegador) e corrige o nome que a voz entendeu
 * errado ("esse DC" → "AC/DC") com a IA rápida do usuário (Groq ou OpenAI, chave dele).
 */
import { execFileSync as nodeExecFileSync } from 'node:child_process';
import { AI, SEARCH } from '../../../shared/endpoints';
import type { Memory } from '../../../shared/types/state';

export interface MusicMemoryDeps {
  /** `settings.musicHist` atual. */
  musicHist: () => Record<string, number> | undefined;
  memories: () => Memory[] | undefined;
  /** Chaves de API (`secrets.bin`). */
  secrets: () => Record<string, unknown>;
  /** `store.bumpMusicHist(artist)`. */
  bumpMusicHist: (artist: string) => void;
  openExternal: (url: string) => void;
  platform: string;
  execFileSync?: typeof nodeExecFileSync;
  fetchFn?: typeof fetch;
}

const FIX_MODELS: Record<string, { url: string; models: string[] }> = {
  groq: { url: AI.groqChat, models: ['openai/gpt-oss-20b', 'openai/gpt-oss-120b'] },
  openai: { url: AI.openaiChat, models: ['gpt-4o-mini'] },
};

const NAMES: Record<string, string> = {
  youtubemusic: 'YouTube Music',
  deezer: 'Deezer',
  youtube: 'YouTube',
  navegador: 'navegador',
};

export function createMusicMemory(deps: MusicMemoryDeps) {
  const doFetch = deps.fetchFn ?? fetch;
  const exec = deps.execFileSync ?? nodeExecFileSync;

  /** "Tocando X – Artista 🎶" → conta o artista (só o primeiro, até 60 caracteres). */
  function musicRemember(r: unknown): void {
    try {
      // o ▶️ do original é ▶ + seletor de emoji (caractere combinado): mantido idêntico
      // eslint-disable-next-line no-misleading-character-class
      const m = String(r || '').match(/^Tocando .+? [–-] (.+?)(?:\s*[▶️🎵🎶]|$)/u);
      if (!m) return;
      const artist = ((m[1] as string).split(',')[0]?.trim() ?? '').slice(0, 60);
      if (!artist) return;
      deps.bumpMusicHist(artist);
    } catch {
      // gravar o gosto musical é opcional: nunca atrapalha o pedido
    }
  }

  /** O Windows tem o protocolo (ex.: `deezer://`) registrado? Fora do Windows, sempre `true`. */
  function hasProtocol(p: string): boolean {
    if (deps.platform !== 'win32') return true;
    try {
      exec('reg', ['query', 'HKCR\\' + p], { windowsHide: true, stdio: 'ignore', timeout: 3000 });
      return true;
    } catch {
      return false; // chave inexistente (o reg sai com erro)
    }
  }

  /** Quem não usa Spotify: abre a busca no app/site escolhido. */
  function musicOther(app0: string, q?: string): string {
    const e = encodeURIComponent(q || '');
    let url: string;
    if (app0 === 'youtubemusic')
      url = q ? SEARCH.youtubeMusicSearch + e : 'https://music.youtube.com';
    else if (app0 === 'deezer')
      url = hasProtocol('deezer')
        ? q
          ? 'deezer://www.deezer.com/search/' + e
          : 'deezer://www.deezer.com'
        : q
          ? SEARCH.deezerSearch + e
          : 'https://www.deezer.com';
    else if (app0 === 'youtube') url = q ? SEARCH.youtubeResults + e : 'https://www.youtube.com';
    else url = SEARCH.google + encodeURIComponent((q || 'música') + ' ouvir');
    deps.openExternal(url);
    return q
      ? `Abrindo "${q}" no ${NAMES[app0] || 'navegador'} 🎵`
      : `Abrindo o ${NAMES[app0] || 'navegador'} 🎵`;
  }

  /** Os 40 artistas mais ouvidos. */
  const musicTaste = (): string[] =>
    Object.entries(deps.musicHist() || {})
      .sort((a, b) => b[1] - a[1])
      .slice(0, 40)
      .map((x) => x[0]);

  /** Corrige o texto do pedido com a IA rápida; qualquer problema devolve o pedido original. */
  async function musicFix(q0: unknown): Promise<string> {
    const q = String(q0 || '').trim();
    if (!q || q.length > 80) return q;
    const s = deps.secrets();
    const p = s['groq'] ? 'groq' : s['openai'] ? 'openai' : null;
    if (!p) return q;
    const taste = musicTaste();
    const mem = (deps.memories() || [])
      .map((x) => x.text)
      .filter((t) => /m[uú]sica|gosta|curte|ouve|banda|cantor|artista/i.test(t))
      .slice(-15);
    const sys = `Você corrige pedidos de música que vieram de reconhecimento de voz em português e podem ter o nome do artista ou da música escrito errado pelo som (ex.: "esse DC" ou "ei si di si" → "AC/DC", "metálica" → "Metallica", "latãozinho" → "Natanzinho Lima"). Devolva SÓ o texto de busca para o Spotify (artista e/ou música), com o nome escrito certo. Se o pedido já estiver certo ou for vago ("uma música animada"), devolva igual. Nunca invente uma música que a pessoa não pediu.${taste.length ? '\nArtistas que essa pessoa costuma ouvir: ' + taste.join(', ') : ''}${mem.length ? '\nO que ela já contou: ' + mem.join('; ') : ''}`;
    const fix = FIX_MODELS[p] as { url: string; models: string[] };
    // nomes de bandas pedem um modelo que conhece música: o grande primeiro (na Groq leva ~0,3 s)
    for (const model of p === 'groq'
      ? ['openai/gpt-oss-120b', 'openai/gpt-oss-20b']
      : fix.models) {
      try {
        const r = await doFetch(fix.url, {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + s[p], 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model,
            temperature: 0,
            max_tokens: /gpt-oss/.test(model) ? 460 : 60,
            ...(/gpt-oss/.test(model) ? { reasoning_effort: 'low' } : {}),
            messages: [
              { role: 'system', content: sys },
              { role: 'user', content: q },
            ],
          }),
          signal: AbortSignal.timeout(2500),
        });
        if (r.status === 404 || r.status === 400) continue;
        if (!r.ok) return q;
        const j = (await r.json()) as { choices?: { message?: { content?: string } }[] };
        const out = String(
          (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || '',
        )
          .trim()
          .replace(/^["“']|["”']$/g, '');
        if (!out || out.includes('\n') || out.length > 80) return q;
        return out;
      } catch {
        return q;
      }
    }
    return q;
  }

  return { musicRemember, hasProtocol, musicOther, musicTaste, musicFix };
}
export type MusicMemory = ReturnType<typeof createMusicMemory>;

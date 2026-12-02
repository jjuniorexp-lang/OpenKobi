/**
 * Spotify (conversão de music.js:187-1000): conta (OAuth PKCE com retorno em `127.0.0.1:8765`), token e renovação,
 * fila, dispositivos, volume, tocar por nome (`playSearch`, com a busca por scraping `webFindSpotify` quando não há
 * conta) e `resume`. `spotify.json` no mesmo formato do original. Sem conta, nada é chamado ao Spotify.
 */
import { spawn as nodeSpawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { SEARCH, SPOTIFY } from '../../../shared/endpoints';
import { isSealed, sealSecret, unsealSecret, type SafeStorageLike } from '../secrets';
import type { MacApi } from '../../platform/mac/mac';
import type { MusicState } from './reader';

export const REDIRECT_PORT = 8765;
export const REDIRECT = `http://127.0.0.1:${REDIRECT_PORT}/callback`;
const SCOPES = 'user-read-currently-playing user-read-playback-state user-modify-playback-state';

interface Auth {
  clientId?: string | undefined;
  access?: string | null;
  refresh?: string | null;
  exp?: number;
  user?: string;
}

export interface SpotifyDeps {
  state: MusicState;
  /** Comandos do leitor (`send("play")`) e a leitura atual. */
  send: (cmd: string) => void;
  get: () =>
    | { ok?: boolean; status?: number; title?: string; artist?: string; art?: string | null }
    | undefined;
  isMac: boolean;
  mac: Pick<MacApi, 'spotifyBg' | 'spotifyPlayUri' | 'spotifyHide'>;
  userDataPath: () => string;
  appData: string;
  openExternal: (url: string) => void;
  fetchFn?: typeof fetch;
  fs?: Pick<typeof fs, 'readFileSync' | 'writeFileSync' | 'existsSync'>;
  spawn?: typeof nodeSpawn;
  http?: Pick<typeof http, 'createServer'>;
  hostname?: () => string;
  wait?: (ms: number) => Promise<void>;
  setTimeout?: (fn: () => void, ms: number) => unknown;
  now?: () => number;
  randomBytes?: (n: number) => Buffer;
  /** T16.2: cifra `spotify.json` com `safeStorage` e migra arquivo legado em texto puro. */
  safeStorage?: SafeStorageLike;
  /** Porta do retorno do OAuth (8765 por padrão; os testes usam outra). */
  redirectPort?: number;
}

/** Resposta mínima do `fetch` que o serviço usa. */
type Res = Response;

const DEV_ICON: Record<string, string> = {
  Computer: '💻',
  Smartphone: '📱',
  Speaker: '🔊',
  TV: '📺',
  Tablet: '📱',
  CastAudio: '🔊',
  CastVideo: '📺',
  AVR: '🔊',
  STB: '📺',
  AudioDongle: '🎧',
  GameConsole: '🎮',
  Automobile: '🚗',
};

export const nrm = (s: unknown): string =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Limpa o pedido: "Natanzinho Lima no Spotify, por favor." → "natanzinho lima". */
export function cleanQuery(q: unknown): string {
  return String(q || '')
    .replace(/[.,!?;:"“”]+/g, ' ')
    .replace(/\b(n[oa]s? |pelo |pela |do |de )?spotify\b/gi, ' ')
    .replace(/\b(pra|para) (mim|nos|nois|a gente)\b/gi, ' ')
    .replace(/(^|\s)(por favor|pfv|agora|aí|ai|ae|kobi)(?=\s|$)/gi, ' ')
    .replace(
      /^\s*(a |o |as |os |uma |um )?(musica|música|musicas|músicas|som|sons|cancao|canção)\s+(d[oa]s?|de)\s+/i,
      '',
    )
    .replace(/\s+/g, ' ')
    .trim();
}

export type OnStep = (s: { state: string; q?: string; track?: unknown; text?: string }) => void;
interface Track {
  name: string;
  artist: string;
  art: string;
}
interface WebHit {
  kind: string;
  uri: string;
  title: string;
  raw: string;
  artist?: string;
  score?: number;
}

export function createSpotify(deps: SpotifyDeps) {
  const { state } = deps;
  const io = deps.fs ?? fs;
  const doFetch = deps.fetchFn ?? fetch;
  const doSpawn = deps.spawn ?? nodeSpawn;
  const wait = deps.wait ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const later = deps.setTimeout ?? ((fn, ms) => setTimeout(fn, ms));
  const clock = deps.now ?? Date.now;
  const rnd = deps.randomBytes ?? ((n: number) => crypto.randomBytes(n));
  const host = deps.hostname ?? os.hostname;
  const REDIRECT_PORT_ = deps.redirectPort ?? REDIRECT_PORT;
  const REDIRECT_ = `http://127.0.0.1:${REDIRECT_PORT_}/callback`;

  const authFile = (): string => path.join(deps.userDataPath(), 'spotify.json');
  let auth: Auth | null = null;
  function loadAuth(): Auth {
    if (auth) return auth;
    try {
      const raw = String(io.readFileSync(authFile(), 'utf8'));
      const jsonText = deps.safeStorage ? unsealSecret(deps.safeStorage, raw).value : raw;
      auth = (jsonText ? JSON.parse(jsonText) : {}) as Auth;
      // T16.2: migra `spotify.json` legado em texto puro na primeira leitura
      if (deps.safeStorage && raw && !isSealed(raw) && (auth.clientId || auth.refresh || auth.access)) {
        saveAuth();
      }
    } catch {
      auth = {}; // sem arquivo ou ilegível: conta não conectada
    }
    return auth;
  }
  function saveAuth(): void {
    try {
      const raw = JSON.stringify(auth);
      io.writeFileSync(authFile(), deps.safeStorage ? sealSecret(deps.safeStorage, raw) : raw);
    } catch {
      // pasta de dados sem permissão ou safeStorage indisponível: conexão vale só nesta sessão
    }
  }

  const isConnected = (): boolean => {
    const a = loadAuth();
    return !!(a.clientId && a.refresh);
  };
  const status = () => {
    const a = loadAuth();
    return {
      connected: isConnected(),
      clientId: a.clientId || '',
      redirect: REDIRECT_,
      user: a.user || '',
    };
  };

  /** Renova o acesso. Só UM pedido por vez: o Spotify troca a chave de renovação a cada uso. */
  let refreshing: Promise<string | null> | null = null;
  async function token(force?: boolean): Promise<string | null> {
    const a = loadAuth();
    if (!a.refresh) return null;
    if (!force && a.access && (a.exp as number) > clock() + 30e3) return a.access;
    if (refreshing) return refreshing;
    refreshing = (async () => {
      const used = a.refresh as string;
      for (let i = 0; i < 3; i++) {
        try {
          const r = await doFetch(SPOTIFY.token, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({
              grant_type: 'refresh_token',
              refresh_token: used,
              client_id: a.clientId as string,
            }),
            signal: AbortSignal.timeout(10000),
          });
          if (r.ok) {
            const j = (await r.json()) as {
              access_token: string;
              expires_in?: number;
              refresh_token?: string;
            };
            a.access = j.access_token;
            a.exp = clock() + (j.expires_in || 3600) * 1000;
            if (j.refresh_token) a.refresh = j.refresh_token;
            saveAuth();
            return a.access;
          }
          let why = '';
          try {
            why = String(((await r.json()) as { error?: string }).error || '');
          } catch {
            // corpo sem JSON
          }
          // só desconecta quando o Spotify diz que a autorização acabou de verdade (e não por falha passageira)
          if (r.status === 400 && why === 'invalid_grant') {
            if (a.refresh === used) {
              a.refresh = null;
              a.access = null;
              saveAuth();
            }
            return null;
          }
          if (r.status < 500 && r.status !== 429) return null;
        } catch {
          // sem internet agora: tenta de novo
        }
        await wait(700 * (i + 1));
      }
      return null;
    })();
    try {
      return await refreshing;
    } finally {
      refreshing = null;
    }
  }

  /** Um pedido ao Spotify, com limite de tempo e nova tentativa nos erros passageiros → Response (ou null). */
  async function sp(method: string, pathname: string, body?: unknown): Promise<Res | null> {
    let res: Res | null = null;
    for (let i = 0; i < 3; i++) {
      const t = await token(i > 0 && !!res && res.status === 401);
      if (!t) return res;
      try {
        res = await doFetch(SPOTIFY.api + pathname, {
          method,
          headers: body
            ? { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }
            : { Authorization: 'Bearer ' + t },
          ...(body ? { body: JSON.stringify(body) } : {}),
          signal: AbortSignal.timeout(9000),
        });
      } catch {
        res = null;
        await wait(500);
        continue;
      }
      if (res.status === 401) continue; // acesso vencido antes da hora: renova e repete
      if (res.status === 429) {
        await wait(Math.min(3000, (Number(res.headers.get('retry-after')) || 1) * 1000));
        continue;
      }
      if (res.status >= 500 && res.status !== 502) {
        await wait(700);
        continue;
      }
      return res;
    }
    return res;
  }
  async function api<T = Record<string, unknown>>(pathname: string): Promise<T | null> {
    const r = await sp('GET', pathname);
    if (!r || r.status === 204 || !r.ok) return null;
    return (await r.json()) as T;
  }

  type Img = { url: string; width: number };
  function pickImg(images: Img[] | undefined, min: number): string | null {
    if (!images || !images.length) return null;
    const s = [...images].sort((a, b) => a.width - b.width);
    return ((s.find((i) => i.width >= min) || s[s.length - 1]) as Img).url;
  }

  /** Capa da faixa que está tocando (tenta de novo até 3 vezes se o Spotify ainda mostra a anterior). */
  async function fetchArt(j: { title?: string; key?: string }, tries = 0): Promise<void> {
    if (!isConnected()) return;
    try {
      const cur = await api<{ item?: { name?: string; album?: { images?: Img[] } } }>(
        '/me/player/currently-playing',
      );
      const it = cur && cur.item;
      if (
        it &&
        it.name &&
        j.title &&
        it.name.toLowerCase() !== j.title.toLowerCase() &&
        tries < 3
      ) {
        later(() => void fetchArt(j, tries + 1), 1500);
        return;
      }
      if (it && state.artKey === j.key) {
        state.artUrl = pickImg(it.album && it.album.images, 300);
        state.now = { ...state.now, art: state.artUrl };
        state.onChange(state.now);
      }
    } catch {
      // sem capa desta vez
    }
  }

  async function queue() {
    if (!isConnected()) return { connected: false, items: [] as unknown[] };
    try {
      type T = {
        name?: string;
        artists?: { name: string }[];
        show?: { name?: string };
        album?: { images?: Img[] };
        images?: Img[];
        duration_ms?: number;
      };
      const q = await api<{ currently_playing?: T; queue?: T[] }>('/me/player/queue');
      if (!q) return { connected: true, items: [], error: 'Nada tocando no Spotify agora.' };
      const map = (t: T | undefined) =>
        t && {
          name: t.name,
          artist: (t.artists || []).map((a) => a.name).join(', ') || (t.show && t.show.name) || '',
          art: pickImg((t.album && t.album.images) || t.images, 64),
          dur: Math.round((t.duration_ms || 0) / 1000),
        };
      return {
        connected: true,
        current: map(q.currently_playing),
        items: (q.queue || []).slice(0, 20).map(map),
      };
    } catch {
      return { connected: true, items: [], error: 'Não foi possível ler a fila.' };
    }
  }

  /** Abre o Spotify escondido (minimizado), só para ter onde tocar. */
  function launchSpotifyBg(): void {
    if (deps.isMac) {
      deps.mac.spotifyBg();
      return;
    }
    const exe = path.join(deps.appData, 'Spotify', 'Spotify.exe');
    try {
      if (io.existsSync(exe)) {
        doSpawn(exe, ['--minimized'], { detached: true, stdio: 'ignore' }).unref();
        return;
      }
      doSpawn('explorer.exe', ['shell:AppsFolder\\SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify'], {
        detached: true,
        stdio: 'ignore',
      }).unref();
    } catch {
      // Spotify não instalado: segue sem abrir
    }
  }

  type Dev = {
    id: string;
    name?: string;
    type?: string;
    is_active?: boolean;
    is_restricted?: boolean;
    volume_percent?: number;
  };
  async function pickDevice(): Promise<Dev | null> {
    const r = await sp('GET', '/me/player/devices');
    let j: { devices?: Dev[] } = {};
    try {
      if (r && r.ok) j = (await r.json()) as { devices?: Dev[] };
    } catch {
      // resposta sem JSON
    }
    const L = (j.devices || []).filter((d) => d && d.id && !d.is_restricted);
    // outro aparelho (Echo, celular…) só se ele já for o ativo; senão, sempre o Spotify deste PC
    return (
      L.find((d) => d.is_active) ||
      L.find(
        (d) => d.type === 'Computer' && String(d.name || '').toLowerCase() === host().toLowerCase(),
      ) ||
      L.find((d) => d.type === 'Computer') ||
      null
    );
  }

  /** Confere se o Spotify está mesmo tocando a faixa pedida (o "play" às vezes só retoma a anterior). */
  async function nowUri(): Promise<string> {
    try {
      const r = await sp('GET', '/me/player/currently-playing');
      if (r && r.status === 200) {
        const j = (await r.json()) as { item?: { uri?: string } };
        return (j && j.item && j.item.uri) || '';
      }
    } catch {
      // sem resposta
    }
    return '';
  }
  const played = (p: Res | null): boolean => !!p && (p.ok || p.status === 204);
  /** Por que o Spotify recusou? (403 pode ser falta de Premium ou só "já está tocando"). */
  async function whyNot(p: Res): Promise<string> {
    try {
      const j = (await p.json()) as { error?: { reason?: string; message?: string } };
      return String((j.error && (j.error.reason || j.error.message)) || '');
    } catch {
      return '';
    }
  }

  /** Manda tocar: no aparelho ativo; senão no do PC; se o Spotify está fechado, abre escondido e espera. */
  async function playOn(body: unknown, onOpening?: () => void): Promise<Res | null> {
    let p = await sp('PUT', '/me/player/play', body);
    if (played(p) || (p && p.status === 403)) return p;
    let dev = await pickDevice();
    if (!dev) {
      onOpening?.();
      launchSpotifyBg();
      for (let i = 0; i < 20 && !dev; i++) {
        await wait(1000);
        dev = await pickDevice();
      }
    }
    if (!dev) return p;
    for (let i = 0; i < 4; i++) {
      // o aparelho acabou de aparecer: às vezes ele ainda não aceita o comando na primeira
      p = await sp('PUT', '/me/player/play?device_id=' + encodeURIComponent(dev.id), body);
      if (played(p) || (p && p.status === 403)) return p;
      await wait(1200);
    }
    return p;
  }

  const webCache = new Map<string, WebHit>();
  let webSearchFn: ((q: string, n: number) => Promise<{ url: string; title: string }[]>) | null =
    null;
  const setWebSearch = (f: typeof webSearchFn): void => {
    webSearchFn = f;
  };

  /** Procura no buscador um link do Spotify (música, artista, playlist) para o nome pedido. */
  async function webFindSpotify(q: string): Promise<WebHit | null> {
    if (webCache.has(nrm(q))) return webCache.get(nrm(q)) as WebHit;
    const UA =
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36';
    const qq = q + ' site:open.spotify.com';
    let h = '';
    if (webSearchFn) {
      try {
        const res = await webSearchFn(qq, 10);
        h = res
          .filter((r) => /open\.spotify\.com/.test(r.url))
          .map(
            (r) =>
              `<a class="result__a" href="${r.url}">${String(r.title).replace(/[<>]/g, '')}</a>`,
          )
          .join('');
      } catch {
        // o navegador escondido falhou: tenta o buscador direto
      }
    }
    if (!/open\.spotify\.com/.test(h))
      try {
        const r = await doFetch(SEARCH.duckHtml + encodeURIComponent(qq), {
          headers: { 'User-Agent': UA },
          signal: AbortSignal.timeout(8000),
        });
        if (r.status === 200) h = await r.text();
      } catch {
        // sem resposta
      }
    if (!/open\.spotify\.com/.test(h)) {
      // reserva: versão "lite" do buscador
      try {
        const r = await doFetch(SEARCH.duckLite, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': UA },
          body: 'q=' + encodeURIComponent(qq),
          signal: AbortSignal.timeout(8000),
        });
        if (r.status === 200)
          h = (await r.text()).replace(
            /<a([^>]*)href="([^"]*open\.spotify\.com[^"]*)"([^>]*)>/g,
            '<a class="result__a" href="$2">',
          );
      } catch {
        // sem resposta
      }
    }
    if (!h) return null;
    const re = /<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
    let m: RegExpExecArray | null;
    const out: WebHit[] = [];
    while ((m = re.exec(h)) && out.length < 8) {
      let href = m[1] as string;
      const u = href.match(/uddg=([^&]+)/);
      if (u) href = decodeURIComponent(u[1] as string);
      const s = href.match(
        /open\.spotify\.com\/(?:intl-[a-z]+\/)?(track|artist|playlist|album)\/([A-Za-z0-9]{22})/,
      );
      if (!s) continue;
      const title = (m[2] as string)
        .replace(/<[^>]+>/g, '')
        .replace(/&amp;/g, '&')
        .replace(/&#x27;|&#39;/g, "'")
        .replace(/&quot;/g, '"')
        .trim();
      out.push({
        kind: s[1] as string,
        uri: `spotify:${s[1]}:${s[2]}`,
        title: title
          .replace(/\s*[|\-–]\s*Spotify.*$/i, '')
          .replace(/^(.*?) - song( and lyrics)? by (.*)$/i, '$1')
          .trim(),
        raw: title,
      });
    }
    if (!out.length) return null;
    // escolhe o resultado que mais combina com o pedido (palavras em comum)
    const nq = nrm(q);
    const qw = nq.split(' ').filter((w) => w.length > 1);
    for (const x of out) {
      x.title = x.title.replace(/^listen to (.*?)( songs)?$/i, '$1').trim();
      const by = x.raw.match(/song(?: and lyrics)? by (.*?)\s*\|/i);
      if (by) x.artist = by[1] as string;
      const tw = nrm(x.raw).split(' ');
      x.score =
        qw.filter((w) => tw.includes(w)).length / (qw.length || 1) +
        (x.kind === 'artist' && nrm(x.title) === nq ? 1 : 0) +
        (x.kind === 'track' ? 0.05 : 0);
    }
    out.sort((a, b) => (b.score as number) - (a.score as number));
    const best = ((out[0] as WebHit).score as number) >= 0.5 ? (out[0] as WebHit) : null;
    if (best) webCache.set(nq, best);
    return best;
  }

  /** Tocar algo pelo nome: com conta conectada (Premium) toca direto; senão acha o link na internet. */
  async function playSearch(q0: string, onStep: OnStep = () => {}): Promise<string> {
    const q = cleanQuery(q0);
    if (!q) return resume(onStep).then((r) => r || 'O que você quer ouvir?');
    onStep({ state: 'search', q });
    if (isConnected()) {
      try {
        const t = await token();
        if (!t) {
          // a autorização acabou de verdade → pede para conectar de novo; se foi só a internet, cai no caminho sem conta
          if (!isConnected()) {
            const text =
              'Sua conexão com o Spotify expirou. Conecte de novo em Configurações → Música.';
            onStep({ state: 'fail', q, text });
            return text;
          }
          throw new Error('sem acesso agora');
        }
        // (market=from_token sempre dava 403: o Kobi não pede essa permissão; busca direto sem ele)
        const r = await sp('GET', '/search?type=track,artist&limit=5&q=' + encodeURIComponent(q));
        if (!r || !r.ok) throw new Error('busca falhou'); // Spotify fora do ar ou sem internet: não é "não achei"
        type A = { name: string; uri: string; popularity?: number; images?: { url: string }[] };
        type Tr = {
          name: string;
          uri: string;
          artists: { name: string }[];
          album?: { uri?: string; images?: { url: string }[] };
        };
        const j = (await r.json()) as { artists?: { items?: A[] }; tracks?: { items?: Tr[] } };
        const artists = (j.artists && j.artists.items) || [];
        const tracks = (j.tracks && j.tracks.items) || [];
        // pediu um artista ("toca Natanzinho Lima")? toca as músicas dele
        const ar =
          artists.find((x) => nrm(x.name) === nrm(q)) ||
          artists.find(
            (x) =>
              nrm(q).includes(nrm(x.name)) && nrm(x.name).length >= 4 && (x.popularity || 0) > 20,
          );
        const tr = tracks[0];
        if (!ar && !tr) {
          const text = `Não achei "${q}" no Spotify. Pode falar o nome da música ou do cantor de outro jeito?`;
          onStep({ state: 'fail', q, text });
          return text;
        }
        const albumImgs = tr?.album?.images;
        const track: Track =
          ar && !(tr && nrm(tr.name) === nrm(q))
            ? {
                name: ar.name,
                artist: 'Músicas do artista',
                art: ((ar.images || [])[1] || (ar.images || [])[0] || { url: '' }).url || '',
              }
            : {
                name: (tr as Tr).name,
                artist: (tr as Tr).artists.map((x) => x.name).join(', '),
                art: (albumImgs?.[1] || albumImgs?.[0] || { url: '' }).url || '',
              };
        const isArtist = track.artist === 'Músicas do artista';
        // faixa: toca dentro do álbum (context_uri + offset), que o Spotify respeita melhor do que uma lista solta
        const body: { context_uri?: string; offset?: { uri: string }; uris?: string[] } = isArtist
          ? { context_uri: (ar as A).uri }
          : tr && tr.album && tr.album.uri
            ? { context_uri: tr.album.uri, offset: { uri: tr.uri } }
            : { uris: [(tr as Tr).uri] };
        onStep({ state: 'found', q, track });
        // se já está tocando outra coisa, pausa antes (senão às vezes o "play" só retoma a música anterior)
        const cur = deps.get();
        if (cur && cur.ok && cur.status === 4) {
          try {
            await sp('PUT', '/me/player/pause');
            await wait(300);
          } catch {
            // pausa falhou: segue
          }
        }
        let p = await playOn(body, () => onStep({ state: 'opening', q, track }));
        if (played(p) && !isArtist) {
          // confere se trocou de verdade; tenta de novo até 3 vezes
          for (let i = 0; i < 3; i++) {
            await wait(700);
            const u = await nowUri();
            if (!u || u === (tr as Tr).uri) break;
            p = await playOn(body);
          }
        }
        if (played(p)) {
          const text = `Tocando ${track.name}${isArtist ? '' : ' – ' + track.artist} 🎶`;
          onStep({ state: 'playing', q, track });
          return text;
        }
        const uri =
          body.context_uri && isArtist
            ? body.context_uri
            : tr
              ? tr.uri
              : (body.context_uri as string);
        if (p && p.status === 403) {
          const why = await whyNot(p);
          if (/premium/i.test(why)) {
            deps.openExternal(uri);
            const text = `Abri ${track.name} no Spotify — tocar direto pelo OpenKobi precisa do Spotify Premium.`;
            onStep({ state: 'fail', q, track, text });
            return text;
          }
        }
        deps.openExternal(uri);
        const text = `Abri ${track.name} no Spotify. Se não começar, dê play lá.`;
        onStep({ state: 'fail', q, track, text });
        return text;
      } catch {
        // cai para a busca sem conta
      }
    }
    // sem a conta conectada: acha a música/artista na internet e toca direto no app do Spotify
    try {
      const hit = await webFindSpotify(q);
      if (hit) {
        const track: Track = {
          name: hit.title || q,
          artist: hit.kind === 'artist' ? 'Músicas do artista' : hit.artist || '',
          art: '',
        };
        onStep({ state: 'found', q, track });
        if (deps.isMac) {
          if (await deps.mac.spotifyPlayUri(hit.uri)) {
            later(() => deps.mac.spotifyHide(), 1200);
            onStep({ state: 'playing', q, track });
            return `Tocando ${track.name} 🎶`;
          }
        } else {
          // com o Spotify já aberto, abrir o link já troca a faixa; mandar "play" por cima retomava a música anterior
          const c = deps.get();
          const wasOpen = !!(c && c.ok);
          deps.openExternal(hit.uri);
          await wait(2500);
          if (!wasOpen) deps.send('play');
          onStep({ state: 'playing', q, track });
          return `Abri ${track.name} no Spotify 🎶`;
        }
      }
    } catch {
      // usa a busca do próprio Spotify
    }
    deps.openExternal('spotify:search:' + encodeURIComponent(q));
    const text = `Abri a busca por "${q}" no Spotify. Conecte sua conta em Configurações → Música para eu tocar direto, sem abrir o Spotify.`;
    onStep({ state: 'fail', q, text });
    return text;
  }

  /** Dá play no que estava tocando (sem abrir o Spotify na frente); `null` = não deu, usa o jeito antigo. */
  async function resume(step: OnStep = () => {}): Promise<string | null> {
    // 4.9.22: o entalho mostra "sua música" girando enquanto abre; TODO caminho daqui termina com `playing` ou
    // `done`, senão o aviso ficava preso no entalho para sempre
    let opened = false;
    const onStep: OnStep = (st) => {
      if (st && st.state === 'opening') opened = true;
      step(st);
    };
    const finish = (n: ReturnType<typeof deps.get> | null | undefined): void => {
      if (!opened) return;
      if (n && n.title)
        step({
          state: 'playing',
          q: '',
          track: { name: n.title, artist: n.artist, art: n.art || '' },
        });
      else step({ state: 'done' });
    };
    const cur = () => deps.get();
    if (!isConnected()) {
      if (cur()?.ok) {
        deps.send('play');
        return 'Dando play ▶';
      }
      onStep({ state: 'opening', q: 'sua música' });
      launchSpotifyBg();
      for (let i = 0; i < 24 && !cur()?.ok; i++) await wait(500);
      await wait(1200);
      deps.send('play');
      if (cur()?.ok) {
        later(() => finish(cur()), 1500);
        return 'Abri o Spotify e dei play ▶';
      }
      finish(null);
      return null;
    }
    try {
      const p = await playOn(null, () => onStep({ state: 'opening', q: 'sua música' }));
      // 403 sem ser falta de Premium = "já está tocando" (o Spotify recusa o play repetido): conta como feito
      const ok =
        played(p) ||
        (!!p &&
          p.status === 403 &&
          !/premium/i.test(await whyNot(p)) &&
          !!cur() &&
          !!cur()?.ok &&
          cur()?.status === 4);
      if (ok) {
        later(() => finish(cur()), 1800);
        return 'Dando play ▶';
      }
      // não deu pela conta (sem Premium, sem internet…): tenta pelo controle de mídia do Windows
      finish(null);
      if (cur()?.ok) {
        deps.send('play');
        return 'Dando play ▶';
      }
      return null;
    } catch {
      finish(null);
      return null;
    }
  }

  function skipTo(index: number): void {
    for (let i = 0; i <= index; i++) deps.send('next');
  }

  let server: http.Server | null = null;
  /** Conecta a conta (OAuth PKCE): abre o navegador e espera o retorno em `127.0.0.1:8765`. */
  function connect(clientId0: unknown): Promise<{ ok: boolean; error?: string }> {
    return new Promise((resolve) => {
      const clientId = String(clientId0 || '').trim();
      if (!/^[a-f0-9]{32}$/i.test(clientId)) {
        resolve({ ok: false, error: 'Client ID inválido (são 32 letras/números).' });
        return;
      }
      const verifier = rnd(48).toString('base64url');
      const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
      const st = rnd(12).toString('hex');
      if (server) {
        try {
          server.close();
        } catch {
          // já estava fechado
        }
      }
      let finished = false;
      const srv = (deps.http ?? http).createServer(async (req, res) => {
        const u = new URL(req.url as string, REDIRECT_);
        if (u.pathname !== '/callback') {
          res.writeHead(404);
          res.end();
          return;
        }
        const code = u.searchParams.get('code');
        const page = (msg: string): string =>
          `<!doctype html><meta charset="utf-8"><body style="font-family:Segoe UI,sans-serif;background:#121212;color:#fff;display:grid;place-items:center;height:100vh;margin:0"><div style="text-align:center"><div style="font-size:54px">🎧</div><h2>${msg}</h2><p style="opacity:.6">Pode fechar esta aba e voltar para o DeskWidgets.</p></div>`;
        if (!code || u.searchParams.get('state') !== st) {
          res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(page('Conexão cancelada'));
          done({ ok: false, error: 'Autorização cancelada.' });
          return;
        }
        try {
          const r = await doFetch(SPOTIFY.token, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({
              grant_type: 'authorization_code',
              code,
              redirect_uri: REDIRECT_,
              client_id: clientId,
              code_verifier: verifier,
            }),
          });
          const j = (await r.json()) as {
            access_token: string;
            refresh_token: string;
            expires_in: number;
            error_description?: string;
            error?: string;
          };
          if (!r.ok) throw new Error(j.error_description || j.error || 'erro');
          auth = {
            clientId,
            access: j.access_token,
            refresh: j.refresh_token,
            exp: clock() + j.expires_in * 1000,
          };
          saveAuth();
          try {
            const me = await api<{ display_name?: string; id: string }>('/me');
            if (me) {
              auth.user = me.display_name || me.id;
              saveAuth();
            }
          } catch {
            // sem o nome do usuário: conecta mesmo assim
          }
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(page('Spotify conectado! ✅'));
          state.artKey = '';
          deps.send('refresh');
          done({ ok: true });
        } catch (e) {
          res.writeHead(500, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(page('Não deu certo: ' + String((e as Error).message || e)));
          done({ ok: false, error: String((e as Error).message || e) });
        }
      });
      server = srv;
      // F16 #30: fecha apenas a instância local `srv`, nunca um segundo `connect()` posterior
      const done = (res: { ok: boolean; error?: string }): void => {
        if (finished) return;
        finished = true;
        later(() => {
          try {
            srv.close();
          } catch {
            // já estava fechado
          }
          if (server === srv) server = null;
        }, 500);
        resolve(res);
      };
      srv.on('error', () =>
        done({ ok: false, error: `A porta ${REDIRECT_PORT_} está em uso.` }),
      );
      srv.listen(REDIRECT_PORT_, '127.0.0.1', () => {
        deps.openExternal(
          SPOTIFY.authorize +
            new URLSearchParams({
              client_id: clientId,
              response_type: 'code',
              redirect_uri: REDIRECT_,
              code_challenge_method: 'S256',
              code_challenge: challenge,
              scope: SCOPES,
              state: st,
            }),
        );
      });
      later(() => {
        if (server === srv) done({ ok: false, error: 'Tempo esgotado. Tente de novo.' });
      }, 5 * 60e3);
    });
  }

  function disconnect(): void {
    const a = loadAuth();
    auth = { clientId: a.clientId };
    saveAuth();
    state.artUrl = null;
    state.now = { ...state.now, art: null, connected: false };
    state.onChange(state.now);
  }

  /** Dispositivos do Spotify Connect (PC, celular, caixas…). */
  async function devices() {
    if (!isConnected())
      return {
        ok: false,
        error: 'Conecte sua conta do Spotify em Configurações → Música.',
        devices: [] as unknown[],
      };
    try {
      const j = await api<{ devices?: Dev[] }>('/me/player/devices');
      return {
        ok: true,
        devices: ((j && j.devices) || []).map((d) => ({
          id: d.id,
          name: d.name,
          type: d.type,
          icon: DEV_ICON[d.type as string] || '🔈',
          active: d.is_active,
          volume: d.volume_percent,
        })),
      };
    } catch {
      return { ok: false, error: 'Não consegui ler os dispositivos.', devices: [] as unknown[] };
    }
  }

  async function transfer(id: string): Promise<{ ok: boolean; error?: string }> {
    try {
      const r = await sp('PUT', '/me/player', { device_ids: [id], play: true });
      if (played(r)) return { ok: true };
      if (!r)
        return {
          ok: false,
          error: 'Não consegui falar com o Spotify agora. Confira a internet e tente de novo.',
        };
      return {
        ok: false,
        error:
          r.status === 403
            ? 'Trocar o dispositivo pelo OpenKobi precisa do Spotify Premium.'
            : 'Não consegui trocar (' + r.status + ').',
      };
    } catch (e) {
      return { ok: false, error: String((e as Error).message || e) };
    }
  }

  /** Volume só do Spotify (no aparelho que está tocando); -1 se não der (sem conta, sem Premium, nada tocando). */
  async function spVolume(set?: number | null): Promise<number> {
    if (!isConnected()) return -1;
    try {
      const d = ((await devices()).devices as { active?: boolean; volume?: number }[]).find(
        (x) => x.active,
      );
      if (!d || d.volume == null) return -1;
      if (set == null || set < 0) return d.volume;
      const v = Math.max(0, Math.min(100, Math.round(set)));
      const r = await sp('PUT', '/me/player/volume?volume_percent=' + v);
      return played(r) ? v : -1;
    } catch {
      return -1;
    }
  }

  return {
    isConnected,
    status,
    token,
    sp,
    api,
    fetchArt,
    queue,
    playSearch,
    resume,
    skipTo,
    connect,
    disconnect,
    devices,
    transfer,
    spVolume,
    setWebSearch,
    webFindSpotify,
  };
}
export type Spotify = ReturnType<typeof createSpotify>;

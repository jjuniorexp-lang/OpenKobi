/**
 * URLs externas do Kobi (AUDITORIA §6.3).
 *
 * D5 (ADR 005): nenhuma URL, host ou chave do autor original fica no código. Os servidores do
 * próprio dono do projeto (`ServerEndpoints`) vêm de `config/endpoints.json`, que não vai para o git,
 * e, fora do app empacotado, podem ser sobrescritos por variáveis `KOBI_*`. O arquivo é lido por
 * `main/config/endpoints.ts`; aqui ficam o tipo, a validação e as URLs de serviços de terceiros.
 */
import { z } from 'zod';

/** Servidores do dono do projeto. `''` = não configurado (o recurso se comporta como "servidor fora do ar"). */
export interface ServerEndpoints {
  /** Base de `/avisos`, `/stt`, `/voz/*`, `/mapa`. */
  licenseApi: string;
  /** `latest.json` do updater. */
  updateFeed: string;
  /** Página mostrada quando o feed não traz `page`. */
  updatePage: string;
  /** Checkout aberto no navegador (e origem aceita para o link que o servidor devolve). */
  checkoutUrl: string;
  /** T18.34: id (32 letras a-p) da extensão "Kobi no Chrome" aceita em `chrome-extension://<id>`. */
  chromeExtId: string;
}

export const EMPTY_ENDPOINTS: ServerEndpoints = {
  licenseApi: '',
  updateFeed: '',
  updatePage: '',
  checkoutUrl: '',
  chromeExtId: '',
};

/** Variável de ambiente (só fora do app empacotado) → campo. */
export const ENV_OVERRIDES: Record<string, keyof ServerEndpoints> = {
  KOBI_LICENSE_API: 'licenseApi',
  KOBI_UPDATE_FEED: 'updateFeed',
  KOBI_UPDATE_PAGE: 'updatePage',
  KOBI_CHECKOUT_URL: 'checkoutUrl',
  KOBI_CHROME_EXT_ID: 'chromeExtId',
};

/** `https://` em qualquer host; `http://` só para a própria máquina (servidor de desenvolvimento). */
export function isAllowedUrl(u: string): boolean {
  try {
    const url = new URL(u);
    if (url.protocol === 'https:') return true;
    return url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  } catch {
    return false;
  }
}

const urlField = z
  .string()
  .refine(isAllowedUrl, 'URL inválida (use https://, ou http:// só para localhost)');

const FILE_SCHEMA = z.object({
  licenseApi: urlField.optional(),
  updateFeed: urlField.optional(),
  updatePage: urlField.optional(),
  checkoutUrl: urlField.optional(),
  chromeExtId: z
    .string()
    .trim()
    .regex(/^$|^[a-p]{32}$/i, 'id da extensão Chrome inválido (32 letras a-p)')
    .optional(),
});

export interface ResolveOptions {
  /** `false` no app empacotado: as variáveis de ambiente são ignoradas. */
  allowEnv: boolean;
  warn?: (message: string) => void;
}

/**
 * Junta o conteúdo do arquivo (já lido; `undefined` se não existe) com as variáveis de ambiente.
 * Campo inválido é descartado com um aviso, nunca derruba o app.
 */
export function resolveEndpoints(
  file: unknown,
  env: Record<string, string | undefined>,
  { allowEnv, warn = () => {} }: ResolveOptions,
): ServerEndpoints {
  const out: ServerEndpoints = { ...EMPTY_ENDPOINTS };
  const apply = (source: string, raw: Record<string, unknown>) => {
    for (const key of Object.keys(EMPTY_ENDPOINTS) as (keyof ServerEndpoints)[]) {
      const v = raw[key];
      // '' ou espaços = não configurado (mesmo tratamento das variáveis de ambiente)
      if (v === undefined || (typeof v === 'string' && v.trim() === '')) continue;
      const one = FILE_SCHEMA.shape[key].safeParse(v);
      if (!one.success) {
        warn(`endpoints: ${source}: "${key}" ignorado (${one.error.issues[0]?.message})`);
        continue;
      }
      out[key] = String(one.data).trim();
    }
  };

  if (file !== undefined) {
    if (file && typeof file === 'object' && !Array.isArray(file))
      apply('config/endpoints.json', file as Record<string, unknown>);
    else warn('endpoints: config/endpoints.json deve ser um objeto JSON; ignorado');
  }
  if (allowEnv) {
    const fromEnv: Record<string, unknown> = {};
    for (const [name, key] of Object.entries(ENV_OVERRIDES)) {
      const v = env[name];
      if (v === undefined || v === '') continue;
      fromEnv[key] = v;
    }
    apply('variável de ambiente', fromEnv);
  }
  out.licenseApi = out.licenseApi.replace(/\/+$/, '');
  out.chromeExtId = out.chromeExtId.toLowerCase();
  return out;
}

/** O servidor de licenças está configurado? (o `SERVER_ON` do original, que testava um marcador no host). */
export const isServerOn = (e: ServerEndpoints): boolean => e.licenseApi !== '';

/* ------------------------------------------------------------------ */
/* Serviços de terceiros (não são do autor): chave do usuário ou públicos */
/* ------------------------------------------------------------------ */

/** Provedores de IA e de voz na nuvem (chave do usuário). */
export const AI = {
  ollama: 'http://127.0.0.1:11434',
  openaiBase: 'https://api.openai.com/v1',
  geminiBase: 'https://generativelanguage.googleapis.com/v1beta/openai',
  groqBase: 'https://api.groq.com/openai/v1',
  /** 4.9.21 (ai.js:3086). */
  perplexityBase: 'https://api.perplexity.ai',
  openaiImages: 'https://api.openai.com/v1/images/generations',
  groqTranscriptions: 'https://api.groq.com/openai/v1/audio/transcriptions',
  openaiTranscriptions: 'https://api.openai.com/v1/audio/transcriptions',
  groqChat: 'https://api.groq.com/openai/v1/chat/completions',
  openaiChat: 'https://api.openai.com/v1/chat/completions',
  ollamaDownloadWin: 'https://ollama.com/download/OllamaSetup.exe',
  ollamaDownloadMac: 'https://ollama.com/download/mac',
} as const;

export const SPOTIFY = {
  token: 'https://accounts.spotify.com/api/token',
  authorize: 'https://accounts.spotify.com/authorize?',
  api: 'https://api.spotify.com/v1',
} as const;

export const INTEGRATIONS = {
  todoistV1: 'https://api.todoist.com/api/v1/',
  todoistRest: 'https://api.todoist.com/rest/v2/',
  /** integrations.js:148 — o token vai depois de `bot`. */
  telegramBotBase: 'https://api.telegram.org/bot',
} as const;

/** Dados públicos usados pelas ferramentas da IA e pelos widgets. */
export const DATA = {
  openMeteoForecast: 'https://api.open-meteo.com/v1/forecast?latitude=',
  openMeteoGeocoding: 'https://geocoding-api.open-meteo.com/v1/search?count=1&language=pt&name=',
  quotes: 'https://economia.awesomeapi.com.br/json/last/',
  translateGoogle: 'https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=',
  translateMyMemory: 'https://api.mymemory.translated.net/get?q=',
  newsSearch: 'https://news.google.com/rss/search?q=',
  newsTop: 'https://news.google.com/rss?hl=pt-BR&gl=BR&ceid=BR:pt-419',
} as const;

/** Pesquisa na web (scraping) e abertura de pesquisas no navegador. */
export const SEARCH = {
  duckHtml: 'https://html.duckduckgo.com/html/?q=',
  duckLite: 'https://lite.duckduckgo.com/lite/',
  duckBrowser: 'https://duckduckgo.com/?kl=br-pt&q=',
  bing: 'https://www.bing.com/search?q=',
  google: 'https://www.google.com/search?q=',
  youtubeResults: 'https://www.youtube.com/results?search_query=',
  youtubeWatch: 'https://www.youtube.com/watch?v=',
  youtubeMusicSearch: 'https://music.youtube.com/search?q=',
  deezerSearch: 'https://www.deezer.com/search/',
  chatgptQuery: 'https://chatgpt.com/?q=',
} as const;

/** Downloads sob demanda (Piper). */
export const TTS = {
  piperZip:
    'https://github.com/rhasspy/piper/releases/download/2023.11.14-2/piper_windows_amd64.zip',
  voicesPtBr: 'https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/pt/pt_BR/',
  voicesPt: 'https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/pt/',
} as const;

/** Outros: calendário, WhatsApp Web e páginas de senha de app do e-mail. */
export const OTHER = {
  googleCalendarRender: 'https://calendar.google.com/calendar/render?',
  whatsappWebSend: 'https://web.whatsapp.com/send?phone=',
  /** WhatsApp no Kobi (4.9.21, main.js:5533). */
  whatsappWeb: 'https://web.whatsapp.com/',
  /**
   * Smart Life / Tuya (4.9.22): nuvem da Tuya e o identificador PÚBLICO do cliente do Home Assistant (SDK
   * `tuya-device-sharing-sdk`, MIT): de terceiros, não é do autor original nem do Kobi.
   */
  /** 4.9.25: placar de futebol (API pública da ESPN, sem chave). */
  espnSearch: 'https://site.web.api.espn.com/apis/search/v2?query=',
  espnSoccer: 'https://site.api.espn.com/apis/site/v2/sports/soccer/',
  duckDucky:'https://duckduckgo.com/?q=',
  /** 4.9.22: miniatura e resumo das notícias (Bing), radar de chuva e foto do assunto (Wikipédia). */
  bingNews: 'https://www.bing.com/news/search?q=',
  rainviewer: 'https://api.rainviewer.com/public/weather-maps.json',
  wikiSearch:
    'https://pt.wikipedia.org/w/api.php?action=query&format=json&generator=search&gsrlimit=1&prop=pageimages|info&inprop=url&piprop=thumbnail&pithumbsize=640&gsrsearch=',
  smartLife: {
    gateway: 'https://apigw.iotbing.com',
    client: 'HA_3y9q4ak7g4ephrvke',
    schema: 'haauthorize',
  },
  appPasswords: {
    google: 'https://myaccount.google.com/apppasswords',
    yahoo: 'https://login.yahoo.com/account/security',
    apple: 'https://account.apple.com/account/manage',
    microsoft: 'https://account.live.com/proofs/AppPassword',
  },
} as const;

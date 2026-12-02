/** Clima, cotação, tradução, notícias, conta e data/hora (features.js:457-553, 702-789, 1009-1036). */
import { DATA, OTHER } from '../../../shared/endpoints';
import { norm, pad } from '../../../shared/util/text';
import { calc } from './calc';
import { str, type FeatEnv, type FeatMap } from './env';

async function json(x: FeatEnv, url: string): Promise<Record<string, unknown>> {
  const r = await x.fetchFn(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 OpenKobi' },
    signal: AbortSignal.timeout(9000),
  });
  if (!r.ok) throw new Error(String(r.status));
  return (await r.json()) as Record<string, unknown>;
}

/** Código de tempo da Open-Meteo (WMO) em português. */
export const WMO = (c: number): string =>
  c === 0
    ? 'céu limpo'
    : c <= 2
      ? 'poucas nuvens'
      : c === 3
        ? 'nublado'
        : c <= 48
          ? 'neblina'
          : c <= 57
            ? 'garoa'
            : c <= 67
              ? 'chuva'
              : c <= 77
                ? 'neve'
                : c <= 82
                  ? 'pancadas de chuva'
                  : 'tempestade';

export const DAYS_TO: Record<string, string> = {
  natal: '12-25',
  'ano novo': '01-01',
  'dia das criancas': '10-12',
  'dia dos namorados': '06-12',
  halloween: '10-31',
};

type Num = number[];
interface Forecast {
  current: {
    time: string;
    temperature_2m: number;
    apparent_temperature: number;
    weather_code: number;
    is_day: number;
  };
  hourly?: {
    time?: string[];
    temperature_2m: Num;
    weather_code: Num;
    precipitation_probability?: Num;
    is_day?: Num;
  };
  daily: {
    weather_code: Num;
    temperature_2m_max: Num;
    temperature_2m_min: Num;
    precipitation_probability_max: Num;
  };
}

const unent = (s: unknown): string =>
  String(s || '')
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCharCode(Number(n)))
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');

/** 4.9.22 (features.js:20-61): cartão das notícias com miniatura e resumo de cada uma, pelo Bing Notícias (até ~3,5 s). */
export async function newsCard(titles: string[], x: FeatEnv): Promise<void> {
  const one = async (full: string) => {
    const m = /^(.*?)\s+[-–]\s+([^-–]{2,40})$/.exec(full);
    const t = m ? (m[1] as string) : full;
    const src = m ? (m[2] as string) : '';
    let img = '',
      d = '';
    try {
      const r = await x.fetchFn(
        `${OTHER.bingNews}${encodeURIComponent(t.slice(0, 120))}&format=rss&setlang=pt-BR&cc=BR&mkt=pt-BR`,
        { signal: AbortSignal.timeout(3500) },
      );
      const body = await r.text();
      const im = /<News:Image>([^<]+)<\/News:Image>/.exec(body);
      if (im) img = unent(im[1]).replace(/^http:/, 'https:') + '&w=320&h=180&c=14';
      const it = /<item>[\s\S]*?<description>([\s\S]*?)<\/description>/.exec(body);
      if (it)
        d = unent(unent((it[1] as string).replace(/<!\[CDATA\[|\]\]>/g, '')))
          .replace(/<[^>]+>/g, '')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 260);
    } catch {
      /* sem foto: o cartão mostra só o título */
    }
    return { t, src, img, d };
  };
  x.st.card = { type: 'news', items: await Promise.all(titles.map(one)) };
}

// 4.9.25 (features.js:1205-1344): placar de futebol pela API pública da ESPN, sem chave
const LIGAS = [
  'bra.1',
  'bra.2',
  'bra.copa_do_brazil',
  'conmebol.libertadores',
  'conmebol.sudamericana',
  'conmebol.recopa',
  'bra.camp.carioca',
  'bra.camp.paulista',
  'bra.camp.mineiro',
  'bra.camp.gaucho',
  'fifa.world',
  'fifa.friendly',
  'fifa.worldq.conmebol',
  'conmebol.america',
  'fifa.cwc',
  'uefa.champions',
  'uefa.europa',
  'eng.1',
  'esp.1',
  'ita.1',
  'ger.1',
  'fra.1',
  'por.1',
  'arg.1',
  'usa.1',
  'ksa.1',
];
const ymd = (d: Date): string =>
  `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;

interface Competitor {
  homeAway?: string;
  score?: unknown;
  team?: { id?: unknown; shortDisplayName?: string; displayName?: string };
}
interface SportEvent {
  date?: string;
  name?: string;
  shortName?: string;
  season?: { slug?: string };
  competitions?: {
    competitors?: Competitor[];
    status?: { displayClock?: string; type: { state?: string; shortDetail?: string } };
  }[];
}
const nome = (c: Competitor | undefined): string =>
  (c?.team && (c.team.shortDisplayName || c.team.displayName)) || '?';
const when = (d: Date, long: Intl.DateTimeFormatOptions): string => d.toLocaleDateString('pt-BR', long);
const hour = (d: Date): string => d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const DAY_FMT: Intl.DateTimeFormatOptions = { weekday: 'long', day: '2-digit', month: '2-digit' };

async function placar(a: Record<string, unknown>, x: FeatEnv): Promise<string> {
  const q = String(a['time'] || '')
    .replace(/[?!.]/g, '')
    .trim();
  if (!q) return 'De qual time, senhor?';
  let team: { id: string; name: string } | null = null;
  try {
    const s = (await json(x, `${OTHER.espnSearch}${encodeURIComponent(q)}&limit=10`)) as {
      results?: { type?: string; contents?: { uid?: string; displayName?: string }[] }[];
    };
    const base = /sub|u ?\d\d|femin|women/i.test(q);
    for (const g of s.results || [])
      if (g.type === 'team')
        for (const c of g.contents || []) {
          const id = (String(c.uid || '').match(/^s:600~t:(\d+)/) || [])[1]; // s:600 = futebol
          if (id && (base || !/\bU-?\d\d\b|women|femenin|feminino/i.test(c.displayName || ''))) {
            team = { id, name: c.displayName as string };
            break;
          }
          if (team) break;
        }
  } catch {
    // busca fora do ar
  }
  if (!team) return `Não achei o time "${q}" nos placares.`;
  const t0 = team;
  const has = (ev: SportEvent): boolean =>
    ((ev.competitions || [])[0] || { competitors: [] }).competitors?.some(
      (c) => String(c.team && c.team.id) === t0.id,
    ) ?? false;
  const day = async (d: string): Promise<SportEvent | undefined> =>
    (
      await Promise.all(
        LIGAS.map((l) =>
          json(x, OTHER.espnSoccer + l + '/scoreboard' + (d ? '?dates=' + d : '')).then(
            (j) => ((j as { events?: SportEvent[] }).events || []) as SportEvent[],
            () => [] as SportEvent[],
          ),
        ),
      )
    )
      .flat()
      .find(has);
  const hoje = new Date(),
    ontem = new Date(Date.now() - 864e5);
  const ev =
    a['quando'] === 'ontem'
      ? (await day(ymd(ontem))) || (await day(''))
      : (await day('')) || (await day(ymd(hoje))) || (await day(ymd(ontem)));
  if (ev) {
    const cp = ev.competitions?.[0] as NonNullable<SportEvent['competitions']>[number];
    const st = (cp.status as NonNullable<typeof cp.status>).type;
    const list = cp.competitors || [];
    const H = list.find((c) => c.homeAway === 'home') || (list[0] as Competitor);
    const A = list.find((c) => c !== H);
    const date = new Date(ev.date as string);
    if (st.state === 'pre') {
      const dia = date.toDateString() === hoje.toDateString() ? 'hoje' : when(date, DAY_FMT);
      const contra = String(H.team?.id) === t0.id ? nome(A) : nome(H);
      return `O próximo jogo do ${t0.name} é contra o ${contra}, ${dia}, às ${hour(date)}.`;
    }
    const pl = `${nome(H)} ${String(H.score)} x ${String(A?.score)} ${nome(A)}`;
    if (st.state === 'in')
      return `Ao vivo: ${pl}, ${String(cp.status?.displayClock || st.shortDetail || '').replace(/'$/, '')} minutos.`;
    const pen = /pen/i.test(st.shortDetail || '') ? ' (decidido nos pênaltis)' : '';
    const past = date.toDateString() === hoje.toDateString() ? '' : ' ontem';
    return `Terminou${past}: ${pl}${pen}.`;
  }
  // não jogou hoje nem ontem: diz o próximo jogo
  try {
    const t = (await json(x, OTHER.espnSoccer + 'bra.1/teams/' + t0.id).catch(() =>
      json(x, OTHER.espnSoccer + 'all/teams/' + t0.id),
    )) as { team?: { nextEvent?: SportEvent[] } };
    const n = ((t.team || {}).nextEvent || [])[0];
    if (n) {
      const d = new Date(n.date as string);
      const cs = ((n.competitions || [])[0] || {}).competitors || [];
      const o = cs.find((c) => String(c.team && c.team.id) !== t0.id);
      const contra = o ? nome(o) : n.shortName || n.name;
      return `O ${t0.name} não jogou hoje. O próximo jogo é contra o ${String(contra)}, ${when(d, DAY_FMT)}, às ${hour(d)}.`;
    }
  } catch {
    // sem o próximo jogo: responde só que não jogou
  }
  return `O ${t0.name} não jogou hoje nem ontem.`;
}

export const infoTools: FeatMap = {
  placar: (a, x) => placar(a, x),

  async clima(a, x) {
    let c = x.C().getState().settings.city as
      { name: string; lat: number; lon: number } | null | undefined;
    if (a['cidade']) {
      const g = (await json(
        x,
        DATA.openMeteoGeocoding + encodeURIComponent(a['cidade'] as string),
      )) as {
        results?: { name: string; latitude: number; longitude: number }[];
      };
      if (g.results && g.results[0])
        c = { name: g.results[0].name, lat: g.results[0].latitude, lon: g.results[0].longitude };
    }
    if (!c) return 'Escolha uma cidade nas configurações de clima.';
    const d = (await json(
      x,
      `${DATA.openMeteoForecast}${c.lat}&longitude=${c.lon}&current=temperature_2m,weather_code,apparent_temperature,is_day&hourly=temperature_2m,weather_code,precipitation_probability,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=3`,
    )) as unknown as Forecast;
    const dd = d.daily;
    // cartão visual do entalho (reply.card): condição, temperatura, mín/máx, chance de chuva e as próximas horas
    try {
      const hh = (d.hourly || {}) as NonNullable<Forecast['hourly']>,
        T = hh.time || [];
      const i0 = Math.max(
        0,
        T.findIndex((t) => String(t).slice(0, 13) === String(d.current.time).slice(0, 13)),
      );
      const hours = [];
      for (let i = i0 + 1; i < T.length && hours.length < 5; i++)
        hours.push({
          h: Number(String(T[i]).slice(11, 13)),
          temp: Math.round(hh.temperature_2m[i] as number),
          code: hh.weather_code[i],
          rain: hh.precipitation_probability ? hh.precipitation_probability[i] : null,
          day: !hh.is_day || !!hh.is_day[i],
        });
      x.st.card = {
        type: 'weather',
        city: c.name,
        temp: Math.round(d.current.temperature_2m),
        feels: Math.round(d.current.apparent_temperature),
        code: d.current.weather_code,
        day: d.current.is_day !== 0,
        desc: WMO(d.current.weather_code),
        min: Math.round(dd.temperature_2m_min[0] as number),
        max: Math.round(dd.temperature_2m_max[0] as number),
        rain: dd.precipitation_probability_max[0],
        hours,
      };
    } catch {
      // sem cartão: a resposta em texto continua igual
    }
    return `${c.name}: agora ${Math.round(d.current.temperature_2m)}°C (sensação ${Math.round(d.current.apparent_temperature)}°), ${WMO(d.current.weather_code)}. Hoje ${Math.round(dd.temperature_2m_min[0] as number)}°–${Math.round(dd.temperature_2m_max[0] as number)}°, chuva ${dd.precipitation_probability_max[0]}%. Amanhã ${Math.round(dd.temperature_2m_min[1] as number)}°–${Math.round(dd.temperature_2m_max[1] as number)}°, ${WMO(dd.weather_code[1] as number)}.`;
  },

  calcular(a) {
    const v = calc(a['expressao']);
    return v == null
      ? 'Não consegui entender essa conta.'
      : `${a['expressao']} = ${String(v).replace('.', ',')}`;
  },

  async cotacao(a, x) {
    const m = norm(a['moeda']);
    const code = /euro/.test(m)
      ? 'EUR'
      : /libra/.test(m)
        ? 'GBP'
        : /bit|btc/.test(m)
          ? 'BTC'
          : /peso/.test(m)
            ? 'ARS'
            : 'USD';
    const j = await json(x, `${DATA.quotes}${code}-BRL`);
    const q = j[code + 'BRL'] as { name: string; bid: string; pctChange: string };
    return `${q.name}: R$ ${Number(q.bid).toLocaleString('pt-BR', { minimumFractionDigits: code === 'BTC' ? 0 : 2, maximumFractionDigits: code === 'BTC' ? 0 : 3 })} (variação hoje ${q.pctChange}%).`;
  },

  async traduzir(a, x) {
    // F16 #34: coerção explícita com `str()` se `para` não for texto (ex.: número)
    const to = (str(a['para']).trim() || 'en').slice(0, 2).toLowerCase();
    const txt = str(a['texto']).slice(0, 1500);
    if (!txt.trim()) return 'O que você quer traduzir?';
    // tradução automática do Google (qualquer idioma de origem); o MyMemory fica de reserva
    try {
      const g = JSON.parse(
        await x.httpsText(`${DATA.translateGoogle}${to}&dt=t&q=${encodeURIComponent(txt)}`),
      ) as [string][][];
      const t = (g[0] || [])
        .map((p) => p[0])
        .join('')
        .trim();
      if (t) return `Tradução (${to}): ${t}`;
    } catch {
      // tenta a reserva
    }
    try {
      const j = (await json(
        x,
        `${DATA.translateMyMemory}${encodeURIComponent(txt.slice(0, 450))}&langpair=pt|${to}&mt=1`,
      )) as { matches?: { segment: string; translation?: string; quality?: unknown }[] };
      const clean = (s: unknown): string =>
        norm(s)
          .replace(/[^a-z0-9 ]/g, '')
          .replace(/\s+/g, ' ')
          .trim();
      const best = (j.matches || [])
        .filter(
          (m) =>
            clean(m.segment) === clean(txt) && m.translation && clean(m.translation) !== clean(txt),
        )
        .sort((p, q) => Number(q.quality || 0) - Number(p.quality || 0))[0];
      if (best) return `Tradução (${to}): ${(best.translation as string).trim()}`;
    } catch {
      // sem tradução
    }
    const C = x.C();
    return C.aiOn && C.aiOn()
      ? `[Serviço de tradução fora do ar] Traduza você mesmo para o idioma "${to}" e responda só com a tradução: ${txt}`
      : 'Não consegui traduzir agora. Tente de novo em instantes.';
  },

  async noticias(a, x) {
    const url = a['tema']
      ? `${DATA.newsSearch}${encodeURIComponent(a['tema'] as string)}&hl=pt-BR&gl=BR&ceid=BR:pt-419`
      : DATA.newsTop;
    const r = await x.fetchFn(url, { signal: AbortSignal.timeout(9000) });
    const t = await r.text();
    const raw = [...t.matchAll(/<item>[\s\S]*?<title>([\s\S]*?)<\/title>/g)].slice(0, 6).map((m) =>
      (m[1] as string)
        .replace(/<!\[CDATA\[|\]\]>/g, '')
        .replace(/&amp;/g, '&')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'"),
    );
    // 4.9.22: fala só o título (sem o jornal, que aparece no cartão com a foto)
    const items = raw.slice(0, 5).map((s) => '- ' + s.replace(/\s+[-–]\s+[^-–]{2,40}$/, ''));
    if (raw.length) await newsCard(raw.slice(0, 5), x).catch(() => undefined);
    return items.length
      ? `Notícias${a['tema'] ? ' sobre ' + a['tema'] : ''}:\n${items.join('\n')}`
      : 'Não encontrei notícias agora.';
  },

  data_hora(a, x) {
    const now = new Date();
    if (a['ate']) {
      let iso = a['ate'] as string;
      const k = norm(a['ate']);
      const y = now.getFullYear();
      if (DAYS_TO[k]) {
        iso = `${y}-${DAYS_TO[k]}`;
        if (new Date(iso + 'T00:00').getTime() < now.getTime()) iso = `${y + 1}-${DAYS_TO[k]}`;
      }
      const t = new Date(iso + 'T00:00');
      if (isNaN(t.getTime())) return 'Não entendi a data.';
      const days = Math.ceil((t.getTime() - new Date(now.toDateString()).getTime()) / 864e5);
      const label = t.toLocaleDateString('pt-BR', {
        weekday: 'long',
        day: '2-digit',
        month: 'long',
      });
      x.st.card = { type: 'days', days, label: String(a['ate']), date: label };
      return `Faltam ${days} dia(s) para ${a['ate']} (${label}).`;
    }
    x.st.card = { type: 'time' };
    return `Agora são ${pad(now.getHours())}:${pad(now.getMinutes())} de ${now.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' })}.`;
  },
};

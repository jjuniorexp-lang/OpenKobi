/**
 * Cartões visuais do entalho e animações do Protocolo Despertar (4.9.22, notch.js:1006-1215, 1800-1915):
 * mapa escuro + radar de chuva, notícias, tarefas, música subindo, tour do clima e som whoosh.
 */
import { p2 } from '../../shared/ui/dom';
import { esc } from '../../shared/ui/esc';
import type { HourCard, KCard, MapCfg, NewsItemCard } from './types';

export const KC_SIZE: Record<string, [number, number]> = {
  weather: [470, 178],
  timer: [400, 104],
  time: [400, 104],
  days: [400, 104],
  pc: [430, 132],
  news: [560, 150],
  tasks: [470, 132],
  musicup: [440, 112],
  wxmap: [470, 178],
};

export const wxEm = (c: number, day: boolean): string =>
  c === 0
    ? day
      ? '☀️'
      : '🌙'
    : c <= 2
      ? day
        ? '🌤️'
        : '☁️'
      : c === 3
        ? '☁️'
        : c <= 48
          ? '🌫️'
          : c <= 57
            ? '🌦️'
            : c <= 67
              ? '🌧️'
              : c <= 77
                ? '❄️'
                : c <= 82
                  ? '🌧️'
                  : c <= 86
                    ? '❄️'
                    : '⛈️';

export const wxKind = (c: number, day: boolean): string =>
  c >= 51 && !(c >= 71 && c <= 77) && !(c >= 85 && c <= 86)
    ? 'rain'
    : c >= 71
      ? 'snow'
      : !day
        ? 'night'
        : c <= 2
          ? 'sun'
          : 'cloud';

export const kcClock = (ms: number): string => {
  const s = Math.max(0, Math.round(ms / 1000)),
    h = Math.floor(s / 3600),
    m = Math.floor((s % 3600) / 60);
  return (h ? h + ':' + p2(m) : p2(m)) + ':' + p2(s % 60);
};

export const kcN = (v: unknown): number =>
  Number.isFinite(Number(v)) ? Math.round(Number(v)) : 0;

/** Mapa escuro (3x3 pedaços de 256 px) centrado na cidade + camada opcional de radar de chuva. */
export function mapLayer(c: MapCfg, zoom: boolean): string {
  const z = c.z || 7,
    n = 2 ** z,
    lr = (Number(c.lat) * Math.PI) / 180;
  const fx = ((Number(c.lon) + 180) / 360) * n,
    fy = ((1 - Math.log(Math.tan(lr) + 1 / Math.cos(lr)) / Math.PI) / 2) * n;
  const tx = Math.floor(fx),
    ty = Math.floor(fy);
  const cx = 256 + (fx - tx) * 256,
    cy = 256 + (fy - ty) * 256;
  let t = '';
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      const x = (((tx + dx) % n) + n) % n,
        y = ty + dy,
        st = `left:${(dx + 1) * 256}px;top:${(dy + 1) * 256}px`;
      t += `<img src="https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/${z}/${y}/${x}" style="${st}" alt="">`;
      if (c.radar)
        t += `<img class="rd" src="${esc(String(c.radar).replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y)))}" style="${st}" alt="">`;
    }
  return `<div class="kmap-g${zoom ? '' : ' still'}" style="--cx:${cx.toFixed(1)}px;--cy:${cy.toFixed(1)}px">${t}</div>`;
}

export function newsSlideHTML(
  c: KCard,
  index: number,
): { html: string; fixed: boolean; idx: number; item: NewsItemCard } | null {
  const L = c.items || [];
  if (!L.length) return null;
  const idx = Math.max(0, Math.min(L.length - 1, index));
  const n = L[idx] as NewsItemCard;
  const pic = (x: NewsItemCard) =>
    x.img ? `<img src="${esc(x.img)}" alt="">` : '<span class="kc-em">📰</span>';
  if (c.fixed) {
    const main = c.pile
      ? `<div class="kcn-main kcn-done"><span class="kc-em">🗞️</span><div class="kc-m"><small>Resumo de hoje</small><b>${L.length} ${L.length === 1 ? 'notícia' : 'notícias'} para o senhor</b></div></div>`
      : `<div class="kcn-main" data-i="${idx}">${pic(n)}<div class="kc-m"><small>${esc(n.src || 'Notícia')} · ${idx + 1} de ${L.length}</small><b>${esc(n.t)}</b>${n.d ? `<p class="kcn-d">${esc(n.d)}</p>` : ''}<div class="kcn-btns"><button data-seq="next">Próxima notícia ▶</button><button data-seq="skip">Pular notícias ⏭</button></div></div></div>`;
    const strip = `<div class="kcn-strip">${L.map((x, k) => `<div class="kns${!c.pile && k === idx ? ' on' : ''}${c.pile || k < idx ? ' done' : ''}" data-seqgo="${k}" style="animation-delay:${k * 0.06}s">${x.img ? `<img src="${esc(x.img)}" alt="">` : ''}<div><b>${esc(x.t)}</b><span>${esc(x.d || x.src || '')}</span></div></div>`).join('')}</div>`;
    return { html: main + strip, fixed: true, idx, item: n };
  }
  const html = `${pic(n)}<div class="kc-m"><small>${esc(n.src || 'Notícia')} · ${idx + 1} de ${L.length}</small><b>${esc(n.t)}</b><div class="kcn-dots">${L.map((_, k) => `<i class="${k === idx ? 'on' : ''}"></i>`).join('')}</div></div>`;
  return { html, fixed: false, idx, item: n };
}

export function renderKCardHTML(
  c: KCard,
  hm: (d: Date) => string,
  onNewsMount?: (start: number) => void,
): string {
  if (!c || !KC_SIZE[c.type]) return '';
  if (c.type === 'weather' && c.map) {
    const hrs = (c.hours || [])
      .slice(0, 5)
      .map(
        (h: HourCard, i: number) =>
          `<div style="animation-delay:${0.5 + i * 0.22}s"><small>${kcN(h.h)}h</small><i>${wxEm(h.code, h.day !== false)}</i><b>${kcN(h.temp)}°</b>${h.rain == null ? '' : `<em>${kcN(h.rain)}%</em><u style="--r:${Math.max(4, Math.min(100, Number(h.rain) || 0))}%"></u>`}</div>`,
      )
      .join('');
    const kind = wxKind(c.code as number, c.day !== false),
      wet = kind === 'rain' || Number(c.rain) >= 50;
    const fx = `<i class="kwm-fx fx-${kind}${wet ? ' fx-wet' : ''}"><b></b><b></b><b></b></i>`;
    return `<div class="kc kcw kcwm" data-k="${kind}"><div class="kwm-bg">${mapLayer(c.map, false)}${fx}<i class="kmap-pin"></i></div>
      <div class="kc-top"><span class="kc-em">${wxEm(c.code as number, c.day !== false)}</span><div class="kc-now"><b data-wxn="${kcN(c.temp)}">${kcN(c.temp)}°</b><span>${esc(c.desc || '')}</span></div>
      <div class="kc-side"><b>${esc(c.city || '')}</b><span class="kwm-mm">Máx ${kcN(c.max)}° · Mín ${kcN(c.min)}°</span><span class="kwm-rn">💧 Chuva ${c.rain == null ? '–' : kcN(c.rain) + '%'}${c.feels == null ? '' : ' · Sensação ' + kcN(c.feels) + '°'}</span>${c.rain == null ? '' : `<span class="kwm-rb"><i style="--r:${Math.max(3, Math.min(100, Number(c.rain) || 0))}%"></i></span>`}</div></div>${hrs ? `<div class="kc-hrs">${hrs}</div>` : ''}</div>`;
  }
  if (c.type === 'weather') {
    const hrs = (c.hours || [])
      .slice(0, 5)
      .map(
        (h: HourCard) =>
          `<div><small>${kcN(h.h)}h</small><i>${wxEm(h.code, h.day !== false)}</i><b>${kcN(h.temp)}°</b>${h.rain == null ? '' : `<em>${kcN(h.rain)}%</em>`}</div>`,
      )
      .join('');
    return `<div class="kc kcw" data-k="${wxKind(c.code as number, c.day !== false)}"><div class="kc-top"><span class="kc-em">${wxEm(c.code as number, c.day !== false)}</span><div class="kc-now"><b>${kcN(c.temp)}°</b><span>${esc(c.desc || '')}</span></div>
      <div class="kc-side"><b>${esc(c.city || '')}</b><span>Máx ${kcN(c.max)}° · Mín ${kcN(c.min)}°</span><span>💧 Chuva ${c.rain == null ? '–' : kcN(c.rain) + '%'}${c.feels == null ? '' : ' · Sensação ' + kcN(c.feels) + '°'}</span></div></div>${hrs ? `<div class="kc-hrs">${hrs}</div>` : ''}</div>`;
  }
  if (c.type === 'timer') {
    const left = c.stopwatch ? Date.now() - (c.startAt || Date.now()) : (c.endAt || 0) - Date.now();
    const pct =
      c.stopwatch || !c.total ? 0 : Math.max(0, Math.min(100, (1 - left / c.total) * 100));
    return `<div class="kc kct"><span class="kc-em">${c.stopwatch ? '⏱️' : '⏳'}</span><div class="kc-m"><small>${c.stopwatch ? 'Cronômetro' : 'Timer'}${c.name ? ' · ' + esc(c.name) : ''}</small><b id="kcTime">${kcClock(left)}</b>${c.stopwatch ? '' : `<div class="kc-bar"><i id="kcBar" style="width:${pct.toFixed(1)}%"></i></div>`}</div></div>`;
  }
  if (c.type === 'time') {
    const d = new Date();
    return `<div class="kc kct"><span class="kc-em">🕐</span><div class="kc-m"><small>${esc(d.toLocaleDateString('pt-BR', { weekday: 'long' }))}</small><b id="kcTime">${hm(d)}</b><span>${esc(d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' }))}</span></div></div>`;
  }
  if (c.type === 'news') {
    if (onNewsMount) setTimeout(() => onNewsMount(c.start || 0), 0);
    return '<div class="kc kcn" id="kcNews"></div>';
  }
  if (c.type === 'wxmap')
    return `<div class="kc kcmap"><div class="kmap-v">${mapLayer(c, true)}<i class="kmap-grid"></i><i class="kmap-scan"></i><i class="kmap-pin"></i>
      <div class="kmap-l"><small>Varredura meteorológica</small><b>${esc(c.city || '')}</b><span>${kcN(c.temp)}° · 💧 ${c.rain == null ? '–' : kcN(c.rain) + '%'}</span></div></div></div>`;
  if (c.type === 'musicup')
    return `<div class="kc kcmu">${c.art ? `<img src="${esc(c.art)}" alt="">` : '<span class="kc-em">🎵</span>'}<div class="kc-m"><small>🔊 Ouvindo a sua preferida</small><b>${esc(c.title || '')}</b><span>${esc(c.artist || '')}</span><div class="kc-bar"><i class="kmu-bar"></i></div></div></div>`;
  if (c.type === 'tasks') {
    const L = (c.items || []).slice(0, 4);
    return `<div class="kc kctk"><span class="kc-em">🗂️</span><div class="kc-m"><small>${esc(c.title || 'Seu dia')}</small>${L.length ? L.map((x) => `<div class="kctk-i"><i></i><span>${esc(x.t)}</span>${x.h ? `<em>${esc(x.h)}</em>` : ''}</div>`).join('') : '<b>Agenda livre ✨</b>'}</div></div>`;
  }
  if (c.type === 'days')
    return `<div class="kc kct"><span class="kc-em">📅</span><div class="kc-m"><small>Faltam</small><b>${kcN(c.days)} ${kcN(c.days) === 1 ? 'dia' : 'dias'}</b><span>para ${esc(c.label || '')}${c.date ? ' · ' + esc(c.date) : ''}</span></div></div>`;
  const bar = (l: string, p: number, sub: string) =>
    `<div class="kc-row"><small>${l}</small><div class="kc-bar${p > 85 ? ' hot' : ''}"><i style="width:${Math.max(0, Math.min(100, p))}%"></i></div><b>${sub}</b></div>`;
  return `<div class="kc kcp"><span class="kc-em">💻</span><div class="kc-m">${bar('CPU', kcN(c.cpu), kcN(c.cpu) + '%')}${bar('Memória', kcN(c.mem), kcN(c.mem) + '%')}<span>${c.memUsed ? esc(String(c.memUsed).replace('.', ',')) + ' de ' + esc(c.memTotal) + ' GB · ' : ''}Disco C: ${esc(c.diskFree)} GB livres${c.battery ? ' · Bateria ' + esc(c.battery) : ''}${c.uptime ? ' · Ligado há ' + esc(c.uptime) : ''}</span></div></div>`;
}

/** "Whoosh" curtinho e baixo na troca de cartão durante a apresentação. */
export function seqWhoosh(vol?: number): void {
  try {
    const c = new AudioContext();
    const t0 = c.currentTime + 0.01;
    const n = Math.floor(c.sampleRate * 0.5);
    const b = c.createBuffer(1, n, c.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource();
    src.buffer = b;
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 0.9;
    bp.frequency.setValueAtTime(380, t0);
    bp.frequency.exponentialRampToValueAtTime(2400, t0 + 0.32);
    const pan = c.createStereoPanner();
    pan.pan.setValueAtTime(0.6, t0);
    pan.pan.linearRampToValueAtTime(-0.6, t0 + 0.4);
    const g = c.createGain();
    const peak = 0.07 * Math.max(0.2, Math.min(1, vol == null ? 1 : vol));
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + 0.13);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.45);
    src.connect(bp).connect(pan).connect(g).connect(c.destination);
    src.start(t0);
    src.stop(t0 + 0.5);
    setTimeout(() => void c.close().catch(() => {}), 900);
  } catch {
    // sem AudioContext: tudo bem
  }
}

/** Cartão do clima da apresentação: destaca temperatura -> horas -> chuva -> dica conforme o progresso da fala. */
export function startWxTour(
  shape: HTMLElement,
  p: { text?: string; card?: KCard | null },
  speed: number,
  getProgress: () => number | null,
): () => void {
  const tx = String(p.text || ''),
    L = Math.max(1, tx.length),
    at = (re: RegExp, d: number) => {
      const m = tx.search(re);
      return m < 0 ? d : m / L;
    };
  const fa = at(/Hoje/, 0.35),
    fb = Math.max(fa + 0.05, at(/com \d+ por cento|chance de chuva/, 0.7)),
    fc = Math.max(fb + 0.05, at(/Se me permite|Vai fazer/, 1.01));
  const hrs = ((p.card && p.card.hours) || []).slice(0, 5);
  let wet = 0;
  hrs.forEach((h, i) => {
    if ((Number(h.rain) || 0) > (Number(hrs[wet]?.rain) || 0)) wet = i;
  });
  const est = (L * 66) / Math.max(0.5, speed || 1),
    t0 = Date.now();
  let counted = false;
  const set = (k: 'wx' | 'wxh', v: string) => {
    if (shape.dataset[k] !== v) shape.dataset[k] = v;
  };
  const tick = () => {
    if (!counted) {
      const b = shape.querySelector<HTMLElement>('.kcwm [data-wxn]');
      if (b) {
        counted = true;
        const to = Number(b.dataset['wxn']) || 0,
          s = Date.now();
        const st = () => {
          const k = Math.min(1, (Date.now() - s) / 900);
          b.textContent = Math.round(to * (1 - (1 - k) ** 3)) + '°';
          if (k < 1 && b.isConnected) requestAnimationFrame(st);
        };
        st();
      }
    }
    let f: number | null;
    try {
      f = getProgress();
    } catch {
      f = null;
    }
    if (f == null) f = Math.min(1, (Date.now() - t0) / est);
    if (f < fa) {
      set('wx', 'now');
      delete shape.dataset['wxh'];
    } else if (f < fb) {
      set('wx', 'range');
      set('wxh', String(Math.min(4, Math.floor(((f - fa) / (fb - fa)) * 5))));
    } else if (f < fc) {
      set('wx', 'rain');
      set('wxh', String(wet));
    } else {
      set('wx', 'tip');
      delete shape.dataset['wxh'];
    }
  };
  tick();
  const iv = setInterval(tick, 120);
  return () => {
    clearInterval(iv);
    delete shape.dataset['wx'];
    delete shape.dataset['wxh'];
  };
}

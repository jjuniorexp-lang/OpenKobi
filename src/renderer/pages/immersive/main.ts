/** Modo imersivo: tela cheia no visual do Kobi com orbe reativo à voz e cartões de status. */
import type { State } from '../../../shared/types/state';
import { api } from '../../shared/api-client';
import { applyAppTheme } from '../../shared/app-theme';
import { KOBI, installKobiPage } from '../../shared/kobi-mascot';
import { esc } from '../../shared/ui/esc';

interface ImmVoiceState {
  level: number;
  mode: string;
  speaking: boolean;
  busy: boolean;
  say: string;
  heard: string;
}

interface ImmMusicState {
  ok?: boolean;
  title?: string;
  artist?: string;
  app?: string;
  art?: string;
  status?: number;
}

interface ImmSysInfo {
  cpu: number;
  mem: number;
  memUsed: string | number;
  memTotal: string | number;
  diskFree: string | number;
  uptime: string;
}

interface BatteryLike {
  level: number;
  charging: boolean;
  addEventListener(type: string, fn: () => void): void;
}

const $ = (id: string): HTMLElement | null => document.getElementById(id);

installKobiPage();

let S: State | null = null;
let V: ImmVoiceState = {
  level: 0,
  mode: 'off',
  speaking: false,
  busy: false,
  say: '',
  heard: '',
};
let M: ImmMusicState | null = null;

const name = (): string => (S && S.settings.notchName) || 'OpenKobi';
export const isStillMode = (state: State | null): boolean =>
  (typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches) ||
  !!(state && state.settings.kobi && state.settings.kobi.anim === false);

const still = (): boolean => isStillMode(S);

const IC = {
  prev: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 5h2v14H6zM20 5v14L9 12z"/></svg>',
  next: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M16 5h2v14h-2zM4 5v14l11-7z"/></svg>',
  play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 4v16l13-8z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg>',
};

/* ---------- o Kobi no meio (muda de humor conforme ouve, pensa ou fala) ---------- */
let kMood = '';
export function moodNow(v: Pick<ImmVoiceState, 'speaking' | 'mode' | 'busy'>): string {
  return v.speaking ? 'talk' : v.mode === 'talk' ? 'listen' : v.busy ? 'think' : 'happy';
}

function paintKobi(): void {
  const m = moodNow(V);
  if (m === kMood) return;
  kMood = m;
  const el = $('kobi');
  if (!el) return;
  el.innerHTML = KOBI.svg({
    ...((S && S.settings.kobi) || {}),
    size: 190,
    mood: m,
    uid: 'imm',
    blink: true,
  });
}

addEventListener('mousemove', (e) => {
  const el = $('kobi');
  if (!el) return;
  const r = el.getBoundingClientRect();
  KOBI.lookAt(
    document,
    e.clientX - (r.left + r.width / 2),
    e.clientY - (r.top + r.height / 2),
    1,
  );
});

/* ---------- orbe: anel macio de luz verde que ondula com a voz ---------- */
const cv = $('cv') as HTMLCanvasElement | null;
const ctx = cv ? cv.getContext('2d') : null;
const CS = 500;
if (ctx) ctx.setTransform(2, 0, 0, 2, 0, 0);
let lv = 0;

function drawOrb(t: number): void {
  if (!ctx) return;
  const s = t / 1000;
  const cx = CS / 2;
  ctx.clearRect(0, 0, CS, CS);
  const target = V.speaking
    ? 0.35 + 0.4 * Math.abs(Math.sin(s * 8.5) * Math.sin(s * 4.7))
    : V.mode === 'talk'
      ? Math.min(1, (V.level || 0) * 10)
      : V.busy
        ? 0.18 + 0.1 * Math.sin(s * 3)
        : 0.06;
  lv += (target - lv) * 0.2;
  const ribbon = (base: number, amp: number, k: number, sp: number, col: string, w: number) => {
    ctx.beginPath();
    for (let i = 0; i <= 120; i++) {
      const a = (i / 120) * Math.PI * 2;
      const r =
        base +
        amp * (Math.sin(a * k + s * sp) * 0.6 + Math.sin(a * (k + 2) - s * sp * 1.3) * 0.4);
      const x = cx + Math.cos(a) * r;
      const y = cx + Math.sin(a) * r;
      if (i) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
    ctx.closePath();
    ctx.strokeStyle = col;
    ctx.lineWidth = w;
    ctx.shadowColor = col;
    ctx.shadowBlur = 18;
    ctx.stroke();
  };
  const accHex =
    (typeof getComputedStyle !== 'undefined' &&
      getComputedStyle(document.documentElement).getPropertyValue('--acc').trim()) ||
    '#F2F4F8';
  const toRgba = (hex: string, a: number): string => {
    const h = hex.replace('#', '');
    if (!/^[0-9a-fA-F]{6}$/.test(h)) return `rgba(242,244,248,${a})`;
    return `rgba(${parseInt(h.slice(0, 2), 16)},${parseInt(h.slice(2, 4), 16)},${parseInt(h.slice(4, 6), 16)},${a})`;
  };
  ribbon(158, 4 + lv * 26, 3, 1.2, toRgba(accHex, 0.72), 2.2);
  ribbon(162, 3 + lv * 20, 4, -0.9, 'rgba(90,216,255,.45)', 1.6);
  ribbon(154, 2 + lv * 16, 5, 1.7, toRgba(accHex, 0.34), 1.2);
  ctx.shadowBlur = 0;
}

/* ---------- textos ---------- */
const greet = (): string => {
  const h = new Date().getHours();
  return h < 5 ? 'Boa noite' : h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
};
let lastSay: string | null = null;
let typeT: ReturnType<typeof setInterval> | undefined;

function typeIt(t: string): void {
  if (typeT) clearInterval(typeT);
  const el = $('say');
  if (!el) return;
  const trimmed = String(t || '').slice(0, 280);
  if (still()) {
    el.textContent = trimmed;
    return;
  }
  let i = 0;
  el.textContent = '';
  typeT = setInterval(() => {
    i += 2;
    el.textContent = trimmed.slice(0, i);
    if (i >= trimmed.length && typeT) {
      clearInterval(typeT);
      typeT = undefined;
    }
  }, 16);
}

function paintStatus(): void {
  const kn = $('kn');
  const hn = $('hn');
  const hello = $('hello');
  const st = $('st');
  const heard = $('heard');
  if (kn) kn.textContent = name();
  if (hn) hn.textContent = name();
  if (hello) hello.textContent = greet() + (S && S.settings.userName ? ', ' + S.settings.userName : '') + '!';
  if (st)
    st.textContent = V.speaking
      ? `${name()} está falando`
      : V.mode === 'talk'
        ? 'Ouvindo você…'
        : V.busy
          ? 'Pensando…'
          : V.mode === 'wake'
            ? `Diga "Ei, ${name()}"`
            : 'Pronto';
  if (V.say !== lastSay) {
    lastSay = V.say;
    typeIt(V.say || `Estou aqui. Diga "Ei, ${name()}" ou clique em mim para falar.`);
  }
  if (heard) heard.textContent = V.heard ? '“' + V.heard + '”' : '';
  paintKobi();
}

/* ---------- cartões ---------- */
function clock(): void {
  const d = new Date();
  const clk = $('clk');
  if (clk)
    clk.innerHTML =
      d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) +
      `<small>${String(d.getSeconds()).padStart(2, '0')}</small>`;
  const ds = d.toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  const dateEl = $('date');
  if (dateEl) dateEl.textContent = ds.charAt(0).toUpperCase() + ds.slice(1);
}

async function sys(): Promise<void> {
  try {
    const x = (await api.sysinfo()) as ImmSysInfo;
    const bar = (l: string, p: number, sub: string) =>
      `<div class="meter"><div class="ml"><b>${l}</b><span>${sub}</span></div><div class="bar${p > 85 ? ' hot' : ''}"><i style="width:${p}%"></i></div></div>`;
    const el = $('sys');
    if (el)
      el.innerHTML =
        bar('Processador', x.cpu, x.cpu + '%') +
        bar('Memória', x.mem, `${String(x.memUsed).replace('.', ',')} de ${x.memTotal} GB`) +
        `<div class="sysrow"><span>Disco livre <b>${esc(x.diskFree)} GB</b></span><span>Ligado há <b>${esc(x.uptime)}</b></span></div>`;
  } catch {
    // sistema indisponível momentaneamente
  }
}

function agenda(): void {
  if (!S) return;
  const now = Date.now();
  const qd = (t: string | number | Date) => {
    const d = new Date(t);
    const hoje = new Date();
    const am = new Date();
    am.setDate(hoje.getDate() + 1);
    return (
      (d.toDateString() === hoje.toDateString()
        ? 'Hoje'
        : d.toDateString() === am.toDateString()
          ? 'Amanhã'
          : d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })) +
      ' ' +
      d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    );
  };
  const rem = (S.reminders || [])
    .filter((r) => +new Date(r.when) > now)
    .sort((a, b) => +new Date(a.when) - +new Date(b.when))
    .slice(0, 2)
    .map(
      (r) => `<div class="li rem"><i></i><span>${esc(r.text)}</span><small>${qd(r.when)}</small></div>`,
    );
  const tk = (S.tasks || [])
    .filter((t) => !t.done)
    .sort((a, b) => (b.starred ? 1 : 0) - (a.starred ? 1 : 0))
    .slice(0, 4 - rem.length)
    .map((t) => {
      const title = (t as unknown as { title?: string }).title;
      return `<div class="li"><i></i><span>${t.starred ? '⭐ ' : ''}${esc(t.text || title || '')}</span>${t.due ? `<small>${qd(t.due)}</small>` : ''}</div>`;
    });
  const el = $('tasks');
  if (el)
    el.innerHTML =
      rem.concat(tk).join('') || `<div class="none">Nada pendente 🙂 Diga "me lembra de…"</div>`;
}

function music(): void {
  const m = M;
  const el = $('mus');
  if (!el) return;
  if (!m || !m.ok || !m.title) {
    el.innerHTML = `<div class="mus"><div class="art">♪</div><div class="tt"><b>Nada tocando</b><span>Diga "toca uma música"</span></div></div><div class="ctl"><button class="pp" data-m="open" title="Abrir o player">${IC.play}</button></div>`;
    return;
  }
  el.innerHTML = `<div class="mus">${m.art ? `<img class="art" src="${esc(m.art)}" alt="">` : '<div class="art">♪</div>'}<div class="tt"><b>${esc(m.title)}</b><span>${esc(m.artist || m.app || '')}</span></div></div>
    <div class="ctl"><button data-m="prev" title="Anterior">${IC.prev}</button><button class="pp" data-m="toggle" title="${m.status === 4 ? 'Pausar' : 'Tocar'}">${m.status === 4 ? IC.pause : IC.play}</button><button data-m="next" title="Próxima">${IC.next}</button></div>`;
}

document.addEventListener('click', (e) => {
  const target = e.target as HTMLElement | null;
  const b = target && target.closest<HTMLElement>('[data-m]');
  if (b && b.dataset['m']) api.musicCmd(b.dataset['m']);
});

let wxAt = 0;
async function weather(): Promise<void> {
  const city = S && S.settings.city;
  if (!city || city.lat == null || Date.now() - wxAt < 30 * 60e3) return;
  wxAt = Date.now();
  try {
    const j = (await (
      await fetch(
        `https://api.open-meteo.com/v1/forecast?latitude=${city.lat}&longitude=${city.lon}&current=temperature_2m,weather_code,is_day&timezone=auto&forecast_days=1`,
      )
    ).json()) as {
      current: { weather_code: number; is_day: number; temperature_2m: number };
    };
    const cd = j.current.weather_code;
    const day = j.current.is_day;
    const [em, ds] =
      cd === 0
        ? [day ? '☀️' : '🌙', 'Céu limpo']
        : cd <= 2
          ? [day ? '🌤️' : '☁️', 'Poucas nuvens']
          : cd === 3
            ? ['☁️', 'Nublado']
            : cd <= 48
              ? ['🌫️', 'Neblina']
              : cd <= 67
                ? ['🌧️', 'Chuva']
                : cd <= 77
                  ? ['❄️', 'Neve']
                  : cd <= 82
                    ? ['🌦️', 'Pancadas']
                    : ['⛈️', 'Trovoadas'];
    const wx = $('wx');
    if (wx)
      wx.innerHTML = `<span style="font-size:22px">${em}</span><b>${Math.round(j.current.temperature_2m)}°</b><span>${ds} · ${esc(city.name || '')}</span>`;
  } catch {
    // sem internet
  }
}

async function power(): Promise<void> {
  const nav = navigator as Navigator & { getBattery?: () => Promise<BatteryLike> };
  try {
    if (!nav.getBattery) throw new Error('no battery api');
    const b = await nav.getBattery();
    const p = () => {
      const el = $('bat');
      if (!el) return;
      if (b.level === 1 && b.charging) {
        el.style.display = 'none';
        return;
      }
      el.style.display = '';
      el.innerHTML = `${b.charging ? '⚡' : '🔋'} <b>${Math.round(b.level * 100)}%</b>`;
    };
    p();
    b.addEventListener('levelchange', p);
    b.addEventListener('chargingchange', p);
  } catch {
    // sem API de bateria neste dispositivo
  }
  const n = () => {
    const net = $('net');
    if (net)
      net.innerHTML = navigator.onLine ? '📶 <b>online</b>' : '⚠️ <b>sem internet</b>';
  };
  n();
  addEventListener('online', n);
  addEventListener('offline', n);
}

/* ---------- ligações ---------- */
if (typeof api.onImm === 'function')
  api.onImm((v) => {
    V = { ...V, ...(v as Partial<ImmVoiceState>) };
    paintStatus();
  });

api.onState((s) => {
  S = s;
  agenda();
  document.body.classList.toggle('still', still());
});

if (typeof api.onMusic === 'function')
  api.onMusic((m) => {
    M = m as ImmMusicState | null;
    music();
  });

void (async () => {
  S = await api.getState();
  applyAppTheme({ appTheme: S.settings.appTheme, accent: S.settings.notchCfg?.accent });
  document.body.classList.toggle('still', still());
  agenda();
  void weather();
  try {
    M = (await api.getMusic()) as ImmMusicState | null;
  } catch {
    // ignora falha inicial de música
  }
  music();
  paintStatus();
})();

clock();
void sys();
void power();
setInterval(clock, 1000);
setInterval(() => void sys(), 4000);
setInterval(() => {
  agenda();
  void weather();
  paintStatus();
}, 60e3);

$('orb')?.addEventListener('click', () => api.kobiTalk());
$('close')?.addEventListener('click', () => api.immClose());
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') api.immClose();
});

let last = 0;
function loop(t: number): void {
  requestAnimationFrame(loop);
  if (document.hidden || t - last < 33) return;
  last = t;
  drawOrb(still() ? 0 : t);
}
requestAnimationFrame(loop);

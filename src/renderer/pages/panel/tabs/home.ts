/** Aba Início: checklist 100%, coluna lateral (avisos, suporte, sugestões) e terceira coluna em tela larga. */
import { api } from '../../../shared/api-client';
import { esc } from '../../../shared/ui/esc';
import type { Music } from '../../../shared/widget-renderer';
import { $, P, ic, kobi, name, pl, setS, sw, toast } from '../ctx';
import type { HomeItem, PanelSys, Weather } from '../types';
import { PNAME, brainMode, brainStatus } from './brain';

const LAYOUT_NAME: Record<string, string> = {
  classic: 'Clássico',
  bento: 'Bento',
  focus: 'Conversa no centro',
  strip: 'Faixa compacta',
  minimal: 'Minimalista',
  dash: 'Painel',
  apps: 'Atalhos',
  musicx: 'Música em destaque',
  clock: 'Relógio',
};

function greet(): string {
  const h = new Date().getHours();
  return h < 5 ? 'Boa noite' : h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
}

function quando(t?: string | number | Date): string {
  const d = new Date(t as string);
  const hm = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const dia = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const dias = Math.round((dia(new Date()) - dia(d)) / 864e5);
  return (
    (dias === 0
      ? 'Hoje'
      : dias === 1
        ? 'Ontem'
        : d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })) +
    ', ' +
    hm
  );
}

function homeItems(): HomeItem[] {
  const a = P.S.settings.ai;
  const v = P.S.settings.voice;
  const nc = P.S.settings.notchCfg;
  const nf = nc.notifs || {};
  const n = name();
  const m = brainMode();
  const prov = a.provider || 'ollama';
  const brainOk = (m === 'local' && P.AI === null) || brainStatus().ok;
  const pend = P.S.tasks.filter((t) => !t.done).length;
  const rem = P.S.reminders.filter((r) => +new Date(r.when) > +new Date()).length;
  const L: HomeItem[] = [];
  if (P.UPD && P.UPD.available && P.UPD.latest)
    L.push({
      tab: 'upd',
      icon: 'up',
      c: '#9BF35A',
      ok: false,
      t0: 'Versão nova disponível',
      s0: `A ${P.UPD.latest.version} já saiu, com novidades e correções`,
      btn: 'Atualizar',
    });
  L.push({
    tab: 'brain',
    icon: 'brain',
    c: '#B78CFF',
    ok: brainOk,
    t: 'Cérebro',
    s:
      m === 'auto'
        ? 'Automático grátis'
        : m === 'local'
          ? 'IA local pronta'
          : PNAME[prov] + ' · conectado',
    t0: m === 'local' ? 'A IA do PC ainda não está pronta' : 'Cérebro sem chave',
    s0:
      m === 'auto'
        ? 'Groq · cole a chave grátis, leva 1 minuto'
        : m === 'local'
          ? 'Instale e baixe o cérebro com 1 clique'
          : PNAME[prov] + ' · cole a chave para ele conversar',
    btn: 'Resolver',
  });
  L.push({
    tab: 'voice',
    icon: 'mic',
    c: '#FF7A8A',
    ok: !!v.wake,
    t: 'Voz',
    s: 'Sempre ouvindo · ' + (v.stt === 'offline' ? 'offline' : 'voz na nuvem'),
    t0: 'Voz: só botão de falar',
    s0: `Ative o "Ei, ${n}" pra chamar sem tocar`,
    sw: 'voice.wake',
  });
  if (!api.isMac)
    L.push({
      tab: 'notch',
      icon: 'bell',
      c: '#FFB340',
      ok: !!nf.on,
      t: 'Notificações',
      s: (nf.apps || []).length ? (nf.apps as string[]).slice(0, 3).join(', ') : 'Todos os apps',
      t0: 'Notificações desligadas',
      s0: 'Mostrar WhatsApp e outros apps no entalho',
      sw: 'notchCfg.notifs.on',
    });
  L.push({
    tab: 'phone',
    icon: 'phone',
    c: '#3DDC97',
    ok: !!P.S.settings.phone.enabled,
    t: 'Celular',
    s: 'Conectado',
    t0: 'Celular não conectado',
    s0: 'Escaneie o QR Code em 10 segundos',
    btn: 'Conectar',
  });
  L.push({
    tab: 'notch',
    icon: 'monitor',
    c: '#7A8CFF',
    ok: !!P.S.settings.notch,
    t: 'Entalho',
    s:
      'Layout ' +
      (LAYOUT_NAME[nc.layout || 'classic'] || 'Clássico') +
      (nc.ghost ? ' · invisível' : ''),
    t0: 'Entalho desligado',
    s0: `O ${n} não aparece no topo da tela`,
    sw: 'notch',
  });
  L.push({
    act: 'tasksapp',
    icon: 'check',
    c: '#9BF35A',
    ok: true,
    t: 'Tarefas',
    s: pl(pend, 'pendente', 'pendentes') + (rem ? ' · ' + pl(rem, 'lembrete', 'lembretes') : ''),
  });
  L.push({
    tab: 'routines',
    icon: 'bolt',
    c: '#FFD25A',
    ok: true,
    t: 'Rotinas',
    s: pl((P.S.routines || []).length, 'rotina', 'rotinas'),
  });
  return L;
}

function homeSideHTML(): string {
  const A = P.AVISOS || [];
  const vistos = P.S.settings.avisosVistos || [];
  const novos = A.filter((a) => !vistos.includes(a.id as string));
  const avs =
    P.AVISOS === null
      ? '<div class="hnote">Carregando…</div>'
      : !A.length
        ? '<div class="hnote">Nenhum aviso por enquanto. Quando tiver novidade, ela aparece aqui.</div>'
        : (novos.length ? novos : A)
            .slice(0, 1)
            .map(
              (a) =>
                `<div class="havs"><div class="tx"><b>${esc(a.titulo || 'Aviso')}</b>\n${esc(a.text)}</div>${a.link ? `<button class="btn sm" data-avlink="${esc(a.link)}">Abrir link →</button>` : ''}<small>${quando(a.at)} · Equipe OpenKobi</small></div>`,
            )
            .join('') +
          (novos.length > 1
            ? `<button class="hmore" data-tab="avisos">+ ${pl(novos.length - 1, 'aviso novo', 'avisos novos')}</button>`
            : '');
  const sup = `<div class="hsplit">
      <div class="hhalf"><h3>Mapa de atualizações</h3><div class="hnote">Sugira novidades e acompanhe a evolução do ${esc(name())}.</div>${P.KOBI_SITE ? `<button class="btn sm" data-avlink="${esc(P.KOBI_SITE)}/mapa">Abrir o mapa →</button>` : ''}</div>
      <div class="hhalf"><h3>Suporte</h3><div class="hnote">Dúvidas ou problemas? Consulte a página de suporte.</div>${P.KOBI_SITE ? `<button class="btn pri sm" data-avlink="${esc(P.KOBI_SITE)}/suporte">Abrir suporte →</button>` : ''}</div>
    </div>`;
  return `<aside class="hside">
      <div class="hbox"><h3>Avisos${novos.length ? ` <span class="nbadge">${pl(novos.length, 'novo', 'novos')}</span>` : ''}${A.length ? '<button class="lnk" data-tab="avisos">Ver todos</button>' : ''}</h3>${avs}</div>
      <div class="hbox">${sup}</div>
      <div class="hbox"><h3>Experimente dizer</h3><div class="hsay">${['Toca Henrique e Juliano', 'Timer de 10 minutos', 'Como está meu PC?', 'Abre o YouTube', 'Me lembra de ligar pro cliente às 15h', 'Mostra meus lembretes'].map((s) => `<button data-ask="${esc(s)}">"${esc(s)}"</button>`).join('')}</div></div>
    </aside>`;
}

export const WIDE = window.matchMedia('(min-width: 1440px)');
let WM: Music | null = null;
let WSYS: PanelSys | null = null;
let WX: Weather | null = null;
let WXKEY = '';
let WXAT = 0;
let WBUSY = false;

const wideOn = (): boolean => P.tab === 'home' && WIDE.matches && document.visibilityState === 'visible';

const wxInfo = (c0?: number, day?: number | boolean): [string, string] => {
  const c = c0 as number; // o original compara mesmo sem clima (undefined)
  return c === 0
    ? [day ? '☀️' : '🌙', 'Céu limpo']
    : c <= 2
      ? [day ? '🌤️' : '☁️', 'Poucas nuvens']
      : c === 3
        ? ['☁️', 'Nublado']
        : c <= 48
          ? ['🌫️', 'Neblina']
          : c <= 57
            ? ['🌦️', 'Garoa']
            : c <= 67
              ? ['🌧️', 'Chuva']
              : c <= 77
                ? ['❄️', 'Neve']
                : c <= 82
                  ? ['🌧️', 'Pancadas de chuva']
                  : c <= 86
                    ? ['❄️', 'Neve']
                    : ['⛈️', 'Trovoadas'];
};

const wMusKey = (m: Music | null): string =>
  m && m.ok && m.title ? [m.title, m.artist, m.status, (m.art || '').length].join('|') : '';

const wMusPct = (m: Music | null): number => {
  if (!m || !m.dur) return 0;
  let p = m.pos || 0;
  if (m.status === 4 && m.upd) p += (Date.now() - m.upd) / 1000;
  return Math.max(0, Math.min(100, (p / m.dur) * 100));
};

function wMusicHTML(): string {
  const m = WM;
  if (!m || !m.ok || !m.title)
    return `<div class="hnote">Nada tocando agora. Peça uma música ou abra o seu player.</div><div class="wrow"><button class="btn sm" data-ask="Toca uma música animada">Pedir uma música</button><button class="btn sm" data-wm="open">Abrir Spotify</button></div>`;
  return `<div class="wmus">${m.art ? `<img src="${esc(m.art)}" alt="">` : `<span class="tic" style="--c:#1DB954">${ic('music')}</span>`}<div class="tt"><b>${esc(m.title)}</b><span>${esc(m.artist || m.app || '')}</span></div></div>
    ${m.dur ? `<div class="wbar"><i id="wMusBar" style="width:${wMusPct(m).toFixed(1)}%"></i></div>` : ''}
    <div class="wctl"><button data-wm="prev" title="Anterior">${ic('prev')}</button><button class="pp" data-wm="toggle" title="${m.status === 4 ? 'Pausar' : 'Tocar'}">${ic(m.status === 4 ? 'pause' : 'play')}</button><button data-wm="next" title="Próxima">${ic('next')}</button></div>`;
}

function wPcHTML(): string {
  const s = WSYS;
  if (!s || !s.memTotal) return '<div class="hnote">Medindo…</div>';
  const cpu = Math.round((s.cpu || 0) * 100);
  const used = s.memTotal - s.memFree;
  const ram = Math.round((used / s.memTotal) * 100);
  const gb = (x: number) => (x / 1073741824).toFixed(1).replace('.', ',');
  const bar = (l: string, p: number, sub: string) =>
    `<div class="wmeter"><div class="wml"><b>${l}</b><span>${sub}</span></div><div class="wbar${p > 85 ? ' hot' : ''}"><i style="width:${p}%"></i></div></div>`;
  return (
    bar('Processador', cpu, cpu + '%') + bar('Memória', ram, `${gb(used)} de ${gb(s.memTotal)} GB`)
  );
}

let WXEDIT = false;
let WXMSG = '';

export function startWxEdit(): void {
  WXEDIT = true;
  WXMSG = '';
  const el = $('wWx') as HTMLElement | null;
  if (el) el.innerHTML = wWxHTML();
  setTimeout(() => {
    const i = $('wxcity') as HTMLInputElement | null;
    if (i) i.focus();
  }, 30);
}

export function cancelWxEdit(): void {
  WXEDIT = false;
  const el = $('wWx') as HTMLElement | null;
  if (el) el.innerHTML = wWxHTML();
}

export async function wxSetCity(): Promise<void> {
  const i = $('wxcity') as HTMLInputElement | null;
  const q = i && i.value.trim();
  if (!q) {
    if (i) i.focus();
    return;
  }
  const el = () => $('wWx') as HTMLElement | null;
  try {
    const r = await fetch(
      'https://geocoding-api.open-meteo.com/v1/search?count=1&language=pt&name=' +
        encodeURIComponent(q),
    );
    const j = (await r.json()) as {
      results?: { name: string; admin1?: string; latitude: number; longitude: number }[];
    };
    const x = j && j.results && j.results[0];
    if (!x) {
      WXMSG = `Não achei "${q}". Tente só o nome da cidade.`;
      const t = el();
      if (t) t.innerHTML = wWxHTML();
      return;
    }
    await setS('city', {
      name: x.name + (x.admin1 ? ', ' + x.admin1 : ''),
      lat: x.latitude,
      lon: x.longitude,
    });
    WXEDIT = false;
    WXMSG = '';
    WX = null;
    WXKEY = '';
    const t = el();
    if (t) t.innerHTML = wWxHTML();
    void loadWx();
    toast('Cidade do clima: ' + x.name);
  } catch {
    WXMSG = 'Sem internet agora. Tente de novo.';
    const t = el();
    if (t) t.innerHTML = wWxHTML();
  }
}

function wWxHTML(): string {
  const c = P.S.settings.city;
  if (WXEDIT || !c)
    return `<div style="display:flex;flex-direction:column;gap:6px"><span class="hnote" style="margin:0">${esc(WXMSG || (c ? 'Digite a sua cidade:' : 'Digite a sua cidade para ver o clima:'))}</span><div style="display:flex;gap:6px"><input class="inp" id="wxcity" data-key="wxcity" placeholder="Ex.: Domingos Martins" value="" style="flex:1;min-width:0"><button class="btn sm pri" data-act="wxcityok">OK</button>${c ? '<button class="btn sm" data-act="wxcitynao">✕</button>' : ''}</div></div>`;
  if (!WX) return '<div class="hnote">Carregando…</div>';
  if (WX.err) return '<div class="hnote">Não deu para ver o clima agora (sem internet?).</div>';
  const [em, desc] = wxInfo(WX.code, WX.day);
  return `<button class="wwx" data-act="wxedit" title="Clique para trocar a cidade" style="cursor:pointer;background:none;border:0;color:inherit;font:inherit;text-align:left;padding:0;width:100%"><span class="em">${em}</span><span class="tp">${Math.round(WX.temp as number)}°</span><div class="tt"><b>${esc(desc)}</b><span>${esc(c.name || '')} · <u>trocar</u></span><span>Máx ${Math.round(WX.max as number)}° · Mín ${Math.round(WX.min as number)}°</span></div></button>`;
}

function wTasksHTML(): string {
  const hoje = new Date();
  const dia = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const qd = (t: string | number | Date) => {
    const d = new Date(t);
    const n = Math.round((dia(d) - dia(hoje)) / 864e5);
    return (
      (n === 0
        ? 'Hoje'
        : n === 1
          ? 'Amanhã'
          : d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })) +
      ' ' +
      d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    );
  };
  const rems = P.S.reminders
    .filter((r) => +new Date(r.when) > +hoje)
    .sort((a, b) => +new Date(a.when) - +new Date(b.when))
    .slice(0, 3);
  const tasks = P.S.tasks
    .filter((t) => !t.done)
    .sort(
      (a, b) =>
        (b.starred ? 1 : 0) - (a.starred ? 1 : 0) ||
        (a.due ? new Date(a.due).getTime() : Infinity) -
          (b.due ? new Date(b.due).getTime() : Infinity),
    )
    .slice(0, 5 - rems.length);
  if (!rems.length && !tasks.length)
    return `<div class="hnote">Nada pendente. Diga "me lembra de…" ou crie uma tarefa.</div>`;
  return `<div class="wlist">${rems.map((r) => `<div class="wli rem"><i></i><span class="tx">${esc(r.text)}</span><small>${qd(r.when)}</small></div>`).join('')}${tasks.map((t) => `<div class="wli"><i></i><span class="tx">${t.starred ? '⭐ ' : ''}${esc(t.text)}</span>${t.due ? `<small>${new Date(t.due).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })}</small>` : ''}</div>`).join('')}</div>`;
}

function homeWideHTML(): string {
  const n = esc(name());
  const q = (attr: string, icon: string, c: string, label: string) =>
    `<button ${attr}>${`<span style="--c:${c}">${ic(icon)}</span>`}${label}</button>`;
  const XP = P.XP;
  const xLv = XP?.level ?? 1;
  const xBase = XP?.base ?? 0;
  const xNext = XP?.next ?? 0;
  const xp =
    XP && xNext > xBase
      ? Math.max(0, Math.min(100, Math.round(((XP.xp - xBase) / (xNext - xBase)) * 100)))
      : 0;
  return `<aside class="hwide">
      <div class="hbox"><h3>Atalhos rápidos</h3><div class="wquick">${q('data-act="talk"', 'mic', '#FF7A8A', 'Falar')}${q('data-act="wtimer"', 'timer', '#5AD8FF', 'Timer 5 min')}${q('data-tab="routines"', 'bolt', '#FFD25A', 'Rotinas')}${q('data-act="tasksapp"', 'check', '#9BF35A', 'Tarefas')}</div></div>
      <div class="hbox"><h3>${ic('music')}Tocando agora</h3><div id="wMus" data-k="${esc(wMusKey(WM))}">${wMusicHTML()}</div></div>
      <div class="hbox"><h3>${ic('check')}Próximas tarefas e lembretes<button class="lnk" data-act="tasksapp">Abrir</button></h3>${wTasksHTML()}</div>
      <div class="hbox"><h3>${ic('cloud')}Clima</h3><div id="wWx">${wWxHTML()}</div></div>
      <div class="hbox"><h3>${ic('cpu')}Uso do PC</h3><div id="wPc">${wPcHTML()}</div></div>
      ${XP ? `<div class="hbox"><h3>${ic('star')}Nível ${xLv}<span class="wxpn">${XP.xp} XP</span></h3><div class="wbar gold"><i style="width:${xp}%"></i></div><div class="hnote wxpt">${xNext > XP.xp ? `Faltam ${xNext - XP.xp} XP para o nível ${xLv + 1}. ` : ''}Complete tarefas, hábitos e focos para o ${n} crescer.</div></div>` : ''}
    </aside>`;
}

async function loadWx(): Promise<void> {
  const c = P.S.settings.city;
  if (!c) return;
  const k = `${c.lat},${c.lon},${P.S.settings.unit || 'C'}`;
  if (k === WXKEY && Date.now() - WXAT < 30 * 60e3) return;
  WXKEY = k;
  WXAT = Date.now();
  try {
    let d: Weather | null = null;
    try {
      const cached = JSON.parse(localStorage.getItem('pwx:' + k) || 'null');
      if (cached && Date.now() - cached.t < 30 * 60e3) d = cached.d;
    } catch {
      // ignorado como no original
    }
    if (!d) {
      const r = await fetch(
        `https://api.open-meteo.com/v1/forecast?latitude=${c.lat}&longitude=${c.lon}&current=temperature_2m,weather_code,is_day&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1${P.S.settings.unit === 'F' ? '&temperature_unit=fahrenheit' : ''}`,
      );
      const j = await r.json();
      d = {
        temp: j.current.temperature_2m,
        code: j.current.weather_code,
        day: !!j.current.is_day,
        max: j.daily.temperature_2m_max[0],
        min: j.daily.temperature_2m_min[0],
      };
      try {
        localStorage.setItem('pwx:' + k, JSON.stringify({ t: Date.now(), d }));
      } catch {
        // ignorado como no original
      }
    }
    WX = d;
  } catch {
    if (!WX || WX.err) WX = { err: true };
    WXAT = Date.now() - 25 * 60e3;
  }
  const el = $('wWx');
  if (el) el.innerHTML = wWxHTML();
}

export async function wideTick(): Promise<void> {
  if (!P.S || !wideOn() || WBUSY) return;
  WBUSY = true;
  try {
    const [m, s] = await Promise.all([api.getMusic().catch(() => WM), api.sys().catch(() => WSYS)]);
    WM = m as Music | null;
    WSYS = s as PanelSys | null;
    const a = $('wMus');
    const k = wMusKey(WM);
    if (a && a.dataset['k'] !== k) {
      a.dataset['k'] = k;
      a.innerHTML = wMusicHTML();
    } else {
      const b = $('wMusBar');
      if (b) b.style.width = wMusPct(WM).toFixed(1) + '%';
    }
    const p = $('wPc');
    if (p) p.innerHTML = wPcHTML();
    void loadWx();
  } finally {
    WBUSY = false;
  }
}

export function initHomeWide(): void {
  setInterval(wideTick, 5000);
  WIDE.addEventListener('change', wideTick);
  document.addEventListener('visibilitychange', wideTick);
}

interface HomeSpaceLink {
  name: string;
  url: string;
}

interface HomeSpaceState {
  type: string;
  title?: string;
  text?: string;
  img?: string;
  links?: HomeSpaceLink[];
  linksTxt?: string;
}

let HSEDIT: HomeSpaceState | null = null;
const HS_BOX =
  'background:var(--card,#12141a);border:1px solid var(--line,rgba(255,255,255,.08));border-radius:16px;padding:16px';

export function resetHomeState(): void {
  HSEDIT = null;
  WXEDIT = false;
  WXMSG = '';
}

export function homeSpaceHTML(): string {
  const h = (P.S.settings.homeSpace || {}) as Partial<HomeSpaceState>;
  if (HSEDIT) {
    const e = HSEDIT;
    const t = (k: string, l: string) =>
      `<button class="btn sm${e.type === k ? ' pri' : ''}" data-act="hstype" data-t="${k}">${l}</button>`;
    let f = '';
    if (e.type === 'nota')
      f = `<input class="inp" id="hstitle" placeholder="Título (opcional)" value="${esc(e.title || '')}" style="width:100%;margin-bottom:8px"><textarea class="inp" id="hstext" rows="5" placeholder="Escreva o que quiser: metas, frase do dia, lista de compras…" style="width:100%;resize:vertical">${esc(e.text || '')}</textarea>`;
    else if (e.type === 'imagem')
      f = `${e.img && /^data:image\//i.test(e.img) ? `<img src="${esc(e.img)}" alt="" style="width:100%;max-height:220px;object-fit:cover;border-radius:12px;margin-bottom:8px;display:block">` : ''}<button class="btn sm" data-act="hsimg">🖼️ ${e.img ? 'Trocar imagem' : 'Escolher imagem do PC'}</button><input type="file" id="hsImgInp" accept="image/png,image/jpeg,image/webp,image/gif" style="display:none">`;
    else if (e.type === 'links')
      f = `<div class="hnote" style="margin:0 0 6px">Um site por linha, assim: <b>Nome | endereço</b></div><textarea class="inp" id="hslinks" rows="5" placeholder="YouTube | youtube.com&#10;Meu banco | https://…" style="width:100%;resize:vertical">${esc(e.linksTxt !== undefined ? e.linksTxt : (e.links || []).map((x) => x.name + ' | ' + x.url).join('\n'))}</textarea>`;
    return `<div style="${HS_BOX}"><div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px">${t('nota', '📝 Nota')}${t('imagem', '🖼️ Imagem')}${t('links', '🔗 Atalhos de sites')}</div>${f}
      <div style="display:flex;gap:8px;margin-top:12px"><button class="btn pri sm" data-act="hssave">Salvar</button><button class="btn sm" data-act="hscancel">Cancelar</button>${h.type ? '<button class="btn sm" data-act="hsclear" style="margin-left:auto">Limpar espaço</button>' : ''}</div></div>`;
  }
  const edit =
    '<button class="btn sm" data-act="hsedit" style="position:absolute;top:10px;right:10px">✏️ Editar</button>';
  if (h.type === 'nota')
    return `<div style="${HS_BOX};position:relative">${edit}${h.title ? `<b style="display:block;font-size:15px;margin:0 90px 6px 0">${esc(h.title)}</b>` : ''}<div style="white-space:pre-wrap;line-height:1.5;opacity:.9;${h.title ? '' : 'margin-right:90px'}">${esc(h.text || '')}</div></div>`;
  if (h.type === 'imagem' && h.img && /^data:image\//i.test(h.img))
    return `<div style="position:relative">${edit}<img src="${esc(h.img)}" alt="" style="width:100%;max-height:300px;object-fit:cover;border-radius:16px;display:block"></div>`;
  if (h.type === 'links' && (h.links || []).length)
    return `<div style="${HS_BOX};position:relative">${edit}<div style="display:flex;flex-wrap:wrap;gap:8px;margin-right:90px">${(h.links || []).map((x) => `<button class="btn" data-hslink="${esc(x.url)}">🔗 ${esc(x.name)}</button>`).join('')}</div></div>`;
  return `<button data-act="hsedit" style="${HS_BOX};width:100%;border-style:dashed;cursor:pointer;color:inherit;font:inherit;text-align:left;display:flex;align-items:center;gap:14px"><span style="font-size:26px">✨</span><span><b style="display:block;font-size:14.5px">Deixe este espaço do seu jeito</b><span style="opacity:.65;font-size:13px">Coloque uma nota, uma imagem ou atalhos para os seus sites</span></span></button>`;
}

function hsPaint(): void {
  const el = $('hspace') as HTMLElement | null;
  if (el) el.innerHTML = homeSpaceHTML();
}

function hsKeep(): void {
  if (!HSEDIT) return;
  const v = (id: string) => {
    const el = $(id) as HTMLInputElement | HTMLTextAreaElement | null;
    return el ? el.value : undefined;
  };
  const title = v('hstitle');
  if (title !== undefined) HSEDIT.title = title;
  const text = v('hstext');
  if (text !== undefined) HSEDIT.text = text;
  const linksTxt = v('hslinks');
  if (linksTxt !== undefined) HSEDIT.linksTxt = linksTxt;
}

export async function hsClick(d: DOMStringMap): Promise<void> {
  if (d['act'] === 'hsedit') {
    const cur = (P.S.settings.homeSpace || {}) as Partial<HomeSpaceState>;
    HSEDIT = { type: 'nota', ...cur };
    if (!HSEDIT.type) HSEDIT.type = 'nota';
    hsPaint();
    return;
  }
  if (d['act'] === 'hscancel') {
    HSEDIT = null;
    hsPaint();
    return;
  }
  if (d['act'] === 'hsclear') {
    HSEDIT = null;
    await setS('homeSpace', { type: '' });
    hsPaint();
    return;
  }
  if (d['act'] === 'hstype' && HSEDIT) {
    hsKeep();
    HSEDIT.type = d['t'] || 'nota';
    hsPaint();
    return;
  }
  if (d['act'] === 'hsimg') {
    hsKeep();
    const inp = $('hsImgInp') as HTMLInputElement | null;
    if (!inp) return;
    inp.onchange = () => {
      const f = inp.files && inp.files[0];
      if (!f) return;
      if (f.size > 25e6) {
        toast('Essa imagem é grande demais');
        return;
      }
      const rd = new FileReader();
      rd.onload = () => {
        const img = new Image();
        img.onload = () => {
          const k = Math.min(1, 1100 / Math.max(img.width, img.height));
          const c = document.createElement('canvas');
          c.width = Math.round(img.width * k);
          c.height = Math.round(img.height * k);
          const ctx = c.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0, c.width, c.height);
            if (HSEDIT) HSEDIT.img = c.toDataURL('image/jpeg', 0.82);
          }
          hsPaint();
        };
        img.onerror = () => toast('Não consegui abrir essa imagem');
        img.src = String(rd.result || '');
      };
      rd.readAsDataURL(f);
    };
    inp.click();
    return;
  }
  if (d['act'] === 'hssave' && HSEDIT) {
    hsKeep();
    const e = HSEDIT;
    const out: HomeSpaceState = { type: e.type };
    if (e.type === 'nota') {
      if (!(e.text || '').trim() && !(e.title || '').trim()) {
        toast('Escreva alguma coisa na nota');
        return;
      }
      out.title = (e.title || '').trim().slice(0, 80);
      out.text = (e.text || '').slice(0, 2000);
    }
    if (e.type === 'imagem') {
      if (!e.img) {
        toast('Escolha uma imagem');
        return;
      }
      out.img = e.img;
    }
    if (e.type === 'links') {
      const src =
        e.linksTxt !== undefined
          ? e.linksTxt
          : (e.links || []).map((x) => x.name + ' | ' + x.url).join('\n');
      const parsed: HomeSpaceLink[] = [];
      for (const l of src.split('\n')) {
        const [a, b] = l.includes('|') ? l.split('|') : [l, l];
        let u = (b || '').trim();
        if (!u) continue;
        if (/^[a-z][a-z0-9+.-]*:/i.test(u) && !/^https?:/i.test(u)) continue;
        if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
        parsed.push({
          name:
            (a || '').trim().slice(0, 30) ||
            u.replace(/^https?:\/\/(www\.)?/, '').split('/')[0] ||
            u,
          url: u,
        });
        if (parsed.length >= 12) break;
      }
      if (!parsed.length) {
        toast('Coloque pelo menos um site');
        return;
      }
      out.links = parsed;
    }
    HSEDIT = null;
    await setS('homeSpace', out);
    toast('Seu espaço foi salvo ✨');
    hsPaint();
  }
}

export function vHome(): string {
  const v = P.S.settings.voice;
  const n = esc(name());
  const items = homeItems();
  const todo = items.filter((x) => !x.ok);
  const done = items.filter((x) => x.ok);
  const pct = Math.round((done.length / items.length) * 100);
  const key = (P.S.settings.talkKey || '').replace(/\+/g, ' + ');
  const ways = [
    v.wake ? `fale <b>"Ei, ${n}"</b>` : '',
    key
      ? `${(P.S.settings.talkMode || 'press') === 'hold' ? 'segure' : 'aperte'} <b>${esc(key)}</b>`
      : 'toque no microfone',
    'escreva no entalho',
  ].filter(Boolean);
  const how = ways.slice(0, -1).join(', ') + ' ou ' + ways[ways.length - 1] + '.';
  const row = (x: HomeItem) =>
    `<div class="trow"><span class="tic" style="--c:${x.c}">${ic(x.icon)}</span><div class="tt"><b>${esc(x.t0)}</b><span>${esc(x.s0)}</span></div>${x.sw ? sw(x.sw, false) : `<button class="tbtn" data-tab="${x.tab}">${esc(x.btn)}</button>`}</div>`;
  const tile = (x: HomeItem) =>
    `<button class="rtile" ${x.act ? `data-act="${x.act}"` : `data-tab="${x.tab}"`}><span class="tic" style="--c:${x.c}">${ic(x.icon)}</span><div class="tt"><b>${esc(x.t)}</b><span>${esc(x.s)}</span></div></button>`;
  return `<div class="home"><div class="hcol">
      <div class="hhero"><div class="hk">${kobi(92, 'happy', 'h')}</div>
        <div class="hht"><h1>${greet()}${P.S.settings.userName ? ', ' + esc(P.S.settings.userName) : ''}!</h1><p>${how.charAt(0).toUpperCase() + how.slice(1)}</p>
          <div class="qrow"><button class="btn pri" data-act="talk"><i class="rec"></i>Falar com ${n}</button><button class="btn" data-tab="chat">Conversar</button></div></div>
        <div class="hhealth" title="${done.length} de ${items.length} prontos"><div class="hring" style="--p:${pct}"><div>${pct}%</div></div><small>${n} configurado</small></div></div>
      ${'groq' in P.KEYS && !P.KEYS.groq && !P.KEYS.openai ? `<div class="alldone" style="border-color:#F5C451;background:rgba(245,196,81,.08);align-items:center;gap:12px"><span style="font-size:20px">⭐</span><span style="flex:1"><b>Passo recomendado:</b> conecte a sua chave grátis da Groq para o ${n} entender sua voz 100% (igual ao ChatGPT) e responder mais rápido. Leva 1 minuto e é de graça.</span><button class="btn pri sm" data-tab="brain">Conectar agora</button></div>` : ''}
      ${todo.length ? `<div class="hsec">Falta pouco pra deixar 100%</div><div class="todo">${todo.map(row).join('')}</div>` : `<div class="alldone">${ic('check')}<span><b>Tudo configurado!</b> O ${n} está 100% pronto.</span></div>`}
      <div class="hsec">Tudo pronto</div><div class="rtiles">${done.map(tile).join('')}</div>
      <div class="hsec">Seu espaço</div><div id="hspace">${homeSpaceHTML()}</div>
    </div>${homeSideHTML()}${homeWideHTML()}</div>`;
}

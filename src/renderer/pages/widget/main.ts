/** Janela de um widget (conversão de widget.js): desenha o cartão, tamanho livre, formulários, clima, sistema, música e notificações. */
import { parseSentence } from '../../shared/tasks/parse-sentence';
import { api } from '../../shared/api-client';
import {
  applyVars,
  cardClass,
  cardHTML,
  fit,
  letterTile,
  musicTick,
  tick,
  type Ctx,
  type Music,
  type Notif,
  type Settings,
  type St,
  type W,
  type Weather,
} from '../../shared/widget-renderer';
import { $, p2 } from '../../shared/ui/dom';

type WinSettings = Settings & {
  scale?: number;
  locked?: boolean;
  unit?: string;
  city?: { name?: string; lat: number; lon: number } | null;
};
type Wid = W & { id: string; floating?: boolean; data: NonNullable<W['data']> };
interface WinState extends Omit<St, 'settings'> {
  settings: WinSettings;
  widgets: Wid[];
}
interface Info {
  sizes: Record<string, [number, number]>;
  pad: number;
}
interface Fit {
  cls: string;
  k: number;
  cardW: number;
  cardH: number;
}
interface FieldSpec {
  key: string;
  label: string;
  placeholder?: string;
  type?: string;
  value?: string;
  options?: [string, string][];
}
interface Battery {
  level: number;
  charging: boolean;
  chargingTime: number;
  dischargingTime: number;
}

const ID = new URLSearchParams(location.search).get('id') as string;
const wrap = $('wrap');
const card = $('card');
let S: WinState | null = null,
  INFO: Info | null = null,
  lastKey = '',
  lastDay = new Date().toDateString(),
  wxKey = '';
const ctx: Ctx = { weather: null, weatherError: false, sys: null, battery: null, icons: {} };
const iconPending = new Set<string>();

const W_ = (): Wid | undefined => (S ? S.widgets.find((w) => w.id === ID) : undefined);
const st = (): WinState => S as WinState;
const prompt = (spec: { title: string; icon: string; fields: FieldSpec[]; submit: string }) =>
  api.prompt(spec) as Promise<Record<string, string> | null>;
const upd = (payload: Record<string, unknown>): void =>
  void api.action('widget.update', { id: ID, ...payload } as never);

function posNow(): number {
  const m = ctx.music;
  if (!m) return 0;
  let p = m.pos || 0;
  if (m.status === 4 && m.upd) p += (Date.now() - m.upd) / 1000;
  return p;
}

function key(): string {
  const w = W_();
  if (!w) return 'gone';
  const o: Record<string, unknown> = { w, s: st().settings };
  if (w.type === 'tasks') o['t'] = st().tasks;
  if (w.type === 'reminders' || w.type === 'calendar') o['r'] = st().reminders;
  return JSON.stringify(o);
}

let FIT: Fit | null = null;
function layout(w: Wid): Fit {
  const info = INFO as Info;
  const f = fit(w, info.sizes);
  FIT = f;
  const pad = info.pad;
  const k = (st().settings.scale || 1) * f.k;
  wrap.style.width = f.cardW + pad * 2 + 'px';
  wrap.style.height = f.cardH + pad * 2 + 'px';
  wrap.style.padding = pad + 'px';
  wrap.style.boxSizing = 'border-box';
  wrap.style.transform = Math.abs(k - 1) < 0.001 ? '' : `scale(${k})`;
  wrap.style.setProperty('--pad', pad + 'px');
  wrap.style.setProperty('--rr', (st().settings.radius ?? 24) + 'px');
  return f;
}

/* ---------- redimensionar livre (canto ou tecla + arrastar) ---------- */
const rz = $('rz');
interface Drag {
  x: number;
  y: number;
  cw: number;
  ch: number;
  moved: boolean;
  el: HTMLElement;
}
let rzStart: Drag | null = null,
  rzT = 0;
function startResize(e: PointerEvent, el: HTMLElement): void {
  const w = W_();
  if (!w || !FIT) return;
  e.preventDefault();
  el.setPointerCapture(e.pointerId);
  rz.classList.add('on');
  rzStart = {
    x: e.screenX,
    y: e.screenY,
    cw: FIT.cardW * FIT.k,
    ch: FIT.cardH * FIT.k,
    moved: false,
    el,
  };
}
function moveResize(e: PointerEvent): void {
  if (!rzStart) return;
  const gs = st().settings.scale || 1;
  const dx = (e.screenX - rzStart.x) / gs,
    dy = (e.screenY - rzStart.y) / gs;
  if (Math.abs(dx) + Math.abs(dy) > 4) rzStart.moved = true;
  if (!rzStart.moved) return;
  const cw = Math.round(Math.max(120, Math.min(1400, rzStart.cw + dx)));
  const ch = Math.round(Math.max(110, Math.min(1000, rzStart.ch + dy)));
  if (Date.now() - rzT > 35) {
    rzT = Date.now();
    upd({ patch: { cw, ch } });
  }
}
function endResize(): Drag | null {
  const s = rzStart;
  rzStart = null;
  rz.classList.remove('on');
  return s;
}
rz.addEventListener('pointerdown', (e) => {
  if (!st().settings.locked) startResize(e, rz);
});
rz.addEventListener('pointermove', moveResize);
rz.addEventListener('pointerup', endResize);
rz.addEventListener('pointercancel', endResize);

// tecla modificadora (padrão Alt): clique = flutuar, arrastar = redimensionar, rodinha = zoom
let modDown = false;
api.onMods((m: { down?: boolean }) => {
  modDown = !!m.down;
  document.body.classList.toggle('mod', modDown);
});
card.addEventListener(
  'pointerdown',
  (e) => {
    if (!modDown || e.button !== 0) return;
    e.stopPropagation();
    startResize(e, card);
  },
  true,
);
card.addEventListener('pointermove', (e) => {
  if (rzStart && rzStart.el === card) moveResize(e);
});
card.addEventListener(
  'pointerup',
  (e) => {
    if (!rzStart || rzStart.el !== card) return;
    const s = endResize() as Drag;
    if (!s.moved) {
      const w = W_() as Wid;
      upd({ patch: { floating: !w.floating } });
    }
    e.stopPropagation();
  },
  true,
);
card.addEventListener(
  'click',
  (e) => {
    if (modDown) {
      e.stopPropagation();
      e.preventDefault();
    }
  },
  true,
);
card.addEventListener(
  'wheel',
  (e) => {
    const w = W_();
    if (!w) return;
    // 4.9.25: Ctrl + rodinha muda as letras; o widget continua do mesmo tamanho
    if (e.ctrlKey && !modDown) {
      e.preventDefault();
      const tz = Math.max(0.5, Math.min(2, (Number(w.tz) || 1) * (e.deltaY < 0 ? 1.08 : 1 / 1.08)));
      upd({ patch: { tz: Math.round(tz * 100) / 100 } });
      return;
    }
    if (modDown && FIT) {
      e.preventDefault();
      const f = e.deltaY < 0 ? 1.08 : 1 / 1.08;
      const cw = Math.round(Math.max(120, Math.min(1400, FIT.cardW * FIT.k * f)));
      const ch = Math.round(Math.max(110, Math.min(1000, FIT.cardH * FIT.k * f)));
      upd({ patch: { cw, ch } });
      return;
    }
    if (w.type === 'music') {
      e.preventDefault();
      void api.musicCmd(e.deltaY < 0 ? 'volup' : 'voldown');
    }
  },
  { passive: false },
);

// música: deixar o mouse 2s em cima abre a fila
let hoverT: ReturnType<typeof setTimeout> | undefined;
card.addEventListener('mouseenter', () => {
  const w = W_();
  if (w && w.type === 'music') {
    clearTimeout(hoverT);
    hoverT = setTimeout(() => void api.musicQueue(), 2000);
  }
});
card.addEventListener('mouseleave', () => clearTimeout(hoverT));
card.addEventListener('mousedown', () => clearTimeout(hoverT));

function render(): void {
  const w0 = W_();
  if (!w0) return;
  lastKey = key();
  const ae = document.activeElement as (HTMLInputElement & { dataset: DOMStringMap }) | null;
  let keep: { k: string; v: string; a: number | null; b: number | null; st: number } | null = null;
  if (ae && ae.dataset && ae.dataset['key'])
    keep = {
      k: ae.dataset['key'],
      v: ae.value,
      a: ae.selectionStart,
      b: ae.selectionEnd,
      st: ae.scrollTop,
    };
  const f = layout(w0);
  const w = { ...w0, size: f.cls };
  applyVars(card, st().settings);
  card.className = cardClass(w, st().settings, ctx) + (w0.floating ? ' float-on' : '');
  card.innerHTML = cardHTML(w, st() as unknown as St, ctx);
  tick(card, st().settings);
  if (w.type === 'music') musicTick(card, ctx.music);
  if (keep) {
    const el = card.querySelector<HTMLInputElement>(`[data-key="${keep.k}"]`);
    if (el) {
      el.value = keep.v;
      el.focus();
      try {
        el.setSelectionRange(keep.a, keep.b);
      } catch {
        // campo sem seleção (ex.: tipo que não suporta)
      }
      el.scrollTop = keep.st;
    }
  }
  document.body.classList.toggle('locked', !!st().settings.locked);
  if (w.type === 'shortcuts') loadIcons(w);
  if (w.type === 'weather') {
    const k = JSON.stringify([st().settings.city, st().settings.unit]);
    if (k !== wxKey) {
      wxKey = k;
      void loadWeather(false);
    }
  }
}

/* ---------- dados externos ---------- */
async function loadWeather(force: boolean): Promise<void> {
  const s = st().settings;
  const c = s.city;
  if (!c) return;
  const k = `wx:${c.lat},${c.lon},${s.unit}`;
  if (!force) {
    try {
      const cached = JSON.parse(localStorage.getItem(k) || 'null') as {
        t: number;
        d: Weather;
      } | null;
      if (cached && Date.now() - cached.t < 15 * 60e3) {
        ctx.weather = cached.d;
        ctx.weatherError = false;
        render();
        return;
      }
    } catch {
      // cache ilegível: busca de novo
    }
  }
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${c.lat}&longitude=${c.lon}&current=temperature_2m,weather_code,is_day&hourly=temperature_2m,weather_code,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=7${s.unit === 'F' ? '&temperature_unit=fahrenheit' : ''}`;
    const r = await fetch(url);
    if (!r.ok) throw new Error(String(r.status));
    const d = (await r.json()) as Weather;
    ctx.weather = d;
    ctx.weatherError = false;
    try {
      localStorage.setItem(k, JSON.stringify({ t: Date.now(), d }));
    } catch {
      // sem espaço no localStorage: segue sem cache
    }
  } catch {
    ctx.weatherError = true;
  }
  render();
}
async function loadSys(): Promise<void> {
  ctx.sys = ((await api.sys()) as Ctx['sys']) ?? null;
  try {
    const nav = navigator as Navigator & { getBattery?: () => Promise<Battery> };
    if (nav.getBattery) {
      const b = await nav.getBattery();
      const desktop =
        b.level === 1 && b.charging && b.chargingTime === 0 && b.dischargingTime === Infinity;
      ctx.battery = desktop ? null : { level: b.level, charging: b.charging };
    }
  } catch {
    ctx.battery = null;
  }
  render();
}
interface Shortcut {
  id: string;
  kind: string;
  target: string;
  iconPath?: string;
}
function loadIcons(w: Wid): void {
  const icons = ctx.icons as Record<string, string | null>;
  for (const it of (w.data.items || []) as Shortcut[]) {
    if (it.kind === 'url' || icons[it.id] !== undefined || iconPending.has(it.id)) continue;
    iconPending.add(it.id);
    void api.fileIcon(it.iconPath || it.target).then((u) => {
      icons[it.id] = u || null;
      iconPending.delete(it.id);
      if (u) render();
    });
  }
}
// favicon: apple-touch-icon → favicon.ico → letra
document.addEventListener(
  'error',
  (e) => {
    const img = e.target;
    if (!(img instanceof HTMLImageElement) || !img.dataset['host']) return;
    if (!img.dataset['f']) {
      img.dataset['f'] = '1';
      img.src = `https://${img.dataset['host']}/favicon.ico`;
    } else {
      const t = document.createElement('div');
      t.innerHTML = letterTile(img.dataset['name'] || img.dataset['host']);
      img.replaceWith(t.firstChild as Node);
    }
  },
  true,
);

/* ---------- formulários ---------- */
function localInput(d: Date): string {
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}`;
}
async function newReminder(): Promise<void> {
  const d = new Date(Date.now() + 3600e3);
  d.setMinutes(0, 0, 0);
  const v = await prompt({
    title: 'Novo lembrete',
    icon: 'bell',
    fields: [
      { key: 'text', label: 'O que lembrar?', placeholder: 'Ex.: Ligar para o cliente' },
      { key: 'when', label: 'Quando', type: 'datetime-local', value: localInput(d) },
      {
        key: 'repeat',
        label: 'Repetir',
        type: 'select',
        value: 'none',
        options: [
          ['none', 'Nunca'],
          ['daily', 'Todo dia'],
          ['weekly', 'Toda semana'],
        ],
      },
      {
        key: 'alarm',
        label: 'Como avisar',
        type: 'select',
        value: 'notif',
        options: [
          ['notif', 'Notificação'],
          ['alarm', 'Notificação + alarme com som'],
        ],
      },
    ],
    submit: 'Adicionar',
  });
  if (v && v['text'] && v['text'].trim())
    void api.action('reminder.add', {
      text: v['text'],
      when: new Date(v['when'] as string).toISOString(),
      repeat: v['repeat'],
      alarm: v['alarm'] === 'alarm',
    } as never);
}
async function newTask(): Promise<void> {
  const v = await prompt({
    title: 'Nova tarefa',
    icon: 'list',
    fields: [{ key: 'text', label: 'Tarefa', placeholder: 'Ex.: Comprar café' }],
    submit: 'Adicionar',
  });
  if (v && v['text']) void api.action('task.add', { text: v['text'] } as never);
}
/** 4.9.25: o lápis da tarefa no widget grande. */
async function editTask(id: string): Promise<void> {
  const t = (S?.tasks || []).find((x) => x.id === id);
  if (!t) return;
  const v = await prompt({
    title: 'Editar tarefa',
    icon: 'list',
    fields: [
      { key: 'text', label: 'Tarefa', value: t.text },
      {
        key: 'due',
        label: 'Quando (deixe vazio para sem data)',
        type: 'datetime-local',
        value: t.due ? localInput(new Date(t.due)) : '',
      },
      {
        key: 'repeat',
        label: 'Repetir',
        type: 'select',
        value: t.repeat || 'none',
        options: [
          ['none', 'Nunca'],
          ['daily', 'Todo dia'],
          ['weekly', 'Toda semana'],
          ['monthly', 'Todo mês'],
        ],
      },
      {
        key: 'priority',
        label: 'Prioridade',
        type: 'select',
        value: String(t.priority || 0),
        options: [
          ['0', 'Nenhuma'],
          ['1', 'Baixa'],
          ['2', 'Média'],
          ['3', 'Alta'],
        ],
      },
    ],
    submit: 'Salvar',
  });
  if (!v || !String(v['text'] || '').trim()) return;
  void api.action('task.update', {
    id,
    patch: {
      text: (v['text'] as string).trim(),
      due: v['due'] ? new Date(v['due']).toISOString() : null,
      dueTime: !!v['due'],
      repeat: v['repeat'],
      priority: Number(v['priority']) || 0,
    },
  } as never);
}
/** 4.9.25: "Adiar para amanhã" mantém o horário e nunca cai no passado. */
function postpone(id: string): void {
  const t = (S?.tasks || []).find((x) => x.id === id);
  if (!t) return;
  const base = t.due ? new Date(t.due) : new Date();
  const d = new Date(Math.max(base.getTime(), Date.now()));
  if (!t.dueTime) d.setHours(base.getHours(), base.getMinutes(), 0, 0);
  d.setDate(d.getDate() + 1);
  if (t.dueTime) d.setHours(base.getHours(), base.getMinutes(), 0, 0);
  void api.action('task.update', { id: t.id, patch: { due: d.toISOString() } } as never);
}
async function editCountdown(): Promise<void> {
  const w = W_();
  if (!w) return;
  const v = await prompt({
    title: 'Contagem regressiva',
    icon: 'star',
    fields: [
      { key: 'title', label: 'Evento', value: w.data.title || '', placeholder: 'Ex.: Férias' },
      { key: 'date', label: 'Data', type: 'date', value: w.data.date || '' },
    ],
    submit: 'Salvar',
  });
  if (v && v['date']) upd({ data: { title: v['title'] || 'Evento', date: v['date'] } });
}

/* ---------- eventos ---------- */
card.addEventListener('click', (e) => {
  const el = (e.target as Element).closest<HTMLElement>('[data-act]');
  if (!el) return;
  const act = el.dataset['act'];
  switch (act) {
    case 'task.toggle':
    case 'task.remove':
    case 'reminder.complete':
    case 'reminder.remove':
      void api.action(act, { id: el.dataset['id'] } as never);
      break;
    case 'task.open':
      ctx.tkOpen = ctx.tkOpen === el.dataset['id'] ? null : (el.dataset['id'] ?? null);
      render();
      break;
    case 'subtask.toggle':
      void api.action(act, { id: el.dataset['id'], sid: el.dataset['sid'] } as never);
      break;
    case 'task.tab':
      upd({ data: { tab: el.dataset['tab'] } });
      break;
    case 'task.doneToggle':
      upd({ data: { doneOpen: W_()?.data.doneOpen === false } });
      break;
    case 'task.voice':
      void api.kobiTalk();
      break;
    case 'task.later':
      postpone(el.dataset['id'] as string);
      break;
    case 'task.edit':
      void editTask(el.dataset['id'] as string);
      break;
    case 'task.new': {
      const inp = card.querySelector<HTMLInputElement>('.task-input');
      if (inp) inp.focus();
      else void newTask();
      break;
    }
    case 'reminder.new':
      void newReminder();
      break;
    case 'tasks.app':
      void api.openTasks();
      break;
    case 'mus.prev':
      void api.musicCmd('prev');
      break;
    case 'mus.next':
      void api.musicCmd('next');
      break;
    case 'mus.toggle':
      if (ctx.music) {
        ctx.music.status = ctx.music.status === 4 ? 5 : 4;
        ctx.music.pos = posNow();
        ctx.music.upd = Date.now();
        render();
      }
      void api.musicCmd('toggle');
      break;
    case 'mus.volup':
      void api.musicCmd('volup');
      break;
    case 'mus.voldown':
      void api.musicCmd('voldown');
      break;
    case 'mus.queue':
      void api.musicQueue();
      break;
    case 'mus.open':
      void api.musicCmd('open');
      break;
    case 'sc.open':
      void api.open(ID, el.dataset['sid'] as string);
      break;
    case 'sc.add':
      void api.addShortcutMenu(ID);
      break;
    case 'photo.pick':
      void api.pickPhoto(ID);
      break;
    case 'cd.edit':
      void editCountdown();
      break;
    case 'notif.perm':
      void api.notifSettings();
      break;
    case 'notif.open': {
      const n = ctx.notifs && ctx.notifs.items.find((x) => String(x.id) === el.dataset['nid']);
      if (n) void api.openNotif(n);
      break;
    }
  }
});
card.addEventListener('keydown', (e) => {
  const t = e.target as HTMLInputElement;
  if (t.matches('.task-input')) {
    if (e.key === 'Enter') {
      const v = t.value.trim();
      if (v) {
        t.value = '';
        const p = parseSentence(v, S?.lists || []);
        if (p.text) void api.action('task.add', p as never);
      }
    }
    if (e.key === 'Escape') {
      t.value = '';
      t.blur();
    }
  }
});
let noteT: ReturnType<typeof setTimeout> | undefined;
card.addEventListener('input', (e) => {
  const t = e.target as HTMLTextAreaElement;
  if (t.matches('textarea.note-ta')) {
    clearTimeout(noteT);
    const v = t.value;
    noteT = setTimeout(() => upd({ data: { text: v } }), 400);
  }
});
card.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  const sc = (e.target as Element).closest<HTMLElement>('[data-sid]');
  void api.menu(ID, sc ? { sid: sc.dataset['sid'] } : null);
});
// arrastar arquivos/sites para o widget de atalhos
card.addEventListener('dragover', (e) => {
  const w = W_();
  if (w && w.type === 'shortcuts') {
    e.preventDefault();
    card.classList.add('drop');
  }
});
card.addEventListener('dragleave', () => card.classList.remove('drop'));
card.addEventListener('drop', (e) => {
  e.preventDefault();
  card.classList.remove('drop');
  const w = W_();
  if (!w || w.type !== 'shortcuts') return;
  const dt = e.dataTransfer as DataTransfer;
  const files = [...(dt.files || [])].map((f) => api.pathForFile(f)).filter(Boolean);
  if (files.length) {
    void api.addFiles(ID, files);
    return;
  }
  const url = (
    (dt.getData('text/uri-list') || dt.getData('text/plain') || '').split('\n')[0] as string
  ).trim();
  if (/^https?:\/\//i.test(url)) void api.addUrl(ID, url);
});
document.addEventListener('dragover', (e) => e.preventDefault());
document.addEventListener('drop', (e) => e.preventDefault());

api.onCmd((c: string) => {
  if (c === 'wx.refresh') void loadWeather(true);
  if (c === 'cd.edit') void editCountdown();
});
api.onState((s: unknown) => {
  S = s as WinState;
  if (key() !== lastKey) render();
});
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => render());

void (async function init() {
  const [s, info] = await Promise.all([api.getState(), api.info()]);
  S = s as unknown as WinState;
  INFO = info as unknown as Info;
  render();
  const w = W_();
  if (!w) return;
  setInterval(() => {
    if (!S) return;
    const today = new Date().toDateString();
    if (today !== lastDay) {
      lastDay = today;
      render();
    } else tick(card, S.settings);
  }, 1000);
  if (w.type === 'weather') setInterval(() => void loadWeather(true), 15 * 60e3);
  if (w.type === 'system') {
    void loadSys();
    setInterval(() => {
      if (W_()) void loadSys();
    }, 2500);
  }
  if (['reminders', 'calendar', 'notifs', 'tasks'].includes(w.type))
    setInterval(() => {
      if (!document.activeElement?.matches('input')) render(); // não apaga o que está sendo digitado
    }, 60e3);
  if (w.type === 'music') {
    api.onMusic((m: unknown) => {
      ctx.music = m as Music | null;
      render();
    });
    ctx.music = (await api.getMusic()) as Music | null;
    render();
    setInterval(() => musicTick(card, ctx.music), 1000);
  }
  if (w.type === 'notifs') {
    api.onNotifs((n: unknown) => {
      ctx.notifs = n as { access: string; items: Notif[] };
      render();
    });
    ctx.notifs = (await api.getNotifs()) as { access: string; items: Notif[] };
    render();
  }
})();

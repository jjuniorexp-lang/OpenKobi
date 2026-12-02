/* Entalho do Kobi (conversão de notch.js): mascote, atividades ao vivo, conversa por texto/voz e painel rápido */
import { api } from '../../shared/api-client';
import { KOBI, installKobiPage } from '../../shared/kobi-mascot';
import { contrastInk } from '../../../shared/themes';
import { p2 } from '../../shared/ui/dom';
import { esc } from '../../shared/ui/esc';
import { clipUrl, KVoice } from '../../shared/voice/engine';
import type { Frase } from '../../../shared/types/notch';
import { defaultHomeCfg } from '../../../shared/defaults';
import type { Reminder, State, Timer } from '../../../shared/types/state';
import type { PcAction } from '../../../shared/types/notch';
import {
  IA_OFF_RE,
  IA_ON_RE,
  IC_IA,
  chatChipsHTML,
  iaBarHTML,
  iaFace,
  iaIdOf,
  iaLiveHTML,
  iaSpoken,
  vIaHTML,
} from './ia-ui';
import {
  KC_SIZE,
  kcClock,
  newsSlideHTML,
  renderKCardHTML,
  seqWhoosh,
  startWxTour,
} from './despertar-ui';
import { MemGraph, type MemGraphInstance } from './memgraph';
import {
  NOTIF_HIST_CSS,
  isVoiceNotif,
  loadNotifHist,
  notifAvatar,
  pushNotifHist,
  saveNotifHist,
  vNotifsHTML,
} from './notif-ui';
import {
  IC_REC,
  loadRecOpt,
  recClock,
  recElapsed,
  recLiveHTML,
  recPillOn,
  saveRecOpt,
  vRecHTML,
} from './rec-ui';
import { igIdFromStr, mediaOf, shelfHTML, ytIdOf } from './shelf-ui';
import type {
  AgentAction,
  AgentChatRes,
  AgentInfo,
  AgentProg,
  AgentState,
  Ask,
  Bubble,
  ChatLine,
  Download,
  KCard,
  KCardHold,
  KDrag,
  MemFx,
  Music,
  MusicCard,
  MusicDevs,
  MusicQueue,
  NotchMsg,
  NotifHistItem,
  NotifMsg,
  PcScanState,
  RecFile,
  RecOpt,
  RecState,
  ScanAction,
  ScanHeavy,
  ScanIssue,
  ScanResult,
  SeqStep,
  ShelfItem,
  ShelfState,
  Reply,
  Sys,
  Timeout,
  Upd,
  VolFx,
  WaReply,
  Working,
} from './types';

// como o kobi.js original: CSS do mascote e piscada ao carregar a página
installKobiPage();

/** Elementos por id (como o `document.getElementById` do original; vários são campos com `.value`). */
const $ = <T extends HTMLElement = HTMLInputElement>(id: string): T =>
  document.getElementById(id) as T;
const shape = $('shape');
const pill = $('pill');
// HTML já posto no entalho (no original, a propriedade `_h` do próprio elemento)
let pillHtml = '';
/** `querySelector` do original; o resultado é usado direto (sem conferir) em vários lugares, como lá. */
const qs = (root: ParentNode, sel: string): HTMLInputElement =>
  root.querySelector(sel) as HTMLInputElement;
const bub = $('bub');
const side = $('side');
const main = $('main');
let S = null as unknown as State,
  M: Music | null = null,
  view = 'home',
  open = false,
  sys: Sys | null = null,
  chat: ChatLine[] = [];
let mood = 'idle',
  moodT: Timeout | undefined = undefined,
  busy = false,
  bubble: Bubble | null = null,
  bubbleT: Timeout | undefined = undefined;
// antes era window.__wakeT (global da página)
let wakeT: Timeout | undefined;
let eye = { x: 0, y: 0 },
  flyTarget: { x: number; y: number } | null = null;
// sem a Groq: a voz usa o reconhecimento offline simples (mostra uma dica na tela inicial)
let noCloudVoice = false;
const checkCloudVoice = async () => {
  try {
    noCloudVoice = !(await api.sttWhich());
  } catch {
    noCloudVoice = false;
  }
};
checkCloudVoice();
setInterval(checkCloudVoice, 5 * 60e3);

const IC: Record<string, string> = {
  ia: IC_IA,
  eye: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/><path d="M4 4l16 16"/></svg>',
  chat: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4.2 3.6c-.6.5-1.3.1-1.3-.6V16A2.5 2.5 0 0 1 4 13.5z"/></svg>',
  home: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 3.2l8.5 7.3V20a1 1 0 0 1-1 1h-5v-6h-5v6h-5a1 1 0 0 1-1-1v-9.5z"/></svg>',
  tasks:
    '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="7" r="1.8"/><circle cx="5" cy="12" r="1.8"/><circle cx="5" cy="17" r="1.8"/><rect x="9" y="6" width="11" height="2.2" rx="1.1"/><rect x="9" y="11" width="11" height="2.2" rx="1.1"/><rect x="9" y="16" width="11" height="2.2" rx="1.1"/></svg>',
  habits:
    '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.5c3.5 4.6 6 7.9 6 11.2a6 6 0 0 1-12 0c0-3.3 2.5-6.6 6-11.2z"/></svg>',
  timers:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9 2h6"/></svg>',
  music:
    '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M9 17.5V6.2a1 1 0 0 1 .8-1l9-2a1 1 0 0 1 1.2 1v11.3"/><circle cx="6.5" cy="17.5" r="2.8"/><circle cx="17.5" cy="15.5" r="2.8"/></svg>',
  pc: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>',
  imm: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="7.5" stroke-dasharray="4 3"/><path d="M3 8V4h4M21 8V4h-4M3 16v4h4M21 16v4h-4"/></svg>',
  rec: IC_REC,
  routines:
    '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M13 2L4 14h6l-1 8 9-12h-6z"/></svg>',
  gear: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zm8.4 5.1l1.6 1.3-2 3.4-2-.7a8 8 0 0 1-2 1.2l-.4 2.2h-3.9l-.4-2.2a8 8 0 0 1-2-1.2l-2 .7-2-3.4 1.6-1.3a8 8 0 0 1 0-2.3L2 10l2-3.4 2 .7a8 8 0 0 1 2-1.2L8.3 4h3.9l.4 2.2a8 8 0 0 1 2 1.2l2-.7 2 3.4-1.6 1.3a8 8 0 0 1 0 2.3z"/></svg>',
  mic: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  ear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 9a6 6 0 1 1 12 0c0 3-2 4-3 5.5S14 18 12 19.5 8 20 8 18"/><path d="M9.5 9.5a2.5 2.5 0 0 1 5 0c0 1.5-1.5 2-1.5 3.5"/></svg>',
  send: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M3.4 20.4l17.4-7.5a1 1 0 0 0 0-1.8L3.4 3.6a.7.7 0 0 0-1 .8L4.5 11l9.5 1-9.5 1-2.1 6.6a.7.7 0 0 0 1 .8z"/></svg>',
  ring: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><circle cx="12" cy="12" r="8.5"/><path d="M12 3.5V12" stroke-linecap="round"/></svg>',
  bell: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 3a6 6 0 0 0-6 6v3.6L4.4 15.3A1 1 0 0 0 5.3 17h13.4a1 1 0 0 0 .9-1.7L18 12.6V9a6 6 0 0 0-6-6zm-2.4 15.5a2.5 2.5 0 0 0 4.8 0z"/></svg>',
  cal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M9 3v4M15 3v4"/></svg>',
  prev: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 5h2.2v14H6zM20 5.8v12.4a.8.8 0 0 1-1.2.7L9.6 12.7a.8.8 0 0 1 0-1.4l9.2-6.2a.8.8 0 0 1 1.2.7z"/></svg>',
  next: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M15.8 5H18v14h-2.2zM4 5.8v12.4a.8.8 0 0 0 1.2.7l9.2-6.2a.8.8 0 0 0 0-1.4L5.2 5.1A.8.8 0 0 0 4 5.8z"/></svg>',
  play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.8v14.4a1 1 0 0 0 1.5.9l11.3-7.2a1 1 0 0 0 0-1.8L8.5 3.9A1 1 0 0 0 7 4.8z"/></svg>',
  pause:
    '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="5.5" y="4" width="4.6" height="16" rx="1.4"/><rect x="13.9" y="4" width="4.6" height="16" rx="1.4"/></svg>',
  vdown:
    '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M4 9h3.5L12 5v14l-4.5-4H4z"/><path d="M15.5 12h5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
  vup: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M4 9h3.5L12 5v14l-4.5-4H4z"/><path d="M15.5 12h5M18 9.5v5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
};
const cfg = () => S.settings.notchCfg;
const kname = () => S.settings.notchName || 'OpenKobi';

/* ---------- mascote ---------- */
// falando com uma IA do PC por voz: o rostinho vira o símbolo dela (girando enquanto trabalha, pulsando ao falar)
let IA_FACE: string | null = null;
const IA: AgentState = { list: null, sel: '', msgs: {}, busy: false };
const SHELF: ShelfState = { items: [], sel: new Set(), loaded: false, busy: 0, msg: '' };
const REC: RecState = {
  ok: false,
  on: false,
  at: 0,
  saved: '',
  savedAt: 0,
  err: '',
  list: [],
  busy: false,
  opt: loadRecOpt(),
};
function bot(size: number, m?: string) {
  if (IA_FACE) return iaFace(IA_FACE, Math.round(size * 0.8), m || mood);
  return KOBI.svg({
    ...S.settings.kobi,
    size,
    mood: m || mood,
    uid: 'n' + size,
    blink: S.settings.kobi.blink && S.settings.kobi.anim,
  });
}
function setMood(m?: string, ms?: number) {
  if (
    typeof rageUntil !== 'undefined' &&
    Date.now() < rageUntil &&
    !['talk', 'listen'].includes(m as string)
  ) {
    m = 'angry';
    ms = 0;
  }
  mood = m as string;
  clearTimeout(moodT);
  if (ms)
    moodT = setTimeout(() => {
      mood = KVoice.wakeOn ? 'idle' : 'idle';
      renderKobis();
    }, ms);
  renderKobis();
}
function renderKobis() {
  document.querySelectorAll<HTMLInputElement>('[data-kobi]').forEach((el) => {
    el.innerHTML = bot(Number(el.dataset['kobi']));
  });
  look();
}
function look() {
  const t = flyTarget || eye;
  const f = S ? S.settings.kobi.follow : 1;
  KOBI.lookAt(document, t.x, t.y, f);
}

/* ---------- utilidades ---------- */
const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
};
const fmt = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(s / 3600);
  return h
    ? `${h}:${p2(Math.floor((s % 3600) / 60))}:${p2(s % 60)}`
    : `${p2(Math.floor(s / 60))}:${p2(s % 60)}`;
};
function timerLeft(t: Timer) {
  if (t.type === 'stopwatch') return t.elapsed + (t.paused ? 0 : Date.now() - t.startAt);
  return t.paused ? t.remaining : t.endAt - Date.now();
}
const hm = (d: Date) => `${p2(d.getHours())}:${p2(d.getMinutes())}`;
function nextAlert() {
  const now = Date.now();
  const items: { t: number; name: string; cal?: boolean }[] = [];
  for (const r of S.reminders || []) {
    const t = new Date(r.when).getTime();
    if (t > now) items.push({ t, name: r.text });
  }
  for (const k of S.tasks || [])
    if (!k.done && k.due && k.dueTime) {
      const t = new Date(k.due).getTime();
      if (t > now) items.push({ t, name: k.text });
    }
  for (const e of S.events || [])
    if (!e.allDay) {
      const t = new Date(e.start).getTime();
      if (t > now) items.push({ t, name: e.title as string, cal: true });
    }
  items.sort((a, b) => a.t - b.t);
  return items[0] || null;
}
const water = () => {
  const h = (S.habits || []).find((x) => x.id === 'agua') || (S.habits || [])[0];
  return h ? { h, n: (h.log || {})[todayKey()] || 0 } : null;
};
const pending = () => (S.tasks || []).filter((t) => !t.done);
const playing = () => M && M.ok && M.title && M.status === 4;
const mpos = () => {
  if (!M || !M.dur) return 0;
  let p = M.pos || 0;
  if (M.status === 4 && M.upd) p += (Date.now() - M.upd) / 1000;
  return Math.min(M.dur, p);
};

/* ---------- estilo J.A.R.V.I.S. (4.9.23): o nome no lugar do mascote e ondas de voz quando fala ---------- */
// só para quem comprou a voz; sem ela, fica o entalho normal
const jarvisStyle = (): boolean => !!(S && cfg().style === 'jarvis' && S.settings.voice.jarvisOwned);
const JV_WAVE = `<span class="jvwave">${'<i></i>'.repeat(17)}</span>`;
let jvRAF = 0;
function jvLoop(): void {
  if (jvRAF || !jarvisStyle()) return;
  const step = (ts: number): void => {
    if (!jarvisStyle()) {
      jvRAF = 0;
      return;
    }
    const bars = document.querySelectorAll<HTMLElement>('.jvwave i');
    const talking = document.body.classList.contains('speaking');
    const t = ts / 1000;
    bars.forEach((b, i) => {
      const env = Math.sin(Math.PI * (i / Math.max(1, bars.length - 1))); // mais alto no meio
      const v = talking
        ? 0.25 +
          0.75 *
            Math.abs(
              Math.sin(t * 7.3 + i * 0.9) * Math.sin(t * 3.1 + i * 0.37) +
                0.35 * Math.sin(t * 11 + i * 1.7),
            )
        : 0.12 + 0.06 * Math.sin(t * 2 + i * 0.6);
      b.style.transform = `scaleY(${Math.min(1, 0.12 + env * v).toFixed(3)})`;
    });
    jvRAF = requestAnimationFrame(step);
  };
  jvRAF = requestAnimationFrame(step);
}

/* ---------- barra fechada ---------- */
function stateDot() {
  return busy ? 'work' : KVoice.mode === 'talk' ? 'listen' : KVoice.wakeOn ? 'ear' : '';
}
let immT: ReturnType<typeof setInterval> | undefined;
let WORKING: Working | null = null,
  musicFlash = 0,
  pillCard: MusicCard | null = null,
  pillCardT: Timeout | undefined = undefined;
/* notificação no entalho: o Kobi chega para o lado e a notificação aparece */
const notifQ: NotifMsg[] = [];
let NOTIF: NotifMsg | null = null,
  notifT: Timeout | undefined = undefined;
// a animação de entrada roda UMA vez por notificação (antes ela recomeçava a cada redesenho do entalho e ficava piscando)
const notifSeenAt = new Map<string, number>();
// 4.9.25: largura da notificação acompanha o texto
function notifWidth(n: NotifMsg): number {
  const cv = document.createElement('canvas').getContext('2d');
  if (!cv) return 470;
  cv.font = '700 12.5px Segoe UI';
  const a = cv.measureText(String(n.title || n.app || '')).width;
  cv.font = '600 11px Segoe UI';
  const b = cv.measureText(String(n.body || '')).width;
  return Math.round(Math.max(250, Math.min(470, 118 + Math.max(a, b))));
}
function showNotif(n: NotifMsg) {
  const now = Date.now(),
    key = [n.app, n.title, n.body].map((x) => String(x || '')).join('|');
  for (const [k, t] of notifSeenAt) if (now - t > 30000) notifSeenAt.delete(k);
  if (notifSeenAt.has(key)) return; // a mesma notificação chegou de novo (o Windows/WhatsApp repete): ignora
  notifSeenAt.set(key, now);
  try {
    nhPush(n);
  } catch {
    /* */
  } // guarda no histórico (sino)
  // nova mensagem da mesma pessoa enquanto a dela está na tela (ou na fila): atualiza no lugar, sem animar de novo
  const same = (x: NotifMsg | null | undefined) =>
    !!x && x.app === n.app && x.title === n.title;
  if (same(NOTIF) && NOTIF) {
    if (WAREPLY) return;
    NOTIF.body = n.body ?? '';
    if (n.icon) NOTIF.icon = n.icon;
    NOTIF.pic = n.pic || '';
    if (n.id !== undefined) NOTIF.id = n.id;
    clearTimeout(notifT);
    notifT = setTimeout(nextNotif, 6500);
    renderPill();
    return;
  }
  const q = notifQ.find(same);
  if (q) {
    q.body = n.body ?? '';
    if (n.icon) q.icon = n.icon;
    return;
  }
  if (NOTIF) {
    notifQ.push(n);
    return;
  }
  NOTIF = n;
  n._fresh = true;
  clearTimeout(notifT);
  shape.classList.add('notif', 'nfnew');
  renderPill();
  setMood('surprised', 1500);
  setTimeout(() => {
    n._fresh = false;
    shape.classList.remove('nfnew');
  }, 900);
  notifT = setTimeout(nextNotif, 6500);
}
/* ---------- histórico de notificações (sino ao lado do olho) + transcrever áudio do WhatsApp ---------- */
const _nhInit = loadNotifHist();
let NHIST: NotifHistItem[] = _nhInit.list,
  NHSEEN = _nhInit.seen,
  NHREPLY: string | null = null;
const TRANS = { busy: false };
let NHCFG = false,
  NHAPPS: string[] | null = null;
function nhSave() {
  saveNotifHist(NHIST, NHSEEN);
}
// 4.9.23: os avisos (os mesmos da aba Avisos) também chegam no sininho
async function avisosCheck(): Promise<void> {
  try {
    const r = (await api.newsGet()) as { avisos?: Record<string, unknown>[] } | null;
    const L = Array.isArray(r?.avisos) ? r.avisos : [];
    if (!L.length) return;
    const raw = JSON.parse(localStorage.getItem('kobiAvisosSeen') || 'null') as unknown;
    const first = !Array.isArray(raw);
    const seen = Array.isArray(raw) ? (raw as string[]) : [];
    for (const a of L.slice().reverse()) {
      const id = String(a['id'] || a['at'] || '');
      if (!id || seen.includes(id)) continue;
      seen.push(id);
      // primeira vez: só os do último dia, para não encher o sininho de avisos velhos
      if (first && Date.now() - (Number(a['at']) || 0) > 24 * 3600e3) continue;
      const txt = String(a['text'] || '')
        .replace(/\s+/g, ' ')
        .trim();
      nhPush({
        id: 'av' + id,
        app: 'OpenKobi',
        title: String(a['titulo'] || 'Aviso do OpenKobi'),
        body: txt.length > 220 ? txt.slice(0, 217) + '…' : txt,
        src: 'aviso',
      } as never);
    }
    localStorage.setItem('kobiAvisosSeen', JSON.stringify(seen.slice(-200)));
  } catch {
    /* sem servidor ou sem espaço: tenta de novo na próxima */
  }
}
setTimeout(() => void avisosCheck(), 20000);
setInterval(() => void avisosCheck(), 15 * 60e3);
function nhPush(n: NotifMsg) {
  NHIST = pushNotifHist(NHIST, n);
  nhSave();
  paintBell();
  if (open && view === 'notifs') renderMain();
}
async function transcribeNotif(n: Pick<NotifMsg, 'app' | 'title'>) {
  if (TRANS.busy || !api.waTranscribe) return;
  TRANS.busy = true;
  renderPill();
  if (open && view === 'notifs') renderMain();
  showBubble('reply', `Transcrevendo o áudio de ${n.title}…`, 30000);
  const r = (await api.waTranscribe(String(n.title || '')).catch(() => null)) as {
    ok?: boolean;
    text?: string;
  } | null;
  TRANS.busy = false;
  const txt = (r && r.text) || 'Não consegui transcrever agora.';
  const it = NHIST.find((x) => x.app === n.app && x.title === n.title);
  if (it && r && r.ok) {
    it.trans = txt;
    nhSave();
  }
  showBubble(
    'reply',
    r && r.ok ? `🎤 ${n.title}: “${txt}”` : txt,
    Math.min(30000, 6000 + txt.length * 60),
  );
  renderPill();
  if (open && view === 'notifs') renderMain();
}
async function nhSend() {
  const it = NHIST.find((x) => x.id === NHREPLY);
  const i = $('nhIn');
  const t = i && i.value.trim();
  if (!it || !t) return;
  // mostra a resposta dentro do cartão da mensagem: primeiro "enviando…", depois ✓ enviado ou ✗ não foi
  const sent = { t, at: Date.now(), st: 'sending' as 'sending' | 'ok' | 'erro', err: '' };
  it.sent = [...(it.sent || []), sent].slice(-5);
  NHREPLY = null;
  nhSave();
  renderMain();
  const r = (await api.waReply(it.title, t).catch(() => null)) as {
    ok?: boolean;
    text?: string;
  } | null;
  sent.st = r && (r.ok || /✅|Respondi/.test(r.text || '')) ? 'ok' : 'erro';
  sent.err = sent.st === 'erro' ? (r && r.text) || 'Não consegui mandar agora.' : '';
  nhSave();
  if (open && view === 'notifs') renderMain();
  if (sent.st === 'erro') {
    showBubble('reply', sent.err, 6000);
    return;
  }
  // respondida: mostra "✓ Enviado" um instante e o cartão desliza para o lado e sai da lista
  setTimeout(() => nhDismiss(it.id), 1600);
}
function nhDismiss(id: string) {
  const el = document.querySelector(`.nhi[data-nid="${CSS.escape(id)}"]`) as HTMLElement | null;
  const drop = () => {
    NHIST = NHIST.filter((x) => x.id !== id);
    nhSave();
    paintBell();
    if (open && view === 'notifs') renderMain();
  };
  if (!el) {
    drop();
    return;
  }
  el.style.height = el.offsetHeight + 'px';
  el.classList.add('gone');
  setTimeout(() => {
    el.classList.add('shrink');
  }, 260);
  setTimeout(drop, 560);
}
// resposta mandada pela notificação do entalho também aparece no histórico
function nhSentFrom(name: string, t: string, r: { ok?: boolean; text?: string } | null) {
  const it = NHIST.find((x) => x.title === name);
  if (!it) return;
  const ok = !!(r && (r.ok || /✅|Respondi/.test(r.text || '')));
  it.sent = [
    ...(it.sent || []),
    {
      t,
      at: Date.now(),
      st: ok ? ('ok' as const) : ('erro' as const),
      err: ok ? '' : (r && r.text) || '',
    },
  ].slice(-5);
  nhSave();
  if (ok) setTimeout(() => nhDismiss(it.id), 1600);
}
function paintBell() {
  const host = $('ghostbtn');
  if (!host || !host.parentElement) return;
  let bb = document.getElementById('bellbtn');
  if (!bb) {
    bb = document.createElement('button');
    bb.id = 'bellbtn';
    bb.dataset.act = 'nhview';
    host.parentElement.appendChild(bb);
  }
  const unread = NHIST.filter((x) => x.at > NHSEEN).length;
  bb.className = 'ghostbtn bellbtn' + (view === 'notifs' ? ' on' : '');
  bb.title = 'Notificações';
  bb.innerHTML =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>' +
    (unread ? `<i class="bn">${unread > 9 ? '9+' : unread}</i>` : '');
}
function vNotifs() {
  NHSEEN = Date.now();
  nhSave();
  setTimeout(paintBell, 0);
  if (NHCFG && NHAPPS === null) {
    NHAPPS = [];
    api
      .notifApps()
      .then((L) => {
        NHAPPS = L || [];
        if (open && view === 'notifs' && NHCFG) renderMain();
      })
      .catch(() => {});
  }
  return vNotifsHTML({
    list: NHIST,
    cfgMode: NHCFG,
    cfg: nfCfg(),
    apps: NHAPPS,
    replyId: NHREPLY,
    transBusy: TRANS.busy,
    kname: kname(),
    isWa,
  });
}
// ⚙ Apps: escolher dali mesmo de quais apps as notificações chegam (o mesmo de Ajustes → Entalho → Notificações)
const nfCfg = () => (S && S.settings.notchCfg && S.settings.notchCfg.notifs) || {};
async function nhCfgSet(patch: { on?: boolean; apps?: string[] }) {
  const cur = nfCfg();
  const next = { ...cur, ...patch };
  if (S) {
    S.settings.notchCfg = S.settings.notchCfg || {};
    S.settings.notchCfg.notifs = next;
  }
  renderMain();
  await api.action('settings', { notchCfg: { notifs: next } });
}
document.addEventListener('keydown', (e) => {
  if (e.target && (e.target as HTMLElement).id === 'nhIn') {
    if (e.key === 'Enter') {
      e.preventDefault();
      void nhSend();
    } else if (e.key === 'Escape') {
      NHREPLY = null;
      renderMain();
    }
  }
});
(function nhCss() {
  const s = document.createElement('style');
  s.textContent = NOTIF_HIST_CSS;
  document.head.appendChild(s);
})();
function nextNotif() {
  NOTIF = null;
  WAREPLY = null;
  shape.classList.remove('notif');
  renderPill();
  if (notifQ.length) setTimeout(() => showNotif(notifQ.shift() as NotifMsg), 400);
}
// responder o WhatsApp pelo entalho: clicou na notificação → caixa para digitar; o Kobi abre a conversa e envia
let WAREPLY: WaReply | null = null; // { name } enquanto a caixa de resposta está aberta
const isWa = (n: { app?: string }) => !!n && /whatsapp/i.test(n.app || '') && !api.isMac;
// o entalho se redesenha sozinho (música, volume, hora): guarda o que a pessoa já digitou para não sumir no meio
document.addEventListener('input', (e) => {
  if (!WAREPLY || !e.target) return;
  const t = e.target as HTMLInputElement;
  if (t.id === 'waIn') WAREPLY.draft = t.value;
  else if (t.id === 'waPh') WAREPLY.phone = t.value;
});
document.addEventListener('keydown', (e) => {
  if (
    e.target &&
    ((e.target as HTMLInputElement).id === 'waIn' || (e.target as HTMLInputElement).id === 'waPh')
  ) {
    if (e.key === 'Enter') {
      e.preventDefault();
      void waSend();
    } else if (e.key === 'Escape') {
      WAREPLY = null;
      nextNotif();
    }
  }
});
function waReplyHTML() {
  const n = NOTIF as NotifMsg;
  const W = WAREPLY as WaReply;
  return `<span class="live nf" style="cursor:default;gap:8px;align-items:center">${notifAvatar(n)}
    <span style="display:flex;flex-direction:column;gap:4px;flex:1;min-width:0"><b style="color:#fff;font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${W.needPhone ? esc(W.msg || 'Qual o WhatsApp de ' + (n.title || '') + '?') : 'Responder ' + esc(n.title || '')}</b>
    ${W.needPhone ? `<input id="waPh" maxlength="20" value="${esc(W.phone || '')}" placeholder="DDD + número, ex.: 11 91234-5678" style="width:100%;background:#ffffff14;border:1px solid #25D36688;border-radius:8px;color:#fff;padding:5px 8px;font:500 12px inherit;outline:none">` : ''}
    <input id="waIn" maxlength="1000" value="${esc(W.draft || '')}" placeholder="Escreva e aperte Enter…" style="width:100%;background:#ffffff14;border:1px solid #ffffff2a;border-radius:8px;color:#fff;padding:5px 8px;font:500 12px inherit;outline:none${W.needPhone ? ';display:none' : ''}"></span>
    <button data-act="wasend"${W.busy ? ' disabled' : ''} style="background:#25D366;color:#06130c;border:0;border-radius:8px;padding:6px 10px;font-weight:800;cursor:pointer;white-space:nowrap">${W.busy ? 'Enviando…' : 'Enviar'}</button>
    <button data-act="wacancel" title="Fechar" style="background:transparent;color:#fff9;border:0;cursor:pointer;font-size:14px">✕</button></span>`;
}
async function waSend() {
  if (!WAREPLY || WAREPLY.busy) return;
  const i = $('waIn'),
    ph = $('waPh');
  const t = ((i && i.value) || WAREPLY.draft || '').trim();
  if (!t) {
    if (i) i.focus();
    return;
  }
  const phone = ((ph && ph.value) || WAREPLY.phone || '').trim();
  if (WAREPLY.needPhone && !phone) {
    if (ph) ph.focus();
    return;
  }
  const who = WAREPLY.name;
  // mostra "Enviando…" (abrir o WhatsApp pode levar uns segundos) e não deixa a bolha sumir enquanto isso
  WAREPLY.draft = t;
  WAREPLY.busy = true;
  clearTimeout(notifT);
  const btn = document.querySelector('[data-act="wasend"]') as HTMLButtonElement | null;
  if (btn) {
    btn.textContent = 'Enviando…';
    btn.disabled = true;
  }
  if (i) i.disabled = true;
  const r = (await api.waReply(who, t, phone || undefined).catch(() => null)) as {
    ok?: boolean;
    needPhone?: boolean;
    text?: string;
  } | null;
  if (WAREPLY) WAREPLY.busy = false;
  if (r && r.needPhone) {
    // pede o número uma vez (e guarda o texto já escrito)
    WAREPLY = { name: who, draft: t, needPhone: true, msg: r.text as string };
    const el = $('waIn');
    if (el) el.remove();
    renderPill();
    setTimeout(() => {
      const p = $('waPh');
      if (p) {
        api.notchCmd('focus');
        p.focus();
      }
    }, 80);
    return;
  }
  WAREPLY = null;
  nextNotif();
  try {
    nhSentFrom(who, t, r);
  } catch {
    /* */
  }
  showBubble(
    'reply',
    (r && r.text) || 'Não consegui mandar agora. Abra o WhatsApp e confira.',
    6000,
  );
}
function notifHTML() {
  if (WAREPLY && NOTIF) return waReplyHTML();
  const n = NOTIF as NotifMsg;
  return `<span class="live nf${n._fresh ? ' nfa' : ''}${isWa(n) ? ' wa' : ''}" data-act="notifopen">${notifAvatar(n)}<span class="nft"><b>${esc(n.title || n.app)}</b><span>${esc((n.body || n.app || '').replace(/\s+/g, ' ').slice(0, 240))}</span>${isWa(n) ? `<em class="nfacts"><button data-act="notifopen">↩ Responder</button>${isVoiceNotif(n) ? `<button data-act="notiftrans"${TRANS.busy ? ' disabled' : ''}>${TRANS.busy ? '⏳ Transcrevendo…' : '🎤 Transcrever'}</button>` : ''}<button data-act="notifapp">Abrir</button></em>` : '<em>Clique para abrir</em>'}</span>${n.pic ? `<span class="nfpicw"><img src="${esc(n.pic)}" alt=""></span>` : ''}<button data-act="notifclose" title="Fechar" style="margin-left:auto;flex:none;background:#ffffff14;border:0;color:#fffa;width:24px;height:24px;border-radius:50%;cursor:pointer;font-size:12px;line-height:24px">✕</button></span>`;
}
function pillCardHTML() {
  const s = pillCard as MusicCard,
    tr = s.track || {};
  const lbl =
    s.state === 'search'
      ? `🔎 Procurando “${esc(s.q)}”…`
      : s.state === 'found' || s.state === 'opening'
        ? `<span class="spin"></span><span class="nm">${esc(tr.name || s.q)}</span>`
        : s.state === 'playing'
          ? `<span class="eqm"><b></b><b></b><b></b></span><span class="nm">${esc(tr.name || '')}</span><span class="ar">${esc(tr.artist || '')}</span>`
          : '⚠️ ' + esc((s.text || 'Não deu certo').slice(0, 60));
  return `<span class="live mflash ${s.state}">${tr.art ? `<img src="${esc(tr.art)}">` : ''}${lbl}</span>`;
}
/* atualização disponível: aparece no entalho até atualizar (o ✕ esconde até reabrir o Kobi) */
let UPD: Upd | null = null,
  updHidden = false;
const updShow = () => !!(UPD && UPD.available && UPD.latest && (UPD.downloading || !updHidden));
// o aviso pulsa só nos primeiros 15 s (pulsando sem parar custava 11–15% do processador gráfico)
let updSince = 0;
const updStill = () => {
  if (!updSince) {
    updSince = Date.now();
    setTimeout(() => {
      try {
        renderPill();
      } catch {
        // ignorado como no original
      }
    }, 15500);
  }
  return Date.now() - updSince > 15000 ? ' still' : '';
};
// entalho aberto: no canto de cima (ao lado do olho) aparece "Atualizar agora" quando tem versão nova;
// tocando, baixa ali mesmo mostrando a porcentagem (fechado, a pílula mostra o download)
function paintUpdBtn(sideEl?: HTMLElement | null) {
  const host = (sideEl || document.getElementById('side') || { parentElement: null }).parentElement;
  if (!host) return;
  let b = document.getElementById('updbtn') as HTMLButtonElement | null;
  if (!(UPD && UPD.available && UPD.latest)) {
    if (b) b.remove();
    return;
  }
  if (!b) {
    b = document.createElement('button');
    b.id = 'updbtn';
    host.appendChild(b);
  }
  b.dataset['act'] = UPD.downloading ? '' : 'updgo';
  b.className = 'updbtn' + (UPD.downloading ? ' dl' : '') + (UPD.error ? ' err' : '');
  b.innerHTML = UPD.downloading
    ? `<span>⬇️ Baixando ${UPD.pct || 0}%</span><i style="width:${UPD.pct || 0}%"></i>`
    : UPD.error
      ? '⚠️ Tentar atualizar de novo'
      : `⬆ Atualizar para ${esc((UPD.latest as { version?: string }).version)}`;
  b.title = UPD.downloading
    ? 'Baixando a versão nova. O OpenKobi reabre sozinho quando terminar.'
    : 'Baixa e instala a versão nova (o OpenKobi reabre sozinho)';
}
function updHTML() {
  const st = updStill();
  if (st) return updHTMLraw().replace('class="live upd"', 'class="live upd still"');
  return updHTMLraw();
}
function updHTMLraw() {
  const U = UPD as Upd;
  if (U.downloading)
    return `<span class="live upd"><span>⬇️</span><span class="nm">Atualizando</span><span class="dlbar"><i style="width:${U.pct || 0}%"></i></span><span class="wt">${U.pct || 0}%</span></span>`;
  if (U.error)
    return `<span class="live upd" data-act="updgo"><span>⚠️</span><span class="nm">Atualização falhou — tentar de novo</span><button class="x" data-act="updhide" title="Depois">✕</button></span>`;
  return `<span class="live upd" data-act="updgo" title="Clique para atualizar"><span>🎉</span><span class="nm">Atualização ${esc((U.latest as { version?: string }).version)} · clique aqui</span><button class="x" data-act="updhide" title="Depois">✕</button></span>`;
}
function workLive() {
  const w = WORKING as Working;
  const s = Math.floor((Date.now() - w.at) / 1000);
  const left = w.eta - s;
  return `<span class="live work"><span class="wk">${w.icon}</span><span class="nm">${esc(w.label)}…</span><span class="wt">${left > 0 ? '~' + left + 's' : s + 's'}</span></span>`;
}
// relógio ↔ próximo alarme: 7 s a hora, 4 s o alarme (pelo relógio, para não reiniciar quando o entalho redesenha)
const SWAP_CYCLE = 11000,
  SWAP_CLOCK = 7000;
const swapFace = () => (Date.now() % SWAP_CYCLE < SWAP_CLOCK ? 'a' : 'b');
function swapTo(el: HTMLElement, which: string) {
  const inc = qs(el, '.face.' + which),
    out = qs(el, '.face.' + (which === 'a' ? 'b' : 'a'));
  if (!inc || !out) return;
  inc.style.transition = 'none';
  inc.style.clipPath = 'inset(0 100% 0 0)';
  inc.style.opacity = '1';
  inc.style.zIndex = '2';
  out.style.zIndex = '1';
  void inc.offsetWidth;
  inc.style.transition = 'clip-path .6s cubic-bezier(.6,0,.3,1)';
  inc.style.clipPath = 'inset(0 0 0 0)';
  el.classList.remove('go');
  void el.offsetWidth;
  el.classList.add('go');
  setTimeout(() => {
    if (inc.style.zIndex === '2') out.style.opacity = '0';
  }, 640);
  el.dataset['face'] = which;
}
function renderPill() {
  if (!S) return; // um aviso (música, atualização) pode chegar antes dos dados carregarem
  // caixa de resposta do WhatsApp aberta: não redesenha a pílula (perderia o que a pessoa está digitando)
  if (WAREPLY && NOTIF && $('waIn')) return;
  const L = cfg().live;
  let live = '';
  const timer = L.timer && (S.timers || []).find((t) => !t.done);
  if (NOTIF) live = notifHTML();
  else if (recPillOn(REC))
    live = recLiveHTML(REC, shape.classList.contains('hov') && !open); // gravando a tela: ● e o tempo (toque para parar)
  else if (VOLFX) live = volHTML();
  else if (MEMFX && !open) live = memfxHTML();
  else if (pillCard) live = pillCardHTML();
  else if (WORKING) live = workLive();
  else if (DOWNLOAD) live = dlHTML();
  else if (Date.now() < musicFlash && M && M.ok && M.title)
    live = `<span class="live mflash">${M.art ? `<img src="${esc(M.art)}">` : '🎵'}<span class="eqm"><b></b><b></b><b></b></span><span class="nm">${esc(M.title)}</span><span class="ar">${esc(M.artist || '')}</span></span>`;
  else if (busy)
    live = `<span class="live think"><span class="nm">Pensando</span><span class="dots"><i></i><i></i><i></i></span><button class="cancelb" data-act="cancelreq" title="Cancelar">✕</button></span>`;
  else if (updShow()) live = updHTML();
  else if (timer)
    live = `<span class="live">${IC.ring}<span class="nm">${esc(timer.name)}</span><span data-tid="${timer.id}">${fmt(timerLeft(timer))}</span></span>`;
  else if (L.music && playing())
    live = `<span class="live"><span class="eqm"><b></b><b></b><b></b></span><span class="nm">${esc((M as Music).title)}</span></span>`;
  else if (L.reminder) {
    const n = nextAlert();
    // com relógio: mostra a hora e, de tempos em tempos, uma linha passa e revela o próximo alarme
    if (n && L.clock && n.t - Date.now() < 12 * 3600e3) {
      const f = swapFace();
      live = `<span class="live swap" style="color:#fff"><span class="face a" style="${f === 'a' ? '' : 'opacity:0'}">${hm(new Date())}</span><span class="face b" style="${f === 'b' ? 'z-index:2' : 'opacity:0'}">${n.cal ? IC.cal : IC.bell}<span>${hm(new Date(n.t))}</span></span><i class="sweep"></i></span>`;
    } else if (n && n.t - Date.now() < 3600e3)
      live = `<span class="live">${n.cal ? IC.cal : IC.bell}<span>${hm(new Date(n.t))}</span></span>`;
  }
  if (!live && L.clock) live = `<span class="live" style="color:#fff">${hm(new Date())}</span>`;
  const sz = { s: 22, m: 26, l: 30 }[S.settings.kobi.size] || 26;
  // relógio sempre visível (opção): fica no canto direito mesmo com música/timer
  const clk =
    L.clockAlways &&
    !NOTIF &&
    !live.includes('class="live" style="color:#fff"') &&
    !live.includes('live swap')
      ? `<span class="live clk">${hm(new Date())}</span>`
      : '';
  const pm =
    PHONEMIC && !NOTIF && !MEMFX
      ? '<span class="live pmic" title="Microfone do celular conectado"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18h2"/></svg><i></i></span>'
      : '';
  const face = jarvisStyle()
    ? '<span class="jvname">J.A.R.V.I.S.</span>'
    : `<span data-kobi="${sz}">${bot(sz)}</span>`;
  const ph = `${face}<span class="dot ${stateDot()}"></span>${live}${pm}${clk}`;
  // notificação: não redesenha à toa (redesenhar reinicia a animação e "pisca" embaixo do mouse)
  if (!(NOTIF && pillHtml === ph)) pill.innerHTML = ph;
  pillHtml = ph;
  if (NOTIF && !open && !bubble) shape.style.setProperty('--w', notifWidth(NOTIF) + 'px'); // estica conforme a mensagem
  // no modo invisível ele aparece quando tem algo acontecendo (música nova, timer, pensando…)
  shape.classList.toggle(
    'alive',
    !!(
      NOTIF ||
      recPillOn(REC) ||
      VOLFX ||
      pillCard ||
      WORKING ||
      DOWNLOAD ||
      busy ||
      Date.now() < musicFlash ||
      timer ||
      updShow()
    ),
  );
  const lw = [...pill.querySelectorAll<HTMLInputElement>('.live')].reduce(
    (a, e) => a + (e.scrollWidth || 0) + 10,
    0,
  );
  if (MEMFX && !open && !bubble) {
    shape.style.setProperty('--w', '520px');
    shape.style.setProperty('--h', '104px');
    mountMemfx();
  } else if (!open && !bubble) {
    let w = NOTIF
        ? notifWidth(NOTIF)
        : Math.min(
            pillCard || Date.now() < musicFlash ? 520 : 440,
            (live ? 120 + lw : 110) + sz + (jarvisStyle() ? 74 : 0),
          ),
      h = NOTIF ? 52 : 36;
    // MacBook com entalho de câmera: soma a largura da câmera (~200 px) para o conteúdo ficar nas laterais, e a altura acompanha a barra de menus
    if (document.documentElement.classList.contains('hwnotch')) {
      const hw = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--hwh')) || 37;
      if (NOTIF) {
        w = 440;
        h = hw + 50;
      } else {
        w = Math.max(380, w + 210);
        h = hw;
      }
    }
    shape.style.setProperty('--w', w + 'px');
    shape.style.setProperty('--h', h + 'px');
  }
  shape.classList.toggle('glow', !!cfg().glow);
  look();
}

/* ---------- bolha (ouvindo / pensando / resposta) ---------- */
let REPLY_EXTRA: {
  sources: { url?: string; title?: string; host?: string }[];
  list?: unknown[];
  img?: string;
  imgFrom?: string;
} = { sources: [] };
function moreHTML(text: unknown) {
  const src = (REPLY_EXTRA.sources || [])
    .map(
      (s) =>
        `<button class="src" data-url="${esc(s.url)}" title="${esc(s.title)}"><b>${esc(s.host)}</b><span>${esc(s.title)}</span></button>`,
    )
    .join('');
  const lst = (REPLY_EXTRA.list || []).length
    ? `<ul class="rlist">${(REPLY_EXTRA.list as unknown[]).map((x: unknown) => `<li>${esc(x)}</li>`).join('')}</ul>`
    : '';
  // responder ali mesmo, embaixo da mensagem (vai para quem está ativo: o Kobi ou a IA do PC)
  const to = IA.voice
    ? ((IA.list || []).find((x) => x.id === IA.voice) || { name: 'IA' }).name || 'IA'
    : kname();
  const qr = `<div class="qrep" style="display:flex;gap:6px;margin-top:10px"><input id="qrepIn" maxlength="2000" placeholder="Responder ao ${esc(to)}…" autocomplete="off" style="flex:1;min-width:0;background:#ffffff14;border:1px solid #ffffff2a;border-radius:10px;color:#fff;padding:7px 10px;font:500 12.5px inherit;outline:none"><button data-act="qrepsend" title="Enviar" style="border:0;border-radius:10px;background:#9BF35A;color:#0b0c10;font-weight:800;padding:0 12px;cursor:pointer">➤</button></div>`;
  const img = REPLY_EXTRA.img
    ? `<div class="rbig"><img src="${esc(REPLY_EXTRA.img)}" alt="" referrerpolicy="no-referrer">${REPLY_EXTRA.imgFrom ? `<span>📷 ${esc(REPLY_EXTRA.imgFrom)}</span>` : ''}</div>`
    : '';
  return `<div class="more">${img}<div class="full">${esc(text)}</div>${lst}${src ? `<div class="srcs"><i>📚 Referências</i>${src}</div>` : ''}${qr}</div>`;
}
function qrepSend() {
  const i = $('qrepIn');
  const t = i ? i.value.trim() : '';
  if (!t) return;
  i.value = '';
  i.blur();
  moreClose();
  hideBubble();
  send(t, 'notch');
}
document.addEventListener('keydown', (e) => {
  const t = e.target as HTMLInputElement | null;
  if (t && t.id === 'qrepIn') {
    if (e.key === 'Enter') {
      e.preventDefault();
      qrepSend();
    } else if (e.key === 'Escape') {
      t.value = '';
      t.blur();
      moreClose();
    }
  }
});
// digitando: o balão não some nem encolhe
document.addEventListener('focusin', (e) => {
  if (e.target && (e.target as HTMLElement).id === 'qrepIn') {
    clearTimeout(bubbleT);
    api.notchCmd('focus');
  }
});
document.addEventListener('input', (e) => {
  if (e.target && (e.target as HTMLElement).id === 'qrepIn') clearTimeout(bubbleT);
});
/* ---------- cartões visuais da resposta (reply.card vindo do main): clima, timer, hora, dias até uma data e status do PC ----------
   O cartão aparece no lugar do texto da bolha (o texto continua sendo falado) e some junto com ela.
   Só o timer e o relógio mudam sozinhos: 1 vez por segundo, e só enquanto o cartão está na tela. */
let KCARD: KCardHold | null = null; // { text, card } da última resposta com cartão
let NEWS_I = 0,
  NEWS_T: Timeout | undefined = undefined;
function newsSlide(i: number) {
  const c = KCARD && KCARD.card;
  if (!c || c.type !== 'news') return;
  const el = $('kcNews');
  if (!el) return;
  const res = newsSlideHTML(c, i);
  if (!res) return;
  NEWS_I = res.idx;
  el.innerHTML = res.html;
  el.classList.toggle('kcn-fx', res.fixed);
  clearTimeout(NEWS_T);
  if (!res.fixed && res.idx < (c.items || []).length - 1) {
    NEWS_T = setTimeout(
      () => {
        if (bubble && KCARD && KCARD.card === c) newsSlide(NEWS_I + 1);
      },
      Math.max(3200, 1400 + res.item.t.length * 75),
    );
  }
}
function kcardHTML(c: KCard) {
  return renderKCardHTML(c, hm, (start) => newsSlide(start));
}
setInterval(() => {
  const el = $('kcTime');
  if (!el || !KCARD || !bubble) return;
  const c = KCARD.card;
  if (c.type === 'time') {
    el.textContent = hm(new Date());
    return;
  }
  if (c.type !== 'timer') return;
  const left = c.stopwatch ? Date.now() - (c.startAt || Date.now()) : (c.endAt || 0) - Date.now();
  el.textContent = kcClock(left);
  const b = $('kcBar');
  if (b && c.total)
    b.style.width = Math.max(0, Math.min(100, (1 - left / c.total) * 100)).toFixed(1) + '%';
}, 1000);
function showBubble(kind: string, text: unknown, ms?: number) {
  bubble = { kind, text: text as string };
  clearTimeout(bubbleT);
  shape.classList.remove('more');
  const kc = kind === 'reply' && !open && KCARD && KCARD.text === text ? kcardHTML(KCARD.card) : '';
  shape.classList.toggle('card', !!kc);
  if (!open) {
    shape.classList.add('talk');
    shape.style.removeProperty('--w');
    shape.style.removeProperty('--h');
    setAccept(true);
  }
  if (kc) {
    const kcard = (KCARD as KCardHold).card;
    const z = (
      kcard.type === 'news' && kcard.fixed
        ? [680, kcard.pile ? 156 : 262]
        : KC_SIZE[kcard.type]
    ) as [number, number];
    shape.style.setProperty('--w', z[0] + 'px');
    shape.style.setProperty(
      '--h',
      z[1] - (kcard.type === 'weather' && !(kcard.hours || []).length ? 62 : 0) + 'px',
    );
  }
  // compacto: ouvindo = bolinha vermelha + o que você fala; ouvido = sua frase + pontinhos (sem "Pensando")
  const who =
    kind === 'listen'
      ? '<span class="micdot"></span>'
      : kind === 'heard' || kind === 'user'
        ? ''
        : kind === 'think'
          ? ''
          : `<div class="who">${jarvisStyle() ? 'J.A.R.V.I.S.' : esc(kname())}</div>`;
  const nSrc = kind === 'reply' && !kc ? (REPLY_EXTRA.sources || []).length : 0;
  const extra =
    kind === 'reply' && !kc
      ? `${REPLY_EXTRA.img ? `<img class="rthumb" src="${esc(REPLY_EXTRA.img)}" alt="" referrerpolicy="no-referrer">` : ''}${nSrc ? `<span class="rsrcn" title="Passe o mouse para ver as referências">📚 ${nSrc}</span>` : ''}`
      : '';
  const body =
    kind === 'think'
      ? '<div class="say dots"><i></i><i></i><i></i></div>'
      : kind === 'heard'
        ? `<div class="say heardtx">${esc(text)}</div><span class="dots sm"><i></i><i></i><i></i></span>`
        : `<div class="say${kind === 'listen' && !text ? ' partial' : ''}">${esc(text || (kind === 'listen' ? 'Fale…' : ''))}</div>${extra}`;
  bub.innerHTML = `${jarvisStyle() ? JV_WAVE : `<span data-kobi="54">${bot(54)}</span>`}<div class="tx">${who}${body}</div>${kc}${kind === 'listen' ? '<div class="lvl" id="lvl"><i></i><i></i><i></i><i></i><i></i></div>' : ''}${kind === 'reply' ? moreHTML(text) : ''}${kind === 'think' || kind === 'heard' || kind === 'listen' ? '<button class="cancelb" data-act="cancelreq" title="Cancelar">✕</button>' : ''}<button class="stopbtn" data-act="stoptalk" title="Parar de falar (Esc)">⏹</button><button class="bexp" data-act="expand" title="Abrir o ${esc(kname())}"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/></svg></button><button class="bexp bclose" data-act="bubclose" title="Fechar"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>`;
  look();
  fitTicker();
  if (ms) bubbleT = setTimeout(hideBubble, ms);
}
let moreFitT: Timeout | undefined;
function moreOpen() {
  // (sempre abre ao passar o mouse numa resposta: embaixo tem a caixa para responder ali mesmo)
  if (open || !bubble || bubble.kind !== 'reply' || shape.classList.contains('card')) return;
  const m = qs(bub, '.more');
  if (!m) return;
  // altura certinha do conteúdo (sem sobrar espaço embaixo)
  // mede já na largura final (medindo estreito, o texto quebrava em mais linhas e sobrava espaço embaixo)
  shape.classList.add('more');
  shape.style.setProperty('--w', '560px');
  m.style.width = '470px';
  const top = m.getBoundingClientRect().top - shape.getBoundingClientRect().top;
  const h = Math.min(420, Math.round(Math.max(10, top) + m.scrollHeight + 12));
  m.style.width = '';
  shape.style.setProperty('--h', h + 'px');
  // depois que a largura terminou de abrir, acerta a altura pelo conteúdo de verdade
  clearTimeout(moreFitT);
  moreFitT = setTimeout(() => {
    if (!shape.classList.contains('more')) return;
    const tr = shape.style.transition;
    shape.style.transition = 'none';
    const old = shape.style.getPropertyValue('--h');
    shape.style.setProperty('--h', 'auto');
    const hh = Math.min(420, bub.scrollHeight + 14);
    shape.style.setProperty('--h', old);
    void shape.offsetHeight;
    shape.style.transition = tr;
    shape.style.setProperty('--h', hh + 'px');
  }, 320);
}
function moreClose() {
  if (!shape.classList.contains('more')) return;
  const qi = $('qrepIn');
  if (qi && (document.activeElement === qi || qi.value.trim())) return; // escrevendo a resposta: fica aberto
  shape.classList.remove('more');
  shape.style.removeProperty('--w');
  shape.style.removeProperty('--h');
}
// no original, a propriedade `t` da função moreClose
let moreT: Timeout | undefined;
shape.addEventListener('mouseenter', () => {
  clearTimeout(moreT);
  moreT = setTimeout(moreOpen, 180);
});
shape.addEventListener('mouseleave', () => {
  clearTimeout(moreT);
  moreT = setTimeout(moreClose, 350);
});
document.addEventListener('click', (e) => {
  const s =
    (e.target as HTMLInputElement).closest &&
    (e.target as HTMLElement).closest<HTMLElement>('.more .src');
  if (s && s.dataset['url']) {
    api.openExternal(s.dataset['url']);
    return;
  }
  const b = (e.target as HTMLElement).closest?.('.more .rbig');
  if (b) {
    const L = REPLY_EXTRA.sources || [];
    const hit = L.find((x) => x.host === REPLY_EXTRA.imgFrom) || L[0];
    if (hit && hit.url && /^https?:\/\//i.test(hit.url)) api.openExternal(hit.url);
  }
});
// fallbacks de imagem tratados por delegação (CSP bloqueia onerror="" inline): avatar/notificação/fotos/mapa
document.addEventListener(
  'error',
  (e) => {
    const t = e.target as HTMLImageElement | null;
    if (!t || t.tagName !== 'IMG') return;
    if (t.matches('.rthumb, .rbig img')) {
      const b = t.closest('.rbig');
      (b || t).remove();
      if (REPLY_EXTRA) REPLY_EXTRA.img = '';
      return;
    }
    if (t.matches('img.nfi')) {
      const sp = document.createElement('span');
      sp.className = 'nfi';
      sp.style.cssText = `background:${t.dataset['c'] || '#8B5CF6'};border-radius:50%`;
      sp.textContent = t.dataset['ini'] || '?';
      t.replaceWith(sp);
      if (NOTIF) NOTIF.icon = '';
      return;
    }
    if (t.closest('.nfpicw')) {
      t.parentElement?.remove();
      return;
    }
    if (t.matches('.kmap-g img:not(.rd)')) {
      t.style.visibility = 'hidden';
      return;
    }
    if (t.matches('.kmap-g img.rd, .kcn img, .kcn-main img, .kns img, .kcmu img, .nhpic'))
      t.remove();
  },
  true,
);
document.addEventListener(
  'load',
  (e) => {
    const t = e.target as HTMLElement | null;
    if (t && t.matches && t.matches('.rbig img') && shape.classList.contains('more')) moreOpen();
  },
  true,
);
/* cartão de música: desce do entalho mostrando o Kobi colocando a música no Spotify */
let MCARD: MusicCard | null = null,
  mcardT: Timeout | undefined = undefined,
  pauseT: Timeout | undefined = undefined;
function mcardHTML() {
  const s = MCARD;
  if (!s) return '';
  const tr = s.track || {};
  const art = tr.art ? `<img src="${esc(tr.art)}">` : '<span>🎵</span>';
  const label =
    s.state === 'search'
      ? `Procurando “${esc(s.q)}” no Spotify…`
      : s.state === 'found'
        ? 'Achei! Colocando para tocar…'
        : s.state === 'opening'
          ? 'Abrindo o Spotify escondidinho…'
          : s.state === 'playing'
            ? '▶ Tocando agora'
            : esc(s.text || 'Não deu certo');
  return `<div class="mcard ${s.state}"><div class="vinyl">${art}</div><div class="mtx"><div class="who">${esc(kname())} · Spotify</div><div class="ml">${label}</div>${tr.name ? `<div class="mt"><b>${esc(tr.name)}</b> · ${esc(tr.artist || '')}</div>` : ''}</div>${s.state === 'playing' ? '<span class="eqm"><b></b><b></b><b></b></span>' : s.state === 'fail' ? '' : '<span class="spin"></span>'}</div>`;
}
function showMusicCard(s: MusicCard) {
  // "pronto" sem faixa conhecida (deu play mas o Spotify não disse o nome): só tira o "sua música" girando
  if (s && s.state === 'done') {
    clearTimeout(mcardT);
    clearTimeout(pillCardT);
    MCARD = null;
    if (pillCard) {
      pillCard = null;
      renderPill();
    }
    if (bubble && bubble.kind === 'music') hideBubble();
    else if (open) renderMain();
    setMood('happy', 1500);
    return;
  }
  MCARD = s;
  mcardAt = Date.now();
  clearTimeout(mcardT);
  if (open) {
    if (view === 'home' || view === 'chat') {
      const el = qs(main, '.mcard');
      if (el) el.outerHTML = mcardHTML();
      else renderMain();
    }
  } else {
    // entalho pequeno: só estica para o lado com a música (sem balão)
    if (bubble && (bubble.kind === 'heard' || bubble.kind === 'music')) hideBubble();
    pillCard = s;
    clearTimeout(pillCardT);
    renderPill();
    if (s.state === 'playing' || s.state === 'fail')
      pillCardT = setTimeout(
        () => {
          pillCard = null;
          if (s.state === 'playing' && !ghostOn()) musicFlash = Date.now() + 2500;
          renderPill();
        },
        s.state === 'playing' ? (ghostOn() ? 1800 : 5000) : 6000,
      ); // modo oculto: some rapidinho
    else
      pillCardT = setTimeout(() => {
        if (pillCard === s) {
          pillCard = null;
          renderPill();
        }
      }, 25000); // trava de segurança: "procurando/abrindo" nunca fica preso no entalho
  }
  setMood(
    s.state === 'playing' ? 'happy' : s.state === 'fail' ? 'cry' : 'think',
    s.state === 'playing' || s.state === 'fail' ? 3000 : 0,
  );
  if (s.state === 'playing' || s.state === 'fail')
    mcardT = setTimeout(
      () => {
        MCARD = null;
        if (bubble && bubble.kind === 'music') hideBubble();
        else if (open) renderMain();
      },
      s.state === 'playing' ? 5000 : 7000,
    );
  else
    mcardT = setTimeout(() => {
      if (MCARD === s) {
        MCARD = null;
        setMood('idle', 0);
        if (bubble && bubble.kind === 'music') hideBubble();
        else if (open) renderMain();
      }
    }, 25000);
}
let mcardAt = 0;
function hideBubble() {
  moreClose();
  bubble = null;
  clearTimeout(bubbleT);
  shape.classList.remove('talk', 'card');
  if (!open && !overShape) setAccept(false);
  renderPill();
}
setInterval(() => {
  const l = $('lvl');
  if (!l) return;
  const v = KVoice.level;
  l.querySelectorAll<HTMLInputElement>('i').forEach((i, k) => {
    i.style.height =
      Math.max(4, Math.min(24, v * 300 * (0.6 + Math.random() * 0.8) * (k % 2 ? 0.8 : 1.1))) + 'px';
  });
}, 90);

/* ---------- conversa ---------- */
let reqSeq = 0,
  expectRid = 0,
  lastAsk: Ask | null = null,
  speakStartAt = 0;
const IA_VOZ_VERB: Record<string, string> = {
  email: 'envie o e-mail',
  lembrete: 'crie o lembrete',
  tarefa: 'crie a tarefa',
  abrir: 'abra o site',
};
function iaSay(text: string, from?: string, mMood?: string) {
  const rid = ++reqSeq;
  expectRid = rid;
  busy = true;
  onReply({ text, mood: mMood || 'happy', from: from || 'notch', rid });
  // garante que o balão mostra SEMPRE a resposta mais nova (com música/cartão no entalho o onReply podia não trocar e ficava a pergunta antiga)
  if (!open && (!bubble || bubble.kind !== 'reply' || bubble.text !== text))
    showBubble('reply', text, 12000 + Math.min(10000, text.length * 40));
}
async function iaVoiceStart(word: string, from?: string, rest?: string) {
  const id = iaIdOf(word);
  const L = (await api.agentsDetect(true).catch(() => [])) as AgentInfo[];
  IA.list = L || [];
  const a = IA.list.find((x) => x.id === id);
  if (!a || !a.found) {
    iaSay(
      `O ${a ? a.name : 'Claude Code'} não está instalado neste PC. Instale e faça login nele uma vez, e depois é só me pedir de novo.`,
      from,
      'cry',
    );
    return;
  }
  IA.sel = id;
  IA.voice = id;
  IA_FACE = id;
  renderKobis();
  view = 'chat';
  if (open) {
    renderSideOnly();
    renderMain();
  }
  if (rest && rest.length > 3) {
    if (!IA.busy) void iaVoiceAsk(rest, from);
    return;
  }
  iaSay(
    `Pronto! Agora você está falando com o ${a.name}. Pode pedir. Quando quiser voltar, diga "sair".`,
    from,
  );
}
async function iaVoiceAsk(text: string, from?: string) {
  const id = IA.voice;
  if (!id) return;
  (IA.msgs[id] = IA.msgs[id] || []).push({ role: 'user', text });
  IA.busy = true;
  iaLiveStart();
  busy = true;
  busySince = Date.now();
  setMood('think');
  renderPill();
  if (open && iaView()) renderMain();
  const r = (await api.agentChat(id, text).catch((e) => ({
    ok: false,
    error: String(e),
  }))) as AgentChatRes;
  IA.busy = false;
  iaLiveEnd();
  IA.msgs[id].push(
    r.ok
      ? {
          role: 'ai',
          text: r.text || '',
          files: r.files || [],
          actions: r.actions || [],
        }
      : { role: 'ai', text: '⚠️ ' + (r.error || 'Erro'), err: true },
  );
  if (open && iaView()) {
    renderMain();
    iaScroll();
  }
  if (!r.ok) {
    iaSay(r.error || 'Erro ao falar com a IA.', from, 'cry');
    return;
  }
  const acts = r.actions || [];
  IA.pending = acts.length ? acts : null;
  const what = acts.map((a) => IA_VOZ_VERB[a.tipo] || 'faça isso').join(' e ');
  const extra = acts.length
    ? ` Quer que eu ${what}? Diga sim ou não.`
    : (r.files || []).length
      ? ' Criei os arquivos, é só abrir na aba Inteligência Artificial.'
      : '';
  iaSay(
    iaSpoken((r.text || '').replace(/[^.!?\n]*(?:tocar|toque|botão)[^.!?\n]*[.!?]?/gi, '')) +
      extra,
    from,
  );
}
async function iaConfirm(yes: boolean, from?: string) {
  const acts = IA.pending || [];
  IA.pending = null;
  if (!yes) {
    iaSay('Tá bom, não fiz nada.', from);
    return;
  }
  const msgs: string[] = [];
  for (const a of acts) {
    const r = (await api.agentAct(a).catch(() => ({ ok: false, error: 'Erro' }))) as {
      ok?: boolean;
      msg?: string;
      error?: string;
    };
    a.done = r.ok ? r.msg || 'Feito' : r.error || 'Não deu certo';
    a.ok = !!r.ok;
    msgs.push(a.done.replace(/\p{Extended_Pictographic}|️/gu, '').trim());
  }
  if (open && iaView()) renderMain();
  iaSay(msgs.join('. '), from);
}
function iaOff(from?: string) {
  const n = ((IA.list || []).find((x) => x.id === IA.voice) || { name: 'IA' }).name || 'IA';
  IA.voice = null;
  IA.pending = null;
  IA_FACE = null;
  renderKobis();
  if (open) renderMain();
  iaSay(`Saí do ${n}. Voltei a ser o ${kname()}!`, from);
}
function iaBar() {
  return iaBarHTML(IA, kname());
}
async function send(text: string, from?: string) {
  text = String(text || '').trim();
  if (!text) return;
  // "ativa o modo imersivo" / "sai do modo imersivo"
  {
    const t1 = text.toLowerCase().replace(/[.!?,]+/g, '').trim();
    if (
      /^(?:(?:ei|oi)\s+\S+\s+)?(?:ativa|ativar|abre|abrir|liga|ligar|entra(?:r)? no|coloca|bota)\s+(?:o\s+)?modo\s+imers/.test(
        t1,
      )
    ) {
      api.immOpen();
      iaSay('Modo imersivo ativado. Para sair, aperte Esc ou diga "sai do modo imersivo".', from);
      return;
    }
    if (
      /^(?:(?:ei|oi)\s+\S+\s+)?(?:sai|sair|fecha|fechar|desliga|desativa)\s+(?:do\s+|o\s+)?modo\s+imers/.test(
        t1,
      )
    ) {
      api.immClose();
      iaSay('Saí do modo imersivo.', from);
      return;
    }
  }
  {
    const t0 = text.replace(/[.!?]+$/, '');
    const m = t0.match(IA_ON_RE);
    if (m) {
      const rest = t0
        .slice(m[0].length)
        .replace(/^\s*(?:code\b)?[\s,.;:-]*(?:e\s+(?:a[ií]\s+)?|pra\s+|para\s+|a[ií]\s+|que\s+)?/i, '')
        .trim();
      void iaVoiceStart(m[1] as string, from, rest);
      return;
    }
  }
  // com a IA ativa, "Kobi, ..." fala com o próprio Kobi (o resto vai direto para a IA)
  let toKobi = false;
  if (IA.voice) {
    const k = text.match(
      new RegExp(
        '^(?:ei,?\\s+)?(?:open\\s*kobi|kobi|' +
          kname().replace(/[.*+?^${}()|[\]\\]/g, '\\$&') +
          ')\\s*[,:!.-]?\\s+(.+)$',
        'i',
      ),
    );
    if (k && k[1]) {
      text = k[1];
      toKobi = true;
    }
  }
  if (IA.voice && !toKobi) {
    if (IA_OFF_RE.test(text.trim())) {
      iaOff(from);
      return;
    }
    if (IA.pending) {
      const t = text.toLowerCase().replace(/[.!?,]+/g, '').trim();
      if (/^(sim|pode|pode sim|isso|confirma|confirmo|manda|cria|faz|ok|beleza|claro)\b/.test(t)) {
        void iaConfirm(true, from);
        return;
      }
      if (/^(n[aã]o|cancela|deixa|esquece)\b/.test(t)) {
        void iaConfirm(false, from);
        return;
      }
      IA.pending = null;
    }
    if (!IA.busy) {
      void iaVoiceAsk(text, from);
      return;
    }
    iaSay(
      `O ${((IA.list || []).find((x) => x.id === IA.voice) || { name: 'Claude Code' }).name || 'Claude Code'} ainda está terminando o pedido anterior. Assim que ele responder, me mande de novo.`,
      from,
    );
    return;
  }
  // você continuou falando (ele ainda pensava ou tinha acabado de começar a responder): junta tudo numa pergunta só
  if (
    (from || 'notch') === 'voice' &&
    lastAsk &&
    Date.now() - lastAsk.at < 9000 &&
    (busy || (speakStartAt && Date.now() - speakStartAt < 3500))
  ) {
    if (KVoice.speaking) stopTalking();
    const prevTxt = lastAsk.text.replace(/[.?!…]+$/, '');
    if (
      chat.length &&
      (chat[chat.length - 1] as ChatLine).role === 'user' &&
      (chat[chat.length - 1] as ChatLine).text === (lastAsk as Ask).text
    )
      chat.pop();
    text = prevTxt + ' ' + text;
  }
  const rid = ++reqSeq;
  expectRid = rid;
  if ((from || 'notch') === 'voice') lastAsk = { text, at: Date.now() };
  busy = true;
  busySince = Date.now();
  lastFrom = from || 'notch';
  updateDuck();
  setMood('think');
  if (!open && bubble && bubble.kind !== 'music' && bubble.kind !== 'heard') hideBubble();
  renderPill();
  chat.push({ role: 'user', text, at: Date.now() });
  if (open) renderMain();
  lastFrom = from || 'notch';
  try {
    await api.aiChat(text, lastFrom, rid);
  } catch {
    if (rid === expectRid) {
      busy = false;
      setMood('cry', 4000);
    }
  }
}
let lastFrom = 'notch',
  busySince = 0;
// ✕ no balão: para de ouvir/pensar, ignora a resposta que vier e não executa mais nada desse pedido
function cancelRequest() {
  if (KVoice.mode === 'talk') KVoice.cancel();
  if (busy) {
    expectRid = -1;
    busy = false;
    if (api.aiCancel) void api.aiCancel();
  }
  stopTalking();
  lastAsk = null;
  liveText = '';
  setAskHint('off');
  setMood('idle');
  hideBubble();
  updateDuck();
  renderPill();
  if (open) renderMain();
}
setInterval(() => {
  if (busy && Date.now() - busySince > 75000) {
    busy = false;
    renderPill();
    if (open) renderSideOnly();
  }
}, 5000); // nunca fica preso em "pensando"
const QUIET_TOOLS = new Set([
  'musica',
  'volume',
  'controle_pc',
  'habito',
  'concluir_tarefa',
  'abrir',
  'mostrar',
]);
/* apresentação em partes (rotina "Bom dia, J.A.R.V.I.S"): cada parte mostra um cartão (deslizando da direita) e fala o texto;
   a próxima só entra quando a fala acaba. Esc / clicar para parar encerra tudo. A música segue tocando (o Kobi baixa só o Spotify). */
let SEQ: {
  stop: boolean;
  skipNews?: boolean;
  jump?: boolean;
  goto?: number | null;
  wake?: (() => void) | null;
} | null = null;
// botões do cartão de notícias: próxima (corta a fala e passa) / pular todas as notícias
document.addEventListener(
  'click',
  (e) => {
    const b =
      (e.target as HTMLElement).closest &&
      (e.target as HTMLElement).closest<HTMLElement>('[data-seq],[data-seqgo]');
    if (!b || !SEQ) return;
    e.stopPropagation();
    e.preventDefault();
    if (b.dataset['seqgo'] != null)
      SEQ.goto = Number(b.dataset['seqgo']); // clicou numa notícia da fileira: vai para ela
    else if (b.dataset['seq'] === 'skip') SEQ.skipNews = true;
    SEQ.jump = true;
    try {
      KVoice.stop();
    } catch {
      /* */
    }
    if (SEQ.wake) SEQ.wake();
  },
  true,
);
function wxTour(p: { text?: string; card?: KCard | null }, speed: number) {
  return startWxTour(shape, p, speed, () => (KVoice.progress ? KVoice.progress() : null));
}
async function playSeq(r: Reply) {
  const steps = r.seq || [];
  const my: NonNullable<typeof SEQ> = (SEQ = { stop: false });
  busy = false;
  renderPill();
  chat.push({ role: 'kobi', text: r.text, at: Date.now() });
  chat = chat.slice(-30);
  const vs = S.settings.voice;
  const talk = vs.tts !== false; // a apresentação sempre fala (é o objetivo dela), a não ser que a voz esteja desligada
  if (PRESAY) {
    const w = PRESAY;
    PRESAY = null;
    await Promise.race([w, new Promise((ok) => setTimeout(ok, 12000))]);
  }
  shape.classList.add('seqon');
  for (let i = 0; i < steps.length; i++) {
    if (SEQ !== my || my.stop) break;
    const p = steps[i] as SeqStep;
    // "Pular notícias": passa direto pelas notícias que faltam (vai para a despedida, com a pilha)
    if (my.skipNews && p.card && p.card.type === 'news' && !p.card.pile) continue;
    // troca de cartão: o atual sai arrastando para a esquerda (com um "whoosh" baixinho) e o próximo entra pela direita
    const curKc = shape.querySelector('.bub .kc');
    const prev = i > 0 ? steps[i - 1] : null;
    const cont =
      prev &&
      prev.card &&
      prev.card.type === 'wxmap' &&
      p.card &&
      p.card.type === 'weather' &&
      p.card.map; // mapa → tempo: sem corte
    const newsNext =
      prev &&
      prev.card &&
      prev.card.type === 'news' &&
      p.card &&
      p.card.type === 'news'; // notícia → notícia: só troca o destaque
    if (cont || newsNext) {
      seqWhoosh((vs.volume == null ? 1 : vs.volume) * 0.6);
      shape.classList.add(cont ? 'seqcont' : 'seqnews');
    } else {
      shape.classList.remove('seqcont', 'seqnews');
      if (i > 0 && curKc && !open) {
        curKc.classList.add('kout');
        seqWhoosh(vs.volume);
        await new Promise((ok) => setTimeout(ok, 270));
      } else if (i === 0 && p.card) seqWhoosh(vs.volume);
    }
    // final: os apps já começam a abrir; a música continua baixa até ele terminar a frase (sobe logo depois da fala)
    if (p.final) {
      try {
        if (api.seqApps) api.seqApps();
        else if (api.seqDone) api.seqDone();
      } catch {
        /* */
      }
    }
    if (SEQ !== my || my.stop) break;
    const t0 = Date.now();
    KCARD =
      p.card && KC_SIZE[p.card.type as keyof typeof KC_SIZE]
        ? { text: p.text, card: p.card }
        : null;
    setMood(p.final ? 'happy' : 'talk', 8000);
    if (!open) showBubble('reply', p.text, 90000);
    renderPill();
    const wxStop =
      p.card && p.card.type === 'weather' && p.card.map
        ? wxTour(p, talk ? (vs.premium ? vs.premiumSpeed || 1 : vs.rate || 1) : 1.4)
        : null;
    try {
      if (api.seqPos) api.seqPos(i);
    } catch {
      /* */
    } // o app gera as próximas 2 falas a partir daqui
    // voz premium: espera a fala ficar pronta (até 12 s) em vez de cair na voz normal no meio da rotina.
    // (muita gente ao mesmo tempo: o servidor enfileira; a pessoa vê o cartão um pouco mais e a voz não troca)
    const pClip = vs.premium ? p.clip : undefined;
    if (talk && vs.premium && api.premiumReady && !pClip && !p.said) {
      for (let w = 0; w < 40 && !my.stop && SEQ === my && !my.jump; w++) {
        let ok: boolean;
        try {
          ok = !!(await api.premiumReady(String(p.text || '').slice(0, 520)));
        } catch {
          ok = true;
        }
        if (ok) break;
        await new Promise((res) => setTimeout(res, 300));
      }
    }
    if (talk && !p.said) {
      stoppedTalking = false;
      document.body.classList.add('speaking');
      sayingText = p.text;
      await KVoice.speak(p.text, {
        voiceName: vs.voiceName,
        rate: vs.rate,
        pitch: vs.pitch,
        neural: vs.neural,
        style: vs.style,
        volume: vs.volume,
        premium: !!vs.premium,
        premiumVoice: vs.premiumVoice || '',
        premiumSpeed: vs.premiumSpeed || 1,
        ...(pClip ? { clip: pClip } : {}),
      }).catch(() => {});
      document.body.classList.remove('speaking');
      sayingText = '';
      if (stoppedTalking) my.stop = true;
    }
    if (p.final) {
      try {
        if (api.seqDone) api.seqDone();
      } catch {
        /* */
      }
    } // terminou a frase final: agora a música sobe
    let min =
      (p.said ? 1200 : talk ? 250 : 2500 + p.text.length * 45) +
      (p.card && p.card.type === 'weather' ? 500 : 0);
    if (p.card && p.card.type === 'wxmap')
      min = Math.max(min, 3400 - (Date.now() - t0)); // o mapa fica até o zoom terminar
    const left = my.jump ? 0 : min - (Date.now() - t0);
    if (left > 0 && !my.stop)
      await new Promise<void>((ok) => {
        my.wake = () => ok();
        setTimeout(() => ok(), left);
      });
    my.jump = false;
    my.wake = null; // um toque = pula só esta
    if (wxStop) wxStop();
    if (my.goto != null) {
      const j = steps.findIndex(
        (s) => s.card && s.card.type === 'news' && !s.card.pile && s.card.start === my.goto,
      );
      my.goto = null;
      my.skipNews = false;
      if (j >= 0) i = j - 1;
    }
  }
  shape.classList.remove('seqon');
  if (SEQ === my) {
    SEQ = null;
    setMood('happy', 3000);
    if (!open && bubble && bubble.kind === 'reply')
      bubbleT = setTimeout(hideBubble, my.stop ? 0 : 2500);
  }
  if (my.stop) seqFinish();
  else {
    try {
      if (api.seqDone) api.seqDone();
    } catch {
      /* */
    }
  }
}
/** T20.18: interrompeu a rotina (falar, chamar, Esc, Parar): cancela; a música não sobe e os apps não abrem. */
function seqFinish(): void {
  void api.seqCancel();
}
function stopSeq(): void {
  if (!SEQ) return;
  SEQ.stop = true;
  SEQ.wake?.();
  seqFinish();
}
function onReply(r: Reply) {
  if (r.seq && r.seq.length) {
    if (r.rid && r.rid !== expectRid) return;
    void playSeq(r);
    return;
  }
  if (!r.from || r.from !== 'system') {
    REPLY_EXTRA = {
      sources: r.sources || [],
      list: r.list || [],
      img: r.from === 'phone' ? '' : r.img || '',
      imgFrom: r.imgFrom || '',
    };
    KCARD =
      r.card && r.from !== 'phone' && KC_SIZE[r.card.type as keyof typeof KC_SIZE]
        ? { text: r.text, card: r.card }
        : null;
  }
  // aviso automático (memória, água, nível…): balão rápido, sem falar e sem ficar ouvindo; espera você terminar
  if (r.from === 'system') {
    if (busy || KVoice.mode === 'talk' || KVoice.speaking) {
      setTimeout(() => onReply(r), 5000);
      return;
    }
    chat.push({ role: 'kobi', text: r.text, at: Date.now() });
    chat = chat.slice(-30);
    if (!open) showBubble('reply', r.text, 6000);
    else renderMain();
    setMood(r.mood || 'happy', 3000);
    renderPill();
    return;
  }
  // resposta de um pedido antigo (você já tinha continuado falando): não fala as duas
  if (r.rid && r.rid !== expectRid) return;
  if (MEMFX && Date.now() < MEMFX.minUntil) {
    const w = MEMFX.minUntil - Date.now();
    setTimeout(() => onReply(r), w);
    return;
  }
  const memUsed =
    MEMFX && !MEMFX.saved && MEMFX.texts.length ? MEMFX.texts.slice(0, 2) : null;
  if (MEMFX) {
    if (MEMFX.inChat) MEMFX = null;
    else setTimeout(endMemfx, 900);
  }
  busy = false;
  setTimeout(updateDuck, 50);
  chat.push({ role: 'kobi', text: r.text, at: Date.now(), mem: memUsed });
  chat = chat.slice(-30);
  // ação simples (dá play, próxima, volume…): só faz, sem falar nem abrir balão
  // modo só executar: nunca fala; quando ele fez alguma coisa (e deu certo), nem mostra texto — só pisca
  const silent = !!S.settings.voice.silent && r.from !== 'phone';
  const failed = /n[aã]o (encontrei|achei|consegui|deu)|erro|conect|premium|\?\s*$/i.test(r.text);
  // voz premium ligada: comandos simples (música, volume, abrir/fechar programa…) nunca falam (não gastam crédito), só bipam
  const vPrem = !!S.settings.voice.premium;
  const quiet = KCARD
    ? false
    : (silent && (r.actions || []).length && !failed) ||
      ((S.settings.voice.quiet !== false || vPrem) &&
        r.from !== 'phone' &&
        (r.actions || []).length &&
        (r.actions as string[]).every(
          (a: string) => QUIET_TOOLS.has(a) || (vPrem && a === 'fechar_app'),
        ) &&
        !failed);
  if (quiet) {
    if (vPrem && lastFrom === 'voice' && KVoice.beep) KVoice.beep();
    setMood('success', 1800);
    if (open) renderMain();
    renderPill();
    if (!open && bubble && bubble.kind !== 'music') hideBubble();
    shape.classList.remove('flash');
    void shape.offsetWidth;
    shape.classList.add('flash');
    return;
  }
  setMood(r.mood || 'happy', 5000);
  const vs = S.settings.voice;
  const cardUp =
    !open &&
    (pillCard || (MCARD && Date.now() - mcardAt < 9000 && bubble && bubble.kind === 'music'));
  lastSaid = r.text;
  // timer/cronômetro: o cartão grande só aparece rapidinho ao criar; depois o entalho volta ao tamanho pequeno (a contagem segue na pílula)
  if (KCARD && KCARD.card.type === 'timer' && ((!open && !cardUp) || r.from === 'phone'))
    showBubble('reply', r.text, 3500);
  else if ((!open && !cardUp) || r.from === 'phone')
    showBubble(
      'reply',
      (r.from === 'phone' ? '📱 ' : '') + r.text,
      (ghostOn()
        ? 2500 + Math.min(3500, r.text.length * 30)
        : (cfg().bubbleSecs || 7) * 1000 + Math.min(8000, r.text.length * 40)) +
        ((r.list || []).length ? 9000 : 0) +
        (KCARD
          ? KCARD.card.type === 'news'
            ? (KCARD.card.items || []).reduce(
                (a, n) => a + Math.max(3200, 1400 + String(n.t || '').length * 75),
                0,
              )
            : 4000
          : 0),
    ); // modo oculto: o balão some logo
  if ((r.list || []).length && !open) setTimeout(moreOpen, 60);
  if (open) renderMain();
  renderPill();
  const follow = !silent && wantsFollowUp(r);
  if (!silent && vs.tts && r.from !== 'phone' && (lastFrom === 'voice' || vs.ttsAlways)) {
    setMood('talk');
    document.body.classList.add('speaking');
    const myTurn = ++replyTurn;
    sayingText = r.text;
    if (open && view === 'home') renderMain();
    // frase pronta: fala ela na hora, sem gastar crédito; o texto completo continua no balão
    const say = vs.premium ? r.say : undefined;
    const speakReply = () =>
      KVoice.speak(say ? say.t : r.text, {
        voiceName: vs.voiceName,
        rate: vs.rate,
        pitch: vs.pitch,
        neural: vs.neural,
        style: vs.style,
        volume: vs.volume,
        premium: !!vs.premium,
        premiumVoice: vs.premiumVoice || '',
        premiumSpeed: vs.premiumSpeed || 1,
        ...(say ? { clip: say.audio } : {}),
      });
    // sem "um instante" tocando, fala na mesma volta (como antes)
    const wait = waitFiller();
    (wait ? wait.then(speakReply) : speakReply()).then(() => {
      document.body.classList.remove('speaking');
      if (mood === 'talk') setMood(r.mood || 'happy', 3000);
      if (myTurn === replyTurn && sayingText) {
        sayingText = '';
        if (open && view === 'home') renderMain();
      }
      if (follow && myTurn === replyTurn && !stoppedTalking) setTimeout(followUp, 350);
      stoppedTalking = false;
    });
  } else if (follow) setTimeout(followUp, 600);
}
// conversa: depois de responder por voz, o Kobi já fica ouvindo a sua resposta (sem precisar chamar de novo)
// abaixa a música enquanto ele te escuta ou fala (o microfone ouve melhor) e volta depois
let speakingNow = false,
  duckSent = false,
  duckSentAt = 0;
// precisa abaixar? ouvindo, falando de verdade, ou pensando no seu pedido de voz (no máximo 25 s)
// "Abaixar" mexe no volume do PC inteiro: abaixar enquanto ele FALA abaixava a própria voz dele (sobe e desce). Nesse modo só abaixa enquanto ouve/pensa.
function duckNeeded() {
  return !!(
    S &&
    S.settings.voice.duck !== false &&
    !SEQ &&
    (KVoice.mode === 'talk' ||
      (KVoice.speaking && S.settings.voice.musicWhileListening !== 'duck') ||
      (busy && lastFrom === 'voice' && Date.now() - busySince < 25000))
  );
}
function updateDuck() {
  const need = duckNeeded() && (duckSent || playing());
  const now = Date.now();
  if (need) {
    if (!duckSent || now - duckSentAt > 1000) {
      if (api.duck) void api.duck(true);
      duckSent = true;
      duckSentAt = now;
    }
  } else if (duckSent) {
    if (api.duck) void api.duck(false);
    duckSent = false;
  }
}
setInterval(updateDuck, 400);
function onVolChanged() {
  /* o processo principal já cuida do volume */
}
// "aumenta/abaixa o volume": o entalho mostra a barrinha andando até o novo volume
let VOLFX: VolFx | null = null,
  volFxT: Timeout | undefined = undefined;
function showVol(v: { from: number; to: number }) {
  VOLFX = {
    from: Math.max(0, Math.min(100, v.from)),
    to: Math.max(0, Math.min(100, v.to)),
  };
  clearTimeout(volFxT);
  renderPill();
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      if (!VOLFX) return;
      VOLFX.go = true;
      const b = qs(pill, '.volfx i');
      if (b) b.style.width = VOLFX.to + '%';
      const n = qs(pill, '.volfx b');
      if (n) countTo(n, VOLFX.from, VOLFX.to);
    }),
  );
  volFxT = setTimeout(() => {
    VOLFX = null;
    renderPill();
  }, 2600);
}
function countTo(el: HTMLElement, a: number, b: number) {
  const t0 = performance.now();
  const step = (t: number) => {
    const k = Math.min(1, (t - t0) / 450);
    el.textContent = String(Math.round(a + (b - a) * k));
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
function volHTML() {
  const v = VOLFX as VolFx;
  const ic = v.to === 0 ? '🔇' : v.to < 35 ? '🔈' : v.to < 70 ? '🔉' : '🔊';
  return `<span class="live volfx"><span class="vi">${ic}</span><span class="vbar"><i style="width:${v.go ? v.to : v.from}%"></i></span><b>${v.go ? v.to : v.from}</b></span>`;
}
const DISMISS =
  /^(ta|tá|t[aá] bom|ok|okay|beleza|blz|valeu|vlw|obrigad[oa]|brigad[oa]|obg|tchau|falou|show|perfeito|entendi|certo|chega|para|pare|parou|cala a boca|silencio|silêncio|deixa|deixa quieto|deixa pra la|deixa pra lá|esquece|nada|nada nao|nada não|so isso|só isso|era so isso|era só isso|tudo certo|de boa|tranquilo|fechou|ok obrigado|beleza obrigado|ta bom obrigado|tá bom obrigado|valeu obrigado)$/;
function isDismiss(t: string) {
  const n = String(t || '')
    .toLowerCase()
    .normalize('NFC')
    .replace(/[.,!?;:…]+/g, ' ')
    .replace(/\b(kobi|jarvis)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!n || n.split(' ').length > 5) return false;
  return (
    DISMISS.test(n) ||
    n
      .split(' ')
      .every((w) =>
        /^(ta|tá|bom|ok|beleza|valeu|obrigad[oa]|brigad[oa]|tchau|show|certo|entendi|fechou|tranquilo|e|é|então|entao|pode|ir|parar|deixa|isso|só|so|tudo|chega|de|boa)$/.test(
          w,
        ),
      )
  );
}
let replyTurn = 0,
  stoppedTalking = false,
  sayingText = '',
  lastSaid = '',
  liveText = '';
function sayingHTML() {
  // a música já começou e a tela tem o player (com volume): o cartão "tocando agora" sai para não espremer o player
  if (MCARD && !sayingText)
    return MCARD.state === 'playing' && view === 'home' && homeCfg().player !== false
      ? ''
      : mcardHTML();
  return sayingText
    ? `<div class="saying"><span class="sk">${bot(34)}</span><div class="st"><b>${esc(kname())}</b><p>${esc(sayingText)}</p></div><button class="stopb2" data-act="stoptalk">⏹ Parar</button></div>`
    : '';
}
function wantsFollowUp(r: Reply) {
  const f = S.settings.voice.followUp || 'always';
  // segurar para falar: ele só ouve enquanto você segura a tecla (nada de ficar ouvindo depois de responder).
  // Só vale quando o pedido veio da tecla: chamou por "Ei, Kobi" ou clicou no microfone = a conversa continua.
  if (holdMode() && lastHold) return false;
  if (f === 'off' || lastFrom !== 'voice' || r.from === 'phone' || busy) return false;
  const asks = /\?\s*[^\w\s]*\s*$/.test(String(r.text || '').trim());
  if (f === 'question') return asks;
  return asks || !playing(); // com música tocando, só continua se ele perguntou algo (para não ouvir a música)
}
async function followUp() {
  if (busy || KVoice.mode === 'talk' || KVoice.speaking) return;
  liveText = '';
  setMood('listen');
  if (!open) showBubble('listen', '');
  else {
    const i = $('ask');
    if (i) i.placeholder = '🎙️ Pode responder…';
  }
  if (open) renderSideOnly();
  await KVoice.talk({ followUp: true });
}

/* ---------- voz ---------- */
KVoice.init({
  getSettings: () => {
    const v = S.settings.voice;
    return {
      name: kname(),
      variants: v.wakeVariants || [],
      dictation: !!v.dictation,
      learnOn: v.learn !== false,
      chime: v.chime,
      micId: v.micId || '',
      sens: v.sens || 'normal',
      noise: v.noise,
      echo: v.echo,
      agc: v.agc,
      stt: v.stt || 'auto',
      perf: !!S.settings.perf,
      bargeIn: v.bargeIn !== false && !holdMode(),
      bargeFull: !!v.bargeFull,
      music: !!playing(),
      voiceprints: v.voiceprints ?? null,
      alt: v.premium && v.jarvisOwned && v.jarvisWake !== false ? ['Jarvis'] : [],
      altHeard: v.jarvisHeard || [],
    };
  },
  onSpeaking: (on) => {
    speakingNow = on;
    if (on) speakStartAt = Date.now();
    document.body.classList.toggle('speaking', on);
    updateDuck();
    if (on && !open && bubble && bubble.kind !== 'reply' && bubble.kind !== 'music' && lastSaid)
      showBubble('reply', lastSaid);
  },
  onBarge: () => {
    stopSeq();
    stoppedTalking = true;
    sayingText = '';
    if (open && view === 'home') renderMain();
    document.body.classList.remove('speaking');
    setMood('listen');
    if (!open) showBubble('listen', '');
  },
  onRefining: (on) => {
    const i = $('ask');
    if (i && on) i.placeholder = '✨ Entendendo…';
  },
  onState: (m) => {
    setAskHint(m);
    updateDuck();
    if (m === 'talk' && !open && !KVoice.speaking && (!bubble || bubble.kind !== 'listen')) {
      setMood('listen');
      showBubble('listen', '');
    }
    renderPill();
    if (open) renderSideOnly();
    const mb = qs(document, '[data-act="mic"]');
    if (mb) mb.classList.toggle('on', m === 'talk' || m === 'loading');
  },
  onWakeEarly: () => {
    setMood('listen');
    if (!open && (!bubble || bubble.kind !== 'listen')) {
      liveText = '';
      showBubble('listen', '');
    }
    shape.classList.remove('flash');
    void shape.offsetWidth;
    shape.classList.add('flash');
    // acendeu por engano (não era "Kobi"): apaga sozinho. Enquanto a pessoa ainda está falando a frase, espera.
    const off = () => {
      if (KVoice.hearing) {
        wakeT = setTimeout(off, 1200);
        return;
      }
      if (KVoice.mode === 'wake' && !busy && bubble && bubble.kind === 'listen' && !liveText) {
        hideBubble();
        setMood('idle');
      }
    };
    clearTimeout(wakeT);
    wakeT = setTimeout(off, 4000);
  },
  // o Whisper conferiu e não era o chamado: apaga na hora
  onWakeMiss: () => {
    clearTimeout(wakeT);
    if (KVoice.mode === 'wake' && !busy && bubble && bubble.kind === 'listen' && !liveText) {
      hideBubble();
      setMood('idle');
    }
  },
  onWake: (withCmd) => {
    lastHold = false;
    setMood('listen');
    if (!withCmd) {
      showBubble('listen', '');
      setAskHint('talk');
    }
  },
  onPartial: (p, cloud, interim) => {
    // com o Whisper: o texto vem dele ao vivo (interim); o rascunho do offline (que erra) não aparece
    if (interim) liveText = p;
    else if (!cloud) liveText = p;
    const show = liveText || 'Fale…';
    if (bubble && bubble.kind === 'listen') {
      const s = qs(bub, '.say');
      if (s) {
        s.textContent = show;
        s.classList.toggle('partial', !liveText);
      }
    }
    const i = $('ask');
    if (i && open) {
      i.value = liveText;
      if (!liveText) i.placeholder = '🎙️ Ouvindo… pode falar';
      renderActs();
    }
  },
  onCommand: (t) => {
    // "tá bom", "obrigado", "valeu", "beleza"… = encerrar: para de falar, some e não responde
    if (isDismiss(t)) {
      liveText = '';
      setAskHint('off');
      stopTalking();
      KVoice.cancel();
      hideBubble();
      setMood('happy', 2000);
      const i = $('ask');
      if (i) i.value = '';
      chat.push({ role: 'user', text: t });
      if (open) renderMain();
      return;
    }
    api.voiceHeard(t);
    setAskHint('off');
    const i = $('ask');
    if (open && i) {
      i.value = t;
      setTimeout(() => {
        if (i.value === t) i.value = '';
        renderActs();
        send(t, 'voice');
      }, 700);
    } else {
      showBubble('heard', t, 30000);
      send(t, 'voice');
    }
    liveText = '';
  },
  onMicSwitch: (was?: string, now?: string) => {
    const nm = (x?: string) =>
      String(x || '')
        .replace(/^(Default|Padrão) - /i, '')
        .replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, '')
        .trim();
    showBubble(
      'reply',
      `🎙️ O microfone "${nm(was) || 'escolhido'}" não está mandando som (desligado ou sem bateria?). Passei a ouvir pelo ${nm(now) || 'microfone padrão'}.`,
      9000,
    );
  },
  onTimeout: (wasFollow) => {
    setMood('idle');
    setAskHint('off');
    if (wasFollow) {
      if (bubble && bubble.kind === 'listen') hideBubble();
      return;
    }
    if (bubble && bubble.kind === 'listen')
      showBubble('reply', 'Não ouvi nada 🤔 Fale mais perto do microfone e tente de novo.', 4000);
    else hideBubble();
  },
  onHeard: (t, matched) => {
    if (matched) api.voiceHeard('[ativado] ' + t);
  },
  onError: (msg) => {
    showBubble('reply', msg, 7000);
    setMood('cry', 4000);
  },
});
function setAskHint(m: string) {
  askHint =
    m === 'loading' ? '⏳ Preparando o ouvido…' : m === 'talk' ? '🎙️ Ouvindo… pode falar' : '';
  const i = $('ask');
  if (i) i.placeholder = askHint || `Escreva ou fale com ${kname()}…`;
  if (bubble && bubble.kind === 'listen' && m === 'loading') {
    const s = qs(bub, '.say');
    if (s) s.textContent = 'Preparando o ouvido…';
  }
}
let askHint = '';
// "segurar para falar" pelo botão 🎙️: aperta e segura, solta e ele responde
const holdMode = () => S.settings.talkMode === 'hold' && S.settings.voice.engine !== 'windows';
let micHoldAt = 0,
  pttDownAt = 0,
  pttStart: Promise<unknown> | null = null;
document.addEventListener(
  'pointerdown',
  (e) => {
    const b =
      (e.target as HTMLInputElement).closest &&
      (e.target as HTMLElement).closest<HTMLElement>('[data-act="mic"]');
    if (!b || !holdMode() || e.button !== 0) return;
    if (KVoice.mode === 'talk' && !KVoice.holding) return;
    micHoldAt = Date.now();
    try {
      b.setPointerCapture(e.pointerId);
    } catch {
      // ignorado como no original
    }
    startTalk(true);
    if (api.holdMouse) api.holdMouse(); // o PC confere quando você solta o botão (mesmo fora do entalho)
  },
  true,
);
document.addEventListener(
  'pointerup',
  () => {
    if (micHoldAt && KVoice.holding) {
      setTimeout(() => KVoice.release(), 120);
    }
  },
  true,
);
let lastHold = false; // o último pedido de voz veio de segurar a tecla?
async function startTalk(hold?: boolean) {
  lastHold = !!hold;
  if (S.settings.voice.engine === 'windows') {
    winVoiceUntil = Date.now() + 30000;
    if (!open) doOpen();
    setTimeout(async () => {
      const i = $('ask');
      if (i) i.focus();
      await api.notchCmd('voice');
    }, 150);
    return;
  }
  if (KVoice.speaking || document.body.classList.contains('speaking') || sayingText) stopTalking();
  liveText = '';
  setMood('listen');
  showBubble('listen', '');
  if (open) renderSideOnly();
  const ok = await KVoice.talk(hold ? { hold: true } : {});
  if (!ok) setMood('idle');
  if (ok && hold) {
    const s = bub && qs(bub, '.say');
    if (s && !s.textContent) s.textContent = 'Fale segurando… solte para eu responder';
  }
}

/* ---------- painel ---------- */
const NAV = [
  ['home', 'Início'],
  ['chat', 'Conversa'],
  ['memory', 'Memória'],
  ['tasks', 'Tarefas'],
  ['reminders', 'Lembretes'],
  ['habits', 'Hábitos'],
  ['timers', 'Timers'],
  ['music', 'Música'],
  ['clip', 'Copiados'],
  ['routines', 'Rotinas'],
  ['pc', 'Meu PC'],
  ['rec', 'Gravar tela'],
  ['imm', 'Modo imersivo'],
];
IC.reminders =
  '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.5a6.5 6.5 0 0 0-6.5 6.5v3.6L3.8 15.3c-.5.7 0 1.7.9 1.7h14.6c.9 0 1.4-1 .9-1.7L18.5 12.6V9A6.5 6.5 0 0 0 12 2.5zM9.5 18.5a2.5 2.5 0 0 0 5 0z"/></svg>';
IC.memory =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="2.6"/><circle cx="5" cy="6" r="2"/><circle cx="19" cy="6" r="2"/><circle cx="5" cy="18" r="2"/><circle cx="19" cy="18" r="2"/><path d="M7 7l3 3.3M17 7l-3 3.3M7 17l3-3.3M17 17l-3-3.3"/></svg>';
IC.clip =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="7" y="4" width="12" height="16" rx="2.5"/><path d="M5 8v11a2 2 0 0 0 2 2h9"/></svg>';
// funções que aparecem no menu do entalho (Configurações → Visual → Entalho → Funções no menu). Início sempre aparece.
// "Música" saiu do menu do entalho: o player já fica no Início e o resto está nas Configurações
function navOn() {
  const off = new Set(cfg().navOff || []);
  return NAV.filter(
    ([k]) => k === 'home' || (k !== 'music' && !off.has(k as string) && (k !== 'rec' || REC.ok)),
  );
}
function renderSideOnly() {
  const hab = (S.habits || []).filter((h) => ((h.log || {})[todayKey()] || 0) >= h.goal).length;
  const counts: Record<string, number | string> = {
    tasks: pending().length,
    habits: `${hab}/${(S.habits || []).length}`,
    timers: (S.timers || []).length || '',
  };
  const st = busy
    ? 'Pensando…'
    : KVoice.mode === 'talk'
      ? 'Ouvindo…'
      : KVoice.wakeOn
        ? `Diga "Ei, ${kname()}"`
        : 'Pronto';
  const xp = (S.pet && S.pet.xp) || 0;
  let lvl = 1,
    need = 50,
    acc = 0;
  while (xp >= acc + need) {
    acc += need;
    lvl++;
    need = Math.round(need * 1.35);
  }
  side.innerHTML =
    `<div class="me"><span data-kobi="54">${bot(54)}</span><div><b>${esc(kname())}</b><span><i class="dot ${stateDot()}"></i>${esc(st)}</span><div class="lv" title="${xp} XP"><em>Nv ${lvl}</em><i><b style="width:${Math.round(((xp - acc) / need) * 100)}%"></b></i></div></div></div>` +
    navOn()
      .map(
        ([k, l]) =>
          `<button class="nav${view === k ? ' on' : ''}" data-view="${k}">${IC[k as string]}${l}${counts[k as string] ? `<span class="c">${counts[k as string]}</span>` : ''}</button>`,
      )
      .join('') +
    `<button class="nav gear" data-act="panel">${IC.gear}Configurações</button>`;
  paintUpdBtn(side);
  let gb: HTMLElement = $('ghostbtn');
  if (!gb) {
    gb = document.createElement('button');
    gb.id = 'ghostbtn';
    gb.dataset['act'] = 'ghost';
    (side.parentElement as HTMLElement).appendChild(gb);
  }
  gb.className = 'ghostbtn' + (cfg().ghost ? ' on' : '');
  gb.innerHTML =
    IC.eye +
    `<span class="tip"><b>Entalho invisível ${cfg().ghost ? '(ligado)' : '(desligado)'}</b><br>Quando parado, o ${esc(kname())} some e não atrapalha as abas do navegador. Para chamar, encoste o mouse bem no topo da tela. Ele aparece normal quando fala, ouve ou tem timer.<br><br>Clique para ${cfg().ghost ? 'desligar' : 'ligar'}.</span>`;
  paintBell();
  look();
}
function convoHTML() {
  const L = chat.slice(-8);
  if (!L.length)
    return `<div class="hint">Oi! Eu sou o ${esc(kname())} 👋<br>Fale "Ei, ${esc(kname())}" ou toque no microfone.<br><span style="opacity:.7">Ex.: "toca uma música", "timer de 10 min", "como está meu PC?"</span>${noCloudVoice ? `<br><br><span style="color:var(--acc);font-weight:700">💡 Quer que eu entenda melhor sua voz e responda mais rápido?</span><br><span style="opacity:.8">Conecte a Groq grátis em Configurações → Cérebro (1 minuto).</span>` : ''}</div>`;
  return (
    L.map((m) => `<div class="m ${m.role === 'user' ? 'u' : 'k'}">${esc(m.text)}</div>`).join('') +
    (busy ? '<div class="m k dots"><i></i><i></i><i></i></div>' : '')
  );
}
let VOL = -1,
  VOLSRC = '',
  VOLNAME = 'Spotify',
  volDrag = false,
  volT: Timeout | undefined = undefined;
function volIcon(v: number) {
  return v <= 0 ? '🔇' : v < 35 ? '🔈' : v < 70 ? '🔉' : '🔊';
}
function volRow() {
  if (VOL < 0) {
    void refreshVol();
    return '<div class="vrow"><span class="vi">🔉</span><input type="range" class="vol" min="0" max="100" value="50" style="--p:50%"><span class="vp">…</span></div>';
  }
  return `<div class="vrow"><span class="vi">${volIcon(VOL)}</span><input type="range" class="vol" min="0" max="100" value="${VOL}" style="--p:${VOL}%" title="Volume do PC"><span class="vp">${VOL}%</span></div>`;
}
async function refreshVol() {
  const mv = (await api.musicVol()) as { v: number; src?: string; name?: string };
  VOLSRC = mv.src || '';
  VOLNAME = mv.name || VOLNAME;
  const v = mv.v;
  if (v < 0 && VOLSRC === 'nenhum' && open && view === 'home') {
    const mp = document.querySelector('.mcolw .vrow:not(.off)');
    if (mp) {
      const w = document.querySelector('.mcolw');
      const h = miniPlayer();
      if (w && h) w.outerHTML = h;
    }
  }
  if (v >= 0 && !volDrag) {
    VOL = v;
    document.querySelectorAll<HTMLElement>('.vrow').forEach((r) => {
      const i = r.querySelector<HTMLInputElement>('.vol');
      const vp = r.querySelector('.vp');
      const vi = r.querySelector('.vi');
      if (i) {
        i.value = String(v);
        i.style.setProperty('--p', v + '%');
      }
      if (vp) vp.textContent = v + '%';
      if (vi) vi.textContent = volIcon(v);
    });
  }
}
document.addEventListener('input', (e) => {
  if (!(e.target as HTMLInputElement).classList.contains('vol')) return;
  const v = Number((e.target as HTMLInputElement).value);
  VOL = v;
  volDrag = true;
  (e.target as HTMLInputElement).style.setProperty('--p', v + '%');
  const r = (e.target as HTMLElement).closest('.vrow') as HTMLElement;
  qs(r, '.vp').textContent = v + '%';
  qs(r, '.vi').textContent = volIcon(v);
  clearTimeout(volT);
  volT = setTimeout(() => api.musicVol(v), 160);
});
document.addEventListener('change', (e) => {
  if ((e.target as HTMLInputElement).classList.contains('vol')) {
    clearTimeout(volT);
    api.musicVol(Number((e.target as HTMLInputElement).value));
    setTimeout(() => {
      volDrag = false;
    }, 300);
  }
});
document.addEventListener('pointerup', () => {
  if (volDrag)
    setTimeout(() => {
      volDrag = false;
    }, 300);
});
document.addEventListener(
  'wheel',
  (e) => {
    const r =
      (e.target as HTMLInputElement).closest &&
      (e.target as HTMLElement).closest<HTMLElement>('.vrow');
    if (!r || VOL < 0) return;
    e.preventDefault();
    const v = Math.max(0, Math.min(100, VOL + (e.deltaY < 0 ? 4 : -4)));
    VOL = v;
    clearTimeout(volT);
    volT = setTimeout(() => api.musicVol(v).then(refreshVol), 160);
  },
  { passive: false },
);
// card da música no Início: aparece SEMPRE (mesmo sem nada tocando), com o volume da música e, embaixo, o volume do PC
function miniPlayer() {
  const m = M && M.ok && M.title ? M : null;
  const art =
    m && m.art ? `<img class="art" src="${esc(m.art)}">` : '<div class="art">🎵</div>';
  const info = m
    ? `<div class="tt">${esc(m.title)}</div><div class="ar">${esc(m.artist)}</div>`
    : '<div class="tt">Nada tocando</div><div class="ar">Toque ▶ ou diga "toca uma música"</div>';
  let musVol: string;
  if (VOLSRC === 'nenhum' || VOL < 0) {
    if (VOL < 0 && VOLSRC !== 'nenhum') void refreshVol();
    musVol = `<div class="vlabel">Volume do ${esc(VOLNAME)}</div><div class="vrow off" title="Toque uma música para ajustar"><span class="vi">🔈</span><input type="range" class="vol" min="0" max="100" value="0" disabled style="--p:0%"><span class="vp">—</span></div>`;
  } else {
    musVol = `<div class="vlabel">Volume do ${esc(VOLNAME)}</div>${volRow()}`;
  }
  return `<div class="mcolw"><div class="mini${m ? '' : ' idle'}"><div style="display:flex;gap:10px;align-items:center;min-width:0">${art}<div style="min-width:0">${info}</div></div>
    ${m && m.dur ? `<div class="mbar"><i data-mp style="width:${(mpos() / m.dur) * 100}%"></i></div>` : ''}
    <div class="mctl"><button data-mus="voldown" title="Volume −">${IC.vdown}</button><button data-mus="prev">${IC.prev}</button><button class="pp" data-mus="${m ? 'toggle' : 'open'}" title="${m ? '' : 'Abrir o player de música'}">${m && m.status === 4 ? IC.pause : IC.play}</button><button data-mus="next">${IC.next}</button><button data-mus="volup" title="Volume +">${IC.vup}</button></div>
    ${musVol}</div>${sysVolCard()}</div>`;
}
// cartão "Volume do computador" (embaixo do player): o volume geral do Windows/Mac, separado do volume da música
let SYSVOL = -1,
  sysDrag = false,
  sysT: Timeout | undefined = undefined;
// confere o volume da música de tempos em tempos (a música começou/parou, trocou de app): o card acompanha
setInterval(async () => {
  if (!document.querySelector('.mcolw')) return;
  const was = VOLSRC + '|' + VOLNAME + '|' + (VOL >= 0);
  try {
    const mv = (await api.musicVol()) as { v: number; src?: string; name?: string };
    VOLSRC = mv.src || '';
    VOLNAME = mv.name || 'Spotify';
    if (!volDrag) VOL = mv.v >= 0 ? mv.v : -1;
  } catch {
    return;
  }
  if (was !== VOLSRC + '|' + VOLNAME + '|' + (VOL >= 0) && open && view === 'home') {
    const mp = document.querySelector('.mcolw');
    const h = miniPlayer();
    if (mp && h) mp.outerHTML = h;
  } else if (VOL >= 0 && !volDrag)
    document.querySelectorAll<HTMLElement>('.mcolw .vrow:not(.off)').forEach((r) => {
      const i = r.querySelector<HTMLInputElement>('.vol');
      const vp = r.querySelector('.vp');
      const vi = r.querySelector('.vi');
      if (i) {
        i.value = String(VOL);
        i.style.setProperty('--p', VOL + '%');
      }
      if (vp) vp.textContent = VOL + '%';
      if (vi) vi.textContent = volIcon(VOL);
    });
}, 4000);
function sysVolCard() {
  if (SYSVOL < 0) void refreshSysVol();
  const v = SYSVOL < 0 ? 50 : SYSVOL;
  return `<div class="svcard"><span class="svic" data-sysvol="${v > 0 ? -100 : 30}" title="${v > 0 ? 'Mutar' : 'Voltar o som'}">${volIcon(v)}</span>
    <div class="svmid"><div class="svtop"><b title="Volume do computador (tudo o que toca no PC)">Volume do PC</b><span class="svp">${SYSVOL < 0 ? '…' : v + '%'}</span></div><input type="range" class="sysvol" min="0" max="100" value="${v}" style="--p:${v}%" title="Volume do computador"></div></div>`;
}
function paintSysVol(v: number) {
  document.querySelectorAll<HTMLElement>('.svcard').forEach((c) => {
    const i = c.querySelector<HTMLInputElement>('.sysvol');
    const svp = c.querySelector('.svp');
    const svic = c.querySelector('.svic');
    if (i) {
      if (!sysDrag) i.value = String(v);
      i.style.setProperty('--p', v + '%');
    }
    if (svp) svp.textContent = v + '%';
    if (svic) svic.textContent = volIcon(v);
  });
}
async function refreshSysVol() {
  const v = (await api.volGet().catch(() => -1)) as number;
  if (v >= 0 && !sysDrag) {
    SYSVOL = Math.round(v);
    paintSysVol(SYSVOL);
  }
}
document.addEventListener('input', (e) => {
  const t = e.target as HTMLInputElement | null;
  if (!t || !t.classList.contains('sysvol')) return;
  const v = Number(t.value);
  SYSVOL = v;
  sysDrag = true;
  paintSysVol(v);
  clearTimeout(sysT);
  sysT = setTimeout(() => api.volSet(v), 120);
});
document.addEventListener('change', (e) => {
  const t = e.target as HTMLInputElement | null;
  if (!t || !t.classList.contains('sysvol')) return;
  clearTimeout(sysT);
  void api.volSet(Number(t.value));
  setTimeout(() => {
    sysDrag = false;
  }, 300);
});
document.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest?.<HTMLElement>('[data-sysvol]');
  if (!b) return;
  const v = Math.max(
    0,
    Math.min(100, (SYSVOL < 0 ? 50 : SYSVOL) + Number(b.dataset['sysvol'])),
  );
  SYSVOL = v;
  paintSysVol(v);
  void api.volSet(v);
});
document.addEventListener(
  'wheel',
  (e) => {
    const c =
      (e.target as HTMLElement).closest && (e.target as HTMLElement).closest('.svcard');
    if (!c || SYSVOL < 0) return;
    e.preventDefault();
    const v = Math.max(0, Math.min(100, SYSVOL + (e.deltaY < 0 ? 4 : -4)));
    SYSVOL = v;
    paintSysVol(v);
    clearTimeout(sysT);
    sysT = setTimeout(() => api.volSet(v), 120);
  },
  { passive: false },
);
setInterval(() => {
  if (document.querySelector('.svcard')) void refreshSysVol();
}, 4000); // mudou o volume pelo teclado: o cartão acompanha
(function sysVolCss() {
  const s = document.createElement('style');
  s.textContent = `
.mcolw{display:flex;flex-direction:column;gap:8px;min-width:0;min-height:0}.mcolw>.mini{flex:1 1 auto;min-height:0}.mid.solo .mcolw{max-width:360px}
.vrow.off{opacity:.45}.vrow.off .vol{cursor:not-allowed}.mini.idle .tt{color:rgba(255,255,255,.8)}.mini.idle .art{opacity:.75}
.vlabel{font-size:10px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:rgba(255,255,255,.42);margin:4px 0 -6px 2px}
.svcard{flex:none;display:flex;align-items:center;gap:11px;padding:10px 13px;border-radius:16px;background:linear-gradient(160deg,rgba(255,255,255,.075),rgba(255,255,255,.025));border:1px solid rgba(255,255,255,.09);box-shadow:inset 0 1px 0 rgba(255,255,255,.05)}
.svcard .svic{width:32px;height:32px;flex:none;border-radius:10px;display:grid;place-items:center;font-size:15px;cursor:pointer;background:color-mix(in srgb,var(--acc) 15%,transparent);border:1px solid color-mix(in srgb,var(--acc) 30%,transparent);transition:transform .12s}.svcard .svic:hover{transform:scale(1.08)}
.svmid{flex:1;min-width:0;display:flex;flex-direction:column;gap:7px}
.svtop{display:flex;align-items:baseline;gap:8px}.svtop b{font-size:12px;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.svtop .svp{margin-left:auto;font-size:12.5px;font-weight:800;color:var(--acc);font-variant-numeric:tabular-nums}
.sysvol{-webkit-appearance:none;appearance:none;flex:none;width:100%;height:6px;border-radius:99px;outline:none;cursor:pointer;margin:0;background:linear-gradient(90deg,var(--acc) var(--p,50%),rgba(255,255,255,.12) var(--p,50%))}
.sysvol::-webkit-slider-thumb{-webkit-appearance:none;width:16px;height:16px;border-radius:50%;background:#fff;box-shadow:0 1px 5px rgba(0,0,0,.5);transition:transform .12s}.sysvol:hover::-webkit-slider-thumb{transform:scale(1.2)}`;
  document.head.appendChild(s);
})();
// tela inicial personalizável (Configurações → Entalho → Tela inicial)
function homeCfg() {
  const h = defaultHomeCfg(cfg().home);
  // quem já tinha montado a tela inicial: os lembretes entram no lugar do nível (ou do último cartão), uma vez só
  if (
    cfg().home &&
    !(cfg().home as NonNullable<ReturnType<typeof cfg>['home']>).remAdded &&
    Array.isArray(h.cards) &&
    !h.cards.includes('reminders')
  ) {
    const cards = h.cards.slice();
    const i = cards.indexOf('xp');
    if (i >= 0) cards[i] = 'reminders';
    else if (cards.length >= 4) cards[cards.length - 1] = 'reminders';
    else cards.push('reminders');
    h.cards = cards;
    api.action('settings', {
      notchCfg: { home: { ...cfg().home, cards, remAdded: true } },
    });
  }
  return h;
}
let sysHome: Sys | null = null,
  sysHomeAt = 0;
function cardHTML(id: string) {
  const wa = water(),
    n = nextAlert(),
    tm = (S.timers || []).filter((t) => !t.done).length;
  const hab = S.habits || [];
  const habDone = hab.filter((h) => ((h.log || {})[todayKey()] || 0) >= h.goal).length;
  const xp = (S.pet && S.pet.xp) || 0;
  let lvl = 1,
    need = 50,
    acc = 0;
  while (xp >= acc + need) {
    acc += need;
    lvl++;
    need = Math.round(need * 1.35);
  }
  if (id === 'cpu' && Date.now() - sysHomeAt > 8000) {
    sysHomeAt = Date.now();
    api.notchCmd('sys').then((x) => {
      sysHome = x;
      if (open && view === 'home') {
        const el = qs(main, '[data-card="cpu"] b');
        if (el && x) el.textContent = Math.round(x.cpu * 100) + '%';
      }
    });
  }
  const rem = (S.reminders || [])
    .filter((r) => !r.done && +new Date(r.when) > +new Date())
    .sort((a, b) => +new Date(a.when) - +new Date(b.when));
  const C = {
    reminders: [
      'data-view="reminders"',
      '#FF5A6E',
      rem.length ? hm(new Date((rem[0] as Reminder).when)) : '0',
      rem.length
        ? esc((rem[0] as Reminder).text) + (rem.length > 1 ? ` · +${rem.length - 1}` : '')
        : 'lembretes',
    ],
    water: [
      'data-act="water"',
      '#4DA3FF',
      wa ? `${wa.n}/${wa.h.goal}` : '—',
      wa ? 'água · toque +1' : 'hábitos',
    ],
    tasks: ['data-view="tasks"', '#8B5CF6', pending().length, 'tarefas'],
    alert: [
      'data-view="timers"',
      'var(--acc)',
      n ? hm(new Date(n.t)) : '—',
      n ? 'próximo aviso' : 'sem avisos',
    ],
    timers: ['data-view="timers"', '#FF9F0A', tm, 'timers'],
    clock: [
      '',
      '#5AD8FF',
      hm(new Date()),
      new Date().toLocaleDateString('pt-BR', {
        weekday: 'short',
        day: '2-digit',
        month: 'short',
      }),
    ],
    habits: ['data-view="habits"', '#FF6B3D', `${habDone}/${hab.length}`, 'hábitos feitos'],
    cpu: [
      'data-view="pc"',
      '#30D158',
      sysHome ? Math.round(sysHome.cpu * 100) + '%' : '…',
      sysHome ? `CPU · RAM ${Math.round(sysHome.mem * 100)}%` : 'uso do PC',
    ],
    xp: ['', '#FFD25A', 'Nv ' + lvl, `${xp - acc}/${need} XP`],
    music: [
      'data-view="music"',
      '#1ED760',
      M && M.ok && M.title ? (M.status === 4 ? '▶' : '❚❚') : '—',
      M && M.ok && M.title ? esc(M.title) : 'nada tocando',
    ],
    memory: ['', '#B78CFF', (S.memories || []).length, 'memórias'],
    chat: ['data-view="chat"', '#FF7AC8', chat.length, 'mensagens'],
  }[id];
  if (!C) return '';
  return `<button class="cd" data-card="${id}" ${C[0]}><i style="background:${C[1]}"></i><b>${C[2]}</b><span>${C[3]}</span></button>`;
}
/* ---------- layouts do Início (escolha em Configurações → Entalho) ---------- */
const layout = () => cfg().layout || 'classic';
function askBar(ph?: string) {
  if (IA.voice)
    ph = `Mensagem para o ${((IA.list || []).find((x) => x.id === IA.voice) || { name: 'IA' }).name || 'IA'}…`;
  return `<div class="ask"><input id="ask" data-key="ask" placeholder="${esc(IA.voice ? ph : askHint || ph || `Escreva ou fale com ${kname()}…`)}" autocomplete="off">
      <button class="rbtn" data-act="send" title="Enviar">${IC.send}</button>
      <button class="rbtn ear${KVoice.wakeOn ? ' on' : ''}" data-act="ear" title="Sempre ouvindo (Ei, ${esc(kname())})">${IC.ear}</button>
      <button class="rbtn mic${KVoice.mode === 'talk' ? ' on' : ''}" data-act="mic" title="Falar">${IC.mic}</button></div>`;
}
function lastKobi() {
  const m = [...chat].reverse().find((x) => x.role === 'kobi');
  return m ? m.text : `Oi! Eu sou o ${kname()} 👋 Toque no microfone ou diga "Ei, ${kname()}".`;
}
function tileInfo() {
  const n = nextAlert(),
    tm = (S.timers || []).find((t) => !t.done),
    p = pending();
  return {
    alert: `<button class="t2" data-view="reminders"><small>Próximo aviso</small><b>${n ? hm(new Date(n.t)) : '—'}</b><span>${n ? esc(n.name || '') : 'nenhum'}</span></button>`,
    timer: `<button class="t2" data-view="timers"><small>Timer</small><b class="g">${tm ? `<span data-tid="${tm.id}">${fmt(timerLeft(tm))}</span>` : '—'}</b><span>${tm ? esc(tm.name) : 'nenhum'}</span></button>`,
    tasks: `<button class="t2" data-view="tasks"><small>Tarefas</small><b>${p.length}</b><span>pendentes</span></button>`,
    water: (() => {
      const wa = water();
      return `<button class="t2" data-act="water"><small>Água</small><b>${wa ? wa.n + '/' + wa.h.goal : '—'}</b><span>toque +1</span></button>`;
    })(),
  };
}
function bigMusic() {
  if (!M || !M.ok || !M.title)
    return `<button class="t2 bm empty" data-mus="open"><small>Música</small><b>♪</b><span>Nada tocando</span></button>`;
  const art = M.art ? `<img class="bart" src="${esc(M.art)}">` : '<div class="bart">🎵</div>';
  return `<div class="t2 bm">${art}<div class="bmt"><b>${esc(M.title)}</b><span>${esc(M.artist)}</span></div>
    ${M.dur ? `<div class="mbar"><i data-mp style="width:${(mpos() / M.dur) * 100}%"></i></div>` : ''}
    <div class="mctl"><button data-mus="prev">${IC.prev}</button><button class="pp" data-mus="toggle">${M.status === 4 ? IC.pause : IC.play}</button><button data-mus="next">${IC.next}</button></div>${volRow()}</div>`;
}
function vHomeBento() {
  const T = tileInfo();
  return `<div class="bhead"><span data-kobi="30">${bot(30)}</span><b>Olá${S.settings.userName ? ', ' + esc(S.settings.userName) : ''}!</b>${askBar('Escreva ou fale…')}</div>
    ${sayingHTML()}<div class="acts" id="acts" style="display:none"></div>
    <div class="bento">${bigMusic()}${T.alert}${T.timer}${T.tasks}<button class="t2 said" data-view="chat"><small>${esc(kname())} disse</small><span>${esc(lastKobi())}</span></button></div>`;
}
function vHomeFocus() {
  const T = tileInfo();
  return `<div class="focus"><div class="fmain"><span data-kobi="64" class="fk">${bot(64)}</span>
      <div class="fsay" data-view="chat">${esc(lastKobi())}</div>
      <div class="acts" id="acts"></div>${sayingHTML()}
      ${askBar()}</div>
    <div class="fside">${bigMusic()}${T.alert}${T.timer}</div></div>`;
}
function vHomeStrip() {
  const T = tileInfo();
  return `${sayingHTML()}<div class="strip">${bigMusic()}${T.timer}${T.alert}${T.tasks}</div>
    <div class="acts" id="acts" style="display:none"></div>${askBar()}`;
}
function vHomeMinimal() {
  return `<div class="mini2"><span data-kobi="44">${bot(44)}</span><div class="fsay" data-view="chat">${esc(lastKobi())}</div></div>
    ${askBar()}${sayingHTML()}<div class="acts" id="acts"></div>
    <div style="margin-top:10px">${M && M.ok && M.title ? bigMusic() : ''}</div>`;
}
/* layouts novos (4.9.17): Painel, Atalhos, Música em destaque, Relógio */
const hello = () => `Olá${S.settings.userName ? ', ' + esc(S.settings.userName) : ''}!`;
function vHomeDash() {
  const h = homeCfg();
  const cards = (h.cards || []).slice(0, 6);
  return `${h.greet !== false && !IA.voice ? `<div class="dhead"><h1>${hello()}</h1><span class="dclock" data-clock>${hm(new Date())}</span></div>` : ''}
    <div class="dash" style="--n:${cards.length > 4 ? 3 : Math.max(1, Math.min(cards.length, 2))}">${cards.map(cardHTML).join('') || '<div class="empty">Escolha os cartões em Configurações → Visual → Entalho.</div>'}</div>
    ${sayingHTML()}<div class="acts" id="acts"${sayingText || MCARD ? ' style="display:none"' : ''}></div>${askBar()}`;
}
const APP_TILE: Record<string, string> = {
  chat: '#FF7AC8',
  memory: '#B78CFF',
  tasks: '#8B5CF6',
  reminders: '#FF5A6E',
  habits: '#FF6B3D',
  timers: '#FF9F0A',
  music: '#1ED760',
  clip: '#5AD8FF',
  routines: '#FFD25A',
  pc: '#30D158',
  rec: '#FF3B30',
  imm: '#7A8CFF',
};
function vHomeApps() {
  const L = navOn().filter(([k]) => k !== 'home');
  return `${homeCfg().greet !== false && !IA.voice ? `<div class="dhead"><h1>${hello()}</h1><span class="dclock" data-clock>${hm(new Date())}</span></div>` : ''}
    <div class="apps">${L.map(([k, l]) => `<button class="app" data-view="${k}" style="--c:${APP_TILE[k as string] || 'var(--acc)'}"><i>${IC[k as string] || ''}</i><span>${l}</span></button>`).join('')}</div>
    ${sayingHTML()}<div class="acts" id="acts" style="display:none"></div>${askBar()}`;
}
function vHomeMusicx() {
  const h = homeCfg();
  const cards = (h.cards || []).slice(0, 3);
  const mus = M && M.ok && M.title ? M : null;
  const art = mus && mus.art ? `<img class="xart" src="${esc(mus.art)}">` : '<div class="xart">🎵</div>';
  const player = mus
    ? `<div class="xmus">${art}<div class="xinfo"><small>TOCANDO AGORA</small><b>${esc(mus.title)}</b><span>${esc(mus.artist)}</span>
      ${mus.dur ? `<div class="mbar"><i data-mp style="width:${(mpos() / mus.dur) * 100}%"></i></div>` : ''}
      <div class="mctl"><button data-mus="prev">${IC.prev}</button><button class="pp" data-mus="toggle">${mus.status === 4 ? IC.pause : IC.play}</button><button data-mus="next">${IC.next}</button></div>${volRow()}</div></div>`
    : `<button class="xmus off" data-mus="open">${art}<div class="xinfo"><small>MÚSICA</small><b>Nada tocando</b><span>Diga "Ei, ${esc(kname())}, toca uma música"</span></div></button>`;
  return `${player}${sayingHTML()}<div class="acts" id="acts" style="display:none"></div>${askBar()}
    ${cards.length ? `<div class="cards" style="--n:${cards.length}">${cards.map(cardHTML).join('')}</div>` : ''}`;
}
function vHomeClock() {
  const T = tileInfo();
  const d = new Date();
  return `<div class="bigclock"><b data-clock>${hm(d)}</b><span data-clockd>${d.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' })}</span><em>${hello()}</em></div>
    <div class="ctiles">${T.alert}${T.timer}${T.tasks}</div>
    ${sayingHTML()}<div class="acts" id="acts" style="display:none"></div>${askBar()}`;
}
setInterval(() => {
  if (!open || view !== 'home') return;
  const d = new Date();
  document.querySelectorAll('[data-clock]').forEach((el) => {
    const t = hm(d);
    if (el.textContent !== t) el.textContent = t;
  });
}, 5000);
function vHome() {
  const L = layout();
  if (L === 'dash') return iaBar() + vHomeDash();
  if (L === 'apps') return iaBar() + vHomeApps();
  if (L === 'musicx') return iaBar() + vHomeMusicx();
  if (L === 'clock') return iaBar() + vHomeClock();
  if (L === 'bento') return iaBar() + vHomeBento();
  if (L === 'focus') return iaBar() + vHomeFocus();
  if (L === 'strip') return iaBar() + vHomeStrip();
  if (L === 'minimal') return iaBar() + vHomeMinimal();
  const h = homeCfg();
  const mp = h.player ? miniPlayer() : '';
  const cards = (h.cards || []).slice(0, 4);
  const mid =
    h.convo || mp
      ? `<div class="mid${mp && h.convo ? '' : mp ? ' solo' : ' nomus'}">${h.convo ? `<div class="convo" id="convo" data-view="chat" title="Abrir a conversa">${convoHTML()}<button class="cexp" data-view="chat" title="Abrir conversa">⤢</button></div>` : ''}${mp}</div>`
      : '<div style="flex:1"></div>';
  return `${iaBar()}${h.greet && !IA.voice ? `<h1>Olá${S.settings.userName ? ', ' + esc(S.settings.userName) : ''}!</h1><div class="sub">Escreva, fale ou diga "Ei, ${esc(kname())}"</div>` : ''}
    ${mid}
    ${sayingHTML()}<div class="acts" id="acts"${sayingText || MCARD ? ' style="display:none"' : ''}></div>
    ${askBar()}
    ${cards.length ? `<div class="cards" style="--n:${cards.length}">${cards.map(cardHTML).join('')}</div>` : ''}`;
}
function vTasks() {
  const L = pending()
    .sort((a, b) => (a.due ? +new Date(a.due) : Infinity) - (b.due ? +new Date(b.due) : Infinity))
    .slice(0, 12);
  const ev = (S.events || [])
    .filter((e) => +new Date(e.start) >= +new Date(new Date().setHours(0, 0, 0, 0)))
    .slice(0, 4);
  return `<h1>Tarefas</h1><div class="sub">${L.length ? 'Toque no círculo para concluir' : 'Tudo em dia!'}</div>
    <div class="minif"><input id="tnew" data-key="tnew" placeholder="Nova tarefa e Enter"><button class="btn" data-act="tasksapp">Abrir app ↗</button></div>
    <div class="scroll">${L.map((t) => `<div class="row"><button class="ck" data-done="${t.id}"></button><div class="t">${t.priority ? '<span style="color:#FF453A">' + '!'.repeat(t.priority) + '</span> ' : ''}${esc(t.text)}${t.due ? `<small>${new Date(t.due).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit' })}${t.dueTime ? ' · ' + hm(new Date(t.due)) : ''}</small>` : ''}</div></div>`).join('') || '<div class="empty">Nenhuma tarefa pendente 🎉</div>'}
    ${ev.length ? '<div class="sub" style="margin-top:8px">Google Agenda</div>' + ev.map((e) => `<div class="row"><span>📅</span><div class="t">${esc(e.title)}<small>${new Date(e.start).toLocaleString('pt-BR', { weekday: 'short', day: '2-digit', ...(e.allDay ? {} : { hour: '2-digit', minute: '2-digit' }) })}</small></div></div>`).join('') : ''}</div>`;
}
function vHabits() {
  const k = todayKey();
  return `<h1>Hábitos</h1><div class="sub">Pequenas vitórias de hoje</div>
    <div class="scroll">${(S.habits || [])
      .map((h) => {
        const n = (h.log || {})[k] || 0;
        return `<div class="row"><span style="font-size:22px">${esc(h.icon)}</span><div class="t">${esc(h.name)} <small>${n}/${h.goal} ${esc(h.unit || '')}${n >= h.goal ? ' · ✅' : ''}</small><div class="bar"><i style="width:${Math.min(100, (n / h.goal) * 100)}%"></i></div></div><button class="rb" data-hab="${h.id}" data-d="-1">−</button><button class="rb" data-hab="${h.id}" data-d="1" style="background:color-mix(in srgb, var(--acc) 22%, transparent);color:var(--acc)">+</button></div>`;
      })
      .join('')}
    <button class="btn" data-act="habadd" style="margin-top:4px">+ Novo hábito</button></div>`;
}
// barrinha do timer: arrasta para o lado, mostra o tempo, soltou = começa (mais precisão nos tempos curtos)
function slideMin(p: number) {
  p = Math.max(0, Math.min(1, p));
  const m = 1 + 179 * Math.pow(p, 1.8);
  return m < 20 ? Math.round(m) : m < 60 ? Math.round(m / 5) * 5 : Math.round(m / 15) * 15;
}
const fmtMin = (m: number) =>
  m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + (m % 60) + ' min' : '');
let tsd: { el: HTMLElement; r: DOMRect; m: number } | null = null;
document.addEventListener('pointerdown', (e) => {
  const el = (e.target as HTMLElement).closest && (e.target as HTMLElement).closest<HTMLElement>('#tslide');
  if (!el || e.button !== 0) return;
  e.preventDefault();
  try {
    el.setPointerCapture(e.pointerId);
  } catch {
    // captura opcional de ponteiro
  }
  tsd = { el, r: el.getBoundingClientRect(), m: 0 };
  el.classList.add('on');
  tsMove(e);
});
function tsMove(e: PointerEvent) {
  if (!tsd) return;
  const p = (e.clientX - tsd.r.left) / tsd.r.width;
  tsd.m = slideMin(p);
  const f = tsd.el.querySelector<HTMLElement>('.tsf');
  if (f) f.style.width = Math.max(0, Math.min(1, p)) * 100 + '%';
  const l = tsd.el.querySelector<HTMLElement>('.tsl');
  if (l) l.textContent = '⏱ ' + fmtMin(tsd.m) + ' · solte para começar';
}
document.addEventListener('pointermove', tsMove);
document.addEventListener('pointerup', () => {
  if (!tsd) return;
  const { el, m } = tsd;
  tsd = null;
  el.classList.remove('on');
  if (m >= 1) {
    const n = ($('tname') || { value: '' }).value || '';
    api.action('timer.add', { name: n || fmtMin(m), minutes: m });
    setMood('success', 2000);
  }
});
function vTimers() {
  const T = S.timers || [];
  return `<h1>Timers</h1><div class="sub">O timer ativo aparece ao lado do ${esc(kname())}</div>
    <div class="minif"><input id="tname" data-key="tname" placeholder="Nome (ex.: Pizza no forno)"><input id="tmin" data-key="tmin" type="number" min="1" placeholder="min" style="max-width:80px"><button class="btn pri" data-act="tadd">Iniciar</button></div>
    <div class="chips">${[1, 5, 10, 15, 25, 45, 60].map((m) => `<button class="chip" data-tquick="${m}">${m} min</button>`).join('')}<button class="chip" data-act="sw">⏱ Cronômetro</button></div>
    <div class="tslide" id="tslide" title="Arraste para escolher o tempo; solte para começar"><i class="tsf"></i><span class="tsl">⟷ Arraste para escolher o tempo</span><span class="tst">1 min</span><span class="tst r">3 h</span></div>
    <div class="scroll">${T.map((t) => `<div class="row"><div class="t">${esc(t.name)}<small>${t.type === 'stopwatch' ? 'Cronômetro' : t.done ? 'Terminou!' : t.paused ? 'Pausado' : 'Termina às ' + hm(new Date(t.endAt))}</small></div><span class="tm" data-tid="${t.id}">${fmt(timerLeft(t))}</span>${t.done ? '' : `<button class="rb" data-tt="${t.id}">${t.paused ? '▶' : '❚❚'}</button>`}<button class="rb" data-tx="${t.id}">✕</button></div>`).join('') || '<div class="empty">Nenhum timer. Escolha um tempo acima.</div>'}</div>`;
}
function vMusic() {
  if (!M || !M.ok || !M.title)
    return `<h1>Música</h1><div class="sub">Nada tocando agora</div><button class="btn pri" data-mus="open">Abrir Spotify</button>`;
  const art = M.art ? `<img class="art" src="${esc(M.art)}">` : '<div class="art">🎵</div>';
  return `<h1>Música</h1><div class="sub">${/spotify/i.test(M.app || '') ? 'Spotify' : 'Tocando agora'}</div>
    <div class="bigmus">${art}<div style="min-width:0;flex:1"><div style="font-size:19px;font-weight:800">${esc(M.title)}</div><div style="color:var(--dim);margin-bottom:12px">${esc(M.artist)}</div>
    ${M.dur ? `<div class="mbar" style="margin-bottom:12px"><i data-mp style="width:${(mpos() / M.dur) * 100}%"></i></div>` : ''}
    <div class="mctl" style="justify-content:flex-start;gap:10px"><button data-mus="voldown">${IC.vdown}</button><button data-mus="prev">${IC.prev}</button><button class="pp" data-mus="toggle">${M.status === 4 ? IC.pause : IC.play}</button><button data-mus="next">${IC.next}</button><button data-mus="volup">${IC.vup}</button><button data-mus="queue" title="Fila">☰</button></div>${volRow()}</div></div>
    <div class="mx">
      <div><div class="mxh">🔊 Tocar em</div>${musicDevs ? (musicDevs.ok ? (musicDevs.devices.length ? musicDevs.devices.map((d) => `<button class="dev${d.active ? ' on' : ''}" data-dev="${esc(d.id)}">${d.icon} ${esc(d.name)}${d.active ? ' ✓' : ''}</button>`).join('') : '<div class="empty">Abra o Spotify em algum aparelho</div>') : `<div class="empty">${esc(musicDevs.error)}</div>`) : '<div class="empty">Carregando…</div>'}</div>
      <div><div class="mxh">⏭ Próximas</div>${
        musicQ
          ? musicQ.connected
            ? musicQ.items
                .slice(0, 5)
                .map(
                  (t, i) =>
                    `<button class="qi" data-q="${i}">${t.art ? `<img src="${esc(t.art)}">` : '<span class="qph">🎵</span>'}<span><b>${esc(t.name)}</b><small>${esc(t.artist)}</small></span></button>`,
                )
                .join('') || '<div class="empty">Fila vazia</div>'
            : '<div class="empty">Conecte o Spotify nas configurações</div>'
          : '<div class="empty">Carregando…</div>'
      }</div>
    </div>`;
}
let musicDevs: MusicDevs | null = null,
  musicQ: MusicQueue | null = null,
  clipList: string[] = [];
async function loadMusicExtras() {
  [musicDevs, musicQ] = (await Promise.all([api.musicDevices(), api.queueData()])) as [
    MusicDevs,
    MusicQueue,
  ];
  if (open && view === 'music') renderMain();
}
/* ---------- gaveta: arrastar arquivos/imagens para o entalho, guardar e arrastar para fora ---------- */
let DROP = false,
  dropLeaveT: Timeout | undefined;
async function loadShelf() {
  SHELF.items = ((await api.shelfList().catch(() => [])) as ShelfItem[]) || [];
  SHELF.loaded = true;
  const names = new Set(SHELF.items.map((x) => x.name));
  SHELF.sel = new Set([...SHELF.sel].filter((n) => names.has(n)));
  if (open && view === 'clip') renderMain();
}
const isFileDrag = (e: DragEvent) => {
  const t = [...((e.dataTransfer && e.dataTransfer.types) || [])];
  return !SHELF.dragOut && (t.includes('Files') || t.includes('text/uri-list') || t.includes('text/html'));
};
document.addEventListener('dragenter', (e) => {
  if (!isFileDrag(e)) return;
  e.preventDefault();
  clearTimeout(dropLeaveT);
  clearTimeout(closeT);
  clearTimeout(openT);
  if (DROP) return;
  DROP = true;
  overShape = true;
  setAccept(true);
  setMood('surprised');
  if (!SHELF.loaded) void loadShelf();
  if (!open) {
    view = 'clip';
    doOpen();
  } else if (view !== 'clip') {
    view = 'clip';
    renderSideOnly();
    renderMain();
  } else renderMain();
});
document.addEventListener('dragover', (e) => {
  if (!isFileDrag(e)) return;
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
  clearTimeout(dropLeaveT);
});
document.addEventListener('dragleave', () => {
  if (!DROP) return;
  clearTimeout(dropLeaveT);
  dropLeaveT = setTimeout(() => {
    DROP = false;
    overShape = false;
    if (open && view === 'clip') renderMain();
    closeT = setTimeout(() => {
      doClose();
      if (!open && !bubble) setAccept(false);
    }, 900);
  }, 350);
});
document.addEventListener('drop', async (e) => {
  if (!isFileDrag(e)) {
    e.preventDefault();
    return;
  }
  e.preventDefault();
  clearTimeout(dropLeaveT);
  DROP = false;
  const dt = e.dataTransfer;
  const files = [...((dt && dt.files) || [])];
  const paths: string[] = [],
    blobs: File[] = [];
  for (const f of files) {
    const p = api.pathForFile(f);
    if (p) paths.push(p);
    else blobs.push(f);
  }
  const uri =
    ((dt && dt.getData('text/uri-list')) || '')
      .split('\n')
      .map((s) => s.trim())
      .find((s) => s && !s.startsWith('#')) || '';
  const html = (dt && dt.getData('text/html')) || '';
  const img = (/<img[^>]+src="([^"]+)"/i.exec(html) || [])[1] || '';
  const text = (dt && dt.getData('text/plain')) || '';
  const yt = ytIdOf(uri, text, html, img);
  const title = (html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() || '').slice(0, 80);
  if (yt && !paths.length) {
    SHELF.yt = { id: yt, title };
    renderMain();
    setMood('happy', 1500);
    return;
  }
  const href = (/<a[^>]+href="([^"]+)"/i.exec(html) || [])[1];
  const ig = igIdFromStr(uri) || igIdFromStr(text) || igIdFromStr(href);
  if (ig && !paths.length) {
    SHELF.yt = { ig, id: 'ig:' + ig, title: /instagram/i.test(title) || title.length < 4 ? '' : title };
    renderMain();
    setMood('happy', 1500);
    return;
  }
  SHELF.busy = paths.length + blobs.length || 1;
  renderMain();
  let n = 0;
  try {
    if (paths.length) n += ((await api.shelfAdd(paths)) as number) || 0;
    for (const f of blobs) {
      if (f.size > 200 * 1024 * 1024) continue;
      n += ((await api.shelfAddBytes(f.name || 'imagem.png', new Uint8Array(await f.arrayBuffer()))) as number) || 0;
    }
    if (!n && (img || uri))
      n += ((await api.shelfAddUrl(img.replace(/&amp;/g, '&') || uri)) as number) || 0;
    if (!n && uri) n += ((await api.shelfAddUrl(uri)) as number) || 0;
    if (!n && text.trim() && !/^https?:\/\/\S+$/.test(text.trim()))
      n += ((await api.shelfAddText(text)) as number) || 0;
  } catch {
    // erro tratado pelo contador n === 0 abaixo
  }
  SHELF.busy = 0;
  await loadShelf();
  if (n) {
    setMood('love', 2000);
    toastNotch(n > 1 ? `Guardei ${n} itens na gaveta!` : 'Guardei na gaveta!');
  } else {
    setMood('surprised', 2000);
    toastNotch('Não consegui guardar esse item');
  }
});
// arrastar para fora: o Windows/Mac leva os arquivos de verdade
document.addEventListener('dragstart', (e) => {
  const t = (e.target as HTMLElement).closest && (e.target as HTMLElement).closest<HTMLElement>('[data-shname]');
  if (!t) return;
  e.preventDefault();
  const name = t.dataset['shname'] || '';
  const names = SHELF.sel.has(name) ? [...SHELF.sel] : [name];
  SHELF.dragOut = true;
  setTimeout(() => {
    SHELF.dragOut = false;
  }, 1500);
  api.shelfDrag(names);
});
// selecionar arrastando: clica num espaço vazio da gaveta e puxa um retângulo; Ctrl/Shift soma à seleção
let shBox: { x: number; y: number; el: HTMLDivElement; base: Set<string>; moved: boolean } | null = null;
document.addEventListener('pointerdown', (e) => {
  const tgt = e.target as HTMLElement;
  if (e.button !== 0 || !tgt.closest) return;
  const area = tgt.closest('.shelf');
  if (!area || tgt.closest('.shi, button')) return;
  e.preventDefault();
  const el = document.createElement('div');
  el.className = 'shbox';
  document.body.appendChild(el);
  shBox = {
    x: e.clientX,
    y: e.clientY,
    el,
    base: e.ctrlKey || e.shiftKey ? new Set(SHELF.sel) : new Set(),
    moved: false,
  };
});
document.addEventListener('pointermove', (e) => {
  if (!shBox) return;
  const x1 = Math.min(shBox.x, e.clientX),
    y1 = Math.min(shBox.y, e.clientY),
    x2 = Math.max(shBox.x, e.clientX),
    y2 = Math.max(shBox.y, e.clientY);
  if (!shBox.moved && x2 - x1 + y2 - y1 < 6) return;
  shBox.moved = true;
  Object.assign(shBox.el.style, {
    left: x1 + 'px',
    top: y1 + 'px',
    width: x2 - x1 + 'px',
    height: y2 - y1 + 'px',
  });
  const sel = new Set(shBox.base);
  document.querySelectorAll<HTMLElement>('.shi[data-shname]').forEach((t) => {
    const r = t.getBoundingClientRect();
    const hit = r.left < x2 && r.right > x1 && r.top < y2 && r.bottom > y1;
    const nm = t.dataset['shname'] || '';
    if (hit) sel.add(nm);
    t.classList.toggle('sel', sel.has(nm));
  });
  SHELF.sel = sel;
});
document.addEventListener('pointerup', () => {
  if (!shBox) return;
  const b = shBox;
  shBox = null;
  b.el.remove();
  if (!b.moved && !b.base.size) SHELF.sel = new Set();
  renderMain();
});
document.addEventListener('click', (e) => {
  const tgt = e.target as HTMLElement;
  const t = tgt.closest && tgt.closest<HTMLElement>('.shi[data-shname]');
  if (!t || tgt.closest('button')) return;
  const n = t.dataset['shname'] || '';
  if (SHELF.sel.has(n)) SHELF.sel.delete(n);
  else SHELF.sel.add(n);
  renderMain();
});
function clipRow(c: string, i: number): string {
  const text = esc(c.replace(/\s+/g, ' ').slice(0, 120));
  const m = c.length < 600 ? mediaOf(c) : null;
  return m
    ? `<div class="row clipr"><span style="font-size:18px">${m.ig ? '📸' : '▶️'}</span><div class="t">${text}<small>Link do ${m.ig ? 'Instagram' : 'YouTube'}</small></div><button class="btn pri" data-cdl="${i}">⬇️ Baixar</button><button class="btn" data-clip="${i}">Copiar</button></div>`
    : `<button class="row clipr" data-clip="${i}" style="width:100%;text-align:left"><div class="t">${text}<small>${c.length} caracteres</small></div><span class="btn">Copiar</span></button>`;
}
function vClip() {
  if (!SHELF.loaded) void loadShelf();
  return `<h1>Copiados</h1><div class="sub">Sua gaveta de arquivos e tudo que você copiou.</div>
    <div class="scroll">${shelfHTML(SHELF, DROP)}<div class="shh" style="margin-top:12px"><b>📋 Textos copiados</b><span>toque para copiar de novo</span></div>${clipList.length ? clipList.map((c, i) => clipRow(String(c), i)).join('') : '<div class="empty">Copie algum texto (Ctrl+C) e ele aparece aqui.</div>'}</div>`;
}
function vRoutines() {
  return `<h1>Rotinas</h1><div class="sub">Um toque (ou "Ei, ${esc(kname())}, modo estudo") e várias coisas acontecem</div>
    <div class="scroll">${(S.routines || []).map((r) => `<div class="row"><span style="font-size:20px">⚡</span><div class="t">${esc(r.name)}<small>diga: "${esc(r.phrase)}" · ${(r.steps || []).length} ações</small></div><button class="btn pri" data-rt="${esc(r.name)}">Rodar</button></div>`).join('')}
    <button class="btn" data-act="panel-routines">Criar ou editar rotinas ↗</button></div>`;
}
/* ---------- Memória em mapa (estilo Obsidian) ---------- */
let memCanvas: HTMLCanvasElement | null = null,
  memG: MemGraphInstance | null = null,
  memSel: string | null = null,
  memQ = '';
function vMemory() {
  const L = S.memories || [];
  return `<div class="memv"><div class="memh"><h1>🧠 Memória</h1><input id="memq" data-key="memq" placeholder="🔎 Procurar…" value="${esc(memQ)}"><span class="sub">${L.length} lembrança${L.length === 1 ? '' : 's'}</span></div>
    <div class="memwrap"><canvas id="memcv"></canvas>${L.length ? '' : '<div class="memempty">Ainda não sei nada sobre você 🙂<br>Diga "lembra que…" ou escreva abaixo.</div>'}${memSel ? memCardHTML() : ''}</div>
    <div class="memadd"><input id="memnew" data-key="memnew" placeholder="Guardar algo importante (ex.: minha namorada se chama Ana)"><button class="rbtn" data-act="memsave" title="Guardar">＋</button></div></div>`;
}
function memCardHTML() {
  const m = (S.memories || []).find((x) => x.id === memSel);
  if (!m) {
    memSel = null;
    return '';
  }
  const c = MemGraph.catOf(m.text),
    w = MemGraph.words(m.text);
  const rel = (S.memories || [])
    .filter((x) => x.id !== m.id && MemGraph.words(x.text).some((y) => w.includes(y)))
    .slice(0, 3);
  return `<div class="memcard"><div class="mc1"><span class="tagc" style="background:${c[3]}">${c[1]} ${c[2]}</span><b>${esc(m.text)}</b></div>
    ${rel.length ? `<div class="rel">🔗 Ligada a: ${rel.map((x) => esc(x.text.length > 40 ? x.text.slice(0, 39) + '…' : x.text)).join(' · ')}</div>` : ''}
    <div class="mb"><span class="rel" style="flex:1">Guardada em ${new Date(m.at).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })}</span><button data-memstar="${m.id}">${m.star ? '★ Importante' : '☆ Marcar importante'}</button><button data-memdel="${m.id}">🗑 Esquecer</button><button data-memclose="1">✕</button></div></div>`;
}
function mountMem() {
  const ph = qs(main, '#memcv');
  if (!ph || !MemGraph) return;
  if (!memCanvas) {
    memCanvas = document.createElement('canvas');
    memCanvas.id = 'memcv';
    memG = MemGraph.create(memCanvas, {
      onPick: (n) => {
        if (n.kind === 'mem') {
          memSel = n.id;
          renderMain();
        }
      },
    });
  }
  ph.replaceWith(memCanvas);
  requestAnimationFrame(() => {
    const g = memG as MemGraphInstance;
    g.resize();
    g.set(S.memories || [], S.settings.userName || 'Você');
    g.search(memQ);
    g.select(memSel);
  });
}
document.addEventListener('input', (e) => {
  if ((e.target as HTMLInputElement).id === 'memq') {
    memQ = (e.target as HTMLInputElement).value;
    if (memG) memG.search(memQ);
  }
});
document.addEventListener('keydown', (e) => {
  if ((e.target as HTMLInputElement).id === 'memnew' && e.key === 'Enter') {
    const b = qs(document, '[data-act="memsave"]');
    if (b) b.click();
  }
});
/* cérebro trabalhando: mini mapa no entalho quando o Kobi procura algo na memória */
let MEMFX: MemFx | null = null,
  mfxCanvas: HTMLCanvasElement | null = null,
  mfxG: MemGraphInstance | null = null;
function memfxTxt() {
  const fx = MEMFX as MemFx;
  const f = fx.found,
    hit = f && fx.texts[0],
    n = (S.memories || []).length;
  const title = fx.saved
    ? f
      ? '🧠 Guardei na memória'
      : '🧠 Guardando…'
    : f
      ? hit
        ? '💡 Lembrei!'
        : '🔎 Conferindo o que eu sei…'
      : `🧠 Procurando em ${n} memória${n === 1 ? '' : 's'}…`;
  const sub = f ? hit || 'Ligando as ideias' : '“' + fx.q + '”';
  return { f, title, sub };
}
function memfxHTML() {
  const { f, title, sub } = memfxTxt();
  return `<span class="live memfx${f ? ' found' : ''}"><span class="mfc"><i id="mfxph"></i><span class="scan"></span></span><span class="mft"><small>MEMÓRIA INTELIGENTE</small><b>${title}</b><span>${esc(sub)}</span></span></span>`;
}
// o mesmo cérebro dentro da Conversa (entalho aberto)
function memfxCardHTML() {
  const fx = MEMFX as MemFx;
  const { f, title, sub } = memfxTxt();
  return `<div class="m k memcard${f ? ' found' : ''}"><div class="mfc"><i id="mfxph"></i><span class="scan"></span></div><div class="mft"><small>MEMÓRIA INTELIGENTE</small><b>${title}</b><span>${esc(sub)}</span>${f && fx.texts.length > 1 ? `<span class="more">+ ${fx.texts.length - 1} lembrança${fx.texts.length > 2 ? 's' : ''} ligada${fx.texts.length > 2 ? 's' : ''}</span>` : ''}</div></div>`;
}
function mountMemfx() {
  const ph = $('mfxph');
  if (!ph || !MemGraph) return;
  if (!mfxCanvas) {
    mfxCanvas = document.createElement('canvas');
    mfxG = MemGraph.create(mfxCanvas, {
      interactive: false,
      labels: false,
      mini: true,
    });
  }
  ph.replaceWith(mfxCanvas);
  requestAnimationFrame(() => {
    const g = mfxG as MemGraphInstance;
    g.resize();
    g.set(S.memories || [], '');
    g.scan(!MEMFX || !MEMFX.found);
    g.glow(MEMFX && MEMFX.found ? MEMFX.hits : []);
  });
}
function memfxPaint() {
  if (open) {
    if (view === 'chat') {
      renderMain();
      mountMemfx();
    }
  } else renderPill();
}
function startMemfx(o: NonNullable<NotchMsg['memfx']>) {
  if (!(S.memories || []).length) return;
  if (open && view !== 'chat') return; // aberto em outra tela: não atrapalha
  MEMFX = {
    saved: !!o.saved,
    q: String(o.q || '').slice(0, 60),
    hits: o.hits || [],
    texts: (o.hits || [])
      .map((id: string) => ((S.memories || []).find((m) => m.id === id) || { text: '' }).text)
      .filter(Boolean),
    found: false,
    at: Date.now(),
    minUntil: Date.now() + 1800,
    inChat: open,
  };
  if (!open) shape.classList.add('memfx');
  setMood('think');
  memfxPaint();
  setTimeout(() => {
    if (!MEMFX) return;
    MEMFX.found = true;
    setMood(MEMFX.texts.length ? 'surprised' : 'think', 1200);
    memfxPaint();
  }, 1100);
  clearTimeout(memfxT);
  memfxT = setTimeout(endMemfx, 3600);
}
// no original, a propriedade `t` da função startMemfx
let memfxT: Timeout | undefined;
function endMemfx() {
  if (!MEMFX) return;
  MEMFX = null;
  shape.classList.remove('memfx');
  if (open) {
    if (view === 'chat') renderMain();
  } else renderPill();
}
/* ---------- Verificar o PC: o Kobi examina tudo com animação e mostra o que deixa lento ---------- */
const PCS: PcScanState = {
  phase: 'idle',
  step: 0,
  pct: 0,
  res: null,
  files: [],
  fi: 0,
  freed: 0,
  closed: {},
  t: undefined,
  ft: undefined,
  startedAt: 0,
};
const SCAN_STEPS = [
  ['🧠', 'Olhando a memória'],
  ['🔥', 'Vendo quem usa o processador'],
  ['🚀', 'Programas que abrem com o PC'],
  ['🗑️', 'Procurando arquivos temporários'],
  ['💽', 'Medindo o disco'],
  ['♻️', 'Conferindo a lixeira'],
];
const fmtB = (b: number) =>
  b >= 1e9
    ? (b / 1e9).toFixed(1).replace('.', ',') + ' GB'
    : b >= 1e6
      ? Math.round(b / 1e6) + ' MB'
      : Math.max(1, Math.round((b || 0) / 1e3)) + ' KB';
// fecha um programa: pede com jeito; se ele não fechar em alguns segundos, mostra "Forçar" (4.9.22)
function pcKillBtn(name: string, txt: string, label?: string): string {
  const st = PCS.closed[name];
  if (st === 'wait') return '<span class="ok">Fechando…</span>';
  if (st === 'done') return '<span class="ok">Fechado ✓</span>';
  if (st === 'confirm')
    return `<span class="ok">Perde o que não foi salvo.</span> <button class="sb" data-pckillno="${esc(name)}">Voltar</button> <button class="sb" data-pckillf="${esc(name)}">Sim, forçar</button>`;
  if (st === 'stuck')
    return `<button class="sb" data-pckillf="${esc(name)}" title="Ele não quis fechar. Forçar fecha na hora (o que não foi salvo nele se perde).">⚡ Forçar</button>`;
  return `<button class="sb" data-pckill="${esc(name)}"${label ? ` title="Fechar ${esc(label)}"` : ''}>${txt}</button>`;
}
async function pcKill(name: string, force: boolean): Promise<void> {
  PCS.closed[name] = 'wait';
  renderMain();
  // sem resposta: trata como "não quis fechar" e oferece Forçar
  const r = await api.notchCmd('pckill', { name, force }).catch(() => null);
  PCS.closed[name] = r && r.ok ? 'done' : 'stuck';
  if (r && r.ok && PCS.res && PCS.res.issues)
    PCS.res.issues = PCS.res.issues.filter(
      (i) => !(i.action && i.action.kind === 'kill' && i.action.name === name),
    );
  renderMain();
}
async function startScan() {
  if (PCS.phase === 'scan' || PCS.phase === 'clean') return;
  Object.assign(PCS, {
    phase: 'scan',
    step: 0,
    pct: 0,
    res: null,
    fi: 0,
    closed: {},
    startedAt: Date.now(),
  });
  view = 'pcscan';
  if (!open) doOpen();
  renderSideOnly();
  renderMain();
  setMood('think');
  void api.notchCmd('pcsample').then((f0) => {
    const f = f0 as string[] | null;
    PCS.files = f && f.length ? f : ['cache_01.tmp', 'log.old', 'thumbcache.db'];
  });
  clearInterval(PCS.ft);
  PCS.ft = setInterval(() => {
    const el = qs(document, '.scan .ticker');
    if (el && PCS.files.length) {
      el.textContent = '📄 ' + PCS.files[PCS.fi++ % PCS.files.length];
    }
  }, 110);
  clearInterval(PCS.t);
  PCS.t = setInterval(() => {
    const elapsed = Date.now() - PCS.startedAt;
    PCS.step = Math.min(SCAN_STEPS.length, Math.floor(elapsed / 1500));
    const target = PCS.res ? 100 : Math.min(94, (elapsed / 10500) * 100);
    PCS.pct += (target - PCS.pct) * 0.25;
    scanPaint();
    if (PCS.res && PCS.step >= SCAN_STEPS.length && PCS.pct > 99) finishScan();
  }, 120);
  const r = (await api.notchCmd('pcscan')) as ScanResult | null;
  PCS.res = r || {
    score: 0,
    issues: [],
    heavy: [],
    temp: { bytes: 0 },
    error: true,
  };
}
function scanPaint() {
  const s = qs(document, '.scan');
  if (!s) return;
  const p = qs(s, '.pct');
  if (p) p.textContent = Math.round(PCS.pct) + '%';
  const bar = qs(s, '.sbar i');
  if (bar) bar.style.width = PCS.pct + '%';
  s.querySelectorAll<HTMLInputElement>('.steps li').forEach((li, i) => {
    li.className = i < PCS.step ? 'done' : i === PCS.step ? 'now' : '';
  });
}
function finishScan() {
  clearInterval(PCS.t);
  clearInterval(PCS.ft);
  PCS.phase = 'done';
  const sc = (PCS.res as ScanResult).score || 0;
  setMood(sc >= 80 ? 'happy' : sc >= 55 ? 'think' : 'surprised', 3000);
  if (view === 'pcscan') renderMain();
}
async function doClean(recycle: boolean) {
  if (PCS.phase === 'clean') return;
  PCS.phase = 'clean';
  PCS.fi = 0;
  renderMain();
  setMood('success');
  clearInterval(PCS.ft);
  PCS.ft = setInterval(() => {
    const el = qs(document, '.scan .ticker');
    if (el && PCS.files.length) el.textContent = '🧹 ' + PCS.files[PCS.fi++ % PCS.files.length];
  }, 90);
  const t0 = Date.now();
  const r = ((await api.notchCmd('pcclean', { recycle })) || { bytes: 0 }) as { bytes?: number };
  await new Promise((ok) => setTimeout(ok, Math.max(0, 2600 - (Date.now() - t0)))); // dá tempo de ver a faxina
  clearInterval(PCS.ft);
  PCS.freed = (r.bytes || 0) + (recycle && PCS.res ? PCS.res.recycle || 0 : 0);
  PCS.phase = 'cleaned';
  if (PCS.res) {
    PCS.res.issues = PCS.res.issues.filter(
      (i: ScanIssue) =>
        !(i.action && (i.action.kind === 'clean' || (recycle && i.action.kind === 'recycle'))),
    );
    PCS.res.score = Math.min(100, PCS.res.score + 10);
    PCS.res.temp.bytes = 0;
  }
  setMood('love', 3000);
  renderMain();
}
function scanRing(score: number) {
  const c = score >= 80 ? 'var(--acc)' : score >= 55 ? '#FFD25A' : '#FF5A4F',
    r = 34,
    L = 2 * Math.PI * r;
  return `<svg viewBox="0 0 80 80" class="ring"><circle cx="40" cy="40" r="${r}" stroke="rgba(255,255,255,.1)"/><circle cx="40" cy="40" r="${r}" stroke="${c}" stroke-dasharray="${L}" stroke-dashoffset="${L * (1 - score / 100)}" transform="rotate(-90 40 40)"/></svg><b style="color:${c}">${score}</b>`;
}
function vPcScan() {
  if (PCS.phase === 'idle')
    return `<div class="scan idle"><div class="scanl"><div class="radar">${bot(96, 'happy')}</div></div><div class="scanr"><h1>Verificar meu PC</h1><div class="sub">Eu olho a memória, o processador, os programas que abrem junto com o PC e os arquivos temporários, e te digo o que está deixando ele lento.</div><button class="scanbtn" data-act="pcscan">🔍 Começar a verificação</button></div></div>`;
  if (PCS.phase === 'scan' || PCS.phase === 'clean') {
    const cl = PCS.phase === 'clean';
    return `<div class="scan ${cl ? 'cleaning' : 'running'}"><div class="scanl"><div class="radar"><i class="sweep"></i>${bot(96, cl ? 'success' : 'think')}<span class="lens">${cl ? '🧹' : '🔍'}</span></div><b class="pct">${cl ? '' : Math.round(PCS.pct) + '%'}</b></div>
      <div class="scanr"><h1>${cl ? 'Fazendo a faxina…' : 'Verificando seu PC…'}</h1>
      ${cl ? '<div class="sub">Apagando os arquivos temporários com mais de 7 dias. Os que estão em uso eu deixo.</div>' : `<ul class="steps">${SCAN_STEPS.map(([i, l], k) => `<li class="${k < PCS.step ? 'done' : k === PCS.step ? 'now' : ''}"><span class="si">${i}</span>${l}</li>`).join('')}</ul>`}
      <div class="ticker">📄 …</div>${cl ? '' : '<div class="sbar"><i style="width:' + PCS.pct + '%"></i></div>'}</div></div>`;
  }
  const r = PCS.res || ({} as Partial<ScanResult>);
  const sc = r.score || 0;
  const verdict =
    sc >= 80
      ? 'Seu PC está ótimo! 💚'
      : sc >= 55
        ? 'Dá para deixar mais rápido'
        : 'Seu PC está sofrendo 😵';
  const act = (a: ScanAction | null | undefined) =>
    !a
      ? ''
      : a.kind === 'clean'
        ? `<button class="sb pri" data-act="pcclean">🧹 Limpar ${fmtB(r.temp ? r.temp.bytes : 0)}</button>`
        : a.kind === 'recycle'
          ? `<button class="sb" data-act="pcrecycle">♻️ Esvaziar</button>`
          : a.kind === 'kill'
            ? pcKillBtn(a.name, '✕ Fechar')
            : a.kind === 'startup'
              ? `<button class="sb" data-pcopen="startup">Escolher</button>`
              : a.kind === 'storage'
                ? `<button class="sb" data-pcopen="storage">Abrir</button>`
                : '';
  return `<div class="scanres">
    ${PCS.phase === 'cleaned' ? `<div class="freed">${bot(40, 'love')}<div><b>Prontinho! Liberei ${fmtB(PCS.freed)} 🎉</b><span>Seu PC ficou mais leve.</span></div></div>` : ''}
    <div class="shead"><div class="score">${scanRing(sc as number)}</div><div class="sv"><h1>${r.error ? 'Não consegui verificar tudo' : verdict}</h1><div class="chips"><span>🧠 Memória ${r.memPct ?? '—'}%</span>${r.cpu != null ? `<span>🔥 CPU ${r.cpu}%</span>` : ''}${r.disk ? `<span>💽 ${fmtB((r.disk as { free: number }).free)} livres</span>` : ''}<span>🗑️ ${fmtB(r.temp ? r.temp.bytes : 0)} de lixo</span></div></div>
      <button class="sb" data-act="pcscan" title="Verificar de novo">↻</button></div>
    ${(r.issues || []).length ? `<div class="sect">O que eu achei</div>${(r.issues as ScanIssue[]).map((i: ScanIssue) => `<div class="iss ${i.sev}"><span class="ii">${i.icon}</span><div class="it"><b>${esc(i.title)}</b><small>${esc(i.text)}</small></div>${act(i.action)}</div>`).join('')}` : '<div class="iss good"><span class="ii">✅</span><div class="it"><b>Nada de errado por aqui</b><small>Memória, processador e disco estão tranquilos.</small></div></div>'}
    ${
      (r.heavy || []).length
        ? `<div class="sect">Quem mais pesa agora</div>${(r.heavy as ScanHeavy[])
            .slice(0, 5)
            .map(
              (h: ScanHeavy) =>
                `<div class="hv"><span class="hn">${esc(h.label)}${h.count > 1 ? ` <small>×${h.count}</small>` : ''}</span><span class="hm">${fmtB(h.mem)}${h.cpu ? ' · ' + h.cpu + '% CPU' : ''}</span>${pcKillBtn(h.name, '✕', h.label)}</div>`,
            )
            .join('')}`
        : ''
    }
  </div>`;
}
function vPc() {
  const c = sys ? sys.cpu : 0,
    m = sys ? sys.mem : 0;
  return `<h1>Meu PC</h1><div class="sub">${sys ? `Disco C: ${sys.diskFree} GB livres · ligado há ${sys.uptime}` : 'Atalhos rápidos'}</div>
    <button class="scanbig" data-act="pcscan"><span class="sk">${bot(34, 'cool')}</span><span class="st"><b>🔍 Verificar meu PC</b><small>Vejo o que está travando e limpo o lixo</small></span><span class="go">›</span></button>
    <div class="row"><div class="t">CPU <small>${c}%</small><div class="bar"><i style="width:${c}%"></i></div></div><div class="t">Memória <small>${m}%</small><div class="bar"><i style="width:${m}%;background:#4DA3FF"></i></div></div></div>
    <div class="grid" style="margin-top:6px">
      <button class="qa" data-pc="desktop"><span>🖥️</span>Área de trabalho</button><button class="qa" data-pc="snip"><span>✂️</span>Captura</button>
      <button class="qa" data-pc="explorer"><span>📁</span>Arquivos</button><button class="qa" data-pc="calc"><span>🧮</span>Calculadora</button>
      <button class="qa" data-ask="organiza minha área de trabalho"><span>🧹</span>Organizar</button><button class="qa" data-pc="tasks"><span>✅</span>Tarefas</button>
      <button class="qa" data-act="claude-open"><span>✨</span>Claude Code</button><button class="qa" data-pc="lock"><span>🔒</span>Bloquear</button>
    </div>`;
}
/* ---------- Gravar tela (tipo o do Mac): tela toda ou uma área (recorder.js) ---------- */
let recPrevStream: MediaStream | null = null,
  recPrevBusy = false;
function recPrevStop() {
  if (recPrevStream) {
    recPrevStream.getTracks().forEach((t) => t.stop());
    recPrevStream = null;
  }
}
async function recPrevSync() {
  const v = document.getElementById('recPrevV') as HTMLVideoElement | null;
  if (!v || REC.on || REC.busy) {
    recPrevStop();
    return;
  }
  if (!recPrevStream && !recPrevBusy) {
    recPrevBusy = true;
    try {
      recPrevStream = await navigator.mediaDevices.getUserMedia({
        video: { width: 640, height: 360 },
        audio: false,
      });
    } catch {
      const m = $('recPrevMsg');
      if (m) m.textContent = 'Webcam não encontrada';
    }
    recPrevBusy = false;
  }
  const v2 = document.getElementById('recPrevV') as HTMLVideoElement | null;
  if (!v2) {
    recPrevStop();
    return;
  }
  if (recPrevStream && v2.srcObject !== recPrevStream) {
    v2.srcObject = recPrevStream;
    const m = $('recPrevMsg');
    if (m) m.style.display = 'none';
  }
}
setInterval(() => {
  if (recPrevStream && !document.getElementById('recPrevV')) recPrevStop();
}, 1500);
function recRender() {
  const rx = document.querySelector<HTMLElement>('.rx'),
    up: [HTMLElement, number][] = [];
  for (let el = rx && rx.parentElement; el; el = el.parentElement) up.push([el, el.scrollTop]);
  const top = rx ? rx.scrollTop : 0;
  renderMain();
  up.forEach(([el, t]) => {
    if (el.isConnected) el.scrollTop = t;
  });
  const rx2 = document.querySelector<HTMLElement>('.rx');
  if (rx2) rx2.scrollTop = top;
}
function vRec() {
  if (!REC.list.length && !REC.listAt) void recLoad();
  setTimeout(recPrevSync, 0);
  return vRecHTML(REC, kname(), api.isMac, fmtSize);
}
async function recLoad() {
  REC.listAt = Date.now();
  REC.list = ((await api.recList().catch(() => [])) as RecFile[]) || [];
  if (open && view === 'rec') renderMain();
}
async function recGo(mode: string) {
  if (REC.busy || REC.on) return;
  REC.busy = true;
  REC.err = '';
  doClose(true);
  setAccept(false); // fecha o entalho antes (para não aparecer aberto no começo do vídeo)
  await new Promise((r) => setTimeout(r, 350));
  const o = REC.opt;
  recPrevStop(); // solta a câmera da prévia para o gravador usar
  const r = (await api
    .recStart({
      mode,
      mic: o.mic,
      sys: o.sys,
      hideKobi: o.hide,
      fps: Number(o.fps) || 30,
      res: o.res,
      fmt: o.fmt,
      cam: o.cam ? { shape: o.camShape, pos: o.camPos, size: o.camSize } : null,
    })
    .catch((e) => ({ ok: false, error: String(e) }))) as {
    ok?: boolean;
    at?: number;
    cancel?: boolean;
    error?: string;
  } | null;
  REC.busy = false;
  if (r && r.ok) {
    REC.on = true;
    REC.at = r.at || Date.now();
    REC.mode = mode;
    setMood('happy', 1500);
  } else if (r && !r.cancel) {
    REC.err = (r && r.error) || 'Não consegui gravar.';
    REC.savedAt = Date.now();
    setTimeout(renderPill, 7100);
  }
  renderPill();
}
function recUpdate(x: Record<string, unknown>) {
  if (x['on']) {
    REC.on = true;
    REC.canceled = false;
    REC.at = (typeof x['at'] === 'number' ? x['at'] : 0) || REC.at || Date.now();
    if (typeof x['mode'] === 'string') REC.mode = x['mode'];
    if ('paused' in x) REC.paused = !!x['paused'];
    if ('pausedMs' in x) REC.pausedMs = Number(x['pausedMs']) || 0;
    if ('pauseAt' in x) REC.pauseAt = Number(x['pauseAt']) || 0;
    if ('mic' in x) REC.mic = !!x['mic'];
    if ('muted' in x) REC.muted = !!x['muted'];
  } else if (x['canceled']) {
    REC.on = false;
    REC.paused = false;
    REC.saved = '';
    REC.err = '';
    REC.canceled = true;
    REC.savedAt = Date.now();
    setTimeout(renderPill, 3100);
  } else {
    REC.on = false;
    REC.paused = false;
    REC.canceled = false;
    REC.saved = typeof x['saved'] === 'string' ? x['saved'] : '';
    REC.err = REC.saved ? '' : typeof x['error'] === 'string' ? x['error'] : '';
    REC.savedAt = Date.now();
    REC.listAt = 0;
    if (REC.saved) setMood('success', 2000);
    setTimeout(renderPill, 7100);
    if (open && view === 'rec') void recLoad();
  }
  renderPill();
  if (open && view === 'rec') renderMain();
}
setInterval(() => {
  if (!REC.on) return;
  const t = recClock(recElapsed(REC));
  for (const id of ['recT', 'recT2']) {
    const el = document.getElementById(id);
    if (el) el.textContent = t;
  }
}, 500);
if (typeof api.recCan === 'function')
  void api
    .recCan()
    .then((ok) => {
      REC.ok = !!ok;
      if (ok) {
        void api.recState().then((s) => {
          if (s && typeof s === 'object' && (s as Record<string, unknown>)['on'])
            recUpdate(s as Record<string, unknown>);
        });
        if (S) render();
      }
    })
    .catch(() => {
      // recurso indisponível neste ambiente
    });
document.addEventListener(
  'click',
  (e) => {
    const b = (e.target as HTMLElement).closest?.<HTMLElement>(
      '[data-act^="rec"], [data-recgo], [data-recopt], [data-recset], [data-recfile], [data-recdir]',
    );
    if (!b) return;
    const d = b.dataset;
    if (d['recset']) {
      const k = d['recset'] as keyof RecOpt;
      const v = d['v'] || '';
      if (k === 'fps') REC.opt.fps = /^\d+$/.test(v) ? Number(v) : 30;
      else if (k === 'mode') REC.opt.mode = v === 'area' ? 'area' : 'full';
      else if (k === 'res') REC.opt.res = v;
      else if (k === 'fmt') REC.opt.fmt = v;
      else if (k === 'camShape') REC.opt.camShape = v;
      else if (k === 'camPos') REC.opt.camPos = v;
      else if (k === 'camSize') REC.opt.camSize = v;
      saveRecOpt(REC.opt);
      recRender();
      return;
    }
    if (d['act'] === 'recstop') {
      e.stopPropagation();
      void api.recStop();
      return;
    }
    if (d['act'] === 'recpause') {
      e.stopPropagation();
      if (typeof api.recPause === 'function')
        void api.recPause(!REC.paused).then((s) => s && recUpdate(s as Record<string, unknown>));
      return;
    }
    if (d['act'] === 'recmute') {
      e.stopPropagation();
      if (typeof api.recMute === 'function')
        void api.recMute(!REC.muted).then((s) => s && recUpdate(s as Record<string, unknown>));
      return;
    }
    if (d['act'] === 'reccancel') {
      e.stopPropagation();
      if (typeof api.recCancel === 'function') void api.recCancel();
      return;
    }
    if (d['act'] === 'recplay') {
      e.stopPropagation();
      if (REC.saved) void api.recOpen(REC.saved.split(/[\\/]/).pop() || '');
      REC.savedAt = 0;
      renderPill();
      return;
    }
    if (d['act'] === 'recview') {
      e.stopPropagation();
      REC.savedAt = 0;
      view = 'rec';
      doOpen();
      return;
    }
    if (d['recgo']) {
      void recGo(d['recgo']);
      return;
    }
    if (d['recopt']) {
      const k = d['recopt'];
      if (k === 'mic') REC.opt.mic = !REC.opt.mic;
      else if (k === 'sys') REC.opt.sys = !REC.opt.sys;
      else if (k === 'cam') REC.opt.cam = !REC.opt.cam;
      else if (k === 'hide') REC.opt.hide = !REC.opt.hide;
      else if (k === 'adv') REC.opt.adv = !REC.opt.adv;
      saveRecOpt(REC.opt);
      recRender();
      return;
    }
    if (d['recfile']) {
      void api.recOpen(d['recfile']);
      return;
    }
    if (d['recdir'] != null) {
      void api.recOpen(d['recdir'], true);
      return;
    }
  },
  true,
);

/* ---------- Inteligência Artificial: conversar com Claude Code, Codex, Gemini instalados no PC ---------- */
const iaView = () => view === 'ia' || (view === 'chat' && !!IA.voice);
function iaLoad(force?: boolean) {
  if (
    IA.list &&
    !force &&
    !(IA.list.length && !IA.list.some((a) => a.found) && Date.now() - (IA.at || 0) > 30e3)
  )
    return;
  if (IA.loading) return;
  IA.loading = true;
  IA.list = IA.list || [];
  void api
    .agentsDetect(true)
    .catch(() => [] as AgentInfo[])
    .then((L) => {
      IA.loading = false;
      IA.at = Date.now();
      IA.list = (L as AgentInfo[]) || [];
      IA.checked = true;
      {
        const nf = IA.list.filter((a) => a.found).length;
        toastNotch(
          nf
            ? 'Achei ' + nf + ' IA' + (nf > 1 ? 's' : '') + ' no seu PC'
            : 'Não achei Claude Code, Codex nem Gemini no seu PC',
        );
        // a pessoa clicou em Buscar e não achou nada: o aviso pequeno passava despercebido. Abre a tela das IAs, que explica como instalar
        if (force && !nf && open && view === 'chat') {
          IA.voice = null;
          view = 'ia';
        }
      }
      const f = IA.list.find((a) => a.found);
      if (!IA.sel || !IA.list.some((a) => a.id === IA.sel && a.found)) IA.sel = f ? f.id : '';
      if (open && (iaView() || view === 'chat')) renderMain();
    });
}
function chatChips() {
  iaLoad();
  return chatChipsHTML(IA, kname());
}
document.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest?.<HTMLElement>('[data-chatai]');
  if (!b) return;
  const id = b.dataset['chatai'] || '';
  if (id === 'kobi') {
    if (IA.voice) {
      IA.voice = null;
      IA.pending = null;
      IA_FACE = null;
      renderKobis();
      renderMain();
    }
    return;
  }
  if (IA.busy && IA.sel !== id) {
    IA.voice = IA.sel;
    IA_FACE = IA.sel;
    renderKobis();
    renderMain();
    iaScroll();
    return;
  }
  IA.sel = id;
  IA.voice = id;
  IA_FACE = id;
  S.settings.iaIntroSeen = true;
  void api.action('settings', { iaIntroSeen: true });
  renderKobis();
  renderMain();
  iaScroll();
});
function vIa(inChat = false) {
  iaLoad();
  return vIaHTML(IA, inChat, !!S.settings.iaIntroSeen, kname(), IC['send'] || '');
}
document.addEventListener('click', async (e) => {
  const o = (e.target as HTMLElement).closest?.<HTMLElement>(
    '[data-iaopen],[data-iafolder],[data-iaact]',
  );
  if (!o) return;
  if (o.dataset['iaopen']) {
    void api.agentOpen(o.dataset['iaopen']);
    return;
  }
  if (o.dataset['iafolder']) {
    void api.agentOpen(o.dataset['iafolder'], true);
    return;
  }
  const [mi, ai] = (o.dataset['iaact'] || '').split('|').map(Number);
  const msg = (IA.msgs[IA.sel] || [])[mi ?? -1];
  const a: AgentAction | undefined = msg && msg.actions ? msg.actions[ai ?? -1] : undefined;
  if (!a || a.done) return;
  a.done = '…';
  renderMain();
  const r = (await api.agentAct(a).catch(() => ({ ok: false, error: 'Erro' }))) as {
    ok?: boolean;
    msg?: string;
    error?: string;
  };
  a.ok = !!r.ok;
  a.done = r.ok ? r.msg || 'Feito' : r.error || 'Não deu certo';
  renderMain();
});
function iaLiveStart() {
  IA.live = { steps: [], say: '', files: [], at: Date.now(), lastTalk: 0 };
}
function iaLiveEnd() {
  IA.live = null;
  if (WORKING && WORKING.ia) {
    WORKING = null;
    renderPill();
  }
}
function iaLivePaint() {
  const box = $('ialive');
  if (box) {
    box.innerHTML = iaLiveHTML(IA.live);
    const c = $('iaconvo');
    if (c) c.scrollTop = c.scrollHeight;
  } else if (open && iaView()) {
    renderMain();
    iaScroll();
  }
}
if (typeof api.onAgentProg === 'function')
  api.onAgentProg((raw) => {
    const p = raw as AgentProg;
    const L = IA.live;
    if (!L || !IA.busy) return;
    if (p.step) {
      const last = L.steps[L.steps.length - 1];
      const head = (s: string) => s.split('…')[0]?.trim() ?? '';
      if (last && head(last[1]) === head(p.step[1])) L.steps[L.steps.length - 1] = p.step;
      else L.steps.push(p.step);
      WORKING = { icon: p.step[0], label: p.step[1], at: L.at, eta: 0, ia: true };
      renderPill();
    }
    if (p.say) L.say = p.say;
    if (p.file && !L.files.some((f) => f.path === p.file?.path)) L.files.push(p.file);
    if (open && iaView()) iaLivePaint();
    if (
      IA.voice &&
      (p.say || (p.step && p.step[0] !== '💭')) &&
      S.settings.voice.tts !== false &&
      !KVoice.speaking &&
      Date.now() - L.lastTalk > 12000
    ) {
      const t = p.say
        ? iaSpoken(p.say).split(/(?<=[.!?])\s/)[0]?.slice(0, 160) || ''
        : (p.step?.[1] || '')
            .replace(/^Criando /, 'Estou criando o ')
            .replace(/^Editando /, 'Estou mexendo no ');
      if (t && t.length > 3) {
        L.lastTalk = Date.now();
        const vs = S.settings.voice;
        void KVoice.speak(t, {
          voiceName: vs.voiceName,
          rate: vs.rate,
          pitch: vs.pitch,
          neural: vs.neural,
          style: vs.style,
          volume: vs.volume,
        }).catch(() => {
          // leitura de progresso opcional
        });
      }
    }
  });
setInterval(() => {
  if (IA.live && open && iaView()) {
    const b = document.querySelector('#ialive .m div');
    if (b) b.textContent = 'Fazendo agora · ' + Math.floor((Date.now() - IA.live.at) / 1000) + 's';
  }
}, 1000);
async function iaSend() {
  const el = $('iaask');
  const text = el ? el.value.trim() : '';
  if (!text || IA.busy || !IA.sel) return;
  const id = IA.sel;
  el.value = '';
  (IA.msgs[id] = IA.msgs[id] || []).push({ role: 'user', text });
  IA.busy = true;
  iaLiveStart();
  renderMain();
  iaScroll();
  const r = (await api.agentChat(id, text).catch((e) => ({
    ok: false,
    error: String(e),
  }))) as AgentChatRes;
  IA.busy = false;
  iaLiveEnd();
  IA.msgs[id].push(
    r.ok
      ? { role: 'ai', text: r.text || '', files: r.files || [], actions: r.actions || [] }
      : { role: 'ai', text: '⚠️ ' + (r.error || 'Erro'), err: true },
  );
  renderMain();
  iaScroll();
  if (!open) {
    const n = ((IA.list || []).find((x) => x.id === id) || { name: 'IA' }).name || 'IA';
    const t = iaSpoken(r.ok ? r.text || '' : r.error || '').replace(/… O resto está na aba.*$/, '…');
    showBubble('reply', `${n}: ${t.length > 220 ? t.slice(0, 210) + '…' : t}`, 12000);
    setMood(r.ok ? 'happy' : 'cry', 4000);
    shape.classList.remove('flash');
    void shape.offsetWidth;
    shape.classList.add('flash');
  }
}
function iaScroll() {
  setTimeout(() => {
    const c = $('iaconvo');
    if (c) c.scrollTop = c.scrollHeight;
    const i = $('iaask');
    if (i && !i.disabled) i.focus();
  }, 30);
}
document.addEventListener('keydown', (e) => {
  if (e.target && (e.target as HTMLElement).id === 'iaask' && e.key === 'Enter') {
    e.preventDefault();
    void iaSend();
  }
});
document.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest?.<HTMLElement>('[data-ia]');
  if (b && !IA.busy) {
    IA.sel = b.dataset['ia'] || '';
    renderMain();
    iaScroll();
  }
});

// Conversa como num app de mensagens: cabeçalho em cima, mensagens no meio, barra de escrever embaixo
function vChat() {
  if (IA.voice) {
    IA.sel = IA.voice;
    return vIa(true);
  } // uma IA do PC está ativa: a Conversa vira o chat dela
  const L = chat.slice(-40);
  const hm2 = (d: string | number | Date) =>
    d
      ? new Date(d).toLocaleTimeString('pt-BR', {
          hour: '2-digit',
          minute: '2-digit',
        })
      : '';
  return `<div class="chathead"><span data-kobi="30">${bot(30)}</span><div class="ct"><b>${esc(kname())}</b><small>${busy ? 'digitando…' : KVoice.mode === 'talk' ? 'ouvindo…' : 'online'}</small></div>${chatChips()}<button class="btn sm" data-act="clearchat">Limpar</button><button class="btn sm" data-act="openchat" title="Abrir grande">↗</button></div>
    <div class="convo chatbox" id="convo">${L.length ? L.map((m) => `<div class="m ${m.role === 'user' ? 'u' : 'k'}">${m.mem ? `<span class="memtag" title="${esc(m.mem.join(' • '))}">🧠 Da memória inteligente · ${esc((m.mem[0] || '').length > 46 ? (m.mem[0] || '').slice(0, 45) + '…' : m.mem[0] || '')}</span>` : ''}${esc(m.text)}${m.at ? `<em>${hm2(m.at)}</em>` : ''}</div>`).join('') + (MEMFX && MEMFX.inChat ? memfxCardHTML() : busy ? '<div class="m k dots"><i></i><i></i><i></i></div>' : '') : `<div class="hint">Ainda não conversamos hoje. Diga oi! 👋</div>`}</div>
    ${sayingHTML()}<div class="acts" id="acts" style="display:none"></div>
    <div class="ask chatask"><input id="ask" data-key="ask" placeholder="${esc(askHint || 'Mensagem')}" autocomplete="off">
      <button class="rbtn mic${KVoice.mode === 'talk' ? ' on' : ''}" data-act="mic" title="Falar">${IC.mic}</button>
      <button class="rbtn send" data-act="send" title="Enviar">${IC.send}</button></div>`;
}
function vReminders() {
  const now = Date.now();
  const L = (S.reminders || []).slice().sort((a, b) => +new Date(a.when) - +new Date(b.when));
  const fut = L.filter((r) => +new Date(r.when) > now),
    past = L.filter((r) => +new Date(r.when) <= now).slice(-3);
  const fmtW = (d: string | number | Date) => {
    d = new Date(d);
    const t = new Date();
    const tm = new Date(t);
    tm.setDate(t.getDate() + 1);
    const day =
      d.toDateString() === t.toDateString()
        ? 'Hoje'
        : d.toDateString() === tm.toDateString()
          ? 'Amanhã'
          : d.toLocaleDateString('pt-BR', {
              weekday: 'short',
              day: '2-digit',
              month: '2-digit',
            });
    return day + ' · ' + hm(d);
  };
  return `<h1>Lembretes</h1><div class="sub">${fut.length ? 'Eu te aviso na hora certa ⏰' : 'Nenhum lembrete. Diga "me lembra de… às…"'}</div>
    <div class="minif"><input id="rtext" data-key="rtext" placeholder="Lembrar de…"><input id="rtime" data-key="rtime" type="time" style="max-width:110px"><button class="btn pri" data-act="radd">Criar</button></div>
    <div class="chips">${[
      [10, '10 min'],
      [30, '30 min'],
      [60, '1 hora'],
      [180, '3 horas'],
    ]
      .map(([m, l]) => `<button class="chip" data-rquick="${m}">${l}</button>`)
      .join('')}</div>
    <div class="scroll">${fut.map((r) => `<div class="row"><span style="font-size:18px">${r.alarm ? '⏰' : '🔔'}</span><div class="t">${esc(r.text)}<small>${fmtW(r.when)}</small></div><button class="rb" data-rsnooze="${r.id}" title="Adiar 10 min">+10</button><button class="rb" data-rdel="${r.id}" title="Apagar">✕</button></div>`).join('') || '<div class="empty">Tudo tranquilo por aqui 🙂</div>'}
    ${past.length ? '<div class="sub" style="margin-top:8px">Já passaram</div>' + past.map((r) => `<div class="row" style="opacity:.55"><span>✓</span><div class="t">${esc(r.text)}<small>${fmtW(r.when)}</small></div><button class="rb" data-rdel="${r.id}">✕</button></div>`).join('') : ''}</div>`;
}
const VIEWS: Record<string, () => string> = {
  ia: () => vIa(false),
  home: vHome,
  chat: vChat,
  reminders: vReminders,
  tasks: vTasks,
  habits: vHabits,
  timers: vTimers,
  music: vMusic,
  clip: vClip,
  routines: vRoutines,
  pc: vPc,
  pcscan: vPcScan,
  memory: vMemory,
  rec: vRec,
  notifs: vNotifs,
};
let lastMainHTML = '';
function renderMain() {
  if (volDrag) return;
  const ae = document.activeElement as HTMLInputElement | null;
  const keep =
    ae && ae.dataset && ae.dataset['key'] ? { k: ae.dataset['key'], a: ae.selectionStart } : null;
  const vals: Record<string, string> = {};
  main.querySelectorAll<HTMLInputElement>('[data-key]').forEach((el) => {
    vals[el.dataset['key'] as string] = el.value;
  });
  // listas que rolam (notificações, gravar tela): guarda a rolagem para não pular de volta pro topo ao redesenhar
  const keepScroll: Record<string, number> = {};
  for (const sel of ['.nhlist', '.rx']) {
    const el = main.querySelector<HTMLElement>(sel);
    if (el && el.scrollTop) keepScroll[sel] = el.scrollTop;
  }
  const html = (layout() === 'strip' ? stripNav() : '') + (VIEWS[view] as () => string)();
  if (html === lastMainHTML && main.childElementCount) {
    renderActs();
    look();
    return;
  }
  lastMainHTML = html;
  main.innerHTML = html;
  for (const sel of Object.keys(keepScroll)) {
    const el = main.querySelector<HTMLElement>(sel);
    if (el) el.scrollTop = keepScroll[sel] as number;
  }
  main.querySelectorAll<HTMLInputElement>('[data-key]').forEach((el) => {
    if (vals[el.dataset['key'] as string] != null)
      el.value = vals[el.dataset['key'] as string] as string;
  });
  if (keep) {
    const el = qs(main, `[data-key="${keep.k}"]`);
    if (el) {
      el.focus();
      try {
        el.setSelectionRange(keep.a, keep.a);
      } catch {
        // ignorado como no original
      }
    }
  }
  const cv = $('convo');
  if (cv) {
    cv.scrollTop = cv.scrollHeight;
    setTimeout(() => {
      cv.scrollTop = cv.scrollHeight;
    }, 380);
  }
  if (view === 'memory') mountMem();
  if (MEMFX && MEMFX.inChat) mountMemfx();
  renderActs();
  look();
}
function renderActs() {
  const a = $('acts');
  const i = $('ask');
  if (!a || !i) return;
  a.innerHTML = i.value.trim()
    ? `<button class="chip pri" data-act="send">💬 Perguntar ao ${esc(kname())}</button><button class="chip" data-act="claude">✨ Fazer no PC (Claude Code)</button><button class="chip" data-act="totask">＋ Tarefa</button><button class="chip" data-act="toremind">⏰ Lembrete</button>`
    : '';
}
function render() {
  if (!S) return;
  applyCfg();
  renderPill();
  if (open) {
    renderSideOnly();
    renderMain();
  }
}
function stripNav() {
  return `<div class="snav"><span data-kobi="26">${bot(26)}</span>${navOn()
    .filter(([k]) => k !== 'imm')
    .slice(0, 7)
    .map(
      ([k, l]) => `<button class="chip${view === k ? ' on' : ''}" data-view="${k}">${l}</button>`,
    )
    .join(
      '',
    )}<span style="flex:1"></span><button class="chip" data-act="panel" title="Configurações">⚙</button></div>`;
}
let autoGhost = false,
  PHONEMIC = false,
  DOWNLOAD: Download | null = null;
const fmtSize = (b: number) =>
  b >= 1e9
    ? (b / 1e9).toFixed(1).replace('.', ',') + ' GB'
    : b >= 1e6
      ? Math.round(b / 1e6) + ' MB'
      : Math.max(1, Math.round((b || 0) / 1e3)) + ' KB';
function dlHTML() {
  const d = DOWNLOAD as Download;
  const nm = d.label.length > 26 ? d.label.slice(0, 25) + '…' : d.label;
  if (d.done)
    return `<span class="live dl done"><span class="dli">✅</span><span class="nm">${esc(nm)}</span><span class="wt">baixado</span></span>`;
  const right =
    d.pct != null
      ? Math.round(d.pct) + '%'
      : fmtSize(d.bytes as number) +
        ((d.speed as number) > 1000 ? ' · ' + fmtSize(d.speed as number) + '/s' : '');
  return `<span class="live dl"><span class="dli">⬇️</span><span class="nm">${esc(nm)}</span>${d.pct != null ? `<span class="dlbar"><i style="width:${d.pct}%"></i></span>` : '<span class="dlbar ind"><i></i></span>'}<span class="wt">${right}</span></span>`;
} // uma janela (ex.: abas do Chrome) está embaixo do entalho: some sozinho
// 4.9.23: no canto (esquerdo/direito) fica escondido quando parado
const cornerOn = () => cfg().corner === 'left' || cfg().corner === 'right';
const ghostOn = () => !!(cfg().ghost || autoGhost || cornerOn());
function applyCfg() {
  document.documentElement.classList.toggle('skin-aurora', cfg().skin === 'aurora');
  document.body.classList.toggle('ghost', ghostOn());
  document.body.classList.toggle('island', cfg().style === 'island');
  document.documentElement.classList.toggle('tone-light', cfg().tone === 'light');
  document.body.classList.toggle('corner-l', cfg().corner === 'left');
  document.body.classList.toggle('corner-r', cfg().corner === 'right');
  document.body.classList.toggle('chint', cornerOn() && cfg().cornerHint !== 'none');
  const chc = cfg().cornerColor;
  if (chc) document.body.style.setProperty('--chc', chc);
  else document.body.style.removeProperty('--chc');
  document.body.classList.toggle('jarvis', jarvisStyle());
  jvLoop();
  document.body.dataset['layout'] = layout();
  const nAcc = cfg().accent || '#F2F4F8';
  document.documentElement.style.setProperty('--acc', nAcc);
  document.documentElement.style.setProperty('--acc-ink', contrastInk(nAcc));
  document.body.classList.toggle('noanim', !S.settings.kobi.anim);
}

/* ---------- abrir / fechar ---------- */
let overShape = false,
  closeT: Timeout | undefined = undefined,
  openT: Timeout | undefined = undefined,
  accepting: boolean | undefined = false;
function keepAccept() {
  const a = document.activeElement;
  return !!(a && a.id === 'qrepIn');
} // escrevendo a resposta rápida: segura o mouse
function setAccept(v?: boolean) {
  if (v !== accepting) {
    accepting = v;
    api.notchCmd('mouse', v);
  }
}
let doOpenT: Timeout | undefined = undefined;
function doOpen() {
  if (open) return;
  if (bubble || KVoice.speaking || busy) view = 'home';
  // a IA do PC está trabalhando: abrir o entalho leva direto para ela (passos ao vivo e o botão ■ para cancelar)
  if (IA.busy && IA.sel) {
    IA.voice = IA.sel;
    IA_FACE = IA.sel;
    renderKobis();
    view = 'chat';
  }
  // durante a animação de abrir, sem sombra/brilho (redesenhar a sombra grande a cada quadro é o que dava o "lagzinho")
  shape.classList.add('opening');
  clearTimeout(doOpenT);
  doOpenT = setTimeout(() => shape.classList.remove('opening'), 520);
  open = true;
  hideBubbleSilently();
  shape.classList.add('open');
  shape.style.removeProperty('--w');
  shape.style.removeProperty('--h');
  setAccept(true);
  if (view === 'pc')
    void api.sysinfo().then((x) => {
      sys = x as Sys;
      if (open && view === 'pc') renderMain();
    });
  render();
}
// texto comprido no entalho pequeno: vai deslizando para mostrar tudo
function fitTicker() {
  requestAnimationFrame(() => {
    const s = qs(bub, '.say');
    if (!s) return;
    s.classList.remove('run');
    const over = s.scrollWidth - s.clientWidth;
    if (over > 8) {
      s.innerHTML = '<span>' + s.innerHTML + '</span>';
      s.style.setProperty('--dist', -over - 10 + 'px');
      s.style.setProperty('--dur', Math.max(4, over / 38) + 's');
      s.classList.add('run');
    }
  });
}
function hideBubbleSilently() {
  bubble = null;
  clearTimeout(bubbleT);
  shape.classList.remove('talk', 'card');
}
let lastKey = 0;
document.addEventListener(
  'keydown',
  () => {
    lastKey = Date.now();
  },
  true,
);
// 4.9.25: arrastando um controle deslizante (volume), não fecha no meio do arraste
let SLIDING = false;
function leaveClose(): void {
  clearTimeout(closeT);
  closeT = setTimeout(() => {
    if (!overShape) doClose();
    if (!open && (!bubble || !keepAccept())) setAccept(false);
  }, cfg().closeDelay || 450);
}
document.addEventListener(
  'pointerdown',
  (e) => {
    if ((e.target as Element | null)?.matches?.('input[type=range]')) SLIDING = true;
  },
  true,
);
window.addEventListener(
  'pointerup',
  () => {
    if (!SLIDING) return;
    SLIDING = false;
    if (!overShape && open) leaveClose();
  },
  true,
);
// só vale o "mouse fora" do main se o mouse já esteve dentro do painel aberto (aberto por atalho ou voz não fecha só)
let mouseInOpen = false;
document.addEventListener(
  'mousemove',
  () => {
    if (open && overShape) mouseInOpen = true;
  },
  true,
);
api.onNotch((p) => {
  if (!(p as NotchMsg).away || !open || SLIDING || DROP || !mouseInOpen) return;
  overShape = false;
  shape.classList.remove('hov');
  clearTimeout(openT);
  doClose();
  if (!open && (!bubble || !keepAccept())) setAccept(false);
});
// canto: o main avisa que o mouse encostou; se ele não entrar na janela, volta a esconder sozinho
let cwT: Timeout | undefined,
  cwMoved = false;
document.addEventListener(
  'mousemove',
  () => {
    cwMoved = true;
  },
  true,
);
function cornerSleep(): void {
  if (cwMoved) return;
  if (bubble || NOTIF) {
    cwT = setTimeout(cornerSleep, 1500);
    return;
  }
  overShape = false;
  clearTimeout(openT);
  shape.classList.remove('hov');
  doClose();
  setAccept(false);
}
api.onNotch((p) => {
  if (!(p as NotchMsg).cornerWake || open || overShape) return;
  overShape = true;
  setAccept(true);
  clearTimeout(closeT);
  shape.classList.add('hov');
  cwMoved = false;
  clearTimeout(cwT);
  cwT = setTimeout(cornerSleep, 1400);
  if (cfg().open === 'hover')
    openT = setTimeout(() => {
      if (!bubble) doOpen();
    }, cfg().hoverDelay || 120);
});
function doClose(force?: boolean) {
  if (!open || (DROP && !force) || SHELF.busy) return;
  if (!force && SLIDING) return;
  const ae = document.activeElement as HTMLInputElement | null;
  // só segura aberto se você está digitando algo agora (e o mouse saiu há pouco)
  if (!force && ae && ae.tagName === 'INPUT' && ae.value && Date.now() - lastKey < 4000) {
    clearTimeout(closeT);
    closeT = setTimeout(() => {
      if (!overShape) doClose();
    }, 4000);
    return;
  }
  open = false;
  mouseInOpen = false;
  shape.classList.remove('open');
  if (ae && ae.blur) ae.blur();
  api.notchCmd('blur');
  renderPill();
  // fechou no meio da conversa: mostra o que está acontecendo no balão
  if (KVoice.speaking && lastSaid) showBubble('reply', lastSaid);
  else if (KVoice.mode === 'talk') showBubble('listen', '');
}
document.addEventListener('mousemove', (e) => {
  const r = shape.getBoundingClientRect();
  let inside =
    e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
  // invisível e parado: não atrapalha as abas do navegador; só acorda encostando o mouse bem no topo da tela
  // (quando tem algo na tela — notificação, timer, download… — o mouse funciona normal)
  if (
    inside &&
    ghostOn() &&
    !open &&
    !bubble &&
    !overShape &&
    !NOTIF &&
    !shape.classList.contains('alive') &&
    (cornerOn() || e.clientY > 3) // no canto quem acorda é o cantinho (cornerWake)
  )
    inside = false;
  // no canto a pílula fica em cima do app de baixo: passar o mouse ali não acorda
  if (inside && cornerOn() && !open && !bubble && !overShape && !NOTIF) inside = false;
  // acordou pela lateral: continua aberto enquanto o mouse vai da lateral até o entalho
  if (
    !inside &&
    cornerOn() &&
    overShape &&
    !open &&
    e.clientY <= r.bottom + 40 &&
    (cfg().corner === 'left' ? e.clientX <= r.right + 20 : e.clientX >= r.left - 20)
  )
    inside = true;
  if (kPlay) return;
  const wasHov = shape.classList.contains('hov');
  shape.classList.toggle('hov', inside);
  // gravando a tela: passar o mouse mostra o tempo e os botões (não abre o app; segurar abre)
  if (REC && REC.on && !open && !NOTIF) {
    if (wasHov !== inside) renderPill();
    if (inside && !overShape) {
      overShape = true;
      setAccept(true);
      clearTimeout(closeT);
    } else if (!inside && overShape) {
      overShape = false;
      closeT = setTimeout(() => {
        if (!open && (!bubble || !keepAccept())) setAccept(false);
      }, cfg().closeDelay || 450);
    }
    return;
  }
  // notificação na tela: passar o mouse só segura a mensagem (não abre o app); clicar abre a conversa no app dela
  if (NOTIF && !open) {
    if (inside && !overShape) {
      overShape = true;
      setAccept(true);
      clearTimeout(closeT);
      clearTimeout(notifT);
    } else if (!inside && overShape) {
      overShape = false;
      clearTimeout(notifT);
      notifT = setTimeout(nextNotif, 2500);
      closeT = setTimeout(() => {
        if (!open && !bubble && !NOTIF) setAccept(false);
      }, 450);
    }
    return;
  }
  if (inside && !overShape) {
    overShape = true;
    setAccept(true);
    clearTimeout(closeT);
    if (cfg().open === 'hover')
      openT = setTimeout(() => {
        if (!bubble) doOpen();
      }, cfg().hoverDelay || 120);
  } else if (!inside && overShape) {
    overShape = false;
    clearTimeout(openT);
    closeT = setTimeout(() => {
      doClose();
      if (!open && (!bubble || !keepAccept())) setAccept(false);
    }, cfg().closeDelay || 450);
  }
});
document.addEventListener('mouseleave', () => {
  overShape = false;
  if (cornerOn()) shape.classList.remove('hov');
  clearTimeout(openT);
  closeT = setTimeout(() => {
    doClose();
    if (!open && (!bubble || !keepAccept())) setAccept(false);
  }, cfg().closeDelay || 450);
});
shape.addEventListener('click', (e) => {
  if (KVoice.speaking && !open && (e.target as HTMLElement).closest<HTMLElement>('[data-kobi]')) {
    stopTalking();
    return;
  }
  if (NOTIF && !open) return; // clique na notificação abre a mensagem (tratado em notifopen), não o app do Kobi
  // com o balão aberto ele não abre o app inteiro: só pelo botãozinho ⌄ embaixo (passar o mouse ou clicar)
  if (bubble && !open) return;
  if (REC && REC.on && !open) return; // gravando: clique rápido não abre (segurar abre)
  if (!open && cfg().open === 'click' && !(e.target as HTMLElement).closest<HTMLElement>('button'))
    doOpen();
});
// gravando: segurar o entalho ~0,5 s abre a tela inteira na aba Gravar tela
let recHold: Timeout | undefined;
document.addEventListener(
  'pointerdown',
  (e) => {
    const t = e.target as HTMLElement;
    if (
      e.button !== 0 ||
      !REC.on ||
      open ||
      !t.closest ||
      !t.closest('#shape') ||
      t.closest('button, [data-kobi]')
    )
      return;
    shape.classList.add('recheld');
    clearTimeout(recHold);
    recHold = setTimeout(() => {
      recHold = undefined;
      shape.classList.remove('recheld');
      if (nDrag && nDrag.on) return;
      nDrag = null;
      view = 'rec';
      doOpen();
    }, 550);
  },
  true,
);
const recHoldEnd = () => {
  if (recHold) {
    clearTimeout(recHold);
    recHold = undefined;
  }
  shape.classList.remove('recheld');
};
document.addEventListener('pointerup', recHoldEnd, true);
document.addEventListener('pointercancel', recHoldEnd, true);
document.addEventListener(
  'pointermove',
  () => {
    if (recHold && nDrag && nDrag.on) recHoldEnd();
  },
  true,
);
// passar o mouse no ⌄ do balão abre o app inteiro
let bexpT: Timeout | undefined = undefined;
document.addEventListener('mouseover', (e) => {
  if (
    (e.target as HTMLInputElement).closest &&
    (e.target as HTMLElement).closest<HTMLElement>('.bexp') &&
    !open
  ) {
    clearTimeout(bexpT);
    bexpT = setTimeout(() => {
      if (!open) {
        view = 'home';
        doOpen();
      }
    }, 280);
  }
});
document.addEventListener('mouseout', (e) => {
  if (
    (e.target as HTMLInputElement).closest &&
    (e.target as HTMLElement).closest<HTMLElement>('.bexp')
  )
    clearTimeout(bexpT);
});
/* ---------- segurar e arrastar o entalho (ex.: para o monitor 2) ----------
   Fechado: segura em qualquer lugar do entalho (menos no Kobi, que é a brincadeira). Aberto: segura na faixa de cima.
   Ao soltar, ele gruda no topo do monitor onde você soltou e lembra dali para frente. */
let nDrag: { x: number; y: number; on: boolean } | null = null,
  nDragged = 0;
document.addEventListener(
  'pointerdown',
  (e) => {
    if (e.button !== 0 || kPlay || !(e.target as HTMLInputElement).closest) return;
    if (
      !(e.target as HTMLElement).closest<HTMLElement>('#shape') ||
      (e.target as HTMLElement).closest<HTMLElement>(
        '[data-kobi], button, input, select, textarea, a, .vol, canvas, [data-act], [data-view], .convo, .more',
      )
    )
      return;
    const r = shape.getBoundingClientRect();
    if (open && e.clientY - r.top > 40) return;
    nDrag = { x: e.clientX, y: e.clientY, on: false };
  },
  true,
);
document.addEventListener('pointermove', (e) => {
  if (!nDrag || nDrag.on) return;
  if (cfg().lockPos) {
    nDrag = null;
    return;
  } // "Travar o entalho no lugar" (Configurações → Entalho)
  if (Math.hypot(e.clientX - nDrag.x, e.clientY - nDrag.y) < 24) return;
  nDrag.on = true;
  nDragged = Date.now();
  clearTimeout(openT);
  document.body.classList.add('ndrag');
  api.notchCmd('drag');
});
document.addEventListener(
  'pointerup',
  () => {
    if (nDrag && nDrag.on) nDragged = Date.now();
    nDrag = null;
  },
  true,
);
// depois de arrastar, o clique de soltar não abre nada
document.addEventListener(
  'click',
  (e) => {
    if (Date.now() - nDragged < 400) {
      e.stopPropagation();
      e.preventDefault();
    }
  },
  true,
);
/* ---------- brincar com o Kobi: arrastar pela tela toda (ele volta de escada, balão ou pulando) e dar tapinhas ---------- */
let kd: KDrag | null = null,
  kPlay = false;
document.addEventListener('pointerdown', (e) => {
  const k =
    (e.target as HTMLInputElement).closest &&
    (e.target as HTMLElement).closest<HTMLElement>('.me [data-kobi], #pill [data-kobi]');
  if (!k || e.button !== 0 || kPlay) return;
  e.preventDefault();
  kd = {
    el: k,
    x0: e.clientX,
    y0: e.clientY,
    clone: null,
    id: e.pointerId,
    x: e.clientX,
    y: e.clientY,
  };
  try {
    document.documentElement.setPointerCapture(e.pointerId);
  } catch {
    // ignorado como no original
  }
});
document.addEventListener('pointermove', async (e) => {
  if (!kd) return;
  kd.vx = (e.clientX - kd.x) / Math.max(1, e.timeStamp - (kd.t || e.timeStamp - 16));
  kd.vy = (e.clientY - kd.y) / Math.max(1, e.timeStamp - (kd.t || e.timeStamp - 16));
  kd.t = e.timeStamp;
  kd.x = e.clientX;
  kd.y = e.clientY;
  if (!kd.clone && Math.hypot(e.clientX - kd.x0, e.clientY - kd.y0) > 6) {
    kPlay = true;
    document.body.classList.add('kplay');
    kd.clone = document.createElement('div');
    kd.clone.className = 'kdrag';
    kd.clone.innerHTML = bot(54, 'surprised');
    document.body.appendChild(kd.clone);
    kd.el.style.visibility = 'hidden';
    setMood('surprised');
    if (open) {
      doClose(true);
      accepting = true;
      api.notchCmd('mouse', true);
    } // painel fecha, fica só o entalho
    // a janela cobre a tela toda enquanto brinca
    const before = kd.el.getBoundingClientRect();
    const r = await api.notchCmd('play', true);
    document.body.classList.add('playing');
    if (r && typeof (r as { ox?: number }).ox === 'number')
      document.documentElement.style.setProperty('--ox', (r as { ox: number }).ox + 'px');
    if (kd) {
      const after = kd.el.getBoundingClientRect();
      kd.shiftX = after.left - before.left;
    }
  }
  if (kd && kd.clone) {
    kd.clone.style.left = kd.x - 27 + (kd.shiftX || 0) * 0 + 'px';
    kd.clone.style.top = kd.y - 27 + 'px';
    kd.clone.style.transform = `rotate(${Math.max(-25, Math.min(25, (kd.x - kd.x0) / 8))}deg)`;
  }
  if (kd && e.buttons === 0 && e.pointerType === 'mouse') kdEnd();
});
let kdWatch: ReturnType<typeof setInterval> | undefined;
function kdEnd() {
  if (!kd) return;
  const d = kd;
  kd = null;
  clearInterval(kdWatch);
  kdWatch = undefined;
  try {
    document.documentElement.releasePointerCapture(d.id as number);
  } catch {
    // ignorado como no original
  }
  if (!d.clone) {
    slap(d.el);
    return;
  }
  goHome(d);
}
document.addEventListener('pointerup', () => kdEnd());
document.addEventListener('pointercancel', () => kdEnd());
document.documentElement.addEventListener('lostpointercapture', () =>
  setTimeout(() => {
    if (kd && kd.clone)
      void api.notchCmd('btn').then((down) => {
        if (down === false) kdEnd();
      });
  }, 50),
);
document.addEventListener('pointerdown', () => {
  if (!kd) return;
  clearInterval(kdWatch);
  kdWatch = setInterval(async () => {
    if (!kd) {
      clearInterval(kdWatch);
      kdWatch = undefined;
      return;
    }
    if (!kd.clone) return;
    const down = await api.notchCmd('btn');
    if (down === false) kdEnd();
  }, 150);
});
const sleep = (ms?: number) => new Promise((r) => setTimeout(r, ms));
function anim(dur: number, step: (p: number) => void) {
  return new Promise<void>((res) => {
    const t0 = performance.now();
    const f = (t: number) => {
      const p = Math.min(1, (t - t0) / dur);
      step(p);
      if (p < 1) requestAnimationFrame(f);
      else res();
    };
    requestAnimationFrame(f);
  });
}
async function goHome(d: KDrag) {
  const cl = d.clone as HTMLElement;
  const tgt = qs(document, '#pill [data-kobi]') || d.el;
  const home = tgt.getBoundingClientRect();
  const tsz = home.width || 26;
  const hx = home.left + tsz / 2 - 27,
    hy = home.top + tsz / 2 - 27;
  let x = parseFloat(cl.style.left) || d.x - 27,
    y = parseFloat(cl.style.top) || d.y - 27;
  const dist = Math.hypot(x - hx, y - hy);
  const set = (nx: string | number, ny: string | number, rot: number) => {
    cl.style.left = nx + 'px';
    cl.style.top = ny + 'px';
    cl.style.transform = `rotate(${rot || 0}deg)`;
  };
  // jogou forte para baixo: cai no chão da tela, fica tontinho e depois volta
  if ((d.vy || 0) > 1.1 && y < innerHeight - 140) {
    const floor = Math.min(innerHeight, screen.availHeight) - 60;
    cl.innerHTML = bot(54, 'surprised');
    const y0 = y,
      x0 = x,
      vx = Math.max(-1.5, Math.min(1.5, d.vx || 0));
    await anim(Math.min(900, 300 + (floor - y0) * 0.9), (p: number) =>
      set(x0 + vx * 300 * p, y0 + (floor - y0) * p * p, p * 90),
    );
    x = x0 + vx * 300;
    y = floor;
    await anim(260, (p: number) => set(x, floor - Math.sin(p * Math.PI) * 26, 90)); // quiquinho
    cl.innerHTML = bot(54, 'cry') + '<span class="prop" style="top:-14px;font-size:18px">💫</span>';
    set(x, floor, 90);
    toastNotch('😵 Caiu no chão!');
    await sleep(1800);
    cl.innerHTML = bot(54, 'happy');
    await anim(300, (p: number) => set(x, floor, 90 * (1 - p)));
  }
  if (Math.hypot(x - hx, y - hy) < 160) {
    cl.innerHTML = bot(54, 'happy');
    await anim(450, (p: number) => {
      const q = 1 - Math.pow(1 - p, 3);
      set(x + (hx - x) * q, y + (hy - y) * q, 0);
    });
  } else {
    const kind = ['ladder', 'ship', 'balloon', 'hop'][homeN++ % 4] as string; // cada volta é de um jeito
    toastNotch(
      {
        ladder: '🪜 subindo a escada…',
        balloon: '🎈 voltando de balão…',
        hop: '🏃 voltando pulando…',
        ship: '🛸 chamando a nave…',
      }[kind],
    );
    cl.innerHTML = bot(54, 'cool');
    if (kind === 'ladder') {
      // anda até embaixo do entalho, a escada desce e ele sobe degrau por degrau
      const lx = hx + 10;
      await anim(Math.min(900, Math.abs(x - lx) * 2 + 200), (p: number) =>
        set(x + (lx - x) * p, y + Math.sin(p * Math.PI * 6) * -3, Math.sin(p * Math.PI * 6) * 6),
      );
      x = lx;
      const top = hy + 54;
      const lad = document.createElement('div');
      lad.className = 'ladder';
      lad.style.left = x + 10 + 'px';
      lad.style.top = top + 'px';
      lad.style.height = Math.max(0, y - top + 54) + 'px';
      document.body.appendChild(lad);
      await sleep(380);
      const steps = Math.max(3, Math.round((y - hy) / 16));
      for (let i = 0; i < steps; i++) {
        const y0 = y - (y - hy) * (i / steps),
          y1 = y - (y - hy) * ((i + 1) / steps);
        await anim(110, (p: number) =>
          set(x + (i % 2 ? 2 : -2), y0 + (y1 - y0) * p - Math.sin(p * Math.PI) * 3, i % 2 ? 6 : -6),
        );
      }
      lad.classList.add('out');
      setTimeout(() => lad.remove(), 400);
    } else if (kind === 'ship') {
      // a nave desce, faz o raio, puxa o Kobi e leva de volta pro entalho
      const ship = document.createElement('div');
      ship.className = 'ship';
      ship.innerHTML = '<span>🛸</span><i class="beam"></i>';
      document.body.appendChild(ship);
      const sx0 = x + 27,
        sy0 = -60,
        sy1 = Math.max(40, y - 110);
      const place = (sx: number, sy: string | number) => {
        ship.style.left = sx - 30 + 'px';
        ship.style.top = sy + 'px';
      };
      await anim(700, (p: number) => place(sx0 + Math.sin(p * 6) * 10, sy0 + (sy1 - sy0) * p));
      ship.classList.add('on');
      await anim(650, (p: number) => set(x, y - (y - (sy1 + 46)) * p, Math.sin(p * 20) * 8));
      y = sy1 + 46;
      ship.classList.remove('on');
      await anim(Math.min(1400, 500 + dist), (p: number) => {
        const q = p * p * (3 - 2 * p);
        const nx = x + (hx - x) * q,
          ny = y + (hy - y) * q;
        place(nx + 27, ny - 46);
        set(nx, ny, 0);
      });
      ship.classList.add('bye');
      setTimeout(() => ship.remove(), 500);
    } else if (kind === 'balloon') {
      const b = document.createElement('span');
      b.className = 'prop';
      b.textContent = '🎈';
      cl.appendChild(b);
      const dur = Math.min(3200, 900 + dist * 2.2);
      await anim(dur, (p: number) => {
        const q = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
        set(
          x + (hx - x) * q + Math.sin(p * Math.PI * 4) * 18 * (1 - p),
          y + (hy - y) * q,
          Math.sin(p * Math.PI * 4) * 8 * (1 - p),
        );
      });
    } else {
      const hops = Math.max(2, Math.round(dist / 130));
      let sx = x,
        sy = y;
      for (let i = 1; i <= hops; i++) {
        const tx = x + (hx - x) * (i / hops),
          ty = y + (hy - y) * (i / hops),
          fx = sx,
          fy = sy;
        await anim(330, (p: number) =>
          set(fx + (tx - fx) * p, fy + (ty - fy) * p - Math.sin(p * Math.PI) * 50, (p - 0.5) * 30),
        );
        sx = tx;
        sy = ty;
      }
    }
    void api.xp; // no original: "api.xp && 0" (não faz nada)
  }
  await anim(220, (p: number) => {
    cl.style.transform = `scale(${1 - (1 - tsz / 54) * p})`;
  }); // encolhe para o tamanho do entalho
  cl.remove();
  document.body.classList.remove('kplay');
  const me = qs(document, '.me [data-kobi]');
  if (me) me.style.visibility = '';
  d.el.style.visibility = '';
  setMood('happy', 2500);
  await api.notchCmd('play', false);
  document.body.classList.remove('playing');
  document.documentElement.style.removeProperty('--ox');
  kPlay = false;
}
// tapinhas: se bater muitas vezes ele fica vermelho de raiva por 1 minuto
let rageCount = 0,
  slapN = 0,
  slaps: number[] = [],
  rageUntil = 0,
  rageT: Timeout | undefined = undefined,
  homeN = Math.floor(Math.random() * 4),
  mouseAt: { x: number; y: number; sx?: number; sy?: number } = { x: 0, y: 0 };
document.addEventListener(
  'mousemove',
  (e) => {
    mouseAt = { x: e.clientX, y: e.clientY, sx: e.screenX, sy: e.screenY };
  },
  true,
);
// estressou demais: vira um monstrão, puxa o seu mouse para o meio da tela e come ele (some por 10 s)
const ARROW =
  '<svg viewBox="0 0 24 24" width="26" height="26"><path d="M4 2l15 10-7 1.2 4 7.5-2.6 1.3-4-7.6L4 19z" fill="#fff" stroke="#000" stroke-width="1.4" stroke-linejoin="round"/></svg>';
async function eatMouse() {
  if (kPlay) return;
  kPlay = true;
  document.body.classList.add('kplay');
  const homeEl = qs(document, '.me [data-kobi]') || qs(document, '#pill [data-kobi]');
  const r = await api.notchCmd('play', true);
  document.body.classList.add('playing');
  if (r && typeof (r as { ox?: number }).ox === 'number')
    document.documentElement.style.setProperty('--ox', (r as { ox: number }).ox + 'px');
  await sleep(80);
  api.notchCmd('mouse', true);
  const W = innerWidth,
    H = innerHeight,
    cx = W / 2,
    cy = H / 2;
  const sx = mouseAt.sx != null ? mouseAt.sx - window.screenX : cx,
    sy = mouseAt.sy != null ? mouseAt.sy - window.screenY : cy;
  const home = (homeEl || document.body).getBoundingClientRect();
  document.body.classList.add('nomouse');
  api.notchCmd('cursor', { lock: true, ms: 30000 });
  const fc = document.createElement('div');
  fc.className = 'fakecur';
  fc.innerHTML = ARROW;
  document.body.appendChild(fc);
  const SZ = 150;
  const m = document.createElement('div');
  m.className = 'monster2';
  m.innerHTML = bot(SZ, 'angry');
  document.body.appendChild(m);
  const setM = (x: number, y: number, sc: number, rx: number, ry: number, rot: number) => {
    m.style.left = x - SZ / 2 + 'px';
    m.style.top = y - SZ / 2 + 'px';
    m.style.transform = `scale(${sc * (rx || 1)}, ${sc * (ry || 1)}) rotate(${rot || 0}deg)`;
  };
  const setC = (x: string | number, y: string | number, s: number, o: string | number) => {
    fc.style.left = x + 'px';
    fc.style.top = y + 'px';
    fc.style.transform = `scale(${s})`;
    fc.style.opacity = String(o);
  };
  toastNotch('👹 Agora eu vou comer o seu mouse!');
  const s0 = 54 / SZ,
    hx = home.left + 27,
    hy = home.top + 27;
  // 1) caça: você foge com o ponteiro (bem devagar) e ele corre atrás crescendo até alcançar
  let px = sx,
    py = sy,
    kx = hx,
    ky = hy,
    ks = s0;
  const t0 = performance.now();
  const isMac = /Mac/.test(navigator.platform);
  const onMove = (ev: MouseEvent) => {
    const dx = isMac ? ev.movementX * 2 : ev.clientX - cx,
      dy = isMac ? ev.movementY * 2 : ev.clientY - cy;
    if (Math.abs(dx) > 400 || Math.abs(dy) > 400) return;
    px = Math.max(10, Math.min(W - 30, px + dx * 0.32));
    py = Math.max(10, Math.min(H - 30, py + dy * 0.32));
  };
  document.addEventListener('mousemove', onMove, true);
  toastNotch('🏃 Fuja com o mouse! Ele está devagar…');
  await new Promise<void>((res) => {
    let last = performance.now();
    const f = (t: number) => {
      const dt = Math.min(50, t - last) / 1000;
      last = t;
      const el = (t - t0) / 1000;
      ks = Math.min(1.6, s0 + el * 1.1);
      const sp = 230 + el * 25; // ele vai acelerando aos pouquinhos
      const tx = px + 10,
        ty = py - 10;
      const dx = tx - kx,
        dy = ty - ky,
        dd = Math.hypot(dx, dy) || 1;
      kx += (dx / dd) * Math.min(dd, sp * dt);
      ky += (dy / dd) * Math.min(dd, sp * dt);
      setM(
        kx,
        ky,
        ks,
        1 + Math.sin(t / 60) * 0.05,
        1 - Math.sin(t / 60) * 0.05,
        Math.sin(t / 90) * 8,
      );
      setC(px, py, 1, 1);
      if ((dd < 40 * ks && el > 0.8) || el > 12) {
        res();
        return;
      }
      requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  });
  document.removeEventListener('mousemove', onMove, true);
  // 2) pegou! abre a boca e engole o ponteiro
  const mx = kx,
    my = ky;
  m.innerHTML = bot(SZ, 'surprised') + '<span class="roar">PEGUEI!</span>';
  await anim(500, (p: number) => {
    setM(mx, my, ks + p * 0.3, 1 + Math.sin(p * 40) * 0.04, 1, 0);
    setC(px + (mx - 13 - px) * p, py + (my - py) * p, 1 - p * 0.8, 1 - p * 0.7);
  });
  fc.style.opacity = '0';
  // 3) mastiga com gosto
  const crumbs = setInterval(() => {
    for (let i = 0; i < 3; i++) {
      const k = document.createElement('span');
      k.className = 'crumb';
      k.textContent = ['✦', '·', '•', '▪'][i % 4] as string;
      k.style.left = mx + (Math.random() - 0.5) * 90 + 'px';
      k.style.top = my + 30 + 'px';
      k.style.setProperty('--dx', (Math.random() - 0.5) * 160 + 'px');
      document.body.appendChild(k);
      setTimeout(() => k.remove(), 900);
    }
  }, 160);
  const chew = document.createElement('div');
  chew.className = 'chewtxt';
  chew.textContent = 'NHAM NHAM NHAM';
  chew.style.left = mx - 90 + 'px';
  chew.style.top = my - 150 + 'px';
  document.body.appendChild(chew);
  for (let i = 0; i < 12; i++) {
    m.innerHTML = bot(SZ, i % 2 ? 'laugh' : 'surprised');
    await anim(170, (p: number) => {
      const sq = Math.sin(p * Math.PI) * 0.12;
      setM(mx, my + Math.sin(p * Math.PI) * 6, 1.85, 1 + sq, 1 - sq, i % 2 ? 3 : -3);
    });
  }
  clearInterval(crumbs);
  chew.textContent = 'GULP! 😋';
  m.innerHTML = bot(SZ, 'love');
  await anim(500, (p: number) => setM(mx, my, 1.85 + Math.sin(p * Math.PI) * 0.25, 1, 1, 0));
  chew.textContent = '*arroto* … delícia!';
  await sleep(900);
  chew.remove();
  // 4) volta pequeninho pro entalho; o mouse continua sumido até completar 10 s
  m.innerHTML = bot(SZ, 'cool');
  await anim(900, (p: number) => {
    const q = p * p;
    setM(mx + (hx - mx) * q, my + (hy - my) * q, 1.85 + (s0 - 1.85) * q, 1, 1, 0);
  });
  m.remove();
  document.body.classList.remove('kplay');
  setMood('laugh', 3000);
  const left = setInterval(() => toastNotch('🖱️ Mouse na minha barriga… já devolvo'), 1500);
  await sleep(Math.max(0, 10000 - 500 - 2040 - 500 - 900 - 900));
  clearInterval(left);
  // 5) cospe o mouse de volta no meio da tela
  fc.style.opacity = '1';
  const nb = qs(document, '#pill [data-kobi], .me [data-kobi]');
  const pr = nb ? nb.getBoundingClientRect() : { left: cx, top: 0 };
  await anim(700, (p: number) =>
    setC(
      pr.left + (cx - 13 - pr.left) * p,
      pr.top + 20 + (cy - pr.top - 20) * p - Math.sin(p * Math.PI) * 80,
      0.4 + 0.6 * p,
      1,
    ),
  );
  api.notchCmd('cursor', { lock: false });
  document.body.classList.remove('nomouse');
  fc.remove();
  toastNotch('😋 Pronto, devolvi seu mouse!');
  await api.notchCmd('play', false);
  document.body.classList.remove('playing');
  document.documentElement.style.removeProperty('--ox');
  kPlay = false;
  accepting = !!(open || bubble);
  api.notchCmd('mouse', accepting);
}
function slap(el: HTMLElement) {
  el.classList.remove('slap');
  void el.offsetWidth;
  el.classList.add('slap');
  const now = Date.now();
  slaps = slaps.filter((t) => now - t < 6000);
  slaps.push(now);
  if (slaps.length >= 5 && now > rageUntil) {
    rageUntil = now + 60000;
    slaps = [];
    document.body.classList.add('rage');
    setMood('angry');
    toastNotch('😤 Agora fiquei bravo! Me deixa 1 minuto!');
    rageCount++;
    if (rageCount >= 1) setTimeout(eatMouse, 900);
    clearTimeout(rageT);
    rageT = setTimeout(() => {
      document.body.classList.remove('rage');
      rageUntil = 0;
      setMood('happy', 3000);
      toastNotch('😌 Tá bom, passou a raiva.');
    }, 60000);
    return;
  }
  if (now < rageUntil) {
    setMood('angry');
    return;
  }
  const moods = ['surprised', 'cry', 'angry', 'laugh'];
  setMood(moods[slapN++ % moods.length], 1600);
  toastNotch(['Ai! 😵', 'Ei! Isso dói! 😤', 'Hihi, cócegas! 😆', 'Para com isso! 🙈'][slapN % 4]);
}
setInterval(() => {
  // fumacinha de raiva
  if (Date.now() > rageUntil) return;
  const k = qs(document, '#pill [data-kobi], .me [data-kobi]');
  if (!k) return;
  const r = k.getBoundingClientRect();
  const s = document.createElement('span');
  s.className = 'rage-steam';
  s.textContent = '💢';
  s.style.left = r.right - 8 + 'px';
  s.style.top = r.top - 4 + 'px';
  s.style.position = 'fixed';
  document.body.appendChild(s);
  setTimeout(() => s.remove(), 1300);
}, 1500);
// no original, a propriedade `t` da função toastNotch
let toastT: Timeout | undefined;
function toastNotch(t?: string | null) {
  const s = qs(document, '.me span:not([data-kobi])');
  if (!s) return;
  s.textContent = t as string;
  clearTimeout(toastT);
  toastT = setTimeout(() => {
    if (open) renderSideOnly();
  }, 2200);
}
window.addEventListener('blur', () => {
  if (!overShape) {
    doClose();
    if (!open && !bubble) setAccept(false);
  }
});
function stopTalking() {
  stoppedTalking = true;
  stopSeq();
  if (!open && bubble && bubble.kind !== 'listen') hideBubble();
  lastSaid = '';
  if (sayingText) {
    sayingText = '';
    if (open && view === 'home') setTimeout(renderMain, 0);
  }
  KVoice.stop();
  document.body.classList.remove('speaking');
  if (mood === 'talk') setMood('happy', 2000);
}
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && KVoice.speaking) {
    stopTalking();
    return;
  }
  if (e.key === 'Escape') {
    const i = $('ask');
    if (i) i.value = '';
    KVoice.cancel();
    hideBubble();
    doClose(true);
    setAccept(false);
  }
});

/* ---------- ações ---------- */
async function promptRemind(text: string) {
  const d = new Date(Date.now() + 3600e3);
  d.setMinutes(0, 0, 0);
  const v = (await api.prompt({
    title: 'Novo lembrete',
    icon: 'bell',
    fields: [
      { key: 'text', label: 'O que lembrar?', value: text },
      {
        key: 'when',
        label: 'Quando',
        type: 'datetime-local',
        value: `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}`,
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
    submit: 'Criar',
  })) as Record<string, string> | null;
  if (v && v.text) {
    await api.action('reminder.add', {
      text: v.text,
      when: new Date(v.when as string).toISOString(),
      alarm: v.alarm === 'alarm',
    } as never);
    return true;
  }
  return false;
}
document.addEventListener('click', async (e) => {
  const b =
    (e.target as HTMLElement).closest<HTMLElement>('button') ||
    (e.target as HTMLElement).closest<HTMLElement>('[data-act="notifopen"]') ||
    (e.target as HTMLElement).closest<HTMLElement>('[data-act="updgo"]') ||
    (e.target as HTMLElement).closest<HTMLElement>('.convo[data-view]');
  if (!b) return;
  const d = b.dataset;
  if (d.view === 'imm') {
    api.immOpen();
    doClose(true);
    return;
  } // modo imersivo: abre a tela cheia (o entalho fecha e fica por cima)
  if (d.view) {
    view = d.view;
    if (view === 'music') loadMusicExtras();
    if (view === 'clip') {
      clipList = (await api.getClips()) as string[];
      void loadShelf();
    }
    if (view === 'pc')
      void api.sysinfo().then((x) => {
        sys = x as Sys;
        if (view === 'pc') renderMain();
      });
    renderSideOnly();
    renderMain();
    return;
  }
  if (d.rdel) {
    api.action('reminder.remove', { id: d.rdel });
    return;
  }
  if (d.rsnooze) {
    api.action('reminder.snooze', { id: d.rsnooze, minutes: 10 });
    return;
  }
  if (d.rquick) {
    const i = $('rtext');
    const t = (i && i.value.trim()) || 'Lembrete';
    api.action('reminder.add', {
      text: t,
      when: new Date(Date.now() + Number(d.rquick) * 60000).toISOString(),
    });
    if (i) i.value = '';
    setMood('success', 2000);
    return;
  }
  if (d.done) {
    api.action('task.toggle', { id: d.done });
    setMood('success', 2500);
    return;
  }
  if (d.hab) {
    api.action('habit.inc', { id: d.hab, delta: Number(d.d) });
    if (Number(d.d) > 0) setMood('happy', 2000);
    return;
  }
  if (d.tquick) {
    const n = ($('tname') || {}).value || '';
    api.action('timer.add', {
      name: n || `${d.tquick} min`,
      minutes: Number(d.tquick),
    });
    return;
  }
  if (d.tt) {
    api.action('timer.toggle', { id: d.tt });
    return;
  }
  if (d.tx) {
    api.action('timer.remove', { id: d.tx });
    return;
  }
  // botões − / + do player: só o volume do Spotify
  if (d.mus === 'volup' || d.mus === 'voldown') {
    const base = VOL >= 0 ? VOL : ((await api.musicVol()) as { v: number }).v;
    api.musicVol(Math.max(0, Math.min(100, base + (d.mus === 'volup' ? 8 : -8)))).then(refreshVol);
    return;
  }
  if (d.mus) {
    if (d.mus === 'queue') api.musicQueue();
    else {
      api.musicCmd(d.mus);
      if (/^vol/.test(d.mus)) setTimeout(refreshVol, 250);
    }
    return;
  }
  if (d.pc) {
    void api.notchCmd('pc', d.pc as PcAction);
    return;
  }
  if (d.memstar) {
    await api.action('memory.star', { id: d.memstar });
    return;
  }
  if (d.memdel) {
    await api.action('memory.remove', { id: d.memdel });
    memSel = null;
    return;
  }
  if (d.memclose) {
    memSel = null;
    if (memG) memG.select(null);
    renderMain();
    return;
  }
  if (d.pckill || d.pckillf) {
    const name = String(d.pckill || d.pckillf);
    if (d.pckillf && PCS.closed[name] !== 'confirm') {
      // Kobi-ts (T16.6): forçar perde o que não foi salvo, então pede uma segunda confirmação
      PCS.closed[name] = 'confirm';
      renderMain();
      return;
    }
    void pcKill(name, !!d.pckillf);
    return;
  }
  if (d.pckillno) {
    PCS.closed[String(d.pckillno)] = 'stuck';
    renderMain();
    return;
  }
  if (d.pcopen) {
    void api.notchCmd('pcopen', d.pcopen as 'startup' | 'storage');
    return;
  }
  if (d.rt) {
    setMood('success', 3000);
    api.runRoutine(d.rt);
    return;
  }
  if (d.ask) {
    send(d.ask);
    view = 'home';
    renderSideOnly();
    renderMain();
    return;
  }
  const ask = $('ask');
  const text = ask ? ask.value.trim() : '';
  if (d.dev) {
    b.textContent = '…';
    const r = (await api.musicTransfer(d.dev as string)) as { ok?: boolean; error?: string };
    if (!r.ok) chat.push({ role: 'kobi', text: r.error as string });
    loadMusicExtras();
    return;
  }
  if (d.q !== undefined && d.q !== '') {
    api.skipTo(Number(d.q));
    setTimeout(loadMusicExtras, 2500);
    return;
  }
  if (d.clip !== undefined) {
    await api.copyClip(clipList[Number(d.clip)] as string);
    b.textContent = '✓ Copiado';
    return;
  }
  if (d['shx']) {
    await api.shelfRemove([d['shx']]);
    SHELF.sel.delete(d['shx']);
    void loadShelf();
    return;
  }
  if (d['shelf'] === 'all') {
    SHELF.sel =
      SHELF.sel.size === SHELF.items.length ? new Set() : new Set(SHELF.items.map((x) => x.name));
    renderMain();
    return;
  }
  if (d['shelf'] === 'del') {
    const names = SHELF.sel.size ? [...SHELF.sel] : SHELF.items.map((x) => x.name);
    await api.shelfRemove(names);
    SHELF.sel = new Set();
    void loadShelf();
    return;
  }
  if (d['shelf'] === 'folder') {
    void api.shelfOpen('');
    return;
  }
  if (d['cdl'] !== undefined) {
    const m = mediaOf(String(clipList[Number(d['cdl'])] || ''));
    if (m) {
      SHELF.yt = { ...m, title: '', clip: true };
      const sc = document.querySelector('.scroll');
      if (sc) sc.scrollTop = 0;
      renderMain();
    }
    return;
  }
  if (d['yt'] === 'cancel') {
    void api.shelfYtCancel();
    return;
  }
  if (d['yt']) {
    const y = SHELF.yt;
    SHELF.yt = null;
    if (!y || d['yt'] === 'x') {
      renderMain();
      return;
    }
    SHELF.busy = 1;
    renderMain();
    let n = 0;
    const nome = (y.title || 'video ' + y.id).replace(/[\\/:*?"<>|]/g, '').slice(0, 60);
    if (d['yt'] === 'link' && y.ig)
      n = ((await api.shelfAddText(`Instagram\nhttps://www.instagram.com/p/${y.ig}/`).catch(() => 0)) as number) || 0;
    else if (d['yt'] === 'capa') {
      n = ((await api.shelfAddUrl(`https://i.ytimg.com/vi/${y.id}/maxresdefault.jpg`).catch(() => 0)) as number) || 0;
      if (!n)
        n = ((await api.shelfAddUrl(`https://i.ytimg.com/vi/${y.id}/hqdefault.jpg`).catch(() => 0)) as number) || 0;
    }
    if (d['yt'] === 'link' && !y.ig)
      n = ((await api.shelfAddText(`${nome}\nhttps://www.youtube.com/watch?v=${y.id}`).catch(() => 0)) as number) || 0;
    if (d['yt'] === 'video' || d['yt'] === 'audio') {
      SHELF.busy = 0;
      SHELF.dl = {
        kind: d['yt'],
        pct: 0,
        step: 'start',
        title: y.title,
        id: y.id,
      };
      renderMain();
      const kind = d['yt'];
      const download = async () =>
        (await api.shelfYt(y.id, kind).catch((e) => ({ ok: false, error: String(e) }))) as {
          ok?: boolean;
          error?: string;
        };
      let r = await download();
      if (r.error === 'iglogin') {
        // o Instagram só deixa baixar logado: entra na conta uma vez e tenta de novo sozinho
        if (SHELF.dl) SHELF.dl.step = 'iglogin';
        renderMain();
        if (await api.shelfIgLogin().catch(() => false)) {
          if (SHELF.dl) SHELF.dl.step = 'start';
          renderMain();
          r = await download();
        }
        if (r.error === 'iglogin') r.error = 'Entre no seu Instagram para baixar';
      }
      SHELF.dl = null;
      await loadShelf();
      if (r.ok) {
        toastNotch(
          d['yt'] === 'audio' ? '🎵 Música guardada na gaveta!' : '🎬 Vídeo guardado na gaveta!',
        );
        setMood('love', 2500);
      } else {
        toastNotch(
          r.error === 'busy'
            ? 'Já estou baixando outro, espera um pouco'
            : /^Entre no seu Instagram/.test(r.error || '')
              ? '📸 Entre no seu Instagram para baixar'
              : 'Não consegui baixar esse vídeo',
        );
        setMood('surprised', 2000);
      }
      return;
    }
    SHELF.busy = 0;
    await loadShelf();
    toastNotch(n ? 'Guardei na gaveta!' : 'Não consegui guardar');
    setMood(n ? 'love' : 'surprised', 2000);
    return;
  }
  if (d['shi']) {
    if (SHELF.sel.has(d['shi'])) SHELF.sel.delete(d['shi']);
    else SHELF.sel.add(d['shi']);
    renderMain();
    return;
  }
  switch (d.act) {
    case 'stoptalk':
      stopTalking();
      break;
    case 'qrepsend':
      qrepSend();
      break;
    case 'cancelreq':
      cancelRequest();
      break;
    case 'expand':
      view = 'home';
      doOpen();
      break;
    case 'pcscan':
      PCS.phase = PCS.phase === 'scan' ? 'scan' : 'idle';
      startScan();
      break;
    case 'pcclean':
      doClean(false);
      break;
    case 'memsave': {
      const i = $('memnew');
      const t = i && i.value.trim();
      if (!t) break;
      await api.action('memory.add', { text: t });
      i.value = '';
      setMood('love', 1500);
      break;
    }
    case 'pcrecycle':
      doClean(true);
      break;
    case 'notifopen':
      if (NOTIF) {
        if (isWa(NOTIF) && typeof api.waReply === 'function' && NOTIF.title) {
          WAREPLY = { name: NOTIF.title };
          clearTimeout(notifT);
          renderPill();
          setTimeout(() => {
            const i = $('waIn');
            if (i) {
              api.notchCmd('focus');
              i.focus();
            }
          }, 120);
          break;
        }
        api.notifOpen(NOTIF);
        nextNotif();
      }
      break;
    case 'notifclose':
      WAREPLY = null;
      clearTimeout(notifT);
      nextNotif();
      break;
    case 'bubclose':
      hideBubble();
      break;
    case 'notifapp':
      if (NOTIF) {
        api.notifOpen(NOTIF);
        nextNotif();
      }
      break;
    case 'notiftrans':
      if (NOTIF) {
        clearTimeout(notifT);
        void transcribeNotif(NOTIF);
      }
      break;
    case 'nhtrans': {
      const it = NHIST.find((x) => x.id === d['id']);
      if (it) void transcribeNotif(it);
      break;
    }
    case 'nhreply': {
      const it = NHIST.find((x) => x.id === d['id']);
      if (it) {
        NHREPLY = it.id;
        renderMain();
        setTimeout(() => {
          const i = $('nhIn');
          if (i) {
            api.notchCmd('focus');
            i.focus();
          }
        }, 80);
      }
      break;
    }
    case 'nhsend':
      void nhSend();
      break;
    case 'nhopen': {
      const it = NHIST.find((x) => x.id === d['id']);
      if (it) api.notifOpen(it);
      break;
    }
    case 'nhclear':
      NHIST = [];
      nhSave();
      paintBell();
      renderMain();
      break;
    case 'nhdel':
      if (d['id']) nhDismiss(d['id']);
      break;
    case 'nhcfg':
      NHCFG = !NHCFG;
      if (NHCFG) NHAPPS = null;
      renderMain();
      break;
    case 'nhon':
      void nhCfgSet({ on: !nfCfg().on });
      break;
    case 'nhapp': {
      const app = d['app'];
      if (!app) break;
      const sel = nfCfg().apps || [];
      void nhCfgSet({
        apps: sel.includes(app) ? sel.filter((x) => x !== app) : sel.concat(app),
      });
      break;
    }
    case 'nhview':
      view = 'notifs';
      NHSEEN = Date.now();
      nhSave();
      if (!open) doOpen();
      else {
        renderSideOnly();
        renderMain();
      }
      paintBell();
      break;
    case 'wasend':
      void waSend();
      break;
    case 'wacancel':
      WAREPLY = null;
      nextNotif();
      break;
    case 'updgo':
      if (UPD && UPD.available && !UPD.downloading) {
        UPD = { ...UPD, downloading: true, pct: 0, error: '' };
        renderPill();
        if (open) paintUpdBtn();
        api.updInstall();
      }
      break;
    case 'updhide':
      updHidden = true;
      renderPill();
      break;
    case 'radd': {
      const i = $('rtext'),
        tm = $('rtime');
      const t = i && i.value.trim();
      if (!t) {
        if (i) i.focus();
        return;
      }
      let w;
      if (tm && tm.value) {
        const [h, m] = tm.value.split(':').map(Number);
        w = new Date();
        w.setHours(h as number, m as number, 0, 0);
        if (w <= new Date()) w.setDate(w.getDate() + 1);
      } else w = new Date(Date.now() + 30 * 60000);
      api.action('reminder.add', { text: t, when: w.toISOString() });
      i.value = '';
      if (tm) tm.value = '';
      setMood('success', 2000);
      break;
    }
    case 'ghost': {
      const on = !cfg().ghost;
      await api.action('settings', { notchCfg: { ghost: on } });
      break;
    }
    case 'clearchat':
      chat = [];
      if (typeof api.action === 'function') renderMain(); // no original: "api.action && renderMain()"
      break;
    case 'iasend':
      void iaSend();
      break;
    case 'iaintro':
      S.settings.iaIntroSeen = true;
      void api.action('settings', { iaIntroSeen: true });
      renderMain();
      iaScroll();
      break;
    case 'iastop':
      void api.agentStop();
      if (IA.live) {
        IA.live.steps.push(['⏹️', 'Cancelando…']);
        iaLivePaint();
      }
      break;
    case 'iaoff':
      if (IA.voice) iaOff('notch');
      break;
    case 'iaclear':
      if (IA.sel) {
        IA.msgs[IA.sel] = [];
        void api.agentReset(IA.sel);
      }
      renderMain();
      break;
    case 'iareload':
      IA.list = null;
      iaLoad(true);
      renderMain();
      break;
    case 'openchat':
      api.openPanel('chat');
      break;
    case 'send':
      if (text) {
        ask.value = '';
        renderActs();
        send(text);
      }
      break;
    case 'mic':
      if (holdMode() && micHoldAt) {
        micHoldAt = 0;
        break;
      }
      if (KVoice.mode === 'talk') {
        KVoice.cancel();
        setMood('idle');
        hideBubble();
        renderMain();
      } else startTalk();
      break;
    case 'ear': {
      const on = await KVoice.setWake(!KVoice.wakeOn);
      api.action('settings', { voice: { wake: on } });
      renderMain();
      renderPill();
      if (on) showBubble('reply', `Estou ouvindo! Diga "Ei, ${kname()}" quando precisar.`, 4000);
      break;
    }
    case 'claude': {
      if (!text) return;
      busy = true;
      setMood('think');
      const r = (await api.notchCmd('claude', text)) as {
        ok?: boolean;
        hidden?: boolean;
        missing?: boolean;
      } | null;
      busy = false;
      ask.value = '';
      renderActs();
      chat.push({
        role: 'kobi',
        text:
          r && r.ok
            ? r.hidden
              ? '✨ Mandei para o Claude Code. Ele está fazendo em segundo plano, te aviso quando terminar.'
              : '✨ Mandei para o Claude Code — ele abriu no terminal.'
            : r && r.missing
              ? 'O Claude Code não está instalado neste PC. Instale em claude.com/claude-code para usar essa função.'
              : 'Não consegui abrir o Claude Code.',
      });
      setMood('success', 3000);
      renderMain();
      break;
    }
    case 'claude-open':
      api.notchCmd('claude', 'Olá! O que podemos fazer hoje no meu PC?');
      break;
    case 'totask':
      if (text) {
        await api.action('task.add', { text });
        ask.value = '';
        renderActs();
        chat.push({ role: 'kobi', text: '✅ Tarefa adicionada!' });
        setMood('success', 2500);
        renderMain();
      }
      break;
    case 'toremind':
      if (text && (await promptRemind(text))) {
        ask.value = '';
        renderActs();
        chat.push({ role: 'kobi', text: '⏰ Lembrete criado!' });
        renderMain();
      }
      break;
    case 'water': {
      const w = water();
      if (w) {
        api.action('habit.inc', { id: w.h.id, delta: 1 });
        setMood('happy', 2000);
      }
      break;
    }
    case 'tasksapp':
      api.openTasks();
      break;
    case 'panel':
      api.openPanel();
      doClose(true);
      break;
    case 'panel-routines':
      api.openPanel('routines');
      doClose(true);
      break;
    case 'tadd': {
      const n = $('tname').value,
        m = Number($('tmin').value) || 5;
      api.action('timer.add', { name: n, minutes: m });
      $('tname').value = '';
      $('tmin').value = '';
      break;
    }
    case 'sw':
      api.action('timer.add', {
        name: ($('tname') || {}).value || 'Cronômetro',
        stopwatch: true,
      });
      break;
    case 'habadd': {
      const v = (await api.prompt({
        title: 'Novo hábito',
        icon: 'star',
        fields: [
          { key: 'name', label: 'Hábito', placeholder: 'Ex.: Meditar' },
          { key: 'goal', label: 'Meta por dia', type: 'number', value: '1' },
        ],
        submit: 'Criar',
      })) as Record<string, string> | null;
      if (v && v.name) api.action('habit.add', { name: v.name, goal: v.goal } as never);
      break;
    }
  }
});
document.addEventListener('input', (e) => {
  if ((e.target as HTMLInputElement).id === 'ask') renderActs();
});
let voiceTypingT: Timeout | undefined = undefined,
  winVoiceUntil = 0;
document.addEventListener('keydown', (e) => {
  if (
    (e.target as HTMLInputElement).id === 'ask' &&
    e.key === 'Enter' &&
    (e.target as HTMLInputElement).value.trim()
  ) {
    const v = (e.target as HTMLInputElement).value;
    (e.target as HTMLInputElement).value = '';
    renderActs();
    if (e.ctrlKey) {
      (e.target as HTMLInputElement).value = v;
      qs(document, '[data-act="claude"]').click();
    } else send(v);
  }
  if (
    (e.target as HTMLInputElement).id === 'tnew' &&
    e.key === 'Enter' &&
    (e.target as HTMLInputElement).value.trim()
  ) {
    const v = (e.target as HTMLInputElement).value;
    (e.target as HTMLInputElement).value = '';
    api.action('task.add', { text: v });
  }
});
// digitação por voz do Windows: envia sozinho quando para de chegar texto
document.addEventListener('input', (e) => {
  if (
    (e.target as HTMLInputElement).id !== 'ask' ||
    S.settings.voice.engine !== 'windows' ||
    !S.settings.voice.autoSend
  )
    return;
  clearTimeout(voiceTypingT);
  voiceTypingT = setTimeout(() => {
    const i = $('ask');
    if (i && i.value.trim() && document.activeElement === i && Date.now() < winVoiceUntil) {
      winVoiceUntil = 0;
      const v = i.value;
      i.value = '';
      send(v, 'voice');
    }
  }, 1800);
});
document.addEventListener('focusin', (e) => {
  if ((e.target as HTMLInputElement).tagName === 'INPUT') api.notchCmd('focus');
});

/* ---------- brincadeiras quando parado ---------- */
function idlePlay() {
  if (
    !S ||
    !S.settings.kobi.idlePlay ||
    !S.settings.kobi.anim ||
    open ||
    bubble ||
    busy ||
    KVoice.mode === 'talk'
  )
    return;
  const r = shape.getBoundingClientRect();
  const ball = Math.random() < 0.4;
  const el = document.createElement('div');
  el.className = ball ? 'ball' : 'fly';
  shape.appendChild(el);
  const W = r.width,
    t0 = performance.now(),
    dur = ball ? 2600 : 4200;
  const cx = W / 2;
  const step = (t: number) => {
    const k = (t - t0) / dur;
    if (k >= 1) {
      el.remove();
      flyTarget = null;
      look();
      return;
    }
    let x, y;
    if (ball) {
      x = 10 + (W - 20) * k;
      y = 30 - Math.abs(Math.sin(k * Math.PI * 4)) * 20;
    } else {
      x = cx + Math.sin(k * 9) * (W / 2 - 14);
      y = 18 + Math.sin(k * 23) * 10;
    }
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    flyTarget = { x: (x - cx) * 8, y: (y - 18) * 8 };
    look();
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
setInterval(() => {
  if (Math.random() < 0.5) idlePlay();
}, 45000);

/* ---------- dados ---------- */
let micKey: string | null = null;
// "bater palma 2 vezes inicia a rotina" (Voz → J.A.R.V.I.S → ⚙): o microfone fica ligado ouvindo as palmas
function onClap() {
  if (SEQ || busy || KVoice.speaking || KVoice.mode === 'talk') return; // já falando / tocando a rotina: ignora
  const L = S.routines || [];
  const r =
    L.find((x) => x.id === 'jarvis-bomdia') ||
    L.find((x) => (x.steps || []).some((st) => st.t === 'briefing'));
  if (!r) return;
  setMood('surprised', 1500);
  void api.runRoutine(r.name);
}
function syncClap() {
  try {
    KVoice.setClap(!!S.settings.voice.clap, onClap);
  } catch {
    /* */
  }
}
// 4.9.25: estado da escuta para o suporte (userData/voz-log.txt). D20.6: sem o texto falado (os eventos vão sem o
// detalhe; o main descarta de novo por segurança)
setInterval(() => {
  try {
    api.voiceLog(
      JSON.stringify({
        em: new Date().toISOString(),
        config: S
          ? {
              wake: !!S.settings.voice.wake,
              nome: kname(),
              micId: S.settings.voice.micId ? 'escolhido' : 'padrao',
              stt: S.settings.voice.stt,
              talkMode: S.settings.talkMode,
            }
          : null,
        estado: KVoice.state(),
        eventos: KVoice.log.slice(-200).map((e) => ({ t: e.t, ev: e.ev })),
      }),
    );
  } catch {
    // sem a escuta pronta ainda: o próximo intervalo manda
  }
}, 30000);
api.onState((s) => {
  const hadDone = S && (S.timers || []).filter((t) => t.done).length;
  S = s;
  try {
    KVoice.setWarm(holdMode() && s.settings.voice.micId !== 'phone');
  } catch {
    // ignorado como no original
  }
  syncClap();
  {
    const v = S.settings.voice;
    const k = [v.micId, v.noise, v.echo, v.agc].join('|');
    if (micKey !== null && k !== micKey) KVoice.restart();
    micKey = k;
  }
  const nowDone = (S.timers || []).filter((t) => t.done).length;
  if (nowDone > (hadDone || 0)) {
    shape.classList.remove('flash');
    void shape.offsetWidth;
    shape.classList.add('flash');
    setMood('surprised', 3000);
  }
  render();
});
api.onMusic((m) => {
  const sig = (x: Music | null) => (x && x.ok ? `${x.key}|${x.status}|${x.art || ''}` : 'none');
  const newTrack = m && m.ok && m.title && m.status === 4 && (!M || M.title !== m.title);
  const changed = sig(M) !== sig(m);
  M = m;
  if (newTrack) musicFlash = Date.now() + (ghostOn() ? 2000 : 7000);
  renderPill();
  if (newTrack) setTimeout(renderPill, 7100);
  if (!open || !changed) return;
  if (view === 'music') renderMain();
  else if (view === 'home') {
    const mp = qs(main, '.mcolw');
    const html = miniPlayer();
    if (mp && html) mp.outerHTML = html;
    else renderMain();
  }
});
api.onNotch((p) => {
  // (no original a função também ficava em window.__onNotch, que ninguém usava)
  const n = p as NotchMsg;
  if (n.eye) {
    eye = { x: n.eye.dx, y: n.eye.dy };
    if (!flyTarget) look();
  }
  if (n.open) {
    view = n.view || 'home';
    if (open) {
      renderSideOnly();
      renderMain();
    }
    doOpen();
    setTimeout(() => {
      const i = $('ask');
      if (i) {
        api.notchCmd('focus');
        i.focus();
      }
    }, 200);
  }
  if (n.talk) {
    // segurar para falar: se ele está falando, o toque já cala na hora. Toque rápido = só para de falar;
    // continuou segurando = para e já fica te ouvindo enquanto segura
    // segurar para falar: já começa a ouvir (para não perder o começo); se for só um toque, vira "cancelar" quando soltar
    if (n.hold) {
      if (KVoice.speaking || speakingNow || sayingText) stopTalking();
      pttDownAt = Date.now();
      pttStart = startTalk(true);
    } else startTalk(false);
  }
  if (n.volChanged) onVolChanged(); // o original passava n.volChanged, que a função ignora
  if (n.volShow) showVol(n.volShow);
  if (n.rec) recUpdate(n.rec);
  if (n.micCheck) {
    try {
      (KVoice as { micCheck?: (f: boolean) => void }).micCheck?.(true);
    } catch {
      // método opcional do motor de voz
    }
  }
  if (n.shelfProg && SHELF.dl) {
    Object.assign(SHELF.dl, n.shelfProg);
    const pb = document.querySelector<HTMLElement>('.shpb i');
    if (
      pb &&
      n.shelfProg.step === 'down' &&
      pb.parentElement &&
      !pb.parentElement.classList.contains('ind')
    ) {
      pb.style.width = (n.shelfProg.pct || 0) + '%';
      const sm = document.querySelector<HTMLElement>('[data-pct]');
      if (sm) sm.textContent = Math.round(n.shelfProg.pct || 0) + '%';
    } else if (open && view === 'clip') renderMain();
  }
  if (n.shelfHot === true) accepting = true; // o processo principal já liberou o mouse (arquivo chegando)
  if (n.shelfHot === false)
    setTimeout(() => {
      if (!DROP && !open && !bubble && !overShape && !NOTIF) {
        accepting = true;
        setAccept(false);
      }
    }, 250);
  if (n.dragEnd) {
    document.body.classList.remove('ndrag');
    nDragged = Date.now();
    nDrag = null;
    setMood('happy', 1500);
  }
  if (n.pcscanStart) setTimeout(startScan, 250);
  if (n.memfx) startMemfx(n.memfx);
  if ('download' in n) {
    DOWNLOAD = n.download;
    renderPill();
  }
  if ('phoneMic' in n) {
    PHONEMIC = !!n.phoneMic;
    renderPill();
  }
  if ('autoGhost' in n) {
    autoGhost = !!n.autoGhost;
    applyCfg();
  }
  if (n.phoneWake) {
    if (KVoice.speaking) stopTalking();
    liveText = '';
    setMood('listen');
    showBubble('listen', '📱 Ouvindo pelo celular…');
  }
  if (n.phoneHeard) {
    if (KVoice.speaking) stopTalking();
    KVoice.inject(n.phoneHeard);
  }
  // toque rápido (sem segurar): cancela tudo o que ele estiver fazendo (falando, ouvindo, pensando) e não fica ouvindo
  if (n.talkRelease && pttDownAt && Date.now() - pttDownAt < 380) {
    pttDownAt = 0;
    Promise.resolve(pttStart).then(() => cancelRequest());
  } else if (n.talkRelease) {
    pttDownAt = 0;
    setTimeout(() => KVoice.release(), 150);
  } // soltou o atalho: um tiquinho depois, para não cortar a última palavra
  if (n.thinking && !busy) {
    busy = true;
    busySince = Date.now();
    setMood('think');
    if (!open && bubble && bubble.kind === 'think') hideBubble();
    renderPill();
  }
  if (n.reply) onReply(n.reply);
  if (n.mood) setMood(n.mood, 4000);
  if (n.musicCard) showMusicCard(n.musicCard);
  if (n.notif) showNotif(n.notif);
  // MacBook com entalho de câmera: o entalho fechado contorna a câmera (Kobi à esquerda, hora à direita)
  if (n.hwNotch !== undefined) {
    document.documentElement.classList.toggle('hwnotch', !!n.hwNotch);
    if (n.hwNotch && typeof n.hwNotch === 'object')
      document.documentElement.style.setProperty('--hwh', Math.round(n.hwNotch.h) + 'px');
    try {
      renderPill();
    } catch {
      /* */
    }
  }
  if (n.voicePause !== undefined) {
    KVoice.setPaused(n.voicePause);
    clearTimeout(pauseT);
    if (n.voicePause) pauseT = setTimeout(() => KVoice.setPaused(false), 90000);
  }
  if (n.clips) {
    const novo = n.clips[0] !== clipList[0] ? (n.clips[0] as string) : '';
    clipList = n.clips;
    // copiou um link do YouTube/Instagram: em Copiados aparece "Link copiado · Deseja baixar o vídeo?"
    const m = novo && novo.length < 600 ? mediaOf(novo) : null;
    if (m && !SHELF.dl) {
      SHELF.yt = { ...m, title: '', clip: true };
      setMood('happy', 1500);
      if (open && view === 'clip') toastNotch('🔗 Link copiado! Quer baixar o vídeo?');
    }
    if (open && view === 'clip') renderMain();
  }
  // modo imersivo aberto: manda o nível da voz e o que está acontecendo para a tela cheia (~12x por segundo)
  if (n.imm !== undefined) {
    clearInterval(immT);
    immT = undefined;
    if (n.imm)
      immT = setInterval(() => {
        const lastK = [...chat].reverse().find((m) => m.role === 'kobi');
        api.immState({
          level: KVoice.level || 0,
          mode: KVoice.mode,
          speaking: !!KVoice.speaking,
          busy: !!busy,
          say: lastK && Date.now() - (lastK.at || 0) < 120e3 ? lastK.text : '',
          heard:
            bubble && (bubble.kind === 'listen' || bubble.kind === 'heard')
              ? bubble.text || ''
              : '',
        });
      }, 80);
  }
  if (n.work !== undefined) {
    WORKING = n.work || null;
    if (WORKING) setMood('think');
    renderPill();
  }
});
setInterval(() => {
  if (!S) return;
  document.querySelectorAll<HTMLInputElement>('[data-tid]').forEach((el) => {
    const t = (S.timers || []).find((x) => x.id === el.dataset['tid']);
    if (t) el.textContent = fmt(timerLeft(t));
  });
  document.querySelectorAll<HTMLInputElement>('[data-mp]').forEach((el) => {
    if (M && M.dur) el.style.width = (mpos() / M.dur) * 100 + '%';
  });
  if (WORKING) {
    const w = qs(pill, '.live.work .wt');
    if (w) {
      const s = Math.floor((Date.now() - WORKING.at) / 1000),
        left = WORKING.eta - s;
      w.textContent = left > 0 ? '~' + left + 's' : s + 's';
    }
  }
  {
    const k = qs(pill, '.live.clk');
    if (k) k.textContent = hm(new Date());
  }
  {
    const sw = qs(pill, '.live.swap');
    if (sw) {
      const a = qs(sw, '.face.a');
      if (a) a.textContent = hm(new Date());
      const f = swapFace();
      if ((sw.dataset['face'] || (qs(sw, '.face.b').style.zIndex === '2' ? 'b' : 'a')) !== f)
        swapTo(sw, f);
    }
  }
  if (cfg().live.clock && !open && !bubble) {
    const c = qs(pill, '.live');
    if (c && /^\d\d:\d\d$/.test(c.textContent)) c.textContent = hm(new Date());
  }
}, 1000);
// sono: depois de muito tempo sem mexer o mouse, o Kobi cochila
document.addEventListener('mousemove', () => {
  if (mood === 'sleep') setMood('idle');
});
api.onUpd((u) => {
  UPD = u;
  renderPill();
  if (open) paintUpdBtn();
});
api
  .updStatus()
  .then((u) => {
    UPD = u;
    if (S) renderPill();
  })
  .catch(() => {
    /* */
  });
api.onNotch((n) => {
  if (n.eye) {
    if (mood === 'sleep') setMood('idle');
    lastEyeAt = Date.now();
  }
});
let lastEyeAt = Date.now();
// T20.16: frases prontas do J.A.R.V.I.S. (4.9.25 `src/notch.js:7395-7470`)
let FILLER: HTMLAudioElement | null = null,
  fillerT: ReturnType<typeof setTimeout> | undefined,
  fillerAt = 0,
  PRESAY: Promise<void> | null = null;
const jvVoice = () => {
  const vs = S?.settings.voice;
  return vs?.premium && vs.tts !== false ? vs : null;
};
function frasePlayer(audio: Uint8Array, volume: number | undefined): HTMLAudioElement {
  const url = clipUrl(audio);
  const a = new Audio(url);
  a.volume = volume == null ? 1 : Math.max(0, Math.min(1, volume));
  a.addEventListener('ended', () => URL.revokeObjectURL(url), { once: true });
  return a;
}
/** "Um instante, senhor": só se a IA demorar (> 1,5 s), em pedido por voz, no máximo 1 vez a cada 30 s. */
function playFiller(f: Frase): void {
  const vs = jvVoice();
  if (!vs || lastFrom !== 'voice' || !busy || Date.now() - fillerAt < 30000) return;
  clearTimeout(fillerT);
  const asked = busySince;
  fillerT = setTimeout(() => {
    if (!busy || busySince !== asked || KVoice.speaking) return; // a resposta já chegou
    fillerAt = Date.now();
    FILLER?.pause();
    FILLER = frasePlayer(f.audio, vs.volume);
    FILLER.play().catch(() => {
      FILLER = null;
    });
  }, 1500);
}
/** A saudação da rotina e o "carregando" tocam em fila; a apresentação espera a fila terminar. */
function playPreSay(list: Frase[]): void {
  const vs = jvVoice();
  if (!vs || !list.length) return;
  PRESAY = (async () => {
    for (const f of list) {
      if (f === list[0]) {
        setMood('talk', 4000);
        if (!open) showBubble('reply', f.t, 6000);
      }
      await new Promise<void>((ok) => {
        const a = (FILLER = frasePlayer(f.audio, vs.volume));
        a.onended = a.onerror = () => ok();
        a.play().catch(() => ok());
        setTimeout(() => ok(), 9000);
      });
      await new Promise((ok) => setTimeout(ok, 180));
    }
  })();
}
/** A resposta chegou com o "um instante" ainda tocando: espera terminar (no máximo 2,5 s). */
function waitFiller(): Promise<void> | null {
  const a = FILLER;
  if (!a || a.ended || a.paused) return null;
  return new Promise((ok) => {
    const t = setTimeout(() => ok(), 2500);
    a.addEventListener(
      'ended',
      () => {
        clearTimeout(t);
        ok();
      },
      { once: true },
    );
  });
}
api.onNotch((p) => {
  const m = p as NotchMsg;
  if (m.filler) playFiller(m.filler);
  if (m.preSay) playPreSay(m.preSay);
});
setInterval(() => {
  if (
    S &&
    S.settings.kobi.anim &&
    mood === 'idle' &&
    !busy &&
    !bubble &&
    Date.now() - lastEyeAt > 5 * 60e3
  )
    setMood('sleep');
}, 20000);

function prewarm() {
  if (open || !S) return;
  try {
    renderSideOnly();
    renderMain();
    main.getBoundingClientRect();
  } catch {
    // ignorado como no original
  }
}
// ao passar o mouse (antes de abrir), já deixa o conteúdo pronto
shape.addEventListener('pointerenter', () => {
  if (!open) requestAnimationFrame(prewarm);
});
(async function () {
  [S, M] = await Promise.all([api.getState(), api.getMusic()]);
  chat = (await api.getChat()).slice(-12).map((m) => ({ role: m.role, text: m.text }));
  render();
  const qsParams = new URLSearchParams(location.search);
  const qView = qsParams.get('view');
  const qCard = qsParams.get('card');
  if (qView && VIEWS[qView]) {
    doOpen();
    view = qView;
    if (qView === 'clip') {
      clipList = (await api.getClips()) as string[];
      void loadShelf();
    }
    render();
  } else if (qCard) {
    const cards: Record<string, { text: string; card: KCard }> = {
      'despertar-tasks': {
        text: 'Você tem 2 tarefas pendentes hoje.',
        card: {
          type: 'tasks',
          title: 'Bom dia — tarefas',
          items: [{ t: 'Comprar pão', h: '09:00' }, { t: 'Pagar a conta de luz' }],
        },
      },
      'despertar-news': {
        text: 'Principais notícias do dia.',
        card: {
          type: 'news',
          fixed: true,
          pile: false,
          start: 0,
          items: [
            {
              src: 'Jornal Demo',
              t: 'Economia fecha em alta nesta semana',
              d: 'Mercados reagem positivamente aos dados.',
            },
            {
              src: 'Tech',
              t: 'Novo modelo aberto ganha destaque',
              d: 'Desenvolvedores adotam ferramenta.',
            },
          ],
        },
      },
      'despertar-music': {
        text: 'Tocando sua playlist.',
        card: { type: 'musicup', title: 'Noites de Verão', artist: 'Banda Exemplo' },
      },
    };
    const entry = cards[qCard];
    if (entry) {
      KCARD = entry;
      shape.classList.add('seqon');
      setMood('talk', 8000);
      showBubble('reply', entry.text, 90000);
      renderPill();
    }
  }
  prewarm();
  setTimeout(prewarm, 2500);
  if (holdMode() && S.settings.voice.micId !== 'phone') KVoice.setWarm(true);
  if (S.settings.voice.wake) {
    const ok = await KVoice.setWake(true);
    if (!ok) api.action('settings', { voice: { wake: false } });
    renderPill();
  }
  syncClap();
  setTimeout(
    () =>
      KVoice.loadModel().catch(() => {
        // pré-carregamento opcional: tenta de novo quando o usuário falar
      }),
    4000,
  ); // pré-carrega o modelo de voz
})();

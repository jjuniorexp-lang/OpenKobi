/**
 * Notificações do entalho e histórico do sino (4.9.22, notch.js:270-740):
 * deduplicação, avatar com iniciais, histórico persistido e configuração de apps.
 */
import { esc } from '../../shared/ui/esc';
import type { NotifHistItem, NotifMsg } from './types';

export const APP_COLORS: Record<string, string> = {
  whatsapp: '#25D366',
  telegram: '#2AABEE',
  gmail: '#EA4335',
  outlook: '#0078D4',
  instagram: '#E4405F',
  discord: '#5865F2',
  teams: '#6264A7',
  slack: '#4A154B',
  mercado: '#FFE600',
  spotify: '#1ED760',
};

export function appColor(a?: string): string {
  const k = Object.keys(APP_COLORS).find((x) => (a || '').toLowerCase().includes(x));
  return k ? (APP_COLORS[k] as string) : '#8B5CF6';
}

export function notifIni(n: Pick<NotifMsg, 'title' | 'app'>): string {
  const w = String(n.title || n.app || '?')
    .replace(/[^\p{L}\p{N} ]/gu, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const first = (w[0] || '?')[0] || '?';
  const last = w.length > 1 ? (w[w.length - 1] || '')[0] || '' : '';
  return (first + last).toUpperCase();
}

/** Foto de quem mandou; sem foto (ou falha no load tratada por delegação CSP-safe), as iniciais na cor do app. */
export function notifAvatar(n: Pick<NotifMsg, 'icon' | 'title' | 'app'>): string {
  const c = appColor(n.app);
  const ini = notifIni(n);
  if (n.icon)
    return `<img class="nfi" src="${esc(n.icon)}" alt="" data-c="${c}" data-ini="${esc(ini)}" style="object-fit:cover;border-radius:50%">`;
  return `<span class="nfi" style="background:${c};border-radius:50%;font-size:${ini.length > 1 ? 12 : 14}px">${esc(ini)}</span>`;
}

export const isVoiceNotif = (n: Pick<NotifMsg, 'body'> | null | undefined): boolean =>
  /mensagem de voz|[aá]udio|voice message|🎤/i.test(String((n && n.body) || ''));

export function nhWhen(t: number, now = Date.now()): string {
  const s = Math.round((now - t) / 1000);
  return s < 60
    ? 'agora'
    : s < 3600
      ? Math.floor(s / 60) + ' min'
      : s < 86400
        ? Math.floor(s / 3600) + ' h'
        : new Date(t).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
}

export function loadNotifHist(): { list: NotifHistItem[]; seen: number } {
  try {
    const j = JSON.parse(localStorage.getItem('kobiNotifHist') || '{}') as {
      list?: NotifHistItem[];
      seen?: number;
    };
    return { list: Array.isArray(j.list) ? j.list : [], seen: Number(j.seen) || 0 };
  } catch {
    return { list: [], seen: 0 };
  }
}

export function saveNotifHist(list: NotifHistItem[], seen: number): void {
  try {
    localStorage.setItem(
      'kobiNotifHist',
      JSON.stringify({
        list: list.slice(0, 40).map((x, i) => ({
          ...x,
          icon: x.icon && x.icon.length < 60000 ? x.icon : '',
          pic: i < 8 && x.pic && x.pic.length < 350000 ? x.pic : '',
        })),
        seen,
      }),
    );
  } catch {
    // localStorage indisponível ou cheio: ignora
  }
}

export function pushNotifHist(
  list: NotifHistItem[],
  n: NotifMsg,
  now = Date.now(),
): NotifHistItem[] {
  const next = list.slice();
  const i = next.findIndex(
    (x) => x.app === n.app && x.title === n.title && now - x.at < 10 * 60e3,
  ); // mesma pessoa há pouco: junta
  const it: NotifHistItem = {
    id: String(n.id || now),
    app: String(n.app || ''),
    title: String(n.title || ''),
    body: String(n.body || ''),
    icon: String(n.icon || ''),
    pic: String(n.pic || ''),
    at: now,
    aumid: n.aumid != null ? String(n.aumid) : undefined,
    src: n.src != null ? String(n.src) : undefined,
  };
  if (i >= 0) {
    const [old] = next.splice(i, 1);
    if (old) {
      it.icon = it.icon || old.icon;
      it.prev = [old.body, ...(old.prev || [])].filter(Boolean).slice(0, 4);
    }
  }
  next.unshift(it);
  return next.slice(0, 40);
}

export const DEFAULT_NOTIF_APPS = [
  'WhatsApp',
  'Gmail',
  'Outlook',
  'Telegram',
  'Instagram',
  'Discord',
  'Teams',
];

export function nhCfgHTML(
  cfg: { on?: boolean; apps?: string[] },
  apps: string[] | null,
): string {
  const sel = cfg.apps || [];
  const all = [...new Set(DEFAULT_NOTIF_APPS.concat(apps || []))];
  return `<div class="nhcfg">
    <div class="nhrow"><span><b>Mostrar notificações no entalho</b><small>Desligado, nenhuma chega</small></span><button class="nhsw${cfg.on ? ' on' : ''}" data-act="nhon"><i></i></button></div>
    ${
      cfg.on
        ? `<div class="nhrow"><span><b>Quais apps</b><small>${sel.length ? 'Só chegam as dos marcados' : 'Nenhum marcado = chegam de todos os apps'}</small></span></div>
    <div class="nhchips">${all.map((a) => `<button class="${sel.includes(a) ? 'on' : ''}" data-act="nhapp" data-app="${esc(a)}">${sel.includes(a) ? '✓ ' : ''}${esc(a)}</button>`).join('')}</div>`
        : ''
    }
  </div>`;
}

export function vNotifsHTML(opts: {
  list: NotifHistItem[];
  cfgMode: boolean;
  cfg: { on?: boolean; apps?: string[] };
  apps: string[] | null;
  replyId: string | null;
  transBusy: boolean;
  kname: string;
  isWa: (n: Pick<NotifMsg, 'app'>) => boolean;
  now?: number;
}): string {
  const { list: L, cfgMode, cfg, apps, replyId, transBusy, kname, isWa, now } = opts;
  const head = `<div class="vhead"><span style="font-size:20px">🔔</span><div><h2>Notificações</h2><small>${cfgMode ? 'Escolha de quais apps elas chegam' : 'As últimas que chegaram no ' + esc(kname)}</small></div><span class="nhtools">${L.length && !cfgMode ? '<button class="btn" data-act="nhclear">Limpar tudo</button>' : ''}<button class="btn nhgear${cfgMode ? ' on' : ''}" data-act="nhcfg" title="Escolher os apps">${cfgMode ? 'Pronto' : '⚙ Apps'}</button></span></div>`;
  if (cfgMode) return head + nhCfgHTML(cfg, apps);
  const items = L.map(
    (n) => `<div class="nhi" data-nid="${esc(n.id)}"><div class="nhav">${notifAvatar(n)}</div><div class="nhb"><div class="nht"><b>${esc(n.title || n.app)}</b><span>${esc(n.app || '')} · ${nhWhen(n.at, now)}</span><button class="nhx" data-act="nhdel" data-id="${esc(n.id)}" title="Apagar esta">✕</button></div>
      ${(n.prev || [])
        .slice()
        .reverse()
        .map((p) => `<p class="old">${esc(p)}</p>`)
        .join('')}<p>${esc((n.body || '').slice(0, 300))}</p>
      ${n.pic ? `<img class="nhpic" src="${esc(n.pic)}" alt="">` : ''}
      ${n.trans ? `<div class="nhtr">🎤 “${esc(n.trans)}”</div>` : ''}
      ${(n.sent || []).map((s) => `<div class="nhsent ${s.st}"><span>${esc(s.t)}</span><small>${s.st === 'ok' ? '✓ Enviado' : s.st === 'erro' ? '✗ Não foi: ' + esc((s.err || '').slice(0, 60)) : 'Enviando…'} · ${nhWhen(s.at, now)}</small></div>`).join('')}
      ${replyId === n.id ? `<div class="nhrep"><input id="nhIn" maxlength="1000" placeholder="Responder ${esc(n.title)}… (Enter envia)"><button data-act="nhsend">Enviar</button></div>` : ''}
      <div class="nhacts">${isWa(n) ? `<button data-act="nhreply" data-id="${esc(n.id)}">↩ Responder</button>${isVoiceNotif(n) ? `<button data-act="nhtrans" data-id="${esc(n.id)}"${transBusy ? ' disabled' : ''}>${transBusy ? '⏳ Transcrevendo…' : '🎤 Transcrever'}</button>` : ''}` : ''}<button data-act="nhopen" data-id="${esc(n.id)}">Abrir</button></div></div></div>`,
  ).join('');
  return (
    head +
    `<div class="nhlist">${items || '<div class="hint">Nenhuma notificação ainda. Quando chegar mensagem do WhatsApp (ou dos apps que você escolher no ⚙ Apps), ela aparece aqui.</div>'}</div>`
  );
}

export const NOTIF_HIST_CSS = `
.bellbtn{right:54px!important}.bellbtn .bn{position:absolute;top:-3px;right:-3px;min-width:16px;height:16px;padding:0 4px;border-radius:99px;background:#ff3b30;color:#fff;font:700 9.5px/16px system-ui,sans-serif;font-style:normal;text-align:center}
.vhead{display:flex;align-items:center;gap:10px;margin:0 0 12px}.vhead h2{font-size:17px;margin:0}.vhead small{color:var(--dim);font-size:11.5px}
.nhlist{display:flex;flex-direction:column;gap:8px;overflow-y:auto;max-height:calc(100% - 56px);padding-right:2px}
.nhi{flex:none;display:flex;gap:11px;padding:11px 12px;border-radius:14px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.07);transition:transform .3s cubic-bezier(.5,0,.75,0),opacity .3s,height .28s ease,padding .28s ease,margin .28s ease;overflow:hidden}
.nhi.gone{transform:translateX(-110%);opacity:0}.nhi.shrink{height:0!important;padding-top:0;padding-bottom:0;margin-top:-8px;border-width:0}
.nhav .nfi{width:36px;height:36px;font-size:13px}.nhb{flex:1;min-width:0}
.nht{display:flex;align-items:baseline;gap:8px}.nht b{font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.nht span{margin-left:auto;font-size:10.5px;color:var(--dim);white-space:nowrap}
.nhb p{font-size:12.5px;color:rgba(255,255,255,.82);margin:3px 0 0;line-height:1.4;word-break:break-word}.nhb p.old{color:rgba(255,255,255,.45)}
.nhtr{margin-top:6px;padding:7px 9px;border-radius:10px;background:color-mix(in srgb,var(--acc) 10%,transparent);border:1px solid color-mix(in srgb,var(--acc) 25%,transparent);font-size:12.5px;line-height:1.45;user-select:text}
.nhtools{margin-left:auto;margin-right:76px;display:flex;gap:6px}.nhtools .btn{font-size:11.5px;padding:5px 11px;margin:0!important}.nhgear.on{background:var(--acc);color:#06121f}
.nht .nhx{margin-left:6px;flex:none;width:20px;height:20px;border:0;border-radius:50%;background:rgba(255,255,255,.08);color:rgba(255,255,255,.6);font-size:10px;line-height:20px;padding:0;cursor:pointer;opacity:.55;transition:opacity .15s,background .15s}.nhi:hover .nhx{opacity:1}.nht .nhx:hover{background:rgba(255,69,58,.35);color:#fff}
.nhcfg{display:flex;flex-direction:column;gap:10px}.nhrow{display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:12px;background:rgba(255,255,255,.05)}.nhrow span{flex:1;display:flex;flex-direction:column;gap:2px}.nhrow b{font-size:13px}.nhrow small{font-size:11px;color:var(--dim)}
.nhsw{flex:none;width:40px;height:23px;border-radius:99px;border:0;background:rgba(255,255,255,.18);position:relative;cursor:pointer;padding:0}.nhsw i{position:absolute;top:3px;left:3px;width:17px;height:17px;border-radius:50%;background:#fff;transition:left .15s}.nhsw.on{background:var(--acc)}.nhsw.on i{left:20px}
.nhchips{display:flex;flex-wrap:wrap;gap:6px}.nhchips button{border:1px solid rgba(255,255,255,.12);border-radius:99px;padding:5px 11px;background:rgba(255,255,255,.05);color:#fff;font:600 12px inherit;cursor:pointer}.nhchips button.on{background:color-mix(in srgb,var(--acc) 22%,transparent);border-color:var(--acc);color:var(--acc)}
.nhacts{display:flex;gap:6px;margin-top:8px;flex-wrap:wrap}.nhacts button,.nfacts button{border:0;border-radius:8px;padding:4px 10px;background:rgba(255,255,255,.09);color:#fff;font-family:inherit;font-size:11.5px;font-weight:600;line-height:1.4;cursor:pointer}.nhacts button:hover,.nfacts button:hover{background:rgba(255,255,255,.17)}
.nhacts button[data-act="nhtrans"],.nfacts button[data-act="notiftrans"]{background:color-mix(in srgb,var(--acc) 22%,transparent);color:var(--acc)}
.nfacts{display:none;gap:6px;margin-top:5px;font-style:normal}#shape.notif.hov .nft em.nfacts{display:flex}
.nhpic{display:block;margin-top:7px;max-width:220px;max-height:160px;border-radius:10px;object-fit:cover;border:1px solid rgba(255,255,255,.1)}
.nfpicw{flex:none;height:40px;width:40px;border-radius:9px;overflow:hidden;margin-left:4px}.nfpicw img{width:100%;height:100%;object-fit:cover;display:block}#shape.notif.hov .nfpicw{height:70px;width:70px}
.nhsent{margin:6px 0 0 auto;max-width:85%;width:fit-content;padding:7px 10px;border-radius:12px 12px 4px 12px;background:#1f5c3a;font-size:12.5px;line-height:1.4;display:flex;flex-direction:column;gap:2px;user-select:text}.nhsent small{font-size:10.5px;color:rgba(255,255,255,.6);align-self:flex-end}.nhsent.ok small{color:#9BF35A}.nhsent.erro{background:rgba(255,69,58,.18)}.nhsent.erro small{color:#FF8A80}.nhsent.sending{opacity:.7}
.nhrep{display:flex;gap:6px;margin-top:8px}.nhrep input{flex:1;background:#ffffff14;border:1px solid #25D36688;border-radius:8px;color:#fff;padding:6px 9px;font:500 12px inherit;outline:none}.nhrep button{border:0;border-radius:8px;padding:6px 12px;background:#25D366;color:#06130c;font-weight:800;font-size:12px;cursor:pointer}`;

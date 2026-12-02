/** Aba Celular e agendas: QR codes, firewall, Google Agenda e e-mail. */
import { api } from '../../../shared/api-client';
import { esc } from '../../../shared/ui/esc';
import type { CalendarEvent } from '../../../../shared/types/state';
import { P, name, render, sw } from '../ctx';
import type { PhoneInfo } from '../types';

export interface WaWebStatus {
  on?: boolean;
  state?: string;
}

let WAW: WaWebStatus | null = null;

export function setWaWebStatus(s: WaWebStatus): void {
  WAW = { ...(WAW || {}), ...s };
  if (P.tab === 'phone' || P.tab === 'mcp') render(true);
}

export function resetWaWebStatus(): void {
  WAW = null;
}

export function getWaWebStatus(): WaWebStatus | null {
  return WAW;
}

export function loadWaWebStatus(): void {
  if (typeof api.waWebStatus !== 'function' || api.isMac) return;
  if (WAW === null && !P.IDXING) {
    WAW = { on: !!P.S.settings.waWeb, state: '…' };
    void api
      .waWebStatus()
      .then((s) => {
        WAW = s as WaWebStatus;
        if (P.tab === 'phone' || P.tab === 'mcp') render(true);
      })
      .catch(() => {
        // ignora erro transitório ao consultar status do WhatsApp Web
      });
  }
}

export function waWebHTML(): string {
  if (typeof api.waWebStatus !== 'function' || api.isMac) return '';
  loadWaWebStatus();
  const on = !!P.S.settings.waWeb;
  const st = (WAW && WAW.state) || '…';
  const status = !on
    ? ''
    : st === 'ready'
      ? '<span class="connected"><i>✓</i>Conectado</span>'
      : st === 'qr'
        ? '<span class="tag warn">Escaneie o QR Code na janela do WhatsApp</span>'
        : '<span class="tag">Conectando…</span>';
  return `<h2>💬 WhatsApp no OpenKobi</h2><div class="group">
    <div class="row"><div class="lbl"><b>Responder e transcrever o WhatsApp pelo entalho</b><span>Chegou mensagem? Passe o mouse na notificação: <b>Responder</b> manda a resposta na conversa de quem mandou, e <b>Transcrever</b> escreve o que a pessoa falou no áudio. Na primeira vez, escaneie o QR Code com o celular (WhatsApp → Aparelhos conectados), igual ao WhatsApp Web. Fica só no seu PC.</span></div><button class="btn sm${on ? '' : ' pri'}" data-act="wawebtoggle">${on ? 'Desligar' : 'Ligar'}</button></div>
    ${on ? `<div class="row"><div class="lbl"><b>Situação</b></div>${status}<button class="btn sm" data-act="wawebshow">Abrir janela</button></div>` : ''}
  </div>`;
}

export async function refreshPhone(): Promise<void> {
  P.PH = await api.phoneInfo();
  if (P.tab === 'phone') render(true);
}

function ago(t: number): string {
  const m = Math.round((Date.now() - t) / 60000);
  return m < 1
    ? 'agora'
    : m < 60
      ? 'há ' + m + ' min'
      : m < 1440
        ? 'há ' + Math.round(m / 60) + ' h'
        : 'há ' + Math.round(m / 1440) + ' dia(s)';
}

function connStatusHTML(): string {
  const s = (P.PH && P.PH.seen) || ({} as NonNullable<PhoneInfo['seen']>);
  const g = P.S.settings.gcal;
  const pill = (ok: boolean, t: string, sub: string) =>
    `<div class="conn ${ok ? 'ok' : ''}"><i>${ok ? '✓' : '•'}</i><div><b>${t}</b><span>${sub}</span></div></div>`;
  return `<div class="conns">
    ${pill(!!s.page, 'OpenKobi no celular', s.page ? 'Conectado · ' + (s.pageDevice || 'celular') + ' · ' + ago(s.page) : 'Ainda não aberto — escaneie o QR Code')}
    ${pill(!!s.ics, 'Agenda do iPhone', s.ics ? 'Conectada · ' + (s.icsDevice || 'iPhone') + ' atualizou ' + ago(s.ics) : 'Ainda não assinada')}
    ${pill(!!(g.configured || g.ics) && !!g.lastSync, 'Google Agenda', (g.configured || g.ics) && g.lastSync ? 'Conectada · ' + (P.S.events || []).length + ' evento(s) · ' + ago(g.lastSync) : 'Não conectada')}
  </div>`;
}

/* logos reais dos apps (Conexões / E-mail) — masks pintam com a cor da marca */
const LOGOS: Record<string, [string, string?]> = {
  zapier: ['zapier.svg', '#FF4F00'],
  github: ['github.svg', '#ffffff'],
  notion: ['notion.svg', '#ffffff'],
  ha: ['ha.svg', '#18BCF2'],
  gmail: ['gmail.svg', '#EA4335'],
  context7: ['context7.ico'],
  deepwiki: ['deepwiki.png'],
};
const FOLDER_SVG =
  '<svg viewBox="0 0 24 24" width="100%" height="100%"><path fill="#F7B500" d="M2 6.5A2.5 2.5 0 0 1 4.5 4h4.2l2.1 2.2h8.7A2.5 2.5 0 0 1 22 8.7v.8H2z"/><path fill="#FFC83D" d="M2 9h20v8.5a2.5 2.5 0 0 1-2.5 2.5h-15A2.5 2.5 0 0 1 2 17.5z"/></svg>';

export function logoHTML(cat: string, fallback?: string, size = 18): string {
  const box = `display:inline-block;width:${size}px;height:${size}px;vertical-align:-${Math.round(size * 0.2)}px;flex:none`;
  if (cat === 'files') return `<span style="${box}">${FOLDER_SVG}</span>`;
  const L = LOGOS[cat];
  if (!L) return fallback || '';
  if (!L[1])
    return `<img src="logos/${esc(L[0])}" alt="" style="${box};border-radius:4px;object-fit:contain">`;
  return `<span style="${box};background:${L[1]};-webkit-mask:url(logos/${esc(L[0])}) center/contain no-repeat;mask:url(logos/${esc(L[0])}) center/contain no-repeat"></span>`;
}

const MAIL_APPPW: [string, string][] = [
  ['Gmail', 'https://myaccount.google.com/apppasswords'],
  ['Outlook / Hotmail', 'https://account.live.com/proofs/AppPassword'],
  ['Yahoo', 'https://login.yahoo.com/account/security/app-passwords'],
  ['iCloud', 'https://account.apple.com/account/manage/section/security'],
];

export function mailFormHTML(): string {
  const m = P.S.settings.mail || {};
  const mailOn = !!(m.user && (m.connected || m.passEnc));
  if (mailOn)
    return `<div class="group"><div class="row">${logoHTML('gmail', '📧', 22)}<div class="lbl"><b>${esc(m.user)}</b><span>Conectado. Peça "resume meus e-mails" ou "tenho e-mail novo?"</span></div><span class="connected"><i>✓</i>Conectado</span><button class="btn sm" data-act="mailoff">Desconectar</button></div></div>`;
  return `<div class="group"><div class="row" style="display:block"><div class="lbl" style="margin-bottom:10px"><b>Ler e resumir seus e-mails</b><span>Funciona com Gmail, Outlook, Yahoo e iCloud. Use uma <b>senha de app</b> (não a senha normal do e-mail). O ${esc(name())} só lê: não apaga, não envia e não marca como lido. A senha fica criptografada no seu PC.</span></div>
    <div class="mailsteps"><div><span class="kn">1</span><span>Crie a senha de app (no Gmail, a verificação em 2 etapas precisa estar ligada):</span></div>
      <div class="mailpw">${MAIL_APPPW.map(([n, u], i) => `<button class="btn sm${i === 0 ? ' pri' : ''}" data-ext="${u}">${i === 0 ? logoHTML('gmail', '', 14) + ' ' : ''}Criar senha de app ${esc(i === 0 ? 'do Gmail' : 'no ' + n)} ↗</button>`).join('')}</div>
      <div><span class="kn">2</span><span>Cole o seu e-mail e a senha de app aqui:</span></div></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px"><input class="inp" id="muser" style="flex:1;min-width:200px" placeholder="voce@gmail.com" autocomplete="off"><input class="inp" id="mpass" type="password" style="flex:1;min-width:160px" placeholder="senha de app (16 letras)" autocomplete="off"><button class="btn pri" data-act="mailon">Conectar</button></div></div></div>`;
}

export function vPhone(): string {
  if (P.FW === null && api.phoneFwCheck && !P.IDXING) {
    P.FW = undefined;
    api.phoneFwCheck().then((x) => {
      P.FW = !!x;
      if (P.tab === 'phone') render(true);
    });
  }
  const on = P.S.settings.phone.enabled;
  const g = P.S.settings.gcal;
  const ph = P.PH;
  return `<h1>Celular e agendas</h1><div class="lead">Conecte seu celular pelo QR Code e traga o Google Agenda para o ${esc(name())}.</div>
  <div class="group"><div class="row"><div class="lbl"><b>Conexão com o celular</b><span>Seu celular precisa estar no mesmo Wi-Fi do PC. Na primeira vez o Windows pode pedir para permitir o acesso à rede — clique em <b>Permitir</b>.</span></div>${sw('phone', on)}</div></div>
  ${on && ph ? connStatusHTML() : ''}
  ${on && ph && P.FW === false ? `<div class="bstatus warn" style="margin-top:10px"><span class="bi">!</span><div style="flex:1"><b>O Firewall do Windows pode estar bloqueando o celular</b><span>Se o celular não conecta (ou o microfone do celular não chega), libere só as portas do ${esc(name())}. O Windows vai pedir sua confirmação.</span></div><button class="btn pri sm" data-act="fwallow">Liberar o celular</button></div>` : ''}
  ${
    on && ph
      ? `<div class="qrs" style="margin-top:14px">
    <div class="qr"><b>📱 Abrir o ${esc(name())} no celular</b><img src="${ph.qrPage}"><p>Aponte a câmera do celular. Lá você conversa com o ${esc(name())}, vê e adiciona tarefas e lembretes.</p><div class="mono" style="margin-top:8px">${esc(ph.page)}</div></div>
    ${ph.qrMic ? `<div class="qr"><b>🎙️ Celular como microfone</b><img src="${ph.qrMic}"><p>Use o celular como microfone do ${esc(name())}: escolha <b>Só quando falar “${esc(name())}”</b> ou <b>Sempre ouvindo</b>. Na primeira vez aparece um aviso de segurança: toque em <b>Avançado → Continuar</b> (é o seu próprio PC) e permita o microfone.</p>${ph.seen && ph.seen.mic && Date.now() - ph.seen.mic < 6e5 ? '<span class="connected" style="margin-top:8px"><i>✓</i>Celular ouvindo</span>' : ''}<div class="mono" style="margin-top:8px">${esc(ph.mic)}</div></div>` : ''}
    <div class="qr"><b>📅 Calendário no iPhone</b><img src="${ph.qrIcs}"><p>No iPhone, aponte a câmera e toque em <b>Assinar</b>. Suas tarefas com data e lembretes aparecem no app Calendário <b>com alerta</b>.</p><div class="mono" style="margin-top:8px">${esc(ph.icsHttp)}</div></div></div>`
      : ''
  }
  ${waWebHTML()}
  <h2>Google Agenda</h2><div class="group">
    <div class="row" style="display:block"><div class="lbl" style="margin-bottom:8px"><b>Trazer seus eventos do Google</b><span>No Google Agenda (computador): ⚙️ Configurações → clique na sua agenda → <b>Integrar agenda</b> → copie o <b>Endereço secreto no formato iCal</b> e cole aqui. Tem várias agendas? Cole <b>um link por linha</b>.</span></div>
      <div style="display:flex;gap:8px;align-items:flex-start"><textarea class="inp" id="gics" data-key="gics" rows="${Math.min(6, Math.max(1, g.ics ? String(g.ics).split(/\s+/).filter(Boolean).length : 1))}" style="flex:1;resize:vertical;font-family:inherit;white-space:pre;overflow-x:auto" placeholder="${g.configured ? 'Link(s) iCal salvos — cole um link por linha para alterar' : 'https://calendar.google.com/calendar/ical/…/basic.ics\nTem várias agendas? Cole um link por linha.'}">${g.configured ? '' : esc(g.ics)}</textarea><button class="btn pri" data-act="gsync">${(g.configured || g.ics) && g.lastSync ? 'Sincronizar agora' : 'Conectar e sincronizar'}</button>${(g.configured || g.ics) && g.lastSync ? '<span class="connected"><i>✓</i>Conectada</span>' : ''}</div>
      <div class="muted" style="margin-top:8px;font-size:12px">${g.lastSync ? `Última sincronização: ${new Date(g.lastSync).toLocaleString('pt-BR')} · ${(P.S.events || []).length} evento(s) nos próximos 30 dias` : 'Sincroniza sozinho a cada 15 minutos.'}</div></div>
    <div class="row" style="display:block"><div class="lbl" style="margin-bottom:8px"><b>Mandar tarefas para o Google Agenda</b><span>Clique numa tarefa com data para abrir o Google Agenda já preenchido.</span></div>
      ${
        P.S.tasks
          .filter((t) => !t.done && t.due)
          .slice(0, 8)
          .map(
            (t) =>
              `<div style="display:flex;align-items:center;gap:10px;padding:5px 0"><span style="flex:1">${esc(t.text)} <span class="muted">· ${new Date(t.due as string).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</span></span><button class="btn sm" data-gadd="${t.id}">➕ Google Agenda</button></div>`,
          )
          .join('') || '<span class="muted">Nenhuma tarefa com data.</span>'
      }</div>
  </div>
  <h2>E-mail</h2>${mailFormHTML()}
  ${
    (P.S.events || []).length
      ? `<h2>Próximos eventos do Google</h2><div class="group">${(P.S.events as CalendarEvent[])
          .slice(0, 10)
          .map(
            (e) =>
              `<div class="row"><span>📅</span><div class="lbl"><b>${esc(e.title)}</b><span>${new Date(e.start).toLocaleString('pt-BR', { weekday: 'long', day: '2-digit', month: 'short', ...(e.allDay ? {} : { hour: '2-digit', minute: '2-digit' }) })}</span></div></div>`,
          )
          .join('')}</div>`
      : ''
  }`;
}

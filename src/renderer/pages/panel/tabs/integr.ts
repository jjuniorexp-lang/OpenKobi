/** Aba Integrações: webhooks, Todoist, Smart Life, Home Assistant e Telegram. */
import { api } from '../../../shared/api-client';
import { esc } from '../../../shared/ui/esc';
import { $, P, name, render, toast } from '../ctx';
import type { IntStatusEntry } from '../types';

export type IntStatus = IntStatusEntry & { qr?: string; wait?: boolean };

const INTS: Record<string, IntStatus> = {};
let SLQR = '';
let slPollT: ReturnType<typeof setInterval> | null = null;

export function clearIntStatus(k: string): void {
  Reflect.deleteProperty(INTS, k);
}
export function clearSl(): void {
  slStopPoll();
  SLQR = '';
  Reflect.deleteProperty(INTS, 'sl');
}
export function setSlBusy(): void {
  INTS['sl'] = { busy: true };
}
export function setSlStatus(r: IntStatus): void {
  INTS['sl'] = r;
}
export function setSlQr(qr: string): void {
  SLQR = /^data:image\//i.test(qr) ? qr : '';
  if (SLQR) Reflect.deleteProperty(INTS, 'sl');
}
export function resetIntStatuses(): void {
  slStopPoll();
  SLQR = '';
  for (const k of Object.keys(INTS)) Reflect.deleteProperty(INTS, k);
}

const SL_ICON = (d: { light?: boolean; cat?: string }): string =>
  d.light ? '💡' : d.cat === 'cz' || d.cat === 'pc' ? '🔌' : d.cat === 'fs' ? '🌀' : '🔘';

export function slStopPoll(): void {
  if (slPollT) clearInterval(slPollT);
  slPollT = null;
}

export function slStartPoll(): void {
  slStopPoll();
  const until = Date.now() + 5 * 60000;
  slPollT = setInterval(async () => {
    if (Date.now() > until) {
      slStopPoll();
      SLQR = '';
      INTS['sl'] = { ok: false, error: 'O QR expirou. Gere de novo.' };
      render(true);
      return;
    }
    const r = (await api.integrTest('slpoll').catch(() => null)) as IntStatus | null;
    if (r && r.ok) {
      slStopPoll();
      SLQR = '';
      INTS['sl'] = r;
      toast('💡 Smart Life conectada');
      render(true);
    } else if (r && r.error && !r.wait) {
      slStopPoll();
      SLQR = '';
      INTS['sl'] = r;
      render(true);
    }
  }, 2000);
}

function slHTML(): string {
  const s = (P.S.settings.integr || {}).smartlife || {};
  if (s.refreshToken || s.configured) {
    const L = (s.devices || []).filter((d) => d.sw);
    const lights = L.filter((d) => d.light);
    const rows = L.map(
      (d) =>
        `<div style="display:flex;align-items:center;gap:10px;padding:7px 0;border-top:1px solid var(--line, #ffffff14)"><span style="font-size:18px">${SL_ICON(d)}</span><b style="flex:1;min-width:0">${esc(d.name)}</b>${d.light && lights.length > 1 ? `<button class="btn sm${s.main === d.id ? ' pri' : ''}" data-act="slmain" data-id="${esc(d.id)}">${s.main === d.id ? '⭐ Principal' : 'Tornar principal'}</button>` : ''}<button class="btn sm" data-act="sltog" data-id="${esc(d.id)}">Acender / apagar</button></div>`,
    ).join('');
    return `<span class="connected"><i>✓</i>Conectado${s.user ? ' · ' + esc(s.user) : ''}</span>
      <div style="margin-top:10px">${rows || '<div class="muted">Nenhuma lâmpada ou tomada na conta ainda. Adicione no app Smart Life e toque em Atualizar.</div>'}</div>
      ${lights.length > 1 ? `<div class="muted" style="font-size:12px;margin-top:6px">A <b>principal</b> é a que ele usa quando você fala só “acende a luz”.</div>` : ''}
      <div style="display:flex;gap:8px;margin-top:10px"><button class="btn sm" data-act="slsync">Atualizar lista</button><button class="btn sm red" data-act="sloff">Desconectar</button></div><div style="margin-top:8px">${intStatus('sl')}</div>`;
  }
  if (SLQR)
    return `<div style="display:flex;gap:16px;align-items:center;flex-wrap:wrap"><img src="${esc(SLQR)}" alt="QR Smart Life" style="width:190px;height:190px;border-radius:12px;background:#fff;padding:6px">
      <div style="flex:1;min-width:220px;line-height:1.6"><b>Agora escaneie com o app Smart Life:</b><br>1. Abra o app <b>Smart Life</b> no celular.<br>2. Vá na aba <b>Eu</b> e toque no ícone de <b>escanear</b> (canto de cima, à direita).<br>3. Aponte para este QR e toque em <b>Confirmar login</b>.<div class="muted" style="margin-top:8px">⏳ Esperando você escanear…</div>
      <button class="btn sm" style="margin-top:8px" data-act="slcancel">Cancelar</button></div></div><div style="margin-top:8px">${intStatus('sl')}</div>`;
  return `<div class="mailsteps"><div><span class="kn">1</span><span>No app <b>Smart Life</b>: aba <b>Eu</b> → ⚙️ <b>Configurações</b> → <b>Conta e segurança</b> → <b>Código do usuário</b>. Copie o código.</span></div>
      <div><span class="kn">2</span><span>Cole aqui e toque em <b>Gerar QR</b>:</span></div></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px"><input class="inp" id="slcode" placeholder="Código do usuário (ex.: ABC12de)" autocomplete="off" style="flex:1;min-width:200px"><button class="btn pri sm" data-act="slqr">Gerar QR</button></div><div style="margin-top:8px">${intStatus('sl')}</div>`;
}

function intStatus(k: string): string {
  const x = INTS[k];
  if (!x) return '';
  if (x.busy) return '<span class="tag">⏳ Testando…</span>';
  return x.ok
    ? `<span class="connected"><i>✓</i>${esc(x.msg)}</span>`
    : `<span class="tag warn">${esc(x.error)}</span>`;
}

export async function intTest(key: string, kind: string, arg?: unknown): Promise<void> {
  INTS[key] = { busy: true };
  render(true);
  INTS[key] = (await api.integrTest(kind, arg)) as IntStatus;
  render(true);
}

export function readHooks(): { name: string; url: string }[] {
  return ((P.S.settings.integr || {}).webhooks || []).map((h, i) => ({
    name: (($('whn' + i) || { value: '' }).value || String(h['name'] || '')).trim(),
    url: (($('whu' + i) || { value: '' }).value || String(h['url'] || '')).trim(),
  }));
}

export function vIntegr(): string {
  const I = P.S.settings.integr || {};
  const hooks = I.webhooks || [];
  const td = I.todoist || {};
  const ha = I.ha || {};
  const tg = I.telegram || {};
  const card = (icHtml: string, title: string, sub: string, body: string) =>
    `<div class="group"><div class="row" style="display:block"><div class="lbl" style="margin-bottom:10px"><b>${icHtml} ${title}</b><span>${sub}</span></div>${body}</div></div>`;
  return `<h1>Integrações</h1><div class="lead">Conecte o ${esc(name())} a outros apps. Depois é só pedir por voz. As chaves ficam guardadas só neste PC.</div>
  <h2>Agendas e e-mail</h2>${card('📅', 'Google Agenda, Outlook, iCloud e e-mail', 'Traga os eventos da sua agenda e os seus e-mails para o entalho e o resumo do dia.', `<button class="btn" data-tab="phone">Abrir Celular e agendas →</button>${P.S.settings.gcal && P.S.settings.gcal.lastSync ? ' <span class="connected"><i>✓</i>Agenda conectada</span>' : ''}`)}
  <h2>Música</h2>${card('🎵', 'Onde você ouve música', 'Spotify, YouTube Music, Deezer, YouTube ou navegador.', '<button class="btn" data-tab="music">Abrir Música →</button>')}
  <h2>Vídeos</h2>${card('📸', 'Instagram (baixar Reels)', 'O login é pedido no primeiro download e fica guardado só neste PC.', '<button class="btn" data-act="igsair">Sair do Instagram</button>')}
  <h2>Automação</h2>${card(
    '⚡',
    'Webhooks (Zapier, Make, IFTTT, n8n, Home Assistant)',
    `Crie uma automação que começa com "Webhook" no Zapier/Make/IFTTT/n8n, cole o endereço aqui e dê um nome. Depois diga: <b>“${esc(name())}, dispara planilha de gastos: almoço 35 reais”</b>. O ${esc(name())} envia <code>evento</code>, <code>texto</code> e <code>quando</code>.`,
    `${hooks.map((h, i) => `<div style="display:flex;gap:8px;margin-bottom:8px;flex-wrap:wrap"><input class="inp" data-key="whn${i}" id="whn${i}" value="${esc(h.name)}" placeholder="Nome (ex.: planilha de gastos)" style="width:190px"><input class="inp" data-key="whu${i}" id="whu${i}" value="${esc(h.url)}" placeholder="https://hooks.zapier.com/…" style="flex:1;min-width:200px"><button class="btn sm" data-whtest="${i}">Testar</button><button class="btn sm red" data-whdel="${i}">Remover</button></div>${intStatus('wh' + i)}`).join('')}
    <button class="btn sm pri" data-act="whadd">+ Adicionar webhook</button>${hooks.length ? ' <button class="btn sm" data-act="whsave">Salvar</button>' : ''}`,
  )}
  <h2>Tarefas</h2>${card(
    '✅',
    'Todoist',
    `Diga <b>“adiciona no Todoist: pagar a conta amanhã 10h”</b> ou <b>“o que tem no Todoist hoje?”</b>. Pegue o token em todoist.com → Configurações → Integrações → Desenvolvedor → <b>Token da API</b>.`,
    `<div style="display:flex;gap:8px;flex-wrap:wrap"><input class="inp" type="password" data-key="tdtok" id="tdtok" value="" placeholder="${td.configured ? '•••••••• (token salvo — cole novo para alterar)' : 'Token da API do Todoist'}" style="flex:1;min-width:220px"><button class="btn pri sm" data-act="tdsave">Salvar e testar</button>${td.token || td.configured ? '<button class="btn sm red" data-act="tdoff">Desconectar</button>' : ''}</div><div style="margin-top:8px">${intStatus('todoist')}</div>`,
  )}
  <h2>Casa inteligente</h2>${card('💡', 'Smart Life (lâmpadas e tomadas Wi-Fi)', `Funciona com tudo que está no app <b>Smart Life</b> ou <b>Tuya Smart</b> (Positivo, Intelbras, Elgin, Ekaza e muitas outras). Depois diga <b>“acende a luz”</b>, <b>“apaga a luz do quarto”</b> ou <b>“apaga todas as luzes”</b>, sem precisar lembrar o nome.`, slHTML())}
  ${card(
    '🏠',
    'Home Assistant',
    `Diga <b>“liga a luz da sala”</b>, <b>“desliga o ventilador”</b> ou <b>“ativa a cena cinema”</b>. No Home Assistant: clique no seu perfil → Segurança → <b>Tokens de acesso de longa duração</b> → Criar token.`,
    `<div style="display:flex;gap:8px;flex-wrap:wrap"><input class="inp" data-key="haurl" id="haurl" value="${esc(ha.url)}" placeholder="http://homeassistant.local:8123" style="width:260px"><input class="inp" type="password" data-key="hatok" id="hatok" value="" placeholder="${ha.configured ? '•••••••• (token salvo — cole novo para alterar)' : 'Token de longa duração'}" style="flex:1;min-width:200px"><button class="btn pri sm" data-act="hasave">Salvar e testar</button>${ha.token || ha.configured ? '<button class="btn sm red" data-act="haoff">Desconectar</button>' : ''}</div><div style="margin-top:8px">${intStatus('ha')}</div>`,
  )}
  <h2>Mensagens</h2>${card(
    '📨',
    'Telegram (mensagens para você)',
    `O ${esc(name())} te manda mensagens no Telegram: <b>“me manda no Telegram a lista de compras”</b>. No Telegram, fale com <b>@BotFather</b> → /newbot → copie o token e cole aqui. Depois abra o seu bot, toque em <b>Começar</b> e mande “oi”.`,
    `<div style="display:flex;gap:8px;flex-wrap:wrap"><input class="inp" type="password" data-key="tgtok" id="tgtok" value="" placeholder="${tg.configured ? '•••••••• (token salvo — cole novo para alterar)' : 'Token do bot (123456:ABC…)'}" style="flex:1;min-width:220px"><button class="btn pri sm" data-act="tgsave">Salvar e testar</button>${tg.token || tg.configured ? '<button class="btn sm red" data-act="tgoff">Desconectar</button>' : ''}</div><div style="margin-top:8px">${intStatus('telegram')}${tg.chatId && !INTS['telegram'] ? '<span class="connected"><i>✓</i>Conectado</span>' : ''}</div>`,
  )}
  <div class="muted" style="margin-top:14px;font-size:12px">Quer outra integração? Crie com um Webhook no Zapier/Make, que conecta com milhares de apps (Planilhas Google, Notion, Trello, Slack…).</div>`;
}

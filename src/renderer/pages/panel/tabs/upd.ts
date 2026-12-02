/** Aba Atualizações: versão atual, verificação, instalação e histórico de novidades. */
import { esc } from '../../../shared/ui/esc';
import type { LatestJson } from '../../../../shared/types/updater';
import { P, name } from '../ctx';

export function vUpd(): string {
  const UPD = P.UPD;
  return `<h1>Atualizações</h1><div class="lead">${UPD && UPD.available ? `🎉 Tem versão nova do ${esc(name())}! Toque em Atualizar agora.` : `O ${esc(name())} procura atualizações sozinho e avisa no entalho quando sair uma nova.`}</div>
  <div class="group">
    <div class="row"><div class="lbl"><b>Versão ${esc(UPD ? UPD.current : '')}</b><span>${UPD && UPD.available ? `🎉 Versão ${esc((UPD.latest as LatestJson).version)} disponível!` : UPD && UPD.lastCheck ? 'Você está na versão mais nova ✓' : 'O ' + esc(name()) + ' procura atualizações sozinho e avisa quando sair uma nova.'}</span></div>
      ${UPD && UPD.available ? (UPD.downloading ? `<div style="width:200px"><b style="font-size:12px">Baixando ${UPD.pct}%</b><div class="prog"><i style="width:${UPD.pct}%"></i></div></div>` : '<button class="btn pri sm" data-act="updinstall">Atualizar agora</button>') : `<button class="btn sm" data-act="updcheck">${UPD && UPD.checking ? 'Procurando…' : 'Procurar atualização'}</button>`}</div>
    ${UPD && UPD.error ? `<div class="row"><span class="tag warn">${esc(UPD.error)}</span></div>` : ''}
    ${UPD && UPD.available && (UPD.latest as LatestJson).notes ? `<div class="row" style="display:block"><b>Novidades da ${esc((UPD.latest as LatestJson).version)}</b><ul style="margin:8px 0 0 18px;color:var(--fg2);line-height:1.7">${((UPD.latest as LatestJson).notes || []).map((n) => `<li>${esc(n)}</li>`).join('')}</ul></div>` : ''}
  </div>
  <h2>O que há de novo</h2><div class="group">${((UPD ? UPD.history : []) as { version?: string; date?: string; notes?: string[] }[]).map((h) => `<div class="row" style="display:block"><b>Versão ${esc(h.version)}</b> <span class="muted" style="font-size:12px">· ${new Date(h.date + 'T12:00').toLocaleDateString('pt-BR')}</span><ul style="margin:8px 0 0 18px;color:var(--fg2);line-height:1.7">${(h.notes || []).map((n: unknown) => `<li>${esc(n)}</li>`).join('')}</ul></div>`).join('')}</div>`;
}

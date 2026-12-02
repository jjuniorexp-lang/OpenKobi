/** Aba Proteção com rosto: cadastro facial (face-api.js + KFace), senha de reserva e teste da tela de bloqueio. */
import { api } from '../../../shared/api-client';
import { KFace } from '../../../shared/face/kface';
import { esc } from '../../../shared/ui/esc';
import { $, P, name, render, sw, toast } from '../ctx';
import type { Cam, Enroll, FaceSt } from '../types';

let confirmDel = false;
let ENR: Enroll = { on: false, step: 0, descs: [], msg: '', stream: null, busy: false };
let CAMS: Cam[] | null = null;
// lista as câmeras só quando a tela do rosto precisa (perguntar ao Windows liga o serviço de câmera do Chromium, ~65 MB a mais)
let camsLoading = false;
export function initCams(): void {
  if (camsLoading) return;
  camsLoading = true;
  void (async () => {
    try {
      const l = await navigator.mediaDevices.enumerateDevices();
      CAMS = [{ id: '', label: 'Câmera padrão do Windows' }].concat(
        l
          .filter((d) => d.kind === 'videoinput' && d.deviceId)
          .map((d, i) => ({
            id: d.deviceId,
            label: d.label || 'Câmera ' + (i + 1),
          })),
      );
    } catch {
      CAMS = [];
    }
    camsLoading = false;
    if (P.tab === 'secure') render(true);
  })();
}

export async function loadFace(): Promise<void> {
  P.FST = (await api.faceStatus()) as FaceSt;
  if (P.tab === 'secure') render(true);
}

export function cancelEnroll(): void {
  ENR.on = false;
}

export async function savePin(): Promise<void> {
  const a = $('pin1').value.trim();
  const b = $('pin2').value.trim();
  if (!/^\d{4,8}$/.test(a)) {
    toast('A senha precisa ter de 4 a 8 números');
    return;
  }
  if (a !== b) {
    toast('As duas senhas estão diferentes');
    return;
  }
  const ok = await api.pinSet(a);
  toast(ok ? 'Senha salva 🔒' : 'Não deu para salvar');
  P.FST = (await api.faceStatus()) as FaceSt;
  render(true);
}

export async function lockTest(): Promise<void> {
  const ok = await api.lockShow('teste');
  if (!ok) toast('Cadastre o rosto e a senha primeiro');
}

export async function confirmFaceClear(): Promise<void> {
  if (!confirmDel) {
    confirmDel = true;
    toast('Clique de novo em Apagar para confirmar');
    setTimeout(() => {
      confirmDel = false;
    }, 4000);
    return;
  }
  confirmDel = false;
  await api.faceClear();
  P.FST = (await api.faceStatus()) as FaceSt;
  toast('Rosto e senha apagados');
  render(true);
}

function enrollHTML(): string {
  const pct = Math.round((ENR.descs.length / 8) * 100);
  return `<div class="enroll"><div class="ecam"><video id="ev" playsinline muted></video><i class="ering" style="--p:${pct}%"></i></div>
    <div class="etxt"><b id="emsg">${esc(ENR.msg || 'Ligando a câmera…')}</b><span>${ENR.descs.length}/8 fotos do seu rosto</span><div class="prog"><i style="width:${pct}%"></i></div><button class="btn sm" data-act="fcancel">Cancelar</button></div></div>`;
}

function paintEnroll(): void {
  const pct = Math.round((ENR.descs.length / 8) * 100);
  const m = $('emsg');
  if (m) m.textContent = ENR.msg;
  const r = document.querySelector<HTMLElement>('.ering');
  if (r) r.style.setProperty('--p', pct + '%');
  const p = document.querySelector<HTMLElement>('.enroll .prog i');
  if (p) p.style.width = pct + '%';
  const sp = document.querySelector<HTMLElement>('.etxt span');
  if (sp) sp.textContent = ENR.descs.length + '/8 fotos do seu rosto';
}

function loadScript(src: string): Promise<Event> {
  return new Promise((ok, bad) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = ok;
    s.onerror = bad;
    document.head.appendChild(s);
  });
}

export async function enrollStart(): Promise<void> {
  if (ENR.on) return;
  ENR = {
    on: true,
    descs: [],
    msg: 'Ligando a câmera…',
    stream: null,
    busy: true,
  };
  render(true);
  try {
    // o original carregava face-api.js e kface.js na primeira vez; o kface agora é módulo
    if (typeof faceapi === 'undefined') await loadScript('face/face-api.js');
    ENR.stream = await KFace.camera($('ev'), (P.S.settings.faceLock || {}).camId || undefined);
    ENR.msg = 'Preparando…';
    paintEnroll();
    await KFace.load();
    const tips = [
      'Olhe para a câmera 🙂',
      'Agora vire um pouquinho para a esquerda',
      'Um pouquinho para a direita',
      'Levante um pouco o queixo',
      'Abaixe um pouco o queixo',
      'Olhe para a câmera de novo',
      'Sorria 😄',
      'Só mais uma!',
    ];
    let last = 0;
    while (ENR.on && ENR.descs.length < 8) {
      const v = $('ev');
      if (!v) break;
      ENR.msg = tips[ENR.descs.length] as string;
      paintEnroll();
      const r = await KFace.describe(v as unknown as HTMLVideoElement);
      if (r && r.score > 0.6 && Date.now() - last > 550) {
        ENR.descs.push(r.d);
        last = Date.now();
        paintEnroll();
      } else if (!r) {
        ENR.msg = 'Não estou vendo seu rosto — chegue mais perto e acenda a luz 💡';
        paintEnroll();
      }
      await new Promise((ok) => setTimeout(ok, 150));
    }
    if (ENR.on && ENR.descs.length >= 8) {
      const ok = await api.faceSave(ENR.descs);
      toast(ok ? 'Rosto cadastrado! 🎉' : 'Não deu para salvar');
      if (api.kobiMood) api.kobiMood('love');
    }
  } catch (e) {
    toast(
      'Não consegui usar a câmera: ' +
        (e && (e as Error).name === 'NotAllowedError'
          ? 'permissão negada'
          : (e as Error).message || e),
    );
  }
  KFace.stop(ENR.stream);
  ENR.on = false;
  P.FST = (await api.faceStatus()) as FaceSt;
  render(true);
}

export function vSecure(): string {
  const FST = P.FST;
  if (!FST) {
    if (!P.IDXING) void loadFace();
    return '<h1>Proteção com rosto</h1><div class="lead">Carregando…</div>';
  }
  const f = P.S.settings.faceLock || {};
  const ready = FST.enrolled >= 3 && FST.pin;
  const step1 =
    FST.enrolled >= 3
      ? `<span class="tag ok">✓ Rosto cadastrado</span><button class="btn sm" data-act="fenroll">Cadastrar de novo</button>`
      : `<button class="btn pri sm" data-act="fenroll">📷 Cadastrar meu rosto</button>`;
  return `<h1>Proteção com rosto</h1><div class="lead">Quando você ligar o PC, o ${esc(name())} aparece na tela, te reconhece pela webcam e libera. Se não der (câmera desligada, pouca luz), você usa a sua senha de números.</div>
    ${ENR.on ? enrollHTML() : ''}
    <h2>1 · Seu rosto</h2><div class="group"><div class="row"><div class="lbl"><b>Cadastrar o rosto</b><span>Olhe para a câmera por uns 5 segundos, mexendo um pouquinho a cabeça. Fica guardado só neste PC, criptografado.</span></div>${step1}</div>
      ${CAMS === null && !P.IDXING ? (initCams(), '') : ''}${CAMS && CAMS.length > 2 ? `<div class="row"><div class="lbl"><b>Câmera</b></div><select class="inp" data-selchange="faceLock.camId" style="max-width:280px">${CAMS.map((m) => `<option value="${esc(m.id)}"${(f.camId || '') === m.id ? ' selected' : ''}>${esc(m.label)}</option>`).join('')}</select></div>` : ''}</div>
    <h2>2 · Senha de reserva</h2><div class="group"><div class="row"><div class="lbl"><b>${FST.pin ? '✓ Senha cadastrada' : 'Crie uma senha de 4 a 8 números'}</b><span>Para entrar se o reconhecimento falhar. Não esqueça!</span></div>
      <input class="inp" id="pin1" type="password" inputmode="numeric" maxlength="8" placeholder="${FST.pin ? 'Nova senha' : 'Senha'}" style="width:120px"><input class="inp" id="pin2" type="password" inputmode="numeric" maxlength="8" placeholder="Repita" style="width:120px"><button class="btn ${FST.pin ? '' : 'pri '}sm" data-act="pinsave">${FST.pin ? 'Trocar' : 'Salvar'}</button></div></div>
    <h2>3 · Ligar</h2><div class="group">
      <div class="row"><div class="lbl"><b>Proteção com rosto</b><span>${ready ? 'Pronto para ligar.' : 'Cadastre o rosto e a senha primeiro.'}</span></div>${ready ? sw('faceLock.on', !!f.on) : '<span class="tag">Falta cadastrar</span>'}</div>
      ${
        f.on
          ? `<div class="row"><div class="lbl"><b>Ao ligar o PC</b><span>Quando o ${esc(name())} abre junto com o Windows</span></div>${sw('faceLock.onBoot', f.onBoot !== false)}</div>
      <div class="row"><div class="lbl"><b>Ao desbloquear ou voltar da suspensão</b><span>Depois que você entra no Windows de novo</span></div>${sw('faceLock.onUnlock', !!f.onUnlock)}</div>`
          : ''
      }
      ${ready ? `<div class="row"><div class="lbl"><b>Testar agora</b><span>Mostra a tela de proteção para você ver como fica</span></div><button class="btn sm" data-act="locktest">🔐 Testar</button></div>` : ''}
      ${FST.enrolled || FST.pin ? `<div class="row"><div class="lbl"><b>Apagar rosto e senha</b><span>Desliga a proteção e apaga tudo do PC</span></div><button class="btn sm red" data-act="faceclear">Apagar</button></div>` : ''}</div>
    <p class="muted" style="margin:10px 4px 0;font-size:12px">⚠️ É uma camada a mais do ${esc(name())}, não substitui a senha do Windows: quem conhece o Windows consegue passar por ela (ex.: Ctrl+Alt+Del). Para segurança de verdade, mantenha também a senha ou o PIN do Windows.</p>`;
}

/** Abas Minha conta (perfil local), Avisos e Suporte. */
import { api } from '../../../shared/api-client';
import { esc } from '../../../shared/ui/esc';
import { $, P, name, render, renderNav, setS, softRender, toast } from '../ctx';
import type { Aviso } from '../types';

const dtBR = (t?: string | number | Date): string => {
  const d = new Date(t as string);
  return (
    d.toLocaleDateString('pt-BR') +
    ' ' +
    d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
  );
};

export const avisosNovos = (): number =>
  (P.AVISOS || []).filter((a) => !(P.S.settings.avisosVistos || []).includes(a.id as string)).length;

export function vAvisos(): string {
  const vistos = P.S.settings.avisosVistos || [];
  return `<h1>Avisos</h1><div class="lead">Recados e novidades do ${esc(name())}.</div>
  ${
    P.AVISOS === null
      ? '<div class="group"><div class="row"><span class="muted">Carregando…</span></div></div>'
      : !P.AVISOS.length
        ? '<div class="group"><div class="row"><span class="muted">Nenhum aviso por enquanto. Quando tiver novidade, ela aparece aqui.</span></div></div>'
        : P.AVISOS.map(
            (
              a,
            ) => `<div class="group"><div class="row" style="display:block">${vistos.includes(a.id as string) ? '' : '<span class="tag ok" style="float:right">NOVO</span>'}<b>${esc(a.titulo || 'Aviso')}</b> <span class="muted" style="font-size:12px">· ${dtBR(a.at)}</span>
      <div style="white-space:pre-wrap;margin-top:8px;line-height:1.6;color:var(--fg2)">${esc(a.text)}</div>${a.link ? `<div style="margin-top:10px"><button class="btn sm" data-avlink="${esc(a.link)}">Abrir link →</button></div>` : ''}</div></div>`,
          ).join('')
  }`;
}

export function vSuporte(): string {
  const links = P.KOBI_SITE
    ? `<div style="display:flex;gap:8px;flex-wrap:wrap;margin:12px 0 18px;position:relative;z-index:1"><button class="btn sm" data-avlink="${esc(P.KOBI_SITE)}/mapa">🗺️ Mapa de atualizações →</button><button class="btn pri sm" data-avlink="${esc(P.KOBI_SITE)}/suporte">Abrir site de suporte →</button></div>`
    : '';
  return `<h1>Suporte</h1><div class="lead">Consulte a documentação local, atalhos rápidos e diagnósticos do ${esc(name())}.</div>${links}
  <h2>Primeiros passos</h2><div class="group">
    <div class="row"><div class="lbl"><b>Chamar por voz ou teclado</b><span>Diga "Ei, ${esc(name())}" quando a escuta estiver ligada, ou segure o atalho de conversa no topo</span></div><button class="btn sm" data-tab="keys">Ver atalhos</button></div>
    <div class="row"><div class="lbl"><b>Configurar IA (Cérebro)</b><span>Conecte Groq/Gemini grátis ou baixe o modelo local com Ollama</span></div><button class="btn sm" data-tab="brain">Abrir Cérebro</button></div>
    <div class="row"><div class="lbl"><b>Entalho não aparece ou piscou?</b><span>Ative o modo de compatibilidade de vídeo nas configurações do entalho</span></div><button class="btn sm" data-tab="notch">Ajustar Entalho</button></div>
  </div>
  <h2>Diagnóstico e arquivos</h2><div class="group">
    <div class="row"><div class="lbl"><b>Captura completa de telas</b><span>Gera prints com scroll de todas as abas para revisar visual e layout</span></div><button class="btn sm pri" data-act="captureall">📸 Capturar tudo</button></div>
    <div class="row"><div class="lbl"><b>Pasta de dados e registros</b><span>Abre a pasta com configurações, memórias e logs locais do ${esc(name())}</span></div><button class="btn sm" data-act="data">Abrir pasta</button></div>
  </div>`;
}

export async function loadAvisos(): Promise<void> {
  try {
    const r = (await api.newsGet()) as { avisos?: Aviso[] } | null;
    if (r && Array.isArray(r.avisos)) P.AVISOS = r.avisos;
  } catch {
    // ignorado como no original
  }
  if (P.AVISOS === null) P.AVISOS = [];
  if (P.tab === 'avisos') {
    render(true);
    markAvisos();
  } else if (P.tab === 'home') softRender();
  else renderNav();
}

export function markAvisos(): void {
  const ids = (P.AVISOS || []).map((a) => a.id);
  if (ids.some((i) => !(P.S.settings.avisosVistos || []).includes(i as string)))
    setS('avisosVistos', ids.slice(0, 50));
}

export const avatarHTML = (ini: unknown, size: number): string =>
  P.S.settings.avatar
    ? `<img src="${esc(P.S.settings.avatar)}" alt="" style="width:${size}px;height:${size}px;border-radius:50%;object-fit:cover;display:block">`
    : esc(ini);

export function vConta(): string {
  const nome = P.S.settings.userName || name();
  const ini = (nome.trim()[0] || 'K').toUpperCase();
  return `<h1>Minha conta</h1><div class="lead">Sua foto e seu perfil local.</div>
  <div class="group"><div class="row" style="gap:18px">
    <div style="width:84px;height:84px;border-radius:50%;background:var(--acc,#9BF35A);color:#0b0b10;display:grid;place-items:center;font:800 34px/1 'Segoe UI',sans-serif;flex:none;overflow:hidden">${avatarHTML(ini, 84)}</div>
    <div class="lbl" style="flex:1"><b style="font-size:18px">${esc(nome)}</b><span>Perfil local</span></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn sm pri" data-act="fotoperfil">${P.S.settings.avatar ? 'Trocar foto' : 'Colocar foto'}</button>${P.S.settings.avatar ? '<button class="btn sm" data-act="fototira">Tirar foto</button>' : ''}</div>
  </div></div>
  <input type="file" id="fotoInp" accept="image/png,image/jpeg,image/webp" style="display:none">`;
}

// foto de perfil: reduz para 160 px e guarda neste computador
export function escolherFoto(): void {
  const inp = $('fotoInp');
  if (!inp) return;
  inp.onchange = () => {
    const f = inp.files && inp.files[0];
    if (!f) return;
    if (f.size > 15e6) {
      toast('Essa imagem é grande demais');
      return;
    }
    // lê como data: (a política de segurança do painel bloqueia imagens blob:)
    const img = new Image();
    const rd = new FileReader();
    img.onload = () => {
      const s = 160;
      const c = document.createElement('canvas');
      c.width = c.height = s;
      const g = c.getContext('2d') as CanvasRenderingContext2D;
      const m = Math.min(img.width, img.height);
      g.drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, 0, 0, s, s);
      void setS('avatar', c.toDataURL('image/jpeg', 0.85));
      render(true);
      toast('Foto atualizada 📸');
    };
    img.onerror = () => toast('Não consegui abrir essa imagem');
    rd.onload = () => {
      img.src = String(rd.result || '');
    };
    rd.onerror = () => toast('Não consegui abrir essa imagem');
    rd.readAsDataURL(f);
    inp.value = '';
  };
  inp.click();
}

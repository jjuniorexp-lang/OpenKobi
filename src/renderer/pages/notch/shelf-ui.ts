/** Gaveta de arquivos do entalho (4.9.21, notch.js:2328-2395, 2461-2470): HTML e extração de link do YouTube. */
import { esc } from '../../shared/ui/esc';
import type { ShelfState } from './types';

export function kb(n: number): string {
  return n >= 1048576
    ? (n / 1048576).toFixed(1).replace('.', ',') + ' MB'
    : Math.max(1, Math.round(n / 1024)) + ' KB';
}

export function ytIdFromStr(s?: string): string {
  return (
    /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})/.exec(
      s || '',
    ) || []
  )[1] || '';
}

/** 4.9.25: Reels, post ou IGTV do Instagram. */
export function igIdFromStr(s?: string): string {
  return (/instagram\.com\/(?:[\w.]+\/)?(?:reels?|p|tv)\/([\w-]{5,40})/.exec(s || '') || [])[1] || '';
}

/** O link de vídeo que a gaveta sabe baixar (`ig:<código>` no Instagram). */
export function mediaOf(s: string): { id: string; ig?: string } | null {
  const y = ytIdFromStr(s);
  if (y) return { id: y };
  const g = igIdFromStr(s);
  return g ? { ig: g, id: 'ig:' + g } : null;
}

export function ytIdOf(uri: string, text: string, html: string, img: string): string {
  return (
    ytIdFromStr(uri) ||
    ytIdFromStr(text) ||
    ytIdFromStr((/<a[^>]+href="([^"]+)"/i.exec(html) || [])[1]) ||
    ytIdFromStr(img.replace(/.*\/vi(?:_webp)?\/([\w-]{11})\/.*/, 'youtu.be/$1'))
  );
}

const YT_OPT: readonly [string, string, string, string][] = [
  ['video', '🎬', 'Vídeo', 'MP4 com som'],
  ['audio', '🎧', 'Música', 'Só o áudio'],
  ['capa', '🖼️', 'Capa', 'Imagem JPG'],
  ['link', '🔗', 'Link', 'Guardar o link'],
];

const IGTH =
  '<div class="igth"><svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="#fff"/></svg></div>';
const medThumb = (id: string): string =>
  id.startsWith('ig:')
    ? IGTH
    : `<img src="https://i.ytimg.com/vi/${esc(id)}/mqdefault.jpg" alt="">`;

const TRAY_SVG =
  '<svg viewBox="0 0 48 48" fill="none"><path class="tr-arrow" d="M24 6v20m0 0-7-7m7 7 7-7" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M8 28v8a5 5 0 0 0 5 5h22a5 5 0 0 0 5-5v-8h-9a7 7 0 0 1-14 0z" fill="currentColor" opacity=".9"/></svg>';

export function shelfHTML(SHELF: ShelfState, DROP: boolean): string {
  const it = SHELF.items,
    sel = SHELF.sel;
  const tiles = it
    .map(
      (x) => `<div class="shi${sel.has(x.name) ? ' sel' : ''}" draggable="true" data-shname="${esc(x.name)}" title="${esc(x.name)}\nArraste para onde quiser">
      <button class="shck" data-shi="${esc(x.name)}" title="Selecionar">${sel.has(x.name) ? '✓' : ''}</button>
      <button class="shx" data-shx="${esc(x.name)}" title="Tirar da gaveta">×</button>
      <div class="shim${x.img ? ' ph' : ''}">${x.thumb ? `<img src="${esc(x.thumb)}" alt="" draggable="false">` : `<span>${x.folder ? '📁' : '📄'}</span>`}</div>
      <small>${esc(x.name)}</small><em>${x.folder ? 'pasta' : kb(x.size)}</em></div>`,
    )
    .join('');
  const head = `<div class="shh"><b>🗂️ Gaveta</b><span>${it.length ? (sel.size ? `${sel.size} selecionado${sel.size > 1 ? 's' : ''} · arraste para levar todos` : `${it.length} guardado${it.length > 1 ? 's' : ''} · arraste para onde quiser`) : ''}</span><span style="flex:1"></span>${it.length ? `<button class="chip" data-shelf="all">${sel.size === it.length ? 'Desmarcar' : 'Selecionar tudo'}</button><button class="chip" data-shelf="del">${sel.size ? 'Apagar selecionados' : 'Limpar'}</button>` : ''}<button class="chip" data-shelf="folder" title="Abrir a pasta da gaveta">📂</button></div>`;
  const body = it.length
    ? `<div class="shg">${tiles}</div>`
    : `<div class="shempty2"><div class="se-ic">${TRAY_SVG}</div><b>Solte aqui o que quiser guardar</b><small>Arraste do PC, de qualquer site, do YouTube ou do Instagram (ou só copie o link do vídeo). Depois é só arrastar daqui para o WhatsApp, e-mail ou uma pasta.</small>
      <div class="se-pills"><span><i>📁</i>Arquivos e pastas</span><span><i>🖼️</i>Imagens de sites</span><span class="yt"><i>▶</i>YouTube: vídeo ou música</span><span class="yt"><i>📸</i>Reels do Instagram</span></div></div>`;
  const y = SHELF.yt;
  const src = y?.ig ? 'Instagram' : 'YouTube';
  const ytBox = y
    ? `<div class="ytc${y.ig ? ' ig' : ''}"><div class="ytc-top"><div class="ytc-th">${medThumb(y.id)}<span class="ytc-play">▶</span></div>
      <div class="ytc-info"><small>${y.clip ? '🔗 LINK COPIADO · ' + src.toUpperCase() : 'VÍDEO DO ' + src.toUpperCase()}</small><b>${esc(y.title || 'Vídeo do ' + src)}</b><span>${y.clip ? 'Deseja baixar o vídeo?' : 'O que você quer guardar na gaveta?'}</span></div><button class="ytc-x" data-yt="x" title="Cancelar">×</button></div>
      <div class="ytc-opts"${y.ig ? ' style="grid-template-columns:repeat(3,1fr)"' : ''}>${YT_OPT.filter(([k]) => !(y.ig && k === 'capa'))
        .map(([k, ic, t, s]) => `<button class="ytc-o ${k}" data-yt="${k}"><i>${ic}</i><b>${t}</b><small>${s}</small></button>`)
        .join('')}</div></div>`
    : '';
  const D = SHELF.dl;
  const dlBox = D
    ? `<div class="ytd ${D.kind}"><div class="ytc-th">${medThumb(D.id)}<span class="ytd-k">${D.kind === 'audio' ? '🎧' : '🎬'}</span></div>
      <div class="ytc-info"><small>${D.kind === 'audio' ? 'BAIXANDO A MÚSICA' : 'BAIXANDO O VÍDEO'}</small><b>${esc(D.title || '')}</b>
      <div class="shpb${D.pct ? '' : ' ind'}"><i style="width:${D.pct || 0}%"></i></div><div class="ytd-st"><span>${D.step === 'iglogin' ? '📸 Entre no seu Instagram na janela que abriu · só na primeira vez' : D.step === 'prep' ? 'Preparando o baixador · só na primeira vez' : D.step === 'ffmpeg' ? 'Preparando o juntador de vídeo · só na primeira vez (~1 min)' : D.pct ? 'Baixando…' : 'Começando…'}</span><em data-pct>${D.pct ? Math.round(D.pct) + '%' : ''}</em></div></div>
      <button class="ytc-x" data-yt="cancel" title="Cancelar">×</button></div>`
    : '';
  return `<div class="shelf${DROP ? ' drop' : ''}">${head}${ytBox}${dlBox}${(y || D) && !it.length ? '' : body}${SHELF.busy ? `<div class="shbusy">Guardando ${SHELF.busy > 1 ? SHELF.busy + ' itens' : ''}…</div>` : ''}${DROP ? '<div class="shdrop"><span>📥</span><b>Solte aqui para guardar</b></div>' : ''}</div>`;
}

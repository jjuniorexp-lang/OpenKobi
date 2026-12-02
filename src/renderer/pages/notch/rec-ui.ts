/** Gravador de tela do entalho (4.9.21, notch.js:2949-3133): pill ao vivo, prévia da webcam e tela Gravar. */
import { esc } from '../../shared/ui/esc';
import type { RecOpt, RecState } from './types';

export const IC_REC =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="14" rx="3"/><circle cx="12" cy="12" r="3.2" fill="currentColor" stroke="none"/></svg>';

export function defaultRecOpt(): RecOpt {
  return {
    mic: false,
    sys: true,
    hide: false,
    fps: 30,
    res: 'orig',
    cam: false,
    camShape: 'circle',
    camPos: 'br',
    camSize: 'm',
    fmt: 'mp4',
  };
}

export function loadRecOpt(): RecOpt {
  const opt = defaultRecOpt();
  try {
    const raw = JSON.parse(localStorage.getItem('kobiRecOpt') || '{}') as Record<string, unknown>;
    if (raw && typeof raw === 'object') Object.assign(opt, raw);
  } catch {
    // opção salva inválida ou indisponível: mantém o padrão
  }
  return opt;
}

export function saveRecOpt(opt: RecOpt): void {
  try {
    localStorage.setItem('kobiRecOpt', JSON.stringify(opt));
  } catch {
    // armazenamento indisponível
  }
}

export function recClock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000)),
    h = Math.floor(s / 3600),
    m = Math.floor((s % 3600) / 60);
  return (h ? h + ':' + String(m).padStart(2, '0') : String(m)) + ':' + String(s % 60).padStart(2, '0');
}

export function recElapsed(REC: RecState): number {
  return (
    Date.now() -
    REC.at -
    (REC.pausedMs || 0) -
    (REC.paused && REC.pauseAt ? Date.now() - REC.pauseAt : 0)
  );
}

export function recPillOn(REC: RecState): boolean {
  return (
    !!REC &&
    (REC.on ||
      ((Boolean(REC.saved) || Boolean(REC.err) || Boolean(REC.canceled)) &&
        Date.now() - REC.savedAt < (REC.canceled ? 3000 : 7000)))
  );
}

export function recLiveHTML(REC: RecState, hov: boolean): string {
  if (REC.on) {
    const dot = `<span class="rd${REC.paused ? ' pz' : ''}"></span>`;
    if (!hov)
      return `<span class="live rec" title="Gravando · passe o mouse para ver os controles">${dot}${REC.paused ? '<span class="nm">Pausado</span>' : ''}</span>`;
    const mic = REC.mic
      ? `<button class="rb${REC.muted ? ' off' : ''}" data-act="recmute" title="${REC.muted ? 'Ligar o microfone' : 'Mutar o microfone'}">${REC.muted ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M9 9v2a3 3 0 0 0 5 2.2M15 10V5a3 3 0 0 0-6 0M5 11a7 7 0 0 0 11.5 5.3M19 11a7 7 0 0 1-.6 2.8M12 18v3M3 3l18 18"/></svg>' : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="9" y="2.5" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>'}</button>`
      : '';
    return `<span class="live rec on">${dot}<span class="wt" id="recT">${recClock(recElapsed(REC))}</span>
      <button class="rb" data-act="recpause" title="${REC.paused ? 'Continuar' : 'Pausar'}">${REC.paused ? '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13l11-6.5z"/></svg>' : '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6.5" y="5" width="4" height="14" rx="1.2"/><rect x="13.5" y="5" width="4" height="14" rx="1.2"/></svg>'}</button>${mic}
      <button class="rb" data-act="reccancel" title="Cancelar (apaga o vídeo)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M7 7l10 10M17 7L7 17"/></svg></button>
      <button class="stp" data-act="recstop" title="Parar e salvar"><i></i></button></span>`;
  }
  if (REC.canceled) return '<span class="live rec"><span>🗑️</span><span class="nm">Gravação descartada</span></span>';
  if (REC.err)
    return `<span class="live rec" data-act="recview"><span>⚠️</span><span class="nm">${esc(REC.err.slice(0, 60))}</span></span>`;
  return '<span class="live rec" data-act="recplay" title="Abrir o vídeo"><span>✅</span><span class="nm">Gravação salva</span><span class="wt">abrir</span></span>';
}

export function recPrevHTML(o: RecOpt): string {
  const sz = ({ s: 18, m: 25, l: 34 } as Record<string, number>)[o.camSize] || 25,
    sq = o.camShape !== 'round';
  const w = sq ? (sz * 9) / 16 : sz,
    h = sz,
    m = 3.5;
  const rad = o.camShape === 'circle' ? '50%' : o.camShape === 'round' ? '16%' : '4%';
  const pos = `${/^t/.test(o.camPos) ? 'top' : 'bottom'}:${m}%;${/l$/.test(o.camPos) ? 'left' : 'right'}:${(m * 9) / 16}%`;
  return `<div class="recprev"><small>Como a webcam vai aparecer no vídeo</small><div class="rp-scr"><i class="rp-bar"></i><div class="rp-cam" style="width:${w}%;height:${h}%;border-radius:${rad};${pos}"><video id="recPrevV" autoplay muted playsinline></video><span id="recPrevMsg">📷</span></div></div></div>`;
}

export function vRecHTML(
  REC: RecState,
  kname: string,
  isMac: boolean,
  fmtSize: (b: number) => string,
): string {
  const o = REC.opt;
  const seg = (k: keyof RecOpt, label: string, L: [string | number, string][]) =>
    `<div class="recrow"><small>${label}</small><div class="recseg">${L.map(([v, l]) => `<button class="${String(o[k]) === String(v) ? 'on' : ''}" data-recset="${k}" data-v="${esc(String(v))}">${l}</button>`).join('')}</div></div>`;
  if (REC.on)
    return `<div class="rx-on${REC.paused ? ' pz' : ''}"><div class="rx-ring"><i></i></div><b id="recT2">${recClock(recElapsed(REC))}</b><span>${REC.paused ? 'Pausado' : 'Gravando ' + (REC.mode === 'area' ? 'uma área' : 'a tela toda')}${REC.mic && REC.muted ? ' · microfone mudo' : ''}</span>
    <div class="rx-ctl"><button class="rx-cb" data-act="recpause">${REC.paused ? '▶ Continuar' : '⏸ Pausar'}</button>${REC.mic ? `<button class="rx-cb${REC.muted ? ' off' : ''}" data-act="recmute">${REC.muted ? '🔇 Ligar microfone' : '🎙️ Mutar'}</button>` : ''}<button class="rx-cb" data-act="reccancel">✕ Cancelar</button></div>
    <button class="rx-stop" data-act="recstop"><i></i>Parar e salvar</button></div>`;
  const mode = o.mode === 'area' ? 'area' : 'full';
  const sw = (k: keyof RecOpt, ic: string, l: string) =>
    `<button class="rx-sw${o[k] ? ' on' : ''}" data-recopt="${k}"><span>${ic}</span>${l}</button>`;
  const recent = REC.list
    .slice(0, 4)
    .map((f) => {
      const n = f.name.replace(/\.(mp4|webm)$/i, '').replace(/^Gravação de Tela /, '');
      const [dt, hr] = n.split(' às ');
      return `<button class="rx-vid" data-recfile="${esc(f.name)}" title="${esc(f.name)}"><span class="pl">▶</span><b>${esc((hr || '').replace(/\.\d+$/, '').replace('.', ':'))}</b><small>${esc((dt || n).split('-').reverse().slice(0, 2).join('/'))} · ${fmtSize(f.size)}</small></button>`;
    })
    .join('');
  return `<div class="rx">
    <div class="rx-modes">
      <button class="rx-mode${mode === 'full' ? ' on' : ''}" data-recset="mode" data-v="full"><div class="ill"><i class="scr"></i></div><b>Tela toda</b><small>tudo que aparece no monitor</small></button>
      <button class="rx-mode${mode === 'area' ? ' on' : ''}" data-recset="mode" data-v="area"><div class="ill"><i class="scr"><i class="sel"></i></i></div><b>Uma área</b><small>você arrasta e escolhe</small></button>
    </div>
    <div class="rx-sws">${sw('mic', '🎙️', 'Microfone')}${isMac ? '' : sw('sys', '🔊', 'Som do PC')}${sw('cam', '📷', 'Webcam')}${sw('hide', '🙈', `Esconder ${esc(kname)}`)}</div>
    <button class="rx-go" data-recgo="${mode}"${REC.busy ? ' disabled' : ''}><i></i>${REC.busy ? 'Começando…' : mode === 'area' ? 'Escolher área e gravar' : 'Gravar a tela toda'}</button>
    <button class="rx-more" data-recopt="adv">${o.adv ? '▾' : '▸'} Qualidade e formato <small>${esc(String(o.fps))} FPS · ${o.res === 'orig' ? 'Original' : esc(String(o.res)) + 'p'} · ${esc(String(o.fmt).toUpperCase())}${o.cam ? ' · webcam' : ''}</small></button>
    ${
      o.adv
        ? `<div class="recg">
      ${seg('fps', 'Quadros por segundo', [
        [24, '24'],
        [30, '30'],
        [60, '60 FPS'],
      ])}
      ${seg('res', 'Resolução', [
        ['orig', 'Original'],
        ['1080', '1080p'],
        ['720', '720p'],
        ['480', '480p'],
      ])}
      ${seg('fmt', 'Formato do arquivo', [
        ['mp4', 'MP4'],
        ['webm', 'WebM'],
      ])}
      ${
        o.cam
          ? recPrevHTML(o) +
            seg('camShape', 'Formato da webcam', [
              ['circle', '⬤ Círculo'],
              ['round', '▢ Arredondada'],
              ['square', '■ Quadrada'],
            ]) +
            seg('camPos', 'Posição da webcam', [
              ['tl', '↖'],
              ['tr', '↗'],
              ['bl', '↙'],
              ['br', '↘'],
            ]) +
            seg('camSize', 'Tamanho da webcam', [
              ['s', 'Pequena'],
              ['m', 'Média'],
              ['l', 'Grande'],
            ])
          : ''
      }
    </div>`
        : ''
    }
    <div class="rx-recent"><small>Últimas gravações</small><button data-recdir="">Abrir pasta ↗</button></div>
    ${recent ? `<div class="rx-vids">${recent}</div>` : '<div class="rx-empty">Nenhuma gravação ainda. O vídeo vai para Vídeos\\OpenKobi.</div>'}
  </div>`;
}

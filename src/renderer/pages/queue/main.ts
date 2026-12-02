/** Fila do Spotify (conversão de queue.js): fecha sozinha quando o mouse sai; clique numa faixa para tocar. */
import { api } from '../../shared/api-client';
import { $ } from '../../shared/ui/dom';
import { esc } from '../../shared/ui/esc';

interface Track {
  name: string;
  artist: string;
  art?: string | null;
}
interface QueueData {
  connected?: boolean;
  error?: string;
  current?: Track | null;
  items: Track[];
}

const list = $('list');
const close = (): void => void api.closeQueue();
$('x').onclick = close;
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') close();
});

// fecha sozinho quando o mouse sai (ou se nunca entrar)
let inside = false,
  leaveT = setTimeout(() => {
    if (!inside) close();
  }, 4000);
document.addEventListener('mouseenter', () => {
  inside = true;
  clearTimeout(leaveT);
});
document.addEventListener('mouseleave', () => {
  inside = false;
  clearTimeout(leaveT);
  leaveT = setTimeout(close, 700);
});
window.addEventListener('blur', () => {
  if (!inside) close();
});

const img = (t: Track | null | undefined): string =>
  t && t.art ? `<img src="${esc(t.art)}" draggable="false">` : '<span class="ph"></span>';
void (async function () {
  const q = (await api.queueData()) as QueueData;
  if (!q.connected) {
    list.innerHTML = `<div class="msg"><div class="big">🎧</div>Para ver a <b>fila</b> e a <b>capa do álbum</b>, conecte sua conta do Spotify.<br><button class="btn" id="cn">Conectar Spotify</button></div>`;
    $('cn').onclick = () => {
      void api.openSettings('music');
      close();
    };
    return;
  }
  if (q.error && !q.items.length) {
    list.innerHTML = `<div class="msg"><div class="big">🎵</div>${esc(q.error)}</div>`;
    return;
  }
  let h = '';
  if (q.current)
    h += `<div class="sec">Tocando agora</div><div class="it cur">${img(q.current)}<div class="tx"><div class="t">${esc(q.current.name)}</div><div class="a">${esc(q.current.artist)}</div></div></div>`;
  h += `<div class="sec">A seguir · clique para tocar</div>`;
  h += q.items.length
    ? q.items
        .map(
          (t, i) =>
            `<button class="it" data-i="${i}"><span class="n">${i + 1}</span>${img(t)}<div class="tx"><div class="t">${esc(t.name)}</div><div class="a">${esc(t.artist)}</div></div><span class="go">TOCAR</span></button>`,
        )
        .join('')
    : '<div class="msg">A fila está vazia.</div>';
  list.innerHTML = h;
  list.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-i]');
    if (!b) return;
    void api.skipTo(Number(b.dataset['i']));
    (b.querySelector('.go') as Element).textContent = '▶';
    setTimeout(close, 400);
  });
})();

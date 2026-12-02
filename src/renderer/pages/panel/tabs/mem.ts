/** Aba Memória: mapa visual de memórias (MemGraph) e lista editável. */
import { esc } from '../../../shared/ui/esc';
import { MemGraph, type MemGraphInstance } from '../../notch/memgraph';
import { P, name, render, sw } from '../ctx';

let PMEM: MemGraphInstance | null = null;
let PMEMCV: HTMLCanvasElement | null = null;
let PMEMQ = '';
let PMEMSEL = '';

export function clearMemSel(): void {
  PMEMSEL = '';
}

export function setMemQuery(q: string): void {
  PMEMQ = q;
  if (PMEM) PMEM.search(PMEMQ);
}

export function resetMemState(): void {
  PMEM = null;
  PMEMCV = null;
  PMEMQ = '';
  PMEMSEL = '';
}

export function memoryRows(): string {
  const on = P.S.settings.memoryOn !== false;
  const L = (P.S.memories || []).slice().reverse();
  return `<div class="row"><div class="lbl"><b>Memória do ${esc(name())}</b><span>Ele guarda o que você conta (gostos, pessoas, rotina) e usa para te ajudar melhor. Fica só no seu PC. Diga "lembra que…" ou "esquece que…".</span></div>${sw('memoryOn', on)}</div>
    ${
      on
        ? `<div class="row"><input class="inp" id="memnew" data-key="memnew" placeholder="Ex.: Minha namorada se chama Ana" style="flex:1"><button class="btn pri sm" data-act="memadd">Guardar</button></div>
    ${L.length ? L.map((m) => `<div class="row memrow"><span class="mi">💭</span><div class="lbl"><b style="font-weight:600">${esc(m.text)}</b><span>${new Date(m.at).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })}</span></div><button class="btn sm" data-memdel="${esc(m.id)}" title="Esquecer">✕</button></div>`).join('') + `<div class="row"><span class="muted" style="flex:1;font-size:12.5px">${L.length} memória(s)</span><button class="btn sm red" data-act="memclear">Apagar tudo</button></div>` : '<div class="row muted">Nada guardado ainda. Converse com ele ou adicione acima.</div>'}`
        : ''
    }`;
}

function mountPMem(): void {
  const ph = document.getElementById('pmemph');
  if (!ph) return;
  if (!PMEMCV) {
    PMEMCV = document.createElement('canvas');
    PMEMCV.style.cssText = 'width:100%;height:100%;display:block';
    PMEM = MemGraph.create(PMEMCV, {
      onPick: (nd) => {
        if (nd.kind === 'mem') {
          PMEMSEL = nd.id;
          render(true);
        }
      },
    });
  }
  ph.replaceWith(PMEMCV);
  requestAnimationFrame(() => {
    if (!PMEM) return;
    PMEM.resize();
    PMEM.set(P.S.memories || [], P.S.settings.userName || 'Você');
    PMEM.search(PMEMQ);
    PMEM.select(PMEMSEL);
  });
}

export function vMem(): string {
  const L = P.S.memories || [];
  const n = L.length;
  const sel = PMEMSEL ? L.find((m) => m.id === PMEMSEL) : undefined;
  if (!P.IDXING) setTimeout(mountPMem, 0);
  const selCat = sel ? MemGraph.catOf(sel.text) : null;
  return `<h1>Memória</h1><div class="lead">Tudo o que o ${esc(name())} aprendeu sobre você enquanto vocês conversam: gostos, músicas, pessoas, rotina e trabalho. Ele guarda sozinho o que for importante, sem você precisar pedir.</div>
  <div style="display:flex;gap:10px;align-items:center;margin:4px 0 10px"><input class="inp" id="pmemq" data-key="pmemq" placeholder="🔎 Procurar na memória…" value="${esc(PMEMQ)}" style="flex:1"><span class="muted" style="font-size:13px">${n} lembrança${n === 1 ? '' : 's'}</span></div>
  <div id="pmemwrap" style="position:relative;height:440px;border-radius:18px;background:radial-gradient(circle at 50% 40%,#151821,#0a0b0f);border:1px solid #ffffff14;overflow:hidden;background-image:radial-gradient(#ffffff10 1px,transparent 1px);background-size:22px 22px"><canvas id="pmemph" style="width:100%;height:100%;display:block"></canvas>${n ? '' : `<div style="position:absolute;inset:0;display:grid;align-content:end;justify-items:center;padding:26px;text-align:center;color:rgba(255,255,255,.72);font-size:13.5px;pointer-events:none">Ainda não sei nada sobre você 🙂<br>Converse com o ${esc(name())} ou escreva abaixo.</div>`}</div>
  ${sel && selCat ? `<div class="group" style="margin-top:10px"><div class="row"><div class="lbl"><b>${esc(sel.text)}</b><span>${selCat[1]} ${esc(selCat[2])} · guardada em ${new Date(sel.at).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })}</span></div><button class="btn sm" data-memdel="${esc(sel.id)}">🗑 Esquecer</button><button class="btn sm" data-act="pmemclose">✕</button></div></div>` : ''}
  <h2>Todas as memórias</h2><div class="group">${memoryRows()}</div>`;
}

/** Memória do Kobi em mapa (estilo Obsidian; conversão de memgraph.js): cada memória é uma bolinha ligada ao assunto dela e às memórias parecidas. */
const norm = (s: unknown): string =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');

/** [id, ícone, nome, cor, padrão] */
export type Cat = [string, string, string, string, RegExp?];
export const CATS: Cat[] = [
  [
    'pessoas',
    '👥',
    'Pessoas',
    '#FF7AC8',
    /(namorad|espos|marid|filh|\bmae\b|\bpai\b|irma|amig|chefe|\bavo|\btio\b|\btia\b|prim[oa]|cunhad|sogr|se chama|nome d|crianc|bebe|familia|cachorr|gat[oa] |pet\b)/,
  ],
  [
    'gostos',
    '❤️',
    'Gostos',
    '#FF5A6E',
    /(gosta|adora|\bama\b|prefer|favorit|curte|odeia|nao gosta|fa de|time|torce|musica|banda|cantor|comida|filme|serie|jogo)/,
  ],
  [
    'rotina',
    '⏰',
    'Rotina',
    '#FFD25A',
    /(acorda|dorme|todo dia|toda |segunda|terca|quarta|quinta|sexta|sabado|domingo|de manha|a noite|horario|rotina|academia|treina|almoc|janta)/,
  ],
  [
    'trabalho',
    '💼',
    'Trabalho',
    '#5AD8FF',
    /(trabalh|empresa|emprego|client|projeto|reuniao|escritorio|vende|loja|negocio|faculdade|estud|curso|escola|prova)/,
  ],
  [
    'lugares',
    '📍',
    'Lugares',
    '#30D158',
    /(mora|cidade|bairro|endereco|\brua\b|estado|pais|viag|casa d|praia)/,
  ],
  [
    'saude',
    '💊',
    'Saúde',
    '#B78CFF',
    /(remedio|medic|alergi|doenc|saude|dieta|peso|dor |exame|dentista)/,
  ],
  [
    'datas',
    '🎂',
    'Datas',
    '#FF9F0A',
    /(aniversari|nasceu|casament|\bdata\b|dia \d|\d{1,2}\/\d{1,2})/,
  ],
];
export const OTHER: Cat = ['outros', '💡', 'Outras coisas', '#9AA0B4'];
export function catOf(text: unknown): Cat {
  const t = norm(text);
  return CATS.find((c) => (c[4] as RegExp).test(t)) || OTHER;
}
const STOP = new Set(
  'que para pra com uma uns umas dos das nos nas pelo pela isso esse essa este esta ele ela eles elas meu minha meus minhas seu sua seus suas tem ter foi ser sao era muito mais menos quando onde como porque tambem sempre nunca gosta gosto chama todo toda dia usuario sobre depois antes ainda'.split(
    ' ',
  ),
);
export function words(text: unknown): string[] {
  return [
    ...new Set(
      norm(text)
        .replace(/[^a-z0-9 ]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 4 && !STOP.has(w)),
    ),
  ];
}

export interface MemLike {
  id: string;
  text: string;
  star?: boolean;
}
export interface GNode {
  id: string;
  kind: 'me' | 'cat' | 'mem';
  label: string;
  r: number;
  color: string;
  star?: boolean;
  mem?: MemLike;
  words?: string[];
  cat?: Cat;
  x: number;
  y: number;
  vx: number;
  vy: number;
}
interface GLink {
  a: GNode;
  b: GNode;
  w: number;
}
type RawLink = [string, string, number?];

// monta o mapa: você no centro → assuntos → memórias, e memórias que falam da mesma coisa ligadas entre si
function build(mems: MemLike[], name?: string): { nodes: GNode[]; links: RawLink[] } {
  const base = { x: 0, y: 0, vx: 0, vy: 0 };
  const nodes: GNode[] = [
    { id: 'me', kind: 'me', label: name || 'Você', r: 13, color: '#fff', ...base },
  ];
  const links: RawLink[] = [];
  const cats: Record<string, GNode> = {};
  for (const m of mems) {
    const c = catOf(m.text);
    if (!cats[c[0]]) {
      const cn: GNode = {
        id: 'c:' + c[0],
        kind: 'cat',
        label: c[1] + ' ' + c[2],
        r: 9,
        color: c[3],
        ...base,
      };
      cats[c[0]] = cn;
      nodes.push(cn);
      links.push(['me', 'c:' + c[0]]);
    }
    nodes.push({
      id: m.id,
      kind: 'mem',
      label: m.text,
      r: m.star ? 7 : 5,
      color: c[3],
      star: !!m.star,
      mem: m,
      words: words(m.text),
      cat: c,
      ...base,
    });
    links.push(['c:' + c[0], m.id]);
  }
  const memN = nodes.filter((n) => n.kind === 'mem');
  for (let i = 0; i < memN.length; i++) {
    let k = 0;
    const a = memN[i] as GNode;
    for (let j = i + 1; j < memN.length && k < 3; j++) {
      const b = memN[j] as GNode;
      if ((a.words as string[]).some((w) => (b.words as string[]).includes(w))) {
        links.push([a.id, b.id, 1]);
        k++;
      }
    }
  }
  return { nodes, links };
}
// posição inicial estável (mesma memória, mesmo lugar)
const hash = (s: unknown): number => {
  let h = 0;
  for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return h;
};

export interface GraphOpts {
  mini?: boolean;
  labels?: boolean;
  interactive?: boolean;
  onPick?: (n: GNode) => void;
}
// simulação de forças simples + desenho no canvas
export function create(canvas: HTMLCanvasElement, opt: GraphOpts = {}) {
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
  let W = 0,
    H = 0,
    dpr = 1;
  let G: { nodes: GNode[]; links: RawLink[]; L: GLink[] } = { nodes: [], links: [], L: [] },
    byId: Record<string, GNode> = {},
    hover: GNode | null = null,
    sel: GNode | null = null,
    drag: GNode | null = null,
    glow = new Set<string>(),
    q = '',
    alpha = 1,
    raf = 0,
    pulses: { l: GLink; t: number; rev: boolean }[] = [],
    scanning = false;
  function size(): void {
    const r = canvas.getBoundingClientRect();
    dpr = window.devicePixelRatio || 1;
    W = r.width;
    H = r.height;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
  }
  function set(mems: MemLike[], name?: string): void {
    const old = byId;
    const g = build(mems, name);
    byId = {};
    for (const n of g.nodes) {
      const o = old[n.id];
      const a = (hash(n.id) % 628) / 100,
        d = n.kind === 'me' ? 0 : n.kind === 'cat' ? 0.28 : 0.42;
      n.x = o ? o.x : W / 2 + Math.cos(a) * d * Math.min(W, H) + (Math.random() - 0.5) * 6;
      n.y = o ? o.y : H / 2 + Math.sin(a) * d * Math.min(W, H) + (Math.random() - 0.5) * 6;
      n.vx = 0;
      n.vy = 0;
      byId[n.id] = n;
    }
    G = {
      ...g,
      L: g.links
        .map(([a, b, w]) => ({ a: byId[a] as GNode, b: byId[b] as GNode, w: w ? 0.3 : 1 }))
        .filter((l) => l.a && l.b),
    };
    alpha = 1;
    start();
  }
  function step(): void {
    const N = G.nodes,
      k = Math.sqrt((W * H) / Math.max(8, N.length)) * 0.55;
    for (let i = 0; i < N.length; i++)
      for (let j = i + 1; j < N.length; j++) {
        const a = N[i] as GNode,
          b = N[j] as GNode;
        const dx = a.x - b.x,
          dy = a.y - b.y;
        const d2 = dx * dx + dy * dy || 0.01;
        if (d2 > 90000) continue;
        const f = Math.min(0.5, ((k * k) / d2) * 0.012) * alpha;
        a.vx += dx * f;
        a.vy += dy * f;
        b.vx -= dx * f;
        b.vy -= dy * f;
      }
    const R = Math.min(W, H);
    for (const l of G.L) {
      const dx = l.b.x - l.a.x,
        dy = l.b.y - l.a.y,
        d = Math.sqrt(dx * dx + dy * dy) || 1;
      const want = l.w < 1 ? R * 0.22 : l.a.kind === 'me' ? R * 0.24 : R * 0.13;
      const f = ((d - want) / d) * 0.05 * alpha * l.w;
      l.a.vx += dx * f;
      l.a.vy += dy * f;
      l.b.vx -= dx * f;
      l.b.vy -= dy * f;
    }
    for (const n of N) {
      if (n === drag) continue;
      n.vx += (W / 2 - n.x) * 0.012 * alpha;
      n.vy += (H / 2 - n.y) * 0.012 * alpha;
      if (n.kind === 'me') {
        n.vx += (W / 2 - n.x) * 0.05;
        n.vy += (H / 2 - n.y) * 0.05;
      }
      n.vx *= 0.82;
      n.vy *= 0.82;
      n.x += n.vx;
      n.y += n.vy;
      n.x = Math.max(12, Math.min(W - 12, n.x));
      n.y = Math.max(12, Math.min(H - 12, n.y));
    }
    alpha = Math.max(scanning ? 0.25 : 0.02, alpha * 0.985);
  }
  const near = (n: GNode | null): Set<string> => {
    if (!n) return new Set();
    const s = new Set([n.id]);
    for (const l of G.L) {
      if (l.a === n) s.add(l.b.id);
      if (l.b === n) s.add(l.a.id);
    }
    return s;
  };
  function draw(now: number): void {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const focus = hover || sel;
    const nb = near(focus);
    const qq = norm(q);
    const match = (n: GNode): boolean => !!qq && n.kind === 'mem' && norm(n.label).includes(qq);
    // ligações
    for (const l of G.L) {
      const hot = focus && (l.a === focus || l.b === focus);
      const lit = glow.has(l.a.id) || glow.has(l.b.id);
      ctx.strokeStyle = hot
        ? 'rgba(255,255,255,.55)'
        : lit
          ? 'rgba(155,243,90,.55)'
          : `rgba(255,255,255,${l.w < 1 ? 0.07 : 0.13})`;
      ctx.lineWidth = hot || lit ? 1.4 : 1;
      ctx.setLineDash(l.w < 1 ? [3, 4] : []);
      ctx.beginPath();
      ctx.moveTo(l.a.x, l.a.y);
      ctx.lineTo(l.b.x, l.b.y);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    // pulsos correndo pelas ligações (cérebro trabalhando)
    if (scanning && G.L.length && Math.random() < 0.5) {
      const l = G.L[Math.floor(Math.random() * G.L.length)] as GLink;
      pulses.push({ l, t: 0, rev: Math.random() < 0.5 });
    }
    pulses = pulses.filter((p) => (p.t += 0.035) < 1);
    for (const p of pulses) {
      const a = p.rev ? p.l.b : p.l.a,
        b = p.rev ? p.l.a : p.l.b;
      const x = a.x + (b.x - a.x) * p.t,
        y = a.y + (b.y - a.y) * p.t;
      ctx.fillStyle = 'rgba(155,243,90,.95)';
      ctx.shadowColor = '#9BF35A';
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(x, y, 2, 0, 7);
      ctx.fill();
      ctx.shadowBlur = 0;
    }
    // bolinhas
    for (const n of G.nodes) {
      const dim = (focus && !nb.has(n.id)) || (qq && n.kind === 'mem' && !match(n));
      const lit = glow.has(n.id) || match(n);
      const pulse = (lit ? 1 + Math.sin(now / 160) * 0.25 : 1) * (opt.mini ? 0.5 : 1);
      ctx.globalAlpha = dim ? 0.18 : 1;
      if (lit || n === focus) {
        ctx.shadowColor = n.color;
        ctx.shadowBlur = 18;
      }
      ctx.fillStyle = n.color;
      ctx.beginPath();
      ctx.arc(n.x, n.y, n.r * pulse, 0, 7);
      ctx.fill();
      ctx.shadowBlur = 0;
      if (n.star) {
        ctx.fillStyle = '#FFD25A';
        ctx.font = '10px sans-serif';
        ctx.fillText('★', n.x + n.r - 1, n.y - n.r + 2);
      }
      // nomes: você e assuntos sempre; memórias quando o mouse passa, quando acende ou quando são poucas
      const showLbl =
        !opt.mini &&
        (n.kind !== 'mem' || n === focus || lit || (opt.labels !== false && G.nodes.length < 14));
      if (showLbl) {
        const txt =
          n.kind === 'mem' ? (n.label.length > 34 ? n.label.slice(0, 33) + '…' : n.label) : n.label;
        ctx.font =
          (n.kind === 'mem' ? '500 11px' : '700 12px') + ' "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(0,0,0,.6)';
        const tw = ctx.measureText(txt).width;
        if (n.kind === 'mem') ctx.fillRect(n.x - tw / 2 - 4, n.y + n.r + 3, tw + 8, 15);
        ctx.fillStyle = n.kind === 'mem' ? '#fff' : 'rgba(255,255,255,.85)';
        ctx.fillText(txt, n.x, n.y + n.r + 14);
      }
      ctx.globalAlpha = 1;
    }
  }
  function loop(now: number): void {
    if (!canvas.isConnected) {
      raf = 0;
      return;
    }
    if (!W) size();
    step();
    draw(now);
    raf = requestAnimationFrame(loop);
  }
  function start(): void {
    if (!raf) raf = requestAnimationFrame(loop);
  }
  const at = (e: PointerEvent): { x: number; y: number; n: GNode | null } => {
    const r = canvas.getBoundingClientRect();
    const x = e.clientX - r.left,
      y = e.clientY - r.top;
    let best: GNode | null = null,
      bd = 16;
    for (const n of G.nodes) {
      const d = Math.hypot(n.x - x, n.y - y) - n.r;
      if (d < bd) {
        bd = d;
        best = n;
      }
    }
    return { x, y, n: best };
  };
  if (opt.interactive !== false) {
    // a memória só acompanha o mouse enquanto o botão está apertado; no trackpad às vezes o "soltar" não chega
    const release = (): void => {
      drag = null;
    };
    canvas.addEventListener('pointermove', (e) => {
      const p = at(e);
      if (drag && e.buttons === 0) release();
      if (drag) {
        drag.x = p.x;
        drag.y = p.y;
        alpha = Math.max(alpha, 0.3);
      } else {
        hover = p.n;
        canvas.style.cursor = p.n ? 'pointer' : 'default';
      }
    });
    canvas.addEventListener('pointerdown', (e) => {
      const p = at(e);
      if (p.n) {
        drag = p.n;
        try {
          canvas.setPointerCapture(e.pointerId);
        } catch {
          // ignora se o ponteiro não suportar captura
        }
      }
    });
    canvas.addEventListener('pointerup', (e) => {
      const p = at(e);
      const d = drag;
      release();
      try {
        canvas.releasePointerCapture(e.pointerId);
      } catch {
        // ignora se a captura já terminou
      }
      if (d && p.n === d && opt.onPick) {
        sel = d;
        opt.onPick(d);
      }
    });
    canvas.addEventListener('pointercancel', release);
    canvas.addEventListener('lostpointercapture', release);
    window.addEventListener('pointerup', release);
    window.addEventListener('blur', release);
    canvas.addEventListener('pointerleave', () => {
      hover = null;
    });
  }
  size();
  return {
    set,
    start,
    resize: (): void => {
      size();
      alpha = 0.6;
    },
    search(s?: string): void {
      q = s || '';
    },
    select(id?: string | null): void {
      sel = id ? (byId[id] ?? null) : null;
    },
    glow(ids?: Iterable<string> | null): void {
      glow = new Set(ids || []);
    },
    scan(on: boolean): void {
      scanning = !!on;
      alpha = Math.max(alpha, on ? 0.5 : alpha);
    },
    get nodes(): GNode[] {
      return G.nodes;
    },
  };
}
export type MemGraphInstance = ReturnType<typeof create>;

export const MemGraph = { create, catOf, words, CATS, OTHER };

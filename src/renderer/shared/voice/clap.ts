/**
 * Detector de "duas palmas" no som do microfone (4.9.22, `src/clap.js`; o `voice.ts` o usa e os testes o rodam no Node).
 * Medido nas palmas reais do dono (microfone com eco/ruído/ganho automático do Windows): uma palma de verdade NÃO é
 * um estalo limpo, vem com repiques a cada ~70 ms e uma cauda de eco. Por isso ele olha o GRUPO inteiro:
 *  - o grupo começa com um estalo forte saindo do silêncio (bem acima do som de fundo, medido o tempo todo);
 *  - dentro do grupo conta os estalos (subida brusca em ≤ 15 ms, com "corpo" de ≥ 10 ms: clique de teclado não tem);
 *    estalos a menos de 90 ms um do outro contam como um só (é o repique da mesma palma);
 *  - o grupo termina quando fica 0,75 s quieto. Se passar de 1,6 s sem parar é som contínuo (música/fala): descarta;
 *  - vale como "duas palmas": 2 a 6 estalos, do 1º ao último entre 0,12 s e 1,2 s, e pouco som "cheio" no meio
 *    (fala/música ficam altas o tempo todo; palmas são picos com quase nada entre eles).
 */

export interface ClapHit {
  /** Segundos desde o começo da escuta até o último estalo. */
  at: number;
  /** Segundos entre a 1ª e a 2ª palma. */
  gap: number;
  n: number;
  peak: number;
  bg: number;
}
/** Resumo de cada grupo de estalos que terminou (vale ou não como duas palmas). */
export interface ClapOnset {
  at: number;
  n: number;
  peak: number;
  bg: number;
  span: number;
  full: number;
  ok: boolean;
}
export interface ClapOptions {
  minAbs?: number;
  ratio?: number;
  /** Descanso entre um disparo e outro (padrão 30 s). */
  cooldownMs?: number;
  onClap?: (h: ClapHit) => void;
  onOnset?: (i: ClapOnset) => void;
}

interface Group {
  s: number;
  peak: number;
  last: number;
  tr: { i: number; p: number }[];
}

export function createClap(o: ClapOptions = {}) {
  const BMS = 5; // blocos de 5 ms
  let sr = 0,
    B = 0,
    acc = 0,
    accN = 0;
  let P: number[] = [];
  let base = 0;
  let n = 0;
  let bg = 0.004;
  let st: Group | null = null; // grupo em andamento
  let hold = 0; // depois de som longo: espera ficar quieto antes de armar de novo (índice até quando)
  let lastFire = -1e9;
  const tlog: number[] = []; // 4.9.23: estalos soltos fora de grupo (teclado, mouse): índices dos blocos
  const minAbs = o.minAbs || 0.03,
    ratio = o.ratio || 6;
  const at = (i: number): number => (i - base >= 0 && i - base < P.length ? (P[i - base] as number) : 0);
  const mx = (a: number, b: number): number => {
    let m = 0;
    for (let i = a; i <= b; i++) {
      const v = at(i);
      if (v > m) m = v;
    }
    return m;
  };
  const mn = (a: number, b: number): number => {
    let m = 1e9;
    for (let i = a; i <= b; i++) {
      const v = at(i);
      if (v < m) m = v;
    }
    return m;
  };
  function setRate(r: number): void {
    sr = r;
    B = Math.max(16, Math.round((r * BMS) / 1000));
  }
  function updBg(): void {
    const L = P.slice(Math.max(0, P.length - 400));
    if (L.length < 20) return;
    L.sort((a, b) => a - b);
    bg = Math.max(0.0015, L[Math.floor(L.length * 0.3)] as number);
  }
  const T = (): number => Math.max(minAbs, bg * ratio);
  // estalo em k: subida brusca (≥ 2,5× o menor dos 15 ms antes) e corpo (o bloco seguinte ainda ≥ 30%)
  const sharp = (k: number, thr: number): boolean => {
    const p = at(k);
    return (
      p >= thr &&
      p >= at(k - 1) &&
      p >= at(k + 1) &&
      p >= 2.5 * mn(k - 4, k - 1) &&
      at(k + 1) >= p * 0.3 &&
      at(k + 2) >= p * 0.15
    );
  };
  function finish(k: number): void {
    const s = st as Group;
    st = null;
    const tr = s.tr;
    const first = tr[0];
    const second = tr[1];
    const lastT = tr[tr.length - 1];
    const info: ClapOnset = { at: (s.s * BMS) / 1000, n: tr.length, peak: s.peak, bg, span: 0, full: 0, ok: false };
    let ok = tr.length >= 2 && tr.length <= 6;
    const span = lastT && first ? lastT.i - first.i : 0;
    info.span = (span * BMS) / 1000;
    if (span < 24 || span > 240) ok = false; // 0,12 – 1,2 s
    if (second && first && second.i - first.i > 140) ok = false; // 1ª e 2ª palma até 0,7 s
    // quanto do tempo o som ficou "cheio" (≥ 30% do pico) entre o 1º estalo e 100 ms depois do último
    let full = 0,
      tot = 0;
    const z = (lastT ? lastT.i : s.s) + 20;
    for (let i = s.s; i <= z; i++) {
      tot++;
      if (at(i) >= s.peak * 0.3) full++;
    }
    info.full = tot ? full / tot : 1;
    if (info.full > 0.3) ok = false;
    // palmas de força parecida (a mais fraca ≥ 25% da mais forte)
    if (tr.length >= 2) {
      const ps = tr.map((x) => x.p);
      if (Math.min(...ps) < Math.max(...ps) * 0.25) ok = false;
    }
    info.ok = ok;
    if (o.onOnset) o.onOnset(info);
    if (ok && k - lastFire >= (o.cooldownMs == null ? 30000 : o.cooldownMs) / BMS) {
      lastFire = k;
      if (o.onClap && lastT && first && second)
        o.onClap({
          at: (lastT.i * BMS) / 1000,
          gap: ((second.i - first.i) * BMS) / 1000,
          n: tr.length,
          peak: s.peak,
          bg,
        });
    }
  }
  function step(k: number): void {
    // k = bloco avaliado (≥ 3 blocos atrás do último medido, para ver o "corpo")
    const p = at(k),
      thr = T();
    if (!st) {
      if (k < hold) {
        if (p >= Math.max(thr, bg * 3)) hold = k + 80;
        return;
      }
      // começa um grupo: estalo forte saindo do quieto (os 300 ms antes bem abaixo dele)
      // teclado mecânico disparava a rotina: 3 ou mais estalos nos 3 s antes = alguém digitando, não é palma
      if (sharp(k, thr * 0.7)) {
        tlog.push(k);
        if (tlog.length > 40) tlog.shift();
      }
      const typing = tlog.filter((i) => i < k - 2 && i > k - 600).length >= 3;
      if (!typing && sharp(k, thr) && mx(k - 60, k - 2) < p / 3)
        st = { s: k, peak: p, last: k, tr: [{ i: k, p }] };
      return;
    }
    if (p > st.peak) st.peak = p;
    const quiet = Math.max(st.peak * 0.12, bg * 3, thr * 0.5);
    if (p >= quiet) st.last = k;
    if (sharp(k, Math.max(thr * 0.7, st.peak * 0.3))) {
      const L = st.tr[st.tr.length - 1] as { i: number; p: number };
      if (k - L.i < 18) {
        if (p > L.p) L.p = p;
      } else st.tr.push({ i: k, p }); // < 90 ms = repique da mesma palma
    }
    if (st.tr.length > 6) {
      for (const t of st.tr) tlog.push(t.i);
      st = null;
      hold = k + 80;
      return;
    } // muitos estalos seguidos: é digitação
    if (k - st.s > 360) {
      st = null;
      hold = k + 80;
      return;
    } // som longo (> 1,8 s): não é palma
    if (k - st.last >= 150) finish(k); // 0,75 s quieto: fim do grupo (dá tempo da 2ª palma mais espaçada)
  }
  let k = 0;
  /** Entrega um pedaço do som do microfone (`d`, amostras de -1 a 1) na taxa `rate`. */
  function push(d: ArrayLike<number>, rate?: number): void {
    if (rate && rate !== sr) {
      setRate(rate);
      acc = 0;
      accN = 0;
    }
    if (!B) setRate(rate || 48000);
    for (let s = 0; s < d.length; s++) {
      const x = d[s] as number;
      const v = x < 0 ? -x : x;
      if (v > acc) acc = v;
      if (++accN === B) {
        P.push(acc);
        n++;
        acc = 0;
        accN = 0;
        if (n % 10 === 0) updBg();
        while (k <= n - 4) {
          step(k);
          k++;
        }
        if (P.length > 900) {
          const cut = P.length - 700;
          P = P.slice(cut);
          base += cut;
        }
      }
    }
  }
  /** Esquece o que ouviu até agora (o microfone foi usado por outra coisa). */
  function reset(): void {
    P = [];
    base = n;
    k = n;
    st = null;
    acc = 0;
    accN = 0;
  }
  return {
    push,
    reset,
    get bg(): number {
      return bg;
    },
  };
}
export type Clap = ReturnType<typeof createClap>;

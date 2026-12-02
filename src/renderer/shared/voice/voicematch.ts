/**
 * Chamado pela VOZ GRAVADA, sem texto (4.9.23, `src/voicematch.js`): a pessoa grava o chamado algumas vezes; guarda-se a
 * "assinatura" do som (MFCC: como o som se distribui nas frequências, quadro a quadro) e, ouvindo o microfone, o som ao
 * vivo é comparado com as gravações (DTW: alinha as duas falas aceitando ritmo diferente). Bateu: acorda. Tudo no PC,
 * sem internet. A assinatura é dado biométrico: o main a guarda cifrada (D20.3).
 */
const SR = 16000,
  WIN = 400,
  HOP = 160,
  NFFT = 512,
  NMEL = 26,
  NCEP = 13;

export type Frames = Float32Array[];
export interface Template {
  f: Frames;
  ms: number;
}
export interface PackedTemplate {
  ms: number;
  f: number[][];
}
export interface VoicePrints {
  models: PackedTemplate[];
  thr?: number;
  [k: string]: unknown;
}
export interface Hit {
  hit: true;
  d: number;
  thr: number;
}

const num = (a: Float32Array, i: number): number => a[i] as number;

// ---- MFCC ----
const hamming = new Float32Array(WIN).map(
  (_, i) => 0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (WIN - 1)),
);
const mel = (f: number): number => 2595 * Math.log10(1 + f / 700),
  imel = (m: number): number => 700 * (10 ** (m / 2595) - 1);
const FB: Float32Array[] = (() => {
  // banco de filtros triangulares (mel), de 80 Hz a 7600 Hz
  const lo = mel(80),
    hi = mel(7600),
    pts = Array.from({ length: NMEL + 2 }, (_, i) =>
      Math.floor(((NFFT + 1) * imel(lo + ((hi - lo) * i) / (NMEL + 1))) / SR),
    );
  return Array.from({ length: NMEL }, (_, m) => {
    const f = new Float32Array(NFFT / 2 + 1);
    const a = pts[m] as number,
      b = pts[m + 1] as number,
      c = pts[m + 2] as number;
    for (let k = a; k < b; k++) f[k] = (k - a) / Math.max(1, b - a);
    for (let k = b; k < c; k++) f[k] = (c - k) / Math.max(1, c - b);
    return f;
  });
})();
const DCT: Float32Array[] = Array.from({ length: NCEP }, (_, c) =>
  Float32Array.from({ length: NMEL }, (_, m) => Math.cos((Math.PI * c * (m + 0.5)) / NMEL)),
);

/** FFT real de 512 pontos: potência. */
function fftMag(re: Float32Array): Float32Array {
  const n = NFFT,
    im = new Float32Array(n);
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const t = num(re, i);
      re[i] = num(re, j);
      re[j] = t;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len,
      wr = Math.cos(ang),
      wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1,
        ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k,
          b = a + len / 2;
        const tr = num(re, b) * cr - num(im, b) * ci,
          ti = num(re, b) * ci + num(im, b) * cr;
        re[b] = num(re, a) - tr;
        im[b] = num(im, a) - ti;
        re[a] = num(re, a) + tr;
        im[a] = num(im, a) + ti;
        const nr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = nr;
      }
    }
  }
  const p = new Float32Array(n / 2 + 1);
  for (let k = 0; k <= n / 2; k++) p[k] = (num(re, k) * num(re, k) + num(im, k) * num(im, k)) / n;
  return p;
}

export function resample(d: ArrayLike<number>, sr: number): Float32Array {
  if (sr === SR) return Float32Array.from(d);
  const r = sr / SR,
    n = Math.floor(d.length / r),
    o = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = i * r,
      k = Math.floor(x),
      f = x - k;
    o[i] = (d[k] as number) * (1 - f) + ((d[Math.min(k + 1, d.length - 1)] as number) || 0) * f;
  }
  return o;
}

/** Som a 16 kHz: quadros de 12 coeficientes (sem o c0, que é só volume), normalizados pela média. */
export function mfcc(x: Float32Array): Frames {
  const out: Frames = [];
  const pre = new Float32Array(x.length);
  pre[0] = x[0] || 0;
  for (let i = 1; i < x.length; i++) pre[i] = num(x, i) - 0.97 * num(x, i - 1);
  for (let s = 0; s + WIN <= pre.length; s += HOP) {
    const buf = new Float32Array(NFFT);
    for (let i = 0; i < WIN; i++) buf[i] = num(pre, s + i) * num(hamming, i);
    const p = fftMag(buf);
    const e = new Float32Array(NMEL);
    for (let m = 0; m < NMEL; m++) {
      let a = 0;
      const f = FB[m] as Float32Array;
      for (let k = 0; k < f.length; k++) a += num(f, k) * num(p, k);
      e[m] = Math.log(a + 1e-10);
    }
    const c = new Float32Array(NCEP - 1);
    for (let q = 1; q < NCEP; q++) {
      let a = 0;
      for (let m = 0; m < NMEL; m++) a += num(DCT[q] as Float32Array, m) * num(e, m);
      c[q - 1] = a;
    }
    out.push(c);
  }
  if (out.length) {
    const mu = new Float32Array(NCEP - 1);
    for (const c of out)
      for (let q = 0; q < mu.length; q++) mu[q] = num(mu, q) + num(c, q) / out.length;
    for (const c of out) for (let q = 0; q < mu.length; q++) c[q] = num(c, q) - num(mu, q);
  }
  return out;
}

// ---- DTW: distância entre duas falas, aceitando que uma seja mais rápida que a outra ----
function dist(a: Float32Array, b: Float32Array): number {
  let s = 0;
  for (let q = 0; q < a.length; q++) {
    const d = num(a, q) - num(b, q);
    s += d * d;
  }
  return Math.sqrt(s);
}
export function dtw(A: Frames, B: Frames): number {
  const n = A.length,
    m = B.length;
  if (!n || !m || n > 3 * m || m > 3 * n) return Infinity;
  const band = Math.max(8, Math.ceil(Math.max(n, m) * 0.35));
  let prev = new Float32Array(m + 1).fill(Infinity),
    cur = new Float32Array(m + 1);
  prev[0] = 0;
  for (let i = 1; i <= n; i++) {
    cur.fill(Infinity);
    const c = Math.round((i * m) / n);
    for (let j = Math.max(1, c - band); j <= Math.min(m, c + band); j++) {
      const d = dist(A[i - 1] as Float32Array, B[j - 1] as Float32Array);
      cur[j] = d + Math.min(num(prev, j), num(cur, j - 1), num(prev, j - 1));
    }
    const t = prev;
    prev = cur;
    cur = t;
  }
  return num(prev, m) / (n + m);
}

/** Recorte da fala (tira o silêncio do começo e do fim). */
export function trim(x: Float32Array): Float32Array {
  const f = 160,
    en: number[] = [];
  for (let s = 0; s + f <= x.length; s += f) {
    let a = 0;
    for (let i = 0; i < f; i++) a += num(x, s + i) * num(x, s + i);
    en.push(Math.sqrt(a / f));
  }
  if (!en.length) return x;
  const sorted = [...en].sort((p, q) => p - q);
  const floor = sorted[Math.floor(en.length * 0.1)] || 0,
    peak = sorted[en.length - 1] || 0;
  const thr = Math.max(floor * 3, floor + (peak - floor) * 0.12, 0.004);
  let a = en.findIndex((v) => v > thr),
    b = en.length - 1 - [...en].reverse().findIndex((v) => v > thr);
  if (a < 0) return new Float32Array(0);
  a = Math.max(0, a - 6);
  b = Math.min(en.length - 1, b + 6);
  return x.slice(a * f, (b + 1) * f);
}

/** Gravação: modelo (quadros e duração); `null` se ficou curto ou vazio. */
export function makeTemplate(raw: ArrayLike<number>, sr: number): Template | null {
  const x = trim(resample(raw, sr));
  const ms = (x.length / SR) * 1000;
  if (ms < 250 || ms > 2500) return null;
  const f = mfcc(x);
  return f.length >= 20 ? { f, ms } : null;
}

/** Limite de "parecido": as gravações comparadas entre si (cada uma com a mais parecida das outras), com folga. */
export function threshold(T: Template[]): number {
  if (T.length < 2) return 0;
  const best = T.map((t, i) => Math.min(...T.map((u, j) => (i === j ? Infinity : dtw(t.f, u.f)))));
  const s = [...best].sort((p, q) => p - q);
  const med = s[Math.floor(s.length / 2)] as number,
    mx = s[s.length - 1] as number;
  // folga para o jeito de falar mudar; nunca passa de 7,5 (outras palavras ficam acima de ~10)
  return Math.min(7.5, Math.max(mx * 1.6, med * 2.2));
}

/** Um trecho ao vivo contra os modelos: testa o começo do trecho em vários tamanhos (o nome vem primeiro). */
export function score(seg: Float32Array, T: Template[]): number {
  if (!T.length) return Infinity;
  const F = mfcc(seg);
  let best = Infinity;
  for (const t of T) {
    const L = t.f.length;
    for (const k of [0.75, 0.85, 1, 1.15, 1.3]) {
      const n = Math.round(L * k);
      if (n > F.length) break;
      const d = dtw(F.slice(0, n), t.f);
      if (d < best) best = d;
    }
  }
  return best;
}

/** Detector ao vivo: recebe os pedaços do microfone, acha o começo de cada fala e testa enquanto ela acontece. */
export function Detector() {
  let best = Infinity;
  let T: Template[] = [],
    thr = 0,
    len = 0,
    noise = 0.002,
    speaking = false,
    start = 0,
    lastTest = 0,
    quietMs = 0,
    cool = 0,
    voicedMs = 0;
  const buf = new Float32Array(SR * 3);
  const ready = (): boolean => T.length >= 2 && thr > 0;
  return {
    set(models: Template[] | null | undefined, limit?: number): void {
      T = (models || []).filter((m) => m && m.f && m.f.length);
      thr = limit || threshold(T);
    },
    get ready(): boolean {
      return ready();
    },
    get limit(): number {
      return thr;
    },
    /** Menor distância já medida (para calibrar com a fala do teste). */
    get best(): number {
      return best;
    },
    /** `d` no `sr` do microfone; devolve o acerto quando bate. */
    push(d: ArrayLike<number>, sr: number, now = Date.now()): Hit | null {
      if (!ready()) return null;
      const x = resample(d, sr);
      const ms = (x.length / SR) * 1000;
      if (len + x.length > buf.length) {
        const keep = buf.length - x.length;
        buf.copyWithin(0, len - keep, len);
        start = Math.max(0, start - (len - keep));
        len = keep;
      }
      buf.set(x, len);
      len += x.length;
      let e = 0;
      for (let i = 0; i < x.length; i++) e += num(x, i) * num(x, i);
      e = Math.sqrt(e / Math.max(1, x.length));
      noise = e < noise ? noise * 0.8 + e * 0.2 : noise * 0.995 + e * 0.005;
      const loud = e > Math.max(0.006, noise * 2.8);
      if (!speaking && loud) {
        speaking = true;
        start = Math.max(0, len - x.length - SR * 0.12);
        voicedMs = 0;
        quietMs = 0;
        lastTest = 0;
      }
      if (!speaking) return null;
      if (loud) {
        voicedMs += ms;
        quietMs = 0;
      } else quietMs += ms;
      const segMs = ((len - start) / SR) * 1000;
      const minMs = Math.min(...T.map((t) => t.ms)) * 0.7,
        maxMs = Math.max(...T.map((t) => t.ms)) * 1.35 + 400;
      const ended = quietMs > 350 || segMs > maxMs;
      if (now > cool && voicedMs > 150 && segMs >= minMs && (now - lastTest > 110 || ended)) {
        lastTest = now;
        const s = score(trim(buf.slice(start, len)), T);
        if (s < best) best = s;
        if (s <= thr) {
          speaking = false;
          cool = now + 2500;
          return { hit: true, d: s, thr };
        }
      }
      if (ended) speaking = false;
      return null;
    },
  };
}
export type VoiceDetector = ReturnType<typeof Detector>;

export const pack = (t: Template): PackedTemplate => ({
  ms: Math.round(t.ms),
  f: t.f.map((c) => Array.from(c, (v) => Math.round(v * 100) / 100)),
});
export const unpack = (p: PackedTemplate): Template => ({
  ms: p.ms,
  f: p.f.map((c) => Float32Array.from(c)),
});

/**
 * Volumes durante a apresentação do J.A.R.V.I.S (4.9.22, main.js:1998-2195). A música continua, só mais baixa (volume só
 * do Spotify, para não abaixar a voz dele); o entalho avisa no fim (`seq:done`) e o volume volta. O volume do PC
 * também pode ir a um alvo, devagar (barras do editor da rotina). Antes de começar, as falas da voz premium são geradas
 * (vão para o cache) e entre uma parte e outra não tem espera.
 * O `jarvis-log.txt` só guarda volumes e horários: nunca o texto das falas (ADR 018).
 */
import type { SystemVolume } from '../../platform/types';

export interface SeqPart {
  text: string;
  said?: boolean;
  clip?: Uint8Array;
  vol?: { mTalk?: number; pcTalk?: number; mEnd?: number; pcEnd?: number };
}

export interface SeqRunDeps {
  volume: Pick<SystemVolume, 'get' | 'set' | 'app'>;
  /** Volume só do Spotify pela conta (Premium); -1 se não der. */
  spVolume: (set?: number | null) => Promise<number>;
  platform: string;
  voice: () => { premium?: boolean; premiumVoice?: string; premiumSpeed?: number };
  /** Id da licença: a voz premium só vem do servidor (ADR 018). */
  licenseId: () => string | undefined;
  premium: {
    DEFAULT_VOICE: string;
    prefetch: (
      texts: string[],
      voice: string,
      speed: unknown,
      workers?: number,
      gate?: (k: number) => Promise<boolean>,
    ) => Promise<void>;
  };
  /** O ducking comum (pausar/abaixar enquanto ele ouve): a apresentação o desliga na largada. */
  duck: { active: () => boolean; restore: (force: boolean) => void };
  /** Uma linha do `jarvis-log.txt` (já com a hora). */
  log: (line: string) => void;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  setTimeout?: (fn: () => void, ms: number) => unknown;
  clearTimeout?: (h: unknown) => void;
}

interface Cfg {
  mTalk?: number;
  pcTalk?: number;
  mEnd?: number;
  pcEnd?: number;
  pcStart?: number;
}

const SEQ_APPS = ['Spotify', 'SpotifyWebHelper'];
const msg = (e: unknown): string => String((e as { message?: string } | null)?.message || e);

export function createSeqRun(d: SeqRunDeps) {
  const now = d.now ?? Date.now;
  const sleep = d.sleep ?? ((ms: number) => new Promise<void>((ok) => setTimeout(ok, ms)));
  const later = d.setTimeout ?? ((fn, ms) => setTimeout(fn, ms));
  const unlater = d.clearTimeout ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>));
  const log = (m: string): void => d.log(new Date(now()).toISOString() + ' ' + m);

  const seqVol: {
    prev: number;
    orig: number;
    t: unknown;
    how: string;
    cfg: Cfg;
    upDone: boolean;
    /** Volume do Windows quando a rotina começou (-1 = não lido). */
    pcBase: number;
  } = { prev: -1, orig: -1, t: null, how: '', cfg: {}, upDone: false, pcBase: -1 };
  let busyAt = 0;
  let pos = 0;
  let run = 0;

  /** Volume SÓ da música: 1º pelo mixer do Windows (app Spotify); se não der, pela conta do Spotify. -1 = não deu. */
  async function volGet(): Promise<number> {
    if (d.platform === 'win32')
      for (const a of SEQ_APPS) {
        const v = await d.volume.app(a, -1).catch(() => -1);
        if (v >= 0) {
          seqVol.how = 'app:' + a;
          return v;
        }
      }
    const v = await d.spVolume().catch(() => -1);
    if (v >= 0) {
      seqVol.how = 'sp';
      return v;
    }
    return -1;
  }
  async function volSet(x0: number): Promise<number> {
    const x = Math.max(0, Math.min(100, Math.round(x0)));
    if (seqVol.how.startsWith('app:')) {
      const r = await d.volume.app(seqVol.how.slice(4), x).catch(() => -1);
      if (r >= 0) return r;
    }
    return d.spVolume(x).catch(() => -1);
  }

  /** Volume do PC indo devagar até o alvo (0 = não mexe). */
  async function pcFade(tgt0: number | undefined, why: string): Promise<void> {
    let tgt = tgt0 as number;
    if (!(tgt > 0)) return;
    try {
      const mv = await d.volume.get();
      if (!(mv >= 0)) return;
      // segurança (4.9.23, BUGS #46): nunca sobe o volume do Windows mais de 25 pontos acima do que estava quando a
      // rotina começou (home theater no 10 → no máximo 35, nunca 100)
      if (seqVol.pcBase >= 0 && tgt > seqVol.pcBase + 25) {
        log('volume do PC limitado: pedia ' + tgt + ', estava ' + seqVol.pcBase);
        tgt = seqVol.pcBase + 25;
      }
      if (tgt <= mv && why === 'final') return;
      log('volume do PC (' + why + ') ' + mv + ' → ' + tgt);
      for (let i = 1; i <= 5; i++) {
        await d.volume.set(Math.round(mv + ((tgt - mv) * i) / 5));
        await sleep(160);
      }
    } catch (e) {
      log('volume do PC falhou: ' + msg(e));
    }
  }

  async function musicDown(): Promise<boolean> {
    const cfg = seqVol.cfg;
    void pcFade(cfg.pcTalk, 'enquanto fala'); // em paralelo
    const safety = (): void => {
      unlater(seqVol.t);
      seqVol.t = later(() => void musicUp(), 180000);
    };
    try {
      const v = await volGet();
      log('abaixar: volume atual ' + v + ' via ' + seqVol.how);
      if (!(v > 0)) return false;
      if (seqVol.prev < 0) seqVol.prev = v;
      seqVol.orig = seqVol.prev;
      seqVol.upDone = false;
      const low = cfg.mTalk == null ? 50 : cfg.mTalk; // "Música enquanto ele fala" (padrão 50%; 0 = não mexer)
      if (!(low > 0)) {
        safety();
        return true;
      }
      if (v <= low) {
        const r = await volSet(low);
        log('música já estava em ' + v + ': ficou em ' + low + ' (resposta ' + r + ')');
        safety();
        return true;
      }
      for (const f of [0.75, 0.5]) {
        const x = Math.round(v * f);
        if (x > low) await volSet(x);
      }
      const r = await volSet(low);
      log('abaixou para ' + low + ' (resposta ' + r + ')');
      safety();
      return true;
    } catch (e) {
      log('abaixar falhou: ' + msg(e));
      return false;
    }
  }

  /** A música sobe (e o volume do PC vai ao alvo do fim). Sobe uma vez só, e sempre termina, mesmo com erro. */
  async function musicUp(): Promise<void> {
    unlater(seqVol.t);
    if (seqVol.upDone) return;
    seqVol.upDone = true; // o entalho avisa 2 vezes (final e fim): sobe só uma
    seqVol.prev = -1;
    busyAt = now();
    later(() => {
      busyAt = 0;
    }, 60000); // 1 min depois do fim: nada abaixa a música
    const cfg = seqVol.cfg;
    const p = cfg.mEnd == null ? 100 : cfg.mEnd; // barras "no final" (padrão: Spotify 100% e PC sem mexer; 0 = não mexer)
    log('subir: alvo ' + p);
    void pcFade(cfg.pcEnd == null ? 0 : cfg.pcEnd, 'final'); // padrão: não mexe no volume do Windows (4.9.23)
    if (!(p > 0)) return;
    try {
      const cur = Math.max(0, await volGet());
      for (let i = 1; i <= 3; i++) {
        const r = await volSet(cur + ((p - cur) * i) / 3);
        log('subindo ' + Math.round(cur + ((p - cur) * i) / 3) + ' (resposta ' + r + ')');
      }
      for (let k = 0; k < 2; k++) {
        const nowV = await volGet();
        if (nowV >= p - 3) break;
        log('conferindo: está ' + nowV + ', tentando de novo');
        await sleep(600);
        await volSet(p);
      }
    } catch (e) {
      log('subir falhou: ' + msg(e));
    }
  }

  /**
   * Antes de começar: gera as falas da voz premium (vão para o cache). Espera só a 1ª ficar pronta; as outras vão sendo
   * geradas uma atrás da outra enquanto ele fala, no máximo 2 à frente da que está tocando (`seq:pos`). Enquanto isso a
   * música toca alta (é a abertura); quando estiver pronto, abaixa e ele começa a falar.
   */
  async function prepare(seq: SeqPart[]): Promise<void> {
    const v = d.voice();
    const t0 = now();
    seqVol.upDone = false;
    seqVol.cfg = (seq.find((x) => x && x.vol) || {}).vol || {}; // volumes das barras da Apresentação
    try {
      if (v.premium && d.licenseId()) {
        const voice = v.premiumVoice || d.premium.DEFAULT_VOICE;
        const sp = v.premiumSpeed || 1;
        const T = seq.map((x) => (x.clip || x.said ? '' : x.text)); // já gravadas não gastam crédito
        pos = 0;
        const myRun = ++run;
        const t1 = now();
        const gate = async (k: number): Promise<boolean> => {
          while (k - pos > 2) {
            if (myRun !== run || now() - t1 > 300000) return false;
            await sleep(200);
          }
          return myRun === run;
        };
        await Promise.race([d.premium.prefetch(T.slice(0, 1), voice, sp, 1), sleep(6000)]);
        d.premium
          .prefetch(T.slice(1), voice, sp, 1, (k) => gate(k + 1))
          .catch(() => undefined); // a fala que não ficou pronta sai na hora mesmo
      }
    } catch {
      // fala sem pré-carregar
    }
    log('pronto para falar em ' + (now() - t0) + ' ms');
    const left = 1800 - (now() - t0);
    if (left > 0) await sleep(left); // abertura curtinha da música
    await musicDown();
  }

  return {
    prepare,
    musicUp,
    /** T20.18 (4.9.25 `main.js:4525`): rotina cancelada: para de gerar falas e a música não sobe. */
    cancel: (): void => {
      run++;
      unlater(seqVol.t);
      seqVol.upDone = true;
      busyAt = 0;
      log('rotina cancelada pelo usuário: sem subir música e sem abrir apps');
    },
    /** Rotina J.A.R.V.I.S começando: nada de pausar a música; o volume do PC "no início" já vale na largada. */
    start: (st: unknown): void => {
      busyAt = now();
      if (d.duck.active()) d.duck.restore(true);
      seqVol.pcBase = -1;
      d.volume
        .get()
        .then((v) => {
          seqVol.pcBase = v >= 0 ? v : -1;
        })
        .catch(() => {
          // sem leitura do volume: fica sem o teto, como no original
        });
      const pc = st ? Number((st as Cfg).pcStart) : 0;
      if (pc > 0) void pcFade(Math.min(100, pc), 'início');
    },
    /** O entalho avisa qual fala está tocando (para gerar só as próximas 2). */
    setPos: (i: unknown): void => {
      pos = Math.max(pos, Number(i) || 0);
    },
    /** Durante a apresentação (e 4 min depois do começo) o ducking comum não mexe na música. */
    busy: (): boolean => !!busyAt && now() - busyAt < 240000,
    log,
  };
}
export type SeqRun = ReturnType<typeof createSeqRun>;

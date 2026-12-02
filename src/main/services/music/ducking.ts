/**
 * Ducking (conversão de main.js:2034-2204): a música para (modo "pausar", padrão) ou o volume baixa enquanto o
 * Kobi ouve ou fala, e volta depois. Guarda um arquivo de recuperação (`duck.json`) para devolver o volume se o
 * Kobi fechar no meio. `volAdjust` ("aumenta/abaixa o volume") muda o volume que vai voltar quando está abaixado.
 * As operações de volume entram numa fila (`volOp`), uma de cada vez.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { NotchMessage } from '../../../shared/types/notch';

export interface DuckDeps {
  music: { get(): { ok?: boolean; status?: number } | null | undefined; send(cmd: string): void };
  volume: { get(): Promise<number>; set(p: number): Promise<number> };
  /** `state.settings.voice` (lido a cada uso). */
  voice: () => { duck?: boolean; musicWhileListening?: string };
  /** `DW_CAPTURE`: no laboratório de testes nunca pausa a música de verdade. */
  captureMode?: boolean;
  /** 4.9.22: a apresentação do J.A.R.V.I.S está em andamento (`seqBusyAt`): não abaixa nem pausa a música. */
  busy?: () => boolean;
  userDataPath: () => string;
  /** Mostra a barrinha de volume no entalho. */
  notch: (m: NotchMessage) => void;
  fs?: Pick<typeof fs, 'writeFileSync' | 'existsSync' | 'unlinkSync' | 'readFileSync'>;
  now?: () => number;
  setTimeout?: (fn: () => void, ms: number) => unknown;
  clearTimeout?: (h: unknown) => void;
  setInterval?: (fn: () => void, ms: number) => unknown;
}

interface DuckState {
  active: boolean;
  starting: boolean;
  prev: number;
  low: number;
  lastOn: number;
  since: number;
  offT: unknown;
  paused: boolean;
}

export function createDucking(deps: DuckDeps) {
  const io = deps.fs ?? fs;
  const now = deps.now ?? Date.now;
  const later = deps.setTimeout ?? ((fn, ms) => setTimeout(fn, ms));
  const unlater = deps.clearTimeout ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>));
  const every = deps.setInterval ?? ((fn, ms) => setInterval(fn, ms));
  const { music, volume } = deps;

  let volQ: Promise<unknown> = Promise.resolve();
  const volOp = <T>(fn: () => Promise<T> | T): Promise<unknown> =>
    (volQ = volQ.then(fn, fn).catch(() => {
      // uma operação de volume que falha não trava a fila
    }));

  const duck: DuckState = {
    active: false,
    starting: false,
    prev: -1,
    low: -1,
    lastOn: 0,
    since: 0,
    offT: null,
    paused: false,
  };

  const musicPlayingNow = (): boolean => {
    try {
      const m = music.get();
      return !!(m && m.ok && m.status === 4);
    } catch {
      return false;
    }
  };
  /** "pausar" (padrão): a música para enquanto ele te ouve e volta depois, para ouvir só você e nunca a letra. */
  const musicMode = (): string =>
    deps.captureMode ? 'duck' : deps.voice().musicWhileListening || 'pause';
  const duckFile = (): string => path.join(deps.userDataPath(), 'duck.json');

  function duckSave(): void {
    try {
      if (duck.active)
        io.writeFileSync(
          duckFile(),
          JSON.stringify({ prev: duck.prev, low: duck.low, paused: duck.paused, at: now() }),
        );
      else if (io.existsSync(duckFile())) io.unlinkSync(duckFile());
    } catch {
      // o arquivo de recuperação é só uma rede de segurança
    }
  }

  function duckOn(): void {
    duck.lastOn = now();
    if (duck.offT) {
      unlater(duck.offT);
      duck.offT = null;
    }
    if (duck.active || duck.starting || deps.voice().duck === false) return;
    if (deps.busy?.()) return; // apresentação do J.A.R.V.I.S: a música continua (ele abaixa só o Spotify)
    duck.starting = true;
    void volOp(async () => {
      try {
        if (duck.active) return;
        if (musicMode() === 'pause') {
          music.send('pause');
          duck.paused = true;
          duck.prev = -1;
          duck.since = now();
          duck.active = true;
          duckSave();
          return;
        }
        const v = await volume.get();
        if (!(v > 0)) return;
        duck.prev = v;
        duck.low = Math.max(3, Math.round(v * 0.15));
        duck.since = now();
        await volume.set(duck.low);
        duck.active = true;
        duckSave();
      } finally {
        duck.starting = false;
      }
    });
  }

  function duckRestore(force?: boolean): Promise<unknown> {
    return volOp(async () => {
      duck.offT = null;
      if (!duck.active) return;
      if (!force && now() - duck.lastOn < 700) return; // pediu para abaixar de novo agora há pouco
      if (duck.paused !== false && duck.prev < 0) {
        // modo pausar: dá play de novo (se ninguém pediu para deixar pausado)
        if (duck.paused && !musicPlayingNow()) music.send('play');
        duck.paused = false;
        duck.active = false;
        duckSave();
        return;
      }
      const cur = await volume.get();
      // só devolve se ninguém mexeu no volume nesse meio-tempo (se você mexeu, vale o seu)
      if (cur < 0 || Math.abs(cur - duck.low) <= 5) await volume.set(duck.prev);
      duck.active = false;
      duck.prev = -1;
      duckSave();
    });
  }

  /** Você pediu "pausa a música" enquanto ele ouvia: fica pausado (não dá play sozinho depois). */
  function duckKeepPaused(): void {
    if (duck.paused) {
      duck.paused = false;
      duckSave();
    }
  }

  function duckOff(delay = 1500): void {
    if (!duck.active && !duck.starting) return;
    if (duck.offT) unlater(duck.offT);
    duck.offT = later(() => void duckRestore(false), delay);
  }

  /** Rede de segurança: o entalho parou de pedir (travou/fechou) ou já faz tempo demais → devolve. */
  function startSafetyNet(): void {
    every(() => {
      if (duck.active && !duck.offT && (now() - duck.lastOn > 3500 || now() - duck.since > 90000))
        void duckRestore(true);
    }, 1000);
  }

  /** Kobi fechou ou foi atualizado com a música abaixada: na próxima vez que abrir, devolve. */
  function duckRecover(): void {
    const file = duckFile();
    try {
      const raw = String(io.readFileSync(file, 'utf8'));
      try {
        io.unlinkSync(file); // F16 #31: remove antes de parsear para não ficar corrompido no disco
      } catch {
        // sem arquivo ou sem permissão
      }
      const d = JSON.parse(raw) as {
        paused?: boolean;
        at: number;
        prev: number;
        low: number;
      };
      if (d.paused && now() - d.at < 3 * 60e3) {
        later(() => {
          if (!musicPlayingNow()) music.send('play');
        }, 4000);
        return;
      }
      if (now() - d.at < 30 * 60e3 && d.prev > 0)
        void volOp(async () => {
          const cur = await volume.get();
          if (cur >= 0 && Math.abs(cur - d.low) <= 5) await volume.set(d.prev);
        });
    } catch {
      // nada pendente
    }
  }

  /** "Aumenta/abaixa o volume": se a música está abaixada, muda o volume que vai voltar, e "aumenta" nunca abaixa. */
  function volAdjust({
    rel = 0,
    abs = null,
    step = 0,
  }: { rel?: number; abs?: number | null; step?: number } = {}): Promise<number> {
    return new Promise(
      (resolve) =>
        void volOp(async () => {
          try {
            const ducked = duck.active && duck.prev > 0;
            const base = ducked ? duck.prev : await volume.get();
            if (base < 0) return resolve(-1);
            let t =
              abs != null
                ? Number(abs)
                : base + rel * (step || Math.max(10, Math.round(base * 0.2)));
            t = Math.max(0, Math.min(100, Math.round(t)));
            if (rel > 0 && t <= base) t = Math.min(100, base + 5); // garantia: aumentar sempre sobe
            if (rel < 0 && t >= base) t = Math.max(0, base - 5);
            if (ducked) {
              duck.prev = t;
              duckSave();
            } else await volume.set(t);
            try {
              deps.notch({ volShow: { from: base, to: t } }); // o entalho mostra a barrinha subindo/descendo
            } catch {
              // sem entalho aberto
            }
            resolve(t);
          } catch {
            resolve(-1);
          }
        }),
    );
  }

  return {
    duckOn,
    duckOff,
    duckRestore,
    duckKeepPaused,
    duckRecover,
    duckSave,
    volAdjust,
    startSafetyNet,
    state: duck,
  };
}
export type Ducking = ReturnType<typeof createDucking>;

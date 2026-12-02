/**
 * Modo de compatibilidade (4.9.21, main.js:228-253): em alguns PCs (placa de vídeo/driver) as janelas
 * transparentes não aparecem e o entalho some. Com este modo, o Kobi desenha sem a placa de vídeo. Liga/desliga
 * pela bandeja ou em Configurações → Entalho; a escolha é um arquivo `modo-compativel` na pasta de dados e vale
 * a partir do próximo início (o app reinicia na hora).
 */
import fs from 'node:fs';
import path from 'node:path';

export interface CompatDeps {
  userData: () => string;
  app: { relaunch(): void; exit(code: number): void };
  fs?: Pick<typeof fs, 'existsSync' | 'writeFileSync' | 'rmSync'>;
}

export function createCompat(d: CompatDeps) {
  const io = d.fs ?? fs;
  const file = (): string => path.join(d.userData(), 'modo-compativel');

  /** Está ligado? (erro ao ler a pasta: desligado) */
  function on(): boolean {
    try {
      return io.existsSync(file());
    } catch {
      return false;
    }
  }

  /** Liga ou desliga e reinicia o Kobi para valer. */
  function set(v: boolean): void {
    try {
      if (v) io.writeFileSync(file(), '1');
      else io.rmSync(file(), { force: true });
    } catch {
      // sem permissão na pasta de dados: reinicia igual, como o original
    }
    d.app.relaunch();
    d.app.exit(0);
  }

  return { on, set };
}
export type Compat = ReturnType<typeof createCompat>;

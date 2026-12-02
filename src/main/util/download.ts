/**
 * Download com progresso, no lugar das 4 cópias do original:
 *  - ai.js:99-114 (instalador do Ollama): grava direto no arquivo, progresso em % inteiro só quando muda;
 *  - tts.js:73-90 (Piper): cria a pasta, grava em `<arquivo>.part` e renomeia, progresso em fração a cada pedaço;
 *  - updater.js:94-112 e :140-158 (.exe e .dmg): grava direto, progresso em % inteiro só quando muda.
 * O progresso só é informado quando o servidor manda `content-length`. Como no original, não há
 * limpeza do arquivo/stream em caso de erro no meio do download (docs/BUGS.md #23).
 */
import fs from 'node:fs';
import path from 'node:path';

export interface DownloadOptions {
  /** (bytes recebidos, total). Só é chamado se o total for conhecido. */
  onProgress?: (got: number, total: number) => void;
  /** tts.js: cria a pasta, grava em `<file>.part` e renomeia ao terminar. */
  atomic?: boolean;
  /** Texto do erro quando a resposta não é 2xx (cada chamador do original usava o seu). */
  httpError?: (status: number) => string;
  /** Injetável nos testes. */
  fetchFn?: typeof fetch;
}

export async function downloadFile(
  url: string,
  file: string,
  opts: DownloadOptions = {},
): Promise<void> {
  const { onProgress, atomic = false, httpError = (s) => 'download falhou (' + s + ')' } = opts;
  const r = await (opts.fetchFn ?? fetch)(url);
  if (!r.ok) throw new Error(httpError(r.status));
  const total = Number(r.headers.get('content-length')) || 0;
  let got = 0;
  if (atomic) fs.mkdirSync(path.dirname(file), { recursive: true });
  const target = atomic ? file + '.part' : file;
  const out = fs.createWriteStream(target);
  const reader = (r.body as ReadableStream<Uint8Array>).getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      got += value.length;
      out.write(Buffer.from(value));
      if (total && onProgress) onProgress(got, total);
    }
    await new Promise<void>((res, rej) => {
      out.once('error', rej);
      out.end(() => res());
    });
    if (atomic) fs.renameSync(target, file);
  } catch (err) {
    // F16 #23: fecha stream/reader e apaga arquivo parcial em qualquer falha no meio do download
    await reader.cancel().catch(() => {
      /* melhor esforço */
    });
    await new Promise<void>((res) => {
      if (out.closed) return res();
      out.once('close', () => res());
      out.destroy();
    });
    fs.rmSync(target, { force: true });
    throw err;
  }
}

/** Progresso em % inteiro, só quando muda (ai.js, updater.js). `last` é o valor inicial do chamador (0). */
export function percentOnChange(
  cb: (pct: number) => void,
  last = 0,
): (got: number, total: number) => void {
  let prev = last;
  return (got, total) => {
    const p = Math.round((got / total) * 100);
    if (p !== prev) {
      prev = p;
      cb(p);
    }
  };
}

/** Progresso em fração 0..1 a cada pedaço (tts.js). */
export function fractionProgress(cb: (f: number) => void): (got: number, total: number) => void {
  return (got, total) => cb(got / total);
}

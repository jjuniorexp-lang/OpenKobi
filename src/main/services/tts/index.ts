/**
 * Voz neural gratuita e offline (Piper, código aberto): baixa sob demanda e sintetiza WAV
 * (conversão de tts.js). Só Windows; no Mac o Kobi usa o `say` do sistema (`platform/mac`).
 * Os downloads usam o utilitário único da T2.5, com a mesma semântica de progresso do original.
 */
import { execFile as nodeExecFile, spawn as nodeSpawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { TTS as URLS } from '../../../shared/endpoints';
import type { TtsJob, TtsStatus } from '../../../shared/types/tts';
import { downloadFile, fractionProgress } from '../../util/download';

export interface Voice {
  name: string;
  file: string;
  desc: string;
  url?: string;
}

export const VOICES: Record<string, Voice> = {
  cadu: { name: 'Cadu', file: 'cadu/medium/pt_BR-cadu-medium', desc: 'Jovem e simpático' },
  faber: { name: 'Faber', file: 'faber/medium/pt_BR-faber-medium', desc: 'Claro e calmo' },
  jeff: { name: 'Jeff', file: 'jeff/medium/pt_BR-jeff-medium', desc: 'Animado' },
  edresson: { name: 'Edresson', file: 'edresson/low/pt_BR-edresson-low', desc: 'Leve e rápido' },
  // voz de Portugal (o nome do arquivo tem "ã": no PC salvamos com um nome simples, sem acento)
  tuga: {
    name: 'Tuga',
    file: 'tugao/medium/pt_PT-tugao-medium',
    url: URLS.voicesPt + 'pt_PT/tug%C3%A3o/medium/pt_PT-tug%C3%A3o-medium',
    desc: 'Sotaque de Portugal',
  },
};

export type { TtsJob };

export interface TtsDeps {
  /** `app.getPath("userData")`. */
  userDataPath: () => string;
  platform: string;
  fs?: Pick<
    typeof fs,
    | 'existsSync'
    | 'mkdirSync'
    | 'readFileSync'
    | 'unlinkSync'
    | 'accessSync'
    | 'readdirSync'
    | 'cpSync'
  >;
  /** `process.env` (`ProgramData` e `PUBLIC`, para a pasta de vozes sem acento). */
  env?: Record<string, string | undefined>;
  tmpdir?: () => string;
  spawn?: typeof nodeSpawn;
  execFile?: typeof nodeExecFile;
  download?: typeof downloadFile;
  now?: () => number;
  /** Endereços dos downloads (os de produção são os de `shared/endpoints.ts`). */
  urls?: { piperZip: string; voicesPtBr: string };
  timeoutMs?: number;
  setTimeout?: (fn: () => void, ms: number) => unknown;
}

export function createTts(deps: TtsDeps) {
  const io = deps.fs ?? fs;
  const tmp = deps.tmpdir ?? os.tmpdir;
  const doSpawn = deps.spawn ?? nodeSpawn;
  const doExec = deps.execFile ?? nodeExecFile;
  const download = deps.download ?? downloadFile;
  const now = deps.now ?? Date.now;
  const urls = deps.urls ?? URLS;
  const later = deps.setTimeout ?? ((fn, ms) => setTimeout(fn, ms));

  const remote = (v: Voice): string => v.url || urls.voicesPtBr + v.file;
  // 4.9.21: o Piper (e o espeak dentro dele) não funciona em pastas com acento/ç (ex.: C:\Users\João\...): a voz falhava
  // calada e o Kobi falava com a voz do Windows. Nesses PCs as vozes ficam numa pasta sem acento (C:\ProgramData\Kobi\voices).
  // eslint-disable-next-line no-control-regex
  const ascii = (p: string): boolean => !/[^\x00-\x7F]/.test(p);
  const env = deps.env ?? process.env;
  let DIR = '';
  const dir = (): string => {
    if (DIR) return DIR;
    const d = path.join(deps.userDataPath(), 'voices');
    if (deps.platform !== 'win32' || ascii(d)) return (DIR = d);
    let alt = '';
    for (const c of [
      path.join(env['ProgramData'] || 'C:\\ProgramData', 'OpenKobi', 'voices'),
      path.join(env['PUBLIC'] || 'C:\\Users\\Public', 'OpenKobi', 'voices'),
    ]) {
      try {
        if (!ascii(c)) continue;
        io.mkdirSync(c, { recursive: true });
        io.accessSync(c, fs.constants.W_OK);
        alt = c;
        break;
      } catch {
        // sem permissão: tenta a próxima
      }
    }
    if (!alt) return (DIR = d);
    // quem já tinha baixado vozes na pasta com acento: copia para a pasta nova (uma vez), para não precisar baixar de novo
    try {
      if (io.existsSync(d) && !io.readdirSync(alt).length) io.cpSync(d, alt, { recursive: true });
    } catch {
      // cópia falhou: a voz é baixada de novo na pasta nova
    }
    return (DIR = alt);
  };
  const tmpDir = (): string => (ascii(tmp()) ? tmp() : dir());
  const exePath = (): string => {
    const base = path.join(dir(), 'piper');
    const cands = [path.join(base, 'piper', 'piper.exe'), path.join(base, 'piper.exe')];
    return cands.find((p) => io.existsSync(p)) || (cands[0] as string);
  };
  const voiceOf = (id: string): Voice => VOICES[id] || (VOICES['cadu'] as Voice);
  const modelPath = (id: string): string =>
    path.join(dir(), (voiceOf(id).file.split('/').pop() as string) + '.onnx');
  let job: TtsJob = { busy: false, status: '', pct: 0, error: '' };

  function status(): TtsStatus {
    return {
      engineReady: io.existsSync(exePath()),
      voices: Object.fromEntries(
        Object.entries(VOICES).map(([id, v]) => [
          id,
          { ...v, ready: io.existsSync(modelPath(id)) && io.existsSync(modelPath(id) + '.json') },
        ]),
      ),
      job,
    };
  }

  /** Download "atômico" do tts.js: cria a pasta, grava em `.part` e renomeia; progresso em fração. */
  const dl = (url: string, file: string, onPct?: (p: number) => void) =>
    download(url, file, {
      atomic: true,
      ...(onPct ? { onProgress: fractionProgress(onPct) } : {}),
    });

  async function install(voiceId: string, onProgress: () => void): Promise<void> {
    if (deps.platform !== 'win32') {
      job = {
        busy: false,
        status: '',
        pct: 0,
        error:
          deps.platform === 'darwin'
            ? 'A voz neural ainda é só para Windows. No Mac, o OpenKobi usa as vozes do macOS (escolha em Voz).'
            : 'A voz neural ainda é só para Windows. No Linux, o OpenKobi usa as vozes do sistema.',
      };
      onProgress();
      return;
    }
    if (job.busy) return;
    const v = voiceOf(voiceId);
    job = { busy: true, status: 'Preparando…', pct: 0, error: '' };
    onProgress();
    try {
      if (!io.existsSync(exePath())) {
        job.status = 'Baixando o motor de voz (21 MB)…';
        onProgress();
        const zip = path.join(tmp(), 'openkobi-piper.zip');
        await dl(urls.piperZip, zip, (p) => {
          job.pct = Math.round(p * 30);
          onProgress();
        });
        job.status = 'Instalando o motor de voz…';
        onProgress();
        const dest = path.join(dir(), 'piper');
        io.mkdirSync(dest, { recursive: true });
        await new Promise<void>((res, rej) =>
          doExec(
            'powershell.exe',
            [
              '-NoProfile',
              '-Command',
              `Expand-Archive -LiteralPath '${zip.replace(/'/g, "''")}' -DestinationPath '${dest.replace(/'/g, "''")}' -Force`,
            ],
            { windowsHide: true },
            (e) => (e ? rej(e) : res()),
          ),
        );
      }
      job.status = `Baixando a voz ${v.name} (60 MB)…`;
      onProgress();
      await dl(remote(v) + '.onnx.json', modelPath(voiceId) + '.json');
      await dl(remote(v) + '.onnx', modelPath(voiceId), (p) => {
        job.pct = 30 + Math.round(p * 70);
        onProgress();
      });
      job = { busy: false, status: 'Voz pronta ✅', pct: 100, error: '' };
    } catch (e) {
      job = {
        busy: false,
        status: '',
        pct: 0,
        error: 'Não deu certo: ' + ((e as Error).message || e),
      };
    }
    onProgress();
  }

  /** Sintetiza e devolve o WAV. `lengthScale > 1` = mais devagar (compensado depois ao subir o tom). */
  function synth(text: unknown, voiceId: string, lengthScale?: number): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const exe = exePath();
      const model = modelPath(voiceId);
      if (!io.existsSync(exe) || !io.existsSync(model)) {
        reject(new Error('voz não instalada'));
        return;
      }
      const out = path.join(tmpDir(), `openkobi-tts-${now()}.wav`);
      const p = doSpawn(
        exe,
        [
          '--model',
          model,
          '--output_file',
          out,
          '--length_scale',
          String(lengthScale || 1),
          '--sentence_silence',
          '0.15',
        ],
        { windowsHide: true, cwd: path.dirname(exe) },
      );
      let err = '';
      p.stderr.on('data', (d: Buffer | string) => {
        err += d;
      });
      p.on('error', (e) =>
        reject(
          new Error(
            /EPERM|EACCES|blocked|bloque/i.test(String(e && e.message))
              ? 'o antivírus bloqueou o motor de voz (piper.exe).'
              : 'não consegui abrir o motor de voz: ' + (e && e.message),
          ),
        ),
      );
      p.on('close', (code) => {
        try {
          if (code !== 0 || !io.existsSync(out)) {
            // motivos comuns no Windows, em português: falta o "Visual C++" (DLL não encontrada), antivírus bloqueou etc.
            const c = Number(code) >>> 0;
            if (c === 0xc0000135 || c === 0xc000007b || /dll|vcruntime|msvcp/i.test(err))
              throw new Error(
                'falta um componente do Windows (Visual C++). Instale em aka.ms/vs/17/release/vc_redist.x64.exe e tente de novo.',
              );
            if (c === 0xc000001d)
              throw new Error(
                'o processador deste PC não é compatível com as vozes neurais (falta AVX).',
              );
            if (c === 0xc0000005 || c === 0xc0000409)
              throw new Error('o motor de voz travou neste PC (código ' + c.toString(16) + ').');
            throw new Error(
              (
                err.split('\n').filter(Boolean).pop() ||
                'o motor de voz não respondeu (código ' + code + ')'
              ).slice(0, 160),
            );
          }
          const b = io.readFileSync(out);
          io.unlinkSync(out);
          resolve(b);
        } catch (e) {
          reject(e);
        }
      });
      p.stdin.write(
        String(text || '')
          .replace(/\s+/g, ' ')
          .trim() + '\n',
        'utf8',
      );
      p.stdin.end();
      later(() => {
        try {
          p.kill();
        } catch {
          // já tinha terminado
        }
      }, deps.timeoutMs ?? 30000);
    });
  }

  return { VOICES, status, install, synth };
}
export type TtsService = ReturnType<typeof createTts>;

/**
 * Ollama, a IA local (conversão de ai.js:15-190): status, subir o servidor, instalar pelo instalador oficial
 * e baixar um modelo, com o progresso em `pull`/`install` (push `ai`). `chatOnce` é a chamada `/api/chat`
 * de ai.js:3388-3401 (o laço de ferramentas fica em `chat.ts`).
 */
import { execFile as nodeExecFile, spawn as nodeSpawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AI } from '../../../../shared/endpoints';

export interface Progress {
  busy: boolean;
  status: string;
  pct: number;
  error: string;
}

export interface OllamaModel {
  name: string;
  size: number;
}

export interface OllamaDeps {
  isMac: boolean;
  /** `process.env.LOCALAPPDATA`. */
  localAppData: string;
  /** `process.env` (4.9.25: Arquivos de Programas e PATH, para achar o Ollama fora da pasta padrão). */
  env?: Record<string, string | undefined>;
  openExternal: (url: string) => void;
  fetchFn?: typeof fetch;
  fs?: Pick<typeof fs, 'existsSync' | 'createWriteStream'>;
  spawn?: typeof nodeSpawn;
  execFile?: typeof nodeExecFile;
  tmpdir?: () => string;
  wait?: (ms: number) => Promise<void>;
}

const errMsg = (e: unknown): string => String((e as { message?: string } | null)?.message || e);

export function createOllama(deps: OllamaDeps) {
  const doFetch = deps.fetchFn ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const io = deps.fs ?? fs;
  const doSpawn = deps.spawn ?? nodeSpawn;
  const doExecFile = deps.execFile ?? nodeExecFile;
  const tmp = deps.tmpdir ?? os.tmpdir;
  const wait = deps.wait ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));

  let pullState: Progress = { busy: false, status: '', pct: 0, error: '' };
  let installState: Progress = { busy: false, status: '', pct: 0, error: '' };

  /** 4.9.25: o Ollama pode estar fora da pasta padrão (winget, Arquivos de Programas, pasta escolhida): procura em todas. */
  function ollamaExe(): string {
    if (deps.isMac) return '/Applications/Ollama.app';
    const env = deps.env ?? {};
    const first = path.join(deps.localAppData || '', 'Programs', 'Ollama', 'ollama.exe');
    const L = [
      first,
      path.join(env['ProgramFiles'] || 'C:\\Program Files', 'Ollama', 'ollama.exe'),
      path.join(env['ProgramFiles(x86)'] || '', 'Ollama', 'ollama.exe'),
    ];
    for (const dir of String(env['PATH'] || '').split(';'))
      if (dir) L.push(path.join(dir.replace(/"/g, ''), 'ollama.exe'));
    return (
      L.find((p) => {
        try {
          return io.existsSync(p);
        } catch {
          return false; // caminho inválido no PATH
        }
      }) || first
    );
  }

  async function ollamaStatus() {
    const exe = ollamaExe();
    let running = false,
      models: OllamaModel[] = [];
    try {
      const r = await doFetch(AI.ollama + '/api/tags', { signal: AbortSignal.timeout(3000) });
      if (r.ok) {
        running = true;
        models = (((await r.json()) as { models?: OllamaModel[] }).models || []).map((m) => ({
          name: m.name,
          size: m.size,
        }));
      }
    } catch {
      // Ollama desligado: running fica false
    }
    return {
      installed: running || io.existsSync(exe),
      running,
      models,
      exe,
      pull: pullState,
      install: installState,
    };
  }

  async function ensureRunning(): Promise<boolean> {
    const st = await ollamaStatus();
    if (st.running) return true;
    if (io.existsSync(st.exe)) {
      if (deps.isMac)
        doSpawn('open', ['-g', '-a', 'Ollama'], { detached: true, stdio: 'ignore' }).unref();
      else
        doSpawn(st.exe, ['serve'], {
          detached: true,
          stdio: 'ignore',
          windowsHide: true,
        }).unref();
      for (let i = 0; i < 20; i++) {
        await wait(500);
        if ((await ollamaStatus()).running) return true;
      }
    }
    return false;
  }

  async function installOllama(onProgress?: () => void): Promise<void> {
    if (installState.busy) return;
    if (deps.isMac) {
      deps.openExternal(AI.ollamaDownloadMac);
      installState = {
        busy: false,
        status:
          'Abri o site do Ollama: baixe, arraste para Aplicativos e abra uma vez. Depois volte aqui.',
        pct: 0,
        error: '',
      };
      onProgress?.();
      return;
    }
    installState = {
      busy: true,
      status: 'Baixando o instalador oficial do Ollama…',
      pct: 0,
      error: '',
    };
    onProgress?.();
    try {
      const file = path.join(tmp(), 'OllamaSetup.exe');
      const r = await doFetch(AI.ollamaDownloadWin);
      if (!r.ok) throw new Error('download falhou (' + r.status + ')');
      const total = Number(r.headers.get('content-length')) || 0;
      let got = 0;
      const out = io.createWriteStream(file);
      const reader = (r.body as ReadableStream<Uint8Array>).getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        got += value.length;
        out.write(Buffer.from(value));
        if (total) {
          const p = Math.round((got / total) * 100);
          if (p !== installState.pct) {
            installState.pct = p;
            onProgress?.();
          }
        }
      }
      await new Promise<void>((res) => out.end(res));
      installState.status = 'Instalando… (pode aparecer uma janela do instalador)';
      installState.pct = 100;
      onProgress?.();
      await new Promise<void>((res, rej) =>
        doExecFile(file, ['/SILENT', '/SUPPRESSMSGBOXES', '/NORESTART'], (e) =>
          e ? rej(e) : res(),
        ),
      );
      installState.status = 'Iniciando…';
      onProgress?.();
      await ensureRunning();
      installState = { busy: false, status: 'Ollama instalado ✅', pct: 100, error: '' };
    } catch (e) {
      installState = { busy: false, status: '', pct: 0, error: 'Não deu certo: ' + errMsg(e) };
    }
    onProgress?.();
  }

  async function pullModel(model: string, onProgress?: () => void): Promise<void> {
    if (pullState.busy) return;
    pullState = { busy: true, status: 'Preparando…', pct: 0, error: '' };
    onProgress?.();
    try {
      if (!(await ensureRunning())) throw new Error('o Ollama não está rodando');
      const r = await doFetch(AI.ollama + '/api/pull', {
        method: 'POST',
        body: JSON.stringify({ model, stream: true }),
      });
      const reader = (r.body as ReadableStream<Uint8Array>).getReader();
      const dec = new TextDecoder();
      let buf = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i: number;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i).trim();
          buf = buf.slice(i + 1);
          if (!line) continue;
          const j = JSON.parse(line) as {
            error?: string;
            status: string;
            total?: number;
            completed?: number;
          };
          if (j.error) throw new Error(j.error);
          pullState.status =
            j.status === 'success'
              ? 'Pronto ✅'
              : j.status.startsWith('pulling')
                ? 'Baixando o cérebro…'
                : j.status;
          if (j.total) pullState.pct = Math.round(((j.completed || 0) / j.total) * 100);
          onProgress?.();
        }
      }
      pullState = { busy: false, status: 'Pronto ✅', pct: 100, error: '' };
    } catch (e) {
      pullState = { busy: false, status: '', pct: 0, error: 'Erro: ' + errMsg(e) };
    }
    onProgress?.();
  }

  /** Uma rodada de `/api/chat` (sem streaming), como ai.js:3388-3401. Lança se o Ollama devolver erro. */
  async function chatOnce(body: {
    model: string;
    messages: unknown[];
    tools: unknown[];
    temperature?: number | undefined;
  }): Promise<{ message?: Record<string, unknown> }> {
    const r = await doFetch(AI.ollama + '/api/chat', {
      method: 'POST',
      body: JSON.stringify({
        model: body.model,
        messages: body.messages,
        tools: body.tools,
        stream: false,
        keep_alive: '3m',
        options: { temperature: body.temperature ?? 0.6, num_ctx: 4096 },
      }),
      signal: AbortSignal.timeout(90000),
    });
    const j = (await r.json()) as { error?: string; message?: Record<string, unknown> };
    if (j.error) throw new Error(j.error);
    return j;
  }

  return { ollamaStatus, ensureRunning, installOllama, pullModel, chatOnce };
}
export type Ollama = ReturnType<typeof createOllama>;

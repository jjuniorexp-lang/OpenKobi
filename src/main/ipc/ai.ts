/**
 * Handlers IPC da IA e das features (F8): conversa, status e instalação do Ollama, chaves e modelos da nuvem,
 * cancelar, configuração automática, histórico da área de transferência, rotinas e "ensinar o Kobi".
 * Mesmo comportamento de main.js:1942-1979, 1984-2027 e 2062-2155 do legado (4.9.8).
 */
import type { AiService } from '../services/ai';
import type { OllamaModel, Progress } from '../services/ai/providers/ollama';
import type { SeqRun } from '../services/music/seq';
import type { Store } from '../state/store';
import type { IpcEvent, IpcRegistry } from './register';

type Status = Awaited<ReturnType<AiService['ollamaStatus']>>;

export interface AiIpcDeps {
  ai: AiService;
  kobiChat: (text: unknown, from?: string, rid?: unknown) => Promise<unknown>;
  secrets: { load: () => Record<string, unknown>; save: () => void };
  store: Store;
  toPanel: (ch: string, msg: unknown) => void;
  /** Mostra o progresso do download do Ollama/modelo no entalho. */
  dlOllama: (s: Status, label: string) => void;
  notch: (m: Record<string, unknown>) => void;
  clipboard: { writeText: (t: string) => void };
  /** Diálogo "escolha o programa/pasta" perto da janela que pediu. */
  pickFile: (e: IpcEvent, folder: boolean) => Promise<string>;
  openExternal: (u: string) => Promise<unknown>;
  openPath: (p: string) => Promise<string>;
  totalmem: () => number;
  wait?: (ms: number) => Promise<void>;
  /** 4.9.22: volumes e voz da apresentação do J.A.R.V.I.S. */
  seq: SeqRun;
  /** `DW_CAPTURE`: gravação/teste não abre apps nem mexe no volume. */
  captureMode?: boolean;
  later: (fn: () => void, ms: number) => unknown;
}

const hasModel = (st: { models: OllamaModel[] }, model: string): boolean =>
  st.models.some((m) => m.name === model || m.name.startsWith(model));

export function registerAiIpc(reg: IpcRegistry, d: AiIpcDeps): void {
  const { ai, store } = d;
  const wait = d.wait ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  reg.handle('ai:chat', (_e, text, from, rid) => d.kobiChat(text, from, rid) as never);
  reg.handle('ai:status', () => ai.ollamaStatus() as never);
  reg.handle('ai:keys', () => {
    const s = d.secrets.load();
    return Object.fromEntries(
      Object.keys(ai.CLOUD).map((k) => [k, s[k] ? '••••' + String(s[k]).slice(-4) : '']),
    );
  });
  reg.handle('ai:setKey', (_e, p, k) => {
    if (!ai.CLOUD[p as string]) return false;
    const s = d.secrets.load();
    if (k) s[p as string] = String(k).trim();
    else Reflect.deleteProperty(s, p as string);
    d.secrets.save();
    ai.resetChat();
    return true;
  });
  reg.handle('ai:models', (_e, p) => ai.listModels(p as string) as never);
  reg.handle(
    'ai:test',
    (_e, p, m, t) => ai.testModel(p as string, m as string, String(t || '').slice(0, 500)) as never,
  );
  reg.handle(
    'ai:cloud',
    () =>
      Object.fromEntries(
        Object.entries(ai.CLOUD).map(([k, v]) => [k, { name: v.name, models: v.models || null }]),
      ) as never,
  );
  reg.handle('clips:get', () => ai.features.clips());
  reg.handle('clips:copy', (_e, t) => {
    d.clipboard.writeText(String(t || ''));
    return true;
  });
  reg.on('ai:cancel', () => {
    try {
      ai.cancel();
    } catch {
      // sem pedido em andamento
    }
  });
  reg.handle('learn:pick', (e, folder) => d.pickFile(e, !!folder));
  reg.handle('learn:open', async (_e, t0) => {
    const t = String(t0 || '').trim();
    if (!t) return false;
    if (/^(https?:\/\/|www\.)/i.test(t) || /^[\w-]+(\.[\w-]+)+(:\d+)?(\/\S*)?$/.test(t)) {
      await d.openExternal(
        /^https?:/i.test(t) ? t : 'http' + (/^www\./i.test(t) ? 's' : '') + '://' + t,
      );
      return true;
    }
    return (await d.openPath(t)) === '';
  });
  // configura a IA do PC sozinho: instala o Ollama, escolhe o cérebro certo pela memória do PC, baixa e liga
  let autoSetup = false;
  reg.on('ai:autosetup', async () => {
    if (autoSetup) return;
    autoSetup = true;
    const step = (t: string): void => d.toPanel('autosetup', t);
    try {
      // o 7b ocupa ~5-6 GB de RAM: só quem escolher no painel; no automático vai o 3b (~2 GB) ou o 1.5b em PC fraco
      const gb = d.totalmem() / 1e9;
      const model = gb >= 7 ? 'qwen2.5:3b' : 'qwen2.5:1.5b';
      const cb = (label: string) => async (): Promise<void> => {
        const s = await ai.ollamaStatus();
        d.toPanel('ai', s);
        d.dlOllama(s, label);
      };
      let st = await ai.ollamaStatus();
      if (!st.installed && !st.running) {
        step('Instalando o Ollama (o motor da IA)…');
        await ai.installOllama(cb('Ollama'));
      }
      step('Ligando o Ollama…');
      await ai.ensureRunning().catch(() => false);
      for (let i = 0; i < 40; i++) {
        st = await ai.ollamaStatus();
        if (st.running) break;
        await wait(1000);
      }
      if (!st.running) {
        step(
          'erro:Não consegui ligar o Ollama. Abra o Ollama uma vez pelo menu Iniciar e tente de novo.',
        );
        return;
      }
      if (!hasModel(st, model)) {
        step(
          `Baixando o cérebro (${model}, escolhido para os ${Math.round(gb)} GB de memória do seu PC)…`,
        );
        await ai.pullModel(model, cb('Cérebro ' + model));
      }
      st = await ai.ollamaStatus();
      if (!hasModel(st, model)) {
        step('erro:O download do cérebro não terminou. Confira a internet e tente de novo.');
        return;
      }
      // 4.9.21: só volta para "No meu PC" se a pessoa ainda está nesse modo (se trocou de IA no meio da
      // instalação, respeita e só grava o modelo baixado)
      const a0 = store.state.settings.ai;
      if ((a0.provider || 'ollama') === 'ollama' && !a0.autoFree)
        store.dispatch('settings', {
          ai: { provider: 'ollama', model, autoFree: false, hybrid: true },
        });
      else store.dispatch('settings', { ai: { model } });
      step('ok:' + model);
      d.toPanel('ai', st);
      d.notch({
        reply: {
          text: 'Pronto! Meu cérebro do PC está configurado 🧠 Quando precisar de internet eu uso a nuvem grátis.',
          mood: 'success',
          from: 'system',
        },
      });
    } catch (e) {
      step('erro:' + String((e as { message?: string } | null)?.message || e));
    } finally {
      autoSetup = false;
    }
  });
  const progress = (label: string) => async (): Promise<void> => {
    const s = await ai.ollamaStatus();
    d.toPanel('ai', s);
    d.dlOllama(s, label);
  };
  reg.on('ai:install', () => void ai.installOllama(progress('Ollama')));
  reg.on('ai:pull', (_e, model) => {
    const m = String(model || store.state.settings.ai.model);
    void ai.pullModel(m, progress('Cérebro ' + m));
  });
  reg.on('ai:reset', () => {
    ai.resetChat();
    store.clearChat();
    d.toPanel('chat', store.state.chat);
  });
  reg.handle('routine:run', (_e, name) =>
    ai.runRoutine(name).then(async (t) => {
      const seq = ai.takeSeq();
      if (seq && seq.length) {
        await d.seq.prepare(seq);
        d.notch({
          reply: { text: seq.map((x) => x.text).join(' '), mood: 'happy', seq, forceTalk: true },
        });
        return t;
      }
      d.notch({ reply: { text: t, mood: 'success' } });
      return t;
    }),
  );
  // 4.9.22: o entalho avisa a posição, a fala final (abrir os apps) e o fim (a música sobe)
  reg.on('seq:pos', (_e, i) => d.seq.setPos(i));
  const afterSeq = (): void => {
    d.later(() => {
      try {
        ai.runAfterSeq();
      } catch (e) {
        d.seq.log('passos depois da apresentação falharam: ' + String((e as Error)?.message || e));
      }
    }, 0);
  };
  reg.on('seq:apps', () => {
    if (d.captureMode) return; // teste/gravação: não abre apps
    d.seq.log('fala final: abrindo os apps da rotina (música ainda baixa)');
    afterSeq();
  });
  reg.on('seq:cancel', () => {
    ai.cancelAfterSeq();
    d.seq.cancel();
  });
  reg.on('seq:done', () => {
    if (d.captureMode) return; // teste/gravação: não mexe no volume do PC nem do Spotify
    d.seq.log('entalho pediu para subir a música');
    void d.seq.musicUp();
    afterSeq(); // os passos depois da apresentação rodam em paralelo: a música não espera por eles
  });
}
export type { Progress };

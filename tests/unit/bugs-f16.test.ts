import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { DEFAULT_SETTINGS, defaultHomeCfg } from '../../src/shared/defaults';
import { Secrets } from '../../src/main/services/secrets';
import { createSpotify } from '../../src/main/services/music/spotify';
import { createDucking } from '../../src/main/services/music/ducking';
import {
  createOpenAiCompat,
  friendlyError,
} from '../../src/main/services/ai/providers/openai-compat';
import { createClaude } from '../../src/main/services/ai/providers/anthropic';
import { createChat } from '../../src/main/services/ai/chat';
import { newTurn } from '../../src/main/services/ai/context';
import { createWeb } from '../../src/main/services/web';
import { infoTools } from '../../src/main/services/features/info';
import { deepDefaults } from '../../src/main/state/migrations';
import { downloadFile } from '../../src/main/util/download';
import { parseDateInput } from '../../src/shared/util/time';
import { mergeSettings } from '../../src/main/state/merge-settings';
import { Store } from '../../src/main/state/store';
import { taskSnooze, taskToggle, taskUpdate } from '../../src/main/state/reducers/tasks';
import { widgetUpdate } from '../../src/main/state/reducers/widgets';
import { habitInc } from '../../src/main/state/reducers/habits-focus';
import {
  advance,
  reminderComplete,
  reminderSnooze,
  timerAdd,
  timerSnooze,
} from '../../src/main/state/reducers/timers-reminders';
import { migrate } from '../../src/main/state/migrations';
import type { Settings } from '../../src/shared/types/settings';
import { fixIds } from '../helpers/fixtures';

const clone = <T>(x: T): T => structuredClone(x);

afterEach(() => {
  vi.useRealTimers();
});

describe('T16.1 — correções de BUGS.md', () => {
  test('#1: DEFAULT_SETTINGS inclui notch, notchName e claudeDir', () => {
    expect(DEFAULT_SETTINGS.notch).toBe(true);
    expect(DEFAULT_SETTINGS.notchName).toBe('OpenKobi');
    expect(DEFAULT_SETTINGS.claudeDir).toBe('');
  });

  test('#2: mergeSettings preserva chaves irmãs em 2º e 3º níveis e substitui arrays/null', () => {
    const st: Settings = clone(DEFAULT_SETTINGS);
    mergeSettings(st, { notchCfg: { live: { clock: true } } });
    expect(st.notchCfg.live).toEqual({ timer: true, music: true, reminder: true, clock: true });
    expect(st.notchCfg.open).toBe('hover');

    mergeSettings(st, { ai: { perms: { music: false } } });
    expect(st.ai.perms.music).toBe(false);
    expect(st.ai.perms.tasks).toBe(true);

    mergeSettings(st, { voice: { wakeVariants: ['ei kobi'] } });
    expect(st.voice.wakeVariants).toEqual(['ei kobi']);
  });

  test('#3: recorrência mensal fixa último dia válido (31/jan → 28/fev → 31/mar) e lembretes monthly avançam', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime('2026-01-31T10:00:00');
    const S = migrate(null, { uid: fixIds('s'), platform: 'win32' }).s;
    S.tasks = [
      {
        id: 't1',
        text: 'Mensal',
        done: false,
        priority: 0,
        list: null,
        due: '2026-01-31T12:00:00',
        dueTime: true,
        remindBefore: null,
        alarm: false,
        repeat: 'monthly',
        notes: '',
        subtasks: [],
        starred: false,
        created: 1,
        completedAt: null,
        notified: false,
      },
    ];
    const ctx = {
      uid: fixIds('u'),
      workArea: () => ({ x: 0, y: 0, width: 1, height: 1 }),
      effects: [] as never,
    };
    taskToggle(S, { id: 't1' }, ctx);
    expect(new Date(S.tasks[0]!.due!).getMonth()).toBe(1);
    expect(new Date(S.tasks[0]!.due!).getDate()).toBe(28);

    // Avançar mais 1 mês a partir de 31/jan (pulando fev) deve cair em 31/mar
    vi.setSystemTime('2026-03-01T10:00:00');
    S.tasks[0]!.due = '2026-01-31T12:00:00';
    taskToggle(S, { id: 't1' }, ctx);
    expect(new Date(S.tasks[0]!.due!).getMonth()).toBe(2);
    expect(new Date(S.tasks[0]!.due!).getDate()).toBe(31);

    vi.setSystemTime('2026-01-31T10:00:00');
    S.reminders = [
      {
        id: 'r1',
        text: 'Fatura',
        when: '2026-01-31T09:00:00',
        repeat: 'monthly',
        notified: true,
        alarm: false,
      },
    ];
    reminderComplete(S, { id: 'r1' }, ctx);
    expect(S.reminders).toHaveLength(1);
    expect(new Date(S.reminders[0]!.when).getMonth()).toBe(1);
    expect(new Date(S.reminders[0]!.when).getDate()).toBe(28);
    expect(S.reminders[0]!.notified).toBe(false);

    advance(S.reminders[0]!);
    expect(new Date(S.reminders[0]!.when).getMonth()).toBe(2);
    expect(new Date(S.reminders[0]!.when).getDate()).toBe(28);
  });

  test('#4: parseDateInput interpreta AAAA-MM-DD como meia-noite local e preserva ISO com hora', () => {
    const localMid = parseDateInput('2026-03-12');
    expect(localMid.getFullYear()).toBe(2026);
    expect(localMid.getMonth()).toBe(2);
    expect(localMid.getDate()).toBe(12);
    expect(localMid.getHours()).toBe(0);
    expect(localMid.getMinutes()).toBe(0);
    expect(parseDateInput('2026-03-12T15:30:00Z').toISOString()).toBe('2026-03-12T15:30:00.000Z');
  });

  test('#5: habit.inc respeita delta: 0 sem incrementar 1 nem dar XP', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime('2026-03-10T10:00:00');
    const S = migrate(null, { uid: fixIds('s'), platform: 'win32' }).s;
    const id = S.habits[0]!.id;
    const effects: unknown[] = [];
    habitInc(
      S,
      { id, delta: 0 },
      { uid: fixIds('u'), workArea: () => ({ x: 0, y: 0, width: 1, height: 1 }), effects: effects as never },
    );
    expect(S.habits[0]!.log['2026-3-10']).toBe(0);
    expect(effects).toEqual([]);
  });

  test('#6: timer.add e snoozes rejeitam minutes <= 0 ou inválido, mantendo padrão 5 se omitido', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime('2026-03-10T10:00:00Z');
    const S = migrate(null, { uid: fixIds('s'), platform: 'win32' }).s;
    const ctx = { uid: fixIds('u'), workArea: () => ({ x: 0, y: 0, width: 1, height: 1 }), effects: [] };
    expect(timerAdd(S, { minutes: 0 }, ctx)).toBe(false);
    expect(timerAdd(S, { minutes: -5 }, ctx)).toBe(false);
    expect(timerAdd(S, { minutes: 'abc' }, ctx)).toBe(false);
    expect(S.timers).toHaveLength(0);

    timerAdd(S, { name: 'Padrão' }, ctx);
    expect(S.timers[0]).toMatchObject({ total: 5 * 60000 });
    expect(timerSnooze(S, { id: S.timers[0]!.id, minutes: 0 }, ctx)).toBe(false);

    S.reminders = [{ id: 'r1', text: 'A', when: '2026-03-10T09:00:00Z', repeat: 'none', notified: true, alarm: false }];
    expect(reminderSnooze(S, { id: 'r1', minutes: -1 }, ctx)).toBe(false);
    expect(taskSnooze(S, { id: S.tasks[0]!.id, minutes: 0 }, ctx)).toBe(false);
  });

  test('#7: task.update e widget.update não sobrescrevem id/type', () => {
    const S = migrate(null, { uid: fixIds('s'), platform: 'win32' }).s;
    const ctx = { uid: fixIds('u'), workArea: () => ({ x: 0, y: 0, width: 1, height: 1 }), effects: [] };
    const origTaskId = S.tasks[0]!.id;
    taskUpdate(S, { id: origTaskId, patch: { id: 'evil', text: 'atualizado' } }, ctx);
    expect(S.tasks[0]!.id).toBe(origTaskId);
    expect(S.tasks[0]!.text).toBe('atualizado');

    S.widgets = [{ id: 'w1', type: 'clock', size: 'small', style: 'auto', x: 0, y: 0, data: {} }];
    widgetUpdate(S, { id: 'w1', patch: { id: 'evil', type: 'notes', style: 'dark' } }, ctx);
    expect(S.widgets![0]!.id).toBe('w1');
    expect(S.widgets![0]!.type).toBe('clock');
    expect(S.widgets![0]!.style).toBe('dark');
  });

  test('#8: load() faz backup de data.json corrompido antes de iniciar estado limpo', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kobi-b8-'));
    try {
      const file = path.join(dir, 'data.json');
      fs.writeFileSync(file, '{"settings":', 'utf8');
      const logs: unknown[] = [];
      const store = new Store({
        dataFile: () => file,
        uid: fixIds('s'),
        platform: 'win32',
        logError: (e) => logs.push(e),
      });
      expect(store.load().first).toBe(true);
      const files = fs.readdirSync(dir);
      expect(files.some((f) => /^data\.json\.corrupt-\d+\.bak$/.test(f))).toBe(true);
      expect(logs).toHaveLength(1);
      store.writeNow();
      expect(fs.existsSync(file)).toBe(true);
      expect(files.some((f) => f.endsWith('.bak'))).toBe(true);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('#9: Secrets não sobrescreve secrets.bin ilegível e registra erro', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kobi-b9-'));
    try {
      const file = path.join(dir, 'secrets.bin');
      fs.writeFileSync(file, 'cifra-invalida', 'utf8');
      const logs: unknown[] = [];
      const sec = new Secrets({
        userDataPath: () => dir,
        logError: (e) => logs.push(e),
        safeStorage: {
          isEncryptionAvailable: () => true,
          encryptString: (s) => Buffer.from(s),
          decryptString: () => {
            throw new Error('decrypt fail');
          },
        },
      });
      expect(sec.load()).toEqual({});
      sec.load()['groq'] = 'nova';
      sec.save();
      expect(fs.readFileSync(file, 'utf8')).toBe('cifra-invalida');
      expect(logs.length).toBeGreaterThanOrEqual(1);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('#23: downloadFile fecha stream e remove arquivo .part quando falha no meio', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kobi-b23-'));
    try {
      const target = path.join(dir, 'model.bin');
      let step = 0;
      const body = new ReadableStream<Uint8Array>({
        pull(ctrl) {
          step++;
          if (step === 1) ctrl.enqueue(new Uint8Array([1, 2, 3]));
          else ctrl.error(new Error('queda de rede'));
        },
      });
      const fakeFetch: typeof fetch = async () =>
        new Response(body, { status: 200, headers: { 'content-length': '10' } });
      await expect(downloadFile('https://x/m', target, { atomic: true, fetchFn: fakeFetch })).rejects.toThrow(
        'queda de rede',
      );
      expect(fs.existsSync(target)).toBe(false);
      expect(fs.existsSync(target + '.part')).toBe(false);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('#24: deepDefaults clona arrays de DEFAULT_SETTINGS em vez de compartilhar referência', () => {
    const s = migrate(null, { uid: fixIds('s'), platform: 'win32' }).s;
    expect(s.settings.integr.webhooks).not.toBe(DEFAULT_SETTINGS.integr.webhooks);
    expect(s.settings.voice.wakeVariants).not.toBe(DEFAULT_SETTINGS.voice.wakeVariants);
    s.settings.integr.webhooks.push({ name: 'x', url: 'https://x' });
    expect(DEFAULT_SETTINGS.integr.webhooks).toHaveLength(0);
    const d = deepDefaults({ arr: [1] }, {});
    expect(d['arr']).not.toBe(DEFAULT_SETTINGS);
  });

  test('#30: spotify connect() não fecha servidor de uma segunda tentativa de conexão', async () => {
    vi.useFakeTimers();
    const closed: number[] = [];
    let count = 0;
    let firstOnReq: ((req: { url: string }, res: { writeHead: () => void; end: () => void }) => void) | undefined;
    const sp = createSpotify({
      state: { now: { ok: false }, artKey: '' } as never,
      send: () => {},
      get: () => undefined,
      isMac: false,
      mac: { spotifyBg: () => {}, spotifyPlayUri: async () => false, spotifyHide: () => {} },
      userDataPath: () => os.tmpdir(),
      appData: os.tmpdir(),
      openExternal: () => {},
      http: {
        createServer: ((cb: typeof firstOnReq) => {
          const idx = ++count;
          if (idx === 1) firstOnReq = cb;
          return {
            on: () => {},
            listen: (_port: number, _host: string, onReady: () => void) => onReady(),
            close: () => {
              closed.push(idx);
            },
          };
        }) as never,
      },
    });
    const cid = 'a'.repeat(32);
    const p1 = sp.connect(cid);
    const p2 = sp.connect(cid);
    expect(closed).toEqual([1]); // conectar a segunda fecha só a primeira
    firstOnReq!({ url: '/callback' }, { writeHead: () => {}, end: () => {} });
    await expect(p1).resolves.toMatchObject({ ok: false });
    vi.advanceTimersByTime(600);
    expect(closed).toEqual([1, 1]); // timeout de done() da 1ª nunca fecha o servidor 2
    void p2;
  });

  test('#31: duckRecover remove duck.json mesmo quando o JSON está corrompido', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kobi-b31-'));
    try {
      const duckFile = path.join(dir, 'duck.json');
      fs.writeFileSync(duckFile, '{corrompido', 'utf8');
      const d = createDucking({
        music: { get: () => ({ ok: false }), send: () => {} },
        volume: { get: async () => 50, set: async (v) => v },
        voice: () => ({}),
        userDataPath: () => dir,
        notch: () => {},
      });
      d.duckRecover();
      expect(fs.existsSync(duckFile)).toBe(false);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test('#32: chatOpenAI não muta ai.cloudModel direto quando modelo não existe', async () => {
    const applied: unknown[] = [];
    let call = 0;
    const oai = createOpenAiCompat({
      getKey: () => 'sk-test',
      applySettings: (p) => applied.push(p),
      systemPrompt: () => 'sys',
      toolSchemas: () => [],
      runTool: async () => '',
      splitMood: (t) => ({ mood: 'neutral', text: t }),
      perfOn: () => false,
      claude: { testClaude: async () => ({ model: 'x', text: 'ok' }) },
      fetchFn: async (url) => {
        if (String(url).includes('/models')) {
          return new Response(JSON.stringify({ data: [{ id: 'gpt-4o-mini' }] }), { status: 200 });
        }
        call++;
        if (call === 1) {
          return new Response(
            JSON.stringify({ error: { message: 'model does not exist' } }),
            { status: 404 },
          );
        }
        return new Response(
          JSON.stringify({ choices: [{ message: { content: 'oi' } }] }),
          { status: 200 },
        );
      },
    });
    const aiCfg = { provider: 'openai', cloudModel: 'modelo-morto', perms: {} };
    const res = await oai.chatOpenAI('openai', 'olá', aiCfg, []);
    expect(res).toMatchObject({ text: 'oi' });
    expect(aiCfg.cloudModel).toBe('modelo-morto');
    expect(applied).toEqual([{ ai: { cloudModel: 'gpt-4o-mini' } }]);
  });

  test('Gemini: erro multiline com "no longer available" troca para gemini-3.8-flash sem loop e traduz erro', async () => {
    const multilineErr =
      'This model models/gemini-2.5-flash is\nno longer available to new users. Please update your code to use models/gemini-3.8-flash for the latest features.';
    expect(friendlyError('gemini', multilineErr)).toBe(
      'Esse modelo não existe mais. Escolha outro em Cérebro.',
    );

    const applied: unknown[] = [];
    const seenModels: string[] = [];
    const oai = createOpenAiCompat({
      getKey: (p) => (p === 'gemini' ? 'gem-key' : ''),
      applySettings: (p) => applied.push(p),
      systemPrompt: () => 'sys',
      toolSchemas: () => [],
      runTool: async () => '',
      splitMood: (t) => ({ mood: 'happy', text: t }),
      perfOn: () => false,
      claude: { testClaude: async () => ({ model: 'x', text: 'ok' }) },
      fetchFn: async (url, init) => {
        if (String(url).includes('/models')) {
          return new Response(
            JSON.stringify({
              data: [
                { id: 'models/gemini-2.0-flash' },
                { id: 'models/gemini-2.5-flash' },
                { id: 'models/gemini-3.8-flash' },
              ],
            }),
            { status: 200 },
          );
        }
        const body = JSON.parse(String(init?.body || '{}')) as { model: string };
        seenModels.push(body.model);
        if (body.model === 'gemini-2.5-flash' || body.model === 'gemini-2.0-flash') {
          return new Response(JSON.stringify({ error: { message: multilineErr } }), { status: 400 });
        }
        return new Response(
          JSON.stringify({ choices: [{ message: { content: 'Funcionando no 3.8!' } }] }),
          { status: 200 },
        );
      },
    });

    const res = await oai.chatOpenAI(
      'gemini',
      'economia',
      { provider: 'gemini', cloudModel: 'gemini-2.5-flash', perms: {} },
      [],
    );
    expect(res).toMatchObject({ text: 'Funcionando no 3.8!' });
    // BUGS #48: antes de trocar, tenta o mesmo Gemini sem o "sem pensar" (alguns recusam com 400)
    expect(seenModels).toEqual(['gemini-2.5-flash', 'gemini-2.5-flash', 'gemini-3.8-flash']);
    expect(applied).toEqual([{ ai: { cloudModel: 'gemini-3.8-flash' } }]);

    const rot = await oai.chatRotating(
      'comigo',
      { provider: 'gemini', cloudModel: 'gemini-2.5-flash', perms: {} },
      [],
    );
    expect(rot).toMatchObject({ text: 'Funcionando no 3.8!' });
    expect(seenModels).toEqual(['gemini-2.5-flash', 'gemini-2.5-flash', 'gemini-3.8-flash', 'gemini-3.8-flash']);
  });

  test('#34: infoTools.traduzir aceita `para` não-string sem quebrar em .slice', async () => {
    const out = await infoTools['traduzir']!(
      { texto: 'olá', para: 123 as never },
      {
        C: () => ({ getState: () => ({ settings: DEFAULT_SETTINGS }) }) as never,
        httpsText: async () => JSON.stringify([[['hello']]]),
        fetchFn: async () => new Response(),
      } as never,
    );
    expect(out).toBe('Tradução (12): hello');
  });

  test('#35: chatClaude envia snapshot do histórico ao SDK e preserva contexto além de 30 msgs', async () => {
    const snapshots: unknown[][] = [];
    const claude = createClaude({
      getKey: () => 'sk-ant',
      allTools: () => [],
      systemPrompt: () => 'sys',
      runTool: async () => '',
      splitMood: (t) => ({ mood: 'happy', text: t }),
      anthropic: () =>
        class {
          beta = {
            messages: {
              create: async (req: { messages: unknown[] }) => {
                snapshots.push(req.messages);
                return { content: [{ type: 'text', text: 'ok' }] };
              },
            },
          };
          messages = this.beta.messages;
        } as never,
    });
    for (let i = 0; i < 16; i++) {
      await claude.chatClaude(`msg ${i}`, { perms: {} }, []);
    }
    // 16 turns = 32 msgs; na 16ª chamada (> 30 msgs), não zerou para 1 msg, manteve janela recente + snapshot imutável
    expect(snapshots[0]).toHaveLength(1); // snapshot não sofreu push posterior
    expect(snapshots[15]!.length).toBeGreaterThan(10);
  });

  test('#36: webSearch reutiliza cache sem abrir segunda janela na pesquisa repetida', async () => {
    let windows = 0;
    const w = createWeb({
      createWindow: () => {
        windows++;
        return {
          webContents: {
            setAudioMuted: () => {},
            setWindowOpenHandler: () => {},
            executeJavaScript: async () => [
              { title: 'Linux Kernel 1', url: 'https://kernel.org/1', snippet: 'linux kernel release' },
              { title: 'Linux Kernel 2', url: 'https://kernel.org/2', snippet: 'linux kernel docs' },
              { title: 'Linux Kernel 3', url: 'https://kernel.org/3', snippet: 'linux kernel news' },
            ],
            printToPDF: async () => Buffer.alloc(0),
          },
          loadURL: async () => {},
          isDestroyed: () => false,
          destroy: () => {},
        };
      },
      documentsPath: () => os.tmpdir(),
      openPath: () => {},
      wait: async () => {},
    });
    const r1 = await w.webSearch('Linux Kernel');
    const r2 = await w.webSearch('  linux kernel ');
    expect(r1).toHaveLength(3);
    expect(r2).toEqual(r1);
    expect(windows).toBe(1);
  });

  test('#37: defaultHomeCfg unifica os cartões padrão entre painel e entalho', () => {
    const def = defaultHomeCfg();
    expect(def.cards).toEqual(['reminders', 'tasks', 'alert', 'timers']);
    expect(defaultHomeCfg({ cards: ['water'] }).cards).toEqual(['water']);
  });

  test('#10: chats simultâneos são serializados e não misturam turn.listNow', async () => {
    const turn = newTurn();
    const st = migrate(null, { uid: fixIds('s'), platform: 'win32' }).s;
    st.settings.ai.provider = 'openai';
    st.settings.ai.cloudModel = 'gpt-4o-mini';
    const chatSvc = createChat({
      C: () =>
        ({
          getState: () => st,
          apply: () => {},
          getKey: () => 'sk',
          music: { get: () => ({ ok: false }) },
        }) as never,
      turn,
      runTool: async () => '',
      ollama: { ollamaStatus: async () => ({ running: false, models: [] }) } as never,
      claude: {} as never,
      oa: {
        chatOpenAI: async (_p: string, txt: string) => {
          turn.listNow = [`item-${txt}`];
          await new Promise((r) => setTimeout(r, 10));
          return { text: `resp-${txt}`, mood: 'happy', actions: [] };
        },
        chatRotating: async () => ({ text: '', mood: 'happy', actions: [] }),
        listModels: async () => ({ ok: true, models: [] }),
        testModel: async () => ({ ok: true, model: 'm', text: '' }),
      } as never,
      features: { TOOLS: [], simple: () => null, takeCard: () => null },
      perfOn: () => false,
      platform: 'win32',
      later: (fn, ms) => setTimeout(fn, ms),
    });
    const [r1, r2] = await Promise.all([chatSvc.chat('um'), chatSvc.chat('dois')]);
    expect(r1.text).toBe('resp-um');
    expect(r1.list).toEqual(['item-um']);
    expect(r2.text).toBe('resp-dois');
    expect(r2.list).toEqual(['item-dois']);
  });
});

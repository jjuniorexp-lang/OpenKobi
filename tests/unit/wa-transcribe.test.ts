import { describe, expect, test } from 'vitest';
import { createWaWeb, waSameChat, type WaWindow } from '../../src/main/services/whatsapp-web';
import { createToastAvatar, waToastScan } from '../../src/main/services/notifications/toast-avatar';

/** WhatsApp Web falso: responde cada script pelo que ele procura (como a página de verdade faria). */
interface Page {
  list?: string[];
  header?: string;
  play?: boolean;
  src?: string;
  wavSeconds?: number;
  throws?: boolean;
}
function fakeWin(page: Page, log: string[]) {
  const handlers: Record<string, ((...a: unknown[]) => void)[]> = {};
  let destroyed = false;
  let visible = false;
  const wc = {
    session: { setPermissionRequestHandler() {}, setPermissionCheckHandler() {} },
    setUserAgent() {},
    setWindowOpenHandler() {},
    on: (ev: string, cb: (...a: unknown[]) => void) => void (handlers[ev] ||= []).push(cb),
    sendInputEvent: (e: { type: string }) => void log.push('input:' + e.type),
    insertText: () => void log.push('text'),
    executeJavaScript: async (code: string): Promise<unknown> => {
      if (page.throws) throw new Error('página caiu');
      const rect = { x: 10, y: 20 };
      if (code.includes("span[title]')].find((s) => s.getAttribute('title')")) {
        const m = /=== ("[^"]*")\)/.exec(code);
        const nm = m ? (JSON.parse(m[1] as string) as string) : '';
        return (page.list || []).includes(nm) ? rect : null;
      }
      if (code.includes('#main header')) return page.header ?? '';
      if (code.includes('audio-play')) return page.play === false ? null : rect;
      if (code.includes('__kobiAud = null; (() =>')) return true;
      if (code.includes('a.src')) return page.src ?? 'blob:x';
      if (code.includes('OfflineAudioContext')) {
        const pcm = Buffer.alloc(16000 * 2 * (page.wavSeconds ?? 5), 1);
        const wav = Buffer.concat([Buffer.alloc(44, 7), pcm]);
        return wav.toString('base64');
      }
      return true; // HOOK, restaurar o play
    },
  };
  const w = {
    webContents: wc,
    show: () => (visible = true),
    focus() {},
    hide: () => (visible = false),
    isVisible: () => visible,
    isDestroyed: () => destroyed,
    destroy: () => (destroyed = true),
    on: (ev: string, cb: (...a: unknown[]) => void) => void (handlers[ev] ||= []).push(cb),
    loadURL() {},
    __console: (m: string) => (handlers['console-message'] || []).forEach((f) => f({}, 0, m)),
  };
  return w as unknown as WaWindow & { __console(m: string): void };
}

function rig(opts: { page?: Page; enabled?: boolean; desk?: boolean; stt?: (n: number) => { text?: string; error?: string } | null } = {}) {
  const log: string[] = [];
  const timers: { f: () => void; ms: number }[] = [];
  const sttCalls: number[] = [];
  const intervals: (() => void)[] = [];
  let enabled = opts.enabled ?? true;
  let win!: ReturnType<typeof fakeWin>;
  const wa = createWaWeb({
    createWindow: () => (win = fakeWin(opts.page || {}, log)),
    clearSession() {},
    flushSession: () => void log.push('flush'),
    setInterval: (f) => (intervals.push(f), 0),
    openExternal() {},
    notch: () => undefined,
    toPanel: () => undefined,
    notifsCfg: () => ({ on: true }),
    enabled: () => enabled,
    setEnabled: (on) => void (enabled = on),
    quitting: () => false,
    desktopApp: () => !!opts.desk,
    stt: async (wav) => {
      sttCalls.push(wav.length - 44);
      return (opts.stt ?? (() => ({ text: ' olá mundo ' })))(sttCalls.length);
    },
    icon: 'i.png',
    setTimeout: (f, ms) => void timers.push({ f, ms }),
    wait: async () => undefined,
  });
  const ready = (): void => {
    wa.start(false);
    win.__console('KOBIWASTATE:ready');
  };
  return { wa, log, timers, intervals, sttCalls, ready, win: () => win, setEnabled: (v: boolean) => (enabled = v) };
}

describe('wa:transcribe (T19.9)', () => {
  test('conversa aberta, toca o último áudio sem som, converte e transcreve na nuvem', async () => {
    const r = rig({ page: { list: ['Ana'], header: 'Ana | online' } });
    r.ready();
    expect(await r.wa.transcribe('Ana')).toEqual({ ok: true, text: 'olá mundo' });
    expect(r.sttCalls).toEqual([16000 * 2 * 5]);
    expect(r.log.filter((l) => l.startsWith('input:'))).toEqual([
      'input:mouseDown',
      'input:mouseUp', // abre a conversa
      'input:mouseDown',
      'input:mouseUp', // toca o áudio
    ]);
  });

  test('áudio longo vai em pedaços de 60 s e o texto se junta', async () => {
    const r = rig({
      page: { list: ['Ana'], header: 'Ana', wavSeconds: 150 },
      stt: (n) => ({ text: 'parte' + n }),
    });
    r.ready();
    expect(await r.wa.transcribe('Ana')).toEqual({ ok: true, text: 'parte1 parte2 parte3' });
    expect(r.sttCalls).toEqual([16000 * 2 * 60, 16000 * 2 * 60, 16000 * 2 * 30]);
  });

  test('sem o WhatsApp no Kobi ligado: explica como conectar (sem abrir janela)', async () => {
    const r = rig({ enabled: false });
    expect(await r.wa.transcribe('Ana')).toEqual({
      ok: false,
      needWa: true,
      text: 'Para transcrever áudios, conecte o WhatsApp em Configurações → Conexões (é só escanear o QR uma vez).',
    });
    expect(r.win()).toBeUndefined();
  });

  test('ligado mas pedindo o QR: avisa para escanear de novo', async () => {
    const r = rig({ page: {} });
    r.wa.start(false);
    r.win().__console('KOBIWASTATE:qr');
    const t = await r.wa.transcribe('Ana');
    expect(t).toMatchObject({ ok: false, needWa: true });
    expect(t.text).toContain('escanear o QR de novo');
  });

  test.each([
    ['conversa não achada', { list: [] }, 'Não achei a conversa "Ana" no WhatsApp.'],
    ['abriu outra conversa', { list: ['Ana'], header: 'Beatriz' }, 'Não consegui abrir a conversa certa.'],
    ['sem áudio recebido', { list: ['Ana'], header: 'Ana', play: false }, 'Não achei um áudio recebido nessa conversa.'],
    ['o WhatsApp não liberou o áudio', { list: ['Ana'], header: 'Ana', src: '' }, 'O WhatsApp não liberou o áudio agora. Tente de novo.'],
  ] as const)('%s', async (_n, page, text) => {
    const r = rig({ page: structuredClone(page) as unknown as Page });
    r.ready();
    expect(await r.wa.transcribe('Ana')).toEqual({ ok: false, text });
  });

  test('erro da nuvem na 1ª parte, silêncio e página que cai', async () => {
    const e = rig({ page: { list: ['Ana'], header: 'Ana' }, stt: () => ({ error: 'sem licença' }) });
    e.ready();
    expect(await e.wa.transcribe('Ana')).toEqual({ ok: false, text: 'Não consegui transcrever agora: sem licença' });
    const s = rig({ page: { list: ['Ana'], header: 'Ana' }, stt: () => ({ text: '' }) });
    s.ready();
    expect(await s.wa.transcribe('Ana')).toEqual({ ok: false, text: 'Não entendi nada nesse áudio.' });
    const c = rig({ page: { list: ['Ana'], header: 'Ana', throws: true } });
    c.ready();
    expect(await c.wa.transcribe('Ana')).toEqual({ ok: false, text: 'Não consegui transcrever agora: página caiu' });
  });

  test('o nome da conversa só precisa estar contido no cabeçalho (sem acento, emoji ou maiúsculas)', () => {
    expect(waSameChat('Ana Clara | online', 'Ana Clara')).toBe(true);
    expect(waSameChat('ÂNA 💚 clara', 'ana clara')).toBe(true);
    expect(waSameChat('Beatriz', 'Ana')).toBe(false);
    expect(waSameChat('qualquer', '💚')).toBe(false); // nome sem letras nem números não vale
  });
});

describe('WhatsApp sob demanda com o app do Windows (T19.9)', () => {
  test('ensure liga a janela escondida e idle a desliga depois de 5 minutos escondida', async () => {
    const r = rig({ desk: true, page: {} });
    const p = r.wa.ensure();
    await Promise.resolve();
    r.win().__console('KOBIWASTATE:ready');
    expect(await p).toBe(true);
    const idle = r.timers.filter((t) => t.ms === 5 * 60e3);
    expect(idle.length).toBeGreaterThan(0);
    idle[idle.length - 1]?.f();
    expect(r.win().isDestroyed()).toBe(true);
    expect(r.wa.state()).toBe('off');
  });

  test('com a janela visível o idle não desliga; sem o app do Windows nem agenda', async () => {
    const v = rig({ desk: true });
    v.ready();
    v.win().show();
    await v.wa.ensure();
    v.timers.filter((t) => t.ms === 5 * 60e3).forEach((t) => t.f());
    expect(v.win().isDestroyed()).toBe(false);
    const n = rig({ desk: false });
    n.ready();
    await n.wa.ensure();
    expect(n.timers.some((t) => t.ms === 5 * 60e3)).toBe(false);
  });

  test('desligado nas Configurações: ensure não liga nada', async () => {
    const r = rig({ enabled: false });
    expect(await r.wa.ensure()).toBe(false);
    expect(r.win()).toBeUndefined();
  });
});

describe('foto de quem mandou pelo histórico do Windows (4.9.22)', () => {
  const toast = (name: string, logo: string, pic = ''): string =>
    `<toast launch="action=Click&amp;key=msg1"><visual><binding><image placement="appLogoOverride" src="${logo}"/>${
      pic ? `<image src="${pic}"/>` : ''
    }<text>${name}</text><text>oi</text></binding></visual></toast>`;
  const LOGO = 'https://pps.whatsapp.net/a.jpg?x=1&amp;y=2';

  test('waToastScan: acha a foto de perfil e a da mensagem; o -wal (mais novo) vale primeiro', () => {
    const files: Record<string, string> = {
      'wpndatabase.db-wal': 'lixo' + toast('Ana &amp; Bia', LOGO, 'https://mmg.whatsapp.net/p.jpg'),
      'wpndatabase.db': toast('Ana &amp; Bia', 'https://pps.whatsapp.net/velha.jpg'),
    };
    expect(waToastScan('Ana & Bia', (f) => files[f] ?? '')).toEqual({
      logo: 'https://pps.whatsapp.net/a.jpg?x=1&y=2',
      pic: 'https://mmg.whatsapp.net/p.jpg',
    });
    expect(waToastScan('Outra', (f) => files[f] ?? '')).toEqual({ logo: '', pic: '' });
  });

  function mk(files: Record<string, string>, platform = 'win32') {
    const fetched: string[] = [];
    const t = createToastAvatar({
      platform,
      env: { LOCALAPPDATA: 'C:/L' },
      fs: {
        openSync: (p: unknown) => {
          const f = String(p).split(/[\\/]/).pop() as string;
          if (!(f in files)) throw new Error('ENOENT');
          return f as never;
        },
        fstatSync: (fd: unknown) => ({ size: Buffer.byteLength(files[String(fd)] as string) }) as never,
        readSync: (fd: unknown, b: NodeJS.ArrayBufferView) => Buffer.from(b.buffer).write(files[String(fd)] as string) as never,
        closeSync: () => undefined,
      },
      fetchFn: (async (u: string) => {
        fetched.push(u);
        return {
          ok: true,
          headers: { get: () => 'image/png' },
          arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
        };
      }) as unknown as typeof fetch,
    });
    return { t, fetched };
  }

  test('baixa só de whatsapp.net, guarda em cache e devolve data:', async () => {
    const { t, fetched } = mk({ 'wpndatabase.db': toast('Ana', LOGO) });
    expect(await t.avatar('Ana')).toBe('data:image/png;base64,AQID');
    expect(await t.avatar('Ana')).toBe('data:image/png;base64,AQID');
    expect(fetched).toEqual(['https://pps.whatsapp.net/a.jpg?x=1&y=2']); // 2ª vez vem do cache
  });

  test('outro endereço, outro sistema ou sem nome: não busca nada', async () => {
    const x = mk({ 'wpndatabase.db': toast('Ana', 'https://evil.test/a.jpg') });
    expect(await x.t.avatar('Ana')).toBe('');
    expect(x.fetched).toEqual([]);
    const m = mk({ 'wpndatabase.db': toast('Ana', LOGO) }, 'darwin');
    expect(await m.t.avatar('Ana')).toBe('');
    expect(await m.t.pic('Ana')).toBe('');
    expect(await mk({}).t.avatar('')).toBe('');
    expect(await mk({}).t.avatar('Ana')).toBe(''); // sem histórico
  });

  test('pic: a foto que a pessoa mandou', async () => {
    const { t, fetched } = mk({ 'wpndatabase.db': toast('Ana', LOGO, 'https://mmg.whatsapp.net/p.jpg') });
    expect(await t.pic('Ana')).toBe('data:image/png;base64,AQID');
    expect(fetched).toEqual(['https://mmg.whatsapp.net/p.jpg']);
  });
});

describe('waToastScan e waSameChat (4.9.22)', () => {
  test('waToastScan lê -wal antes do .db e extrai logo e foto; waSameChat ignora acentos e emojis', () => {
    const T = (name: string, extra: string): string =>
      `<toast launch="action=Click&amp;key=msg9"><text>${name}</text>${extra}</toast>`;
    const rd = (f: Record<string, string>) => (x: string): string => f[x] ?? '';

    expect(
      waToastScan(
        'Ana',
        rd({
          'wpndatabase.db': T(
            'Ana',
            '<image placement="appLogoOverride" src="https://pps.whatsapp.net/a.jpg"/>',
          ),
        }),
      ),
    ).toEqual({ logo: 'https://pps.whatsapp.net/a.jpg', pic: '' });

    expect(
      waToastScan(
        'Ana',
        rd({
          'wpndatabase.db-wal': T('Ana', '<image src="https://mmg.whatsapp.net/f.jpg"/>'),
          'wpndatabase.db': T(
            'Ana',
            '<image placement="appLogoOverride" src="https://pps.whatsapp.net/b.jpg"/>',
          ),
        }),
      ),
    ).toEqual({ logo: '', pic: 'https://mmg.whatsapp.net/f.jpg' });

    expect(
      waToastScan(
        'Ana',
        rd({
          'wpndatabase.db':
            T('Outra', '<image placement="appLogoOverride" src="https://pps.whatsapp.net/o.jpg"/>') +
            T('Ana', ''),
        }),
      ),
    ).toEqual({ logo: '', pic: '' });

    expect(waToastScan('Ana', rd({}))).toEqual({ logo: '', pic: '' });
    expect(waToastScan('', rd({ 'wpndatabase.db': T('Ana', '') }))).toEqual({ logo: '', pic: '' });

    expect(waSameChat('Ana | x', 'ana')).toBe(true);
    expect(waSameChat('José Á', 'jose a')).toBe(true);
    expect(waSameChat('Beatriz', 'Ana')).toBe(false);
    expect(waSameChat('', 'Ana')).toBe(false);
    expect(waSameChat('Ana', '')).toBe(false);
    expect(waSameChat('💚', '💚')).toBe(false);
  });
});

describe('WhatsApp grava o login no disco (T20.3, waFlush da 4.9.23)', () => {
  test('4 s depois de conectar, a cada 60 s só conectado, e ao desligar sem sair da conta', () => {
    const r = rig();
    const flushes = (): number => r.log.filter((l) => l === 'flush').length;
    r.intervals.forEach((f) => f()); // ainda sem janela
    expect(flushes()).toBe(0);
    r.ready();
    r.timers.filter((t) => t.ms === 4000).forEach((t) => t.f());
    expect(flushes()).toBe(1);
    r.intervals.forEach((f) => f());
    expect(flushes()).toBe(2);
    r.setEnabled(false);
    r.intervals.forEach((f) => f());
    expect(flushes()).toBe(2);
    r.wa.stop(false);
    expect(flushes()).toBe(3);
    r.wa.stop(true); // sair da conta não grava o login de volta
    expect(flushes()).toBe(3);
  });
});

/**
 * WhatsApp no Kobi (4.9.21, main.js:5419-5621 e canais :3155-3171): o WhatsApp Web numa janela escondida
 * (sessão `persist:kobi-wa`). A pessoa escaneia o QR uma vez; as notificações do WhatsApp Web viram
 * notificações do entalho e a resposta vai para a conversa exata, digitada como teclado de verdade.
 * 4.9.22 (main.js:6666-6849): quem tem o app do WhatsApp para Windows só liga o WhatsApp Web sob demanda (e ele
 * desliga sozinho depois de 5 minutos sem uso), e o botão "Transcrever" da notificação (`transcribe`).
 */
import type { NotchMessage } from '../../../shared/types/notch';
import { OTHER } from '../../../shared/endpoints';

export type WaState = 'off' | 'starting' | 'loading' | 'qr' | 'ready' | string;

type InputEvent = Record<string, unknown> & { type: string };

export interface WaSession {
  setPermissionRequestHandler(
    h: (wc: unknown, perm: string, cb: (allow: boolean) => void) => void,
  ): void;
  setPermissionCheckHandler(h: (wc: unknown, perm: string) => boolean): void;
}

export interface WaWindow {
  webContents: {
    session: WaSession;
    setUserAgent(ua: string): void;
    setWindowOpenHandler(h: (d: { url: string }) => { action: 'deny' }): void;
    executeJavaScript(code: string): Promise<unknown>;
    on(ev: 'dom-ready', cb: () => void): void;
    on(ev: 'console-message', cb: (e: unknown, level: number, msg: string) => void): void;
    sendInputEvent(ev: InputEvent): void;
    insertText(t: string): Promise<void> | void;
  };
  show(): void;
  focus(): void;
  hide(): void;
  isVisible(): boolean;
  isDestroyed(): boolean;
  destroy(): void;
  on(ev: 'close', cb: (e: { preventDefault(): void }) => void): void;
  on(ev: 'closed', cb: () => void): void;
  loadURL(url: string): Promise<void> | void;
}

export interface WaWebDeps {
  createWindow(opts: Record<string, unknown>): WaWindow;
  /** `session.fromPartition('persist:kobi-wa').clearStorageData()` (sair da conta). */
  clearSession(): void;
  /** 4.9.23: grava no disco o login (`flushStorageData` e os cookies) da sessão do WhatsApp. */
  flushSession(): void;
  setInterval?: (f: () => void, ms: number) => unknown;
  openExternal(url: string): void;
  notch(m: NotchMessage): void;
  toPanel(ch: string, m: unknown): void;
  /** `settings.notchCfg.notifs`. */
  notifsCfg(): { on?: boolean; preview?: boolean } | undefined;
  /** `settings.waWeb`. */
  enabled(): boolean;
  setEnabled(on: boolean): void;
  quitting(): boolean;
  /** O app do WhatsApp para Windows está instalado? (aí o WhatsApp Web liga só sob demanda) */
  desktopApp(): boolean;
  /** `sttCloud(wav, '')` (reconhecimento de fala na nuvem). */
  stt(wav: Buffer, name: string): Promise<{ text?: string; error?: string } | null | undefined>;
  icon: string;
  /** Endereço do WhatsApp Web (troca só no teste de integração). */
  url?: string;
  now?: () => number;
  setTimeout?: (f: () => void, ms: number) => unknown;
  wait?: (ms: number) => Promise<void>;
}

export const WA_PARTITION = 'persist:kobi-wa';
const WA_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

// as notificações do WhatsApp Web viram notificações do entalho (com o nome de quem mandou)
const HOOK = `(() => { if (window.__kobiWa) return; window.__kobiWa = 1;
    const N = function (title, o) { o = o || {}; try { console.log('KOBIWA:' + JSON.stringify({ title: String(title || ''), body: String(o.body || ''), icon: String(o.icon || ''), tag: String(o.tag || '') })); } catch (e) {} return { close() {}, addEventListener() {}, removeEventListener() {} }; };
    N.permission = 'granted'; N.requestPermission = (cb) => { if (cb) cb('granted'); return Promise.resolve('granted'); };
    try { Object.defineProperty(window, 'Notification', { value: N, configurable: true, writable: true }); } catch (e) { window.Notification = N; }
    if (navigator.serviceWorker) navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => { try { r.showNotification = (t, o) => { N(t, o); return Promise.resolve(); }; } catch (e) {} }));
    setInterval(() => { const ok = !!document.querySelector('#pane-side'); const qr = !!document.querySelector('canvas[aria-label], [data-ref]'); console.log('KOBIWASTATE:' + (ok ? 'ready' : qr ? 'qr' : 'loading')); }, 3000);
  })();`;

/** Para o áudio, volta o som normal e devolve um WAV 16 kHz mono em base64 (main.js:6810-6820). */
const WAV_JS = (src: string): string => `(async () => {
      const a = window.__kobiAud; try { a.pause(); a.currentTime = 0; a.muted = false; } catch (e) {}
      if (window.__kobiOrigPlay) HTMLMediaElement.prototype.play = window.__kobiOrigPlay; window.__kobiAud = null;
      const buf = await (await fetch(${JSON.stringify(src)})).arrayBuffer();
      const dec = await new (window.AudioContext || window.webkitAudioContext)().decodeAudioData(buf);
      const sr = 16000, len = Math.ceil(dec.duration * sr); const off = new OfflineAudioContext(1, len, sr); const s = off.createBufferSource(); s.buffer = dec; s.connect(off.destination); s.start(); const out = await off.startRendering();
      const d = out.getChannelData(0); const w = new DataView(new ArrayBuffer(44 + d.length * 2)); const ws = (o, t) => { for (let i = 0; i < t.length; i++) w.setUint8(o + i, t.charCodeAt(i)); };
      ws(0, 'RIFF'); w.setUint32(4, 36 + d.length * 2, true); ws(8, 'WAVE'); ws(12, 'fmt '); w.setUint32(16, 16, true); w.setUint16(20, 1, true); w.setUint16(22, 1, true); w.setUint32(24, sr, true); w.setUint32(28, sr * 2, true); w.setUint16(32, 2, true); w.setUint16(34, 16, true); ws(36, 'data'); w.setUint32(40, d.length * 2, true);
      for (let i = 0; i < d.length; i++) { const v = Math.max(-1, Math.min(1, d[i])); w.setInt16(44 + i * 2, v < 0 ? v * 0x8000 : v * 0x7fff, true); }
      const u8 = new Uint8Array(w.buffer); let bin = ''; for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(bin);
    })()`;

/** Título da conversa aberta (o lugar muda entre versões do WhatsApp Web: pega o texto do cabeçalho inteiro). */
const OPEN_TITLE = `(() => { const h = document.querySelector('#main header'); if (!h) return ''; const t = h.querySelector('span[title]'); return ((t && t.getAttribute('title')) || '') + ' | ' + (h.innerText || ''); })()`;

const waKey = (s: unknown): string =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]/g, '');
/** É a conversa certa? Compara só letras e números (emoji, espaços e maiúsculas não contam). */
export const waSameChat = (header: unknown, name: unknown): boolean => {
  const k = waKey(name);
  return !!k && waKey(header).includes(k);
};

export function createWaWeb(d: WaWebDeps) {
  const now = d.now ?? Date.now;
  const later = d.setTimeout ?? ((f: () => void, ms: number) => setTimeout(f, ms));
  const wait = d.wait ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let win: WaWindow | null = null;
  let state: WaState = 'off';

  const broadcast = (): void => d.toPanel('waweb', { state });

  // 4.9.23: sem isto, desligar ou reiniciar o PC (o Windows fecha o app na marra) perdia o login e pedia o QR de novo
  const flush = (): void => {
    try {
      d.flushSession();
    } catch {
      // sessão indisponível: o Chromium grava sozinho mais tarde
    }
  };
  (d.setInterval ?? ((f: () => void, ms: number) => setInterval(f, ms)))(() => {
    if (d.enabled() && win && !win.isDestroyed() && state === 'ready') flush();
  }, 60e3);

  function start(show: boolean): void {
    if (win && !win.isDestroyed()) {
      if (show) {
        win.show();
        win.focus();
      }
      return;
    }
    state = 'starting';
    broadcast();
    const w = d.createWindow({
      width: 1000,
      height: 760,
      show: !!show,
      title: 'WhatsApp no OpenKobi — escaneie o QR Code com o celular',
      icon: d.icon,
      autoHideMenuBar: true,
      webPreferences: {
        partition: WA_PARTITION,
        contextIsolation: true,
        sandbox: true,
        backgroundThrottling: false,
      },
    });
    win = w;
    const wc = w.webContents;
    // só notificações (o WhatsApp Web pede para avisar das mensagens); câmera, microfone etc. negados
    wc.session.setPermissionRequestHandler((_wc, perm, cb) => cb(perm === 'notifications'));
    wc.session.setPermissionCheckHandler((_wc, perm) => perm === 'notifications');
    wc.setUserAgent(WA_UA);
    wc.setWindowOpenHandler(({ url }) => {
      if (/^https:\/\//.test(url)) d.openExternal(url);
      return { action: 'deny' };
    });
    wc.on('dom-ready', () => {
      wc.executeJavaScript(HOOK).catch(() => undefined); // página trocou no meio: o próximo dom-ready injeta de novo
    });
    wc.on('console-message', (_e, _level, msg) => {
      const m = String(msg || '');
      if (m.startsWith('KOBIWASTATE:')) {
        const s = m.slice(12);
        if (s !== state) {
          state = s;
          broadcast();
          if (s === 'ready') later(flush, 4000);
          if (s === 'ready' && win && win.isVisible())
            later(() => {
              try {
                win?.hide();
                d.notch({
                  reply: {
                    text: 'WhatsApp conectado no OpenKobi ✅ Agora dá para responder pelo entalho.',
                    mood: 'love',
                    from: 'system',
                  },
                } as NotchMessage);
              } catch {
                // a janela foi fechada nesse meio-tempo
              }
            }, 1500);
        }
        return;
      }
      if (!m.startsWith('KOBIWA:')) return;
      let n: { title?: string; body?: string; icon?: string };
      try {
        n = JSON.parse(m.slice(7)) as typeof n;
      } catch {
        return; // linha do console que não é nossa
      }
      if (!n || !n.title) return;
      const nc = d.notifsCfg() || {};
      if (!nc.on) return;
      const title = n.title;
      const send = (icon: unknown): void =>
        d.notch({
          notif: {
            id: 'wa' + now(),
            app: 'WhatsApp',
            title,
            body: nc.preview === false ? '' : n.body,
            icon,
            src: 'waweb',
          },
        } as NotchMessage);
      const ic = /^(https:|data:image)/.test(String(n.icon)) ? n.icon : '';
      if (ic) send(ic);
      else
        void avatar(title).then(
          (a) => send(a || ''),
          () => send(''),
        ); // sem foto na notificação (4.9.22): pega a foto da conversa na lista
    });
    // fechar só esconde (continua recebendo)
    w.on('close', (e) => {
      if (!d.quitting() && d.enabled()) {
        e.preventDefault();
        w.hide();
      }
    });
    w.on('closed', () => {
      win = null;
      state = 'off';
      broadcast();
    });
    void w.loadURL(d.url ?? OTHER.whatsappWeb);
  }

  function stop(logout: boolean): void {
    if (!logout) flush();
    if (win && !win.isDestroyed()) {
      const w = win;
      win = null;
      w.destroy();
    }
    state = 'off';
    broadcast();
    if (logout) {
      try {
        d.clearSession();
      } catch {
        // sessão já limpa ou indisponível: na próxima vez o WhatsApp pede o QR de novo de qualquer jeito
      }
    }
  }

  /** Responde na conversa de quem mandou: acha pelo nome (lista ou busca), clica e digita como teclado. */
  async function reply(name: string, text: string): Promise<{ ok: boolean; text: string }> {
    if (!win || win.isDestroyed() || state !== 'ready')
      return { ok: false, text: 'O WhatsApp no OpenKobi não está conectado.' };
    const wc = win.webContents;
    const click = async (x: number, y: number) => {
      wc.sendInputEvent({ type: 'mouseDown', x, y, button: 'left', clickCount: 1 });
      await wait(40);
      wc.sendInputEvent({ type: 'mouseUp', x, y, button: 'left', clickCount: 1 });
    };
    const rectOf = (js: string) =>
      wc.executeJavaScript(
        `(() => { const el = ${js}; if (!el) return null; el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()`,
      ) as Promise<{ x: number; y: number } | null>;
    const safe = JSON.stringify(String(name));
    const chatJs = `[...document.querySelectorAll('#pane-side span[title]')].find((s) => s.getAttribute('title') === ${safe})`;
    try {
      let r = await rectOf(chatJs);
      if (!r) {
        // não está na lista visível: procura pela busca
        const sb = await rectOf(`document.querySelector('#side div[contenteditable="true"]')`);
        if (!sb) return { ok: false, text: 'Não achei a busca do WhatsApp.' };
        await click(sb.x, sb.y);
        await wait(200);
        await wc.insertText(String(name));
        await wait(1500);
        r = await rectOf(chatJs);
      }
      if (!r) return { ok: false, text: `Não achei a conversa "${name}" no WhatsApp.` };
      await click(r.x, r.y);
      await wait(900);
      // confere que a conversa aberta é a certa antes de escrever
      const aberto = await openTitle(wc);
      if (!waSameChat(aberto, name))
        return { ok: false, text: 'Abri outra conversa por engano. Não mandei nada.' };
      const box = await rectOf(
        `document.querySelector('#main footer div[contenteditable="true"]')`,
      );
      if (!box) return { ok: false, text: 'Não achei o campo de mensagem.' };
      await click(box.x, box.y);
      await wait(150);
      await wc.insertText(String(text));
      await wait(250);
      wc.sendInputEvent({ type: 'keyDown', keyCode: 'Enter' });
      wc.sendInputEvent({ type: 'char', keyCode: '\r' });
      wc.sendInputEvent({ type: 'keyUp', keyCode: 'Enter' });
      return { ok: true, text: `Respondi ${name} no WhatsApp ✅` };
    } catch (e) {
      return {
        ok: false,
        text: 'Não consegui responder agora: ' + ((e as Error)?.message || String(e)),
      };
    }
  }

  /** Foto de perfil de uma conversa (pela lista do WhatsApp no Kobi); vira `data:` para o entalho mostrar sem cookies. */
  async function avatar(name: unknown): Promise<string> {
    if (!win || win.isDestroyed() || state !== 'ready') return '';
    const safe = JSON.stringify(String(name || ''));
    const js = `(async () => {
    const s = [...document.querySelectorAll('#pane-side span[title]')].find((x) => x.getAttribute('title') === ${safe}); if (!s) return '';
    const row = s.closest('[role="listitem"], [role="row"]') || s.parentElement; const img = row && row.querySelector('img[src]'); if (!img || !img.src) return '';
    try { const b = await (await fetch(img.src)).blob(); return await new Promise((r) => { const f = new FileReader(); f.onload = () => r(String(f.result || '')); f.onerror = () => r(''); f.readAsDataURL(b); }); } catch { return /^https:/.test(img.src) ? img.src : ''; }
  })()`;
    try {
      const r = (await Promise.race([
        win.webContents.executeJavaScript(js),
        new Promise((res) => later(() => res(''), 1500)),
      ])) as string;
      return /^(data:image|https:)/.test(r) && r.length < 400000 ? r : '';
    } catch {
      return ''; // a página fechou ou não respondeu: sem foto
    }
  }

  const openTitle = (wc: WaWindow['webContents']): Promise<unknown> =>
    Promise.resolve(wc.executeJavaScript(OPEN_TITLE)).catch(() => '');

  let idleT: unknown;
  /** Com o app do WhatsApp do Windows: 5 minutos sem uso e escondido, o WhatsApp Web desliga (a conta fica). */
  function idle(): void {
    clearTimeout(idleT as never);
    if (!d.desktopApp()) return;
    idleT = later(() => {
      if (win && !win.isDestroyed() && !win.isVisible()) stop(false);
    }, 5 * 60e3);
  }

  /** Liga o WhatsApp Web se estava dormindo e espera ficar pronto (até ~45 s). `false` = não conectou (ou pede QR). */
  async function ensure(): Promise<boolean> {
    if (!d.enabled()) return false;
    if (win && !win.isDestroyed() && state === 'ready') {
      idle();
      return true;
    }
    if (!win || win.isDestroyed()) start(false);
    for (let i = 0; i < 150 && state !== 'ready'; i++) {
      await wait(300);
      if (state === 'qr') return false;
    }
    if (state === 'ready') {
      await wait(1500); // a lista de conversas termina de carregar
      idle();
      return true;
    }
    return false;
  }

  /**
   * Transcrever o último áudio que a pessoa mandou (botão "Transcrever" na notificação). Precisa do "WhatsApp no
   * Kobi": o app do WhatsApp para Windows guarda os áudios criptografados e a notificação não traz o áudio. Abre a
   * conversa (escondida), toca o último áudio recebido sem som só para o WhatsApp entregar o arquivo, converte para
   * WAV 16 kHz e transcreve na nuvem (o áudio sai do PC: a tela avisa).
   */
  async function transcribe(
    name: unknown,
  ): Promise<{ ok: boolean; text: string; needWa?: boolean }> {
    if (!(await ensure()))
      return {
        ok: false,
        needWa: true,
        text: d.enabled()
          ? 'O WhatsApp no OpenKobi não conectou agora. Abra Conexões → WhatsApp e confira se precisa escanear o QR de novo.'
          : 'Para transcrever áudios, conecte o WhatsApp em Configurações → Conexões (é só escanear o QR uma vez).',
      };
    const wc = (win as WaWindow).webContents;
    const click = async (x: number, y: number): Promise<void> => {
      wc.sendInputEvent({ type: 'mouseDown', x, y, button: 'left', clickCount: 1 });
      await wait(40);
      wc.sendInputEvent({ type: 'mouseUp', x, y, button: 'left', clickCount: 1 });
    };
    const rectOf = (js: string) =>
      wc.executeJavaScript(
        `(() => { const el = ${js}; if (!el) return null; el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()`,
      ) as Promise<{ x: number; y: number } | null>;
    const safe = JSON.stringify(String(name));
    const chatJs = `[...document.querySelectorAll('#pane-side span[title]')].find((s) => s.getAttribute('title') === ${safe})`;
    try {
      let r = await rectOf(chatJs);
      if (!r) {
        const sb = await rectOf(`document.querySelector('#side div[contenteditable="true"]')`);
        if (sb) {
          await click(sb.x, sb.y);
          await wait(200);
          await wc.insertText(String(name));
          await wait(1500);
          r = await rectOf(chatJs);
        }
      }
      if (!r) return { ok: false, text: `Não achei a conversa "${String(name)}" no WhatsApp.` };
      await click(r.x, r.y);
      await wait(1200);
      const aberto = await openTitle(wc);
      if (!waSameChat(aberto, name))
        return { ok: false, text: 'Não consegui abrir a conversa certa.' };
      // o botão de play do último áudio RECEBIDO (mensagens de entrada ficam em .message-in)
      const play = await rectOf(
        `(() => { const L = [...document.querySelectorAll('#main .message-in [data-icon="audio-play"], #main .message-in [data-icon="ptt-play"], #main .message-in button[aria-label*="Reproduzir"], #main .message-in button[aria-label*="Play"]')]; return L[L.length - 1] || null; })()`,
      );
      if (!play) return { ok: false, text: 'Não achei um áudio recebido nessa conversa.' };
      await wc.executeJavaScript(
        `window.__kobiAud = null; (() => { if (!window.__kobiOrigPlay) window.__kobiOrigPlay = HTMLMediaElement.prototype.play; const o = window.__kobiOrigPlay; HTMLMediaElement.prototype.play = function () { try { this.muted = true; window.__kobiAud = this; } catch (e) {} return o.apply(this, arguments); }; })(); true`,
      );
      await click(play.x, play.y);
      let src = '';
      for (let i = 0; i < 30 && !src; i++) {
        await wait(200);
        src = (await wc.executeJavaScript(
          `(() => { const a = window.__kobiAud || [...document.querySelectorAll('audio')].pop(); if (!a || !a.src) return ''; return a.src; })()`,
        )) as string;
      }
      if (!src) {
        await Promise.resolve(
          wc.executeJavaScript(
            'if (window.__kobiOrigPlay) HTMLMediaElement.prototype.play = window.__kobiOrigPlay; true',
          ),
        ).catch(() => undefined); // a página pode ter fechado: nada a restaurar
        return { ok: false, text: 'O WhatsApp não liberou o áudio agora. Tente de novo.' };
      }
      // para o áudio, volta o som normal e converte para WAV 16 kHz mono (o formato que o Kobi transcreve)
      const b64 = (await wc.executeJavaScript(WAV_JS(src))) as string;
      const wav = Buffer.from(b64, 'base64');
      // áudio longo: transcreve em pedaços de ~60 s (o serviço de voz aceita até ~75 s por vez)
      const pcm = wav.subarray(44);
      const SEG = 16000 * 2 * 60;
      const parts: string[] = [];
      for (let i = 0; i < pcm.length; i += SEG) {
        const p = pcm.subarray(i, i + SEG);
        const h = Buffer.from(wav.subarray(0, 44));
        h.writeUInt32LE(36 + p.length, 4);
        h.writeUInt32LE(p.length, 40);
        const r2 = await d.stt(Buffer.concat([h, p]), '');
        if (r2 && r2.text) parts.push(r2.text.trim());
        else if (r2 && r2.error && !parts.length)
          return { ok: false, text: 'Não consegui transcrever agora: ' + r2.error };
      }
      const text = parts.join(' ').trim();
      return text ? { ok: true, text } : { ok: false, text: 'Não entendi nada nesse áudio.' };
    } catch (e) {
      return {
        ok: false,
        text: 'Não consegui transcrever agora: ' + ((e as Error)?.message || String(e)),
      };
    }
  }

  const status = () => ({ on: !!d.enabled(), state });

  return {
    start,
    stop,
    reply,
    transcribe,
    enabled: (): boolean => !!d.enabled(),
    desktopApp: (): boolean => d.desktopApp(),
    ensure,
    idle,
    status,
    /** `waweb:on`: liga mostrando o QR; desliga fechando e saindo da conta. */
    setOn(on: unknown) {
      if (on) {
        d.setEnabled(true);
        start(true);
      } else {
        d.setEnabled(false);
        stop(true);
      }
      return status();
    },
    /** `waweb:show`. */
    show() {
      if (d.enabled()) start(true);
    },
    /** Conectado e ligado: as respostas e as notificações do WhatsApp passam por aqui. */
    ready: () => d.enabled() && state === 'ready',
    state: () => state,
  };
}
export type WaWeb = ReturnType<typeof createWaWeb>;

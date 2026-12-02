import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import {
  IA_OFF_RE,
  IA_ON_RE,
  iaBarHTML,
  iaExtrasHTML,
  iaFace,
  iaIdOf,
  iaMd,
  iaSpoken,
  vIaHTML,
} from '../../src/renderer/pages/notch/ia-ui';
import {
  defaultRecOpt,
  recClock,
  recElapsed,
  recLiveHTML,
  recPillOn,
  recPrevHTML,
  vRecHTML,
} from '../../src/renderer/pages/notch/rec-ui';
import { kb, shelfHTML, ytIdOf } from '../../src/renderer/pages/notch/shelf-ui';
import type { AgentState, RecState, ShelfState } from '../../src/renderer/pages/notch/types';

describe('T18.27 entalho 4.9.21 — IAs do PC (ia-ui)', () => {
  test('identifica agente por voz e gera rostinho SVG sem injeção', () => {
    expect(IA_ON_RE.test('Ei Kobi, usa o Claude Code')).toBe(true);
    expect(IA_ON_RE.test('abre o gemini')).toBe(true);
    expect(IA_OFF_RE.test('sair do claude')).toBe(true);
    expect(iaIdOf('códex')).toBe('codex');
    expect(iaIdOf('Jemini')).toBe('gemini');
    expect(iaIdOf('Claude Code')).toBe('claude');
    expect(iaFace('claude', 20, 'think')).toContain('iaspin');
    expect(iaFace('gemini', 20, 'talk')).toContain('iapulse');
    expect(iaFace('codex', 20)).toContain('<circle');
  });

  test('iaMd e iaSpoken escapam HTML e encurtam textos longos', () => {
    expect(iaMd('# Título\n**negrito** e `<img onerror=1>`')).toBe(
      '<b>Título</b>\n<b>negrito</b> e <code style="background:#ffffff14;padding:0 4px;border-radius:4px">&lt;img onerror=1&gt;</code>',
    );
    const longo = 'palavra '.repeat(60);
    const falado = iaSpoken(longo);
    expect(falado.endsWith('… O resto está na aba Inteligência Artificial.')).toBe(true);
    expect(iaSpoken('Olá **mundo** #tag 😀')).toBe('Olá mundo');
  });

  test('iaBarHTML, iaExtrasHTML e vIaHTML montam estados principais e escapam campos', () => {
    const state: AgentState = {
      list: [{ id: 'claude', name: 'Claude Code', color: '#D97757', found: true, logged: true }],
      sel: 'claude',
      voice: 'claude',
      msgs: {
        claude: [
          {
            role: 'ai',
            text: 'Feito',
            files: [{ path: '/tmp/"bad".html', name: '<b>index.html</b>', web: true }],
            actions: [{ tipo: 'email', para: 'a@b.com', assunto: '<Oi>' }],
          },
        ],
      },
      busy: false,
    };
    expect(iaBarHTML(state, 'Kobi<script>')).toContain('Claude Code ativo');
    expect(iaBarHTML(state, 'Kobi<script>')).toContain('Kobi&lt;script&gt;');
    const extras = iaExtrasHTML(state.msgs['claude']![0]!, 0);
    expect(extras).toContain('&lt;b&gt;index.html&lt;/b&gt;');
    expect(extras).not.toContain('<b>index.html</b>');
    expect(extras).toContain('&lt;Oi&gt;');

    const intro = vIaHTML(state, false, false, 'Kobi', '<svg/>');
    expect(intro).toContain('Entendi, vamos lá');
    const chat = vIaHTML(state, true, true, 'Kobi', '<svg/>');
    expect(chat).toContain('Feito');
  });
});

describe('T18.27 entalho 4.9.21 — Gaveta e YouTube (shelf-ui)', () => {
  test('extrai ID de links/shorts/embed/miniaturas do YouTube e formata tamanhos', () => {
    expect(ytIdOf('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10', '', '', '')).toBe(
      'dQw4w9WgXcQ',
    );
    expect(ytIdOf('', 'https://youtu.be/abcDEF12345', '', '')).toBe('abcDEF12345');
    expect(
      ytIdOf('', '', '', 'https://i.ytimg.com/vi_webp/xyz98765432/hqdefault.webp'),
    ).toBe('xyz98765432');
    expect(kb(512)).toBe('1 KB');
    expect(kb(2 * 1048576)).toBe('2,0 MB');
  });

  test('renderiza gaveta vazia, seleção, cartão YouTube e barra de download', () => {
    const empty: ShelfState = { items: [], sel: new Set(), loaded: true, busy: 0, msg: '' };
    expect(shelfHTML(empty, false)).toContain('shempty2');
    expect(shelfHTML(empty, true)).toContain('shdrop');

    const withYt: ShelfState = {
      ...empty,
      items: [{ name: '<doc>.pdf', size: 4096, folder: false }],
      sel: new Set(['<doc>.pdf']),
      yt: { id: 'dQw4w9WgXcQ', title: 'Vídeo <Teste>' },
      dl: { kind: 'audio', pct: 42.4, step: 'down', title: 'Música', id: 'dQw4w9WgXcQ' },
    };
    const html = shelfHTML(withYt, false);
    expect(html).toContain('shi sel');
    expect(html).toContain('&lt;doc&gt;.pdf');
    expect(html).toContain('Vídeo &lt;Teste&gt;');
    expect(html).toContain('width:42.4%');
    expect(html).toContain('42%');
  });
});

describe('T18.27 entalho 4.9.21 — Gravador de tela (rec-ui)', () => {
  test('calcula tempo descontando pausas e decide visibilidade da pílula', () => {
    const base: RecState = {
      ok: true,
      on: true,
      at: 1000,
      saved: '',
      savedAt: 0,
      err: '',
      list: [],
      busy: false,
      paused: true,
      pausedMs: 2000,
      pauseAt: 6000,
      opt: defaultRecOpt(),
    };
    expect(recClock(65_000)).toBe('1:05');
    expect(recClock(3_661_000)).toBe('1:01:01');
    const origNow = Date.now;
    Date.now = () => 10_000;
    try {
      expect(recElapsed(base)).toBe(3000);
      expect(recPillOn(base)).toBe(true);
    } finally {
      Date.now = origNow;
    }
    expect(recLiveHTML({ ...base, on: true }, false)).toContain('Pausado');
    expect(recLiveHTML({ ...base, on: true, paused: false, mic: true, muted: true }, true)).toContain(
      'data-act="recmute"',
    );
  });

  test('vRecHTML e recPrevHTML refletem modo, webcam e plataforma Mac', () => {
    const opt = { ...defaultRecOpt(), adv: true, cam: true, camShape: 'round', camPos: 'tl', camSize: 'l' };
    const rec: RecState = {
      ok: true,
      on: false,
      at: 0,
      saved: '',
      savedAt: 0,
      err: '',
      list: [{ name: 'Gravação de Tela 2026-11-21 às 10.20.00.mp4', size: 1_500_000 }],
      busy: false,
      opt,
    };
    expect(recPrevHTML(opt)).toContain('top:3.5%;left:');
    const winHtml = vRecHTML(rec, 'Kobi', false, (b) => `${b} B`);
    expect(winHtml).toContain('Som do PC');
    expect(winHtml).toContain('id="recPrevV"');
    const macHtml = vRecHTML(rec, 'Kobi', true, (b) => `${b} B`);
    expect(macHtml).not.toContain('Som do PC');
  });
});

describe('ADR 016 — Loja fora do entalho', () => {
  test('notch/index.html e src/renderer/pages/notch não referenciam loja-itens nem inventário', () => {
    const html = readFileSync(
      path.resolve(process.cwd(), 'src/renderer/pages/notch/index.html'),
      'utf8',
    );
    const main = readFileSync(
      path.resolve(process.cwd(), 'src/renderer/pages/notch/main.ts'),
      'utf8',
    );
    expect(html).not.toContain('loja-itens');
    expect(main).not.toContain('invPillOn');
    expect(main).not.toContain('window.LOJA');
  });
});

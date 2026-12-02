import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import {
  KC_SIZE,
  kcClock,
  mapLayer,
  newsSlideHTML,
  renderKCardHTML,
} from '../../src/renderer/pages/notch/despertar-ui';
import {
  appColor,
  isVoiceNotif,
  nhCfgHTML,
  notifAvatar,
  notifIni,
  pushNotifHist,
  vNotifsHTML,
} from '../../src/renderer/pages/notch/notif-ui';
import type { NotifHistItem } from '../../src/renderer/pages/notch/types';

describe('T19.15 entalho 4.9.22 — Notificações e histórico (notif-ui)', () => {
  test('cores por app, iniciais e avatar sem inline onerror', () => {
    expect(appColor('WhatsApp')).toBe('#25D366');
    expect(appColor('Desconhecido')).toBe('#8B5CF6');
    expect(notifIni({ title: 'Ana Clara', app: 'WhatsApp' })).toBe('AC');
    expect(notifIni({ title: '', app: 'Telegram' })).toBe('T');

    const comFoto = notifAvatar({
      icon: 'data:image/png;base64,AAA',
      title: 'João',
      app: 'WhatsApp',
    });
    expect(comFoto).toContain('<img class="nfi"');
    expect(comFoto).not.toContain('onerror=');

    const escaped = notifAvatar({
      icon: 'x" onclick="alert(1)',
      title: 'João',
      app: 'WhatsApp',
    });
    expect(escaped).toContain('&quot;');
    expect(escaped).not.toContain('" onclick=');

    const semFoto = notifAvatar({ title: 'Ana <script>', app: 'WhatsApp' });
    expect(semFoto).toContain('<span class="nfi"');
    expect(semFoto).toContain('AS');
    expect(isVoiceNotif({ body: '🎤 Mensagem de voz (0:12)' })).toBe(true);
    expect(isVoiceNotif({ body: 'Oi, tudo bem?' })).toBe(false);
  });

  test('pushNotifHist agrupa mesma pessoa em 10 min e limita histórico a 40 itens', () => {
    const t0 = 1_000_000;
    const l1 = pushNotifHist(
      [],
      { id: '1', app: 'WhatsApp', title: 'Maria', body: 'Oi', icon: 'ico1' },
      t0,
    );
    const l2 = pushNotifHist(
      l1,
      { id: '2', app: 'WhatsApp', title: 'Maria', body: 'Tudo bem?' },
      t0 + 60_000,
    );
    expect(l2).toHaveLength(1);
    expect(l2[0]?.body).toBe('Tudo bem?');
    expect(l2[0]?.prev).toEqual(['Oi']);
    expect(l2[0]?.icon).toBe('ico1');

    let full: NotifHistItem[] = [];
    for (let i = 0; i < 45; i++) {
      full = pushNotifHist(full, { id: String(i), app: 'Gmail', title: `Pessoa ${i}`, body: 'b' }, t0 + i);
    }
    expect(full).toHaveLength(40);
  });

  test('vNotifsHTML e nhCfgHTML escapam campos e respeitam modo ⚙ Apps', () => {
    const item: NotifHistItem = {
      id: 'n1',
      app: 'WhatsApp',
      title: 'Carlos <XSS>',
      body: '🎤 Mensagem de voz',
      icon: '',
      pic: '',
      at: 5_000,
      prev: ['<b>Anterior</b>'],
    };
    const html = vNotifsHTML({
      list: [item],
      cfgMode: false,
      cfg: { on: true, apps: ['WhatsApp'] },
      apps: ['Spotify'],
      replyId: 'n1',
      transBusy: false,
      kname: 'Kobi',
      isWa: (n) => /whatsapp/i.test(n.app || ''),
      now: 10_000,
    });
    expect(html).toContain('Carlos &lt;XSS&gt;');
    expect(html).toContain('&lt;b&gt;Anterior&lt;/b&gt;');
    expect(html).toContain('data-act="nhtrans"');
    expect(html).toContain('id="nhIn"');
    expect(html).not.toContain('onerror=');

    const cfgHtml = nhCfgHTML({ on: true, apps: ['Slack'] }, ['Slack', 'Spotify']);
    expect(cfgHtml).toContain('✓ Slack');
    expect(cfgHtml).toContain('Spotify');
  });
});

describe('T19.15 entalho 4.9.22 — Cartões do Protocolo Despertar (despertar-ui)', () => {
  test('tamanhos e utilitários de relógio/mapa', () => {
    expect(KC_SIZE['wxmap']).toEqual([470, 178]);
    expect(KC_SIZE['news']).toEqual([560, 150]);
    expect(kcClock(125_000)).toBe('02:05');
    expect(kcClock(3_665_000)).toBe('1:01:05');

    const map = mapLayer({ lat: -23.55, lon: -46.63, z: 7, radar: 'https://r.example/{z}/{x}/{y}.png' }, true);
    expect(map).toContain('World_Dark_Gray_Base/MapServer/tile/7/');
    expect(map).toContain('https://r.example/7/');
    expect(map).not.toContain('{z}');
  });

  test('newsSlideHTML e renderKCardHTML renderizam modos fixed/pile/clima/musicup sem XSS', () => {
    const fixed = newsSlideHTML(
      {
        type: 'news',
        fixed: true,
        items: [
          { t: 'Manchete <script>', src: 'Portal', d: 'Resumo', img: 'https://img.example/1.jpg' },
          { t: 'Segunda', src: 'Outro' },
        ],
      },
      0,
    );
    expect(fixed?.html).toContain('Manchete &lt;script&gt;');
    expect(fixed?.html).toContain('data-seq="next"');
    expect(fixed?.html).toContain('data-seq="skip"');

    const pile = newsSlideHTML({ type: 'news', fixed: true, pile: true, items: [{ t: 'A' }] }, 0);
    expect(pile?.html).toContain('1 notícia para o senhor');

    const wxHtml = renderKCardHTML(
      {
        type: 'weather',
        city: 'São Paulo',
        temp: 24,
        max: 28,
        min: 17,
        rain: 40,
        code: 2,
        map: { lat: -23.55, lon: -46.63, z: 7 },
        hours: [{ h: 9, temp: 22, rain: 20, code: 1, day: true }],
      },
      () => '09:00',
    );
    expect(wxHtml).toContain('kcwm');
    expect(wxHtml).toContain('São Paulo');
    expect(renderKCardHTML({ type: 'musicup', title: 'Música <b>1</b>', artist: 'Banda' }, () => '09:00')).toContain(
      'Música &lt;b&gt;1&lt;/b&gt;',
    );
  });
});

describe('T19.15 entalho 4.9.22 — CSP, hwNotch e exclusões ADR 016', () => {
  test('notch/index.html permite blob: para mídia, tem CSS 4.9.22 e não injeta inline scripts', () => {
    const html = readFileSync(
      path.resolve(process.cwd(), 'src/renderer/pages/notch/index.html'),
      'utf8',
    );
    const main = readFileSync(
      path.resolve(process.cwd(), 'src/renderer/pages/notch/main.ts'),
      'utf8',
    );
    expect(html).toContain("media-src 'self' blob:");
    expect(html).toContain('html.hwnotch');
    expect(html).toContain('.kcwm');
    expect(main).toContain('hwNotch');
    expect(main).toContain('syncClap');
    expect(main).not.toMatch(/onerror="[^"]/);
    expect(main).not.toContain('invPillOn');
  });
});

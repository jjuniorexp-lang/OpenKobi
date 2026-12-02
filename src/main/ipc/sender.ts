/**
 * Verificação de remetente IPC (`senderFrame`, T16.4): garante que cada canal só aceita
 * chamadas vindas do frame principal de uma página HTML interna do Kobi permitida ao grupo.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { IpcEvent } from './register';

export const APP_PAGES = new Set([
  'alarm',
  'immersive',
  'lock',
  'notch',
  'onboarding',
  'panel',
  'prompt',
  'queue',
  'settings',
  'tasks',
  'welcome',
  'widget',
]);

const CHANNEL_PAGE_GROUPS: Record<string, readonly string[]> = {
  'lock:faces': ['lock'],
  'lock:pin': ['lock'],
  'lock:face-ok': ['lock'],
  'lock:show': ['panel', 'notch', 'lock'],
  'face:status': ['panel'],
  'face:save': ['panel'],
  'face:clear': ['panel'],
  'face:on': ['panel'],
  'pin:set': ['panel'],
  'notch:cmd': ['notch'],
  'hold:mouse': ['notch'],
  'prompt:spec': ['prompt'],
  'prompt:size': ['prompt'],
  'prompt:done': ['prompt'],
  'onboard:done': ['onboarding'],
  'onboard:close': ['onboarding'],
  'alarm:close': ['alarm'],
  'welcome:close': ['welcome'],
  'welcome:show': ['panel', 'settings'],
  'queue:close': ['queue'],
  'music:queueData': ['queue', 'notch'],
  'music:skipTo': ['queue', 'notch'],
  'phone:info': ['panel'],
  'phone:firewall': ['panel'],
  'phone:fwcheck': ['panel'],
  'phone:toggle': ['panel'],
  'gcal:sync': ['panel'],
  'gcal:add': ['panel', 'tasks', 'notch'],
  'mail:connect': ['panel'],
  'mail:disconnect': ['panel'],
  'mail:status': ['panel'],
  'integr:test': ['panel'],
  'upd:status': ['panel', 'notch'],
  'upd:check': ['panel'],
  'upd:install': ['panel', 'notch'],
  'ai:keys': ['panel', 'onboarding'],
  'ai:setKey': ['panel', 'onboarding'],
  'ai:models': ['panel', 'onboarding'],
  'ai:test': ['panel', 'onboarding'],
  'ai:install': ['panel', 'onboarding'],
  'ai:pull': ['panel', 'onboarding'],
  'ai:autosetup': ['panel', 'onboarding'],
  'ai:reset': ['panel', 'onboarding', 'settings'],
  'tts:install': ['panel', 'onboarding'],
  // 4.9.21 (T18.1): só as páginas que chamam cada canal no original
  'agents:detect': ['notch'],
  'agents:chat': ['notch'],
  'agents:reset': ['notch'],
  'agents:open': ['notch'],
  'agents:act': ['notch', 'panel'],
  'agents:stop': ['notch'],
  'imm:open': ['notch'],
  'imm:close': ['notch', 'immersive'],
  'imm:state': ['notch'],
  'mcp:status': ['panel'],
  'mcp:sync': ['panel'],
  'mcp:test': ['panel'],
  'mcp:catalog': ['panel'],
  'mcp:folder': ['panel'],
  'waweb:status': ['panel'],
  'waweb:on': ['panel'],
  'waweb:show': ['panel'],
  'mac:voices': ['panel'],
  'shelf:list': ['notch'],
  'shelf:add': ['notch'],
  'shelf:addBytes': ['notch'],
  'shelf:addUrl': ['notch'],
  'shelf:addText': ['notch'],
  'shelf:remove': ['notch'],
  'shelf:open': ['notch'],
  'shelf:drag': ['notch'],
  'shelf:yt': ['notch'],
  'shelf:ytCancel': ['notch'],
  'shelf:igLogout': ['panel'], // D20.5: botão "Sair do Instagram"
  'rec:can': ['notch'],
  'rec:start': ['notch'],
  'rec:stop': ['notch'],
  'rec:cancel': ['notch'],
  'rec:pause': ['notch'],
  'rec:mute': ['notch'],
  'rec:state': ['notch'],
  'rec:list': ['notch'],
  'rec:open': ['notch'],
  'compat:get': ['panel'],
  'compat:set': ['panel'],
  // janelas do gravador: preload próprio na T18.13; até lá nenhuma página do app pode mandar
  // 4.9.22 (T19.1): só as páginas que chamam cada canal no original. A voz roda no entalho, no painel e no
  // onboarding (o motor de voz é o mesmo)
  'premium:speak': ['notch', 'panel', 'onboarding'],
  'premium:stop': ['notch', 'panel', 'onboarding'],
  'premium:ready': ['notch'],
  'premium:hasKey': ['panel'],
  'voz:conta': ['panel'],
  'voz:comprar': ['panel'],
  'voz:limparCache': ['panel'],
  'wa:transcribe': ['notch'],
  'seq:pos': ['notch'],
  'seq:apps': ['notch'],
  'seq:done': ['notch'],
  // 4.9.25 (T20.2): só o entalho chama no original
  'seq:cancel': ['notch'],
  'voice:log': ['notch'],
  'shelf:igLogin': ['notch'],
  'rec:stopped': [],
  'recsel:done': [],
};

/** Extrai o nome da página do app a partir de uma URL `file://.../<pagesDir>/<page>/index.html`. */
export function pageFromSenderUrl(
  urlStr: string,
  pagesDir: string,
  /** Só em dev (`npm run dev`): origem do servidor do Vite, que serve `/pages/<page>/index.html`. */
  devOrigin?: string,
): string | null {
  if (!urlStr) return null;
  let filePath: string;
  try {
    const u = new URL(urlStr);
    if (devOrigin && u.origin === devOrigin) {
      const m = u.pathname.toLowerCase().match(/^\/pages\/([a-z0-9-]+)\/index\.html$/);
      return m && APP_PAGES.has(m[1] as string) ? (m[1] as string) : null;
    }
    if (u.protocol !== 'file:') return null;
    filePath = path.resolve(fileURLToPath(u));
  } catch {
    return null;
  }
  const base = path.resolve(pagesDir);
  const rel = path.relative(base, filePath);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return null;
  const normRel = rel.replace(/\\/g, '/').toLowerCase();
  const m = normRel.match(/^([a-z0-9-]+)\/index\.html$/);
  if (!m) return null;
  const page = m[1] as string;
  return APP_PAGES.has(page) ? page : null;
}

export function allowedPagesForChannel(channel: string): readonly string[] | null {
  return CHANNEL_PAGE_GROUPS[channel] ?? null;
}

export function createSenderValidator(
  pagesDir: string,
  devOrigin?: string,
): (channel: string, e: IpcEvent) => boolean {
  return (channel, e) => {
    const frame = e.senderFrame;
    if (!frame || typeof frame.url !== 'string') return false;
    const page = pageFromSenderUrl(frame.url, pagesDir, devOrigin);
    if (!page) return false;
    const allowed = allowedPagesForChannel(channel);
    return allowed ? allowed.includes(page) : true;
  };
}

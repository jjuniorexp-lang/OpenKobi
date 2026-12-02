/**
 * Domínio de registro de cada canal IPC.
 * Todos os handlers ficam em `main/ipc/<domínio>.ts` e são registrados pelo `IpcRegistry` (`container.ts`).
 */
import { INVOKE_METHODS, SEND_METHODS } from '../../shared/ipc';

export type IpcDomain =
  'core' | 'kobi' | 'face' | 'notch-cmd' | 'music' | 'phone' | 'mail' | 'store';

const STORE = new Set([
  'state:get',
  'info',
  'action',
  'chat:get',
  'routine:save',
  'xp',
  'stt:vocab',
]);
const KOBI_EXACT = new Set([
  'sysinfo',
  'wa:transcribe',
  'wa:reply',
  'routine:run',
  'hold:mouse',
  'panel:open',
  'panel:capture',
  'widgets:open',
]);
const MUSIC_EXACT = new Set(['vol:get', 'vol:set', 'vol:music', 'duck']);

export function domainOf(channel: string): IpcDomain {
  if (STORE.has(channel)) return 'store';
  if (channel === 'notch:cmd') return 'notch-cmd';
  if (channel.startsWith('face:') || channel.startsWith('lock:') || channel === 'pin:set')
    return 'face';
  if (channel.startsWith('music:') || channel.startsWith('spotify:') || MUSIC_EXACT.has(channel))
    return 'music';
  if (channel.startsWith('phone:') || channel.startsWith('gcal:')) return 'phone';
  if (channel.startsWith('mail:') || channel === 'integr:test') return 'mail';
  if (
    KOBI_EXACT.has(channel) ||
    /^(ai|tts|stt|upd|voice|kobi|clips|learn|mac|onboard|app|news|premium|voz|seq):/.test(
      channel,
    )
  )
    return 'kobi';
  return 'core';
}

/**
 * Agrupamento histórico dos canais por fase de implementação; o teste garante que cada canal aparece em exatamente uma fase.
 */
export const MIGRATION_PHASE = {
  F5: [
    'upd:status',
    'upd:check',
    'upd:install',
    'vol:get',
    'vol:set',
    'tts:status',
    'tts:install',
    'tts:synth',
    'mac:say',
    'mac:sayStop',
    'news:get',
  ],
  F6: [
    'mail:connect',
    'mail:disconnect',
    'mail:status',
    'integr:test',
    'phone:info',
    'phone:firewall',
    'phone:fwcheck',
    'phone:toggle',
    'gcal:sync',
    'gcal:add',
  ],
  F7: [
    'music:devices',
    'music:transfer',
    'music:get',
    'music:queueData',
    'music:queue',
    'music:skipTo',
    'music:cmd',
    'queue:close',
    'spotify:status',
    'spotify:connect',
    'spotify:disconnect',
    'vol:music',
    'duck',
    'notif:apps',
    'notif:open',
    'notifs:get',
    'notifs:open',
    'notifs:settings',
    'wa:reply',
  ],
  F8: [
    'ai:chat',
    'ai:status',
    'ai:keys',
    'ai:setKey',
    'ai:models',
    'ai:test',
    'ai:cloud',
    'ai:cancel',
    'ai:autosetup',
    'ai:install',
    'ai:pull',
    'ai:reset',
    'clips:get',
    'clips:copy',
    'routine:run',
    'learn:pick',
    'learn:open',
  ],
  F9: [
    'stt:cloud',
    'stt:which',
    'stt:warm',
    'stt:fix',
    'voice:port',
    'voice:pause',
    'voice:heard',
    'hotkey:set',
    'hold:mouse',
  ],
  /** Canais adicionados na 4.9.21 (ADR 014). */
  F18: [
    'agents:detect',
    'agents:chat',
    'agents:reset',
    'agents:open',
    'agents:act',
    'agents:stop',
    'mcp:status',
    'mcp:sync',
    'mcp:test',
    'mcp:catalog',
    'mcp:folder',
    'shelf:list',
    'shelf:add',
    'shelf:addBytes',
    'shelf:addUrl',
    'shelf:addText',
    'shelf:remove',
    'shelf:open',
    'shelf:yt',
    'shelf:ytCancel',
    'rec:can',
    'rec:start',
    'rec:stop',
    'rec:cancel',
    'rec:pause',
    'rec:mute',
    'rec:state',
    'rec:list',
    'rec:open',
    'waweb:status',
    'waweb:on',
    'mac:voices',
    'compat:get',
    'imm:open',
    'imm:close',
    'imm:state',
    'shelf:drag',
    'waweb:show',
    'compat:set',
    'rec:stopped',
    'recsel:done',
  ],
  /** Canais adicionados na 4.9.22 (ADR 017). */
  F19: [
    'premium:speak',
    'premium:stop',
    'premium:ready',
    'premium:hasKey',
    'voz:conta',
    'voz:comprar',
    'voz:limparCache',
    'wa:transcribe',
    'seq:pos',
    'seq:apps',
    'seq:done',
  ],
  /** Canais adicionados na 4.9.25 (ADR 020). */
  F20: ['shelf:igLogin', 'seq:cancel', 'voice:log', 'shelf:igLogout', 'panel:capture'],
} as const;

/** Tudo o que não está em F5 a F9 nem em `store` migra na F10 (janelas, menus, notch:cmd, boot). */
export function migrationPhaseOf(
  channel: string,
): 'store' | 'F5' | 'F6' | 'F7' | 'F8' | 'F9' | 'F10' | 'F18' | 'F19' | 'F20' {
  if (STORE.has(channel)) return 'store';
  for (const [phase, list] of Object.entries(MIGRATION_PHASE))
    if ((list as readonly string[]).includes(channel)) return phase as 'F5';
  return 'F10';
}

export const ALL_CHANNELS: string[] = [
  ...Object.keys(INVOKE_METHODS),
  ...Object.keys(SEND_METHODS),
];

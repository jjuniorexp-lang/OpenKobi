/**
 * Contrato IPC (AUDITORIA §3.1-3.3): fonte única dos canais (78 invoke + 46 send + 14 push da 4.9.8,
 * mais 33 invoke + 10 send + 4 push da 4.9.21 (T18.1) e 8 + 3 + 2 da 4.9.22 (T19.1); a Loja `inv:*` fica fora, ADR 016).
 * `args` são os argumentos do método de `window.api`; o preload original às vezes os reempacota
 * (ex.: `open(id, sid)` envia `{ id, sid }`; `duck(on)` envia `!!on`).
 * Tipos `unknown` serão refinados quando o serviço dono do canal for convertido.
 */
import type { ActionType } from './types/actions';
import type { ChatMsg, ChatResult, CloudProviderInfo, OllamaStatus } from './types/ai';
import type { MusicCmd, MusicNow } from './types/music';
import type { NotchCmd, NotchMessage } from './types/notch';
import type { NotifsPayload } from './types/notifs';
import type { PhoneInfo } from './types/phone';
import type { Routine, State, WidgetSize, WidgetType } from './types/state';
import type { TtsStatus } from './types/tts';
import type { UpdaterStatus } from './types/updater';

export interface OkResult {
  ok: boolean;
  [key: string]: unknown;
}

export interface XpInfo {
  xp: number;
  [key: string]: unknown;
}

/** Retorno de `info` (main.js:4751). */
export interface AppInfo {
  sizes: Record<WidgetSize, [number, number]>;
  pad: number;
  styles: [string, string][];
  types: Record<WidgetType, string>;
  version: string;
  dataPath: string;
  /** Base do servidor de licenças/suporte (`licenseApi`); vazio se não configurado. Kobi-ts: a página do painel monta os links de /mapa e /suporte com ela. */
  site: string;
}

export interface InvokeMap {
  /** api.faceStatus */
  'face:status': { args: []; ret: unknown };
  /** api.faceSave */
  'face:save': { args: [descs: unknown]; ret: boolean };
  /** api.faceClear */
  'face:clear': { args: []; ret: boolean };
  /** api.pinSet */
  'pin:set': { args: [pin: string]; ret: boolean };
  /** api.faceOn */
  'face:on': { args: [on: boolean]; ret: boolean };
  /** api.lockFaces */
  'lock:faces': { args: []; ret: unknown };
  /** api.lockPin */
  'lock:pin': { args: [pin: string]; ret: OkResult };
  /** api.lockFaceOk */
  'lock:face-ok': { args: []; ret: boolean };
  /** api.lockShow */
  'lock:show': { args: [why?: string]; ret: boolean };
  /** api.aiChat */
  'ai:chat': { args: [text: string, from?: string, rid?: string | number]; ret: ChatResult };
  /** api.aiStatus */
  'ai:status': { args: []; ret: OllamaStatus };
  /** api.aiKeys */
  'ai:keys': { args: []; ret: Record<string, string> };
  /** api.aiSetKey */
  'ai:setKey': { args: [provider: string, key: string]; ret: boolean };
  /** api.aiModels */
  'ai:models': { args: [provider: string]; ret: unknown };
  /** api.aiTest */
  'ai:test': { args: [provider: string, model: string, text?: string]; ret: unknown };
  /** api.aiCloud */
  'ai:cloud': { args: []; ret: Record<string, CloudProviderInfo> };
  /** api.ttsStatus */
  'tts:status': { args: []; ret: TtsStatus };
  /** api.ttsSynth */
  /** 4.9.21: em erro devolve `{ error }` (antes `null`) */
  'tts:synth': { args: [text: string, id: string, ls?: unknown]; ret: unknown };
  /** api.updStatus */
  'upd:status': { args: []; ret: UpdaterStatus };
  /** api.updCheck */
  'upd:check': { args: []; ret: unknown };
  /** api.getClips */
  'clips:get': { args: []; ret: unknown };
  /** api.copyClip */
  'clips:copy': { args: [text: string]; ret: boolean };
  /** api.musicDevices */
  'music:devices': { args: []; ret: unknown };
  /** api.sttCloud */
  'stt:cloud': { args: [bytes: unknown, name?: string]; ret: unknown };
  /** api.sttWhich */
  'stt:which': { args: []; ret: unknown };
  /** api.sttFix */
  'stt:fix': { args: [text: string, name?: string, mode?: string]; ret: unknown };
  /** api.sttVocab */
  'stt:vocab': { args: [op?: unknown]; ret: number };
  /** api.volGet */
  'vol:get': { args: []; ret: unknown };
  /** api.notifApps */
  'notif:apps': { args: []; ret: string[] };
  /** api.waReply */
  'wa:reply': { args: [name: string, text: string, phone?: string]; ret: unknown };
  /** api.macSay */
  'mac:say': { args: [text: string, rate?: number, voice?: string]; ret: unknown };
  /** api.volSet */
  'vol:set': { args: [value: unknown]; ret: unknown };
  /** api.musicVol */
  'vol:music': { args: [set?: number]; ret: unknown };
  /** api.learnPick */
  'learn:pick': { args: [folder?: boolean]; ret: string };
  /** api.learnOpen */
  'learn:open': { args: [target: string]; ret: boolean };
  /** api.musicTransfer */
  'music:transfer': { args: [id: string]; ret: unknown };
  /** api.xp */
  xp: { args: []; ret: XpInfo };
  /** api.getChat */
  'chat:get': { args: []; ret: ChatMsg[] };
  /** api.runRoutine */
  'routine:run': { args: [name: string]; ret: unknown };
  /** api.saveRoutines */
  'routine:save': { args: [list: Routine[]]; ret: boolean };
  /** api.voicePort */
  'voice:port': { args: []; ret: number | null };
  /** api.sysinfo */
  sysinfo: { args: []; ret: unknown };
  /** api.phoneInfo */
  'phone:info': { args: []; ret: PhoneInfo };
  /** api.phoneFirewall */
  'phone:firewall': { args: []; ret: boolean };
  /** api.phoneFwCheck */
  'phone:fwcheck': { args: []; ret: boolean };
  /** api.phoneToggle */
  'phone:toggle': { args: [on: boolean]; ret: boolean };
  /** api.gcalSync */
  'gcal:sync': { args: []; ret: unknown };
  /** api.integrTest */
  'integr:test': { args: [kind: string, arg?: unknown]; ret: unknown };
  /** api.mailConnect */
  'mail:connect': { args: [options?: unknown]; ret: unknown };
  /** api.mailDisconnect */
  'mail:disconnect': { args: []; ret: boolean };
  /** api.mailStatus */
  'mail:status': { args: []; ret: unknown };
  /** api.getState */
  'state:get': { args: []; ret: State };
  /** api.info */
  info: { args: []; ret: AppInfo };
  /** api.action */
  action: { args: [type: ActionType, payload?: unknown]; ret: undefined };
  /** api.open */
  open: { args: [id: string, sid: string]; ret: undefined };
  /** api.fileIcon */
  fileIcon: { args: [path: string]; ret: string | null };
  /** api.sys */
  sys: { args: []; ret: unknown };
  /** api.addFiles */
  'shortcut:addFiles': { args: [id: string, paths: string[]]; ret: unknown };
  /** api.addUrl */
  'shortcut:addUrl': { args: [id: string, url: string, name?: string]; ret: unknown };
  /** api.pickPhoto */
  'photo:pick': { args: [id: string]; ret: unknown };
  /** api.prompt */
  prompt: { args: [spec: unknown]; ret: unknown };
  /** api.promptSpec */
  'prompt:spec': { args: []; ret: unknown };
  /** api.notchCmd */
  'notch:cmd': { args: [cmd: NotchCmd, param?: unknown]; ret: unknown };
  /** api.newsGet */
  'news:get': { args: []; ret: unknown };
  /** api.pickFolder */
  'pick:folder': { args: []; ret: string | null };
  /** api.setHotkey */
  'hotkey:set': { args: [accelerator: string]; ret: OkResult };
  /** api.getMusic */
  'music:get': { args: []; ret: MusicNow };
  /** api.queueData */
  'music:queueData': { args: []; ret: unknown };
  /** api.spotifyStatus */
  'spotify:status': { args: []; ret: unknown };
  /** api.spotifyConnect */
  'spotify:connect': { args: [clientId: string]; ret: unknown };
  /** api.spotifyDisconnect */
  'spotify:disconnect': { args: []; ret: unknown };
  /** api.getNotifs */
  'notifs:get': { args: []; ret: NotifsPayload };
  // ---- 4.9.21 (T18.1); retornos `unknown` até o serviço ser convertido (bloco F18.D)
  /** api.agentsDetect (4.9.21) */
  'agents:detect': { args: [force?: boolean]; ret: unknown };
  /** api.agentChat (4.9.21) */
  'agents:chat': { args: [id: string, text: string]; ret: unknown };
  /** api.agentReset (4.9.21) */
  'agents:reset': { args: [id: string]; ret: unknown };
  /** api.agentOpen (4.9.21) */
  'agents:open': { args: [target: string, folder?: boolean]; ret: unknown };
  /** api.agentAct (4.9.21): ação `[[kobi:{…}]]` pedida pela IA do PC, depois da confirmação */
  'agents:act': { args: [action: unknown]; ret: unknown };
  /** api.agentStop (4.9.21) */
  'agents:stop': { args: []; ret: unknown };
  /** api.mcpStatus (4.9.21) */
  'mcp:status': { args: []; ret: unknown };
  /** api.mcpSync (4.9.21) */
  'mcp:sync': { args: []; ret: unknown };
  /** api.mcpTest (4.9.21) */
  'mcp:test': { args: [cfg: unknown]; ret: unknown };
  /** api.mcpCatalog (4.9.21) */
  'mcp:catalog': { args: []; ret: unknown };
  /** api.mcpFolder (4.9.21) */
  'mcp:folder': { args: []; ret: unknown };
  /** api.shelfList (4.9.21) */
  'shelf:list': { args: []; ret: unknown };
  /** api.shelfAdd (4.9.21) */
  'shelf:add': { args: [paths: string[]]; ret: unknown };
  /** api.shelfAddBytes (4.9.21) */
  'shelf:addBytes': { args: [name: string, bytes: Uint8Array]; ret: unknown };
  /** api.shelfAddUrl (4.9.21) */
  'shelf:addUrl': { args: [url: string]; ret: unknown };
  /** api.shelfAddText (4.9.21) */
  'shelf:addText': { args: [text: string]; ret: unknown };
  /** api.shelfRemove (4.9.21) */
  'shelf:remove': { args: [names: string[]]; ret: unknown };
  /** api.shelfOpen (4.9.21) */
  'shelf:open': { args: [name: string]; ret: unknown };
  /** api.shelfYt (4.9.21): baixar vídeo, música, capa ou link de um vídeo do YouTube */
  'shelf:yt': { args: [id: string, kind: string]; ret: unknown };
  /** api.shelfYtCancel (4.9.21) */
  'shelf:ytCancel': { args: []; ret: unknown };
  /** api.shelfIgLogout (D20.5, só no Kobi-ts): apaga o login do Instagram */
  'shelf:igLogout': { args: []; ret: boolean };
  /** api.recCan (4.9.21) */
  'rec:can': { args: []; ret: unknown };
  /** api.recStart (4.9.21) */
  'rec:start': { args: [opts: unknown]; ret: unknown };
  /** api.recStop (4.9.21) */
  'rec:stop': { args: []; ret: unknown };
  /** api.recCancel (4.9.21) */
  'rec:cancel': { args: []; ret: unknown };
  /** api.recPause (4.9.21) */
  'rec:pause': { args: [on: boolean]; ret: unknown };
  /** api.recMute (4.9.21) */
  'rec:mute': { args: [on: boolean]; ret: unknown };
  /** api.recState (4.9.21) */
  'rec:state': { args: []; ret: unknown };
  /** api.recList (4.9.21) */
  'rec:list': { args: []; ret: unknown };
  /** api.recOpen (4.9.21): o preload envia `!!folder` */
  'rec:open': { args: [name: string, folder?: boolean]; ret: unknown };
  /** api.waWebStatus (4.9.21) */
  'waweb:status': { args: []; ret: unknown };
  /** api.waWebOn (4.9.21): o preload envia `!!on` */
  'waweb:on': { args: [on: boolean]; ret: unknown };
  /** api.macVoices (4.9.21) */
  'mac:voices': { args: []; ret: { name: string; lang: string }[] };
  /** api.compatGet (4.9.21): modo de compatibilidade (sem aceleração de vídeo) ligado? */
  'compat:get': { args: []; ret: boolean };
  // ---- 4.9.22 (T19.1; ADR 017: sem os 4 canais só do dono `premium:setKey/voices/log/clearCache`)
  /** api.premiumSpeak (4.9.22): fala em pedaços pelo servidor de voz; o áudio volta por `premium:ev` */
  'premium:speak': {
    args: [id: string, text: string, voice?: string, speed?: number];
    ret: boolean;
  };
  /** api.premiumStop (4.9.22) */
  'premium:stop': { args: [id: string]; ret: unknown };
  /** api.premiumReady (4.9.22): a fala da rotina já foi gerada (está no cache)? */
  'premium:ready': { args: [text: string]; ret: unknown };
  /** api.premiumHasKey (4.9.22): no Kobi-ts não há chave local (ADR 017): sempre `false` */
  'premium:hasKey': { args: []; ret: boolean };
  /** api.vozConta (4.9.22): saldo de falas do J.A.R.V.I.S. e pacotes (servidor de voz, ADR 018) */
  'voz:conta': { args: []; ret: unknown };
  /** api.vozComprar (4.9.22): abre o link de pagamento e libera a voz quando o saldo subir */
  'voz:comprar': { args: [pacote: string]; ret: unknown };
  /** api.vozLimparCache (ADR 018 / T19.16): apaga o cache local de áudios da voz J.A.R.V.I.S. */
  'voz:limparCache': { args: []; ret: boolean };
  /** api.waTranscribe (4.9.22): transcreve o áudio de uma mensagem do WhatsApp */
  'wa:transcribe': { args: [name: string]; ret: unknown };
  /** api.shelfIgLogin (4.9.25): abre o login do Instagram para a gaveta baixar o vídeo */
  'shelf:igLogin': { args: []; ret: boolean };
  /** api.panelCapture: automatiza prints completos (com scroll) das telas do painel */
  'panel:capture': {
    args: [opts?: unknown];
    ret: { ok: boolean; dir?: string; count?: number; files?: string[]; error?: string };
  };
}

export interface SendMap {
  /** api.ttsInstall */
  'tts:install': { args: [id: string] };
  /** api.updInstall */
  'upd:install': { args: [] };
  /** api.sttWarm */
  'stt:warm': { args: [] };
  /** api.aiCancel */
  'ai:cancel': { args: [] };
  /** api.notifOpen */
  'notif:open': { args: [notification: unknown] };
  /** api.macSayStop */
  'mac:sayStop': { args: [] };
  /** api.holdMouse */
  'hold:mouse': { args: [] };
  /** api.duck */
  duck: { args: [on: boolean] };
  /** api.onboardDone */
  'onboard:done': { args: [] };
  /** api.aiAutoSetup */
  'ai:autosetup': { args: [] };
  /** api.aiInstall */
  'ai:install': { args: [] };
  /** api.aiPull */
  'ai:pull': { args: [model: string] };
  /** api.aiReset */
  'ai:reset': { args: [] };
  /** api.kobiSay */
  'kobi:say': { args: [message: string] };
  /** api.kobiTalk */
  'kobi:talk': { args: [] };
  /** @deprecated sem método no preload e sem chamador (§3.7) */
  'app:quit': { args: [] };
  /** @deprecated sem método no preload e sem chamador (§3.7) */
  'onboard:close': { args: [] };
  /** api.kobiMood */
  'kobi:mood': { args: [mood: string] };
  /** api.voicePause */
  'voice:pause': { args: [on: boolean] };
  /** api.openPanel */
  'panel:open': { args: [tab?: string] };
  /** api.openWidgets */
  'widgets:open': { args: [tab?: string] };
  /** api.gcalAdd */
  'gcal:add': { args: [id: string] };
  /** api.voiceHeard */
  'voice:heard': { args: [text: string] };
  /** api.menu */
  menu: { args: [id: string, extra?: unknown] };
  /** api.addShortcutMenu */
  'shortcut:addMenu': { args: [id: string] };
  /** api.promptSize */
  'prompt:size': { args: [height: number] };
  /** api.promptDone */
  'prompt:done': { args: [value: unknown] };
  /** api.openSettings */
  'settings:open': { args: [tab?: string] };
  /** api.titlebar */
  titlebar: { args: [option: unknown] };
  /** api.newsOpen */
  'news:open': { args: [url: string] };
  /** api.openExternal */
  'open:external': { args: [url: string] };
  /** api.musicCmd */
  'music:cmd': { args: [cmd: MusicCmd] };
  /** api.musicQueue */
  'music:queue': { args: [] };
  /** api.skipTo */
  'music:skipTo': { args: [index: number] };
  /** api.closeQueue */
  'queue:close': { args: [] };
  /** api.openTasks */
  'tasks:open': { args: [view?: string] };
  /** api.closeAlarm */
  'alarm:close': { args: [] };
  /** api.showWelcome */
  'welcome:show': { args: [] };
  /** api.closeWelcome */
  'welcome:close': { args: [] };
  /** api.openNotif */
  'notifs:open': { args: [notification: unknown] };
  /** api.notifSettings */
  'notifs:settings': { args: [] };
  /** api.openData */
  openData: { args: [] };
  /** api.quit */
  quit: { args: [] };
  // ---- 4.9.21 (T18.1)
  /** api.immOpen (4.9.21) */
  'imm:open': { args: [] };
  /** api.immClose (4.9.21) */
  'imm:close': { args: [] };
  /** api.immState (4.9.21): estado do entalho repassado ao modo imersivo */
  'imm:state': { args: [value: unknown] };
  /** api.shelfDrag (4.9.21): arrasto nativo dos itens da gaveta */
  'shelf:drag': { args: [names: string[]] };
  /** api.waWebShow (4.9.21) */
  'waweb:show': { args: [] };
  /** api.compatSet (4.9.21): liga/desliga o modo de compatibilidade e reinicia; o preload envia `!!on` */
  'compat:set': { args: [on: boolean] };
  /** sem método no `window.api`: vem da janela do gravador (contrato `RECORDER_CHANNELS`) */
  'rec:stopped': { args: [result: unknown] };
  /** sem método no `window.api`: vem da janela de escolher a área (contrato `RECORDER_CHANNELS`) */
  'recsel:done': { args: [area: unknown] };
  // ---- 4.9.22 (T19.1)
  /** api.seqPos (4.9.22): qual parte da rotina está tocando (gera só as próximas 2 falas) */
  'seq:pos': { args: [index: number] };
  /** api.seqApps (4.9.22): a fala final começou: os apps da rotina já abrem */
  'seq:apps': { args: [] };
  /** api.seqDone (4.9.22): fim da apresentação: devolve o volume da música */
  'seq:done': { args: [] };
  // ---- 4.9.25 (T20.2)
  /** api.seqCancel (4.9.23): a rotina foi interrompida: a música não sobe e os apps não abrem */
  'seq:cancel': { args: [] };
  /** api.voiceLog (4.9.25): estado da escuta para o suporte (sem texto falado, D20.6) */
  'voice:log': { args: [text: string] };
}

export interface PushMap {
  /** api.onState */
  state: State;
  /** api.onCmd */
  cmd: string;
  /** api.onTab */
  tab: string;
  /** api.onNotifs */
  notifs: NotifsPayload;
  /** api.onAutoSetup */
  autosetup: string;
  /** api.onAI */
  ai: OllamaStatus;
  /** api.onChat */
  chat: ChatMsg[];
  /** api.onTts */
  tts: TtsStatus;
  /** api.onUpd */
  upd: UpdaterStatus;
  /** api.onHeard */
  heard: string;
  /** api.onMusic */
  music: MusicNow;
  /** api.onMods */
  mods: { down: boolean };
  /** api.onNotch */
  notch: NotchMessage;
  /** api.onPhoneAudio */
  phoneAudio: Uint8Array;
  // ---- 4.9.21 (T18.1)
  /** api.onImm: estado do entalho para o modo imersivo */
  imm: unknown;
  /** api.onAgentProg: progresso da IA do PC */
  'agents:prog': unknown;
  /** api.onMcp: estado das conexões MCP */
  mcp: unknown;
  /** api.onWaWeb: estado do WhatsApp Web */
  waweb: unknown;
  // ---- 4.9.22 (T19.1)
  /** api.onPremium: pedaços da fala premium (`{ id, type: 'chunk'|'end'|'error', … }`) */
  'premium:ev': unknown;
  /** api.onVoz: saldo e liberação da voz J.A.R.V.I.S. */
  voz: unknown;
}

/**
 * Janelas do gravador de tela (4.9.21: `src/recorder.html` e `src/recsel.html`). No original elas usam
 * `nodeIntegration` sem isolamento e gravam o arquivo direto do renderer; no Kobi-ts têm preload próprio
 * (`preload/recorder.ts`, T18.13) só com estes canais, e o vídeo vai em pedaços para o main (`rec:chunk`, novo).
 * Todos só valem durante a gravação/escolha e só da própria janela.
 */
export const RECORDER_CHANNELS = {
  /** main → janela do gravador */
  push: ['rec:go', 'rec:pause', 'rec:mute', 'rec:stop'],
  /** janela do gravador → main */
  send: ['rec:started', 'rec:chunk', 'rec:stopped', 'recsel:done'],
} as const;

/** `rec:go`: o que a janela do gravador precisa para gravar (recorder.js:134-147, sem o arquivo). */
export interface RecGo {
  sourceId: string;
  w: number;
  h: number;
  sf: number;
  area: { x: number; y: number; width: number; height: number } | null;
  mic: boolean;
  sys: boolean;
  fps: number;
  res: number;
  fmt: 'mp4' | 'webm';
  cam: { shape: string; pos: string; size: string } | null;
}

/** Canal → nome do método em `window.api`. */
export const INVOKE_METHODS = {
  'face:status': 'faceStatus',
  'face:save': 'faceSave',
  'face:clear': 'faceClear',
  'pin:set': 'pinSet',
  'face:on': 'faceOn',
  'lock:faces': 'lockFaces',
  'lock:pin': 'lockPin',
  'lock:face-ok': 'lockFaceOk',
  'lock:show': 'lockShow',
  'ai:chat': 'aiChat',
  'ai:status': 'aiStatus',
  'ai:keys': 'aiKeys',
  'ai:setKey': 'aiSetKey',
  'ai:models': 'aiModels',
  'ai:test': 'aiTest',
  'ai:cloud': 'aiCloud',
  'tts:status': 'ttsStatus',
  'tts:synth': 'ttsSynth',
  'upd:status': 'updStatus',
  'upd:check': 'updCheck',
  'clips:get': 'getClips',
  'clips:copy': 'copyClip',
  'music:devices': 'musicDevices',
  'stt:cloud': 'sttCloud',
  'stt:which': 'sttWhich',
  'stt:fix': 'sttFix',
  'stt:vocab': 'sttVocab',
  'vol:get': 'volGet',
  'notif:apps': 'notifApps',
  'wa:reply': 'waReply',
  'mac:say': 'macSay',
  'vol:set': 'volSet',
  'vol:music': 'musicVol',
  'learn:pick': 'learnPick',
  'learn:open': 'learnOpen',
  'music:transfer': 'musicTransfer',
  xp: 'xp',
  'chat:get': 'getChat',
  'routine:run': 'runRoutine',
  'routine:save': 'saveRoutines',
  'voice:port': 'voicePort',
  sysinfo: 'sysinfo',
  'phone:info': 'phoneInfo',
  'phone:firewall': 'phoneFirewall',
  'phone:fwcheck': 'phoneFwCheck',
  'phone:toggle': 'phoneToggle',
  'gcal:sync': 'gcalSync',
  'integr:test': 'integrTest',
  'mail:connect': 'mailConnect',
  'mail:disconnect': 'mailDisconnect',
  'mail:status': 'mailStatus',
  'state:get': 'getState',
  info: 'info',
  action: 'action',
  open: 'open',
  fileIcon: 'fileIcon',
  sys: 'sys',
  'shortcut:addFiles': 'addFiles',
  'shortcut:addUrl': 'addUrl',
  'photo:pick': 'pickPhoto',
  prompt: 'prompt',
  'prompt:spec': 'promptSpec',
  'notch:cmd': 'notchCmd',
  'news:get': 'newsGet',
  'pick:folder': 'pickFolder',
  'hotkey:set': 'setHotkey',
  'music:get': 'getMusic',
  'music:queueData': 'queueData',
  'spotify:status': 'spotifyStatus',
  'spotify:connect': 'spotifyConnect',
  'spotify:disconnect': 'spotifyDisconnect',
  'notifs:get': 'getNotifs',
  'agents:detect': 'agentsDetect',
  'agents:chat': 'agentChat',
  'agents:reset': 'agentReset',
  'agents:open': 'agentOpen',
  'agents:act': 'agentAct',
  'agents:stop': 'agentStop',
  'mcp:status': 'mcpStatus',
  'mcp:sync': 'mcpSync',
  'mcp:test': 'mcpTest',
  'mcp:catalog': 'mcpCatalog',
  'mcp:folder': 'mcpFolder',
  'shelf:list': 'shelfList',
  'shelf:add': 'shelfAdd',
  'shelf:addBytes': 'shelfAddBytes',
  'shelf:addUrl': 'shelfAddUrl',
  'shelf:addText': 'shelfAddText',
  'shelf:remove': 'shelfRemove',
  'shelf:open': 'shelfOpen',
  'shelf:yt': 'shelfYt',
  'shelf:ytCancel': 'shelfYtCancel',
  'shelf:igLogout': 'shelfIgLogout',
  'rec:can': 'recCan',
  'rec:start': 'recStart',
  'rec:stop': 'recStop',
  'rec:cancel': 'recCancel',
  'rec:pause': 'recPause',
  'rec:mute': 'recMute',
  'rec:state': 'recState',
  'rec:list': 'recList',
  'rec:open': 'recOpen',
  'waweb:status': 'waWebStatus',
  'waweb:on': 'waWebOn',
  'mac:voices': 'macVoices',
  'compat:get': 'compatGet',
  'premium:speak': 'premiumSpeak',
  'premium:stop': 'premiumStop',
  'premium:ready': 'premiumReady',
  'premium:hasKey': 'premiumHasKey',
  'voz:conta': 'vozConta',
  'voz:comprar': 'vozComprar',
  'voz:limparCache': 'vozLimparCache',
  'wa:transcribe': 'waTranscribe',
  'shelf:igLogin': 'shelfIgLogin',
  'panel:capture': 'panelCapture',
} as const satisfies Record<keyof InvokeMap, string>;

/** `null`: canal órfão, sem método no preload. */
export const SEND_METHODS = {
  'tts:install': 'ttsInstall',
  'upd:install': 'updInstall',
  'stt:warm': 'sttWarm',
  'ai:cancel': 'aiCancel',
  'notif:open': 'notifOpen',
  'mac:sayStop': 'macSayStop',
  'hold:mouse': 'holdMouse',
  duck: 'duck',
  'onboard:done': 'onboardDone',
  'ai:autosetup': 'aiAutoSetup',
  'ai:install': 'aiInstall',
  'ai:pull': 'aiPull',
  'ai:reset': 'aiReset',
  'kobi:say': 'kobiSay',
  'kobi:talk': 'kobiTalk',
  'app:quit': null,
  'onboard:close': null,
  'kobi:mood': 'kobiMood',
  'voice:pause': 'voicePause',
  'panel:open': 'openPanel',
  'widgets:open': 'openWidgets',
  'gcal:add': 'gcalAdd',
  'voice:heard': 'voiceHeard',
  menu: 'menu',
  'shortcut:addMenu': 'addShortcutMenu',
  'prompt:size': 'promptSize',
  'prompt:done': 'promptDone',
  'settings:open': 'openSettings',
  titlebar: 'titlebar',
  'news:open': 'newsOpen',
  'open:external': 'openExternal',
  'music:cmd': 'musicCmd',
  'music:queue': 'musicQueue',
  'music:skipTo': 'skipTo',
  'queue:close': 'closeQueue',
  'tasks:open': 'openTasks',
  'alarm:close': 'closeAlarm',
  'welcome:show': 'showWelcome',
  'welcome:close': 'closeWelcome',
  'notifs:open': 'openNotif',
  'notifs:settings': 'notifSettings',
  openData: 'openData',
  quit: 'quit',
  'imm:open': 'immOpen',
  'imm:close': 'immClose',
  'imm:state': 'immState',
  'shelf:drag': 'shelfDrag',
  'waweb:show': 'waWebShow',
  'compat:set': 'compatSet',
  'rec:stopped': null,
  'recsel:done': null,
  'seq:pos': 'seqPos',
  'seq:apps': 'seqApps',
  'seq:done': 'seqDone',
  'seq:cancel': 'seqCancel',
  'voice:log': 'voiceLog',
} as const satisfies Record<keyof SendMap, string | null>;

export const PUSH_METHODS = {
  state: 'onState',
  cmd: 'onCmd',
  tab: 'onTab',
  notifs: 'onNotifs',
  autosetup: 'onAutoSetup',
  ai: 'onAI',
  chat: 'onChat',
  tts: 'onTts',
  upd: 'onUpd',
  heard: 'onHeard',
  music: 'onMusic',
  mods: 'onMods',
  notch: 'onNotch',
  phoneAudio: 'onPhoneAudio',
  imm: 'onImm',
  'agents:prog': 'onAgentProg',
  mcp: 'onMcp',
  waweb: 'onWaWeb',
  'premium:ev': 'onPremium',
  voz: 'onVoz',
} as const satisfies Record<keyof PushMap, string>;

type InvokeApi = {
  [C in keyof InvokeMap as (typeof INVOKE_METHODS)[C]]: (
    ...args: InvokeMap[C]['args']
  ) => Promise<InvokeMap[C]['ret']>;
};

type SendApi = {
  [
    C in keyof SendMap as (typeof SEND_METHODS)[C] extends string ? (typeof SEND_METHODS)[C] : never
  ]: (...args: SendMap[C]['args']) => void;
};

type PushApi = {
  [C in keyof PushMap as (typeof PUSH_METHODS)[C]]: (cb: (payload: PushMap[C]) => void) => void;
};

/** `window.api`: o que o preload expõe (inclui os dois membros sem canal, `pathForFile` e `isMac`). */
export type Api = Omit<InvokeApi, 'action' | 'notchCmd'> &
  SendApi &
  PushApi & {
    action: <K extends ActionType>(
      type: K,
      payload?: import('./types/actions').ActionMap[K],
    ) => Promise<void>;
    notchCmd: <K extends NotchCmd>(
      cmd: K,
      param?: import('./types/notch').NotchCmdMap[K][0],
    ) => Promise<import('./types/notch').NotchCmdMap[K][1] | null>;
    pathForFile: (file: File) => string;
    isMac: boolean;
  };

/**
 * Aridade de cada método de `window.api` no preload original (invoke e send): ele repassa exatamente
 * esses argumentos ao canal, descartando os extras e preenchendo com `undefined` os que faltam.
 */
export const API_ARITY = {
  'state:get': 0,
  info: 0,
  action: 2,
  open: 2,
  fileIcon: 1,
  sys: 0,
  menu: 2,
  'shortcut:addMenu': 1,
  'shortcut:addFiles': 2,
  'shortcut:addUrl': 3,
  'photo:pick': 1,
  prompt: 1,
  'prompt:spec': 0,
  'prompt:size': 1,
  'prompt:done': 1,
  'settings:open': 1,
  titlebar: 1,
  'notifs:get': 0,
  'notifs:open': 1,
  'notifs:settings': 0,
  'ai:chat': 3,
  'ai:status': 0,
  'ai:install': 0,
  'ai:autosetup': 0,
  'ai:pull': 1,
  'ai:reset': 0,
  'chat:get': 0,
  'routine:run': 1,
  'routine:save': 1,
  'voice:port': 0,
  'ai:keys': 0,
  'ai:setKey': 2,
  'ai:models': 1,
  'ai:cloud': 0,
  'tts:status': 0,
  'tts:install': 1,
  'tts:synth': 3,
  'upd:status': 0,
  'upd:check': 0,
  'upd:install': 0,
  'clips:get': 0,
  'clips:copy': 1,
  'music:devices': 0,
  'music:transfer': 1,
  xp: 0,
  'onboard:done': 0,
  'kobi:talk': 0,
  'kobi:say': 1,
  'kobi:mood': 1,
  'panel:open': 1,
  'widgets:open': 1,
  sysinfo: 0,
  'phone:info': 0,
  'phone:toggle': 1,
  'gcal:sync': 0,
  'integr:test': 2,
  'mail:connect': 1,
  'mail:disconnect': 0,
  'mail:status': 0,
  'gcal:add': 1,
  'voice:heard': 1,
  'open:external': 1,
  'news:get': 0,
  'news:open': 1,
  'pick:folder': 0,
  'hotkey:set': 1,
  'music:get': 0,
  'music:cmd': 1,
  'vol:get': 0,
  'notif:apps': 0,
  'notif:open': 1,
  'wa:reply': 3,
  'mac:say': 3,
  'mac:sayStop': 0,
  'stt:cloud': 2,
  'stt:which': 0,
  'stt:warm': 0,
  'stt:fix': 3,
  'stt:vocab': 1,
  'ai:test': 3,
  'voice:pause': 1,
  'vol:set': 1,
  'vol:music': 1,
  'ai:cancel': 0,
  'music:queue': 0,
  'music:queueData': 0,
  'music:skipTo': 1,
  'queue:close': 0,
  'spotify:status': 0,
  'spotify:connect': 1,
  'spotify:disconnect': 0,
  'notch:cmd': 2,
  'phone:firewall': 0,
  'phone:fwcheck': 0,
  duck: 1,
  'hold:mouse': 0,
  'face:status': 0,
  'face:save': 1,
  'face:clear': 0,
  'face:on': 1,
  'pin:set': 1,
  'lock:show': 1,
  'lock:faces': 0,
  'lock:pin': 1,
  'lock:face-ok': 0,
  'learn:pick': 1,
  'learn:open': 1,
  'tasks:open': 1,
  'alarm:close': 0,
  'welcome:show': 0,
  'welcome:close': 0,
  openData: 0,
  quit: 0,
  // 4.9.21 (preload.js:64-206)
  'agents:detect': 1,
  'agents:chat': 2,
  'agents:reset': 1,
  'agents:open': 2,
  'agents:act': 1,
  'agents:stop': 0,
  'imm:open': 0,
  'imm:close': 0,
  'imm:state': 1,
  'mcp:status': 0,
  'mcp:sync': 0,
  'mcp:test': 1,
  'mcp:catalog': 0,
  'mcp:folder': 0,
  'waweb:status': 0,
  'waweb:on': 1,
  'waweb:show': 0,
  'mac:voices': 0,
  'shelf:list': 0,
  'shelf:add': 1,
  'shelf:addBytes': 2,
  'shelf:addUrl': 1,
  'shelf:addText': 1,
  'shelf:remove': 1,
  'shelf:open': 1,
  'shelf:drag': 1,
  'shelf:yt': 2,
  'shelf:ytCancel': 0,
  'shelf:igLogout': 0,
  'rec:can': 0,
  'rec:start': 1,
  'rec:stop': 0,
  'rec:cancel': 0,
  'rec:pause': 1,
  'rec:mute': 1,
  'rec:state': 0,
  'rec:list': 0,
  'rec:open': 2,
  'compat:get': 0,
  'compat:set': 1,
  // 4.9.22 (preload.js:51-84)
  'premium:speak': 4,
  'premium:stop': 1,
  'premium:ready': 1,
  'premium:hasKey': 0,
  'voz:conta': 0,
  'voz:comprar': 1,
  'voz:limparCache': 0,
  'wa:transcribe': 1,
  'shelf:igLogin': 0,
  'seq:pos': 1,
  'seq:apps': 0,
  'seq:done': 0,
  'seq:cancel': 0,
  'voice:log': 1,
  'panel:capture': 1,
} as const satisfies Record<
  | keyof InvokeMap
  | Exclude<keyof SendMap, 'app:quit' | 'onboard:close' | 'rec:stopped' | 'recsel:done'>,
  number
>;

/**
 * Os métodos que reempacotam os argumentos antes de enviar (preload.js: `open`, `menu`, `duck`, `learnPick`;
 * 4.9.21: `waWebOn`, `recOpen`, `compatSet`).
 */
export const ARG_ADAPTERS: Partial<Record<string, (...a: unknown[]) => unknown[]>> = {
  open: (id, sid) => [{ id, sid }],
  menu: (id, extra) => [id, extra || null],
  duck: (on) => [!!on],
  'learn:pick': (folder) => [!!folder],
  'waweb:on': (on) => [!!on],
  'rec:open': (name, folder) => [name, !!folder],
  'compat:set': (on) => [!!on],
};

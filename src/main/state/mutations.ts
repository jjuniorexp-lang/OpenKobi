/**
 * Mutações do estado que o original faz fora do `apply()` (AUDITORIA §7.3), como funções explícitas.
 * Cada uma reproduz a mutação e **exatamente** a persistência do ponto de origem: algumas gravam na
 * hora (`writeNow`), outras com debounce (`save`), outras transmitem (`broadcast`) e várias não
 * gravam nada (dependem de uma ação posterior), como no original.
 */
import type { ChatMsg, Contact, Routine, State } from '../../shared/types/state';
import { defaultWidgets, type Rect } from './layout';
import { addXp as addXpTo } from './reducers/xp';
import type { Effect } from './effects';

/** O que as mutações precisam do store (implementado por `Store`). */
export interface MutationTarget {
  readonly state: State;
  save(): void;
  writeNow(): void;
  broadcast(): void;
  uid: () => string;
  runEffects(effects: Effect[]): void;
  updateTray(): void;
  workArea(): Rect;
}

/** main.js:1424: mensagem do usuário entra no chat sem gravar. */
export function appendChat(t: MutationTarget, msg: ChatMsg): void {
  t.state.chat.push(msg);
}

/** main.js:1427-1435: resposta do Kobi, corta em 150 e grava (sem broadcast). */
export function appendChatReply(t: MutationTarget, msg: ChatMsg): void {
  t.state.chat.push(msg);
  t.state.chat = t.state.chat.slice(-150);
  t.save();
}

/** main.js:2960 (`ai:reset`). */
export function clearChat(t: MutationTarget): void {
  t.state.chat = [];
  t.save();
}

/** main.js:2473 (`addXp`): não grava; quem chama grava depois. Subir de nível avisa no entalho. */
export function addXp(t: MutationTarget, n: number, why?: string): void {
  const effects: Effect[] = [];
  addXpTo(t.state, n, why, effects);
  t.runEffects(effects);
}

/** main.js:2599 (`ctx.setEvents`, agenda do Google). */
export function setEvents(t: MutationTarget, list: State['events']): void {
  t.state.events = list as NonNullable<State['events']>;
  t.save();
  t.broadcast();
}

/** main.js:2751 (`stt:vocab` "clear") e 3421 (`learnFrom`): troca o objeto `voice` inteiro e grava. */
export function setVocab(t: MutationTarget, vocab: Record<string, unknown>): void {
  t.state.settings.voice = { ...t.state.settings.voice, vocab };
  t.save();
}

/** main.js:2971 (`routine:save`): só aceita array; corta em 40. */
export function setRoutines(t: MutationTarget, list: unknown): void {
  if (Array.isArray(list)) {
    t.state.routines = list.slice(0, 40) as Routine[];
    t.save();
    t.broadcast();
  }
}

/** main.js:3512-3518 (`musicRemember`): conta o artista e mantém os 80 mais ouvidos. */
export function bumpMusicHist(t: MutationTarget, artist: string): void {
  const H = { ...(t.state.settings.musicHist || {}) };
  H[artist] = (H[artist] || 0) + 1;
  const top = Object.entries(H)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 80);
  t.state.settings.musicHist = Object.fromEntries(top);
  t.save();
}

/** main.js:3762 (fim de um timer de foco): sem gravar (o tick grava depois). */
export function setFocusUntil(t: MutationTarget, v: number): void {
  t.state.settings.focusUntil = v;
}

/**
 * main.js:4666-4672 (`waReply`): atualiza o telefone do contato achado ou cria um novo com id
 * `Date.now().toString(36)` (diferente do `uid()` das ações), grava e transmite.
 */
export function upsertContactPhone(
  t: MutationTarget,
  found: Contact | undefined,
  name: string,
  tel: string,
): Contact {
  const L = t.state.contacts || [];
  let c = found;
  if (c) c.phone = tel;
  else {
    c = { id: Date.now().toString(36), name, phone: tel };
    t.state.contacts = [...L, c];
  }
  t.save();
  t.broadcast();
  return c;
}

/** main.js:5073 (`hotkey:set`). */
export function setFrontKey(t: MutationTarget, acc: string): void {
  t.state.settings.frontKey = acc || '';
  t.save();
  t.broadcast();
  t.updateTray();
}

/** main.js:5178: cache do Chromium limpo uma vez (sem gravar). */
export function markCacheCleaned(t: MutationTarget): void {
  t.state.settings.cacheLimpo358 = true;
}

/** main.js:5207-5214: completa o estado no boot (sem gravar). */
export function bootFill(
  t: MutationTarget,
  opts: { isMac: boolean; defaultName: () => string },
): void {
  const s = t.state;
  if (opts.isMac && s.settings.voice && s.settings.voice.engine === 'windows')
    s.settings.voice.engine = 'offline';
  if (!s.settings.userName) s.settings.userName = opts.defaultName();
  if (!s.widgets) s.widgets = defaultWidgets(t.workArea(), s.settings.scale, t.uid);
  if (!s.events) s.events = [];
}

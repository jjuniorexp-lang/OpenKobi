/**
 * Rotinas e o "falar com o Kobi" (main.js:1421-1451): `kobiChat` grava o pedido no chat, avisa o entalho que
 * está pensando, pergunta à IA, grava a resposta (o chat guarda as últimas 150), manda a resposta ao entalho
 * e o chat atualizado ao painel. `runRoutine` (os 7 tipos de passo) mora em `tools/routines.ts`.
 */
import type { ChatMsg } from '../../../shared/types/state';
import type { NotchMessage } from '../../../shared/types/notch';

export { runRoutine } from './tools/routines';

export interface KobiChatDeps {
  chat: (text: string) => Promise<{
    text: string;
    mood?: string;
    actions?: unknown[];
    simple?: boolean;
    sources?: unknown[];
    list?: unknown[];
    card?: unknown;
    img?: string;
    imgFrom?: string;
    say?: unknown;
  }>;
  /** 4.9.22: a apresentação do J.A.R.V.I.S pronta (uma vez só): vira partes tocadas pelo entalho. */
  takeSeq?: () => { text: string }[] | null;
  /** 4.9.22: gera as falas e abaixa a música antes de a apresentação começar (`seqPrepare`). */
  seqPrepare?: (seq: never) => Promise<void>;
  /** `store.appendChat` / `store.appendChatReply` (esta corta em 150 e grava). */
  appendChat: (m: ChatMsg) => void;
  appendChatReply: (m: ChatMsg) => void;
  notch: (m: NotchMessage) => void;
  /** `toPanel("chat", state.chat)`. */
  pushChat: () => void;
  /** 4.9.21 (`main.js:1564,1567-1642`): aprende fatos em segundo plano após responder. */
  memLearn?: (text: string) => Promise<void>;
  later?: (fn: () => void, ms: number) => unknown;
}

export function createKobiChat(d: KobiChatDeps) {
  const schedule = d.later ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
  return async function kobiChat(text0: unknown, from?: string, rid?: unknown) {
    const text = String(text0 || '').trim();
    if (!text) return { text: '' };
    d.appendChat({ role: 'user', text, at: Date.now(), from: from || 'pc' } as ChatMsg);
    d.notch({ thinking: true } as NotchMessage);
    const r = await d.chat(text);
    // rotina "Bom dia, J.A.R.V.I.S": vira uma apresentação em partes (fala + cartão deslizando), tocada pelo entalho
    const seq = d.takeSeq ? d.takeSeq() : null;
    if (seq && seq.length) {
      r.text = seq.map((x) => x.text).join(' ');
      await d.seqPrepare?.(seq as never);
    }
    d.appendChatReply({
      role: 'kobi',
      text: r.text,
      mood: r.mood,
      at: Date.now(),
      actions: r.actions,
    } as ChatMsg);
    d.notch({
      reply: {
        text: r.text,
        mood: r.mood,
        from: from || 'pc',
        actions: r.actions || [],
        simple: !!r.simple,
        rid: rid || 0,
        sources: r.sources || [],
        img: r.img || '',
        imgFrom: r.imgFrom || '',
        list: r.list || [],
        card: r.card || null,
        ...(r.say ? { say: r.say } : {}),
        seq: seq && seq.length ? seq : null,
      },
    } as NotchMessage);
    d.pushChat();
    if (d.memLearn) schedule(() => void d.memLearn?.(text).catch(() => {}), 1500);
    return r;
  };
}

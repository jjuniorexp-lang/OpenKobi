/** Aba Conversar: histórico e envio de mensagens por texto. */
import { api } from '../../../shared/api-client';
import { esc } from '../../../shared/ui/esc';
import { KVoice } from '../../../shared/voice/engine';
import { P, kobi, name, render } from '../ctx';
import { brainTag } from './brain';

const ACT_NAMES: Record<string, string> = {
  musica: '🎵 música',
  volume: '🔊 volume',
  criar_tarefa: '✅ tarefa',
  criar_lembrete: '⏰ lembrete',
  criar_timer: '⏱ timer',
  listar: '📋 listar',
  concluir_tarefa: '✅ concluir',
  habito: '💧 hábito',
  abrir: '🚀 abrir',
  status_pc: '🖥️ PC',
  controle_pc: '🖥️ PC',
  organizar_area_de_trabalho: '🧹 organizar',
  pesquisar_web: '🌐 pesquisa',
  fazer_no_pc: '✨ Claude Code',
  rotina: '⚡ rotina',
  resumo_do_dia: '📋 resumo',
};

export function vChat(): string {
  const msgs = P.CHAT.slice(-60)
    .map((m) =>
      m.role === 'user'
        ? `<div class="mg u"><div class="bb">${m.from === 'phone' ? '📱 ' : ''}${esc(m.text)}</div></div>`
        : `<div class="mg k">${kobi(34, m.mood || 'happy', 'c')}<div><div class="bb">${esc(m.text)}</div>${m.actions && m.actions.length ? `<div class="acts">${m.actions.map((a) => ACT_NAMES[String(a)] || String(a)).join(' · ')}</div>` : ''}</div></div>`,
    )
    .join('');
  return `<div style="display:flex;align-items:center;gap:12px"><h1 style="flex:1">Conversar</h1><button class="btn sm" data-act="reset">🧹 Limpar conversa</button></div>
    <div class="lead">Converse por texto aqui ou por voz no entalho. ${brainTag()}</div>
    <div class="chatbox"><div class="msgs" id="msgs">${msgs || `<div style="margin:auto;text-align:center;color:var(--fg2)">${kobi(110, 'happy', 'e')}<p style="margin-top:12px">Diga oi para o ${esc(name())}!</p></div>`}${P.chatBusy ? `<div class="mg k">${kobi(34, 'think', 'b')}<div class="bb">…</div></div>` : ''}</div>
    <div class="composer"><button class="cbtn" data-act="talk" title="Falar">🎙️</button><input id="cin" data-key="cin" placeholder="Escreva para o ${esc(name())}…" autocomplete="off"><button class="cbtn pri" data-act="csend">➤</button></div></div>`;
}

export async function sendChat(text: string): Promise<void> {
  text = String(text || '').trim();
  if (!text) return;
  P.CHAT.push({ role: 'user', text });
  P.chatBusy = true;
  if (P.tab !== 'chat') P.tab = 'chat';
  render(true);
  const r = await api.aiChat(text, 'panel');
  P.chatBusy = false;
  P.CHAT = await api.getChat();
  render(true);
  if (P.S.settings.voice.tts && P.S.settings.voice.ttsAlways)
    void KVoice.speak(r.text, { ...P.S.settings.voice });
}

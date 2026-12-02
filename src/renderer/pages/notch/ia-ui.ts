/** IAs do PC no entalho (4.9.21, notch.js:80-102, 897-1044, 3735-3979): rostinho, voz, chips e balões. */
import { esc } from '../../shared/ui/esc';
import type { AgentAction, AgentInfo, AgentLive, AgentMsg, AgentState } from './types';

export const IC_IA =
  '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l1.9 5.6L19.5 9.5l-5.6 1.9L12 17l-1.9-5.6L4.5 9.5l5.6-1.9zM19 14l.9 2.6 2.6.9-2.6.9L19 21l-.9-2.6-2.6-.9 2.6-.9z"/></svg>';

export const IA_ON_RE =
  /^(?:(?:ei|hey|oi),?\s+\S+,?\s+)?(?:quero\s+)?(?:usa|usar|use|ativa|ativar|liga|ligar|chama|chamar|fala com|falar com|conecta|conectar|entra no|entrar no|abre|abrir|abra|pede pro|pede para o|pe[cç]a (?:pro|para o))(?:\s+(?:o|a|no|na|com o|com a))?\s+(claude(?:\s*code)?|cl[aá]udio(?:\s*code)?|cl[ao]ude?(?:\s*code)?|cloud\s*code|codex|c[oó]dex|gemini|jemini|gemine)\b/i;

export const IA_OFF_RE =
  /^(?:sair|sai|chega|tchau|desliga|desativa|desativar|volta|voltar)(?:\s+(?:do|da|o|a|pro|para o|pra)?\s*(?:claude(?:\s*code)?|codex|gemini|kobi|\S+))?[.!]*$/i;

export function iaIdOf(w: string): string {
  return /^c[oó]dex/i.test(w) ? 'codex' : /^(gemini|jemini|gemine)/i.test(w) ? 'gemini' : 'claude';
}

/** Símbolo animado da IA ativa no lugar do rostinho do Kobi. */
export function iaFace(id: string, size: number, m?: string): string {
  const anim =
    m === 'think'
      ? 'animation:iaspin 2.4s linear infinite'
      : m === 'talk'
        ? 'animation:iapulse .7s ease-in-out infinite alternate'
        : '';
  let g: string;
  if (id === 'claude')
    g = Array.from(
      { length: 12 },
      (_, i) =>
        `<rect x="46" y="${i % 2 ? 14 : 8}" width="8" height="${i % 2 ? 34 : 40}" rx="4" fill="#D97757" transform="rotate(${i * 30} 50 50)"/>`,
    ).join('');
  else if (id === 'gemini')
    g =
      '<defs><linearGradient id="iag" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4E8CF7"/><stop offset="1" stop-color="#B36CF0"/></linearGradient></defs><path d="M50 6C53 32 68 47 94 50C68 53 53 68 50 94C47 68 32 53 6 50C32 47 47 32 50 6Z" fill="url(#iag)"/>';
  else
    g =
      '<circle cx="50" cy="50" r="44" fill="#fff"/><path d="M30 36l16 14-16 14" stroke="#111" stroke-width="8" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="M52 66h20" stroke="#111" stroke-width="8" stroke-linecap="round"/>';
  return `<svg viewBox="0 0 100 100" width="${size}" height="${size}" style="display:block;transform-origin:50% 50%;${anim}">${g}</svg>`;
}

export const iaMd = (t: string): string =>
  esc(t)
    .replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>')
    .replace(/`([^`\n]+)`/g, '<code style="background:#ffffff14;padding:0 4px;border-radius:4px">$1</code>')
    .replace(/^#{1,4} (.+)$/gm, '<b>$1</b>');

export function iaSpoken(t: string): string {
  let s = String(t)
    .replace(/\*\*|`|#+\s/g, '')
    .replace(/(^|\s)#[\wÀ-ÿ]+/g, '')
    .replace(/\p{Extended_Pictographic}|️|‍/gu, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{2,}/g, '\n')
    .trim();
  if (s.length > 320)
    s = s.slice(0, 300).replace(/\s\S*$/, '') + '… O resto está na aba Inteligência Artificial.';
  return s;
}

export const IA_ACT: Record<string, [string, string]> = {
  email: ['✉️', 'Enviar e-mail'],
  lembrete: ['⏰', 'Criar lembrete'],
  tarefa: ['✅', 'Criar tarefa'],
  abrir: ['🌐', 'Abrir site'],
};

export function iaBarHTML(IA: AgentState, kname: string): string {
  if (!IA.voice) return '';
  const n = ((IA.list || []).find((x) => x.id === IA.voice) || { name: 'IA' }).name || 'IA';
  return `<div style="display:flex;align-items:center;gap:8px;margin:0 0 8px;padding:6px 8px 6px 10px;border-radius:12px;background:rgba(217,119,87,.14);border:1px solid rgba(217,119,87,.45)">${iaFace(IA.voice, 18)}<div style="flex:1;min-width:0;font-size:12.5px;line-height:1.3"><b>${esc(n)} ativo</b><span style="opacity:.7"> · o que você escrever vai para ele. Para falar comigo, comece com "${esc(kname)},"</span></div><button class="btn sm" data-act="iaoff" style="background:#fff;color:#111;font-weight:700">Desativar</button></div>`;
}

export function chatChipsHTML(IA: AgentState, kname: string): string {
  const L = (IA.list || []).filter((a) => a.found);
  const cur = IA.voice || 'kobi';
  const c = (id: string, name: string, color: string, ic: string) =>
    `<button class="chip" data-chatai="${esc(id)}" style="display:inline-flex;align-items:center;gap:6px;white-space:nowrap;margin:0;padding:5px 11px;${cur === id ? `background:${color}2e;box-shadow:inset 0 0 0 1px ${color};font-weight:800` : ''}">${ic}${esc(name)}</button>`;
  const busca = `<button class="chip" data-act="iareload" title="Procurar Claude Code, Codex e Gemini instalados no PC" style="display:inline-flex;align-items:center;gap:5px;white-space:nowrap;margin:0;padding:5px 10px">${IA.list === null || IA.loading ? '⏳ Procurando…' : L.length ? '🔍' : '🔍 Buscar IAs no PC'}</button>`;
  return `<div style="display:flex;gap:6px;align-items:center;margin:0 6px 0 4px;flex:0 1 auto;min-width:0;overflow-x:auto;padding:2px">${c('kobi', kname, '#9BF35A', '<span style="width:8px;height:8px;border-radius:50%;background:#9BF35A"></span>')}${L.map((a) => c(a.id, a.name, '#9BF35A', iaFace(a.id, 14))).join('')}${busca}</div>`;
}

export function iaExtrasHTML(m: AgentMsg, mi: number): string {
  if (m.role === 'user' || m.err) return '';
  const bs =
    'display:inline-flex;align-items:center;gap:6px;padding:6px 11px;border-radius:12px;font-size:12px;font-weight:700;background:rgba(255,255,255,.09)';
  const files = m.files || [];
  const web = files.filter((f) => f.web);
  let h = '';
  if (files.length) {
    const first = files[0];
    h += `<div style="display:flex;flex-wrap:wrap;gap:6px;margin:2px 0 4px">${(web.length ? web : files)
      .slice(0, 3)
      .map(
        (f) =>
          `<button style="${bs};background:#9BF35A;color:#0b0c10" data-iaopen="${esc(f.path)}">${f.web ? '🌐 Abrir' : '📄 Abrir'} ${esc(f.name.length > 28 ? '…' + f.name.slice(-26) : f.name)}</button>`,
      )
      .join('')}${first ? `<button style="${bs}" data-iafolder="${esc(first.path)}">📁 Abrir pasta</button>` : ''}</div>`;
  }
  (m.actions || []).forEach((a: AgentAction, ai: number) => {
    const [ic, lbl] = IA_ACT[a.tipo] || ['⚙️', 'Fazer'];
    const det =
      a.tipo === 'email'
        ? `Para ${a.para || '?'} · ${a.assunto || ''}`
        : a.tipo === 'lembrete'
          ? `${a.texto || ''} · em ${a.minutos || 30} min`
          : a.tipo === 'abrir'
            ? a.url || ''
            : a.texto || '';
    const done = a.done
      ? `<span style="font-size:12px;color:${a.ok ? '#9BF35A' : '#FF8A80'}">${esc(a.done)}</span>`
      : `<button style="${bs};background:#9BF35A;color:#0b0c10" data-iaact="${mi}|${ai}">${ic} ${lbl}</button>`;
    h += `<div style="display:flex;align-items:center;gap:8px;margin:2px 0 4px;padding:8px 10px;border-radius:12px;border:1px solid rgba(155,243,90,.3);background:rgba(155,243,90,.06)"><div style="flex:1;min-width:0;font-size:12px;line-height:1.35"><b>${ic} ${lbl}</b><br><span style="opacity:.7">${esc(det).slice(0, 120)}</span></div>${done}</div>`;
  });
  return h;
}

export function iaLiveHTML(L: AgentLive | null | undefined): string {
  if (!L) return '<div class="m k dots"><i></i><i></i><i></i></div>';
  const st = L.steps.slice(-5);
  const bs =
    'display:inline-flex;align-items:center;gap:6px;padding:6px 11px;border-radius:12px;font-size:12px;font-weight:700;background:#9BF35A;color:#0b0c10';
  const web = L.files.filter((f) => f.web);
  return `<div class="m k" style="width:100%;box-sizing:border-box"><div style="font-size:11px;opacity:.6;margin-bottom:4px">Fazendo agora · ${Math.floor((Date.now() - L.at) / 1000)}s</div>
    ${st.map((s, i) => `<div style="display:flex;gap:7px;align-items:center;font-size:12.5px;line-height:1.6;${i < st.length - 1 ? 'opacity:.55' : 'font-weight:700'}"><span>${i < st.length - 1 ? '✓' : esc(s[0])}</span><span>${esc(s[1])}${i === st.length - 1 ? '<span class="dots" style="display:inline-flex;margin-left:4px"><i></i><i></i><i></i></span>' : ''}</span></div>`).join('')}
    ${L.say ? `<div style="margin-top:6px;font-size:12.5px;opacity:.9">${iaMd(L.say.length > 260 ? L.say.slice(0, 250) + '…' : L.say)}</div>` : ''}
    ${
      web.length
        ? `<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:7px">${web
            .slice(0, 2)
            .map(
              (f) =>
                `<button style="${bs}" data-iaopen="${esc(f.path)}">🌐 Ver prévia ${esc(f.name.length > 24 ? '…' + f.name.slice(-22) : f.name)}</button>`,
            )
            .join('')}</div>`
        : ''
    }</div>`;
}

export function vIaHTML(
  IA: AgentState,
  inChat: boolean,
  iaIntroSeen: boolean,
  kname: string,
  icSend: string,
): string {
  const L: AgentInfo[] = IA.list || [];
  const cur = L.find((a) => a.id === IA.sel);
  const msgs = IA.msgs[IA.sel] || [];
  const chips = L.map(
    (a) =>
      `<button class="chip${a.id === IA.sel ? ' on' : ''}" data-ia="${esc(a.id)}" style="${a.found ? '' : 'opacity:.4'};${a.id === IA.sel ? `background:${esc(a.color)}33;outline:1px solid ${esc(a.color)}` : ''}" title="${a.found ? (a.logged ? 'Instalado' : 'Instalado (talvez precise fazer login)') : 'Não instalado neste PC'}"><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${a.found ? esc(a.color) : '#666'};margin-right:6px"></span>${esc(a.name)}</button>`,
  ).join('');
  const none = IA.list && IA.list.length && !L.some((a) => a.found);
  if (!iaIntroSeen && !inChat)
    return `<div class="chathead"><span style="font-size:22px">✨</span><div class="ct"><b>Inteligência Artificial</b><small>Novidade da atualização</small></div></div>
    <div class="convo" style="gap:10px;line-height:1.5;font-size:13px">
      <div style="font-size:15px;font-weight:800">Use as IAs que você já tem, direto no ${esc(kname)} ✨</div>
      <div>Se você já tem assinatura do <b>Claude Code</b>, do <b>Codex</b> (ChatGPT) ou do <b>Gemini</b> e eles estão instalados no seu PC, o ${esc(kname)} <b>se conecta sozinho</b> com eles. Você conversa por aqui, usando a sua própria conta, sem pagar nada a mais.</div>
      <div>🌐 Peça um site, uma página ou um documento: ele cria na pasta <b>Documentos › OpenKobi › Projetos</b> e aparece o botão <b>Abrir</b>.</div>
      <div>✉️ Ele também pode preparar e-mails, lembretes e tarefas. <b>Nada é feito sem você confirmar</b> (tocando no botão ou dizendo “sim”).</div>
      <div>🎙️ Por voz: diga <b>“Ei, ${esc(kname)}, usa o Claude Code”</b> e fale normalmente com ele. Para voltar, diga <b>“sair”</b>.</div>
      <div style="opacity:.7">${
        L.some((a) => a.found)
          ? 'Encontrei no seu PC: <b>' + L.filter((a) => a.found).map((a) => esc(a.name)).join(', ') + '</b>.'
          : IA.list && IA.list.length
            ? 'Ainda não achei nenhuma dessas IAs no seu PC. Instale uma e faça login nela uma vez.'
            : IA.checked && !IA.loading
              ? 'Não achei Claude Code, Codex nem Gemini CLI no seu PC. Instale um deles, faça login uma vez e toque em 🔍 de novo.'
              : 'Procurando IAs no seu PC…'
      }</div>
      <button class="btn pri" data-act="iaintro" style="align-self:flex-start;margin-top:4px">Entendi, vamos lá →</button>
    </div>`;
  const body =
    !IA.list || !IA.list.length
      ? IA.checked && !IA.loading
        ? '<div class="hint">Não achei Claude Code, Codex nem Gemini CLI no seu PC. Instale um deles, faça login uma vez e toque em 🔍 Buscar IAs no PC.</div>'
        : '<div class="hint">Procurando IAs no seu PC…</div>'
      : none
        ? `<div class="hint" style="line-height:1.5">Não achei nenhuma IA de programação neste PC.<br>${L.some((a) => a.desk) ? 'Você tem o <b>app do Claude</b>, mas eu converso com o <b>Claude Code</b> (a versão de terminal, com a mesma conta). Instale ele em claude.com/claude-code, faça login uma vez e toque em 🔄.<br>' : ''}Instale o <b>Claude Code</b>, o <b>Codex</b> ou o <b>Gemini CLI</b> e faça login neles uma vez. Usar o Gemini ou o ChatGPT pelo navegador não conta. Depois toque em 🔄.</div>`
        : !cur || !cur.found
          ? `<div class="hint">O ${esc(cur ? cur.name : '')} não está instalado neste PC. Escolha outra IA acima.</div>`
          : msgs.length
            ? msgs
                .map(
                  (m, mi) =>
                    `<div class="m ${m.role === 'user' ? 'u' : 'k'}"${m.err ? ' style="color:#FF8A80"' : ''}>${m.role === 'user' ? esc(m.text) : iaMd(m.text)}</div>${iaExtrasHTML(m, mi)}`,
                )
                .join('') + (IA.busy ? `<div id="ialive">${iaLiveHTML(IA.live)}</div>` : '')
            : `<div class="hint">Converse com o <b>${esc(cur.name)}</b> usando a sua própria conta${cur.logged ? '' : ' (se pedir login, abra o terminal e digite <b>' + esc(cur.id) + '</b> uma vez)'}. 💬</div>`;
  const head = inChat
    ? `<div class="chathead">${iaFace(IA.sel, 26)}<div class="ct"><b>${esc((cur || { name: 'IA' }).name || 'IA')}</b><small>${IA.busy ? 'trabalhando…' : 'pela sua conta'}</small></div>${chatChipsHTML(IA, kname)}<button class="btn sm" data-act="iaclear">Limpar</button><button class="btn sm" data-act="iaoff" title="Voltar para o ${esc(kname)}">Desativar</button></div>`
    : `${iaBarHTML(IA, kname)}<div class="chathead"><span style="font-size:22px">✨</span><div class="ct"><b>Inteligência Artificial</b><small>${IA.busy ? esc((cur || { name: '' }).name || '') + ' pensando…' : 'As IAs instaladas no seu PC'}</small></div><button class="btn sm" data-act="iareload" title="Procurar de novo">🔄</button><button class="btn sm" data-act="iaclear">Limpar</button></div>
    <div class="chips" style="margin:2px 0 6px">${chips}</div>`;
  return `${head}
    <div class="convo chatbox" id="iaconvo">${body}</div>
    <div class="ask chatask"><input id="iaask" data-key="iaask" placeholder="${cur && cur.found ? 'Mensagem para o ' + esc(cur.name) : 'Escolha uma IA'}" autocomplete="off"${cur && cur.found ? '' : ' disabled'}>
      ${IA.busy ? `<button class="rbtn" data-act="iastop" title="Cancelar o que ele está fazendo" style="background:#FF6B6B;color:#fff;width:auto;padding:0 12px;font-weight:800;font-size:12px">■ Cancelar</button>` : `<button class="rbtn send" data-act="iasend" title="Enviar">${icSend}</button>`}</div>`;
}

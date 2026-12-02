/** Abas Ajustes (geral) e Atalhos de teclado. */
import { nameCtl } from './voice-print';
import { esc } from '../../../shared/ui/esc';
import { P, get, hubTab, name, sw } from '../ctx';

function keyBtn(path: string): string {
  const v = get(path) as string | undefined;
  const mouseLabel = v ? ({ Mouse4: '🖱️ Botão lateral (voltar)', Mouse5: '🖱️ Botão lateral (avançar)' } as Record<string, string>)[v] : '';
  return `<button class="btn sm${P.capturing === path ? ' pri' : ''}" data-cap="${path}">${P.capturing === path ? 'Pressione as teclas ou um botão lateral do mouse…' : esc(mouseLabel || (v || 'Desativado').replace(/\+/g, ' + '))}</button>${v ? `<button class="btn sm" data-capoff="${path}" title="Desativar">✕</button>` : ''}`;
}

export function vKeys(): string {
  return `<h1>Atalhos</h1><div class="lead">Clique no botão e aperte a combinação (ou uma tecla só, ex.: F8).</div>
  <div class="group">
    <div class="row"><div class="lbl"><b>🎙️ Falar com o ${esc(name())}</b><span>Aperta e fala, sem tirar a mão do teclado</span></div>${keyBtn('talkKey')}</div>
    <div class="row"><div class="lbl"><b>✋ Jeito de falar</b><span>${(P.S.settings.talkMode || 'press') === 'hold' ? 'Segure o atalho (ou o 🎙️) enquanto fala. Quando soltar, ele responde.' : 'Aperte uma vez e fale. Ele percebe sozinho quando você terminou.'}</span></div><div class="seg">${[
      ['press', 'Apertar e falar'],
      ['hold', 'Segurar para falar'],
    ]
      .map(
        ([k, l]) =>
          `<button class="${(P.S.settings.talkMode || 'press') === k ? 'on' : ''}" data-set="talkMode" data-v="${k}">${l}</button>`,
      )
      .join('')}</div></div>
    <div class="row"><div class="lbl"><b>💬 Abrir o ${esc(name())}</b><span>Abre o painel do entalho com o cursor na caixa de texto</span></div>${keyBtn('openKey')}</div>
    <div class="row"><div class="lbl"><b>🪟 Trazer widgets para frente</b></div>${keyBtn('frontKey')}</div>
    <div class="row"><div class="lbl"><b>Tecla de flutuar/redimensionar widgets</b><span>Segure e clique (flutua), arraste (tamanho livre) ou use a rodinha</span></div><div class="seg">${['Alt', 'Ctrl', 'Shift'].map((k) => `<button class="${(P.S.settings.modKey || 'Alt') === k ? 'on' : ''}" data-set="modKey" data-v="${k}">${k}</button>`).join('')}</div></div>
  </div>`;
}

export function vMore(): string {
  const s = P.S.settings;
  const f = s.faceLock || {};
  const UPD = P.UPD;
  const keyTxt = s.talkKey
    ? 'Falar: ' + esc(s.talkKey.replace(/\+/g, ' + '))
    : 'Teclas para falar e abrir o ' + esc(name());
  const updTxt =
    UPD && UPD.available && UPD.latest
      ? `Versão ${esc(UPD.latest.version)} disponível`
      : UPD
        ? `Versão ${esc(UPD.current)} · novidades de cada versão`
        : 'Versão nova e novidades';
  return `<h1>Ajustes</h1><div class="lead">Atalhos, celular, proteção, atualizações e as opções gerais do ${esc(name())}.</div>
  <div class="hubs" style="grid-template-columns:repeat(2,minmax(0,1fr))">
    ${hubTab('keys', keyTxt)}
    ${hubTab('phone', s.phone && s.phone.enabled ? 'Ligado · fale com o ' + esc(name()) + ' pelo celular' : 'Use o celular como controle e microfone')}
    ${hubTab('secure', f.on ? 'Ligada · destrava o PC com o seu rosto' : 'Destravar o PC com o seu rosto')}
    ${hubTab('upd', updTxt, UPD && UPD.available ? 'NOVA' : '')}
  </div>
  <h2>Geral</h2><div class="group">
    <div class="row"><div class="lbl"><b>Nome do assistente</b><span>Você chama ele assim ("Ei, ${esc(name())}"). Trocou o nome? Grave o chamado novo em Voz → Gravar meu chamado.</span></div>${nameCtl('nameInp2')}</div>
    <div class="row"><div class="lbl"><b>Seu nome</b><span>O ${esc(name())} chama você assim</span></div><input class="inp" data-setchange="userName" value="${esc(s.userName || '')}" style="width:170px"></div>
    <div class="row"><div class="lbl"><b>Iniciar com o Windows</b></div>${sw('launchAtStartup', s.launchAtStartup)}</div>
    <div class="row"><div class="lbl"><b>Boas-vindas ao ligar o PC</b><span>Bom dia, previsão do tempo, lembretes, tarefas, agenda e o calendário do mês</span></div>${sw('welcome', s.welcome)}<button class="btn sm" data-act="welcome">Ver</button></div>
    <div class="row"><div class="lbl"><b>Mostrar widgets na área de trabalho</b><span>Desligado: o ${esc(name())} abre só com o entalho no topo. Adicionar um widget liga sozinho.</span></div>${sw('showWidgets', !!s.showWidgets)}</div>
    <div class="row"><div class="lbl"><b>Widgets presos à área de trabalho</b><span>Nunca passam na frente dos apps</span></div>${sw('pinDesktop', s.pinDesktop !== false)}</div>
    <div class="row"><div class="lbl"><b>Mostrar a janela do Claude Code</b><span>Desligado: ele trabalha escondido e o ${esc(name())} avisa quando terminar</span></div>${sw('claudeVisible', !!s.claudeVisible)}</div>
    <div class="row"><div class="lbl"><b>Pasta onde o Claude Code trabalha</b><span>${esc(s.claudeDir || 'Pasta do usuário (padrão)')}</span></div><button class="btn sm" data-act="claudedir">Escolher</button></div>
    <div class="row"><div class="lbl"><b>Pasta de dados</b></div><button class="btn sm" data-act="data">Abrir</button></div>
    <div class="row"><div class="lbl"><b>📸 Captura automática de telas</b><span>Salva prints completos com scroll de todas as abas (em Imagens → OpenKobi-Prints)</span></div><div style="display:flex;gap:8px"><button class="btn sm" data-act="captureall">Tema atual</button><button class="btn sm pri" data-act="capturethemes">Todos os 4 temas</button></div></div>
    <div class="row"><div class="lbl"><b>Sair do ${esc(name())}</b><span>Fecha tudo. Fechar esta janela não fecha o ${esc(name())}.</span></div><button class="btn sm red" data-act="quit">Sair</button></div>
  </div>
  <p class="muted" style="margin:18px 4px 0;font-size:12px">${esc(name())} · feito para você 💚</p>`;
}

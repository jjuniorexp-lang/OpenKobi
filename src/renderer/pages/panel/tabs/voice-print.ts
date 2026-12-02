/**
 * "Gravar meu chamado" (4.9.23, panel.js:6360-6509): grava o SOM da pessoa chamando (6 vezes, até 20) e o assistente
 * passa a atender quando ouvir esse som. A assinatura é dado biométrico: o main a guarda cifrada (D20.3) e o botão
 * "Apagar" a remove.
 */
import { api } from '../../../shared/api-client';
import { esc } from '../../../shared/ui/esc';
import { KVoice } from '../../../shared/voice/engine';
import {
  makeTemplate,
  pack,
  threshold,
  unpack,
  type Template,
} from '../../../shared/voice/voicematch';
import { P, name, render, setS, toast } from '../ctx';

interface Rec {
  running: boolean;
  N: number;
  models: Template[];
  msg: string;
  phase: 'idle' | 'rec' | 'test' | 'done';
  test: boolean | null;
  open: boolean;
  info: string;
}
const R: Rec = {
  running: false,
  N: 6,
  models: [],
  msg: '',
  phase: 'idle',
  test: null,
  open: false,
  info: '',
};

const saved = (): { models: { ms: number; f: number[][] }[] } | null => {
  const v = P.S.settings.voice.voiceprints;
  return v && typeof v === 'object' ? v : null;
};
const tsleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

export function vpCardHTML(): string {
  const v = P.S.settings.voice;
  const n = saved()?.models.length || 0;
  if (!R.open && !R.running)
    return `<div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap"><div class="lbl" style="flex:1;min-width:220px"><b>🎙️ Gravar meu chamado</b><span>${n ? `✓ Gravado (${n} gravações). Ele atende quando ouve esse som na sua voz.` : `Grave do jeito que você chama (ex.: "Ei, ${esc(name())}"${v.premium ? ' ou "Jarvis"' : ''}) e ele passa a atender quando ouvir esse som na sua voz.`}</span></div>${n && n < 20 ? '<button class="btn sm pri" data-act="vpmore">+ Gravar mais 3</button>' : ''}<button class="btn sm ${n ? '' : 'pri'}" data-act="vpopen">${n ? '↻ Gravar tudo de novo' : '▶ Gravar'}</button>${n ? '<button class="btn sm" data-act="vpclear">Apagar</button>' : ''}</div>`;
  const rec = R.running && R.phase === 'rec',
    test = R.running && R.phase === 'test';
  const head = rec
    ? `Gravação ${Math.min(R.models.length + 1, R.N)} de ${R.N}: fale agora`
    : test
      ? 'Teste: chame de novo, do mesmo jeito'
      : R.phase === 'done'
        ? R.test
          ? 'Pronto! Reconheci você 🎉'
          : 'Gravado. No teste não bateu ainda.'
        : 'Gravar meu chamado';
  const sub = rec
    ? `Fale do jeito que você chama no dia a dia ("Jarvis", "Ei, ${esc(name())}"…). Varie: perto e longe, rápido e devagar.`
    : test
      ? 'Eu comparo o som com as suas gravações.'
      : R.phase === 'done'
        ? (R.test
            ? 'A partir de agora ele atende quando ouvir esse som na sua voz.'
            : 'Já está valendo. Grave mais algumas vezes (quanto mais gravações, melhor ele te reconhece).') +
          (R.info ? ' ' + esc(R.info) : '')
        : `Você grava ${R.N} vezes e eu guardo o som da sua voz chamando.`;
  const dots = Array.from(
    { length: R.N },
    (_, i) =>
      `<i class="${i < R.models.length ? 'ok' : rec && i === R.models.length ? 'now' : ''}"></i>`,
  ).join('');
  return `<div class="vcard tcard${R.running ? ' on' : ''}" style="padding:16px"><div class="tmain" style="width:100%"><div class="lbl"><b style="font-size:15px">${head}</b><span>${sub}</span></div>
    <div class="tdots">${dots}${R.phase === 'test' || R.phase === 'done' ? `<i class="${R.phase === 'done' ? (R.test ? 'ok' : 'bad') : 'now'} t">✓</i>` : ''}</div>
    <div class="tlive">${R.running && !R.msg ? '🎙️ ouvindo…' : esc(R.msg || '')}</div>
    <div style="display:flex;gap:8px;margin-top:10px">${R.running ? '<button class="btn red sm" data-act="vprec">■ Cancelar</button>' : `<button class="btn pri sm" data-act="vprec">${R.phase === 'done' ? '↻ Gravar tudo de novo' : '▶ Começar'}</button>${R.phase === 'done' && R.models.length < 20 ? '<button class="btn sm" data-act="vpmore">+ Gravar mais 3</button>' : ''}<button class="btn sm" data-act="vpclose">Fechar</button>`}</div></div></div>`;
}

/** `true` enquanto grava; lido por função para o TypeScript não presumir que não mudou durante as esperas. */
const running = (): boolean => R.running;

export async function vpRecord(more = false): Promise<void> {
  if (running()) {
    R.running = false;
    R.msg = 'Cancelado.';
    R.phase = 'idle';
    render(true);
    return;
  }
  const old = more ? (saved()?.models.map(unpack) ?? []) : [];
  Object.assign(R, {
    running: true,
    phase: 'rec',
    models: old,
    N: Math.min(20, old.length + (more ? 3 : 6)),
    msg: '',
    test: null,
    open: true,
    info: '',
  });
  api.voicePause(true);
  render(true);
  try {
    let miss = 0;
    while (running() && R.models.length < R.N) {
      KVoice.chime();
      await tsleep(380);
      R.msg = '';
      render(true);
      const clip = await KVoice.recordClip(4000);
      if (!running()) return;
      const t = clip && clip.voiced > 150 ? makeTemplate(clip.x, clip.sr) : null;
      if (!t) {
        miss++;
        R.msg = 'Não ouvi direito. Fale de novo, um pouco mais perto do microfone.';
        if (miss >= 4) {
          R.running = false;
          R.phase = 'idle';
          R.msg = 'Não consegui te ouvir bem. Confira o microfone acima e tente de novo.';
          return;
        }
      } else {
        R.models.push(t);
        miss = 0;
        R.msg = '✓ Gravei.';
      }
      render(true);
      await tsleep(450);
    }
    if (!running()) return;
    const thr = threshold(R.models);
    const keep = (limit: number): unknown =>
      setS('voice.voiceprints', { thr: limit, models: R.models.map(pack), at: Date.now() });
    await keep(thr);
    R.phase = 'test';
    R.msg = '';
    render(true);
    KVoice.chime();
    await tsleep(380);
    const pr = await KVoice.vmProbe(R.models, thr, 7000);
    R.test = !!pr.ok;
    const best = pr.best ?? Infinity;
    // não bateu, mas chegou perto (é você chamando): afina a régua com a fala do teste, longe das outras palavras
    if (!R.test && Number.isFinite(best) && best <= Math.max(thr * 1.6, 5.5) && best <= 7) {
      await keep(Math.min(7.5, best * 1.1));
      R.test = true;
      R.info = 'Afinei a régua com o seu teste.';
    } else
      R.info = Number.isFinite(best)
        ? `Distância no teste: ${best.toFixed(1)} (precisa ficar abaixo de ${thr.toFixed(1)}).`
        : 'No teste eu não ouvi fala.';
    R.phase = 'done';
    R.msg = '';
    if (R.test) toast('Gravei seu chamado! 🎉');
  } finally {
    R.running = false;
    api.voicePause(false);
    render(true);
  }
}

/** 4.9.23: o campo do nome do assistente, em Personalizar e em Configurações. */
export const nameCtl = (id: string): string =>
  `<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><input class="inp" id="${id}" data-setchange="notchName" maxlength="20" value="${esc(name())}" style="width:150px"><button class="btn sm pri" data-act="namesave">Salvar</button><button class="btn sm" data-act="vpgo" title="Gravar o chamado com o nome novo">🎙️ Gravar chamado</button></div>`;

const typedName = (): string =>
  (document.querySelector<HTMLInputElement>('#nameInp, #nameInp2')?.value || '').trim().slice(0, 20);

export async function nameSave(): Promise<void> {
  const v = typedName();
  if (!v) return toast('Digite um nome.');
  await setS('notchName', v);
  render(true);
  toast(`Pronto! Agora chame: "Ei, ${v}". Grave o chamado pra ele te reconhecer melhor.`);
}

/** "Gravar chamado": salva o nome, vai para a aba Voz (`go`) e já começa a gravar. */
export async function nameRecord(go: () => void): Promise<void> {
  const v = typedName();
  if (v && v !== name()) await setS('notchName', v);
  go();
  R.open = true;
  setTimeout(() => {
    document.querySelector('[data-act=vprec]')?.scrollIntoView({ block: 'center' });
    void vpRecord();
  }, 300);
}

/** Os botões do cartão (`vprec`, `vpopen`, `vpmore`, `vpclose`, `vpclear`). */
export async function vpAction(act: string): Promise<void> {
  if (act === 'vprec') void vpRecord();
  else if (act === 'vpopen' || act === 'vpmore') {
    R.open = true;
    void vpRecord(act === 'vpmore');
  } else if (act === 'vpclose') {
    R.open = false;
    R.phase = 'idle';
    render(true);
  } else if (act === 'vpclear') {
    await setS('voice.voiceprints', null);
    R.phase = 'idle';
    render(true);
    toast('Gravações apagadas.');
  }
}

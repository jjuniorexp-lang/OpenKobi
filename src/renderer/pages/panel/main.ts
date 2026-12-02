/** Painel principal do Kobi (conversão de panel.js em módulos por aba). */
import { api } from '../../shared/api-client';
import { applyAppTheme } from '../../shared/app-theme';
import { APP_THEME_LIST, getAppTheme } from '../../../shared/themes';
import { esc } from '../../shared/ui/esc';
import { accelOf } from '../../shared/ui/hotkey-capture';
import { installKobiPage } from '../../shared/kobi-mascot';
import { KVoice } from '../../shared/voice/engine';
import {
  $,
  NAV_FOOT,
  NAVS,
  OPEN,
  P,
  PARENT,
  TAB_COLOR,
  TAB_SUB,
  TABS,
  cl,
  ic,
  kobi,
  localSet,
  name,
  patchOf,
  pl,
  qs,
  setPanelActions,
  setS,
  tabName,
  toast,
  view,
} from './ctx';
import { initSearch, showFlash } from './search';
import {
  aiTest,
  clearKeyErr,
  deleteCloudModel,
  ensureAutoSetupIfNeeded,
  initBrainAutoSetup,
  refreshAI,
  refreshBrain,
  resetTestRes,
  saveKey,
  setChangingKey,
  setPullingModel,
  startAutoSetup,
  vBrain,
} from './tabs/brain';
import { sendChat, vChat } from './tabs/chat';
import {
  avatarHTML,
  avisosNovos,
  escolherFoto,
  loadAvisos,
  markAvisos,
  vAvisos,
  vConta,
  vSuporte,
} from './tabs/conta';
import {
  WIDE,
  cancelWxEdit,
  hsClick,
  initHomeWide,
  startWxEdit,
  vHome,
  wideTick,
  wxSetCity,
} from './tabs/home';
import {
  type IntStatus,
  clearIntStatus,
  clearSl,
  intTest,
  readHooks,
  setSlBusy,
  setSlQr,
  setSlStatus,
  slStartPoll,
  slStopPoll,
  vIntegr,
} from './tabs/integr';
import { getCompat, homeCfg, vLook, vNotch } from './tabs/look';
import { type McpStatusItem, mcpClick, setMcpStatus, toggleMailTile, vMcp } from './tabs/mcp';
import { clearMemSel, setMemQuery, vMem } from './tabs/mem';
import { vKeys, vMore } from './tabs/more';
import { vMusic } from './tabs/music';
import { type WaWebStatus, refreshPhone, setWaWebStatus, vPhone } from './tabs/phone';
import { bfPct, initLearnDrop, learnSave, vFeats, vRoutines } from './tabs/routines';
import {
  cancelEnroll,
  confirmFaceClear,
  enrollStart,
  lockTest,
  savePin,
  vSecure,
} from './tabs/secure';
import { vUpd } from './tabs/upd';
import {
  JPRESETS,
  PCT,
  clearTeachVariants,
  clearVoiceAudioCache,
  closeVozModal,
  initVoice,
  isVozModalOpen,
  loadVoices,
  micTest,
  onTtsStatus,
  onVozEvent,
  openVozModal,
  reloadMacVoices,
  removeTeachVariant,
  setVozAceite,
  teach,
  toggleVcfg,
  triggerMordomo,
  vVoice,
  voiceHear,
  voiceSelect,
  vozComprar,
  vozLoad,
  wakeTest,
} from './tabs/voice';
import { nameRecord, nameSave, vpAction } from './tabs/voice-print';
import { initWidgets, setWidgetsSub, vWidgets } from './tabs/widgets';
import { FMT } from './ctx';
import type { RoutineStep } from '../../../shared/types/state';
import type { AiStatus, CloudModels, Dict, FaceSt, Upd, VozEvent } from './types';

// como o kobi.js original: CSS do mascote e piscada ao carregar a página
installKobiPage();

const VIEWS: Record<string, () => string> = {
  conta: vConta,
  avisos: vAvisos,
  suporte: vSuporte,
  secure: vSecure,
  home: vHome,
  chat: vChat,
  look: vLook,
  kobi: vLook,
  brain: vBrain,
  feats: vFeats,
  voice: vVoice,
  routines: vRoutines,
  widgets: vWidgets,
  notch: vNotch,
  phone: vPhone,
  music: vMusic,
  mem: vMem,
  mcp: vMcp,
  integr: vIntegr,
  keys: vKeys,
  more: vMore,
  upd: vUpd,
};

function acctHTML(ini: string): string {
  const nome = P.S.settings.userName || name();
  return `<button class="acct" data-tab="conta" title="Minha conta · ${esc(nome)}"><span class="avatar" style="overflow:hidden">${avatarHTML(ini, 32)}</span><span class="at"><b><span>${esc(nome)}</span></b><span>Perfil local</span></span></button>`;
}

function renderNav(): void {
  const cur = PARENT[P.tab] || P.tab;
  const nAv = P.AVISOS ? avisosNovos() : 0;
  const upd = !!(P.UPD && P.UPD.available && P.UPD.latest);
  const dot = (k: string) =>
    k === 'avisos' && nAv ? '<i class="dot"></i>' : k === 'more' && upd ? '<i class="dot upd"></i>' : '';
  const tip = (k: string) =>
    k === 'avisos' && nAv
      ? pl(nAv, 'aviso novo', 'avisos novos')
      : k === 'more' && upd
        ? 'Tem versão nova'
        : TAB_SUB[k] || '';
  const item = (k: string) =>
    `<button class="rb${cur === k ? ' on' : ''}" data-tab="${k}" title="${esc(tip(k))}">${dot(k)}${ic((TABS[k] as [string, string])[0])}<span>${(TABS[k] as [string, string])[1]}</span></button>`;
  $('nav').innerHTML = NAVS.map(item).join('');
  $('navFoot').innerHTML = NAV_FOOT.map(item).join('');
  const wake = !!P.S.settings.voice.wake;
  const logo = $('brandKobi');
  logo.innerHTML = kobi(40, 'idle', 'brand') + `<i class="st${wake ? ' on' : ''}"></i>`;
  logo.title = name() + ' · ' + (wake ? `ouvindo "Ei, ${name()}"` : 'pronto');
  const ini = (P.S.settings.userName || name()).trim().charAt(0).toUpperCase() || 'K';
  $('chips').innerHTML =
    (!P.UPD
      ? ''
      : upd && P.UPD.latest
        ? `<button class="tchip new" data-tab="upd" title="Tem versão nova do ${esc(name())}">Atualizar para ${esc(P.UPD.latest.version)}</button>`
        : `<button class="tchip" data-tab="upd" title="Atualizações e novidades">Versão <b>${esc(P.UPD.current)}</b></button>`) +
    (P.XP && P.XP.level != null
      ? `<span class="tchip" title="Complete tarefas, hábitos e focos para o ${esc(name())} subir de nível${(P.XP.next ?? 0) > P.XP.xp ? ' · faltam ' + ((P.XP.next ?? 0) - P.XP.xp) + ' XP' : ''}">Nível ${P.XP.level} · <b>${P.XP.xp} XP</b></span>`
      : '') +
    `<button class="tchip" data-act="captureall" title="Tirar print completo (com scroll) de todas as abas">📸 Prints</button>` +
    `<button class="bell${P.tab === 'avisos' ? ' on' : ''}${nAv ? ' has' : ''}" data-tab="avisos" title="${nAv ? esc(pl(nAv, 'aviso novo', 'avisos novos')) : 'Avisos'}">${ic('bell')}${nAv ? `<i class="bn">${nAv > 9 ? '9+' : nAv}</i>` : ''}</button>` +
    acctHTML(ini);
  applyAppTheme(
    { appTheme: P.S.settings.appTheme, accent: P.S.settings.notchCfg.accent },
    (o) => api.titlebar(o),
  );
}

function decorateHeader(): void {
  if (P.tab === 'home') return;
  const h = qs(view, 'h1');
  if (!h || h.dataset['dec']) return;
  h.dataset['dec'] = '1';
  const wrap = document.createElement('div');
  wrap.className = 'phead';
  wrap.innerHTML = `<span class="pic" style="--c:${TAB_COLOR[P.tab] || '#888'}">${ic((TABS[P.tab] as [string, string])[0])}</span><div class="pht"></div>`;
  h.replaceWith(wrap);
  qs(wrap, '.pht').appendChild(h);
  const lead = qs(view, '.lead');
  if (lead && lead.previousElementSibling === wrap) qs(wrap, '.pht').appendChild(lead);
  else {
    const s = document.createElement('div');
    s.className = 'lead';
    s.textContent = TAB_SUB[P.tab] || '';
    qs(wrap, '.pht').appendChild(s);
  }
  const parent = PARENT[P.tab];
  if (parent) {
    const b = document.createElement('button');
    b.className = 'back';
    b.dataset['tab'] = parent;
    b.innerHTML = ic('back') + esc(tabName(parent));
    view.prepend(b);
  }
}

function render(keepScroll: boolean): void {
  if (!P.S) return;
  renderNav();
  const main = qs(document, '.main');
  const sc = main.scrollTop;
  const ae = document.activeElement as HTMLInputElement | null;
  const keep =
    ae && ae.dataset && ae.dataset['key']
      ? { k: ae.dataset['key'], v: ae.value, a: ae.selectionStart }
      : null;
  view.className = 'v-' + P.tab;
  view.innerHTML = (VIEWS[P.tab] as () => string)();
  decorateHeader();
  if (keepScroll) {
    main.scrollTop = sc;
    view.style.animation = 'none';
  } else {
    main.scrollTop = 0;
    view.style.animation = '';
  }
  if (keep) {
    const el = qs(view, `[data-key="${keep.k}"]`);
    if (el) {
      el.value = keep.v;
      el.focus();
      try {
        el.setSelectionRange(keep.a, keep.a);
      } catch {
        // ignorado como no original
      }
    }
  }
  const m = $('msgs');
  if (m) m.scrollTop = m.scrollHeight;
  showFlash(false);
}

function softRender(): void {
  if (P.interacting) P.pending = true;
  else render(true);
}

function go(t?: string): void {
  if (t === 'look') t = 'kobi';
  if (typeof t === 'string' && t.startsWith('widgets')) {
    const sub = t.split(':')[1];
    if (sub) setWidgetsSub(sub);
    t = 'widgets';
  }
  if (!t || !VIEWS[t]) t = 'home';
  P.tab = t;
  if (t !== 'routines') P.RT = null;
  render(false);
  if (t === 'avisos') {
    if (P.AVISOS) markAvisos();
    void loadAvisos();
  }
  if (t === 'brain') void refreshBrain();
  if (t === 'voice')
    api.ttsStatus().then((x) => {
      P.TTS = x;
      if (P.tab === 'voice') render(true);
    });
  if (t === 'more' || t === 'upd')
    api.updStatus().then((x) => {
      P.UPD = x;
      if (P.tab === 'more' || P.tab === 'upd') render(true);
    });
  if (t === 'home') {
    api.xp().then((x) => {
      P.XP = x;
      if (P.tab === 'home' && WIDE.matches) softRender();
      else renderNav();
    });
    void wideTick();
  }
  if (t === 'brain' || t === 'home' || t === 'chat') void refreshAI();
  if (t === 'phone' && P.S.settings.phone.enabled) void refreshPhone();
  if (t === 'voice') loadVoices();
}

setPanelActions({ render, softRender, renderNav, go });

/* ---------- eventos ---------- */
document.addEventListener(
  'toggle',
  (e) => {
    const d = e.target as HTMLInputElement;
    if (!d || !d.dataset || !d.dataset['sec']) return;
    const k = P.tab + ':' + d.dataset['sec'];
    if ((d as unknown as HTMLDetailsElement).open) OPEN.add(k);
    else OPEN.delete(k);
  },
  true,
);

async function runPanelCapture(allThemes: boolean): Promise<void> {
  toast(allThemes ? 'Capturando todas as abas nos 4 temas…' : 'Capturando prints de todas as abas…');
  try {
    const tabs = Object.keys(TABS).filter((k) => k !== 'look');
    const r = await api.panelCapture({
      tabs,
      themes: allThemes ? APP_THEME_LIST.map((t) => t.id) : undefined,
    });
    toast(
      r && r.ok
        ? `📸 ${r.count || 0} prints completos salvos!`
        : `Falha ao capturar: ${(r && r.error) || 'erro desconhecido'}`,
    );
  } catch (err) {
    toast(`Erro na captura: ${String((err as Error | undefined)?.message || err)}`);
  }
}

for (const el of [qs(document, '.rail'), $('chips')])
  el.addEventListener('click', (e) => {
    const act = cl(e.target, '[data-act]');
    if (act && act.dataset['act'] === 'captureall') {
      void runPanelCapture(false);
      return;
    }
    const b = cl(e.target, '[data-tab]');
    if (b) go(b.dataset['tab']);
  });

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && isVozModalOpen()) closeVozModal();
});

view.addEventListener('click', async (e) => {
  if (isVozModalOpen() && (e.target as HTMLElement | null)?.classList?.contains('vozmodal')) {
    closeVozModal();
    return;
  }
  const b = cl(e.target, 'button');
  if (!b) return;
  const d = b.dataset;
  if (d['tab']) {
    go(d['tab']);
    return;
  }
  if (d['napp']) {
    const cur = (P.S.settings.notchCfg.notifs || {}).apps || [];
    const L = cur.includes(d['napp']) ? cur.filter((x) => x !== d['napp']) : cur.concat(d['napp']);
    await setS('notchCfg.notifs', {
      ...(P.S.settings.notchCfg.notifs || {}),
      apps: L,
    });
    render(true);
    return;
  }
  if (d['memdel']) {
    await api.action('memory.remove', { id: d['memdel'] });
    return;
  }
  if (d['cmddel']) {
    const all = { ...(P.S.settings.cmdCache || {}) };
    Reflect.deleteProperty(all, d['cmddel']);
    await api.action('settings', { cmdCache: null } as never);
    await api.action('settings', { cmdCache: all });
    toast('Esqueci esse pedido');
    return;
  }
  if (d['ldel']) {
    await setS(
      'learned',
      (P.S.settings.learned || []).filter((x) => x.id !== d['ldel']),
    );
    toast('Esqueci esse atalho');
    return;
  }
  if (d['ltest']) {
    const x = (P.S.settings.learned || []).find((y) => y.id === d['ltest']);
    if (x) {
      const ok = await api.learnOpen(x.target);
      toast(ok ? 'Abrindo ' + x.name : 'Não consegui abrir: confira o caminho ou o site');
    }
    return;
  }
  if (d['navfn']) {
    const cur = (P.S.settings.notchCfg.navOff || []).slice();
    const L = cur.includes(d['navfn'])
      ? cur.filter((x) => x !== d['navfn'])
      : cur.concat(d['navfn']);
    await setS('notchCfg.navOff', L);
    render(true);
    return;
  }
  if (d['hcard']) {
    const h = homeCfg();
    let L = h.cards.slice();
    if (L.includes(d['hcard'])) L = L.filter((x?: string) => x !== d['hcard']);
    else {
      if (L.length >= 6) {
        toast('No máximo 6 cartões — desligue um antes');
        return;
      }
      L.push(d['hcard']);
    }
    await setS('notchCfg.home.cards', L);
    render(true);
    return;
  }
  if (d['ask']) {
    void sendChat(d['ask']);
    return;
  }
  if (d['act'] === 'notchcenter') {
    await setS('notchCfg.offsetX', 0);
    await setS('notchCfg.offsetY', 0);
    toast('Entalho no centro, colado no topo');
    return;
  }
  if (d['act'] === 'compat') {
    toast('Reiniciando o ' + name() + '…');
    const next = !getCompat();
    setTimeout(() => api.compatSet(next), 600);
    return;
  }
  if (d['wm']) {
    api.musicCmd(d['wm']);
    setTimeout(wideTick, 700);
    return;
  }
  if (d['act'] === 'wtimer') {
    await api.action('timer.add', { minutes: 5, name: 'Timer' });
    toast('Timer de 5 minutos começou ⏱');
    return;
  }
  if (d['act'] && d['act'].startsWith('hs')) {
    await hsClick(d);
    return;
  }
  if (d['hslink']) {
    if (/^https?:\/\//i.test(d['hslink'])) api.agentAct({ tipo: 'abrir', url: d['hslink'] });
    return;
  }
  if (d['act'] === 'macvreload') {
    reloadMacVoices();
    return;
  }
  if (d['act'] === 'fotoperfil') {
    escolherFoto();
    return;
  }
  if (d['act'] === 'fototira') {
    await setS('avatar', '');
    render(true);
    return;
  }
  if (d['act'] === 'wxedit') {
    startWxEdit();
    return;
  }
  if (d['act'] === 'wxcitynao') {
    cancelWxEdit();
    return;
  }
  if (d['act'] === 'wxcityok') {
    await wxSetCity();
    return;
  }
  if (d['act'] === 'pmemclose') {
    clearMemSel();
    render(true);
    return;
  }
  if (d['act'] === 'wawebtoggle') {
    const on = !P.S.settings.waWeb;
    localSet('waWeb', on);
    const st = (await api.waWebOn(on)) as WaWebStatus;
    setWaWebStatus(st);
    toast(on ? 'Escaneie o QR Code na janela do WhatsApp' : 'WhatsApp no OpenKobi desligado');
    render(true);
    return;
  }
  if (d['act'] === 'wawebshow') {
    api.waWebShow();
    return;
  }
  if (d['looksub']) {
    P.LOOKSUB = d['looksub'];
    go(d['looksub'] === 'entalho' ? 'notch' : 'kobi');
    return;
  }
  if (d['avlink']) {
    if (/^https:\/\//.test(d['avlink'])) api.newsOpen(d['avlink']);
    return;
  }
  if (d['mood']) {
    P.previewMood = d['mood'];
    $('pvKobi').innerHTML = kobi(200, P.previewMood, 'pv' + Math.random().toString(36).slice(2, 5));
    view
      .querySelectorAll<HTMLInputElement>('[data-mood]')
      .forEach((x) => x.classList.toggle('on', x === b));
    api.kobiMood(d['mood']);
    return;
  }
  if (d['apptheme']) {
    const t = getAppTheme(d['apptheme']);
    localSet('appTheme', t.id);
    localSet('theme', t.light ? 'light' : 'dark');
    localSet('notchCfg.accent', t.acc);
    api.action('settings', {
      appTheme: t.id,
      theme: t.light ? 'light' : 'dark',
      notchCfg: { accent: t.acc },
    });
    render(true);
    return;
  }
  if (d['kset']) {
    const [k, v] = d['kset'].split('|');
    await setS('kobi.' + k, v);
    render(true);
    return;
  }
  if (d['body']) {
    const [a = '', c = ''] = d['body'].split('|');
    localSet('kobi.body', a);
    localSet('kobi.body2', c);
    api.action('settings', { kobi: { body: a, body2: c } });
    render(true);
    return;
  }
  if (d['set']) {
    await setS(d['set'], d['v']);
    if (d['set'] === 'voice.stt') P.STTW = undefined;
    render(true);
    return;
  }
  if (d['model']) {
    await setS('ai.model', d['model']);
    toast('Cérebro trocado');
    render(true);
    return;
  }
  if (d['pull']) {
    setPullingModel(d['pull']);
    await setS('ai.model', d['pull']);
    api.aiPull(d['pull']);
    if (P.AI) P.AI.pull = { busy: true, status: 'Começando…', pct: 0 };
    render(true);
    return;
  }
  if (d['cap']) {
    P.capturing = d['cap'];
    render(true);
    return;
  }
  if (d['capoff']) {
    if (d['capoff'] === 'frontKey') await api.setHotkey('');
    else await setS(d['capoff'], '');
    toast('Atalho desativado');
    render(true);
    return;
  }
  if (d['widgets']) {
    api.openWidgets(d['widgets']);
    return;
  }
  if (d['gadd']) {
    api.gcalAdd(d['gadd']);
    return;
  }
  if (d['whtest'] !== undefined) {
    await setS('integr.webhooks', readHooks());
    void intTest('wh' + d['whtest'], 'webhook', Number(d['whtest']));
    return;
  }
  if (d['whdel'] !== undefined) {
    const L = readHooks();
    L.splice(Number(d['whdel']), 1);
    clearIntStatus('wh' + d['whdel']);
    await setS('integr.webhooks', L);
    render(true);
    return;
  }
  if (d['ext']) {
    api.openExternal(d['ext']);
    return;
  }
  if (d['vhear']) {
    voiceHear(d['vhear']);
    return;
  }
  if (d['vcfg'] !== undefined) {
    toggleVcfg(d['vcfg']);
    return;
  }
  if (d['vozbuy']) {
    void vozComprar(d['vozbuy']);
    return;
  }
  if (d['jpre']) {
    const entry = JPRESETS.find((x) => x[0] === d['jpre']);
    if (entry) {
      const [, , p] = entry;
      await setS('voice.jSarc', p[0]);
      await setS('voice.jHumor', p[1]);
      await setS('voice.jInten', p[2]);
      toast('Jeito do J.A.R.V.I.S ajustado');
    }
    render(true);
    return;
  }
  if (d['vstyle']) {
    const [id = '', s = ''] = d['vstyle'].split('|');
    await setS('voice.style', s);
    render(true);
    void KVoice.speak(`Oi! Eu sou o ${name()}. Esta é a minha voz.`, {
      ...P.S.settings.voice,
      premium: false,
      neural: id,
    });
    return;
  }
  if (d['vsel']) {
    await voiceSelect(d['vsel']);
    return;
  }
  if (d['neural'] !== undefined) {
    await setS('voice.neural', d['neural']);
    if (d['neural']) {
      await setS('voice.tts', true);
      void KVoice.speak(`Oi! Agora eu falo assim. Gostou da minha voz nova?`, {
        ...P.S.settings.voice,
      });
    }
    render(true);
    return;
  }
  if (d['ttsget']) {
    api.ttsInstall(d['ttsget']);
    if (P.TTS) P.TTS.job = { busy: true, status: 'Começando…', pct: 0, error: '' };
    render(true);
    return;
  }
  if (d['snrm']) {
    await api.action('snippet.remove', { id: d['snrm'] });
    return;
  }
  if (d['ntrm']) {
    await api.action('note.remove', { id: d['ntrm'] });
    return;
  }
  if (d['rtrun']) {
    const t = String(await api.runRoutine(d['rtrun']));
    toast(t.slice(0, 80));
    return;
  }
  if (d['rtdel'] !== undefined) {
    if (P.RT) P.RT.splice(Number(d['rtdel']), 1);
    render(true);
    return;
  }
  if (d['stadd'] !== undefined) {
    const r = P.RT && P.RT[Number(d['stadd'])];
    if (r) r.steps.push({ t: 'open', target: '' });
    render(true);
    return;
  }
  if (d['stpick']) {
    const [ri, si, kind] = d['stpick'].split('|');
    const p = await api.learnPick(kind === 'folder');
    const r = P.RT && ri !== undefined ? P.RT[Number(ri)] : undefined;
    const st = r && si !== undefined ? r.steps[Number(si)] : undefined;
    if (p && st) {
      (st as { target?: string }).target = p;
      render(true);
      toast('Escolhido: ' + (p.split(/[\\/]/).pop() || p) + ' (lembre de Salvar)');
    }
    return;
  }
  if (d['strm']) {
    const [ri, si] = d['strm'].split('|').map(Number);
    const r = P.RT && ri !== undefined ? P.RT[ri] : undefined;
    if (r && si !== undefined) r.steps.splice(si, 1);
    render(true);
    return;
  }
  if (d['mcp']) {
    await mcpClick(d);
    return;
  }
  switch (d['act']) {
    case 'talk':
      api.kobiTalk();
      toast(`Pode falar! O ${name()} está ouvindo no topo da tela.`);
      break;
    case 'csend': {
      const i = $('cin');
      const t = i.value;
      i.value = '';
      void sendChat(t);
      break;
    }
    case 'reset':
      api.aiReset();
      P.CHAT = [];
      render(true);
      break;
    case 'autosetup':
      startAutoSetup();
      render(true);
      break;
    case 'install':
      api.aiInstall();
      if (P.AI) P.AI.install = { busy: true, status: 'Começando…', pct: 0 };
      render(true);
      break;
    case 'teach':
      void teach();
      break;
    case 'vprec':
    case 'vpopen':
    case 'vpmore':
    case 'vpclose':
    case 'vpclear':
      await vpAction(String(d['act']));
      break;
    case 'igsair':
      await api.shelfIgLogout();
      toast('Saiu do Instagram');
      break;
    case 'jvlock':
      go('voice');
      openVozModal(); // já carrega a conta
      toast('O entalho J.A.R.V.I.S. vem junto com a voz do J.A.R.V.I.S.');
      break;
    case 'namesave':
      await nameSave();
      break;
    case 'vpgo':
      await nameRecord(() => go('voice'));
      break;
    case 'mordomo':
      triggerMordomo();
      break;
    case 'unteach':
      await clearTeachVariants();
      break;
    case 'unvar':
      await removeTeachVariant(Number(d['i']));
      break;
    case 'mictest':
      void micTest();
      break;
    case 'waketest':
      void wakeTest();
      break;
    case 'vocabclear':
      await api.sttVocab('clear');
      localSet('voice.vocab', {});
      toast('Vocabulário apagado');
      render(true);
      break;
    case 'speaktest':
      void KVoice.speak(`Oi! Eu sou o ${name()}. Como posso te ajudar hoje?`, {
        ...P.S.settings.voice,
      });
      break;
    case 'captureall':
    case 'capturethemes':
      await runPanelCapture(d['act'] === 'capturethemes');
      break;
    case 'rtadd':
      if (!P.RT) P.RT = [];
      P.RT.push({
        id: 'r' + Date.now().toString(36),
        name: 'Nova rotina',
        phrase: 'nova rotina',
        steps: [{ t: 'say', text: 'Rotina iniciada!' }],
      });
      render(true);
      break;
    case 'rtsave':
      if (P.RT) await api.saveRoutines(P.RT);
      toast('Rotinas salvas ✅');
      break;
    case 'vozrefresh':
      vozLoad();
      render(true);
      break;
    case 'vozver':
      openVozModal();
      break;
    case 'vozfechar':
      closeVozModal();
      break;
    case 'vozclearcache':
      await clearVoiceAudioCache();
      break;
    case 'mailon': {
      const u = $('muser').value.trim();
      const p = $('mpass').value;
      toast('Conectando no e-mail…');
      const r = (await api.mailConnect({ user: u, pass: p })) as {
        ok?: boolean;
        unseen?: number;
        error?: string;
      };
      toast(r.ok ? `✅ E-mail conectado · ${r.unseen || 0} não lido(s)` : r.error || null);
      render(true);
      break;
    }
    case 'mailoff':
      await api.mailDisconnect();
      toast('E-mail desconectado');
      render(true);
      break;
    case 'mailtile':
      if (toggleMailTile())
        setTimeout(() => {
          const h = document.getElementById('mailsec');
          if (h) h.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 60);
      break;
    case 'whadd': {
      const L = readHooks();
      L.push({ name: '', url: '' });
      await setS('integr.webhooks', L);
      render(true);
      break;
    }
    case 'whsave': {
      const L = readHooks().filter((h) => h.name || h.url);
      await setS('integr.webhooks', L);
      toast('Webhooks salvos ✅');
      render(true);
      break;
    }
    case 'tdsave': {
      const tok = $('tdtok').value.trim();
      if (tok) await setS('integr.todoist', { token: tok });
      void intTest('todoist', 'todoist');
      break;
    }
    case 'tdoff':
      await setS('integr.todoist', { token: '' });
      clearIntStatus('todoist');
      render(true);
      break;
    case 'hasave': {
      let u = $('haurl').value.trim();
      if (u && !/^https?:\/\//i.test(u)) u = 'http://' + u;
      const tok = $('hatok').value.trim();
      await setS('integr.ha', tok ? { url: u, token: tok } : { url: u });
      void intTest('ha', 'ha');
      break;
    }
    case 'slqr': {
      const c = $('slcode') ? $('slcode').value : '';
      setSlBusy();
      render(true);
      const r = (await api.integrTest('slqr', c.trim())) as IntStatus | null;
      if (r && r.ok && typeof r.qr === 'string' && /^data:image\//i.test(r.qr)) {
        setSlQr(r.qr);
        slStartPoll();
      } else if (r) {
        setSlStatus(r);
      }
      render(true);
      break;
    }
    case 'slcancel':
      clearSl();
      render(true);
      break;
    case 'slsync':
      void intTest('sl', 'sltest');
      break;
    case 'sltog': {
      setSlBusy();
      render(true);
      const r = (await api.integrTest('sltoggle', d['id'])) as IntStatus;
      setSlStatus(r);
      render(true);
      break;
    }
    case 'slmain': {
      const s = (P.S.settings.integr || {}).smartlife || {};
      await setS('integr.smartlife', { ...s, main: d['id'] });
      toast('Luz principal escolhida 💡');
      render(true);
      break;
    }
    case 'sloff':
      slStopPoll();
      await setS('integr.smartlife', {});
      clearSl();
      render(true);
      break;
    case 'haoff':
      await setS('integr.ha', { url: '', token: '' });
      clearIntStatus('ha');
      render(true);
      break;
    case 'tgsave': {
      const t = $('tgtok').value.trim();
      if (t) await setS('integr.telegram', { token: t, chatId: '' });
      void intTest('telegram', 'telegram');
      break;
    }
    case 'tgoff':
      await setS('integr.telegram', { token: '', chatId: '' });
      clearIntStatus('telegram');
      render(true);
      break;
    case 'gsync': {
      const u = $('gics').value.trim();
      if (u) await setS('gcal.ics', u);
      toast('Sincronizando…');
      const r = (await api.gcalSync()) as {
        ok?: boolean;
        count?: number;
        calendars?: number;
        failed?: number;
        error?: string;
      };
      toast(
        r.ok
          ? `✅ ${r.count} evento(s)${(r.calendars || 0) > 1 ? ` de ${r.calendars} agendas` : ''}${r.failed ? ` · ${r.failed} link(s) não abriram` : ''}`
          : r.error || null,
      );
      render(true);
      break;
    }
    case 'tasksapp':
      api.openTasks();
      break;
    case 'savekey':
      void saveKey(d['p']);
      break;
    case 'changekey':
      setChangingKey(d['p'] || P.S.settings.ai.provider);
      render(true);
      setTimeout(() => {
        const i = $('apikey-' + (d['p'] || P.S.settings.ai.provider));
        if (i) i.focus();
      }, 30);
      break;
    case 'brainmode': {
      const v = d['v'];
      const a = P.S.settings.ai;
      if (v === 'auto') {
        await setS('ai.autoFree', true);
        const best = ['groq', 'gemini'].find((x) => P.KEYS[x]) || 'groq';
        if (!['groq', 'gemini'].includes(a.provider) || !P.KEYS[a.provider]) {
          await setS('ai.provider', best);
          if (P.KEYS[best]) {
            P.CMODELS[best] = P.CMODELS[best] || ((await api.aiModels(best)) as CloudModels);
            const L = P.CMODELS[best];
            if (L && L.ok && L.models && L.models.length) {
              const chosen =
                L.models
                  .filter((x) => /gpt-oss-120b|flash/.test(x.id))
                  .sort((a, b) => b.id.localeCompare(a.id, undefined, { numeric: true }))[0] ||
                L.models[0];
              if (chosen) await setS('ai.cloudModel', chosen.id);
            }
          }
        }
      } else if (v === 'pick') {
        await setS('ai.autoFree', false);
        if ((a.provider || 'ollama') === 'ollama')
          await setS(
            'ai.provider',
            ['claude', 'openai', 'groq', 'gemini'].find((x) => P.KEYS[x]) || 'groq',
          );
      } else {
        await setS('ai.autoFree', false);
        await setS('ai.provider', 'ollama');
        ensureAutoSetupIfNeeded();
      }
      resetTestRes();
      render(true);
      break;
    }
    case 'cancelkey':
      setChangingKey(false);
      clearKeyErr();
      render(true);
      break;
    case 'aitest':
      void aiTest();
      break;
    case 'homereset':
      await setS('notchCfg.home', {
        greet: true,
        convo: true,
        player: true,
        cards: ['water', 'tasks', 'alert', 'timers'],
      });
      render(true);
      break;
    case 'fwallow':
      toast('Confirme no aviso do Windows…');
      await api.phoneFirewall();
      P.FW = await api.phoneFwCheck();
      toast(
        P.FW
          ? 'Pronto! O celular pode conectar 📱'
          : 'Não foi liberado (o aviso do Windows foi cancelado?)',
      );
      render(true);
      break;
    case 'lsave':
      await learnSave();
      break;
    case 'fenroll':
      void enrollStart();
      break;
    case 'fcancel':
      cancelEnroll();
      break;
    case 'pinsave':
      await savePin();
      break;
    case 'locktest':
      await lockTest();
      break;
    case 'faceclear':
      await confirmFaceClear();
      break;
    case 'lpick':
    case 'lfolder': {
      const p = await api.learnPick(d['act'] === 'lfolder');
      if (p) {
        const t = $('ltarget');
        const n = $('lname');
        if (t) t.value = p;
        if (n && !n.value)
          n.value = (p.split(/[\\/]/).pop() || '').replace(/\.(lnk|url|exe)$/i, '');
      }
      break;
    }
    case 'memadd': {
      const i = $('memnew');
      const t = i && i.value.trim();
      if (!t) {
        toast('Escreva o que guardar');
        return;
      }
      await api.action('memory.add', { text: t });
      i.value = '';
      toast('Guardado na memória 💭');
      break;
    }
    case 'memclear':
      if (confirm('Apagar todas as memórias do OpenKobi?')) await api.action('memory.clear');
      break;
    case 'delkey': {
      const p = d['p'] || P.S.settings.ai.provider;
      await api.aiSetKey(p, '');
      P.KEYS = await api.aiKeys();
      P.STTW = undefined;
      deleteCloudModel(p);
      toast('Chave removida');
      render(true);
      break;
    }
    case 'loadmodels': {
      const p = P.S.settings.ai.provider;
      P.CMODELS[p] = (await api.aiModels(p)) as CloudModels;
      render(true);
      break;
    }
    case 'snadd': {
      const n = $('snn').value.trim();
      const t = $('snt').value;
      if (!n || !t) {
        toast('Preencha nome e texto');
        return;
      }
      await api.action('snippet.save', { name: n, text: t });
      toast(`Salvo! Diga "copia ${n}"`);
      break;
    }
    case 'updcheck':
      P.UPD = (await api.updCheck()) as Upd;
      render(true);
      break;
    case 'updinstall':
      api.updInstall();
      break;
    case 'welcome':
      api.showWelcome();
      break;
    case 'claudedir': {
      const p = await api.pickFolder();
      if (p) {
        await setS('claudeDir', p);
        render(true);
      }
      break;
    }
    case 'data':
      api.openData();
      break;
    case 'quit':
      api.quit();
      break;
  }
});

// 4.9.23: campos de texto salvam enquanto digita (a tela se redesenhava e apagava o texto); nome vazio não salva
let setTypeT: ReturnType<typeof setTimeout> | undefined;
view.addEventListener('input', (e) => {
  const t = e.target as HTMLInputElement;
  const k = t.dataset?.['setchange'];
  if (!k || t.tagName === 'TEXTAREA') return;
  clearTimeout(setTypeT);
  setTypeT = setTimeout(() => {
    const v = t.value.trim();
    if (v || k !== 'notchName') void setS(k, v);
  }, 500);
});

// 4.9.23: os cartões "Canto esquerdo/direito"; escolher um estilo tira do canto
view.addEventListener(
  'click',
  (e) => {
    const t = e.target as HTMLElement;
    const pos = t.closest<HTMLElement>('[data-notchpos]')?.dataset['notchpos'];
    if (pos) {
      void setS('notchCfg.corner', pos);
      return;
    }
    const corner = P.S.settings.notchCfg.corner;
    if (t.closest('[data-set="notchCfg.style"]') && (corner === 'left' || corner === 'right'))
      void setS('notchCfg.corner', 'center');
  },
  true,
);

view.addEventListener('change', async (e) => {
  const t = e.target as HTMLInputElement;
  const d = t.dataset;
  if (d['vozaceite'] != null) {
    setVozAceite(t.checked);
    return;
  }
  if (d['sw']) {
    if (d['sw'] === 'phone') {
      await api.phoneToggle(t.checked);
      localSet('phone.enabled', t.checked);
      if (t.checked) void refreshPhone();
      render(true);
      return;
    }
    await setS(d['sw'], t.checked);
    if (d['sw'] === 'voice.wake')
      toast(t.checked ? `Agora é só dizer "Ei, ${name()}"!` : 'Escuta contínua desligada');
    render(true);
    return;
  }
  if (d['setchange']) {
    await setS(d['setchange'], t.value.trim());
    render(true);
    return;
  }
  if (d['selchange']) {
    await setS(d['selchange'], t.value);
    if (d['selchange'] === 'voice.micId') {
      KVoice.restart();
      toast('Microfone trocado — toque em Testar');
    }
    return;
  }
  if (d['selnum']) {
    await setS(d['selnum'], Number(t.value));
    return;
  }
  if (d['color']) {
    await setS(d['color'], t.value);
    render(true);
    return;
  }
  if (d['rng']) {
    await setS(d['rng'], Number(t.value));
    return;
  }
  if (d['rtf']) {
    const [ri, k] = d['rtf'].split('|');
    const r = P.RT && P.RT[Number(ri)];
    if (r && k) (r as unknown as Dict)[k] = t.value;
    return;
  }
  if (d['stt']) {
    const [ri, si] = d['stt'].split('|').map(Number);
    const r = P.RT && ri !== undefined ? P.RT[ri] : undefined;
    if (r && si !== undefined) r.steps[si] = { t: t.value } as unknown as RoutineStep;
    render(true);
    return;
  }
  if (d['stf']) {
    const [ri, si, k] = d['stf'].split('|');
    const r = P.RT && P.RT[Number(ri)];
    const st = r && r.steps[Number(si)];
    if (st && k)
      (st as unknown as Dict)[k] =
        t.type === 'number' || t.type === 'range' || k === 'mon' ? Number(t.value) : t.value;
    if (k === 'a' || k === 'pos') render(true);
  }
});

const rangeTimers = new Map<string, ReturnType<typeof setTimeout>>();
view.addEventListener('input', (e) => {
  const t = e.target as HTMLInputElement;
  if (t.id === 'pmemq') {
    setMemQuery(t.value);
    return;
  }
  if (t.dataset['stf'] && t.type === 'range') {
    const v = Number(t.value);
    t.style.setProperty('--p', v + '%');
    const lab = qs(view, `[data-bfv="${t.dataset['stf']}"]`);
    if (lab) lab.textContent = bfPct(v);
    const [ri, si, k] = t.dataset['stf'].split('|');
    const r = P.RT && P.RT[Number(ri)];
    const st = r && r.steps[Number(si)];
    if (st && k) (st as unknown as Dict)[k] = v;
    return;
  }
  const rngKey = t.dataset['rng'];
  if (rngKey) {
    const v = Number(t.value);
    const min = Number(t.min);
    const max = Number(t.max);
    t.style.setProperty('--p', ((v - min) / (max - min)) * 100 + '%');
    const lab = qs(view, `[data-v="${rngKey}"]`);
    const f =
      {
        'kobi.follow': FMT.x,
        'ai.temperature': FMT.x,
        'voice.rate': FMT.x,
        'voice.pitch': FMT.x,
        'voice.volume': PCT,
        'notchCfg.hoverDelay': FMT.ms,
        'notchCfg.closeDelay': FMT.ms,
        'notchCfg.offsetX': FMT.px,
        'notchCfg.bubbleSecs': FMT.s,
      }[rngKey] || FMT.num;
    if (lab) lab.textContent = String(f(v));
    localSet(rngKey, v);
    if (rngKey === 'notchCfg.offsetX' || rngKey === 'kobi.follow') {
      const prev = rangeTimers.get(rngKey);
      if (prev) clearTimeout(prev);
      rangeTimers.set(
        rngKey,
        setTimeout(() => api.action('settings', patchOf(rngKey, v) as never), 120),
      );
    }
  }
});

view.addEventListener('paste', (e) => {
  const target = e.target as HTMLInputElement;
  if (/^apikey/.test(target.id))
    setTimeout(() => {
      if (target.value.trim().length > 15) void saveKey(target.id.split('-')[1]);
    }, 60);
});

view.addEventListener('keydown', (e) => {
  const target = e.target as HTMLInputElement;
  if (target.id === 'wxcity' && e.key === 'Enter') {
    e.preventDefault();
    void wxSetCity();
    return;
  }
  if (target.id === 'memnew' && e.key === 'Enter') {
    const b = qs(view, '[data-act="memadd"]');
    if (b) b.click();
  }
  if (target.id === 'aitestq' && e.key === 'Enter') void aiTest();
  if (/^apikey/.test(target.id) && e.key === 'Enter') void saveKey(target.id.split('-')[1]);
  if (target.id === 'cin' && e.key === 'Enter') {
    const v = target.value;
    target.value = '';
    void sendChat(v);
  }
});

view.addEventListener('pointerdown', (e) => {
  if ((e.target as HTMLInputElement).matches('input[type=range]')) P.interacting = true;
});
window.addEventListener('pointerup', () => {
  if (P.interacting) {
    P.interacting = false;
    if (P.pending) {
      P.pending = false;
      render(true);
    }
  }
});

/* captura de atalhos */
document.addEventListener(
  'mousedown',
  async (e) => {
    if (!P.capturing || (e.button !== 3 && e.button !== 4)) return;
    e.preventDefault();
    e.stopPropagation();
    if (P.capturing === 'frontKey' || !/^win/i.test(navigator.platform)) {
      toast('Botão do mouse só funciona nos atalhos do OpenKobi, no Windows');
      return;
    }
    const acc = e.button === 3 ? 'Mouse4' : 'Mouse5';
    const path = P.capturing;
    P.capturing = null;
    await setS(path, acc);
    toast(
      'Atalho definido: botão lateral do mouse (' +
        (e.button === 3 ? 'voltar' : 'avançar') +
        ')',
    );
    render(true);
  },
  true,
);
document.addEventListener(
  'mouseup',
  (e) => {
    if (e.button === 3 || e.button === 4) e.preventDefault();
  },
  true,
);
document.addEventListener(
  'keydown',
  async (e) => {
    if (!P.capturing) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === 'Escape') {
      P.capturing = null;
      render(true);
      return;
    }
    const acc = accelOf(e);
    if (acc === '') return;
    if (acc === null) {
      toast('Essa tecla não pode ser usada');
      return;
    }
    if (acc === false) {
      toast('Use com Ctrl/Alt, ou uma tecla F');
      return;
    }
    const path = P.capturing;
    P.capturing = null;
    if (path === 'frontKey') {
      const r = await api.setHotkey(acc);
      toast(r.ok ? 'Atalho definido' : 'Essa combinação já é usada por outro programa');
    } else {
      await setS(path, acc);
      toast('Atalho definido: ' + acc.replace(/\+/g, ' + '));
    }
    render(true);
  },
  true,
);

/* ---------- inicialização e IPC ---------- */
initSearch(VIEWS);
initLearnDrop();
initHomeWide();
initVoice();
initWidgets();
initBrainAutoSetup();

api.onState((s) => {
  const routinesEditing = P.tab === 'routines';
  P.S = s;
  if (P.XP && s.pet && s.pet.xp !== P.XP.xp)
    api.xp().then((x) => {
      P.XP = x;
      renderNav();
    });
  if (P.interacting) {
    P.pending = true;
    return;
  }
  if (routinesEditing) {
    renderNav();
    return;
  }
  const ae = document.activeElement as HTMLInputElement | null;
  if (
    ae &&
    (ae.tagName === 'TEXTAREA' ||
      (ae.tagName === 'INPUT' &&
        ae.type !== 'range' &&
        ae.type !== 'checkbox' &&
        !ae.dataset['key']))
  ) {
    renderNav();
    return;
  }
  render(true);
});

api.onTab((t) => go(t));
api.onAI((s) => {
  const ai = s as AiStatus;
  P.AI = ai;
  if (P.tab === 'brain' || P.tab === 'home') render(true);
  if (ai.pull && ai.pull.status && ai.pull.status.startsWith('Pronto'))
    toast('Cérebro pronto! 🧠');
});
api.onTts(onTtsStatus);
if (typeof api.onVoz === 'function') api.onVoz((m) => onVozEvent(m as VozEvent));
api.onUpd((x) => {
  P.UPD = x;
  if (P.tab === 'more' || P.tab === 'upd') render(true);
  else if (P.tab === 'home') softRender();
  else renderNav();
});
api
  .updStatus()
  .then((x) => {
    P.UPD = x;
    if (!P.S) return;
    if (P.tab === 'home') softRender();
    else renderNav();
  })
  .catch(() => {
    // ignorado como no original
  });
api.onChat((c) => {
  P.CHAT = c;
  P.chatBusy = false;
  if (P.tab === 'chat') render(true);
});
if (typeof api.onMcp === 'function')
  api.onMcp((s) => setMcpStatus((s as McpStatusItem[] | null) || []));
if (typeof api.onWaWeb === 'function') api.onWaWeb((s) => setWaWebStatus(s as WaWebStatus));

setInterval(() => {
  if (P.tab === 'brain' && P.AI && (P.AI.pull?.busy || P.AI.install?.busy)) void refreshAI();
}, 2500);

api
  .info()
  .then((i) => {
    P.KOBI_SITE = (i && i.site) || '';
  })
  .catch(() => {
    // sem site configurado
  });

interface CaptureSnap {
  tab: string;
  scrollTop: number;
  appTheme?: string | undefined;
  accent?: string | undefined;
}

declare global {
  interface Window {
    __kobiCaptureBegin?: () => CaptureSnap;
    __kobiCaptureGo?: (tab: string) => string;
    __kobiCaptureMetrics?: (scrollTo?: number) => {
      winW: number;
      winH: number;
      scrollTop: number;
      scrollHeight: number;
      clientHeight: number;
      rect: { left: number; top: number; right: number; height: number };
    } | null;
    __kobiCaptureTheme?: (id: string) => void;
    __kobiCaptureEnd?: (snap: CaptureSnap | null) => void;
  }
}

window.__kobiCaptureBegin = () => {
  document.documentElement.classList.add('capturing');
  const main = document.querySelector<HTMLElement>('.main');
  const toastEl = document.getElementById('toast');
  if (toastEl) {
    toastEl.classList.remove('show');
    toastEl.style.visibility = 'hidden';
  }
  return {
    tab: P.tab,
    scrollTop: main ? main.scrollTop : 0,
    appTheme: P.S?.settings?.appTheme,
    accent: P.S?.settings?.notchCfg?.accent,
  };
};

window.__kobiCaptureGo = (tab: string) => {
  go(tab);
  const main = document.querySelector<HTMLElement>('.main');
  if (main) main.scrollTop = 0;
  return tab;
};

window.__kobiCaptureMetrics = (scrollTo?: number) => {
  const main = document.querySelector<HTMLElement>('.main');
  if (!main) return null;
  if (typeof scrollTo === 'number') main.scrollTop = scrollTo;
  const r = main.getBoundingClientRect();
  return {
    winW: window.innerWidth,
    winH: window.innerHeight,
    scrollTop: main.scrollTop,
    scrollHeight: main.scrollHeight,
    clientHeight: main.clientHeight,
    rect: { left: r.left, top: r.top, right: r.right, height: r.height },
  };
};

window.__kobiCaptureTheme = (id: string) => {
  if (!P.S?.settings) return;
  const t = getAppTheme(id);
  P.S.settings.appTheme = t.id;
  P.S.settings.notchCfg.accent = t.acc;
  render(false);
};

window.__kobiCaptureEnd = (snap: CaptureSnap | null) => {
  document.documentElement.classList.remove('capturing');
  const toastEl = document.getElementById('toast');
  if (toastEl) toastEl.style.visibility = '';
  if (!snap) return;
  if (P.S?.settings) {
    if (snap.appTheme !== undefined) P.S.settings.appTheme = snap.appTheme;
    else Reflect.deleteProperty(P.S.settings, 'appTheme');
    if (snap.accent) P.S.settings.notchCfg.accent = snap.accent;
  }
  go(snap.tab);
  const main = document.querySelector<HTMLElement>('.main');
  if (main) main.scrollTop = snap.scrollTop;
};

void (async function () {
  if (api.isMac) {
    document.body.classList.add('mac');
    $('qk').textContent = '⌘K';
  }
  P.S = await api.getState();
  P.CHAT = await api.getChat();
  try {
    P.KEYS = await api.aiKeys();
  } catch {
    // ignorado como no original
  }
  applyAppTheme(
    { appTheme: P.S.settings.appTheme, accent: P.S.settings.notchCfg.accent },
    (o) => api.titlebar(o),
  );
  go(P.tab);
  void refreshAI();
  loadVoices();
  api
    .xp()
    .then((x) => {
      P.XP = x;
      renderNav();
    })
    .catch(() => {
      // ignorado como no original
    });
  api
    .faceStatus()
    .then((x) => {
      P.FST = P.FST || (x as FaceSt);
    })
    .catch(() => {
      // ignorado como no original
    });
  void loadAvisos();
  setInterval(() => void loadAvisos(), 15 * 60 * 1000);
  if (P.S.settings.phone.enabled) void refreshPhone();
})();

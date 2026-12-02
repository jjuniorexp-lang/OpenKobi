// @vitest-environment jsdom
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../../src/shared/defaults';
import type { State } from '../../src/shared/types/state';

const mockApi = {
  isMac: false,
  action: vi.fn(),
  aiKeys: vi.fn(),
  aiModels: vi.fn(),
  aiStatus: vi.fn(),
  aiCloud: vi.fn(),
  notifApps: vi.fn(),
  compatGet: vi.fn(),
  compatSet: vi.fn(),
  mcpCatalog: vi.fn(),
  mcpStatus: vi.fn(),
  mcpSync: vi.fn(),
  mcpTest: vi.fn(),
  mcpFolder: vi.fn(),
  agentAct: vi.fn(),
  macVoices: vi.fn(),
  waWebStatus: vi.fn(),
  waWebOn: vi.fn(),
  waWebShow: vi.fn(),
  phoneFwCheck: vi.fn(),
  phoneInfo: vi.fn(),
  ttsStatus: vi.fn(),
  ttsInstall: vi.fn(),
  sttWhich: vi.fn(),
  learnPick: vi.fn(),
  musicCmd: vi.fn(),
  getMusic: vi.fn(),
  sys: vi.fn(),
  integrTest: vi.fn(),
  gcalSync: vi.fn(),
  premiumHasKey: vi.fn(),
  vozConta: vi.fn(),
  vozComprar: vi.fn(),
  vozLimparCache: vi.fn(),
};

vi.mock('../../src/renderer/shared/api-client', () => ({ api: mockApi }));
vi.mock('../../src/renderer/shared/voice/engine', () => ({
  KVoice: {
    init: vi.fn(),
    devices: vi.fn().mockResolvedValue([]),
    voices: vi.fn().mockReturnValue([]),
    speak: vi.fn(),
    restart: vi.fn(),
    cancel: vi.fn(),
    wakeMatch: Object.assign(vi.fn().mockReturnValue(false), { sens: 'normal' }),
    level: 0,
  },
}));

function makeState(over?: Partial<State['settings']>): State {
  const base = structuredClone(DEFAULT_SETTINGS);
  return {
    settings: { ...base, ...(over || {}) },
    chat: [],
    lists: [],
    focusLog: [],
    tasks: [],
    reminders: [],
    habits: [],
    widgets: [],
    timers: [],
    notes: [],
    memories: [],
    snippets: [],
    events: [],
    routines: [
      {
        id: 'r1',
        name: 'Despertar',
        phrase: 'bom dia, acorda',
        steps: [
          { t: 'briefing', pcStart: 40, mTalk: 50, mEnd: 80, pcEnd: 60 },
        ] as unknown as State['routines'][number]['steps'],
      },
    ],
  };
}

function setupDom(): void {
  document.body.innerHTML =
    '<div id="view"></div><div id="nav"></div><div id="navFoot"></div><div id="brandKobi"></div><div id="chips"></div><div id="toast"></div>';
}

describe('painel 4.9.22 (T19.16)', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    mockApi.isMac = false;
    mockApi.action.mockResolvedValue({ ok: true });
    mockApi.notifApps.mockResolvedValue([]);
    mockApi.compatGet.mockResolvedValue(false);
    mockApi.mcpCatalog.mockResolvedValue([]);
    mockApi.mcpStatus.mockResolvedValue([]);
    mockApi.mcpSync.mockResolvedValue([]);
    mockApi.waWebStatus.mockResolvedValue({ on: false, state: 'off' });
    mockApi.macVoices.mockResolvedValue([]);
    mockApi.phoneFwCheck.mockResolvedValue(true);
    mockApi.sttWhich.mockResolvedValue('groq');
    mockApi.premiumHasKey.mockResolvedValue('');
    mockApi.vozConta.mockResolvedValue({
      ok: true,
      chars: 18000,
      falas: 120,
      total: 200,
      fala: 150,
      pacotes: [
        { id: 'p1', nome: 'Starter', falas: 100, preco: 19.9 },
        { id: 'p2', nome: 'Pro', falas: 300, preco: 39.9 },
      ],
      hist: [],
    });
    mockApi.vozComprar.mockResolvedValue({ ok: true });
    mockApi.vozLimparCache.mockResolvedValue(true);
    setupDom();

    const ctx = await import('../../src/renderer/pages/panel/ctx');
    ctx.P.S = makeState();
    ctx.P.tab = 'voice';
    ctx.P.IDXING = false;
    ctx.P.KEYS = {};
    ctx.P.KOBI_SITE = '';
    ctx.P.RT = null;
    ctx.P.STTW = 'groq';
    ctx.P.TTS = {
      engineReady: true,
      voices: { cadu: { name: 'Cadu', desc: 'Masculina', ready: true } },
      job: { busy: false, status: '', pct: 0, error: '' },
    };
    ctx.setPanelActions({
      render: vi.fn(),
      softRender: vi.fn(),
      renderNav: vi.fn(),
      go: vi.fn(),
    });

    const { resetVoiceState } = await import('../../src/renderer/pages/panel/tabs/voice');
    const { resetIntStatuses } = await import('../../src/renderer/pages/panel/tabs/integr');
    const { resetMcpState } = await import('../../src/renderer/pages/panel/tabs/mcp');
    const { resetWaWebStatus } = await import('../../src/renderer/pages/panel/tabs/phone');
    resetVoiceState();
    resetIntStatuses();
    resetMcpState();
    resetWaWebStatus();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  test('ADR 017/018 & D15: Voice oculta J.A.R.V.I.S. sem servidor, mostra com servidor e expõe privacidade + limpar cache', async () => {
    const ctx = await import('../../src/renderer/pages/panel/ctx');
    const voiceMod = await import('../../src/renderer/pages/panel/tabs/voice');

    // Sem KOBI_SITE (D15): sem cartão/modal J.A.R.V.I.S., mas clap fica acessível e privacidade/cache existem
    const noServerHtml = voiceMod.vVoice();
    expect(noServerHtml).not.toContain('data-vsel="jarvis"');
    expect(noServerHtml).not.toContain('data-act="vozver"');
    expect(noServerHtml).toContain('voice.clap');
    expect(noServerHtml).toContain('Privacidade da voz');
    expect(noServerHtml).toContain('data-act="vozclearcache"');
    expect(noServerHtml).not.toContain('Ensinar meu chamado');
    expect(noServerHtml).toContain('Nunca');

    // Código do painel não contém fluxo secreto do dono (ADR 017)
    const voiceSrc = fs.readFileSync(
      path.resolve('src/renderer/pages/panel/tabs/voice.ts'),
      'utf8',
    );
    expect(voiceSrc).not.toContain('OWNER_EMAILS');
    expect(voiceSrc).not.toContain('isOwner');
    expect(voiceSrc).not.toContain('premiumSecHTML');

    // Com KOBI_SITE (D15 + ADR 018)
    ctx.P.KOBI_SITE = 'https://kobi.example';
    voiceMod.openVozModal();
    await new Promise((r) => setTimeout(r, 0));
    const withServerHtml = voiceMod.vVoice();
    expect(withServerHtml).toContain('data-vsel="jarvis"');
    expect(withServerHtml).toContain('data-act="vozver"');
    expect(withServerHtml).toContain('120 falas restantes');
    expect(withServerHtml).toContain('class="vozmodal"');
    expect(withServerHtml).toContain('Starter');

    // Exige aceite para comprar e limpa áudio em cache via canal próprio
    voiceMod.setVozAceite(false);
    await voiceMod.vozComprar('p1');
    expect(mockApi.vozComprar).not.toHaveBeenCalled();

    voiceMod.setVozAceite(true);
    await voiceMod.vozComprar('p1');
    expect(mockApi.vozComprar).toHaveBeenCalledWith('p1');

    await voiceMod.clearVoiceAudioCache();
    expect(mockApi.vozLimparCache).toHaveBeenCalledTimes(1);

    // Gasto via evento onVozEvent atualiza falas restantes
    voiceMod.onVozEvent({ gasto: 150 });
    expect(voiceMod.vVoice()).toContain('119 falas restantes');
  });

  test('Brain: persona jarvis e dica Groq quando sem chave', async () => {
    const ctx = await import('../../src/renderer/pages/panel/ctx');
    const { vBrain } = await import('../../src/renderer/pages/panel/tabs/brain');
    ctx.P.S.settings.ai.autoFree = false;
    ctx.P.S.settings.ai.provider = 'claude';
    ctx.P.KEYS = {};
    const html = vBrain();
    expect(html).toContain('🤖 J.A.R.V.I.S.');
    expect(html).toContain('Deixa o OpenKobi entender bem a sua voz');
    expect(html).toContain('class="ktip"');
  });

  test('Rotinas: etapa briefing com volumes bfVolHTML e frases por vírgula', async () => {
    const { bfPct, vRoutines } = await import('../../src/renderer/pages/panel/tabs/routines');
    expect(bfPct(0)).toBe('não mexer');
    expect(bfPct(50)).toBe('50%');

    const html = vRoutines();
    expect(html).toContain('Apresentação J.A.R.V.I.S');
    expect(html).toContain('data-stf="0|0|pcStart"');
    expect(html).toContain('data-bfv="0|0|mTalk"');
    expect(html).toContain('frases:');
    expect(html).toContain('bom dia, acorda');
  });

  test('Conta: exibe apenas perfil local sem sistema de licença ou saída', async () => {
    const { vConta } = await import('../../src/renderer/pages/panel/tabs/conta');
    const html = vConta();
    expect(html).toContain('Perfil local');
    expect(html).not.toContain('data-sairpc=');
    expect(html).not.toContain('ativaremail');
  });

  test('Integrações Smart Life: guarda QR (F16), estado configurado redigido e dispositivos', async () => {
    const ctx = await import('../../src/renderer/pages/panel/ctx');
    const integr = await import('../../src/renderer/pages/panel/tabs/integr');

    expect(integr.vIntegr()).toContain('data-act="slqr"');

    // F16: URL não-imagem em setSlQr é ignorada
    integr.setSlQr('javascript:alert(1)');
    expect(integr.vIntegr()).not.toContain('javascript:alert(1)');

    integr.setSlQr('data:image/png;base64,AAAA');
    expect(integr.vIntegr()).toContain('data:image/png;base64,AAAA');
    expect(integr.vIntegr()).toContain('data-act="slcancel"');

    // F16: configured=true sem refreshToken no renderer mostra dispositivos conectados
    integr.clearSl();
    ctx.P.S.settings.integr.smartlife = {
      configured: true,
      user: 'casa@test',
      main: 'd1',
      devices: [
        { id: 'd1', name: 'Luz Sala', cat: 'dj', sw: 'switch_1', light: true },
        { id: 'd2', name: 'Luz Quarto', cat: 'dj', sw: 'switch_1', light: true },
      ],
    };
    const connHtml = integr.vIntegr();
    expect(connHtml).toContain('Luz Sala');
    expect(connHtml).toContain('⭐ Principal');
    expect(connHtml).toContain('data-act="sltog"');
    expect(connHtml).toContain('data-act="sloff"');
  });

  test('Conexões MCP + Phone: tiles WhatsApp/E-mail, logoHTML e gics multilinha', async () => {
    const ctx = await import('../../src/renderer/pages/panel/ctx');
    const mcp = await import('../../src/renderer/pages/panel/tabs/mcp');
    const phone = await import('../../src/renderer/pages/panel/tabs/phone');

    mockApi.mcpCatalog.mockResolvedValue([
      { cat: 'github', name: 'GitHub', icon: '🐙', type: 'http', desc: 'Issues e PRs' },
    ]);
    ctx.P.tab = 'mcp';
    mcp.vMcp();
    await new Promise((r) => setTimeout(r, 0));

    let mcpHtml = mcp.vMcp();
    expect(mcpHtml).toContain('data-act="mailtile"');
    expect(mcpHtml).toContain('WhatsApp');
    expect(mcpHtml).toContain('logos/github.svg');
    expect(mcpHtml).not.toContain('id="mailsec"');

    expect(mcp.toggleMailTile()).toBe(true);
    mcpHtml = mcp.vMcp();
    expect(mcpHtml).toContain('id="mailsec"');
    expect(mcpHtml).toContain('logos/gmail.svg');

    // Telefone: textarea multilinha respeitando g.configured (F16)
    ctx.P.tab = 'phone';
    ctx.P.S.settings.gcal = {
      ics: 'https://a.ics\nhttps://b.ics\nhttps://c.ics',
      configured: false,
      lastSync: 0,
    };
    const rawPhone = phone.vPhone();
    expect(rawPhone).toContain('<textarea class="inp" id="gics"');
    expect(rawPhone).toContain('rows="3"');

    ctx.P.S.settings.gcal = { ics: '', configured: true, lastSync: 123 };
    const maskedPhone = phone.vPhone();
    expect(maskedPhone).toContain('Link(s) iCal salvos');
    expect(maskedPhone).not.toContain('https://a.ics');
  });
});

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
  sttWhich: vi.fn(),
  learnPick: vi.fn(),
  musicCmd: vi.fn(),
  getMusic: vi.fn(),
  sys: vi.fn(),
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
    level: 0,
  },
}));
vi.mock('../../src/renderer/pages/notch/memgraph', () => ({
  MemGraph: {
    catOf: (t: string) => (t.includes('Ana') ? ['pessoas', '👥', 'Pessoas', '#FF7AC8'] : ['outros', '💡', 'Outras coisas', '#9AA0B4']),
    create: vi.fn(() => ({
      resize: vi.fn(),
      set: vi.fn(),
      search: vi.fn(),
      select: vi.fn(),
      glow: vi.fn(),
      scan: vi.fn(),
      start: vi.fn(),
      nodes: [],
    })),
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
    habits: [{ id: 'h1', icon: '💧', name: 'Água', goal: 8, unit: 'copos', log: {} }],
    widgets: [],
    timers: [],
    notes: [],
    memories: [],
    snippets: [],
    events: [],
    routines: [
      {
        id: 'r1',
        name: 'Bom dia',
        phrase: 'bom dia',
        steps: [
          { t: 'open', target: 'Chrome' },
          { t: 'window', app: 'Chrome', pos: 'left', mon: 2 },
        ],
      },
    ],
  };
}

function setupDom(): void {
  document.body.innerHTML =
    '<div id="view"></div><div id="nav"></div><div id="navFoot"></div><div id="brandKobi"></div><div id="chips"></div><div id="toast"></div>';
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  });
}

describe('painel 4.9.21 (T18.28)', () => {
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
    setupDom();
    const ctx = await import('../../src/renderer/pages/panel/ctx');
    ctx.P.S = makeState();
    ctx.P.tab = 'home';
    ctx.P.IDXING = false;
    ctx.P.KEYS = { groq: '••••' };
    ctx.P.KOBI_SITE = '';
    ctx.P.RT = null;
    ctx.P.STTW = 'groq';
    ctx.P.TTS = { engineReady: true, voices: {}, job: { busy: false, status: '', pct: 0, error: '' } };
    ctx.setPanelActions({
      render: vi.fn(),
      softRender: vi.fn(),
      renderNav: vi.fn(),
      go: vi.fn(),
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  test('navegação, HTML e ADR 016 (sem loja-itens/PINV e geocoding no CSP)', async () => {
    const html = fs.readFileSync(
      path.resolve('src/renderer/pages/panel/index.html'),
      'utf8',
    );
    expect(html).toContain('https://geocoding-api.open-meteo.com');
    expect(html).not.toContain('loja-itens');

    const ctx = await import('../../src/renderer/pages/panel/ctx');
    expect(ctx.NAVS).toEqual([
      'home',
      'kobi',
      'notch',
      'suporte',
      'brain',
      'mem',
      'mcp',
      'voice',
      'feats',
      'music',
    ]);
    expect(ctx.PARENT['look']).toBe('kobi');
    expect(ctx.PARENT['phone']).toBe('more');
    expect(ctx.PARENT['notch']).toBeUndefined();
    expect(ctx.TABS['kobi']).toEqual(['palette', 'Meu OpenKobi']);
    expect(ctx.TABS['mem']).toEqual(['star', 'Memória']);
    expect(ctx.TABS['mcp']).toEqual(['plug', 'Conexões']);
  });

  test('vLook e vNotch: estilo Ilha, travar posição, compatibilidade, 9 layouts e NAV_FNS', async () => {
    const { vLook, vNotch, resetLookState } = await import('../../src/renderer/pages/panel/tabs/look');
    const ctx = await import('../../src/renderer/pages/panel/ctx');
    resetLookState();
    ctx.P.tab = 'kobi';
    const lookHtml = vLook();
    expect(lookHtml).toContain('data-tab="notch"');
    expect(lookHtml).not.toContain('pinv');

    ctx.P.tab = 'notch';
    const notchHtml = vNotch();
    expect(notchHtml).toContain('data-set="notchCfg.style" data-v="island"');
    expect(notchHtml).toContain('notchCfg.lockPos');
    expect(notchHtml).toContain('data-act="notchcenter"');
    expect(notchHtml).toContain('data-act="compat"');
    expect(notchHtml).toContain('data-v="dash"');
    expect(notchHtml).toContain('data-v="apps"');
    expect(notchHtml).toContain('data-v="musicx"');
    expect(notchHtml).toContain('data-v="clock"');
    expect(notchHtml).toContain('data-navfn="imm"');
    expect(notchHtml).toContain('até 6');
  });

  test('vMem: renderiza mapa e lista de memórias', async () => {
    const ctx = await import('../../src/renderer/pages/panel/ctx');
    const { vMem, resetMemState } = await import('../../src/renderer/pages/panel/tabs/mem');
    resetMemState();
    ctx.P.S.memories = [{ id: 'm1', text: 'Namorada Ana', at: 1700000000000 }];
    ctx.P.tab = 'mem';
    const html = vMem();
    expect(html).toContain('id="pmemq"');
    expect(html).toContain('id="pmemph"');
    expect(html).toContain('1 lembrança');
    expect(html).toContain('Namorada Ana');
  });

  test('vMcp e mcpClick: catálogo, conector customizado, validação URL e sync', async () => {
    const { vMcp, mcpClick, resetMcpState } = await import('../../src/renderer/pages/panel/tabs/mcp');
    const ctx = await import('../../src/renderer/pages/panel/ctx');
    resetMcpState();
    mockApi.mcpCatalog.mockResolvedValue([
      { cat: 'notion', name: 'Notion', icon: '📝', type: 'http', desc: 'Notas', needToken: true },
    ]);
    mockApi.mcpStatus.mockResolvedValue([
      { id: 'm1', status: 'ok', tools: [{ name: '<bad>', desc: 'Desc' }] },
    ]);
    ctx.P.S.settings.mcp = { servers: [{ id: 'm1', cat: 'notion', name: 'Notion', on: true }] };
    ctx.P.tab = 'mcp';

    vMcp();
    await new Promise((r) => setTimeout(r, 0));
    const loaded = vMcp();
    expect(loaded).toContain('Suas conexões');
    expect(loaded).toContain('&lt;bad&gt;');

    await mcpClick({ mcp: 'pick', cat: 'custom' } as unknown as DOMStringMap);
    expect(vMcp()).toContain('id="mcpurl"');

    // URL ausente não chama mcpTest
    await mcpClick({ mcp: 'add' } as unknown as DOMStringMap);
    expect(mockApi.mcpTest).not.toHaveBeenCalled();
    expect(vMcp()).toContain('Cole o endereço ou o comando.');

    (document.body as HTMLElement).innerHTML +=
      '<input id="mcpurl" value="https://mcp.example.com/sse"><input id="mcpname" value="Srv"><input id="mcptok" value="tok">';
    mockApi.mcpTest.mockResolvedValue({ ok: true, n: 3 });
    await mcpClick({ mcp: 'add' } as unknown as DOMStringMap);
    expect(mockApi.mcpTest).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'http', url: 'https://mcp.example.com/sse', name: 'Srv' }),
    );
    expect(mockApi.mcpSync).toHaveBeenCalled();

    // site só abre https://
    await mcpClick({ mcp: 'site', url: 'javascript:alert(1)' } as unknown as DOMStringMap);
    expect(mockApi.agentAct).not.toHaveBeenCalled();
    await mcpClick({ mcp: 'site', url: 'https://mcp.zapier.com' } as unknown as DOMStringMap);
    expect(mockApi.agentAct).toHaveBeenCalledWith({ tipo: 'abrir', url: 'https://mcp.zapier.com' });
  });

  test('homeSpaceHTML e wxSetCity no Início: nota, bloqueio XSS em links e geocoding', async () => {
    const { hsClick, resetHomeState, vHome, wxSetCity } = await import(
      '../../src/renderer/pages/panel/tabs/home'
    );
    resetHomeState();
    const homeHtml = vHome();
    expect(homeHtml).toContain('id="hspace"');
    expect(homeHtml).not.toContain('Ativar com e-mail');

    // Simula DOM de edição de links com URL javascript: e domínio simples
    await hsClick({ act: 'hsedit' } as unknown as DOMStringMap);
    await hsClick({ act: 'hstype', t: 'links' } as unknown as DOMStringMap);
    const ta = document.createElement('textarea');
    ta.id = 'hslinks';
    ta.value = 'Ruim | javascript:alert(1)\nBom | youtube.com';
    document.body.appendChild(ta);
    await hsClick({ act: 'hssave' } as unknown as DOMStringMap);
    expect(mockApi.action).toHaveBeenCalledWith('settings', {
      homeSpace: { type: 'links', links: [{ name: 'Bom', url: 'https://youtube.com' }] },
    });

    // wxSetCity consulta Open-Meteo geocoding e salva cidade
    const wxWrap = document.createElement('div');
    wxWrap.id = 'wWx';
    wxWrap.innerHTML = '<input id="wxcity" value="Vitoria">';
    document.body.appendChild(wxWrap);
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        json: async () => ({
          results: [{ name: 'Vitória', admin1: 'Espírito Santo', latitude: -20.3, longitude: -40.3 }],
        }),
      }),
    );
    await wxSetCity();
    expect(mockApi.action).toHaveBeenCalledWith('settings', {
      city: { name: 'Vitória, Espírito Santo', lat: -20.3, lon: -40.3 },
    });
  });

  test('Perplexity em Brain, Mac voices em Voice, Rotinas + Resumo, WhatsApp Web, Perfil local e Ajustes', async () => {
    const ctx = await import('../../src/renderer/pages/panel/ctx');
    const { vBrain } = await import('../../src/renderer/pages/panel/tabs/brain');
    const { vVoice, resetMacVoices } = await import('../../src/renderer/pages/panel/tabs/voice');
    const { vRoutines } = await import('../../src/renderer/pages/panel/tabs/routines');
    const { vPhone, resetWaWebStatus } = await import('../../src/renderer/pages/panel/tabs/phone');
    const { vConta } = await import('../../src/renderer/pages/panel/tabs/conta');
    const { vMore, vKeys } = await import('../../src/renderer/pages/panel/tabs/more');

    ctx.P.S.settings.ai.autoFree = false;
    ctx.P.S.settings.ai.provider = 'perplexity';
    const brainHtml = vBrain();
    expect(brainHtml).toContain('repeat(5,1fr)');
    expect(brainHtml).toContain('Perplexity');

    // Mac voices
    resetMacVoices();
    mockApi.isMac = true;
    mockApi.macVoices.mockResolvedValue([
      { name: 'Luciana', lang: 'pt_BR' },
      { name: 'Samantha', lang: 'en_US' },
    ]);
    ctx.P.tab = 'voice';
    vVoice();
    await new Promise((r) => setTimeout(r, 0));
    const voiceHtml = vVoice();
    expect(voiceHtml).toContain('Voz do Mac');
    expect(voiceHtml).toContain('Luciana');
    expect(voiceHtml).toContain('data-act="macvreload"');
    mockApi.isMac = false;

    // Routines + Resumo + stpick + window monitor
    const rtHtml = vRoutines();
    expect(rtHtml).toContain('data-stpick="0|0|file"');
    expect(rtHtml).toContain('data-stf="0|1|mon"');
    expect(rtHtml).toContain('Resumo do dia');
    expect(rtHtml).toContain('data-setchange="resumo.temaNoticias"');

    // Phone + F16 g.ics masking + waWebHTML
    resetWaWebStatus();
    ctx.P.S.settings.gcal = { ics: '', configured: true, lastSync: 100 };
    ctx.P.S.settings.waWeb = true;
    ctx.P.tab = 'phone';
    const phoneHtml = vPhone();
    expect(phoneHtml).toContain('WhatsApp no OpenKobi');
    expect(phoneHtml).toContain('data-act="wawebtoggle"');
    expect(phoneHtml).toContain('Link(s) iCal salvos — cole um link por linha para alterar');
    expect(phoneHtml).toContain('></textarea>');

    // Conta: perfil local sem tela de ativação nem licença
    const contaHtml = vConta();
    expect(contaHtml).toContain('Perfil local');
    expect(contaHtml).toContain('data-act="fotoperfil"');
    expect(contaHtml).not.toContain('Ativar com e-mail');
    expect(contaHtml).not.toContain('Licença');

    // Ajustes + Mouse4/Mouse5
    ctx.P.S.settings.talkKey = 'Mouse4';
    expect(vMore()).toContain('data-tab="phone"');
    expect(vKeys()).toContain('Botão lateral (voltar)');
  });
});

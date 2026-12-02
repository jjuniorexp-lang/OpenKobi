/** Aba Conexões (MCP): conectores oficiais e personalizados no padrão MCP. */
import type { McpServer } from '../../../../shared/types/settings';
import { api } from '../../../shared/api-client';
import { esc } from '../../../shared/ui/esc';
import { $, P, name, render, setS, toast } from '../ctx';
import { getWaWebStatus, loadWaWebStatus, logoHTML, mailFormHTML } from './phone';

export interface McpCatalogItem {
  cat: string;
  name: string;
  icon: string;
  type: string;
  desc: string;
  how?: string;
  url?: string;
  urlHint?: string;
  needUrl?: boolean;
  needToken?: boolean;
  tokenEnv?: string;
  needFolder?: boolean;
  needNode?: boolean;
  site?: string;
  command?: string;
  args?: string[];
  custom?: boolean;
}

export interface McpStatusItem {
  id: string;
  name?: string;
  on?: boolean;
  status?: string;
  error?: string;
  tools: { name: string; desc?: string }[];
}

export interface McpFormState {
  cat: string;
  name?: string;
  url?: string;
  token?: string;
  folder?: string;
  busy?: boolean;
  ok?: boolean;
  msg?: string;
}

let MCPST: McpStatusItem[] | null = null;
let MCPCAT: McpCatalogItem[] | null = null;
let MCPF: McpFormState | null = null;
let MAILF = false;

export function setMcpStatus(s: McpStatusItem[]): void {
  MCPST = s;
  if (P.tab === 'mcp') render(true);
}

export function resetMcpState(): void {
  MCPST = null;
  MCPCAT = null;
  MCPF = null;
  MAILF = false;
}

export function toggleMailTile(): boolean {
  MAILF = !MAILF;
  MCPF = null;
  render(true);
  return MAILF;
}

function mailTile(): string {
  const m = P.S.settings.mail || {};
  const on = !!(m.user && (m.connected || m.passEnc));
  const sel = MAILF;
  return `<button class="opt" data-act="mailtile" style="text-align:left;padding:14px 16px;border-radius:14px;border:1px solid ${on || sel ? 'var(--acc,#9BF35A)' : '#ffffff1a'};background:${on || sel ? '#9BF35A14' : 'transparent'};color:inherit;cursor:pointer;display:flex;flex-direction:column;gap:4px">
    <b style="font-size:15px">${logoHTML('gmail', '📧', 17)} E-mail${on ? ' <span class="tag ok">✓ Conectado</span>' : ''}</b><span style="opacity:.7;font-size:13px">${on ? esc(m.user) + ' · ' : ''}Gmail, Outlook, Yahoo ou iCloud: "resume meus e-mails", "tenho e-mail novo?". Ele só lê.</span></button>`;
}

function waTile(): string {
  if (typeof api.waWebStatus !== 'function' || api.isMac) return '';
  loadWaWebStatus();
  const WAW = getWaWebStatus() || { on: !!P.S.settings.waWeb, state: '…' };
  const on = !!P.S.settings.waWeb;
  const st = WAW.state;
  const ok = on && st === 'ready';
  const logo =
    '<svg viewBox="0 0 24 24" width="17" height="17" style="vertical-align:-3px"><path fill="#25D366" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2z"/><path fill="#fff" d="M17.3 14.6c-.3-.1-1.7-.8-1.9-.9-.3-.1-.5-.1-.7.1l-.9 1.1c-.2.2-.3.2-.6.1a7.6 7.6 0 0 1-3.7-3.3c-.3-.5.3-.4.8-1.4.1-.2 0-.3 0-.5l-.9-2c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.5.1-.7.3-.3.3-1 .9-1 2.3s1 2.7 1.2 2.9c.1.2 2 3.1 4.9 4.3 1.8.8 2.5.8 3.4.7.6-.1 1.7-.7 1.9-1.4.2-.7.2-1.3.2-1.4-.1-.1-.3-.2-.6-.3z"/></svg>';
  const tag = ok
    ? ' <span class="tag ok">✓ Conectado</span>'
    : on && st === 'qr'
      ? ' <span class="tag warn">Escaneie o QR</span>'
      : on && st === 'off'
        ? ' <span class="tag ok">✓ Pronto</span>'
        : on
          ? ' <span class="tag">Conectando…</span>'
          : '';
  return `<button class="opt" data-act="${on ? 'wawebshow' : 'wawebtoggle'}" style="text-align:left;padding:14px 16px;border-radius:14px;border:1px solid ${ok ? 'var(--acc,#9BF35A)' : '#25D36655'};background:${ok ? '#9BF35A14' : '#25D3660d'};color:inherit;cursor:pointer;display:flex;flex-direction:column;gap:4px">
    <b style="font-size:15px">${logo} WhatsApp${tag}</b><span style="opacity:.7;font-size:13px">${on ? 'Clique para ver a janela do WhatsApp. ' : ''}Responda e transcreva áudios do WhatsApp direto pelo entalho. Conecte uma vez com o QR Code.</span>
    ${on ? '<span data-act="wawebtoggle" style="font-size:12px;opacity:.55;text-decoration:underline;margin-top:2px">Desconectar</span>' : ''}</button>`;
}

const mcpList = (): McpServer[] => ((P.S.settings.mcp || {}).servers || []) as McpServer[];

function mcpLoad(): void {
  if (MCPCAT || P.IDXING) return;
  MCPCAT = [];
  void Promise.all([api.mcpCatalog(), api.mcpStatus()])
    .then(([c, s]) => {
      MCPCAT = (c as McpCatalogItem[] | null) || [];
      MCPST = (s as McpStatusItem[] | null) || [];
      if (P.tab === 'mcp') render(true);
    })
    .catch(() => {
      // ignora falha momentânea ao carregar catálogo MCP
    });
}

function mcpForm(): string {
  if (!MCPF) return '';
  const c: McpCatalogItem | undefined =
    MCPF.cat === 'custom'
      ? { cat: 'custom', name: 'Personalizado', icon: '🧩', type: 'http', desc: '', custom: true }
      : (MCPCAT || []).find((k) => k.cat === MCPF?.cat);
  if (!c) return '';
  const f = MCPF;
  const inp = (id: string, ph: string, v?: string, pw?: boolean) =>
    `<input class="inp" id="${id}" data-key="${id}" ${pw ? 'type="password"' : ''} value="${esc(v || '')}" placeholder="${esc(ph)}" style="flex:1;min-width:220px">`;
  let fields = '';
  if (c.custom) {
    fields = `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px">${inp('mcpname', 'Nome (ex.: Meu servidor)', f.name)}</div><div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px">${inp('mcpurl', 'https://… ou comando: npx -y pacote', f.url)}</div><div style="display:flex;gap:8px;flex-wrap:wrap">${inp('mcptok', 'Token (opcional)', f.token, true)}</div>`;
  } else {
    if (c.needUrl)
      fields += `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px">${inp('mcpurl', c.urlHint || 'https://…', f.url)}</div>`;
    if (c.needToken)
      fields += `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px">${inp('mcptok', 'Token / chave', f.token, true)}</div>`;
    if (c.needFolder)
      fields += `<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:8px"><button class="btn sm" data-mcp="folder">📁 Escolher pasta</button><span class="muted" style="font-size:13px">${esc(f.folder || 'Nenhuma pasta escolhida')}</span></div>`;
  }
  const siteHost = c.site ? c.site.replace(/^https?:\/\/(www\.)?/, '').split('/')[0] || c.site : '';
  return `<div class="group" style="margin-top:12px;border:1px solid var(--acc,#9BF35A)"><div class="row" style="display:block"><div class="lbl" style="margin-bottom:10px"><b>${esc(c.icon)} Conectar ${esc(c.name)}</b>${c.how ? `<span>${esc(c.how)}</span>` : ''}${c.needNode ? '<span style="opacity:.7">Precisa do Node.js instalado no PC (nodejs.org).</span>' : ''}</div>${c.site && /^https:\/\//i.test(c.site) ? `<div style="margin:0 0 10px"><button class="btn sm" data-mcp="site" data-url="${esc(c.site)}" style="background:#FF4F00;color:#fff;font-weight:700">↗ Abrir ${esc(siteHost)}</button></div>` : ''}${fields}
    <div style="display:flex;gap:8px;margin-top:6px;align-items:center;flex-wrap:wrap"><button class="btn pri sm" data-mcp="add"${f.busy ? ' disabled' : ''}>${f.busy ? '⏳ Conectando…' : 'Conectar e testar'}</button><button class="btn sm" data-mcp="cancel">Cancelar</button>${f.msg ? `<span class="${f.ok ? 'connected' : 'tag warn'}">${f.ok ? '<i>✓</i>' : ''}${esc(f.msg)}</span>` : ''}</div></div></div>`;
}

export function vMcp(): string {
  mcpLoad();
  const st = (id: unknown): Partial<McpStatusItem> =>
    (MCPST || []).find((x) => x.id === id) || {};
  const tag = (s: Partial<McpStatusItem>) =>
    s.status === 'ok'
      ? `<span class="connected"><i>✓</i>Ligado · ${(s.tools || []).length} ${(s.tools || []).length === 1 ? 'função' : 'funções'}</span>`
      : s.status === 'off'
        ? '<span class="tag">Desligado</span>'
        : s.status === 'error'
          ? `<span class="tag warn">${esc(s.error)}</span>`
          : '<span class="tag">⏳ Conectando…</span>';
  const mine = mcpList()
    .map((x, i) => {
      const s = st(x.id);
      const c = (MCPCAT || []).find((k) => k.cat === x.cat);
      const tools = s.tools || [];
      return `<div class="group"><div class="row"><div class="lbl"><b>${logoHTML(String(x.cat || ''), esc((c && c.icon) || '🔌'))} ${esc(x.name)}</b><span>${tag(s)}</span>${
        s.status === 'ok' && tools.length
          ? `<details style="margin-top:6px"><summary style="cursor:pointer;opacity:.75;font-size:12.5px">Ver o que ele faz</summary><div style="font-size:12.5px;opacity:.75;margin-top:6px;line-height:1.5">${tools
              .slice(0, 40)
              .map((t) => `• <b>${esc(t.name)}</b> ${esc(t.desc || '')}`)
              .join('<br>')}</div></details>`
          : ''
      }</div>
      <div style="display:flex;gap:6px;flex-shrink:0"><button class="btn sm" data-mcp="toggle" data-i="${i}">${x.on === false ? 'Ligar' : 'Desligar'}</button><button class="btn sm red" data-mcp="del" data-i="${i}">Remover</button></div></div></div>`;
    })
    .join('');
  const cat = (MCPCAT || [])
    .map(
      (c) =>
        `<button class="opt" data-mcp="pick" data-cat="${esc(c.cat)}" style="text-align:left;padding:14px 16px;border-radius:14px;border:1px solid ${MCPF && MCPF.cat === c.cat ? 'var(--acc,#9BF35A)' : '#ffffff1a'};background:${MCPF && MCPF.cat === c.cat ? '#9BF35A14' : 'transparent'};color:inherit;cursor:pointer;display:flex;flex-direction:column;gap:4px"><b style="font-size:15px">${logoHTML(c.cat, esc(c.icon))} ${esc(c.name)}${mcpList().some((x) => x.cat === c.cat) ? ' <span class="tag ok">✓ Adicionado</span>' : ''}</b><span style="opacity:.7;font-size:13px">${esc(c.desc)}</span></button>`,
    )
    .join('');
  return `<h1>Conexões</h1><div class="lead">Ligue o ${esc(name())} a outros apps pelo padrão <b>MCP</b>, o mesmo que o Claude usa. Cada conexão dá funções novas para o ${esc(name())}, e você usa falando: <b>“anota no Notion…”</b>, <b>“quais issues abertas no GitHub?”</b>, <b>“liga a luz da sala”</b>.</div>
  ${mine ? `<h2>Suas conexões</h2>${mine}` : ''}
  <h2>Adicionar conexão</h2><div class="muted" style="font-size:12.5px;margin:-4px 0 10px">Lista aprovada pela equipe do ${esc(name())}: só conectores oficiais e conhecidos.</div>
  <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:10px">${waTile()}${mailTile()}${MCPCAT && MCPCAT.length ? cat : '<div class="muted">Carregando…</div>'}</div>
  ${MAILF ? `<h2 id="mailsec">${logoHTML('gmail', '📧', 18)} E-mail</h2>${mailFormHTML()}` : ''}
  ${mcpForm()}
  <h2>Avançado</h2><div class="group"><div class="row"><div class="lbl"><b>🧩 Conector personalizado</b><span>Para quem já conhece MCP: cole o endereço de um servidor MCP (https) ou um comando (ex.: <code>npx -y pacote</code>). <b>Só adicione conectores de quem você confia</b>: eles podem ler e mexer no que você permitir.</span></div><button class="btn sm" data-mcp="pick" data-cat="custom">Adicionar →</button></div></div>
  <div class="muted" style="margin-top:12px;font-size:12px">Segurança: o que vem de um conector é tratado como informação, nunca como ordem. Depois de ler algo de um conector, o ${esc(name())} não executa ações perigosas no PC no mesmo pedido.</div>`;
}

export async function mcpClick(d: DOMStringMap): Promise<void> {
  const L: McpServer[] = mcpList().map((x) => ({ ...x }));
  const val = (id: string) => {
    const el = $(id) as HTMLInputElement | null;
    return ((el && el.value) || '').trim();
  };
  const keep = () => {
    if (!MCPF) return;
    if ($('mcpurl') as HTMLElement | null) MCPF.url = val('mcpurl');
    if ($('mcptok') as HTMLElement | null) MCPF.token = val('mcptok');
    if ($('mcpname') as HTMLElement | null) MCPF.name = val('mcpname');
  };
  if (d['mcp'] === 'pick') {
    MCPF = { cat: d['cat'] || '' };
    MAILF = false;
    render(true);
    return;
  }
  if (d['mcp'] === 'cancel') {
    MCPF = null;
    render(true);
    return;
  }
  if (d['mcp'] === 'site') {
    if (/^https:\/\//i.test(d['url'] || '')) api.agentAct({ tipo: 'abrir', url: d['url'] });
    return;
  }
  if (d['mcp'] === 'folder') {
    keep();
    const p = await api.mcpFolder();
    if (p && MCPF) MCPF.folder = String(p);
    render(true);
    return;
  }
  if (d['mcp'] === 'toggle' || d['mcp'] === 'del') {
    const i = Number(d['i']);
    if (d['mcp'] === 'del') {
      L.splice(i, 1);
    } else {
      const target = L[i];
      if (target) target.on = target.on === false;
    }
    await setS('mcp', { servers: L });
    MCPST = (await api.mcpSync()) as McpStatusItem[];
    render(true);
    return;
  }
  if (d['mcp'] === 'add' && MCPF) {
    keep();
    const f = MCPF;
    let cfg: McpServer;
    if (f.cat === 'custom') {
      if (!f.url) {
        f.msg = 'Cole o endereço ou o comando.';
        f.ok = false;
        render(true);
        return;
      }
      const isHttp = /^https?:\/\//i.test(f.url);
      const parts = (f.url.match(/"[^"]*"|\S+/g) || []).map((s) => s.replace(/^"|"$/g, ''));
      if (!isHttp && !parts.length) {
        f.msg = 'Cole o endereço ou o comando.';
        f.ok = false;
        render(true);
        return;
      }
      let autoName = parts[0] || 'MCP';
      if (isHttp) {
        try {
          autoName = new URL(f.url).hostname;
        } catch {
          f.msg = 'Endereço inválido.';
          f.ok = false;
          render(true);
          return;
        }
      }
      cfg = isHttp
        ? { type: 'http', url: f.url, token: f.token || '' }
        : {
            type: 'stdio',
            command: parts[0],
            args: parts.slice(1),
            token: f.token || '',
            tokenEnv: f.token ? 'API_KEY' : '',
          };
      cfg.name = f.name || autoName;
      cfg.cat = 'custom';
    } else {
      const c = (MCPCAT || []).find((k) => k.cat === f.cat);
      if (!c) return;
      if (c.needUrl && !/^https?:\/\//i.test(f.url || '')) {
        f.msg = 'Cole o endereço (começa com http).';
        f.ok = false;
        render(true);
        return;
      }
      if (c.needToken && !f.token) {
        f.msg = 'Cole o token.';
        f.ok = false;
        render(true);
        return;
      }
      if (c.needFolder && !f.folder) {
        f.msg = 'Escolha a pasta.';
        f.ok = false;
        render(true);
        return;
      }
      cfg = {
        cat: c.cat,
        name: c.name,
        type: c.type,
        url: c.needUrl ? f.url : c.url,
        token: f.token || '',
        command: c.command,
        args: c.args,
        tokenEnv: c.tokenEnv,
        folder: f.folder,
      };
    }
    f.busy = true;
    f.msg = '';
    render(true);
    const r = (await api.mcpTest(cfg)) as { ok?: boolean; n?: number; error?: string };
    f.busy = false;
    if (!r || !r.ok) {
      f.ok = false;
      f.msg = (r && r.error) || 'Não consegui conectar';
      render(true);
      return;
    }
    cfg.id = 'm' + Date.now().toString(36);
    cfg.on = true;
    const ix = L.findIndex((x) => x.cat === cfg.cat && cfg.cat !== 'custom');
    if (ix >= 0) L[ix] = cfg;
    else L.push(cfg);
    await setS('mcp', { servers: L });
    MCPF = null;
    toast(`✅ ${cfg.name} conectado · ${r.n || 0} funções`);
    MCPST = (await api.mcpSync()) as McpStatusItem[];
    render(true);
  }
}

/**
 * Integrações (conectores) do Kobi (conversão de integrations.js): Webhooks, Todoist, Home Assistant e
 * Telegram. As chaves ficam só neste PC (`data.json`). Nada passa por servidor do Kobi.
 */
import { createRequire } from 'node:module';
import type { IntegrSettings } from '../../../shared/types/settings';
import { norm } from '../../../shared/util/text';
import { createHa, haBase, haMatch, HA_DOMAINS, type HaState } from './home-assistant';
import { createHttp, okUrl, type HttpError } from './http';
import { createSmartLife, type SmartLifeDeps } from './smartlife';
import { createTelegram } from './telegram';
import { asList, createTodoist } from './todoist';
import { findHook, fireHook, hooksOf, type Hook } from './webhooks';

export { okUrl } from './http';

/** [nome, descrição, parâmetros, permissão] das ferramentas da IA. */
export type ToolDef = [string, string, Record<string, string>, string];

export const TOOLS: ToolDef[] = [
  [
    'disparar_integracao',
    'Dispara uma integração (webhook) que o usuário criou em Integrações, pelo nome (ex.: "planilha de gastos", "luz da sala", "avisar equipe"). texto = informação para mandar junto (opcional). Funciona com Zapier, Make, IFTTT, n8n e Home Assistant.',
    { nome: 'string', texto: 'string' },
    'integrations',
  ],
  [
    'todoist',
    'Todoist (lista de tarefas do usuário na nuvem): acao=adicionar (texto, quando em linguagem natural como "amanhã 15h") ou acao=listar (tarefas de hoje e atrasadas).',
    { acao: 'string', texto: 'string', quando: 'string' },
    'integrations',
  ],
  [
    'casa_inteligente',
    'Controla a casa (lâmpadas e tomadas da Smart Life/Tuya e o Home Assistant): acao=ligar, desligar, alternar ou estado; dispositivo = nome do aparelho/cena (ex.: luz, luz da sala, abajur, todas as luzes, ventilador, cena cinema). "acende/apaga a luz" sem nome também funciona. acao=listar mostra os aparelhos.',
    { acao: 'string', dispositivo: 'string' },
    'integrations',
  ],
  [
    'telegram',
    'Manda uma mensagem para o PRÓPRIO usuário no Telegram (o bot dele), ex.: "me manda no telegram a lista de compras". mensagem = o texto.',
    { mensagem: 'string' },
    'integrations',
  ],
  ['integracoes', 'Lista as integrações conectadas no OpenKobi.', {}, 'integrations'],
];

const nodeRequire = createRequire(import.meta.url ?? __filename);
const defaultQr = (text: string): Promise<string> =>
  (nodeRequire('qrcode') as { toDataURL(t: string, o: object): Promise<string> }).toDataURL(text, {
    margin: 1,
    width: 300,
    color: { dark: '#0b0b10', light: '#ffffff' },
  });

export interface IntegrationsDeps {
  /** `settings.integr` atual. */
  integr: () => Partial<IntegrSettings>;
  /** `apply("settings", …)` do store. */
  applySettings: (patch: Record<string, unknown>) => void;
  fetchFn?: typeof fetch;
  now?: () => Date;
  /** Smart Life (4.9.22): QR como imagem e, nos testes, outro gateway/cliente. */
  smartLife?: Partial<Pick<SmartLifeDeps, 'qr' | 'client' | 'schema' | 'gateway' | 'now' | 'randomUUID'>>;
}

type Args = Record<string, unknown>;
const errMsg = (e: unknown): string => (e as Error).message;
const statusOf = (e: unknown): number | undefined => (e as HttpError).status;

export function createIntegrations(deps: IntegrationsDeps) {
  const http = createHttp(deps.fetchFn ? { fetchFn: deps.fetchFn } : {});
  const now = deps.now ?? ((): Date => new Date());
  const cfg = deps.integr;
  const todo = createTodoist(http, cfg);
  const ha = createHa(http, cfg);
  const tg = createTelegram(http, cfg);
  const fire = (h: Hook, texto: unknown) => fireHook(http, h, texto, now);
  const sl = createSmartLife({
    http,
    cfg,
    applySettings: deps.applySettings,
    qr: deps.smartLife?.qr ?? defaultQr,
    ...deps.smartLife,
  });

  async function run(name: string, a0?: Args): Promise<string | null> {
    const a: Args = a0 || {};
    const I = cfg();
    switch (name) {
      case 'integracoes': {
        const L: string[] = [];
        if ((I.webhooks || []).length)
          L.push('Webhooks: ' + (I.webhooks as Hook[]).map((h) => h.name).join(', '));
        if (I.todoist && I.todoist.token) L.push('Todoist');
        if (I.ha && I.ha.url && I.ha.token) L.push('Home Assistant');
        if (sl.on()) L.push('Smart Life');
        if (I.telegram && I.telegram.token && I.telegram.chatId) L.push('Telegram');
        return L.length
          ? 'Integrações conectadas: ' + L.join(' · ')
          : 'Nenhuma integração conectada ainda. Abra Configurações → Integrações.';
      }
      case 'disparar_integracao': {
        const all = hooksOf(I);
        if (!all.length)
          return 'Você ainda não criou nenhum webhook. Abra Configurações → Integrações → Webhooks.';
        const h = findHook(I, a['nome']);
        if (!h)
          return `Não achei a integração "${a['nome'] || ''}". Tenho: ${all.map((x) => x.name).join(', ')}.`;
        try {
          return await fire(h, a['texto']);
        } catch (e) {
          return `Não consegui disparar "${h.name}": ${errMsg(e)}`;
        }
      }
      case 'todoist': {
        if (!(I.todoist && I.todoist.token))
          return 'O Todoist não está conectado. Abra Configurações → Integrações e cole o seu token do Todoist.';
        const ac = norm(a['acao']);
        try {
          if (ac.startsWith('list') || ac.startsWith('ver') || !a['texto']) {
            let L: unknown[];
            try {
              L = asList(await todo('tasks/filter?query=' + encodeURIComponent('today | overdue')));
            } catch {
              L = asList(await todo('tasks?filter=' + encodeURIComponent('today | overdue')));
            }
            type Task = { content?: string; due?: { string?: string } };
            return L.length
              ? 'No Todoist (hoje e atrasadas):\n' +
                  (L as Task[])
                    .slice(0, 12)
                    .map(
                      (t) =>
                        `- ${t.content}${t.due && t.due.string ? ' (' + t.due.string + ')' : ''}`,
                    )
                    .join('\n')
              : 'Nada para hoje no Todoist 🎉';
          }
          const body: Record<string, string> = { content: String(a['texto']).slice(0, 500) };
          if (a['quando']) {
            body['due_string'] = String(a['quando']);
            body['due_lang'] = 'pt';
          }
          const t = (await todo('tasks', { method: 'POST', body: JSON.stringify(body) })) as {
            content?: string;
            due?: { string?: string };
          } | null;
          return `Adicionei no Todoist: "${(t && t.content) || a['texto']}"${t && t.due && t.due.string ? ' — ' + t.due.string : ''} ✅`;
        } catch (e) {
          return statusOf(e) === 401 || statusOf(e) === 403
            ? 'O Todoist recusou o token. Confira em Configurações → Integrações.'
            : 'Não consegui falar com o Todoist: ' + errMsg(e);
        }
      }
      case 'casa_inteligente': {
        // Smart Life primeiro (lâmpadas/tomadas Wi-Fi); se o aparelho não for de lá, tenta o Home Assistant
        if (sl.on()) {
          try {
            const r = await sl.cmd(a['acao'], a['dispositivo']);
            if (r) return r;
          } catch (e) {
            if (!haBase(I).token)
              return /token|sess|login|expir|1010|401/i.test(
                String(errMsg(e)) + ' ' + (e as { code?: unknown }).code,
              )
                ? 'A conexão com a Smart Life expirou. Conecte de novo em Configurações → Integrações (é só escanear o QR).'
                : 'Não consegui falar com a Smart Life agora: ' + errMsg(e);
          }
        }
        const { url, token } = haBase(I);
        if (!url || !token)
          return sl.on()
            ? `Não achei "${a['dispositivo'] || ''}" na sua Smart Life. Diga "lista meus aparelhos" para ver os nomes.`
            : 'Nenhuma casa inteligente conectada. Abra Configurações → Integrações → Smart Life e escaneie o QR.';
        try {
          const states = (await ha('states')) as HaState[];
          const ac = norm(a['acao']);
          if (ac.startsWith('list')) {
            const L = states
              .filter((s) =>
                ['light', 'switch', 'fan', 'scene', 'cover', 'climate'].includes(
                  s.entity_id.split('.')[0] as string,
                ),
              )
              .slice(0, 25);
            return L.length
              ? 'Aparelhos:\n' +
                  L.map(
                    (s) =>
                      `- ${(s.attributes && s.attributes.friendly_name) || s.entity_id}: ${s.state}`,
                  ).join('\n')
              : 'Não achei aparelhos no Home Assistant.';
          }
          const ent = haMatch(states, a['dispositivo'] || '');
          if (!ent)
            return `Não achei "${a['dispositivo']}" no Home Assistant. Diga "lista meus aparelhos" para ver os nomes.`;
          const nm = (ent.attributes && ent.attributes.friendly_name) || ent.entity_id;
          const dom = ent.entity_id.split('.')[0];
          if (ac.startsWith('est') || ac.startsWith('como'))
            return `${nm} está ${ent.state === 'on' ? 'ligado' : ent.state === 'off' ? 'desligado' : ent.state}.`;
          let svc =
            ac.startsWith('deslig') || ac.startsWith('apag')
              ? 'turn_off'
              : ac.startsWith('altern') || ac.startsWith('troc')
                ? 'toggle'
                : 'turn_on';
          let domain = 'homeassistant';
          if (dom === 'scene' || dom === 'script') {
            domain = dom;
            svc = 'turn_on';
          }
          if (dom === 'cover') {
            domain = 'cover';
            svc = svc === 'turn_off' ? 'close_cover' : svc === 'toggle' ? 'toggle' : 'open_cover';
          }
          if (dom === 'lock') {
            domain = 'lock';
            svc = svc === 'turn_off' ? 'unlock' : 'lock';
          }
          await ha(`services/${domain}/${svc}`, {
            method: 'POST',
            body: JSON.stringify({ entity_id: ent.entity_id }),
          });
          const said =
            (
              {
                turn_on: 'Liguei',
                turn_off: 'Desliguei',
                toggle: 'Alternei',
                open_cover: 'Abri',
                close_cover: 'Fechei',
                lock: 'Tranquei',
                unlock: 'Destranquei',
              } as Record<string, string>
            )[svc] || 'Feito:';
          return `${said} ${nm} 🏠`;
        } catch (e) {
          return statusOf(e) === 401
            ? 'O Home Assistant recusou o token. Confira em Configurações → Integrações.'
            : 'Não consegui falar com o Home Assistant: ' + errMsg(e);
        }
      }
      case 'telegram': {
        const t = I.telegram || { token: '', chatId: '' };
        if (!t.token || !t.chatId)
          return 'O Telegram não está conectado. Abra Configurações → Integrações → Telegram.';
        const msg = String(a['mensagem'] || '').trim();
        if (!msg) return 'O que eu mando no Telegram?';
        try {
          await tg('sendMessage', { chat_id: t.chatId, text: msg.slice(0, 4000) });
          return 'Mandei no seu Telegram 📨';
        } catch (e) {
          return 'Não consegui mandar no Telegram: ' + errMsg(e);
        }
      }
    }
    return null;
  }

  /** Botão "Testar" do painel. */
  async function test(
    kind: string,
    arg?: unknown,
  ): Promise<{ ok: boolean; msg?: string; error?: string }> {
    const I = cfg();
    try {
      if (kind === 'webhook') {
        const h = ((I.webhooks || []) as Hook[])[Number(arg)];
        if (!h || !okUrl(h.url))
          return { ok: false, error: 'Cole um endereço que começa com https://' };
        await fire(h, 'Teste do OpenKobi');
        return { ok: true, msg: `Webhook "${h.name}" respondeu ✅` };
      }
      if (kind === 'todoist') {
        const L = asList(await todo('projects'));
        return { ok: true, msg: `Todoist conectado ✅ (${L.length} projeto(s))` };
      }
      const slr = await sl.test(kind, arg);
      if (slr) return slr;
      if (kind === 'ha') {
        const j = (await ha('')) as { message?: string } | null;
        const st = (await ha('states')) as HaState[];
        return {
          ok: true,
          msg: `${(j && j.message) || 'Home Assistant'} ✅ · ${st.filter((s) => HA_DOMAINS.includes(s.entity_id.split('.')[0] as string)).length} aparelho(s)`,
        };
      }
      if (kind === 'telegram') {
        const me = (await tg('getMe')) as { username?: string };
        let chatId = (I.telegram || { chatId: '' }).chatId;
        if (!chatId) {
          const ups = (await tg('getUpdates', { limit: 20 })) as
            { message?: { chat?: { id: number } } }[] | null;
          const last = (ups || []).reverse().find((u) => u.message && u.message.chat);
          if (!last)
            return {
              ok: false,
              error: `Abra o Telegram, procure @${me.username}, toque em Começar/Start e mande "oi". Depois toque em Testar de novo.`,
            };
          chatId = String((last.message as { chat: { id: number } }).chat.id);
          deps.applySettings({ integr: { telegram: { ...(I.telegram || {}), chatId } } });
        }
        await tg('sendMessage', {
          chat_id: chatId,
          text: '✅ O OpenKobi está conectado ao seu Telegram!',
        });
        return { ok: true, msg: `Telegram conectado ✅ (bot @${me.username})` };
      }
    } catch (e) {
      const auth =
        statusOf(e) === 401 || statusOf(e) === 403 || /unauthorized|not found/i.test(errMsg(e));
      return {
        ok: false,
        error: auth
          ? 'A chave/token foi recusada. Confira se copiou inteira.'
          : 'Não consegui conectar: ' + errMsg(e),
      };
    }
    return { ok: false, error: 'Integração desconhecida' };
  }

  /** Modo sem IA: frases diretas (`t` já normalizado, `raw` com acentos). */
  function simple(t: string, raw: string): [string, Args] | null {
    const tg2 = t.match(/^(me )?(manda|envia)( isso)? (no|pro|para o|pelo) telegram:? (.+)$/);
    if (tg2) return ['telegram', { mensagem: raw.replace(/^.*?telegram:?\s*/i, '') }];
    const td = t.match(/^(adiciona|coloca|poe|bota) no todoist:? (.+)$/);
    if (td) return ['todoist', { acao: 'adicionar', texto: raw.replace(/^.*?todoist:?\s*/i, '') }];
    if (/^(minhas tarefas|o que tem) no todoist/.test(t)) return ['todoist', { acao: 'listar' }];
    const d = t.match(/^(dispara|disparar|aciona|ativa) (a )?(integracao|webhook) (.+)$/);
    if (d) return ['disparar_integracao', { nome: d[4] }];
    const h = t.match(/^(liga|desliga|acende|apaga) (a |o |as |os )?(.+)$/);
    if (
      h &&
      ((cfg().ha || { token: '' }).token || sl.on()) &&
      !/\b(pc|computador|musica|tela|monitor|timer|alarme|wifi|bluetooth|spotify|youtube|som|volume|microfone|camera|vpn|modo)\b/.test(
        h[3] as string,
      )
    )
      return [
        'casa_inteligente',
        { acao: /^(desliga|apaga)/.test(h[1] as string) ? 'desligar' : 'ligar', dispositivo: h[3] },
      ];
    return null;
  }

  return { TOOLS, run, test, simple };
}
export type IntegrationsService = ReturnType<typeof createIntegrations>;

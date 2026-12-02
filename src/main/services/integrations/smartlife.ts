/**
 * Smart Life / Tuya (lâmpadas e tomadas Wi-Fi), conversão de integrations.js:143-435 e dos testes `sl*` do painel
 * (:693-762) da 4.9.22. Mesmo login do Home Assistant oficial (tuya-device-sharing-sdk, licença MIT): a pessoa pega o
 * "Código do usuário" no app Smart Life, o Kobi mostra um QR, o app escaneia e libera. Sem conta de desenvolvedor.
 * Toda chamada depois do login vai criptografada (AES-GCM) e assinada (HMAC), igual ao SDK. O identificador do
 * cliente é o público do Home Assistant (de terceiros, em `OTHER.smartLife`), nada do autor original.
 * Os tokens ficam cifrados no `data.json` (`integr.smartlife.accessToken/refreshToken`, ver `secrets`).
 */
import crypto from 'node:crypto';
import { OTHER } from '../../../shared/endpoints';
import type { IntegrSettings, SmartLifeCfg } from '../../../shared/types/settings';
import { norm } from '../../../shared/util/text';
import type { Http } from './http';

export interface SlDevice {
  id: string;
  name: string;
  cat: string;
  online: boolean;
  /** código do "botão" liga/desliga (`switch_led`, `switch_1`…); vazio = sem botão */
  sw: string;
  on: boolean | null;
  light: boolean;
}

const SL_AB = 'ABCDEFGHJKMNPQRSTWXYZabcdefhijkmnprstwxyz2345678';

/** Criptografa o texto com AES-128-GCM: 12 letras de nonce (sorteadas) + texto cifrado e etiqueta, em base64. */
export function slEnc(
  txt: string,
  secret: string,
  randomInt: (n: number) => number = crypto.randomInt,
): string {
  let n = '';
  for (let i = 0; i < 12; i++) n += SL_AB[randomInt(SL_AB.length)];
  const c = crypto.createCipheriv('aes-128-gcm', Buffer.from(secret, 'utf8'), Buffer.from(n, 'utf8'));
  const ct = Buffer.concat([c.update(txt, 'utf8'), c.final(), c.getAuthTag()]);
  return Buffer.from(n, 'utf8').toString('base64') + ct.toString('base64');
}

export function slDec(b64: unknown, secret: string): string {
  const b = Buffer.from(String(b64 || ''), 'base64');
  if (b.length < 29) return String(b64 || '');
  const d = crypto.createDecipheriv('aes-128-gcm', Buffer.from(secret, 'utf8'), b.subarray(0, 12));
  d.setAuthTag(b.subarray(b.length - 16));
  return Buffer.concat([d.update(b.subarray(12, b.length - 16)), d.final()]).toString('utf8');
}

/** Qual "botão" liga/desliga o aparelho (lâmpada: switch_led; tomada/interruptor: switch_1, switch…). */
export const SL_SW = ['switch_led', 'switch_1', 'switch', 'switch_2', 'switch_3', 'switch_led_1'];

const KINDS: Record<string, string> = {
  dj: 'luz',
  dd: 'fita de led',
  xdd: 'luz de teto',
  fwd: 'luz',
  dc: 'cordão de luz',
  tgq: 'dimmer',
  tgkg: 'dimmer',
  kg: 'interruptor',
  cz: 'tomada',
  pc: 'filtro de linha',
  fs: 'ventilador',
  cl: 'cortina',
  kt: 'ar-condicionado',
};
// paridade (docs/BUGS.md #43): `KINDS['toString']` devolve a função herdada, como o objeto do original
export const slKind = (cat: string): string => (KINDS[cat] || 'aparelho') as string;

const SL_LIGHT = new Set(['dj', 'dd', 'xdd', 'fwd', 'dc', 'tgq', 'tgkg', 'fsd', 'gyd']);

export type SlPick =
  | { all: SlDevice[] }
  | { one: SlDevice }
  | { ask: SlDevice[] }
  | { none: SlDevice[] };

/** "a luz", "luz do quarto", "abajur", "todas as luzes": acha sem precisar do nome exato. */
export function slPick(devs: SlDevice[], nome: unknown, main?: string): SlPick {
  const L = devs.filter((d) => d.sw);
  const k = norm(nome)
    .replace(/^(a|o|as|os|minha|meu) /, '')
    .trim();
  const nm = (d: SlDevice): string => norm(d.name);
  if (/^(todas|todos|tudo)\b|\b(luzes|lampadas)\b/.test(k)) {
    const lights = L.filter((d) => d.light);
    return { all: lights.length ? lights : L };
  }
  const generic = !k || /^(luz|lampada|lamp|abajur|luminaria|led)$/.test(k);
  const hit = generic
    ? L.find((d) => nm(d) === k)
    : L.find((d) => nm(d) === k) ||
      L.find((d) => k && nm(d).includes(k)) ||
      L.find((d) => k && k.includes(nm(d))) ||
      L.find((d) => {
        const w = k.split(' ').filter((x) => x.length > 2 && !/^(luz|lampada|da|do|de)$/.test(x));
        return w.length > 0 && w.every((x) => nm(d).includes(x));
      });
  if (hit) return { one: hit };
  if (generic) {
    const lights = L.filter((d) => d.light);
    const pool = lights.length ? lights : L;
    if (pool.length === 1) return { one: pool[0] as SlDevice };
    const m = pool.find((d) => d.id === main);
    if (m) return { one: m };
    return { ask: pool };
  }
  return { none: L };
}

export interface SmartLifeDeps {
  http: Http;
  /** `settings.integr` já com os tokens decifrados. */
  cfg: () => Partial<IntegrSettings>;
  /** `apply("settings", { integr: { smartlife: patch } })` (cifra os tokens ao gravar). */
  applySettings: (patch: Record<string, unknown>) => void;
  now?: () => number;
  /** QR como imagem (`data:`) do texto. */
  qr: (text: string) => Promise<string>;
  client?: string;
  schema?: string;
  gateway?: string;
  randomUUID?: () => string;
}

type J = {
  success?: boolean;
  msg?: string;
  code?: unknown;
  t?: number;
  result?: unknown;
};
type TokenResult = {
  accessToken?: string;
  refreshToken?: string;
  uid?: string;
  expireTime?: number;
  access_token?: string;
  refresh_token?: string;
  expire_time?: number;
  endpoint?: string;
  terminal_id?: string;
  username?: string;
  qrcode?: string;
};

export function createSmartLife(d: SmartLifeDeps) {
  const now = d.now ?? Date.now;
  const client = d.client ?? OTHER.smartLife.client;
  const schema = d.schema ?? OTHER.smartLife.schema;
  const gw = d.gateway ?? OTHER.smartLife.gateway;
  const uuid = d.randomUUID ?? (() => crypto.randomUUID());
  const sl = (): SmartLifeCfg => d.cfg().smartlife || {};
  const on = (): boolean => !!(sl().refreshToken && sl().endpoint);
  const save = (patch: Partial<SmartLifeCfg>): void =>
    d.applySettings({ integr: { smartlife: { ...sl(), ...patch } } });
  let pending: { userCode: string; qr: string } | null = null; // login esperando o QR ser escaneado
  let cache: { at: number; list: SlDevice[] } = { at: 0, list: [] };

  async function req(
    method: string,
    path: string,
    params?: Record<string, unknown> | null,
    body?: Record<string, unknown> | null,
    noRefresh?: boolean,
  ): Promise<J & { result: unknown }> {
    if (!noRefresh) await refresh();
    const s = sl();
    const rid = uuid();
    const hashKey = crypto
      .createHash('md5')
      .update(rid + (s.refreshToken || ''))
      .digest('hex');
    const secret = crypto.createHmac('sha256', rid).update(hashKey).digest('hex').slice(0, 16);
    let url = String(s.endpoint || '').replace(/\/+$/, '') + path;
    let qEnc = '';
    let bEnc = '';
    if (params && Object.keys(params).length) {
      qEnc = slEnc(JSON.stringify(params), secret);
      url += '?encdata=' + encodeURIComponent(qEnc);
    }
    if (body && Object.keys(body).length) bEnc = slEnc(JSON.stringify(body), secret);
    const h: Record<string, string> = {
      'X-appKey': client,
      'X-requestId': rid,
      'X-sid': '',
      'X-time': String(now()),
    };
    if (s.accessToken) h['X-token'] = s.accessToken;
    const signStr =
      ['X-appKey', 'X-requestId', 'X-sid', 'X-time', 'X-token']
        .filter((k) => h[k])
        .map((k) => k + '=' + h[k])
        .join('||') +
      qEnc +
      bEnc;
    h['X-sign'] = crypto.createHmac('sha256', hashKey).update(signStr).digest('hex');
    if (bEnc) h['Content-Type'] = 'application/json';
    const j = (await d.http(url, {
      method,
      headers: h,
      ...(bEnc ? { body: JSON.stringify({ encdata: bEnc }) } : {}),
    })) as J | null;
    if (!j || !j.success) {
      throw Object.assign(new Error((j && j.msg) || 'a Smart Life recusou'), { code: j && j.code });
    }
    let res: unknown = slDec(j.result, secret);
    try {
      res = JSON.parse(res as string) as unknown;
    } catch {
      // texto
    }
    return { ...j, result: res };
  }

  let refreshing: Promise<void> | null = null;
  async function refresh(): Promise<void> {
    const s = sl();
    if (!s.refreshToken || (s.expireAt || 0) - 60000 > now()) return;
    if (refreshing) return refreshing;
    refreshing = (async () => {
      try {
        const j = await req('GET', '/v1.0/m/token/' + s.refreshToken, null, null, true);
        const r = (j.result || {}) as TokenResult;
        if (r.accessToken)
          save({
            accessToken: r.accessToken,
            ...(r.refreshToken ? { refreshToken: r.refreshToken } : {}),
            ...(r.uid ? { uid: r.uid } : {}),
            expireAt: Number(j.t || now()) + Number(r.expireTime || 0) * 1000,
          });
      } catch {
        // continua com o token que tem
      } finally {
        refreshing = null;
      }
    })();
    return refreshing;
  }

  async function devices(fresh?: boolean): Promise<SlDevice[]> {
    if (!fresh && now() - cache.at < 60000 && cache.list.length) return cache.list;
    const homes = ((await req('GET', '/v1.0/m/life/users/homes')).result || []) as { ownerId: unknown }[];
    const out: SlDevice[] = [];
    for (const hm of homes) {
      const L = ((
        await req('GET', '/v1.0/m/life/ha/home/devices', { homeId: String(hm.ownerId) })
      ).result || []) as {
        id: string;
        name?: string;
        category?: string;
        online?: boolean;
        status?: { code: string; value: unknown }[];
      }[];
      for (const dv of L) {
        const st: Record<string, unknown> = {};
        for (const x of dv.status || []) if (x && 'code' in x) st[x.code] = x.value;
        const sw = SL_SW.find((c) => typeof st[c] === 'boolean') || '';
        out.push({
          id: dv.id,
          name: String(dv.name || 'Aparelho'),
          cat: dv.category || '',
          online: dv.online !== false,
          sw,
          on: sw ? !!st[sw] : null,
          light: SL_LIGHT.has(dv.category || '') || sw === 'switch_led',
        });
      }
    }
    cache = { at: now(), list: out };
    save({
      devices: out.map((x) => ({ id: x.id, name: x.name, cat: x.cat, light: x.light, sw: x.sw })),
      lastSync: now(),
    });
    return out;
  }

  async function setDevice(dv: SlDevice, value: boolean): Promise<void> {
    await req('POST', `/v1.1/m/thing/${dv.id}/commands`, null, {
      commands: [{ code: dv.sw, value }],
    });
    dv.on = value;
  }

  /** Comando da IA (`casa_inteligente`). `null` = não é da Smart Life (deixa o Home Assistant tentar). */
  async function cmd(acao: unknown, dispositivo: unknown): Promise<string | null> {
    const ac = norm(acao);
    const devs = await devices();
    if (ac.startsWith('list')) {
      const L = devs.filter((x) => x.sw);
      return L.length
        ? 'Seus aparelhos da Smart Life:\n' +
            L.map(
              (x) =>
                `- ${x.name} (${slKind(x.cat)}): ${!x.online ? 'sem conexão' : x.on ? 'ligado' : 'desligado'}`,
            ).join('\n')
        : 'Não achei lâmpadas nem tomadas na sua conta Smart Life.';
    }
    const p = slPick(devs, dispositivo || '', sl().main);
    if ('ask' in p)
      return `Você tem ${p.ask.length} luzes: ${p.ask.map((x) => x.name).join(', ')}. Qual delas? (Dá para escolher a principal em Configurações → Integrações.)`;
    if ('none' in p) return null;
    const targets = 'all' in p ? p.all : [p.one];
    const want: boolean | 'toggle' | null =
      ac.startsWith('est') || ac.startsWith('como')
        ? null
        : ac.startsWith('deslig') || ac.startsWith('apag')
          ? false
          : ac.startsWith('altern') || ac.startsWith('troc')
            ? 'toggle'
            : true;
    if (want === null)
      return targets
        .map((x) => `${x.name} está ${!x.online ? 'sem conexão' : x.on ? 'ligada' : 'desligada'}.`)
        .join(' ');
    const off = targets.filter((x) => !x.online);
    for (const x of targets.filter((y) => y.online)) await setDevice(x, want === 'toggle' ? !x.on : want);
    const verb = want === false ? 'Apaguei' : want === 'toggle' ? 'Alternei' : 'Acendi';
    const names = targets.filter((x) => x.online).map((x) => x.name);
    return (
      (names.length ? `${verb} ${'all' in p ? 'as luzes' : names[0]} 💡` : '') +
      (off.length
        ? ` ${off.map((x) => x.name).join(', ')} está sem conexão (confira se está na tomada e no Wi-Fi).`
        : '')
    );
  }

  type Test = { ok: boolean; msg?: string; error?: string; qr?: string; wait?: boolean };

  /** Botões do painel: `slqr` (código do usuário → QR), `slpoll` (já escaneou?), `sltest` e `sltoggle`. */
  async function test(kind: string, arg?: unknown): Promise<Test | null> {
    if (kind === 'slqr') {
      const code = String(arg || '').trim();
      if (!code) return { ok: false, error: 'Cole o Código do usuário do app Smart Life.' };
      const j = (await d.http(
        `${gw}/v1.0/m/life/home-assistant/qrcode/tokens?clientid=${client}&usercode=${encodeURIComponent(code)}&schema=${schema}`,
        { method: 'POST' },
      )) as J | null;
      const r = (j && j.result) as TokenResult | undefined;
      if (!j || !j.success || !r || !r.qrcode)
        return {
          ok: false,
          error:
            'A Smart Life não aceitou esse código. Confira se copiou o Código do usuário certinho.' +
            (j && j.msg ? ' (' + j.msg + ')' : ''),
        };
      pending = { userCode: code, qr: r.qrcode };
      return { ok: true, qr: await d.qr('tuyaSmart--qrLogin?token=' + r.qrcode) };
    }
    if (kind === 'slpoll') {
      if (!pending) return { ok: false, error: 'Gere o QR de novo.' };
      const j = (await d
        .http(
          `${gw}/v1.0/m/life/home-assistant/qrcode/tokens/${pending.qr}?clientid=${client}&usercode=${encodeURIComponent(pending.userCode)}`,
        )
        .catch(() => null)) as J | null;
      const r = (j && j.result) as TokenResult | undefined;
      if (!j || !j.success || !r || !r.access_token) return { ok: false, wait: true };
      save({
        userCode: pending.userCode,
        ...(r.endpoint ? { endpoint: r.endpoint } : {}),
        ...(r.uid ? { uid: r.uid } : {}),
        ...(r.terminal_id ? { terminalId: r.terminal_id } : {}),
        user: r.username || '',
        accessToken: r.access_token,
        ...(r.refresh_token ? { refreshToken: r.refresh_token } : {}),
        expireAt: Number(j.t || now()) + Number(r.expire_time || 0) * 1000,
      });
      pending = null;
      const L = (await devices(true)).filter((x) => x.sw);
      return {
        ok: true,
        msg: `Smart Life conectada ✅ ${L.length} aparelho(s): ${L.map((x) => x.name).join(', ') || 'nenhum ainda'}`,
      };
    }
    if (kind === 'sltest') {
      const L = (await devices(true)).filter((x) => x.sw);
      return {
        ok: true,
        msg: `Smart Life ✅ ${L.length} aparelho(s): ${L.map((x) => x.name + (x.online ? '' : ' (sem conexão)')).join(', ')}`,
      };
    }
    if (kind === 'sltoggle') {
      const dv = (await devices()).find((x) => x.id === arg);
      if (!dv) return { ok: false, error: 'Aparelho não encontrado' };
      await setDevice(dv, !dv.on);
      return { ok: true, msg: `${dv.name}: ${dv.on ? 'acesa 💡' : 'apagada'}` };
    }
    return null;
  }

  return { on, cmd, test, devices, slPick: slPick };
}
export type SmartLife = ReturnType<typeof createSmartLife>;

/**
 * Chaves de API, dados de rosto/PIN (`secrets.bin`) e helpers `safeStorage` (T16.2 / BUGS #9).
 */
import fs from 'node:fs';
import path from 'node:path';
import type { IntegrSettings, Settings } from '../../../shared/types/settings';

export interface SafeStorageLike {
  isEncryptionAvailable(): boolean;
  decryptString(b: Buffer): string;
  encryptString(s: string): Buffer;
}

const ENC_PREFIX = 'enc1:';
export const isSealed = (v: unknown): v is string =>
  typeof v === 'string' && v.startsWith(ENC_PREFIX);

/** Cifra `plain` com prefixo `enc1:` (recusa texto puro quando `safeStorage` indisponível). */
export function sealSecret(ss: SafeStorageLike, plain: string): string {
  if (!plain) return '';
  if (isSealed(plain)) return plain;
  if (!ss.isEncryptionAvailable()) {
    throw new Error('safeStorage indisponível; segredo não pode ser gravado em texto puro');
  }
  return ENC_PREFIX + ss.encryptString(plain).toString('base64');
}

/** Decifra valor `enc1:` ou devolve texto legado indicando `wasPlain: true` para migração. */
export function unsealSecret(
  ss: SafeStorageLike,
  val: unknown,
): { value: string; wasPlain: boolean } {
  const s = typeof val === 'string' ? val : '';
  if (!s) return { value: '', wasPlain: false };
  if (!isSealed(s)) return { value: s, wasPlain: true };
  if (!ss.isEncryptionAvailable()) return { value: '', wasPlain: false };
  try {
    return {
      value: ss.decryptString(Buffer.from(s.slice(ENC_PREFIX.length), 'base64')),
      wasPlain: false,
    };
  } catch {
    return { value: '', wasPlain: false };
  }
}

const isObj = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);

const SECRET_SETTING_PATHS: readonly (readonly [string, ...string[]])[] = [
  ['phone', 'token'],
  ['gcal', 'ics'],
  ['integr', 'todoist', 'token'],
  ['integr', 'ha', 'token'],
  ['integr', 'telegram', 'token'],
  ['integr', 'smartlife', 'accessToken'],
  ['integr', 'smartlife', 'refreshToken'],
];

/**
 * Cifra in-place (ou numa cópia rasa quando `clone = true`) tokens/segredos de `settings`
 * ou de um patch de `settings`. Retorna `true` se algum valor legado foi migrado.
 */
export function sealSettingsSecrets(
  target: Record<string, unknown>,
  ss: SafeStorageLike,
  clone = false,
): boolean {
  let migrated = false;
  for (const segs of SECRET_SETTING_PATHS) {
    let cur: Record<string, unknown> = target;
    let ok = true;
    for (let i = 0; i < segs.length - 1; i++) {
      const k = segs[i] as string;
      const next = cur[k];
      if (!isObj(next)) {
        ok = false;
        break;
      }
      if (clone) {
        const copy = { ...next };
        cur[k] = copy;
        cur = copy;
      } else cur = next;
    }
    if (!ok) continue;
    const leaf = segs[segs.length - 1] as string;
    const raw = cur[leaf];
    if (typeof raw === 'string' && raw && !isSealed(raw)) {
      cur[leaf] = sealSecret(ss, raw);
      migrated = true;
    }
  }
  // D20.3 (T20.14): a assinatura da voz é dado biométrico (no original fica em texto puro): vira um valor cifrado
  const voice = target['voice'];
  if (isObj(voice) && isObj(voice['voiceprints'])) {
    const sealed = sealSecret(ss, JSON.stringify(voice['voiceprints']));
    if (clone) target['voice'] = { ...voice, voiceprints: sealed };
    else voice['voiceprints'] = sealed;
    migrated = true;
  }
  return migrated;
}

/** A assinatura da voz decifrada para as janelas do app (o entalho e o painel comparam o som com ela). */
export function revealVoiceprints(sealed: unknown, ss: SafeStorageLike | undefined): unknown {
  if (!isSealed(sealed)) return sealed ?? null;
  if (!ss) return null;
  try {
    return JSON.parse(unsealSecret(ss, sealed).value) as unknown;
  } catch {
    return null; // outro usuário do Windows ou arquivo estragado: pede para gravar de novo
  }
}

/** Devolve uma visão de `settings.integr` com os tokens decifrados para uso nos conectores. */
export function unsealIntegr(
  integr: Partial<IntegrSettings> | undefined,
  ss: SafeStorageLike,
): Partial<IntegrSettings> {
  const I = integr || {};
  return {
    ...I,
    ...(I.todoist ? { todoist: { ...I.todoist, token: unsealSecret(ss, I.todoist.token).value } } : {}),
    ...(I.ha ? { ha: { ...I.ha, token: unsealSecret(ss, I.ha.token).value } } : {}),
    ...(I.telegram
      ? { telegram: { ...I.telegram, token: unsealSecret(ss, I.telegram.token).value } }
      : {}),
    ...(I.smartlife
      ? {
          smartlife: {
            ...I.smartlife,
            accessToken: unsealSecret(ss, I.smartlife.accessToken).value,
            refreshToken: unsealSecret(ss, I.smartlife.refreshToken).value,
          },
        }
      : {}),
  };
}

export type SecretsData = Record<string, unknown>;
export type { Settings };

export interface SecretsDeps {
  safeStorage: SafeStorageLike;
  userDataPath: () => string;
  fs?: Pick<typeof fs, 'readFileSync' | 'writeFileSync'>;
  logError?: (e: unknown) => void;
}

function parsePlainJsonObj(buf: Buffer): SecretsData | null {
  const text = buf.toString('utf8').trimStart();
  if (!text.startsWith('{')) return null;
  const parsed = JSON.parse(text) as unknown;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  return parsed as SecretsData;
}

export class Secrets {
  private data: SecretsData | null = null;
  private corrupt = false;
  private readonly io: NonNullable<SecretsDeps['fs']>;

  constructor(private readonly deps: SecretsDeps) {
    this.io = deps.fs ?? fs;
  }

  readonly file = (): string => path.join(this.deps.userDataPath(), 'secrets.bin');

  /** Carrega uma vez e devolve **o mesmo objeto**: os chamadores o alteram e chamam `save()`. */
  load(): SecretsData {
    if (this.data) return this.data;
    this.data = {};
    const file = this.file();
    let b: Buffer;
    try {
      b = this.io.readFileSync(file);
    } catch (e) {
      if ((e as NodeJS.ErrnoException)?.code !== 'ENOENT') {
        this.corrupt = true;
        (this.deps.logError ?? console.error)(e);
      }
      return this.data;
    }
    const available = this.deps.safeStorage.isEncryptionAvailable();
    try {
      if (!available) throw new Error('safeStorage indisponível para decifrar secrets.bin');
      const parsed = JSON.parse(this.deps.safeStorage.decryptString(b)) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('secrets.bin inválido: esperado objeto');
      }
      this.data = parsed as SecretsData;
    } catch (e) {
      // Migração de arquivo legado em JSON puro quando safeStorage passou a estar disponível
      if (available) {
        try {
          const legacy = parsePlainJsonObj(b);
          if (legacy) {
            this.data = legacy;
            this.save();
            return this.data;
          }
        } catch {
          // cai abaixo como arquivo ilegível
        }
      }
      // F16 #9: se secrets.bin existe mas não decifra, não sobrescrever e avisar no log
      this.corrupt = true;
      (this.deps.logError ?? console.error)(e);
    }
    return this.data;
  }

  /** Grava cifrado com `safeStorage` (recusa texto puro se indisponível). */
  save(): void {
    if (this.corrupt) {
      (this.deps.logError ?? console.error)(
        new Error('secrets.bin ilegível; gravação bloqueada para preservar o arquivo original'),
      );
      return;
    }
    if (!this.deps.safeStorage.isEncryptionAvailable()) {
      throw new Error('safeStorage indisponível; secrets.bin não pode ser gravado em texto puro');
    }
    const s = JSON.stringify(this.data || {});
    this.io.writeFileSync(this.file(), this.deps.safeStorage.encryptString(s));
  }

  /** `getKey(p)` do main.js:2472. */
  getKey(p: string): string {
    return (this.load()[p] as string | undefined) || '';
  }
}

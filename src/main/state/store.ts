/**
 * Store do estado (substitui as globais `state`, `load`, `save`, `writeNow` e `broadcast` do main.js:239-371).
 * Como o original: `save()` com debounce de 300 ms, gravação em `.tmp` + rename, JSON com indentação 1 e
 * `blockSave`. Da 4.9.25 (BUGS #49): `fsync` antes da troca, cópia `.bak` e recuperação do `data.json` estragado.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { State } from '../../shared/types/state';
import { uid as defaultUid, type IdGenerator } from '../../shared/util/id';
import type { ChatMsg, Contact, Widget } from '../../shared/types/state';
import { sealSettingsSecrets, type SafeStorageLike } from '../services/secrets';
import { splitMcpTokens } from '../services/mcp';
import { isDeferred, runEffect, type Effect, type EffectHost } from './effects';
import * as M from './mutations';
import type { Rect } from './layout';
import { pushAway, snapWidget, type Follow, type SnapEnv } from './snap';
import { migrate, parseDataFile } from './migrations';
import { reduce } from './reducers';

export type FsLike = Pick<
  typeof fs,
  | 'readFileSync'
  | 'writeFileSync'
  | 'renameSync'
  | 'mkdirSync'
  | 'openSync'
  | 'fsyncSync'
  | 'closeSync'
  | 'copyFileSync'
>;

/** A cópia de segurança do `data.json` é refeita no máximo uma vez neste intervalo. */
const BACKUP_EVERY_MS = 10 * 60e3;

export interface StoreDeps {
  /** Caminho do `data.json` (o original lê `app.getPath("userData")` a cada chamada). */
  dataFile: () => string;
  fs?: FsLike;
  uid?: IdGenerator;
  platform?: string;
  /** Quando informado, cifra segredos em `settings` e migra valores legados no `load()`. */
  safeStorage?: SafeStorageLike;
  /** O original faz `console.error(e)` quando a gravação falha. */
  logError?: (e: unknown) => void;
  /**
   * 4.9.21 (T18.18): guarda os tokens dos conectores MCP no `secrets.bin` (cifrado). O `data.json` fica
   * com `token: ''`. Recebe a lista inteira de `settings.mcp.servers` (`id` e token, vazio se não veio).
   */
  mcpTokens?: (list: { id: string; token: string }[]) => void;
}

export type Listener = (state: State) => void;

/** O que o `apply()` original chamava fora do estado: janelas, bandeja, entalho, música. */
export interface StoreHost extends EffectHost {
  /** `screen.getPrimaryDisplay().workArea`. */
  workArea(): Rect;
  /** `screen.getDisplayNearestPoint(p).workArea` (ímã dos widgets, 4.9.22); sem ele, o monitor principal. */
  workAreaAt?(p: { x: number; y: number }): Rect;
  /** Os efeitos adiados do original rodavam num `setTimeout(…, 0)`. */
  defer(fn: () => void): void;
  /** Depois de cada ação salva: `updateTray`, `syncNotifWatcher`, `syncNotch`, `syncMusic` (main.js:1073-1076). */
  afterApply(): void;
  updateTray(): void;
}

export const SAVE_DEBOUNCE_MS = 300;

export class Store implements M.MutationTarget {
  private current: State | null = null;
  private saveTimer: ReturnType<typeof setTimeout> | undefined;
  private lastBackup = 0;
  private readonly listeners = new Set<Listener>();
  private readonly fs: FsLike;
  readonly uid: IdGenerator;
  private host: StoreHost | null = null;
  /** Instalação nova ainda sem chave: não grava nada (main.js:41). */
  blockSave = false;
  /** Ímã dos widgets (4.9.22): quem está grudado em quem enquanto se redimensiona, e os 450 ms do `pushAway`. */
  private readonly follow = new Map<string, Follow>();
  private readonly pushTimers = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(private readonly deps: StoreDeps) {
    this.fs = deps.fs ?? fs;
    this.uid = deps.uid ?? defaultUid;
  }

  get state(): State {
    if (!this.current) throw new Error('store: estado ainda não carregado (chame load())');
    return this.current;
  }

  /** Para o legado que reatribui `state` (boot); o objeto passa a ser o estado do store. */
  replace(s: State): void {
    this.current = s;
  }

  load(): { first: boolean } {
    const file = this.deps.dataFile();
    let content: string | null = null;
    let missing = false;
    try {
      content = String(this.fs.readFileSync(file, 'utf8'));
    } catch (e) {
      missing = (e as NodeJS.ErrnoException)?.code === 'ENOENT';
      if (!missing) (this.deps.logError ?? console.error)(e);
    }
    let raw = content !== null ? parseDataFile(() => content) : null;
    // F16 #8: preserva backup antes de qualquer writeNow sobrescrever o corrompido
    if (content !== null && raw === null) {
      const backup = `${file}.corrupt-${Date.now()}.bak`;
      try {
        this.fs.renameSync(file, backup);
      } catch (e) {
        (this.deps.logError ?? console.error)(e);
      }
      (this.deps.logError ?? console.error)(
        new Error(`data.json corrompido; backup salvo em ${backup}`),
      );
    }
    // BUGS #49: o arquivo existe mas não abre (desligou no meio de salvar): nunca começa do zero se há cópia boa
    if (raw === null && !missing) raw = this.recover(file);
    const { s, first } = migrate(raw, {
      uid: this.uid,
      platform: this.deps.platform ?? process.platform,
    });
    this.current = s;
    // T16.2: migra segredos em texto puro de `data.json` para `safeStorage` quando disponível
    if (this.deps.safeStorage?.isEncryptionAvailable()) {
      try {
        if (
          sealSettingsSecrets(
            s.settings as unknown as Record<string, unknown>,
            this.deps.safeStorage,
          )
        ) {
          this.writeNow();
        }
      } catch (e) {
        (this.deps.logError ?? console.error)(e);
      }
    }
    // T18.18: tokens de conectores MCP gravados no data.json (vindo do original) vão para o secrets.bin
    if (this.deps.mcpTokens) {
      try {
        const settings = s.settings as unknown as Record<string, unknown>;
        const list = splitMcpTokens(settings);
        if (list && list.some((x) => x.token)) {
          this.deps.mcpTokens(list);
          this.writeNow();
        }
      } catch (e) {
        (this.deps.logError ?? console.error)(e);
      }
    }
    return { first };
  }

  /** O primeiro entre `.bak` e `.tmp` que é um estado válido; `null` se nenhum for. */
  private recover(file: string): unknown {
    for (const alt of [file + '.bak', file + '.tmp']) {
      const x = parseDataFile(() => String(this.fs.readFileSync(alt, 'utf8')));
      if (x && typeof (x as { settings?: unknown }).settings === 'object') {
        (this.deps.logError ?? console.error)(
          new Error(`data.json estragado: recuperei de ${path.basename(alt)}`),
        );
        return x;
      }
    }
    return null;
  }

  writeNow(): void {
    if (this.blockSave) return;
    const file = this.deps.dataFile();
    try {
      this.fs.mkdirSync(path.dirname(file), { recursive: true });
      // força o `.tmp` para o disco ANTES de trocar: num desligamento no meio, o data.json não fica vazio
      const fd = this.fs.openSync(file + '.tmp', 'w');
      try {
        this.fs.writeFileSync(fd, JSON.stringify(this.current, null, 1));
        this.fs.fsyncSync(fd);
      } finally {
        this.fs.closeSync(fd);
      }
      this.fs.renameSync(file + '.tmp', file);
    } catch (e) {
      (this.deps.logError ?? console.error)(e);
      return;
    }
    if (Date.now() - this.lastBackup <= BACKUP_EVERY_MS) return;
    try {
      this.fs.copyFileSync(file, file + '.bak'); // cópia do que acabou de ser gravado (sabidamente bom)
      this.lastBackup = Date.now();
    } catch (e) {
      (this.deps.logError ?? console.error)(e);
    }
  }

  save(): void {
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.writeNow(), SAVE_DEBOUNCE_MS);
  }

  /** Cancela o save pendente e grava já (para o encerramento do app). */
  flush(): void {
    if (this.saveTimer === undefined) return;
    clearTimeout(this.saveTimer);
    this.saveTimer = undefined;
    this.writeNow();
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** O original manda o `state` inteiro a todas as janelas (`webContents.send("state", state)`). */
  broadcast(): void {
    const s = this.state;
    for (const fn of this.listeners) fn(s);
  }

  attach(host: StoreHost): void {
    this.host = host;
  }

  /**
   * O `apply(type, p)` do original: reducer, efeitos na ordem original e, se a ação não
   * retornou antes, `save()` → `broadcast()` → `afterApply()` (main.js:1070-1077).
   */
  dispatch(type: string, payload?: unknown): void {
    const host = this.need();
    let p = payload;
    if (
      type === 'settings' &&
      this.deps.safeStorage &&
      p &&
      typeof p === 'object' &&
      !Array.isArray(p)
    ) {
      p = { ...(p as Record<string, unknown>) };
      sealSettingsSecrets(p as Record<string, unknown>, this.deps.safeStorage, true);
    }
    if (
      type === 'settings' &&
      this.deps.mcpTokens &&
      p &&
      typeof p === 'object' &&
      !Array.isArray(p)
    ) {
      p = { ...(p as Record<string, unknown>) };
      const list = splitMcpTokens(p as Record<string, unknown>);
      if (list) this.deps.mcpTokens(list);
    }
    const { persist, effects } = reduce(this.state, type, p, {
      uid: this.uid,
      workArea: () => host.workArea(),
      snap: { follow: this.follow, workAreaAt: (pt) => this.workAreaAt(pt) },
    });
    this.runEffects(effects);
    if (!persist) return;
    this.save();
    this.broadcast();
    host.afterApply();
  }

  private need(): StoreHost {
    if (!this.host) throw new Error('store: sem host (chame attach())');
    return this.host;
  }

  runEffects(effects: Effect[]): void {
    const host = this.need();
    for (const e of effects) {
      if (e.kind === 'saveOnly') this.save();
      else if (e.kind === 'pushAwaySoon') this.pushAwaySoon(e.id);
      else if (isDeferred(e)) host.defer(() => runEffect(e, this.state, host));
      else runEffect(e, this.state, host);
    }
  }

  updateTray(): void {
    this.need().updateTray();
  }

  private workAreaAt(p: { x: number; y: number }): Rect {
    const h = this.need();
    return h.workAreaAt ? h.workAreaAt(p) : h.workArea();
  }

  private snapEnv(): SnapEnv {
    return {
      widgets: (this.state.widgets as Widget[] | null) ?? [],
      scale: this.state.settings.scale,
      workAreaAt: (p) => this.workAreaAt(p),
    };
  }

  /** Onde soltar o widget (ímã, 4.9.22): `null` com `snapWidgets === false` ou se o widget não existe. */
  snapPosition(id: string, x: number, y: number): { x: number; y: number } | null {
    const w = (this.state.widgets as Widget[] | null)?.find((o) => o.id === id);
    if (!w || this.state.settings.snapWidgets === false) return null;
    return snapWidget(w, x, y, this.snapEnv());
  }

  /** 450 ms depois do último redimensionar: larga a cadeia dos grudados e empurra quem ficou embaixo. */
  private pushAwaySoon(id: string): void {
    clearTimeout(this.pushTimers.get(id));
    this.pushTimers.set(
      id,
      setTimeout(() => {
        this.pushTimers.delete(id);
        this.follow.delete(id);
        if (!this.current || this.state.settings.snapWidgets === false) return;
        const moved = pushAway(id, this.snapEnv());
        const host = this.need();
        for (const w of moved) host.moveWidget(w);
        if (moved.length) this.save();
      }, 450),
    );
  }

  workArea(): Rect {
    return this.need().workArea();
  }

  /* ---- mutações fora do apply() (§7.3), com a persistência de cada ponto do original ---- */
  appendChat(msg: ChatMsg): void {
    M.appendChat(this, msg);
  }
  appendChatReply(msg: ChatMsg): void {
    M.appendChatReply(this, msg);
  }
  clearChat(): void {
    M.clearChat(this);
  }
  addXp(n: number, why?: string): void {
    M.addXp(this, n, why);
  }
  setEvents(list: State['events']): void {
    M.setEvents(this, list);
  }
  setVocab(vocab: Record<string, unknown>): void {
    M.setVocab(this, vocab);
  }
  setRoutines(list: unknown): void {
    M.setRoutines(this, list);
  }
  bumpMusicHist(artist: string): void {
    M.bumpMusicHist(this, artist);
  }
  setFocusUntil(v: number): void {
    M.setFocusUntil(this, v);
  }
  upsertContactPhone(found: Contact | undefined, name: string, tel: string): Contact {
    return M.upsertContactPhone(this, found, name, tel);
  }
  setFrontKey(acc: string): void {
    M.setFrontKey(this, acc);
  }
  markCacheCleaned(): void {
    M.markCacheCleaned(this);
  }
  bootFill(opts: { isMac: boolean; defaultName: () => string }): void {
    M.bootFill(this, opts);
  }
}

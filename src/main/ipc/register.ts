/**
 * Registro tipado dos canais IPC. Substitui as ~125 chamadas soltas a `ipcMain.handle/on` do main.js.
 *  - T16.4: valida remetente (`senderFrame`) por grupo de canais e rejeita payload inválido pelo zod.
 */
import type { InvokeMap, PushMap, SendMap } from '../../shared/ipc';
import { ARG_SCHEMAS } from './schemas';

/** Argumentos como o handler os recebe: iguais aos do método de `window.api`, menos os 4 reempacotados. */
export interface ChannelArgsOverride {
  open: [target: { id: string; sid: string }];
  menu: [id: string, extra: unknown];
  duck: [on: boolean];
  'learn:pick': [folder: boolean];
}
export type ChannelArgs<K extends keyof InvokeMap | keyof SendMap> =
  K extends keyof ChannelArgsOverride
    ? ChannelArgsOverride[K]
    : K extends keyof InvokeMap
      ? InvokeMap[K]['args']
      : K extends keyof SendMap
        ? SendMap[K]['args']
        : never;

export type IpcEvent = { sender: unknown; senderFrame?: { url?: string } | null };

export interface IpcMainLike {
  handle(channel: string, listener: (event: IpcEvent, ...args: unknown[]) => unknown): void;
  on(channel: string, listener: (event: IpcEvent, ...args: unknown[]) => void): void;
}

export interface WebContentsLike {
  isDestroyed?(): boolean;
  send(channel: string, ...args: unknown[]): void;
}

export interface Logger {
  warn(message: string, ...details: unknown[]): void;
}

export type SenderPolicy = (channel: string, event: IpcEvent) => boolean;

export class IpcRegistry {
  private readonly invoke = new Set<string>();
  private readonly send = new Set<string>();

  constructor(
    private readonly ipcMain: IpcMainLike,
    private readonly logger: Logger = console,
    private readonly senderPolicy?: SenderPolicy,
  ) {}

  private checkSender(channel: string, event: IpcEvent): boolean {
    if (this.senderPolicy && !this.senderPolicy(channel, event)) {
      this.logger.warn(
        `ipc ${channel}: remetente não autorizado`,
        event.senderFrame?.url ?? '(sem frame)',
      );
      return false;
    }
    return true;
  }

  /** Valida com zod e rejeita quando inválido (T16.4). */
  private checkArgs(channel: string, args: unknown[]): boolean {
    const schema = ARG_SCHEMAS[channel];
    if (!schema) return true;
    const r = schema.safeParse(args);
    if (!r.success) {
      this.logger.warn(
        `ipc ${channel}: argumentos inválidos`,
        r.error.issues.map((i) => `${i.path.join('.') || '(raiz)'}: ${i.message}`),
      );
      return false;
    }
    return true;
  }

  handle<K extends keyof InvokeMap>(
    channel: K,
    fn: (
      event: IpcEvent,
      ...args: ChannelArgs<K>
    ) => InvokeMap[K]['ret'] | Promise<InvokeMap[K]['ret']>,
  ): void {
    if (this.invoke.has(channel)) throw new Error(`ipc: invoke já registrado: ${channel}`);
    this.invoke.add(channel);
    this.ipcMain.handle(channel, (e, ...args) => {
      if (!this.checkSender(channel, e))
        throw new Error(`ipc ${channel}: remetente não autorizado`);
      if (!this.checkArgs(channel, args)) throw new Error(`ipc ${channel}: argumentos inválidos`);
      return (fn as (e: IpcEvent, ...a: unknown[]) => unknown)(e, ...args);
    });
  }

  on<K extends keyof SendMap>(
    channel: K,
    fn: (event: IpcEvent, ...args: ChannelArgs<K>) => void,
  ): void {
    if (this.send.has(channel)) throw new Error(`ipc: send já registrado: ${channel}`);
    this.send.add(channel);
    this.ipcMain.on(channel, (e, ...args) => {
      if (!this.checkSender(channel, e)) return;
      if (!this.checkArgs(channel, args)) return;
      (fn as (e: IpcEvent, ...a: unknown[]) => void)(e, ...args);
    });
  }

  /** main → renderer. Janela destruída é ignorada, como o `if (!w.isDestroyed())` do original. */
  push<K extends keyof PushMap>(target: WebContentsLike, channel: K, payload: PushMap[K]): void {
    if (target.isDestroyed?.()) return;
    target.send(channel, payload);
  }

  /** Canais registrados até agora (para o teste de paridade). */
  registered(): { invoke: string[]; send: string[] } {
    return { invoke: [...this.invoke].sort(), send: [...this.send].sort() };
  }
}

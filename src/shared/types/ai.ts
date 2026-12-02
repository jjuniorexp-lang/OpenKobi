/** IA (AUDITORIA §6.1, §6.4). */
import type { ChatMsg } from './state';

export type { ChatMsg };

export interface ChatSource {
  [key: string]: unknown;
}

/** Resultado de `ai:chat` (`kobiChat`) e do push `notch.reply`. */
export interface ChatResult {
  text: string;
  mood?: string;
  actions?: unknown[];
  simple?: boolean;
  card?: unknown;
  list?: unknown[];
  sources?: ChatSource[];
}

/** `ai.ollamaStatus()` (push `ai`). */
export interface OllamaStatus {
  installed: boolean;
  running: boolean;
  models: unknown[];
  [key: string]: unknown;
}

export interface CloudProviderInfo {
  name: string;
  [key: string]: unknown;
}

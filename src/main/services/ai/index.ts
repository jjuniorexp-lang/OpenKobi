/**
 * O cérebro do Kobi (conversão de ai.js): monta Ollama, nuvem, ferramentas, features e a conversa, e entrega
 * a forma do `module.exports` do original (`init`, `chat`, `cancel`, `runTool`, `simpleIntent`…).
 */
import { execFile as nodeExecFile, spawn as nodeSpawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import { createFeatures, type FeaturesDeps, type IntegrationsLike } from '../features';
import { createChat } from './chat';
import { newTurn, type AiCtx, type Args } from './context';
import { featuresSimple, isMulti, simpleIntent } from './intents';
import { createClaude, type AnthropicCtor } from './providers/anthropic';
import { createOllama } from './providers/ollama';
import { splitMood, systemPrompt } from './prompt';
import { CLOUD, createOpenAiCompat } from './providers/openai-compat';
import { createToolRunner } from './tools';
import { allTools, mcpToolsFor, toolSchemas, type McpLike } from './tools/registry';
import type { MacTools } from './tools/env';

export interface AiDeps {
  isMac: boolean;
  mac: MacTools & FeaturesDeps['mac'];
  shell: {
    openExternal: (u: string) => unknown;
    openPath: (p: string) => unknown;
    showItemInFolder: (p: string) => unknown;
  };
  clipboard: FeaturesDeps['clipboard'];
  getPath: (name: string) => string;
  appForProtocol: (p: string) => string;
  integrations: IntegrationsLike;
  platform?: string;
  env?: Record<string, string | undefined>;
  fetchFn?: typeof fetch;
  spawn?: typeof nodeSpawn;
  execFile?: typeof nodeExecFile;
  homedir?: () => string;
  anthropic?: () => AnthropicCtor;
  /** 4.9.21: conexões MCP (T18.22). */
  mcp?: McpLike;
  /** Para os testes: features com dependências falsas. */
  featuresOverrides?: Partial<FeaturesDeps>;
  setTimeout?: (fn: () => void, ms: number) => unknown;
  wait?: (ms: number) => Promise<void>;
}

export function createAi(deps: AiDeps) {
  let ctx: AiCtx | null = null;
  const C = (): AiCtx => ctx as AiCtx;
  const env = deps.env ?? process.env;
  const platform = deps.platform ?? process.platform;
  const fetchFn = deps.fetchFn ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const spawn = deps.spawn ?? nodeSpawn;
  const execFile = deps.execFile ?? nodeExecFile;
  const homedir = deps.homedir ?? os.homedir;
  const later = deps.setTimeout ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
  const wait = deps.wait;
  const turn = newTurn();
  /** Configurações → Modo desempenho. */
  const perfOn = (): boolean => {
    try {
      return !!(C().getState().settings as { perf?: boolean }).perf;
    } catch {
      return false; // sem estado ainda
    }
  };

  const features = createFeatures({
    C,
    isMac: deps.isMac,
    mac: deps.mac,
    clipboard: deps.clipboard,
    shell: deps.shell,
    appForProtocol: deps.appForProtocol,
    platform,
    integrations: deps.integrations,
    spawn,
    execFile,
    homedir,
    fetchFn,
    ...(wait ? { wait } : {}),
    ...deps.featuresOverrides,
  });
  const featSimple = (t: string, raw: string) => featuresSimple(t, raw, deps.integrations.simple);

  const runner = createToolRunner({
    C,
    turn,
    isMac: deps.isMac,
    mac: deps.mac,
    shell: deps.shell,
    getPath: deps.getPath,
    spawn,
    execFile,
    fs,
    env,
    homedir,
    fetchFn,
    features,
    perfOn,
    ...(deps.mcp ? { mcp: deps.mcp } : {}),
    ...(wait ? { wait } : {}),
  });
  const ollama = createOllama({
    isMac: deps.isMac,
    localAppData: env['LOCALAPPDATA'] || '',
    env,
    openExternal: (u) => void deps.shell.openExternal(u),
    fetchFn,
    spawn,
    execFile,
    ...(wait ? { wait } : {}),
  });
  const sysPrompt = (): string =>
    systemPrompt(C().getState() as never, C().music.get(), new Date(), platform);
  const claude = createClaude({
    getKey: (p) => C().getKey(p),
    allTools: () => allTools(features.TOOLS),
    mcpTools: (perms, text) => mcpToolsFor(perms, deps.mcp, text),
    systemPrompt: sysPrompt,
    runTool: (n, a) => runner.runTool(n, a),
    splitMood: (t) => splitMood(t),
    ...(deps.anthropic ? { anthropic: deps.anthropic } : {}),
  });
  const oa = createOpenAiCompat({
    getKey: (p) => C().getKey(p),
    applySettings: (p) => void C().apply('settings', p),
    systemPrompt: sysPrompt,
    toolSchemas: (perms, text) => toolSchemas(perms, text, features.TOOLS, deps.mcp),
    runTool: (n, a) => runner.runTool(n, a),
    splitMood: (t) => splitMood(t),
    perfOn,
    chosenProvider: () => C().getState().settings.ai.provider,
    isMulti: (t) =>
      isMulti(t, (q) => simpleIntent({ getState: () => C().getState(), featuresSimple: featSimple }, q)),
    claude,
    fetchFn,
    ...(wait ? { wait } : {}),
  });
  const chatSvc = createChat({
    C,
    turn,
    runTool: (n, a) => runner.runTool(n, a),
    ollama,
    claude,
    oa,
    features: { TOOLS: features.TOOLS, simple: featSimple, takeCard: features.takeCard },
    ...(deps.mcp ? { mcp: deps.mcp } : {}),
    perfOn,
    platform,
    later,
    fetchFn,
    seq: runner.seq,
  });

  return {
    /** Você tocou no ✕: o pedido atual não executa mais nada. */
    cancel: (): void => {
      turn.cancelled = true;
    },
    ensureRunning: ollama.ensureRunning,
    init: (c: AiCtx): void => {
      ctx = c;
      features.start();
    },
    testModel: oa.testModel,
    chat: chatSvc.chat,
    resetChat: chatSvc.resetChat,
    ollamaStatus: ollama.ollamaStatus,
    installOllama: ollama.installOllama,
    pullModel: ollama.pullModel,
    runRoutine: runner.runRoutine,
    takeSeq: runner.takeSeq,
    runAfterSeq: runner.runAfterSeq,
    cancelAfterSeq: runner.cancelAfterSeq,
    runTool: (name: string, a?: Args | null) => runner.runTool(name, a),
    simpleIntent: (text: unknown) =>
      simpleIntent({ getState: () => C().getState(), featuresSimple: featSimple }, text),
    listModels: oa.listModels,
    CLOUD,
    features,
  };
}
export type AiService = ReturnType<typeof createAi>;

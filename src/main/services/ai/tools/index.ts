/**
 * O executor das ferramentas (ai.js:720-863): registra a chamada no pedido atual (`toolLog`), mostra
 * "trabalhando" no entalho, aplica os bloqueios (limite de pesquisas, ações perigosas depois de ler
 * conteúdo de terceiros, permissões) e despacha para as ferramentas do features.js ou de `tools/*.ts`.
 */
import { errInfo } from '../providers/types';
import type { Args } from '../context';
import { appTools } from './apps';
import type { ToolEnv, ToolMap } from './env';
import { claudeTools } from './claude';
import { memoryTools } from './memory';
import { seqOf, type Seg } from './briefing';
import { routineTools, runAfterSeq, runRoutine } from './routines';
import { summaryTools } from './summary';
import { musicTools } from './music';
import { organizeTools } from './organize';
import { pcTools } from './pc';
import { taskTools } from './tasks';
import { TOOLS, isMcp, mcpOn } from './registry';
import { webTools } from './web';

/** Rótulo + tempo estimado (segundos) de cada função, para mostrar no entalho. */
export const WORK: Record<string, [string, string, number]> = {
  criar_pasta: ['📁', 'Criando pasta', 1],
  organizar_area_de_trabalho: ['🗂️', 'Organizando', 4],
  pesquisar_web: ['🔎', 'Pesquisando', 6],
  criar_pdf: ['📄', 'Montando o PDF', 4],
  estudar_web: ['📚', 'Estudando na internet', 15],
  noticias: ['📰', 'Buscando notícias', 5],
  clima: ['🌤️', 'Vendo o clima', 3],
  cotacao: ['💱', 'Vendo cotação', 3],
  traduzir: ['🌐', 'Traduzindo', 3],
  procurar_arquivo: ['🔍', 'Procurando arquivos', 6],
  gerar_imagem: ['🎨', 'Desenhando', 40],
  fazer_no_pc: ['🤖', 'Chamando o Claude Code', 3],
  abrir: ['🚀', 'Abrindo', 2],
  status_pc: ['💻', 'Olhando o PC', 2],
  musica: ['🎵', 'Mexendo na música', 2],
  resumo_do_dia: ['📋', 'Montando seu resumo', 2],
  youtube: ['▶️', 'Abrindo o vídeo', 3],
  limpar_pc: ['🧹', 'Limpando o PC', 8],
  verificar_pc: ['🔍', 'Verificando o PC', 2],
};

/** Ler conteúdo de terceiros (site, e-mail, notícia, área de transferência)… */
const UNTRUSTED = [
  'pesquisar_web',
  'estudar_web',
  'noticias',
  'area_de_transferencia',
  'emails',
  'ler_email',
  'youtube',
];
/** …bloqueia estas ações no mesmo pedido (um texto escondido pode tentar mandar a IA fazer algo perigoso). */
const DANGEROUS = [
  'fazer_no_pc',
  'energia',
  'fechar_app',
  'esvaziar_lixeira',
  'limpar_pc',
  'organizar_area_de_trabalho',
  'whatsapp',
  'salvar_contato',
  'ensinar_atalho',
  'memorizar',
  'esquecer',
  'apelido_musica',
  'criar_pasta',
  'controle_pc',
];

const HANDLERS: ToolMap = {
  ...musicTools,
  ...taskTools,
  ...appTools,
  ...pcTools,
  ...organizeTools,
  ...webTools,
  ...memoryTools,
  ...claudeTools,
  ...routineTools,
  ...summaryTools,
};

/** `x` sem `runTool`: o executor o preenche. */
export function createToolRunner(x0: Omit<ToolEnv, 'runTool'>) {
  const x = x0 as ToolEnv;
  const env = x.env;

  async function runToolCore(name: string, a0: Args | null | undefined): Promise<unknown> {
    if (env['DW_DRY_TOOLS'] && env['DW_DRY_TOOLS'].split(',').includes(name))
      return `[teste] ${name} ${JSON.stringify(a0)} — feito.`;
    const log = x.turn.toolLog;
    // no máximo 2 pesquisas por pedido (senão a IA fica procurando sem parar)
    if (
      (name === 'pesquisar_web' || name === 'estudar_web') &&
      log &&
      log.filter((t) => t.name === 'pesquisar_web' || t.name === 'estudar_web').length >
        (x.perfOn() ? 1 : 2)
    )
      return 'Já pesquisou o suficiente. Responda agora com o que encontrou (ou diga que não achou).';
    // 4.9.21: ferramenta de conector MCP vai direto para o conector (só com a permissão ligada)
    if (isMcp(name)) {
      if (!mcpOn(x.C().getState().settings.ai.perms as unknown as Record<string, unknown>))
        return 'As conexões MCP estão desativadas nas configurações do OpenKobi.';
      return x.mcp ? await x.mcp.call(name, a0 || {}) : 'Esse conector não está ligado agora.';
    }
    // o que veio de um conector MCP também é conteúdo de terceiros (4.9.21, ai.js:904,912)
    const untrusted = (t: { name: string }): boolean => UNTRUSTED.includes(t.name) || isMcp(t.name);
    if (log && DANGEROUS.includes(name) && log.some(untrusted))
      return 'Bloqueado por segurança: você acabou de ler conteúdo da internet/e-mail neste pedido. Diga ao usuário o que pretendia fazer e peça para ele pedir essa ação de novo, direto.';
    if (
      log &&
      (name === 'estudar_web' || name === 'abrir') &&
      a0 &&
      a0['url'] &&
      log.some(untrusted)
    )
      return 'Bloqueado por segurança: não abro endereços vindos de conteúdo de terceiros. Peça ao usuário para mandar o link.';
    const perms = x.C().getState().settings.ai.perms as unknown as Record<string, unknown>;
    const def = TOOLS.concat(x.features.TOOLS).find((t) => t[0] === name);
    if (def && perms[def[3]] === false)
      return 'Essa ação está desativada nas configurações do OpenKobi.';
    const a = a0 || {};
    if (x.features.TOOLS.some((t) => t[0] === name)) {
      try {
        const r = await x.features.run(name, a);
        return r == null ? 'Ferramenta desconhecida.' : r;
      } catch (e) {
        return 'Não consegui agora: ' + errInfo(e).msg;
      }
    }
    const h = Object.prototype.hasOwnProperty.call(HANDLERS, name) ? HANDLERS[name] : undefined;
    return h ? await h(a, x) : 'Ferramenta desconhecida.';
  }

  async function runToolInner(name: string, a: Args | null | undefined): Promise<unknown> {
    const t0 = Date.now();
    const out = await runToolCore(name, a);
    if (env['DW_TOOL_LOG']) {
      try {
        x.fs.appendFileSync(
          env['DW_TOOL_LOG'],
          `## ${new Date().toISOString().slice(11, 19)} ${Date.now() - t0}ms ${name} ${JSON.stringify(a)}\n${String(out).slice(0, 1200)}\n\n`,
        );
      } catch {
        // o log de teste é opcional
      }
    }
    return out;
  }

  async function runTool(name: string, a?: Args | null): Promise<unknown> {
    if (x.turn.cancelled) return 'Cancelado pelo usuário.';
    if (x.turn.toolLog) {
      try {
        x.turn.toolLog.push({ name, a: JSON.parse(JSON.stringify(a || {})) as Args });
      } catch {
        // argumentos que não viram JSON: não entram no log
      }
    }
    const w = WORK[name] || ['⚙️', 'Trabalhando', 3];
    try {
      const C = x.C();
      if (C && C.onWork) C.onWork({ icon: w[0], label: w[1], eta: w[2], at: Date.now() });
    } catch {
      // sem entalho: segue
    }
    try {
      return await runToolInner(name, a);
    } finally {
      try {
        const C = x.C();
        if (C && C.onWork) C.onWork(null);
      } catch {
        // sem entalho: segue
      }
    }
  }

  x.runTool = runTool;
  const seq = seqOf(x);
  return {
    runTool,
    runToolCore,
    runRoutine: (name: unknown) => runRoutine(x, name),
    /** A apresentação pronta (uma vez só) para o main mandar ao entalho. */
    takeSeq: (): Seg[] | null => {
      const s = seq.now;
      seq.now = null;
      return s;
    },
    runAfterSeq: (): void => runAfterSeq(x),
    /** Rotina cancelada: os passos de depois da apresentação não rodam. */
    cancelAfterSeq: (): void => {
      seqOf(x).after = null;
    },
    seq,
  };
}
export type ToolRunner = ReturnType<typeof createToolRunner>;

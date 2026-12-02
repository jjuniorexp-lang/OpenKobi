/** Delegar ao Claude Code (ai.js:1642-1651). */
import type { ToolMap } from './env';

export const claudeTools: ToolMap = {
  fazer_no_pc(a, x) {
    const r = x.C().runClaude(a['pedido']);
    return r.ok
      ? r.hidden
        ? 'Mandei para o Claude Code. Ele está fazendo em segundo plano e eu aviso quando terminar.'
        : 'Mandei para o Claude Code — ele abriu no terminal e vai fazer isso.'
      : r.missing
        ? 'O Claude Code não está instalado neste PC, então não dá para delegar. Diga ao usuário que dá para fazer coisas simples sem ele (criar pasta, abrir apps, organizar).'
        : 'Não consegui abrir o Claude Code.';
  },
};

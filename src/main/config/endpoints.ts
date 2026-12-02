/**
 * Carrega `config/endpoints.json` (fora do git) e as variáveis `KOBI_*` (só fora do app empacotado).
 * Sem arquivo, ou com campos vazios, o recurso correspondente se comporta como "servidor fora do ar".
 */
import fs from 'node:fs';
import path from 'node:path';
import { resolveEndpoints, type ServerEndpoints } from '../../shared/endpoints';

export interface LoadDeps {
  /** Raiz do app (`app.getAppPath()`). */
  root: string;
  isPackaged: boolean;
  /** `process.resourcesPath` (app empacotado). */
  resourcesPath?: string;
  env?: Record<string, string | undefined>;
  readFile?: (file: string) => string;
  warn?: (message: string) => void;
}

/** Onde procurar: `KOBI_ENDPOINTS_FILE` (só em dev), `<root>/config/endpoints.json`, `<resources>/config/endpoints.json`. */
export function endpointsFileCandidates(d: LoadDeps): string[] {
  const env = d.env ?? process.env;
  const list: string[] = [];
  if (!d.isPackaged && env['KOBI_ENDPOINTS_FILE']) list.push(env['KOBI_ENDPOINTS_FILE']);
  list.push(path.join(d.root, 'config', 'endpoints.json'));
  if (d.resourcesPath) list.push(path.join(d.resourcesPath, 'config', 'endpoints.json'));
  return list;
}

export function loadEndpoints(d: LoadDeps): ServerEndpoints {
  const read = d.readFile ?? ((f: string) => fs.readFileSync(f, 'utf8'));
  const warn = d.warn ?? ((m: string) => console.warn(m));
  let file: unknown;
  for (const f of endpointsFileCandidates(d)) {
    let text: string;
    try {
      text = read(f);
    } catch {
      continue; // arquivo ausente: normal, tenta o próximo
    }
    try {
      file = JSON.parse(text) as unknown;
    } catch (e) {
      warn(`endpoints: ${f} não é um JSON válido (${(e as Error).message}); ignorado`);
      file = null; // vira "deve ser um objeto", avisa e segue sem configuração
    }
    break;
  }
  return resolveEndpoints(file, d.env ?? process.env, { allowEnv: !d.isPackaged, warn });
}

let cached: ServerEndpoints | undefined;

/** Configuração do processo, lida uma vez. */
export function getEndpoints(d?: LoadDeps): ServerEndpoints {
  if (!cached) {
    if (!d) throw new Error('endpoints: primeira chamada precisa de LoadDeps');
    cached = loadEndpoints(d);
  }
  return cached;
}

/** Só para testes. */
export const resetEndpointsCache = (): void => {
  cached = undefined;
};

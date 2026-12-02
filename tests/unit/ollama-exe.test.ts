/** T20.5: o Ollama fora da pasta padrão (ai.js:39 da 4.9.25). */
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { createOllama } from '../../src/main/services/ai/providers/ollama';

const exeIn = async (existing: string | null): Promise<string> =>
  (
    await createOllama({
      isMac: false,
      localAppData: 'C:\\Users\\a\\AppData\\Local',
      env: { ProgramFiles: 'D:\\Programas', PATH: 'C:\\Windows;"E:\\ferramentas\\ollama"' },
      openExternal: () => {},
      fs: { existsSync: (p) => p === existing, createWriteStream: (() => {}) as never },
      fetchFn: (async () => {
        throw new Error('desligado');
      }) as typeof fetch,
    }).ollamaStatus()
  ).exe;

describe('onde está o Ollama (T20.5)', () => {
  const padrao = path.join('C:\\Users\\a\\AppData\\Local', 'Programs', 'Ollama', 'ollama.exe');
  test('Arquivos de Programas, pasta do PATH (com aspas) e, sem achar, a pasta padrão', async () => {
    for (const p of [
      padrao,
      path.join('D:\\Programas', 'Ollama', 'ollama.exe'),
      path.join('E:\\ferramentas\\ollama', 'ollama.exe'),
    ])
      expect(await exeIn(p)).toBe(p);
    expect(await exeIn(null)).toBe(padrao);
  });
});

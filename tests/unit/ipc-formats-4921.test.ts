import { describe, expect, test } from 'vitest';
import { registerCoreIpcB } from '../../src/main/ipc/core';
import { registerServicesIpc } from '../../src/main/ipc/kobi';
import { IpcRegistry, type IpcMainLike } from '../../src/main/ipc/register';

type L = (e: { sender: unknown }, ...a: unknown[]) => unknown;

function registry() {
  const handlers = new Map<string, L>();
  const ipcMain: IpcMainLike = {
    handle: (c, l) => void handlers.set(c, l),
    on: (c, l) => void handlers.set(c, l),
  };
  const reg = new IpcRegistry(ipcMain, { warn: () => {} });
  const call = (c: string, ...a: unknown[]) => handlers.get(c)?.({ sender: null }, ...a);
  return { reg, call };
}

describe('formatos novos de canais existentes (T18.2, 4.9.21)', () => {
  test('tts:synth devolve { error } em vez de null; mac:say repassa a voz filtrada', async () => {
    const { reg, call } = registry();
    const said: unknown[][] = [];
    registerServicesIpc(reg, {
      tts: {
        synth: async () => {
          throw new Error('Piper falhou');
        },
      },
      mac: { say: async (...a: unknown[]) => void said.push(a), sayStop: () => {} },
    } as never);
    expect(await call('tts:synth', 'oi', 'faber')).toEqual({ error: 'Piper falhou' });
    await call('mac:say', 'oi', 1.1, 'Luciana (Enhanced); rm -rf /');
    await call('mac:say', 'oi', 1);
    expect(said).toEqual([
      ['oi', 1.1, 'Luciana (Enhanced) rm -rf '],
      ['oi', 1, undefined],
    ]);
  });

  test('open:external aceita o site da Perplexity (chave do usuário)', () => {
    const { reg, call } = registry();
    const opened: string[] = [];
    registerCoreIpcB(reg, { openExternal: (u: string) => opened.push(u) } as never);
    call('open:external', 'https://www.perplexity.ai/account/api');
    call('open:external', 'https://perplexity.ai.mal.test/x');
    expect(opened).toEqual(['https://www.perplexity.ai/account/api']);
  });
});

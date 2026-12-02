import { describe, expect, test, vi } from 'vitest';
import { registerVoiceIpc, type VoiceIpcDeps } from '../../src/main/ipc/voice';
import { IpcRegistry, type IpcMainLike } from '../../src/main/ipc/register';

type L = (e: { sender: unknown }, ...a: unknown[]) => unknown;

describe('coordenação entre o entalho e o painel (T13.3): voice:pause e voice:heard', () => {
  const listeners = new Map<string, L>();
  const ipcMain: IpcMainLike = { handle: () => {}, on: (c, l) => void listeners.set(c, l) };
  const notch = vi.fn();
  const toPanel = vi.fn();
  registerVoiceIpc(new IpcRegistry(ipcMain, { warn: () => {} }), {
    notch,
    toPanel,
    stt: {},
    localAssets: {},
    hotkeys: {},
  } as unknown as VoiceIpcDeps);
  const e = { sender: null };

  test('voice:pause manda { voicePause } ao entalho, sempre booleano', () => {
    for (const [on, want] of [
      [true, true],
      [false, false],
    ] as const) {
      notch.mockClear();
      (listeners.get('voice:pause') as L)(e, on);
      expect(notch).toHaveBeenCalledWith({ voicePause: want });
    }
  });
  test('T16.4 intencional: payload que não é booleano é rejeitado (o original fazia !!on)', () => {
    for (const on of [1, 0, undefined, 'x']) {
      notch.mockClear();
      (listeners.get('voice:pause') as L)(e, on);
      expect(notch).not.toHaveBeenCalled();
    }
  });
  test('voice:heard repassa o texto ao painel pelo canal "heard"', () => {
    (listeners.get('voice:heard') as L)(e, 'abre o navegador');
    expect(toPanel).toHaveBeenCalledWith('heard', 'abre o navegador');
  });
});

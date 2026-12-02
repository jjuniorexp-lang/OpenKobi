import { describe, expect, test, vi } from 'vitest';
import { MIGRATION_PHASE } from '../../src/main/ipc/domains';
import { registerMailIpc } from '../../src/main/ipc/mail';
import { registerPhoneIpc } from '../../src/main/ipc/phone';
import { IpcRegistry, type IpcMainLike } from '../../src/main/ipc/register';
import { createFirewall, RULE_ARGS } from '../../src/main/platform/win/firewall';
import { migrate } from '../../src/main/state/migrations';
import { Store } from '../../src/main/state/store';
import { fixIds } from '../helpers/fixtures';

type L = (e: { sender: unknown }, ...a: unknown[]) => unknown;
const rig = () => {
  const handlers = new Map<string, L>();
  const listeners = new Map<string, L>();
  const ipcMain: IpcMainLike = {
    handle: (c, l) => void handlers.set(c, l),
    on: (c, l) => void listeners.set(c, l),
  };
  return { reg: new IpcRegistry(ipcMain, { warn: () => {} }), handlers, listeners };
};

describe('firewall do celular (T6.4 / T16.5): nunca roda de verdade nos testes', () => {
  test('regra abre TCP 8766-8767 apenas para profile=private e remoteip=localsubnet (T16.5)', () => {
    expect(RULE_ARGS).toBe(
      'advfirewall firewall add rule name="OpenKobi - celular" dir=in action=allow protocol=TCP localport=8766-8767 profile=private remoteip=localsubnet',
    );
    const calls: unknown[][] = [];
    const fw = createFirewall({
      platform: 'win32',
      execFile: (f, a, o, cb) => (calls.push([f, a, o]), cb(null)),
    });
    return fw.open().then(async (ok) => {
      expect(ok).toBe(true);
      expect(calls[0]?.[0]).toBe('powershell.exe');
      const ps = (calls[0]?.[1] as string[])[2] as string;
      expect(ps).toContain('-Verb RunAs');
      expect(ps).toContain('localport=8766-8767 profile=private remoteip=localsubnet');
      expect(ps).toContain(`-ArgumentList '${RULE_ARGS}'`); // aspas duplas dentro de aspas simples, como o original
    });
  });

  test('open: recusa do UAC (erro) → false; fora do Windows → true sem executar nada', async () => {
    const exec = vi.fn((_f: string, _a: string[], _o: unknown, cb: (e: Error | null) => void) =>
      cb(new Error('cancelado')),
    );
    expect(await createFirewall({ platform: 'win32', execFile: exec as never }).open()).toBe(false);
    exec.mockClear();
    expect(await createFirewall({ platform: 'darwin', execFile: exec as never }).open()).toBe(true);
    expect(await createFirewall({ platform: 'darwin', execFile: exec as never }).check()).toBe(
      true,
    );
    expect(exec).not.toHaveBeenCalled();
  });

  test('check: netsh show rule; só vale se a saída cita a 8766', async () => {
    const mk = (err: Error | null, out: string) =>
      createFirewall({
        platform: 'win32',
        execFile: ((
          f: string,
          a: string[],
          o: unknown,
          cb: (e: Error | null, s?: string) => void,
        ) => cb(err, out)) as never,
      });
    expect(await mk(null, 'Regra: OpenKobi - celular\nPortas locais: 8766-8767').check()).toBe(true);
    expect(await mk(null, 'Portas locais: 80').check()).toBe(false);
    expect(await mk(new Error('não há regras'), '8766').check()).toBe(false);
  });
});

describe('handlers IPC de e-mail, integrações e celular (T6.H)', () => {
  test('registram exatamente os 10 canais da F6 (o que MIGRATION_PHASE.F6 lista)', () => {
    const { reg } = rig();
    const store = new Store({ dataFile: () => 'x', uid: fixIds('u'), platform: 'win32' });
    store.replace(migrate(null, { uid: fixIds('s'), platform: 'win32' }).s);
    registerMailIpc(reg, { email: {} as never, integrations: {} as never });
    registerPhoneIpc(reg, {
      store,
      phone: {} as never,
      firewall: {} as never,
      openExternal: () => {},
    });
    const r = reg.registered();
    expect([...r.invoke, ...r.send].sort()).toEqual([...MIGRATION_PHASE.F6].sort());
  });

  test('mail:* e integr:test repassam ao serviço; disconnect devolve true; connect sem argumento usa {}', async () => {
    const { reg, handlers } = rig();
    const email = {
      connect: vi.fn(async () => ({ ok: false })),
      disconnect: vi.fn(),
      status: vi.fn(() => ({ connected: false })),
    };
    const integrations = { test: vi.fn(async () => ({ ok: true })) };
    registerMailIpc(reg, { email: email as never, integrations: integrations as never });
    const call = (c: string, ...a: unknown[]) => handlers.get(c)?.({ sender: 1 }, ...a);
    await call('mail:connect');
    expect(email.connect).toHaveBeenCalledWith({});
    await call('mail:connect', { user: 'a@b.com' });
    expect(email.connect).toHaveBeenLastCalledWith({ user: 'a@b.com' });
    expect(call('mail:disconnect')).toBe(true);
    expect(email.disconnect).toHaveBeenCalled();
    expect(call('mail:status')).toEqual({ connected: false });
    await call('integr:test', 'telegram', 1);
    expect(integrations.test).toHaveBeenCalledWith('telegram', 1);
  });

  test('phone:toggle grava a configuração e liga/desliga o servidor; gcal:add abre o link da tarefa; fw só ao pedir', async () => {
    const { reg, handlers, listeners } = rig();
    const store = new Store({ dataFile: () => 'x', uid: fixIds('u'), platform: 'win32' });
    store.replace(migrate(null, { uid: fixIds('s'), platform: 'win32' }).s);
    const dispatched: unknown[][] = [];
    store.dispatch = (t, p) => void dispatched.push([t, p]);
    const phone = {
      start: vi.fn(),
      stop: vi.fn(),
      googleAddUrl: vi.fn(() => 'https://g.test/x'),
      urls: vi.fn(),
      qr: vi.fn(),
      lanIP: vi.fn(),
      status: vi.fn(),
      syncGoogle: vi.fn(async () => ({ ok: true })),
    };
    const firewall = {
      open: vi.fn(async () => true),
      close: vi.fn(async () => true),
      check: vi.fn(async () => false),
    };
    const opened: string[] = [];
    registerPhoneIpc(reg, {
      store,
      phone: phone as never,
      firewall,
      openExternal: (u) => void opened.push(u),
    });
    expect(firewall.open).not.toHaveBeenCalled(); // registrar não abre regra nenhuma
    expect(() => handlers.get('phone:toggle')?.({ sender: 1 }, 1)).toThrow(/argumentos inválidos/);
    expect(handlers.get('phone:toggle')?.({ sender: 1 }, true)).toBe(true);
    expect(handlers.get('phone:toggle')?.({ sender: 1 }, false)).toBe(true);
    expect(dispatched).toEqual([
      ['settings', { phone: { enabled: true } }],
      ['settings', { phone: { enabled: false } }],
    ]);
    expect([phone.start.mock.calls.length, phone.stop.mock.calls.length]).toEqual([1, 1]);
    const t = store.state.tasks[0]!;
    listeners.get('gcal:add')?.({ sender: 1 }, t.id);
    listeners.get('gcal:add')?.({ sender: 1 }, 'nao-existe');
    expect(opened).toEqual(['https://g.test/x']);
    await handlers.get('phone:fwcheck')?.({ sender: 1 });
    expect(firewall.check).toHaveBeenCalled();
    expect(firewall.open).not.toHaveBeenCalled();
  });
});

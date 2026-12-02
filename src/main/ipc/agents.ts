/** Canais `agents:*` das IAs do PC (4.9.21, main.js:3480-3593). */
import { agentsCtx, agentsUser, type Agents } from '../services/agents';
import type { IpcRegistry } from './register';

type Sender = { isDestroyed(): boolean; send(c: string, m: unknown): void };

export interface AgentsIpcDeps {
  agents: Agents;
  /** Tarefas, lembretes e as configurações (e-mail e nome da pessoa). */
  state: () => {
    tasks?: Parameters<typeof agentsCtx>[0]['tasks'];
    reminders?: Parameters<typeof agentsCtx>[0]['reminders'];
    settings: Parameters<typeof agentsUser>[0];
  };
  now?: () => number;
}

export function registerAgentsIpc(reg: IpcRegistry, d: AgentsIpcDeps): void {
  const now = d.now ?? Date.now;
  reg.handle('agents:detect', (_e, force) => d.agents.detect(!!force));
  reg.handle('agents:chat', (e, id, text) => {
    const st = d.state();
    const wc = e.sender as Sender;
    // a IA enxerga as tarefas e lembretes do Kobi (só leitura; para criar ela pede com [[kobi:…]])
    return d.agents.chat(
      id,
      text,
      { ...agentsUser(st.settings), ctx: agentsCtx(st, now()) },
      (p) => {
        try {
          if (!wc.isDestroyed()) wc.send('agents:prog', p);
        } catch {
          // a janela fechou no meio da resposta
        }
      },
    );
  });
  reg.handle('agents:open', (_e, p, folder) => d.agents.open(p, folder));
  // ação pedida pela IA: o renderer só chama depois que a pessoa toca no botão (ou confirma por voz)
  reg.handle('agents:act', (_e, a) => d.agents.act(a));
  reg.handle('agents:reset', (_e, id) => d.agents.reset(id));
  reg.handle('agents:stop', () => d.agents.stop());
}

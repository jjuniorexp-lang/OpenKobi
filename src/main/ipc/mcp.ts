/** Canais `mcp:*` das conexões MCP (4.9.21, main.js:3594-3604). */
import type { Mcp } from '../services/mcp';
import type { IpcRegistry } from './register';

export interface McpIpcDeps {
  mcp: Mcp;
  /** Escolher a pasta do conector "Arquivos do PC" (diálogo sobre a janela que pediu). */
  pickFolder: (sender: unknown) => Promise<string>;
}

export function registerMcpIpc(reg: IpcRegistry, d: McpIpcDeps): void {
  reg.handle('mcp:status', () => d.mcp.status());
  reg.handle('mcp:sync', () => d.mcp.sync());
  reg.handle('mcp:test', (_e, cfg) => d.mcp.test(cfg || {}));
  reg.handle('mcp:catalog', () => d.mcp.CATALOG);
  reg.handle('mcp:folder', (e) => d.pickFolder(e.sender));
}

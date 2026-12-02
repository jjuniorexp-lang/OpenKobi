/** VPN do Windows (Configurações → VPN): conecta pelo nome com o `rasdial` (4.9.21, main.js:2000-2020). */
import { execFile as nodeExecFile } from 'node:child_process';

export function vpnConnect(
  name: unknown,
  platform: string = process.platform,
  execFile: typeof nodeExecFile = nodeExecFile,
): Promise<string> {
  return new Promise((res) => {
    if (platform !== 'win32') return res('VPN pelo OpenKobi ainda é só no Windows.');
    const args = name ? [String(name)] : [];
    if (!args.length) return res('Qual VPN? Coloque o nome igual está em Configurações → VPN.');
    // sem shell: o nome vai como um argumento só
    execFile('rasdial', args, { windowsHide: true, timeout: 30000 }, (err) =>
      res(
        err
          ? `Não consegui conectar a VPN "${name}". Confira o nome em Configurações → VPN.`
          : `VPN "${name}" conectada.`,
      ),
    );
  });
}

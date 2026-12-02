import { app } from 'electron';
import path from 'node:path';

const LAB_ENV = ['DW_DATA', 'DW_CAPTURE', 'DW_TOOL_LOG'];

if (app.isPackaged) {
  // D6/D9: os ganchos de laboratório só valem em dev; no app instalado os dados ficam na pasta do produto.
  for (const k of LAB_ENV) Reflect.deleteProperty(process.env, k);
} else {
  // D9: em dev o app nunca usa os dados reais (%APPDATA%\Kobi ou %APPDATA%\OpenKobi). O index.ts lê DW_DATA antes do boot.
  const realKobi = path.resolve(app.getPath('appData'), 'Kobi').toLowerCase();
  const realOpenKobi = path.resolve(app.getPath('appData'), 'OpenKobi').toLowerCase();
  const dev = process.env['DW_DATA'] ?? path.join(app.getPath('appData'), 'OpenKobi-dev');
  const resolved = path.resolve(dev).toLowerCase();
  if (resolved === realKobi || resolved === realOpenKobi) {
    throw new Error('DW_DATA aponta para os dados reais do OpenKobi/Kobi; recusado.');
  }
  process.env['DW_DATA'] = dev;
}

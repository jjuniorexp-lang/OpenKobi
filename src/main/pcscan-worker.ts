/**
 * Processo filho da verificação do PC (`pcscan.js` rodava a si mesmo com `ELECTRON_RUN_AS_NODE`).
 * Segunda entrada do build do main (`out/main/pcscan-worker.js`); não importa `electron`.
 * Uso: `pcscan-worker.js scan|clean '{"dryRun":true}'` → escreve o resultado em JSON no stdout.
 */
import { createPcscan } from './services/pcscan';

const [cmd, arg] = process.argv.slice(2);
const pc = createPcscan();
(cmd === 'clean'
  ? pc.clean(JSON.parse(arg || '{}') as { dryRun?: boolean; recycle?: boolean })
  : pc.scan()
).then(
  (r) => {
    process.stdout.write(JSON.stringify(r));
    process.exit(0);
  },
  () => {
    process.stdout.write('{}');
    process.exit(1);
  },
);

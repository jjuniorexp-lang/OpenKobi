// Testes que sobem o Electron de verdade (tests/integration): compila e roda o vitest com KOBI_E2E=1.
import { spawnSync } from 'node:child_process';

const run = (cmd, args, env = {}) =>
  spawnSync(cmd, args, { stdio: 'inherit', shell: true, env: { ...process.env, ...env } }).status ??
  1;

if (run('npx', ['electron-vite', 'build'])) process.exit(1);
process.exit(run('npx', ['vitest', 'run', 'tests/integration'], { KOBI_E2E: '1' }));

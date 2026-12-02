import { cpSync, createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, extname, resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';
import { build } from 'vite';

/** Páginas do renderer já convertidas (T11.4+): cada uma é `src/renderer/pages/<nome>/index.html`. */
const PAGES = [
  'alarm',
  'immersive',
  'lock',
  'notch',
  'onboarding',
  'panel',
  'prompt',
  'queue',
  'recorder', // 4.9.21: gravador de tela (preload próprio)
  'recsel',
  'settings',
  'tasks',
  'welcome',
  'widget',
];

/**
 * Bibliotecas de terceiros em JS (face-api, vosk): entram na página por <script> clássico (como no original),
 * então o build só copia os arquivos para o lado do HTML.
 */
const COPIES: [from: string, to: string][] = [
  ['resources/face/face-api.js', 'pages/lock/face/face-api.js'],
  ['resources/face/face-api.js', 'pages/panel/face/face-api.js'],
  ['resources/vosk.js', 'pages/onboarding/vosk.js'],
  ['resources/vosk-words.js', 'pages/onboarding/vosk-words.js'],
  ['resources/vosk.js', 'pages/notch/vosk.js'],
  ['resources/vosk-words.js', 'pages/notch/vosk-words.js'],
  ['resources/vosk.js', 'pages/panel/vosk.js'],
  ['resources/vosk-words.js', 'pages/panel/vosk-words.js'],
  ['resources/jarvis-amostra.mp3', 'pages/panel/jarvis-amostra.mp3'],
  ['resources/jarvis-amostra-2.mp3', 'pages/panel/jarvis-amostra-2.mp3'],
  ['resources/jarvis-amostra-3.mp3', 'pages/panel/jarvis-amostra-3.mp3'],
  ['resources/jarvis-amostra-4.mp3', 'pages/panel/jarvis-amostra-4.mp3'],
  ['resources/logos', 'pages/panel/logos'],
  ['src/renderer/phone/phone.html', 'phone/phone.html'],
];
const copyStatic = () => ({
  name: 'kobi-copy-static',
  apply: 'build' as const,
  async closeBundle() {
    for (const [from, to] of COPIES) {
      const dest = resolve('out/renderer', to);
      mkdirSync(dirname(dest), { recursive: true });
      cpSync(resolve(from), dest, { recursive: true });
    }
    // `phone.html` carrega `/kobi.js` como script clássico; gera o bundle IIFE separado aqui
    await build({
      configFile: false,
      logLevel: 'silent',
      build: {
        outDir: resolve('out/renderer/phone'),
        emptyOutDir: false,
        lib: {
          entry: resolve('src/renderer/phone/kobi-entry.ts'),
          formats: ['iife'],
          name: 'KobiPhone',
          fileName: () => 'kobi.js',
        },
      },
    });
  },
});

/**
 * `npm run dev`: serve os mesmos arquivos que o build copia (COPIES) e deixa o websocket da recarga do Vite passar
 * pela CSP das páginas (só no servidor de dev; o build não muda).
 */
const TYPES: Record<string, string> = {
  '.js': 'text/javascript',
  '.mp3': 'audio/mpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.html': 'text/html',
};
const devStatic = () => ({
  name: 'kobi-dev-static',
  apply: 'serve' as const,
  configureServer(server: {
    middlewares: {
      use: (
        f: (
          req: { url?: string },
          res: import('node:http').ServerResponse,
          next: () => void,
        ) => void,
      ) => void;
    };
  }) {
    server.middlewares.use((req, res, next) => {
      const url = decodeURIComponent((req.url || '').split('?')[0] as string).replace(/^\//, '');
      for (const [from, to] of COPIES) {
        if (url !== to && !url.startsWith(to + '/')) continue;
        const file = resolve(from, url.slice(to.length).replace(/^\//, ''));
        if (!file.startsWith(resolve(from)) || !existsSync(file) || !statSync(file).isFile()) break;
        res.setHeader('Content-Type', TYPES[extname(file)] || 'application/octet-stream');
        createReadStream(file).pipe(res);
        return;
      }
      next();
    });
  },
  transformIndexHtml: (html: string) =>
    html.replace(/connect-src ([^;"]*)/, 'connect-src $1 ws://localhost:* http://localhost:*'),
});

export default defineConfig({
  main: {
    build: {
      rollupOptions: {
        external: ['koffi'],
        // pcscan-worker.js: processo filho da verificação do PC (ELECTRON_RUN_AS_NODE), sem `electron`
        input: {
          index: resolve('src/main/index.ts'),
          'pcscan-worker': resolve('src/main/pcscan-worker.ts'),
        },
      },
    },
  },
  preload: {
    build: {
      rollupOptions: {
        // recorder: preload das janelas do gravador de tela (T18.13), só com os canais delas
        input: {
          index: resolve('src/preload/index.ts'),
          recorder: resolve('src/preload/recorder.ts'),
        },
      },
    },
  },
  renderer: {
    root: resolve('src/renderer'),
    // Cabin: telas novas em React (TSX) + Tailwind; as antigas seguem em TS puro até serem redesenhadas
    plugins: [react(), tailwindcss(), copyStatic(), devStatic()],
    build: {
      rollupOptions: {
        input: Object.fromEntries(
          PAGES.map((p) => [p, resolve(`src/renderer/pages/${p}/index.html`)]),
        ),
      },
    },
  },
});

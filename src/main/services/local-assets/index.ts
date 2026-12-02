/**
 * Servidor local de arquivos (conversão de main.js `startVoiceServer`): `127.0.0.1`, porta aleatória, entrega
 * o modelo de voz offline (`/model.tar.gz`) e os modelos do reconhecimento de rosto (`/face/<arquivo>`) às
 * páginas do app. A porta muda a cada abertura (por isso sem cache). `voice:port` devolve a porta.
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import type { AddressInfo } from 'node:net';

export interface LocalAssetsDeps {
  /** Pasta `resources/` do app. */
  resDir: string;
  http?: Pick<typeof http, 'createServer'>;
  fs?: Pick<typeof fs, 'createReadStream'>;
}

export function createLocalAssets(d: LocalAssetsDeps) {
  const io = d.fs ?? fs;
  const web = d.http ?? http;
  let port = 0;
  let srv: http.Server | null = null;

  function start(): void {
    srv = web.createServer((req, res) => {
      const url = req.url as string;
      if (url.startsWith('/model.tar.gz')) {
        const f = path.join(d.resDir, 'voice', 'pt.tar.gz');
        res.writeHead(200, {
          'Access-Control-Allow-Origin': '*',
          'Content-Type': 'application/gzip',
          'Cache-Control': 'no-store',
        }); // a porta muda a cada abertura: sem cache para não guardar uma cópia por porta
        io.createReadStream(f)
          .on('error', () => res.end())
          .pipe(res);
        return;
      }
      // modelos do reconhecimento de rosto (proteção com rosto)
      const fm = url.match(/^\/face\/([\w.-]+)$/);
      if (fm) {
        const name = fm[1] as string;
        const f = path.join(d.resDir, 'face', 'model', name);
        res.writeHead(200, {
          'Access-Control-Allow-Origin': '*',
          'Content-Type': name.endsWith('.json') ? 'application/json' : 'application/octet-stream',
        });
        io.createReadStream(f)
          .on('error', () => res.end())
          .pipe(res);
        return;
      }
      res.writeHead(404);
      res.end();
    });
    srv.listen(0, '127.0.0.1', () => {
      port = (srv?.address() as AddressInfo).port;
    });
  }

  return { start, port: (): number => port, stop: (): void => void srv?.close() };
}
export type LocalAssets = ReturnType<typeof createLocalAssets>;

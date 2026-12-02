// Página falsa do WhatsApp Web para o teste de integração da T18.15 (roda num processo à parte porque o teste
// espera o app com spawnSync). Uso: node server.cjs <arquivo-da-porta> <arquivo-das-mensagens>
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const [portFile, gotFile] = process.argv.slice(2);
const page = fs.readFileSync(path.join(__dirname, 'page.html'));
http
  .createServer((req, res) => {
    if (req.method === 'POST' && req.url === '/got') {
      let body = '';
      req.on('data', (d) => (body += d));
      req.on('end', () => {
        fs.appendFileSync(gotFile, body + '\n');
        res.end('ok');
      });
      return;
    }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(page);
  })
  .listen(0, '127.0.0.1', function () {
    fs.writeFileSync(portFile, String(this.address().port));
  });

// Servidor MCP falso por stdio para os testes da T18.18. Uso: node stdio-server.cjs <modo> [args…]
// Modos: ok (padrão) e die (fecha ao pedir as ferramentas).
const mode = process.argv[2] || 'ok';
const send = (o) => process.stdout.write(JSON.stringify(o) + '\n');
console.log('log do conector: começando'); // linha que não é JSON
process.stderr.write('aviso no stderr\n');
let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (d) => {
  buf += d;
  let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i).trim();
    buf = buf.slice(i + 1);
    if (!line) continue;
    const m = JSON.parse(line);
    if (m.id == null) continue; // aviso (notifications/initialized)
    if (m.method === 'initialize') {
      send({
        jsonrpc: '2.0',
        id: m.id,
        result: { protocolVersion: m.params.protocolVersion, serverInfo: { name: 'Falso stdio' } },
      });
    } else if (m.method === 'tools/list') {
      if (mode === 'die') {
        process.stderr.write('erro fatal: banco não abriu\nsaindo\n', () => process.exit(3));
        continue;
      }
      if (!m.params.cursor)
        send({
          jsonrpc: '2.0',
          id: m.id,
          result: {
            tools: [
              {
                name: 'eco',
                description: 'Repete o texto',
                inputSchema: {
                  $schema: 'x',
                  type: 'object',
                  properties: { t: { type: 'string' } },
                },
              },
            ],
            nextCursor: 'p2',
          },
        });
      else
        send({
          jsonrpc: '2.0',
          id: m.id,
          result: { tools: [{ name: 'argv e env', title: 'Mostra argv' }] },
        });
    } else if (m.method === 'tools/call') {
      const a = m.params.arguments || {};
      if (m.params.name === 'eco')
        send({
          jsonrpc: '2.0',
          id: m.id,
          result: { content: [{ type: 'text', text: 'eco: ' + a.t }] },
        });
      else
        send({
          jsonrpc: '2.0',
          id: m.id,
          result: {
            content: [
              {
                type: 'text',
                text: JSON.stringify({
                  argv: process.argv.slice(3),
                  key: process.env.API_KEY || null,
                  extra: process.env.EXTRA || null,
                }),
              },
            ],
          },
        });
    } else send({ jsonrpc: '2.0', id: m.id, error: { message: 'método desconhecido' } });
  }
});

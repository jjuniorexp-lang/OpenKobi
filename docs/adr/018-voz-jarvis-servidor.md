# ADR 018: Voz J.A.R.V.I.S., servidor de voz e privacidade

Status: **aceita** (decisão do dono do projeto: a voz J.A.R.V.I.S. **entra**, com servidor próprio do dono). Libera as tarefas T19.10 e T19.11 e a compra da T19.16.

## Contexto

Na 4.9.22 a voz realista é vendida em pacotes de "falas" (créditos que não expiram). O app não fala com o provedor de voz: pede o áudio ao **servidor de licenças** do autor (D5), que usa a conta dele no Fish Audio e desconta do saldo. O pagamento passa por um link externo (o original usa o Mercado Pago, via `POST /voz/comprar`). Rotas (docs/CHANGES_4.9.22.md §7):

| Rota | Quem chama | Resposta |
|---|---|---|
| `POST /voz/conta` | `voz:conta`, polling da compra | `{ ok, chars, falas, fala }` |
| `POST /voz/comprar` | `voz:comprar` | `{ ok, link }` |
| `POST /voz/tts` | `premium.js` | áudio `mp3` em pedaços; 402 sem créditos, 403 licença, 429, 400/404 |
| `POST /sair` | `conta:sair` | `{ ok, eu? }` (tratada na T19.3, fora desta ADR) |

Cada fala envia ao servidor **o texto que o Kobi vai dizer** (tarefas, agenda, notícias, respostas da IA) e a licença deste PC.

## Decisão

**Entra, com o servidor do dono do projeto.** O servidor de voz (e a conta do provedor de voz e o meio de pagamento) fica **fora do repositório Kobi-ts** e é responsabilidade do dono. O Kobi-ts entrega o app e o contrato (`docs/SERVIDORES.md` e o `scripts/fake-voz-server.mjs`); o servidor real só precisa cumprir esse contrato. Falta o dono informar, antes de testar com o servidor real: o endereço (`licenseApi`) e os ids dos pacotes.

## O que ficou decidido e o que continua com o dono

1. **Entra ou não?** Decidido: entra. Sem servidor respondendo, a voz premium continua escondida e o Kobi fala com a voz normal.
2. **Quem opera o servidor de voz:** decidido: o dono do projeto (D5), com a própria conta do provedor de voz e o próprio meio de pagamento. Nada do autor original fica embutido: o endereço vem de `config/endpoints.json` (`licenseApi`), como a licença.
3. **Preço e pacotes:** são do servidor (o app só repassa o `pacote` escolhido e abre o `link` devolvido).

## Regras (valem agora)

- O app fala só pelo servidor; sem chave do provedor no app (ADR 017).
- **Privacidade (diferença deliberada em relação ao original):**
  - o texto só é enviado quando a voz premium está ligada e há saldo; a tela de Voz mostra um aviso claro disso;
  - os logs locais seguem como no original (`voz-premium-log.jsonl`: data, tamanho, tempo, voz e resultado; `jarvis-log.txt`: só volumes), **nunca com o texto**;
  - o cache de áudio (`voz-premium-cache`) guarda o áudio de frases pessoais: no Kobi-ts tem limite de tamanho, botão de limpar nas Configurações e é apagado ao sair da conta.
- O app é testado contra um servidor falso local (`scripts/fake-voz-server.mjs`), que também serve de especificação para o servidor real.
- `docs/SERVIDORES.md` ganha as rotas `/voz/*` com o contrato exato.

## Consequências

- A F19 inteira avança, incluindo T19.10 e T19.11, que são testadas só contra o servidor falso até o dono ter o servidor real.
- O `Protocolo Despertar` continua valendo com a voz normal do Kobi quando a premium falha ou não há saldo (o original já cai na voz padrão).

# Servidores do Kobi-ts: especificação

O Kobi 4.9.8 (e a 4.9.21, F18) conversa com um servidor de licenças e suporte e com um feed de atualização. Este documento descreve **o que o app chama, o método HTTP, o formato do pedido e da resposta**, tirado do código original (`license.js`, `main.js`, `updater.js`, `src/panel.js`, `src/activate.html`). É a especificação para montar os servidores próprios (D5, ADR 005).

Nada aqui é do autor original: só os contratos que o app espera.

## Configuração do app

`config/endpoints.json` (fora do git; modelo em `config/endpoints.example.json`):

| Campo | O que é | Sem valor |
|---|---|---|
| `licenseApi` | URL base do servidor de licenças/suporte, sem barra final (ex.: `https://licencas.seudominio.com`). `https://`; `http://` só para `localhost` | todos os recursos da tabela abaixo ficam "fora do ar" |
| `updateFeed` | URL do `latest.json` | "Servidor de atualizações ainda não configurado." |
| `updatePage` | página mostrada quando o feed não traz `page` | o botão não abre nada |
| `checkoutUrl` | página de compra (abre no navegador); também é a **origem aceita** para o `link` devolvido pelo servidor | "Comprar" não abre nada |
| `licensePublicKey` | chave pública Ed25519 das licenças (PEM, DER SPKI em base64/hex, ou 32 bytes crus em base64/hex) | ver ADR 013 (pendente) |
| `revokedLaunchIds` | ids de chave (12 hex) que não valem mais | lista vazia |
| `chromeExtId` | id (32 letras `a-p`) da extensão "Kobi no Chrome" (`Origin: chrome-extension://<id>`) | ponte local (`127.0.0.1:47831`) recusa tudo (`403`) |

Em dev (app não empacotado) as variáveis de ambiente sobrescrevem o arquivo: `KOBI_LICENSE_API`, `KOBI_UPDATE_FEED`, `KOBI_UPDATE_PAGE`, `KOBI_CHECKOUT_URL`, `KOBI_LICENSE_PUBLIC_KEY`, `KOBI_REVOKED_LAUNCH_IDS` (separados por vírgula), `KOBI_CHROME_EXT_ID` e `KOBI_ENDPOINTS_FILE` (outro caminho para o arquivo).

## Convenções gerais

- Corpo e resposta em JSON (`content-type: application/json`), exceto `/stt` (áudio na ida).
- Tempo limite do app: 12 s por chamada (licença e suporte), 12 s no feed.
- Licença (4.9.21): cada chamada vai primeiro pela conexão do sistema (`electron.net.fetch`: proxy e certificados do Windows, passa por antivírus que inspecionam HTTPS e proxies de empresa) e, se falhar, pelo `fetch` do Node. Só vira "sem internet" se as duas falharem.
- `device` é o **hash do computador**: `sha256("kobi-dev:" + MachineGuid)` em hex, 32 primeiros caracteres. O servidor nunca recebe o número real.
- `id` é o id da licença: **12 caracteres hexadecimais** (os 6 primeiros bytes da chave).
- Erros: o app lê `error` no corpo. Os valores que ele entende estão em cada endpoint. HTTP `429` é tratado como `"wait"` (muitas tentativas).
- No cliente de suporte (`kobiApi`, `main.js`): resposta `2xx` → o JSON como veio; resposta não `2xx` → `{ error: <corpo.error> | "wait" (se 429) | "erro" }`; falha de rede ou tempo esgotado → `{ error: "offline" }`.

## Resumo

| Rota | Método | Quem chama | Para quê |
|---|---|---|---|
| `/activate` | POST | `license.fromEmail` | e-mail da compra → chave da pessoa |
| `/bind` | POST | `license.bindKey` | registrar uma chave digitada neste computador |
| `/check` | GET | `license.status`, `license.isRevoked` | conferir revogação, computador e assinatura |
| `/` (HTTP simples) | GET | diagnóstico da licença | ler o cabeçalho `Date` (relógio do PC errado) |
| `/avisos` | GET | `news:get` | avisos da equipe |
| `/suporte/ler` | POST | `sup:read` | conversa de suporte |
| `/suporte/enviar` | POST | `sup:send` | mandar mensagem |
| `/grupo` | POST | `grupo:check` | a compra inclui o grupo? |
| `/conta` | POST | `conta:get` | dados da conta |
| `/cancelar` | POST | `conta:cancelar` | cancelar a assinatura mensal |
| `/sair` | POST | `conta:sair` | remover um PC da licença (4.9.22) |
| `/stt` | POST | `sttOne("kobi")` | reconhecimento de fala na nuvem |
| `/voz/conta` | POST | `voz:conta`, polling da compra | saldo de falas da voz J.A.R.V.I.S. (4.9.22) |
| `/voz/comprar` | POST | `voz:comprar` | link de pagamento de um pacote de falas |
| `/voz/tts` | POST | `premium:speak`, pré-geração | áudio da fala, em pedaços |
| `/mapa` | GET (página) | botão no painel | mapa de atualizações (site) |
| `/suporte` | GET (página) | botão no painel | site de suporte |
| `latest.json` | GET | `updater.check` | feed de atualização |

## Licença

### Formato da chave (o app valida sozinho, sem servidor)

`KOBI-` + grupos de 6 caracteres separados por `-` (base32, alfabeto `0123456789ABCDEFGHJKMNPQRSTVWXYZ`). Decodificada: **6 bytes de id + 64 bytes de assinatura Ed25519** (70 bytes). A assinatura cobre os bytes `"kobi1:"` + os 6 bytes do id, e é conferida com `licensePublicKey`. Ao digitar, o app aceita minúsculas, ignora o prefixo `KOBI`, hífens e espaços, e troca `I`/`L` por `1` e `O` por `0`.

O servidor precisa **assinar** as chaves com a chave privada correspondente (não existe `sign` no app, §7.1).

### `POST /activate`

Pedido: `{ "email": "pessoa@exemplo.com", "device": "<hash>" }`

Resposta de sucesso (`200`): `{ "key": "KOBI-XXXXXX-...-XXXXXX" }`. O app confere a assinatura de `key` antes de aceitar; chave inválida conta como `notfound`.

Falha: `error` ∈ `"revoked"` (compra reembolsada), `"devices"` (já em todos os computadores que a compra permite), `"notfound"` (padrão para qualquer outro erro); HTTP `429` → `"wait"`. Sem rede: `"offline"` ou `"relogio"` (ver abaixo).

Com `error: "devices"` (4.9.21), o servidor pode mandar também:

| Campo | Tipo | Uso no app |
|---|---|---|
| `limite` | número | quantos computadores a compra permite (padrão 2), mostrado na mensagem |
| `extras` | `[{ "n": <número de PCs>, "url": "<link de compra>" }]` | um botão "+n PC(s) · R$ n×25,00" por item; o clique abre `url` no navegador |

O app só abre um link de `extras` se ele for `https://` e tiver **a mesma origem de `checkoutUrl`** (D5); fora disso o botão não faz nada. Sem nenhum item, a tela mostra o contato do Instagram.

**Diagnóstico "sem internet" (4.9.21).** Quando as duas conexões falham, o app responde `"relogio"` em vez de `"offline"` se: o erro for de certificado fora da validade (`CERT_DATE_INVALID`, `CERT_NOT_YET_VALID`, `CERT_HAS_EXPIRED`); ou um `GET` por **HTTP simples** em `licenseApi` com `https:` trocado por `http:` + `/` (sem seguir redirecionamento, 6 s) trouxer um cabeçalho `Date` mais de 10 minutos diferente do relógio do PC. O servidor só precisa responder qualquer coisa com `Date` nessa rota HTTP; o pedido não leva dado nenhum da pessoa. A tela mostra "Acertar relógio", que abre o ajuste de data e hora do sistema.

Mensagens do app por motivo (tela de ativação): `notfound`, `revoked`, `offline`, `relogio`, `key` (não ativou com esse e-mail), `bademail` (texto não parece e-mail), `devices`, `wait`, `launch`, `noserver`, `expired`. Desde a 4.9.21 a tela ativa **só pelo e-mail** (o campo da chave saiu); as frases que citavam o serviço de pagamento do autor dizem "da compra" (D5).

### `POST /bind`

Pedido: `{ "id": "<12 hex>", "device": "<hash>" }`

`200` → vale. Outro status → falha com os mesmos motivos de `/activate`. A chave só entra em até **2 computadores**. Sem `licenseApi` o app **aceita** a chave digitada (só a assinatura vale).

### `GET /check?id=<12 hex>&dev=<hash>`

`200` com corpo JSON; qualquer outro status ou falha de rede é lido como "sem internet" (a licença continua valendo). Campos que o app usa:

| Campo | Tipo | Efeito |
|---|---|---|
| `revoked` | boolean | `true`: licença trocada para `{revoked:true}` e o app reinicia na tela de ativação |
| `foreign` | boolean | `true`: chave usada num computador que não é dela; mesmo efeito de `revoked` |
| `plano` | `"mensal"` \| outro | `"mensal"` liga a verificação de vencimento |
| `ate` | número (ms desde 1970) | vencimento da assinatura mensal |
| `expired` | boolean | assinatura vencida: licença vira `{...l, expired:true, link}` e reinicia pedindo para assinar |
| `link` | string | link de pagamento; só é aberto se começar com a origem de `checkoutUrl` |
| `unknown` | boolean | 4.9.21: o servidor não conhece a chave (antiga ou feita fora da compra). A licença vira `{legacy:true, email}` e o app reinicia na tela de ativação pedindo o e-mail da compra |

O app chama `/check` ao abrir e a cada 30 minutos. Com `plano:"mensal"`, sem conseguir conferir, vale até **10 dias depois** de `ate`.

**Licença `legacy` (4.9.21).** Não vale mais: quem usava o Kobi antes da versão paga (ou tinha uma chave que o servidor marcou como `unknown`) ativa pelo e-mail da compra (`/activate`). O app não chama `/check` para uma licença `legacy`.

## Avisos, suporte e conta

Todos usam o `kobiApi` descrito acima. `supAuth` = `{ "id": "<id da licença>", "device": "<hash>" }`.

### `GET /avisos`
Resposta: `{ "avisos": [ { "id", "titulo", "text", "at", "link"? } ] }`. `at` em ms; `link` abre no navegador se for `https://`. O app guarda os 50 primeiros ids como vistos.

### `POST /suporte/ler`
Pedido: `supAuth`. Resposta: `{ "msgs": [ { "de": "kobi" | outro, "text", "at" } ] }` (`de:"kobi"` = equipe; qualquer outro valor = a própria pessoa). Erros entendidos: `"licenca"` (ativar com e-mail), `"wait"`, `"offline"`.

### `POST /suporte/enviar`
Pedido: `{ ...supAuth, "text": "<até 2000 caracteres>" }`. Resposta: o mesmo formato de `/suporte/ler` (`{ "msgs": [...] }`). Erros: `"licenca"`, `"wait"`, `"texto"`, `"offline"`.

### `POST /grupo`
Pedido: `supAuth`. Resposta: `{ "comprou": true }`, ou `{ "comprou": false, "link": "<url de compra>" }`. Erro `"licenca"`.

### `POST /conta`
Pedido: `supAuth`. Resposta: `{ "plano": "mensal"|…, "ate": <ms>, "compraEm": <ms>, "cancelou": boolean, "grupo": boolean }` (todos opcionais). Em caso de erro, `{ "error": "..." }`.

4.9.22: o pedido ganha `name` (este PC, ex.: `"DESKTOP-AB12 · Windows"`, até 28 letras do nome + sistema) e a resposta pode trazer `limite` (PCs permitidos), `pcs` (em uso) e `pcsList: [{ k, nome, visto, este }]` (`k` = id do PC, `visto` = ms do último uso, `este` = é o PC que perguntou), que alimentam "Computadores conectados".

### `POST /sair`
Pedido: `supAuth` + `alvo` (o `k` de outro PC da lista; sem `alvo`, remove o PC que chamou). Resposta: `{ "ok": true, "eu": boolean }`; `eu:false` = foi outro PC. Se este PC saiu (`ok` e `eu !== false`), o app grava a licença como `{ removed: true }`, reabre em 1,8 s na tela de ativação e mantém tarefas e memórias.

### `POST /cancelar`
Pedido: `supAuth`. Resposta de sucesso: `{ "ok": true, "ate": <ms>, "auto": boolean }`. `auto:false` = o pedido foi só registrado (cancelamento manual); o app avisa o usuário.

## Voz na nuvem

### `POST /stt`
Corpo: o WAV cru (16 kHz, 16 bits, mono), `content-type: audio/wav`. Cabeçalhos: `x-kobi-id` (id da licença), `x-kobi-dev` (hash do computador), `x-kobi-prompt` (texto de orientação, `encodeURIComponent`, até 500 caracteres), `x-kobi-name` (nome do assistente, `encodeURIComponent`, até 30). Só licenças com `id`, não `legacy` e não revogadas usam este provedor.

Resposta: `{ "text": "<transcrição>", "conf": <0..1> }`. `conf` vira o log da certeza média. Tempo limite configurado pelo chamador. Status não `2xx` é erro do provedor (`429` = limite de uso; o app para de insistir por um tempo).

## Voz premium J.A.R.V.I.S. (4.9.22; ADR 017 e 018)

A voz realista é vendida em pacotes de "falas" (créditos que não expiram). O app **nunca** fala com o provedor da voz: pede o áudio a este servidor, que usa a conta dele no provedor e desconta do saldo. O servidor, a conta do provedor e o meio de pagamento são do dono do projeto e ficam fora deste repositório; basta cumprir este contrato. O endereço é o mesmo `licenseApi`. Sem servidor (ou sem saldo), a voz premium fica escondida/falha em silêncio e o Kobi fala com a voz normal.

Todas as rotas são `POST`, com `supAuth` no corpo (`{ "id": <id da licença>, "device": <hash do PC> }`). Licença desconhecida: `403`.

**Privacidade.** Cada fala envia ao servidor **o texto que o Kobi vai dizer** (tarefas, agenda, notícias, respostas da IA). O servidor decide o que guarda; o app não guarda o texto em log nenhum, e o cache de áudio local tem limite (1.500 frases e 150 MB), botão de limpar e é apagado ao sair da conta.

### `POST /voz/conta`
Resposta: `{ "ok": true, "chars": <saldo em caracteres>, "falas": <saldo em falas>, "fala": <caracteres de uma fala> }`. Licença desconhecida: `403` (o app mostra `licenca`); falha de rede: `offline`.

### `POST /voz/comprar`
Corpo extra: `{ "pacote": "<id do pacote>" }` (o app só repassa o que a pessoa escolheu; o preço é do servidor). Resposta: `{ "ok": true, "link": "https://…" }` ou `{ "ok": false, "error": "<motivo>" }`. O app só abre o `link` se for `https` **e** de uma origem confiável: a do `licenseApi`, a do `checkoutUrl` ou `mercadopago.com[.xx]`. Depois de abrir, o app chama `/voz/conta` a cada 5 s por 20 min; quando `chars` sobe, liga o J.A.R.V.I.S. e avisa "Voz do J.A.R.V.I.S. liberada!".

### `POST /voz/tts`
Corpo extra: `{ "text": <até 520 caracteres, espaços juntos>, "voice": "<nome da voz, padrão \"jarvis\">", "speed": <0,5 a 2>, "pre": true? }`. `pre:true` = pré-geração da rotina (pode esperar na fila). A tradução de `voice` para a voz do provedor é do servidor (o app só manda o nome).

Resposta `200`: o áudio `audio/mpeg` (MP3) **em pedaços** (`transfer-encoding: chunked`), com o cabeçalho `x-custo: <caracteres cobrados>` (o app atualiza o saldo na tela). Tempo: sem o primeiro pedaço em **4 s** (30 s com `pre`) ou parado por esse tempo no meio, o app desiste e fala com a voz normal. Erros: `402` créditos esgotados · `403` licença · `429` fila cheia (a pré-geração tenta de novo até 4 vezes) · `400`/`404` voz não encontrada · outro status → "o servidor respondeu N".

### Servidor falso (a especificação executável)
`scripts/fake-voz-server.mjs` implementa tudo isto na memória (licença `LIC1:DEV1`, saldo e pacotes configuráveis, modos `lento`, `parado`, `lotado`, `quebrado` e `sem-audio`, e `POST /fake/pagar` para simular o pagamento). É o servidor que os testes (`tests/integration/premium.test.ts`) usam.

```powershell
node scripts/fake-voz-server.mjs --port 8790 --licenca LIC1:DEV1 --saldo 3000
$env:KOBI_LICENSE_API = "http://127.0.0.1:8790"   # o app passa a usar este servidor
```

## Páginas do site

`GET {licenseApi}/mapa` (sugestões e votos) e `GET {licenseApi}/suporte` (site de suporte, para quem não ativou com e-mail) são abertas no navegador do usuário. O app não lê o conteúdo.

## Atualização

### `latest.json` (em `updateFeed`)
O app acrescenta `?t=<ms>` (ou `&t=`) para evitar cache.

```json
{
  "version": "4.9.9",
  "macVersion": "4.9.9",
  "date": "2026-12-01",
  "url": "https://seudominio.com/Kobi-Setup-4.9.9.exe",
  "sha512": "<hash sha512 em hex (128 chars) ou base64>",
  "urlMacArm64": "https://seudominio.com/Kobi-4.9.9-arm64.dmg",
  "macArm64Sha512": "<hash sha512 em hex ou base64>",
  "urlMacX64": "https://seudominio.com/Kobi-4.9.9-x64.dmg",
  "macX64Sha512": "<hash sha512 em hex ou base64>",
  "linuxVersion": "4.9.9",
  "urlLinux": "https://seudominio.com/Kobi-4.9.9.AppImage",
  "linuxSha512": "<hash sha512 do AppImage em hex ou base64>",
  "page": "https://seudominio.com/",
  "notes": ["Novidade 1", "Novidade 2"]
}
```

- `version` é comparada com a versão do app por números separados por ponto (a maior vence). No Mac vale `macVersion`, se existir. No Linux vale **só** `linuxVersion` (4.9.21): sem ela, não há atualização para Linux.
- `url` (Windows) precisa ser `https://`; o app baixa o instalador para a pasta temporária, confere o hash (`sha512` ou `sha256` obrigatório) e a assinatura Authenticode do executável antes de executar. No Mac usa `urlMacArm64` ou `urlMacX64` (conforme a arquitetura) com hash obrigatório (`macArm64Sha512`/`macArm64Sha256` ou `sha512`/`sha256`); sem URL, abre `page`.
- Linux (4.9.21, ADR 015): rodando como AppImage (variável `APPIMAGE`), o app baixa `urlLinux` para `<AppImage>.novo`, confere o hash (`linuxSha512` ou `linuxSha256` **obrigatório**; o `sha512` geral é o do instalador do Windows e não vale para o AppImage), marca como executável, troca o arquivo e abre de novo. Instalado pelo `.deb` (sem `APPIMAGE`) ou sem `urlLinux`, abre `page`.
- Mac (4.9.21): o app troca o `.app` sem apagar o velho antes (copia ao lado e renomeia); se o macOS barrar, devolve o velho, abre o `.dmg` e mostra como arrastar para Aplicativos. Log em `~/Library/Logs/kobi-update.log`.
- `notes` aparece na notificação e na tela de atualizações.

## O que o servidor NÃO precisa fazer

- **Placar de futebol (F20, 4.9.25):** o app chama a API pública da ESPN direto (`site.api.espn.com` e `site.web.api.espn.com`, sem chave; endereços em `shared/endpoints.ts`). Só vai o nome do time.


- Receber chaves de API do usuário (IA, Spotify, e-mail): ficam só no computador.
- Receber dados de tarefas, chat ou música.
- A rota da Loja da 4.9.21 (`/loja/conta`): a Loja fica fora do Kobi-ts (ADR 016).

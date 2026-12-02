# ADR 005: Licença, updater e servidores do autor original

Status: aceita

## Contexto

O Kobi 4.9.8 depende de serviços do autor original: licenças (`/activate`, `/bind`, `/check`), STT na nuvem (`/stt`), avisos, suporte, grupo, conta, cancelamento, feed de atualização (`latest.json`) e checkout. O direito de reconstruir e usar o código está **confirmado**: há autorização do autor original (PLANO §8).

## Decisão

O Kobi-ts **aponta para servidores do próprio dono do projeto**. Nenhuma URL, host ou chave do autor original fica embutida no código do Kobi-ts.

- Os endpoints e a chave pública de licença vêm de `config/endpoints.json`, que **não vai para o git** (há um `config/endpoints.example.json` versionado, com os campos vazios).
- Em dev, variáveis de ambiente (`KOBI_LICENSE_API`, `KOBI_UPDATE_FEED`, ...) sobrescrevem o arquivo.
- Sem configuração, cada recurso se comporta como o original quando o servidor está fora do ar: `kobiApi` devolve `{ error: "offline" }`, o updater não acha atualização, o checkout não abre. Nada quebra.
- A verificação Ed25519 da licença usa a `licensePublicKey` da configuração, nunca a chave embutida do original.
- `docs/SERVIDORES.md` especifica cada endpoint (o que o app chama, método, pedido e resposta), para montar os servidores.
- O comportamento **sem chave pública configurada** é definido no ADR 013.

## Consequências

- `shared/endpoints.ts` deixa de listar os hosts do autor; o código legado que ainda os contém (`license.js`, `updater.js`, `package.json`) é limpo quando o serviço é convertido na F5.
- Os dados do usuário que apontam para o servidor do autor (licença já gravada no `data.json`) não valem nos servidores novos: é preciso reativar.

## Quando se aplica

F5 (T5.0, T5.4, T5.5), F9 (T9.1) e F17 (T17.1, T17.2).

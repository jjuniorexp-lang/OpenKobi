# ADR 016: Loja e inventário fora do Kobi-ts

Status: aceita

## Contexto

A 4.9.21 traz uma Loja de itens para vestir o Kobi:
- `inventory.js`;
- `src/loja/index.html`;
- `src/loja-itens.js`;
- os canais `inv:*`;
- um servidor local em `127.0.0.1:47827`;
- a rota `POST /loja/conta` no servidor de licenças.

Ela só aparece para o e-mail do autor original (`OWNERS`) ou com `KOBI_INV=1`, e o próprio código diz que ainda vai para o servidor. Ninguém além do autor a vê na 4.9.21.

## Decisão

A Loja, o inventário e a rota `/loja/conta` ficam **fora** do Kobi-ts.

- Os 7 canais `inv:*` e os 7 métodos `window.api` (`invGet`, `invSync`, `invOpen`, `invEquip`, `invEquipMany`, `invTest`, `invLoja`) **não** entram no `shared/ipc.ts`.
- Nada de `OWNERS`, `kobi-inventario.json`, servidor local da loja ou `src/loja*`.
- A rota `/loja/conta` não entra em `docs/SERVIDORES.md`.
- O teste de contrato da F18 lista esses canais como "fora do escopo (ADR 016)", para a diferença em relação ao preload da 4.9.21 ser explícita e não um esquecimento.

## Consequências

- O contrato da F18 tem 40 − 7 = 33 `handle` novos e 52 − 7 = 45 métodos `window.api` novos. Os 10 `on` não mudam: nenhum é da Loja.
- O que a Loja faria aparecer para o usuário comum não existe na 4.9.21, então não há diferença visível na paridade.
- Se a Loja for lançada para todos numa versão futura, a decisão é revista numa fase própria.

# ADR 004: Suporte a macOS

Status: aceita

## Decisão

Manter o código Mac convertido atrás de `src/main/platform/mac`, **sem teste manual**. Só o Windows é testado. Os testes automatizados (unidade, diferencial, contrato) rodam no código das duas plataformas onde não dependem do sistema.

## Consequências

- `platform/index.ts` escolhe `win` ou `mac` uma vez, no boot.
- O que for específico do Mac (`mac.js`: `osascript`, `say`, `ioreg`, `hdiutil`) é convertido com paridade de código, mas nada impede que esteja quebrado: não há como garantir sem teste.
- Se um dia o Mac virar alvo de verdade, é uma fase própria (teste manual, empacotamento `.dmg`, notarização).

## Quando se aplica

F5 em diante.

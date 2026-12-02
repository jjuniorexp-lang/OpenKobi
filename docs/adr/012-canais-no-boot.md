# ADR 012: Canais registrados no boot normal e na tela de ativação

Status: aceita

## Contexto

A F4 assumiu que "depois da licença" são registrados os 124 canais. O teste com o Electron em execução (T4.4) mostrou outra coisa no original.

## Decisão

- **Boot normal (licença válida): 121 canais.**
- **Só com a tela de ativação aberta: `license:activate`, `license:buy` e `license:quit`** (registrados dentro de `openActivate()`, com uma guarda para não repetir).
- Sem licença, o app registra apenas `license:open` (no carregamento do módulo) e, quando a tela de ativação abre, os três acima: 4 canais.
- O Kobi-ts mantém exatamente esse comportamento, e `tests/integration/ipc-parity.test.ts` (`npm run test:app`) o verifica contra o `main.js` original.

## Quando se aplica

F5 em diante (o serviço de licença da T5.4 e, depois, o boot da T10.6).

# ADR 006: Ganchos de teste no produto

Status: aceita

## Decisão

Manter `DW_DATA` e `DW_TOOL_LOG` só em dev; mover a captura (`DW_CAPTURE`) para `tests/visual`; remover `DW_JS`.

**Acrescentado na F4:** `KOBI_TEST_IPC_DUMP` (com `KOBI_TEST_IPC_WAIT_MS`) é aceito. Ele grava a lista de canais IPC registrados num arquivo e encerra o app, e só funciona fora do app empacotado (`!app.isPackaged`). É usado por `tests/integration/ipc-parity.test.ts`. Está em `src/main/legacy-bridge.ts` e acompanha o boot na T10.6.

## Quando se aplica

Antes da F10.

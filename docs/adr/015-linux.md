# ADR 015: Suporte a Linux

Status: aceita

## Decisão

Converter o código Linux da 4.9.21 (`linux.js` e os ramos `process.platform === "linux"` em `volume.js`, `music.js`, `features.js`, `pcscan.js`, `license.js`, `updater.js`, `main.js`) para `src/main/platform/linux`, **sem teste manual**, igual ao macOS (ADR 004). Só o Windows é testado.

## Consequências

- `platform/index.ts` passa a escolher `win`, `mac` ou `linux` uma vez, no boot.
- As ferramentas do sistema (`playerctl`, `pactl`/`amixer`, `xdg-open`, `loginctl`, `systemctl`, `pkill`, `gio`, `/etc/machine-id`) entram com paridade de código; se faltarem, o recurso fica quieto, como no original.
- Os testes automatizados (unidade, diferencial, contrato) cobrem o código Linux onde não dependem do sistema, por exemplo o parse da saída do `pactl` e do `playerctl`.
- O updater do AppImage segue a verificação de hash do Kobi-ts (T17.2) e não o original, que baixa e troca o arquivo sem conferir.
- Empacotamento Linux (AppImage e `.deb`) não entra na F18. Se um dia o Linux virar alvo de verdade, é uma fase própria.

## Quando se aplica

F18 em diante.

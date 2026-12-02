# ADR 020: escopo da F20 (Kobi 4.9.23 a 4.9.25)

Status: **aceita** (decisão do dono do projeto: as 8 recomendações do `TASKS.md` F20).

## Contexto

Depois da paridade com a 4.9.22 saíram a 4.9.23, a 4.9.24 e a 4.9.25 (`docs/CHANGES_4.9.23.md` e `docs/CHANGES_4.9.25.md`). Parte já foi trazida como correção (BUGS #46 a #49). O resto vira a fase F20, com o oráculo na extração da 4.9.25 (git `c988750`), que contém a 4.9.24.

## Decisões

| # | Assunto | Decisão |
|---|---|---|
| D20.1 | Otimizar PC | **Não agora.** Muda o registro, instala drivers e não cria ponto de restauração. Se um dia entrar: ponto de restauração antes de tudo, um comando validado por canal e teste num PC que não seja o principal, em tarefas próprias |
| D20.2 | Barra flutuante | **Fora.** Baixa um instalador do autor original e o executa em silêncio sem conferir hash nem assinatura (D5) |
| D20.3 | Chamado por voz gravada | **Entra, cifrado.** A assinatura da voz é dado biométrico: fica cifrada com o `safeStorage`, nunca em texto puro no `data.json`, e há botão para apagar |
| D20.4 | Frases prontas e entalho J.A.R.V.I.S. | **Só com origem do dono:** o pacote de áudio vem do servidor de voz dele (como na ADR 018). Sem pacote, o app se comporta como hoje |
| D20.5 | Vídeos do Instagram | **Entra, com proteção:** o arquivo de cookies fica legível só pelo usuário, é apagado ao terminar, no erro e na abertura do app, e há botão para sair do Instagram |
| D20.6 | `voz-log.txt` | **Só o estado da escuta**, sem texto falado pela pessoa nem respostas |
| D20.7 | Limpeza de temporários | **Continua em 7 dias** (a 4.9.25 usa 1 dia). Diferença intencional |
| D20.8 | Página quando a atualização falha | **A do dono** (`config/endpoints.json`); sem ela, só a mensagem de erro. Nunca a do autor |

## Fechamento da F20.G (T20.25 e T20.26)

Com a F20.F feita, o dono decidiu fechar a F20.G **sem código**: o Otimizar PC (D20.1) e a Barra flutuante (D20.2) ficam fora do Kobi-ts. O app não tem os canais `pcopt` e `dockbar`, o item "Barra" no painel nem as notas deles no histórico de versões. Se o Otimizar PC voltar a ser pedido, valem as condições da D20.1, numa fase nova.

## Regras da fase

- As correções da F16 e os BUGS #46 a #49 continuam valendo; cada diferença é marcada como intencional no teste, com o número do bug.
- Canal IPC novo tem `zod` e só as páginas que o chamam no original podem usar.
- Cabin (ADR 019): a fase traz o comportamento; telas já em React continuam em React, o redesenho das outras é outra fase.
- O `cabin-rust` usa o commit `8e2fcd4` como referência; o que a F20 mudar entra lá depois, por decisão do dono.

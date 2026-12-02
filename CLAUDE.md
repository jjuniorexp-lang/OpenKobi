# OpenKobi

Projeto: aplicativo desktop em Electron 33.2.1 + TypeScript (ADR 019: identidade **Cabin**, evolução sobre a base reconstruída até `paridade-4.9.25`).

## Caminhos
- Projeto: raiz deste repositório (`OpenKobi`)
- Dados de dev: `%APPDATA%\OpenKobi-dev`
- **Nunca** ler nem escrever em `%APPDATA%\Kobi` nem `%APPDATA%\OpenKobi` (dados reais do usuário).

## Regras de trabalho
- Antes de cada commit: `npm run typecheck`, `npm run lint` e `npm test` passando. O hook de pre-commit (`simple-git-hooks`, `npm install` o reinstala) roda os três e bloqueia o commit; não use `--no-verify` nem `SKIP_SIMPLE_GIT_HOOKS`.
- Se a suíte já estiver vermelha ao começar, pare e avise antes de qualquer commit.
- Decisões arquiteturais em `docs/adr/`, segurança em `docs/SEGURANCA.md` e contrato de servidores em `docs/SERVIDORES.md`.

## Regras de código
- TypeScript `strict`. Sem `any` no código próprio (exceto declarações de bibliotecas de terceiros). Use `unknown` + validação (`zod` nas fronteiras).
- `shared/` não importa `electron`, `main/`, `preload/` nem `renderer/`.
- O renderer só fala com o main por `window.api`, tipado por `src/shared/ipc.ts`.
- O estado só muda pelo `store` (`dispatch` ou métodos explícitos), nunca por mutação direta.
- Código de plataforma só em `src/main/platform/`.
- Serviços recebem dependências pelo construtor (`container.ts`); nada de service locator global.
- Sem `catch {}` vazio: trate o erro ou registre com o logger e um comentário com o motivo.
- Telas redesenhadas (Cabin, ADR 019): componentes React (`.tsx`) + Tailwind com os tokens em `src/renderer/shared/cabin/theme.css` (nada de cor solta) e peças comuns em `src/renderer/shared/cabin/`.

## Ambiente
- Electron fixo em 33.2.1. Se `node_modules\electron\dist\electron.exe` não existir depois de `npm install`, rode `scripts\fix-electron.ps1`. Não aprove scripts no npm e não mude a configuração global do npm ou do git.
- Em dev: `appUserModelId = com.openkobi.dev` e nome do autostart `OpenKobi-dev`. **Nunca** escrever `com.kobi.app` ou `com.openkobi.app` no registro durante testes/dev. Ao fim de cada fase, confira `HKCU\Software\Microsoft\Windows\CurrentVersion\Run\com.kobi.app`: ele deve apontar para `%LOCALAPPDATA%\Programs\Kobi\Kobi.exe --hidden`.
- Arquivos em UTF-8 sem BOM (o PowerShell estraga acentos com facilidade; confira antes do commit).
- Nunca imprima chaves, tokens ou senhas em log, teste ou resposta.
- Commits com `-c user.name="Junior" -c user.email="dev@local"` se o git não tiver identidade configurada.

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

Rules:
- When graphify-out/graph.json exists, run `graphify query "<question>"` before your first grep, search or source-file read for a codebase question, and put this rule in every subagent prompt that explores code. Read raw files only for lines the graph or an earlier read already located. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).
- A committed graphify-out/graph.json is rewritten whole on every build, so a large diff to it in a pull request is expected. Do not flag it as churn or suggest skipping the graph rebuild or its hooks.

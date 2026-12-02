# ADR 014: Kobi 4.9.21 na fase F18

Status: aceita

## Contexto

O Kobi original saiu na 4.9.21 (13 versões depois da 4.9.8), quando o Kobi-ts estava terminando a paridade com a 4.9.8. As mudanças estão em `docs/CHANGES_4.9.21.md`: o código passou de 39.270 para 50.898 linhas (+30%), o IPC e o `window.api` só ganharam canais (nenhum saiu), `apply()` e `DEFAULT_SETTINGS` não mudaram, as dependências e o Electron (33.2.1) são os mesmos.

## Decisão

1. **Primeiro fechar a paridade com a 4.9.8** (T15.1, T15.4, T17.4) e marcar com a tag git `paridade-4.9.8`. A 4.9.8 é a referência até essa tag.
2. **Depois, uma fase nova F18** traz a 4.9.21. O oráculo da F18 é `%USERPROFILE%\Documents\Kobi-source-extract-4.9.21\extracted` (somente leitura, git `5e120d5`).
3. **Escopo da F18:** todas as funções novas da 4.9.21:
   - gravador de tela;
   - gaveta do entalho (com yt-dlp e ffmpeg);
   - IAs do PC (Claude Code, Codex, Gemini CLI);
   - conexões MCP;
   - WhatsApp Web;
   - modo imersivo;
   - Perplexity;
   - rotinas por voz;
   - vários pedidos numa frase;
   - as 5 ferramentas novas da IA (`criar_rotina`, `adicionar_na_rotina`, `apagar_rotina`, `listar_rotinas`, `navegador`) e os comandos novos do `simpleIntent`;
   - o que mudou nas telas (`notch`, `panel` e demais), na licença, no updater, no tts, no e-mail e em `platform/`.
4. **Fora do escopo:** a Loja e o inventário (ADR 016). O Linux entra sem teste manual (ADR 015).

## Regras da F18

- **As correções da F16 continuam valendo.** Os bugs do `BUGS.md` que ainda existem na 4.9.21 não voltam. Nos testes diferenciais contra a 4.9.21, essas diferenças ficam marcadas como intencionais, com o número do bug.
- **#20 e #21 do `BUGS.md` mudaram na 4.9.21** e são reavaliados na F18:
  - #20: o `volume.js` agora tem três formas (Windows, Mac, Linux);
  - #21: mais 8 campos de `settings` sem padrão.
- **Segurança da F16 desde o começo** nas funções novas:
  - downloads verificados (hash e origem);
  - segredos cifrados com `safeStorage` (tokens MCP, sessão do WhatsApp);
  - confirmação real na interface para ações destrutivas e para ações pedidas pelas IAs do PC;
  - validação `zod` e checagem do remetente nos canais novos.
- **Diferenças deliberadas em relação à 4.9.21** (todas anotadas em `PARIDADE.md`):
  - yt-dlp e ffmpeg só rodam depois de conferir o hash e a origem; o original baixa e executa sem conferir;
  - as ferramentas MCP têm permissão própria em `settings.ai.perms` (`mcp`), **desligada por padrão**; no original, ficam ligadas se houver conectores;
  - os tokens dos conectores MCP ficam cifrados, e não em texto puro no `data.json`.
- Strings visíveis continuam idênticas às da 4.9.21.

## Consequências

- O oráculo de `tests/oracle/` ganha uma segunda cópia (4.9.21) para os testes diferenciais da F18; os testes da 4.9.8 continuam valendo até a tag.
- A captura visual da F18 (F18.G) é refeita contra a 4.9.21.
- Os servidores ganham campos novos (`docs/SERVIDORES.md`, F18.C).

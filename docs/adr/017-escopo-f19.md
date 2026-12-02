# ADR 017: Kobi 4.9.22 na fase F19

Status: aceita

## Contexto

A 4.9.22 saiu quando a F18 (4.9.21) já estava quase toda convertida. `docs/CHANGES_4.9.22.md`: +7.581 linhas de código (+15% sobre a 4.9.21), sem mudança de dependências nem de módulos nativos. A F18.E e a F18.F já foram feitas em cima da 4.9.21; trocar o oráculo no meio delas deixaria a F18.G (captura e testes) sem referência.

## Decisão

1. **A F18 fecha na 4.9.21** (T18.32, T18.33 e a tag `paridade-4.9.21`). A F19 só começa depois dessa tag.
2. **O oráculo da F19 é** `%USERPROFILE%\Documents\Kobi-source-extract-4.9.22\extracted` (somente leitura, git `7802089`), lido pelo `readOriginal4922` (`tests/oracle/original.ts`, `KOBI_ORIGINAL_4922_DIR`). Os testes da 4.9.8 e da 4.9.21 continuam no repositório.
3. **Escopo da F19:** tudo o que a 4.9.22 muda para o usuário comum:
   - voz J.A.R.V.I.S. por créditos (bloco condicionado à ADR 018);
   - Protocolo Despertar (apresentação do dia), com mapa do clima e notícias com foto;
   - duas palmas para a rotina e várias frases de ativação por rotina;
   - widgets dentro das Configurações;
   - Smart Life (Tuya);
   - transcrição de áudio do WhatsApp e "sair da conta" por PC;
   - o retrabalho de `ai.js`, `notch.js`, `panel.js`, `voice.js` e `welcome`, e das pequenas mudanças de `license`, `phone`, `pcscan`, `volume`, `music`, `agents` e `mcp`.
4. **Fora do escopo (só do dono, como a Loja, ADR 016):**
   - a chave do Fish Audio em `secrets.bin` e o fluxo de teste do dono: `premium:setKey`, `premium:voices`, `premium:log`, `premium:clearCache`, `isOwner()` e a seção "Voz premium (teste do dono)" do painel;
   - o canal de teste do updater (`latest-teste.json`, `isTester`), que compara um código embaralhado do e-mail do dono;
   - `KOBI_FISH_TEST_URL` entra só como gancho de teste em dev, nunca no produto.
   A voz premium do Kobi-ts **só fala pelo servidor** (nunca direto com o Fish).
5. **As correções da F16 continuam valendo** e os bugs do `BUGS.md` que a 4.9.22 mantém não voltam (mesma regra da ADR 014).
6. **Segurança da F16 desde o começo:** payload validado (`zod`) e remetente checado nos canais novos; links só `https` e da origem configurada; segredos cifrados (tokens Tuya); nada de texto pessoal em log (ver ADR 018); confirmação real onde a ação for destrutiva.

## Consequências

- O contrato IPC da F19 cresce 8 `handle`, 3 `on`, 2 pushes e 13 métodos `window.api` (T19.1); os 4 canais do dono ficam listados como fora do escopo no teste de contrato.
- A F19 tem retrabalho certo em fases já fechadas (T19.3 a T19.7) e conversão dos 4 arquivos grandes (`ai.js`, `notch.js`, `panel.js`, `voice.js`) só na parte nova.
- A captura visual da F19 (T19.20) é refeita contra a 4.9.22.

# ADR 019: Cabin, visual novo em React + Tailwind

Status: **aceita** (decisão do dono do projeto, depois da tag `paridade-4.9.22`).

## Contexto

Com a paridade da 4.9.22 fechada, o projeto passa a ter identidade própria: o nome vira **Cabin** e as telas ganham um visual novo, sem nada copiado do original (marca, mascote, cores e textos). O renderer atual é TypeScript puro que monta HTML em texto, o que torna o redesenho lento e frágil.

## Decisão

1. **Telas redesenhadas usam React 19 (TSX) + Tailwind 4**, no mesmo build do `electron-vite`. As telas antigas continuam em TS puro até serem redesenhadas, uma por vez; o entalho fica por último.
2. **Tokens num lugar só**: `src/renderer/shared/cabin/theme.css` (paleta "lareira": madeira escura, brasa como ação, musgo para sucesso, argila para erro). Peças comuns em `shared/cabin/` (`CabinMark`, `Button`).
3. **Piloto**: a tela de ativação (`pages/activate/main.tsx`).
4. **Só a camada visual fica livre.** A lógica do main, os canais IPC, o estado, as migrações e as regras de segurança continuam com os testes diferenciais e a paridade de comportamento. Numa tela redesenhada, os testes que comparavam o HTML com o original viram testes de comportamento.
5. **Textos**: nas telas redesenhadas, "Kobi" vira "Cabin" e saem as referências ao autor original (ex.: Instagram do Kobi, prefixo `KOBI-` nas instruções). Os outros textos continuam idênticos até a tela ser redesenhada.

## Fora desta decisão (próximos passos)

- Trocar o nome no app inteiro: títulos das outras janelas, mensagens, `appId`/`appUserModelId`, pasta de dados, autostart, ícone, instalador. É uma mudança separada, com migração dos dados de dev e cuidado com o registro do Windows (o `com.kobi.app` do Kobi instalado não pode ser tocado).
- Contato de suporte da Cabin (a tela de ativação diz só "fale com o suporte").
- Formato da chave sem servidor (hoje a chave assinada ainda começa com `KOBI-`).

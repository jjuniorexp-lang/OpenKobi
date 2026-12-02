# ADR 011: Reducers sem I/O, mas mutando o estado

Status: aceita (T3.4)

## Contexto

O PLANO pede reducers "puros: recebem estado e ação e devolvem estado mais uma lista de efeitos". O original muta `state` no lugar, e o código ainda legado (`ai.js`, `features.js`, `phone.js`, `main.js`) guarda referências a objetos do estado (`C.getState().settings`, tarefas encontradas com `find`) e as altera depois. Se o reducer devolvesse um estado novo, essas referências ficariam apontando para objetos velhos e as mudanças se perderiam.

## Decisão

- Os reducers (`main/state/reducers/*`) **não fazem I/O** (sem janelas, registro, rede ou disco) e devolvem a lista de efeitos (`main/state/effects.ts`), mas **mutam o estado recebido**, na mesma ordem do original.
- O que dependia do ambiente entra como dependência: `uid()` e a área de trabalho (`workArea`). Relógio e `Math.random` continuam globais (os testes os fixam).
- Os efeitos são executados pelo `EffectHost` (as funções de janela do legado), na ordem do original; os que eram `setTimeout(…, 0)` continuam adiados.
- `store.dispatch` = reducer → efeitos → `save()` → `broadcast()` → `afterApply()` (bandeja, notificações, entalho, música), exatamente como o fim do `apply()`.

## Consequências

- Paridade com o legado durante o estrangulamento.
- Testável sem Electron: o teste diferencial (T3.5) compara estado, efeitos e gravação passo a passo.
- Imutabilidade de verdade (cópia por ação) só depois que nenhum código legado segurar referências (F10 em diante), se valer a pena.

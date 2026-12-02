# ADR 013: Licença sem chave pública configurada

Status: aceita

## Contexto

A verificação Ed25519 da licença usa a `licensePublicKey` de `config/endpoints.json` (ADR 005). Sem essa chave não há como validar uma licença assinada.

## Decisão

**Tratar como sem licença**, em dev e no app empacotado:

- Sem `licensePublicKey` (ou com valor que não é uma chave Ed25519 válida), `verify()` falha sempre. Uma licença com chave (`license.key`) deixa de valer, e o app abre a tela de ativação.
- Não existe "modo desenvolvimento liberado". Para trabalhar em dev, configure uma chave de teste (`KOBI_LICENSE_PUBLIC_KEY`) e ative com uma chave gerada para ela.
- `license.legacy` (licença de quem já usava o Kobi antes da versão paga, §4.3): até a 4.9.8 não dependia de chave e valia sempre. **Desde a 4.9.21 (T18.10) não vale mais**, como no original: todo mundo ativa pelo e-mail da compra, e a tela de ativação abre com o aviso de chave antiga (`launch=1`). Uma chave que o servidor não conhece (`/check` com `unknown`) também vira `legacy`.
- Revogada, vencida (`expired`) e carência de 10 dias do plano mensal seguem iguais ao original.

## Consequências

- Nada do autor original vale: a chave pública dele não está no código e as licenças ativadas nos servidores dele não passam na verificação.
- O usuário (dono do projeto) precisa de um par de chaves e de um servidor `/activate` que assine chaves com a privada correspondente (`docs/SERVIDORES.md`). A privada nunca entra no app (§7.1: `sign` não vai para o app).
- Os testes geram um par de chaves próprio (nunca uma chave real).

## Quando se aplica

T5.4 em diante.

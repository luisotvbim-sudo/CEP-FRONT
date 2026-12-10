# Compatibilidade CEP-FRONT × CEP-API

Os snapshots [real](openapi-backend-current.json) e [consumido](openapi.json) foram copiados de `CEP-API/docs/openapi-current.json` no checkout `e119271b48dc8d3e1026daad5854c4428c469e88`. `src/auth/api-schema.d.ts` foi regenerado por `pnpm types:api`. Esse contrato inclui T15/T17 e os campos integrados de T20; o SHA da imagem local em `https://localhost:18080` não foi comprovado.

| Recurso | Contrato consumido |
|---|---|
| Sessão web | Login, refresh e logout por cookie protegido; access token em memória |
| Colaboradores | Pessoas, convite, CLT/PJ, troca de tipo, remoção e perfis externos |
| Painel e Relatórios | `limits-panel`, `naoAjustadas`, detalhe diário com `vr.details[].justified`, Excel |
| Avisos do Painel | `panel-preview` e `panel-send`; alvo individual envia `personId`, lote envia `criterion`; resultado usa `recipientCount` |
| Minhas horas | `overview`, `days` (até 31 dias), feriados, justificativas de ponto, atualização e caixa de avisos |

A API local respondeu a login e `days` para Alice/Hugo, e a `limits-panel` para ADM. Nessa instância, a consulta pessoal a `holidays` respondeu HTTP 403 enquanto a consulta ADM respondeu 200. O Front mantém a leitura dos dias e avisa sobre a indisponibilidade dos feriados. O contrato do painel também não dá um indicador direto de **falta no Monday no período**; a visão padrão usa saldo negativo com ao menos um dia fora do limite informado pela API. A prévia em lote usa `excluded[].reason` quando disponível e só recorre à lista de pessoas na instância local anterior.

Fixtures e a API local com dados fictícios não comprovam publicação, entrega de avisos ou fontes externas reais.

# Compatibilidade CEP-FRONT × CEP-API

Os snapshots [real](openapi-backend-current.json) e [consumido](openapi.json) foram copiados de `CEP-API/docs/openapi-current.json` no commit T23 `a3c1235`. `src/auth/api-schema.d.ts` foi regenerado por `pnpm types:api`. O contrato acrescenta reativação, `week.includesToday` e `criterion=faltou_lancar`. O Swagger do Docker local passou a expor reativação e `includesToday`; o selftest do app instalado foi executado contra `https://localhost:18080`. O SHA da imagem em execução não foi identificado.

| Recurso | Contrato consumido |
|---|---|
| Sessão web | Login, refresh e logout por cookie protegido; access token em memória |
| Colaboradores | Pessoas, convite, CLT/PJ, troca de tipo, remoção, reativação e perfis externos |
| Painel e Relatórios | `limits-panel`, `naoAjustadas`, detalhe diário com `vr.details[].justified`, Excel |
| Avisos do Painel | `panel-preview` e `panel-send`; alvo individual envia `personId` e `criterion`, lote envia `criterion`; resultado usa `recipientCount` |
| Minhas horas | `overview`, `days` (até 31 dias), feriados, justificativas de ponto, atualização e caixa de avisos |

A API local respondeu a login e `days` para Alice/Hugo. A consulta pessoal a `holidays` respondeu HTTP 403 na rodada de usabilidade; o Front mantém a leitura dos dias e só avisa se houver feriado no recorte. O contrato do painel não dá um indicador direto de **falta no Monday no período**; a visão padrão usa saldo negativo com ao menos um dia fora do limite informado pela API. A prévia usa `excluded[].reason` quando disponível. Na instância local ainda executada durante T22, a prévia manual diária para Alice respondeu 1, mas o envio respondeu `recipientCount=0`; a imagem em execução não foi identificada como T21.

Fixtures e a API local com dados fictícios não comprovam publicação, entrega de avisos ou fontes externas reais.

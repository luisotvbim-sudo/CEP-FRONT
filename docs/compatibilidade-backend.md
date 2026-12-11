# Compatibilidade CEP-FRONT × CEP-API

Na T29, o Histórico Windows usa o contrato existente `GET /me/time-control/days?from=&to=` em uma consulta independente da tela Hoje. `PersonalTimeDaysController` aceita até 31 dias corridos inclusivos, com início ≤ fim e término até hoje. O resumo do período usa `days`: `week` sempre corresponde à semana atual, mesmo para datas históricas. Feriados elegíveis e fins de semana são omitidos pela API; o app também filtra fins de semana e exclui `folga` das métricas. `counted=false` sozinho não exclui um dia, pois também ocorre com dados incompletos. Totais desconhecidos permanecem nulos, apresentados como **Sem dado**, e a quantidade de dias fora segue status/ocorrência da API. Não há mudança na API nem nos snapshots.

T27 acrescenta `LimitsPanelResponse.summary` no `GET /organization/time-control/limits-panel`, para o tipo CLT/PJ e as datas já selecionadas. O bloco e seus 12 campos são obrigatórios: `mondaySeconds`, `vrSeconds`, `metaSeconds`, `deltaSeconds`, `absoluteDivergenceSeconds`, `personDays`, `mondayDays`, `vrDays`, `metaDays`, `comparableDays`, `nonComparableDays` e `aboveToleranceDays`. Durações desconhecidas continuam nulas. Os totais conhecidos de cada fonte podem incluir dias sem comparação válida; saldo e divergência consideram somente dias comparáveis, iguais aos usados nos índices da tabela. Calendário, folgas, cobertura e justificativas são resolvidos na API; a web só apresenta o resumo recebido, sem recalcular totais a partir das pessoas ou dos filtros locais da tabela. API que ainda omite `summary` mantém a tabela e deixa o resumo indisponível.

Os dois snapshots web são cópias idênticas de `CEP-API/docs/openapi-current.json`, regenerado pelo Swagger local T27. O acréscimo em `src/auth/api-schema.d.ts` foi alinhado manualmente ao contrato: `types:api` não executou porque `openapi-typescript` e as dependências web não estão instalados, e o sandbox bloqueou o download do pnpm (`EACCES`). Regenerar com `pnpm types:api` e executar lint, testes e build no ambiente com dependências antes da integração. Esta atualização local não comprova publicação da API.

O contrato local T25 acrescenta `LimitsPanelMondayTask.url?: string | null` em `days`, no overview diário e no detalhe administrativo. A API descarta endereços sem HTTPS; o WPF revalida o endereço ao mapear e abrir o link. O campo é aditivo: ausência e `null` ocultam o link. Os snapshots e o tipo TypeScript acompanham esse acréscimo local, sem implicar publicação da API. A seleção de dia do Histórico usa os parâmetros `from`/`to` existentes, limitados a 31 dias.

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

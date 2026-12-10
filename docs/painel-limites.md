# Painel de limites e Relatórios — T8

`AdminShell` abre `PanelPage` em Painel e `ReportsPage` em Relatórios. A prévia `?preview=panel` funciona somente no Vite de desenvolvimento, com pessoas e dias fictícios, sem login nem chamadas à API. Relatórios usa as leituras do painel e gera, no navegador, as abas CLT, PJ e Detalhe diário. A rota real ainda não foi publicada nesta base: HTTP 404 mostra um estado de preparação sem métricas. Outras falhas continuam como erro. Quando a rota responder, a interface usa a resposta recebida, sem substituir por fixtures.

## Contratos pendentes

- A ordem T4 descreve `GET /api/v1/organization/time-control/limits-panel` com `type`, `from` e `to`, e `GET /api/v1/organization/time-control/limits-panel/{personId}/days` com `from` e `to`. `panel-api.ts` concentra essas leituras. Campos locais estão marcados `TODO contrato T4/T6` até a publicação do schema final.
- A ordem T6 descreve prévia e envio individual/coletivo, mas não fixa caminhos ou corpos. `PanelServices` recebe essas operações por injeção; `createPanelApi` não oferece envio real. Os botões permanecem desativados na tela autenticada até a integração. A API deve recalcular destinatários e fornecer idempotência por `requestId`.
- A ordem T5 ainda não fornece, nesta base, uma rota de atualização administrativa. O botão real permanece desativado; a prévia simula a operação sem rede.
- Os snapshots `docs/openapi-backend-current.json`, `docs/openapi.json` e `src/auth/api-schema.d.ts` permanecem anteriores a T4. Não foram substituídos por um contrato incompleto.

Quando T4/T5/T6 publicarem OpenAPI, confirmar SHA e API executada, atualizar primeiro o snapshot real, depois o consumido, rodar `pnpm types:api` e substituir os tipos locais. Comparar nomes, unidades e formato de resposta antes de habilitar envio ou sincronização. Testes com fixtures não representam homologação das integrações ou envio real.

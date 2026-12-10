# Painel de limites e relatório — T8

Esta worktree contém os componentes isolados `PanelPage` e `ReportsPage`, expostos para ligação ao menu pela T7. A prévia `?preview=panel` funciona somente no Vite de desenvolvimento, com pessoas e dias fictícios, sem login nem chamadas à API. O relatório usa as mesmas leituras do painel e gera, no navegador, as abas CLT, PJ e Detalhe diário.

O plano de 10/12/2026 do CEP-ORQUESTRADOR prevalece sobre as telas antigas. `AdminShell.tsx`, o menu e as páginas antigas não foram modificados porque a T7 trabalha nessa integração em paralelo. A base desta worktree continha documentação da T10; ela não comprova que T7, T4 ou T6 já estejam integradas.

## Contrato pendente

- A ordem T4 descreve `GET /api/v1/organization/time-control/limits-panel` com `type`, `from` e `to`, e `GET /api/v1/organization/time-control/limits-panel/{personId}/days` com `from` e `to`. `panel-api.ts` concentra essas leituras. Campos locais estão marcados `TODO contrato T4/T6` até a publicação do schema final.
- A ordem T6 descreve prévia e envio individual/coletivo, mas não fixa caminhos ou corpos. `PanelServices` recebe essas operações por injeção; `createPanelApi` não oferece envio real. Assim a tela autenticada mantém os botões desativados até a integração. A API deve recalcular a lista no envio e fornecer idempotência por `requestId`.
- A ordem T5 ainda não fornece, nesta base, uma rota de atualização administrativa. O botão real permanece desativado; a prévia simula a operação sem rede.
- Não foi encontrada uma worktree/branch T4 ou T6 com OpenAPI final em 10/12/2026. O snapshot T3 consultado não contém `limits-panel`. Por isso `docs/openapi-backend-current.json`, `docs/openapi.json` e `src/auth/api-schema.d.ts` não foram substituídos por um contrato incompleto.

Quando T4/T6/T5 publicarem o OpenAPI, confirmar SHA e API executada, atualizar os dois snapshots, rodar `pnpm types:api`, trocar os tipos locais e ligar notificações e sincronização. Comparar nomes, unidades e formato de resposta antes de conectar a tela. Testes com fixtures não representam homologação das integrações ou envio real.

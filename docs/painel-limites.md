# Painel de limites e Relatórios — T8/T9

`AdminShell` abre `PanelPage` em Painel e `ReportsPage` em Relatórios. `GET /api/v1/organization/time-control/limits-panel` recebe tipo, início e fim; `GET .../limits-panel/{personId}/days` devolve dias, tarefas e batidas. O adaptador em `src/admin/panel/panel-api.ts` converte os nomes do OpenAPI para o modelo visual. Totais, percentuais, limite e destinatários vêm da API; o React apenas apresenta e ordena. A exportação Excel usa as leituras das duas abas e dos detalhes.

O botão individual e o coletivo chamam `POST .../notification-dispatches/panel-preview`. A prévia mostra nome e texto de cada destinatário. O envio usa `POST .../panel-send` com `requestId` UUID; a tela mostra `recipientCount` da resposta. A API reavalia os destinatários no envio. Texto adicional tem máximo de 200 caracteres. Após falha incerta, a tela orienta a conferir o histórico antes de tentar de novo. A atualização administrativa usa `POST /api/v1/organization/time-control/synchronizations`.

`?preview=panel` funciona somente no Vite de desenvolvimento, com dados fictícios. HTTP 404 na rota real mantém a mensagem de preparação. Os testes com fixtures não validam entrega de avisos, fontes externas ou SHA em produção.

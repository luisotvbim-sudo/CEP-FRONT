# CEP Horas — front web e app Windows

Esta worktree `feature/reestruturacao-t10` substitui o host WPF/WebView2, o serviço e o MSI corporativo pelo projeto [CepHoras.App](desktop/CepHoras.App). A decisão de produto está no `PLANO-REESTRUTURACAO-2026-12-10.md` do CEP-ORQUESTRADOR. T3, T5 e T6 da API ainda não entregaram o contrato final; o app usa temporariamente o snapshot atual e não inventa dados de PJ, tarefas ou refresh pessoal.

## Desenvolvimento

Web: Node 22.12+ e pnpm 11.19.0. Execute `pnpm install --frozen-lockfile`, `pnpm dev`, `pnpm lint`, `pnpm test`, `pnpm build` e `pnpm test:e2e` conforme a alteração. O proxy Vite envia `/api` a `http://127.0.0.1:8080`.

Windows: SDK .NET 10 e Windows x64. Execute `dotnet build desktop/CepHoras.App -c Release`, `dotnet run --project desktop/CepHoras.App.Tests -c Release` e `dotnet run --project desktop/CepHoras.App -c Debug`. No Debug, `CEP_API_URL` aceita HTTPS ou HTTP somente em loopback; no Release o destino é `https://api.cep.lat`.

Para gerar o instalador e o pacote de atualização: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-app.ps1 -Version 1.0.0`. Nas versões seguintes, passe `-PreviousReleaseDir .local/app/<versão-anterior>/release` para gerar também o delta. Artefatos ficam em `.local/app/<versão>/release`; essa pasta é local e não deve entrar no Git. Na release GitHub, publicar o instalador, manifesto e os pacotes da versão nova; o pacote anterior copiado para gerar o delta pertence à release anterior. Publicação é uma etapa separada.

## Estado e contratos

- [Contexto desta branch](docs/CONTEXTO-ATUAL.md)
- [App Windows e distribuição](docs/aplicativo-windows.md)
- [Especificação funcional](docs/produto/especificacao-funcional.md)
- [Compatibilidade da API](docs/compatibilidade-backend.md)
- [Índice de contratos](docs/README.md)
- [Deploy web](deploy/README.md)

Código, CI, instalação local, release GitHub e produção são evidências distintas. Sem a API nova e uma conta de teste autorizada, não há validação autenticada de ponta a ponta do dia.

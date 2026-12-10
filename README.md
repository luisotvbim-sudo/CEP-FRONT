# CEP Horas — web e aplicativo Windows

Esta branch acrescenta T19 à base T7–T10, T14, T16 e T18 do [plano de reestruturação de 10/12/2026](https://github.com/luisotvbim-sudo/CEP-ORQUESTRADOR). A web mantém o menu ADM **Painel · Colaboradores · Relatórios · Avisos · Configurações** e a tela pessoal **Minhas horas**. Minhas horas mostra tarefas e batidas por dia, períodos de até 31 dias e justificativa de ponto CLT. O Painel abre por padrão quem precisa lançar no Monday, com excesso e índice de 7% em filtros separados. Veja [Minhas horas](docs/minhas-horas.md) e [compatibilidade da API](docs/compatibilidade-backend.md).

O projeto [CepHoras.App](desktop/CepHoras.App) é WPF nativo, sem WebView, serviço ou controle de energia. A página pública `/download` aponta para o instalador por usuário do canal estável. Publicar os assets Velopack da versão nova é etapa separada do build e da publicação web.

## Desenvolvimento

Web: Node 22.12+ e pnpm 11.19.0. Sem Node local, use Docker:

```powershell
docker run --rm -v "${PWD}:/app" -w /app node:24 sh -c "corepack enable && pnpm install --frozen-lockfile && pnpm lint && pnpm test && pnpm build"
docker run --rm --ipc=host -v "${PWD}:/app" -w /app mcr.microsoft.com/playwright:v1.63.0-noble sh -c "corepack enable && pnpm test:e2e"
```

Windows: SDK .NET 10 e Windows x64. Execute `dotnet build desktop/CepHoras.App -c Release`, `dotnet run --project desktop/CepHoras.App.Tests -c Release` e `dotnet run --project desktop/CepHoras.App -c Debug`. Para empacotar: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-app.ps1 -Version 1.0.0`. Veja [aplicativo Windows](docs/aplicativo-windows.md).

O Vite encaminha `/api` a `http://127.0.0.1:8080`. Testes com fixtures verificam interface e contrato; não comprovam release ou produção. Veja [contexto atual](docs/CONTEXTO-ATUAL.md), [compatibilidade da API](docs/compatibilidade-backend.md), [Colaboradores](docs/colaboradores.md), [Minhas horas](docs/minhas-horas.md), [índice de contratos](docs/README.md) e [deploy web](deploy/README.md).

# CEP Horas — Front

Este repositório contém a web do CEP Horas e, nesta base, ainda contém o aplicativo Windows e o instalador anteriores. O [plano de reestruturação de 10/12/2026](https://github.com/luisotvbim-sudo/CEP-ORQUESTRADOR) prevalece sobre os documentos históricos. A substituição do aplicativo Windows pertence à T10 e tem ciclo de distribuição separado da web.

## Web nesta branch

A área do ADM tem **Painel · Colaboradores · Relatórios · Avisos · Configurações**. Painel e Relatórios são provisórios para a T8. Colaboradores permite incluir CLT/PJ, trocar tipo, remover e reenviar convite. As telas pessoais atuais permanecem até a T9. A web não inicia mais o WebView2 nem oferece controles de energia ou telas de times.

Veja [contexto atual](docs/CONTEXTO-ATUAL.md), [contrato de Colaboradores](docs/colaboradores.md), [compatibilidade da API](docs/compatibilidade-backend.md) e [índice da documentação](docs/README.md).

## Desenvolvimento

Node 22.12+ e pnpm são necessários. Nesta máquina, use Docker:

```powershell
docker run --rm -v "${PWD}:/app" -w /app node:24 sh -c "corepack enable && pnpm install --frozen-lockfile && pnpm lint && pnpm test && pnpm build"
docker run --rm --ipc=host -v "${PWD}:/app" -w /app mcr.microsoft.com/playwright:v1.63.0-noble sh -c "corepack enable && pnpm test:e2e"
```

Para desenvolver localmente, `pnpm dev` serve a web em `http://127.0.0.1:5173` e o Vite encaminha `/api` à API em `http://127.0.0.1:8080` por padrão. A sessão web mantém o access token em memória e usa refresh em cookie protegido de mesma origem. Fixtures e testes de navegador verificam a interface; não comprovam integração com Monday, VR ou entrega real de e-mail.

O [deploy web](deploy/README.md) preserva o contêiner sem privilégios e sem porta publicada, com Nginx de borda encaminhando site e API separadamente.

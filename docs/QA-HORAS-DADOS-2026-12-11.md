# QA independente da correção de dados de Horas — 11/12/2026

Revisão independente do Front `5c8e04a42c0c6684c9f2630ce015e5de01731ae3`, PR #49, para a Issue central CEP-ORQUESTRADOR #69. Worktree própria `hours-data-validation/CEP-FRONT`, branch `codex/hours-data-qa`. O checkout do executor não foi editado. Nenhuma implementação foi alterada para satisfazer testes.

## Resultado

Nenhum bloqueante de implementação encontrado neste recorte. Foram executados 18 cenários existentes e seis checks novos em Chromium desktop/mobile com fixtures sintéticas de contrato. A aprovação é da apresentação, recortes e exportação do Front; não comprova cálculo da API, dados/fontes produtivas, implantação, entrega real de notificações ou homologação Windows.

## Bases comuns e horas recebidas

Leitura prévia da implementação e testes, seguida da execução de `hours-panel.spec.ts` e `hours-summary.spec.ts`: os 18 cenários existentes passaram nos dois projetos. O caso sintético Monday recebido 02:50, VR recebido 28:15 e VR comparável 09:02 apresenta diferença −06:12 em organização, pessoa, time e painel, com bases comuns e recebidas separadas também no OOXML do Excel.

Evidência de implementação: `src/admin/HoursReport.tsx:56` e `:133`, `src/admin/HoursPanelPage.tsx:31` e `:390`, `src/admin/hours-excel.ts:21` e `:215`. Cobertura, motivos e situação parcial são mostrados; os testes existentes incluem hoje em andamento e recorte diário.

## Limite, zero, nulos e ordenação

Testes independentes em `tests/browser/hours-independent-qa.spec.ts:156` e `:195`, executados nos dois projetos:

- Percentual 7.0001 usa a flag autoritativa da API e continua selecionado mesmo quando a apresentação usa duas casas. Outro percentual 90 com flag falsa é excluído. O Excel conserva 7.0001 como número.
- Um dia com VR zero e Monday 7000.1 segundos aparece sem percentual diário; seu numerador permanece no agregado informado pela API. Outro dia fornece base VR positiva de 100000 segundos. A interface não recalcula nem descarta o agregado.
- Durações acima de 24h são numéricas no Excel: Monday comparável 107000.1 / 3600 horas. Diferença e base conservam precisão numérica.
- Percentuais, horas e bases nulas viram células vazias, e não zero; nulos ordenam ao final nos dois sentidos. O teste lê as células do arquivo OOXML realmente baixado.
- Período consultado, base diária e VR zero numérico estão presentes na exportação.

Evidência de implementação: `src/admin/HoursPanelPage.tsx:113`, `:120`; `src/admin/hours-excel.ts:21`, `:219`, `:237`.

## Avisos e motivos de exclusão

Teste independente em `tests/browser/hours-independent-qa.spec.ts:232`, desktop/mobile: índice parcial visível não autoriza envio. Prévia da API com zero destinatários e motivos perfil inativo, batidas incompletas e atividade com comparação incompleta mostra as explicações, mantém confirmação desabilitada e não gera chamada `/send`.

Evidência de implementação: `src/admin/HoursPanelPage.tsx:285` e `:297`. Os cenários existentes verificam invalidação de prévia por período/critério, dia inválido e repetição deliberada de envio incerto com a mesma chave de idempotência.

## Comandos e limite da execução

Dependências instaladas com `pnpm install --offline --frozen-lockfile`. Navegador servido somente pela worktree QA na porta exclusiva 5190, com `CEP_TEST_PORT=5190`, sem API real. Não foi usada produção, SSH, 9090 nem o contêiner estático 5188.

Primeira execução das três suítes: 22 passaram; duas falharam porque o teste novo esperava `29:43` e o formatador corretamente preservava os segundos como `29:43:20`. Somente a expectativa do teste foi corrigida, e a fixture de dois dias foi tornada explícita. Reexecução da suíte independente: seis passaram. As 18 execuções existentes já haviam passado, sem mudança posterior de implementação. Total final: 24 cenários distintos aprovados, 18 existentes e seis independentes.

Comandos de navegador:

```powershell
$env:CEP_TEST_PORT='5190'
pnpm exec playwright test tests/browser/hours-independent-qa.spec.ts tests/browser/hours-summary.spec.ts tests/browser/hours-panel.spec.ts --workers=2
pnpm exec playwright test tests/browser/hours-independent-qa.spec.ts --workers=2
```

Não foram repetidos os 102 testes unitários, build e lint gerais já relatados pelo executor, porque a revisão focada não modificou código de produto. Os testes independentes são fixtures de contrato, não testes da fórmula do servidor.

## Observação documental

Não bloqueante para os testes acima: `docs/produto/especificacao-funcional.md:84`, `:86` e `:98` ainda apresentam agregação estrita para todos os dias e percentuais/totais comparáveis parciais como planejados. O contrato corrente de relatórios e `docs/painel-horas-percentuais.md` já descrevem a projeção parcial implementada. Recomenda-se reconciliar RN-09 distinguindo o motor estrito de energia/consulta ao vivo da projeção parcial dos relatórios, ou apontar explicitamente o aditivo vigente. A revisão não inventa aprovação histórica nem modifica a regra do servidor.

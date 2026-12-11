# Horas: painel de percentuais

Entrega da [Issue #66](https://github.com/luisotvbim-sudo/CEP-ORQUESTRADOR/issues/66), aditiva à main. A coordenação web acessa **Horas → Painel 7%**. Resumo por pessoa/time/organização, exportação Excel existente, histórico e navegação do desktop são preservados.

As colunas mostram pessoa, horas Monday/VR, diferença de horas, divergência absoluta, **Percentual acumulado**, **Percentual de divergência**, dias considerados/excluídos/incompletos. Todas ordenam nos dois sentidos; valores desconhecidos ficam ao final. Percentuais e totais vêm da API, sem recálculo das horas no React.

O usuário escolhe intervalo de até 90 dias ou atalho Diário/Semanal/Sprint fornecido pela API. Pode aplicar o critério ao período inteiro ou escolher um dia do intervalo. Colunas, filtro “somente acima de 7%”, prévia e envio usam o mesmo recorte e critério. Um dia inválido oculta os totais e bloqueia o envio; datas editadas precisam ser consultadas antes de uma nova prévia.

**Conferir destinatários acima de 7%** apresenta nomes, mensagens e contagem calculados pelo backend. **Confirmar envio das notificações** cria os avisos. Trocar datas, critério, dia ou organização invalida a prévia. O servidor revalida os destinatários no envio. Falha de transporte permite repetir a confirmação com a mesma chave; não existe retry automático. Receber, ler e registrar o aviso são estados distintos.

O painel explica exclusão de sábados, domingos e dias sem registros nas duas fontes. Uma fonte ausente, base VR zero ou dia parcial preserva percentual indisponível. Os nomes internos do contrato (`balance`/`divergence`) não mudam os rótulos do produto. A [regra oficial e os limites de qualidade](https://github.com/luisotvbim-sudo/CEP-API/blob/codex/hours-percentage-panel/docs/hours-percentage-panel.md) pertencem à API.

O detalhe da análise de um aviso percentual conserva seu motivo e explica a independência da tolerância em minutos. Análises antigas continuam sem esse bloco. “Período personalizado” aparece na consulta de relatórios, sem virar opção de consulta pessoal ao vivo ou aviso manual por período oficial.

## Dependência de publicação

É necessária a API com `GET/POST /organization/time-control/hours-panel`, `AnalysisPeriod.custom` somente para relatórios e `TimeAnalysisResponse.percentageAssessment` opcional/nulo. Snapshots OpenAPI real/consumido e tipos são regenerados juntos. Publicar API antes do Front e preservar uma imagem API compatível com relatórios `Custom` para rollback, conforme o contrato da API. O painel não é exposto ao host desktop; não muda bridge, tokens, serviço, PIN ou pacote MSI.

Testes de navegador cobrem ordenação, limite estrito, recorte diário, período personalizado, invalidação da prévia, retry com chave preservada e bloqueio de dia inválido em desktop/mobile. Unidade do detalhe verifica alerta percentual dentro da tolerância em minutos. Resultados efetivamente executados ficam nos PRs/Issue; fixtures não comprovam entrega real de toast ou e-mail.

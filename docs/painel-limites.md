# Painel de limites e Relatórios — T8/T9

## T28 — Tabela e cartões responsivos

A tabela mostra Colaborador, Monday, VR (Meta no PJ), Diferença, Saldo %, Dias fora e Ações; o PJ inclui Semanas fora e Dias sem lançamento. Diferença dos dias %, Pontos não ajustados e Situação deixam de ser colunas. O selo **Acima do índice**, sob o nome, e o destaque da pessoa permanecem, assim como **Dados insuficientes** quando necessário. O seletor Índice ainda decide o destaque, o filtro e o critério dos avisos, sem trocar a ordenação escolhida por uma coluna visível. O filtro e o indicador de pontos não ajustados continuam disponíveis para CLT.

A partir de 1024 px, a tabela usa a largura do painel com cabeçalhos que podem quebrar, números e seus cabeçalhos à direita e ações centralizadas verticalmente. Abaixo de 1024 px, as pessoas viram cartões com métricas em grade de duas colunas, selo, ações e ordenação própria. Não há aviso para deslizar lateralmente. Os controles ficam em grade alinhada pela base e a busca reserva espaço para o ícone, inclusive dentro do ADM. O somatório T27 e as regras da API não mudam.

A exportação Excel permanece completa: `src/admin/reports/panel-excel.ts` declara seus próprios cabeçalhos e não compartilha a lista de colunas da tela. Os testes de navegador cobrem colunas CLT/PJ, ordenação, índice e ausência de overflow em 390, 768, 1024 e 1100 px; a execução desses testes depende das ferramentas instaladas no ambiente.

## T27 — Somatório do período

O bloco principal abaixo dos filtros CLT/PJ e período mostra Monday, VR Mais (ou Meta para PJ), saldo comparável e divergência absoluta. Os cartões usam `HH:MM:SS`, com horas acima de 24 e segundos preservados; as barras acrescentam ` h`. As horas por fonte mantêm laranja para Monday e verde-escuro para VR/Meta. A cobertura mostra pessoa-dias comparáveis e sem comparação válida. Colaboradores, acima do índice, índice configurado e pontos não ajustados continuam abaixo, em uma linha compacta de indicadores.

O adaptador conserva o objeto `summary` de `limits-panel`: `mondaySeconds`, `vrSeconds`, `metaSeconds`, `deltaSeconds`, `absoluteDivergenceSeconds`, `personDays`, `mondayDays`, `vrDays`, `metaDays`, `comparableDays`, `nonComparableDays` e `aboveToleranceDays`. Nenhum total é refeito no React a partir das pessoas. A seleção do resumo é a aba CLT/PJ e o período aplicado, inclusive datas livres; busca, situação e filtros locais continuam apenas na tabela. Durante a troca de seleção, o resumo anterior fica oculto até a resposta atual.

Horas conhecidas por fonte podem incluir dias diferentes; saldo e divergência usam somente os dias comparáveis devolvidos pelo motor da API, com calendário e ponto efetivo. O denominador exclui folgas CLT e dias fora do calendário do painel. No PJ, dias úteis sem lançamento contam zero com a meta mantida. Ausência de valor permanece indisponível; um servidor que ainda omite `summary` não produz totais locais substitutos. Não há agrupamento por times.

Os testes de apresentação cobrem horas extensas, saldo zero com divergência, cobertura, desconhecidos, zero conhecido PJ e carregamento. Os testes do adaptador verificam a seleção e preservação do resumo. A homologação visual e com fontes reais continua dependente do ambiente executado; fixtures não comprovam publicação.

## T24

Na visão **Faltou lançar no Monday**, a prévia e o envio individual passam `criterion=faltou_lancar`, aceito pela API T23. Avisos mostra destinatário, critério e `panelFrom`–`panelTo` como intervalo; os dias do destinatário aparecem abaixo quando retornados. `limite_de_envios` usa `retryAt` ou `Retry-After` para orientar uma nova tentativa. Se a API devolver `aviso_ja_enviado` com nome e horário, a tela mostra esses dados; a API T23 ainda não emite esse código.

## T22

O detalhe conserva o status da API; estados incompletos ou com VR desconhecido nunca viram **Dentro do limite**. Folga, feriado, dia sem lançamento, ponto ausente, batidas ímpares e dia em andamento têm rótulos e cores próprios. Batidas ímpares explicam que o horário informado precisa ser conferido. A prévia apresenta o motivo de cada pessoa que não receberá o aviso (`dentro_do_indice`, `sem_problema`, `convite_pendente`, `removido`, `sem_conta`); quando a API antiga omite o motivo, informa apenas que não há aviso elegível. O histórico usa destinatários e contexto do painel quando presentes no contrato T21.

## T19

O painel abre com **Faltou lançar no Monday**: saldo do período negativo e pelo menos um dia fora do limite devolvido pela API. **Lançou a mais** e **Todas** ficam ao lado; a ordenação inicial põe a maior falta primeiro. O índice de 7% permanece em filtro separado. A exportação acompanha a visão e os filtros. O atalho **Semana passada** e as datas do período aparecem acima da tabela. Para CLT, `naoAjustadas` aparece por pessoa, no contador e no filtro; `vr.details[].justified` marca a batida no detalhe.

A requisição individual de prévia/envio contém `personId` e omite `criterion`; a coletiva contém `criterion` e omite `personId`. A web usa `excluded[].reason=convite_pendente` da prévia integrada para informar quantos ficaram sem aviso; em instância anterior sem esse campo, confere as contas na lista de pessoas. O atalho leva a Colaboradores para reenviar convites. O contrato não fornece um indicador específico de falta líquida além da tolerância do período; a combinação de saldo negativo e `diasForaDoLimite` é a decisão de apresentação usada nesta versão.

`AdminShell` abre `PanelPage` em Painel e `ReportsPage` em Relatórios. `GET /api/v1/organization/time-control/limits-panel` recebe tipo, início e fim; `GET .../limits-panel/{personId}/days` devolve dias, tarefas e batidas. O adaptador em `src/admin/panel/panel-api.ts` converte os nomes do OpenAPI para o modelo visual. Totais, percentuais, limite e destinatários vêm da API; o React apenas apresenta e ordena. A exportação Excel usa as leituras das duas abas e dos detalhes.

O botão individual e o coletivo chamam `POST .../notification-dispatches/panel-preview`. A prévia mostra nome e texto de cada destinatário. O envio usa `POST .../panel-send` com `requestId` UUID; a tela mostra `recipientCount` da resposta. A API reavalia os destinatários no envio. Texto adicional tem máximo de 200 caracteres. Após falha incerta, a tela orienta a conferir o histórico antes de tentar de novo. A atualização administrativa usa `POST /api/v1/organization/time-control/synchronizations`.

`?preview=panel` funciona somente no Vite de desenvolvimento, com dados fictícios. HTTP 404 na rota real mantém a mensagem de preparação. Os testes com fixtures não validam entrega de avisos, fontes externas ou SHA em produção.

## Apresentação T16

Base ou percentual ausente deixa a situação em **Dados insuficientes**, inclusive quando o sinalizador de destaque vier falso. Saldo % compara o total do Monday com a base; Divergência % soma as diferenças de cada dia. O exemplo na tela mostra −2h e +2h sobre 16h: saldo 0%, divergência 25%. Para PJ, a base é a meta e o dia útil sem Monday aparece como **Dia sem lançamento**. A apresentação de colunas e cartões foi substituída pela T28 descrita acima; o cabeçalho da tabela continua visível durante a rolagem vertical.

O resultado de `panel-send` informa quantas pessoas a API aceitou no pedido, sem afirmar entrega. O contrato T21 acrescenta destinatários, dias, texto por pessoa e contexto do painel ao histórico, de modo opcional; a interface mostra somente os campos retornados.

# Aplicativo Windows nativo — T10/T14/T18

O plano `PLANO-REESTRUTURACAO-2026-12-10.md` do CEP-ORQUESTRADOR substitui o host antigo. O código corrente está em [`desktop/CepHoras.App`](../desktop/CepHoras.App). Os arquivos históricos deste documento continuam no Git, antes da T10.

## Interface e sessão

Na T19, **Incluir ponto** permanece como aba da janela; o botão duplicado do cartão de batidas foi removido. As quatro abas usam a mesma fonte e tamanho do estilo WPF.

Janela WPF de 440×720 com Fluent nativo do .NET 10 (`ThemeMode.System`), paleta clara/escura do Windows, Segoe UI Variable, barra de título integrada e Mica pelo DWM quando o sistema oferece o backdrop. Componentes locais completam a apresentação dos avisos, progresso e cartões sem dependência de biblioteca visual. O botão primário usa `#B9430B`; campos têm foco laranja. A logo Conceito é usada no executável, na bandeja, nos toasts e no instalador.

Login nativo em `/api/v1/auth/login`; refresh em `/api/v1/auth/refresh`; sair da conta chama `/api/v1/auth/logout`. Access token fica só em memória e refresh token é criptografado por DPAPI `CurrentUser` em `%LocalAppData%/Conceito/CepHoras/App`. O refresh é serializado e o token antigo é descartado antes da chamada: falha ou resposta incerta exige novo login. GET autenticado pode ser repetido após 401; gravações não são repetidas. Release usa `https://api.cep.lat`; Debug aceita `CEP_API_URL`, com HTTP só em loopback.

Fechar a janela a oculta na bandeja. O menu oferece abrir, atualizar, configurar início pelo HKCU Run, sair da conta e fechar o processo normalmente. Não existe senha de fechamento, serviço, WebView ou política Windows. Aviso sobre MSI antigo é exibido uma vez por perfil quando `MsiEnumRelatedProducts` encontra o UpgradeCode antigo; a remoção exige TI.

## Hoje e avisos

`ITodayService` lê `GET /api/v1/me/time-control/days?from=&to=` da API T15, conforme `docs/openapi-current.json` do checkout CEP-API `69809fd634926ee1680dd3a13b3f2890f39cdc3f`. O app consulta os últimos 14 dias para Hoje e Histórico; um aviso mais antigo abre uma janela de no máximo 31 dias que contém o dia referido. A API fornece vínculo CLT/PJ, totais, status, `partial`, tolerância, `atualizadoEm`, tarefas Monday, batidas VR e resumo da semana. A barra é apenas proporção visual dos totais conhecidos; cor e rótulo seguem o estado da API, sem recalcular a tolerância. `null` permanece desconhecido. PJ usa a meta retornada pela API e não mostra ponto.

Hoje mostra tarefas com nome, horário, duração e timer em andamento; CLT vê batidas em ordem, inclusive a marca `justified` e o prazo quando a justificativa consta na lista pessoal. Histórico mostra semana atual e anterior, dia expansível e Monday/ponto lado a lado. A API omite feriados e fins de semana elegíveis no retorno; a tela também oculta sábados e domingos. Estados de dia seguem o motor da API: `contado`, `fora_do_limite`, `sem_ponto`, `folga`, `dia_morto`, `odd_punches`, `running_timer` e `incomplete`. O cabeçalho semanal usa `week` da API, sem somar valores ausentes.

Incluir ponto só aparece para CLT. `POST /me/time-control/punch-justifications` envia apenas `date` e `time`; `GET` mostra estado e `expiraEm`; `DELETE /{id}` remove pendente antes do prazo. O formulário confere HH:mm, dia útil entre hoje e seis dias anteriores, até quatro pendentes por dia e horário não repetido; a API revalida tudo. A batida é provisória e não altera o VR. A tela orienta solicitar a correção no VR Mais e distingue `pendente`, `ajustada` e `nao_ajustada`.

`Atualizar agora` usa `POST /me/time-control/refresh`. Em HTTP 429, mostra o `Retry-After` em segundos quando enviado. Gravações, exclusões, marcação de leitura e refresh não são repetidos após resposta incerta.

A aba Avisos lê `/me/notifications`; o ícone de atenção usa `analysis.hasIssues` quando presente e o horário relativo usa `createdAt`. O contrato fornece `message`, sem título ou tipo próprios; a tela usa rótulo genérico. A entrega consulta pendentes a cada 60 s, grava IDs em DPAPI por conta e origem antes de `POST /me/notifications/received`, e mostra toast com a logo para IDs novos. Clique no toast ou no aviso abre o dia de `analysis.days[0].day` (ou `from`); sem dia no contrato, abre Hoje. Um aviso de ponto não ajustado orienta pedir o ajuste ao RH. `POST /me/notifications/read-all`, presente no snapshot atual do FRONT, marca todas como lidas em uma chamada; leitura não significa resolução.

Em Debug ou no pacote local, `--preview-screens <pasta>` renderiza Login, Hoje CLT com batida incluída, Hoje PJ, Histórico com dia expandido, Incluir ponto, Avisos e Avisos vazios nos temas claro e escuro por `RenderTargetBitmap`. Dados das capturas são fictícios e identificados. O modo não restaura sessão nem acessa a API. O diagnóstico Debug `--smoke-local <certificado> <arquivo-de-senha> <captura>` tenta login na API local fixando o certificado, consulta Hoje e salva uma captura somente se o transporte nativo funcionar.

Na validação desta branch, `dotnet build` Release terminou sem avisos e `CepHoras.App.Tests` passou com fixtures T15, validação do formulário, estados e rotas. `GET https://localhost:18080/api/v1/me/time-control/days` retornou falha de transporte (`curl` HTTP 000), portanto login, inclusão/remoção real e toast recebido da API local ainda não foram comprovados. O pacote local 0.3.0 foi gerado com Velopack 1.2.161 e certificado local fixado para a API; o setup não foi assinado. Capturas fictícias e build do pacote não substituem essa validação real nem teste de upgrade publicado.

## Instalação e atualização

`scripts/build-app.ps1 -Version X.Y.Z` publica `win-x64` self-contained e chama Velopack `vpk pack` com canal `stable`. `-PreviousReleaseDir` aponta ao pacote completo anterior para também criar delta; publique apenas os assets da nova versão na release GitHub. O instalador `Conceito.CepHoras-stable-Setup.exe` instala por usuário em `%LocalAppData%/Conceito.CepHoras`; o Windows registra o aplicativo em HKCU e cria atalho no menu Iniciar. Não há MSI nem dependência de runtime externo. O app consulta [GithubSource do CEP-FRONT](https://docs.velopack.io/integrating/update-sources) ao iniciar e a cada seis horas, baixa o delta quando disponível e aplica/reinicia pelo Velopack. Publicar os assets juntos em uma release estável é condição para a atualização funcionar. O pacote local ainda não prova atualização de uma versão publicada para outra.

Teste de instalação realizado nesta branch: token de integridade média (`S-1-16-8192`), Setup `--silent` sem elevação, inspeção de `%LocalAppData%`, registro HKCU e atalho; `Update.exe --uninstall --silent` removeu os três. O teste silencioso prova execução sem UAC nesse usuário, mas não substitui um piloto com conta comum distinta, interface interativa, assinatura e atualização entre releases GitHub.

## Prova conectada T22

Na variante local e em Debug, `--selftest <pasta>` usa `CEP_SELFTEST_EMAIL` e `CEP_SELFTEST_PASSWORD` somente em memória. Faz login contra a API configurada, carrega Hoje e Histórico, renderiza as telas WPF em PNG com esses dados, cria e remove um ponto CLT ou confirma HTTP 403 para PJ, consulta avisos, mostra um toast e confirma sua presença em `ToastNotificationManagerCompat.History`, marca todos como lidos e grava `selftest.json` com resultado, HTTP e duração por etapa. Quando a API não tem avisos, o JSON identifica essa lacuna e o toast de diagnóstico do Windows em etapa separada. A pasta de saída e o JSON não guardam tokens nem senha. O modo fecha a sessão e remove o armazenamento temporário.

O instalador local 0.5.0 foi gerado com `scripts/build-app-local.ps1` e o certificado local fixado por SHA-256. Na API local consultada, Alice e Hugo fizeram login e tiveram Hoje/Histórico renderizados. Alice incluiu e removeu um horário; a API recusou a inclusão de Hugo PJ. A caixa de ambos estava vazia, portanto o toast de aviso vindo da API continua sem prova. O toast de diagnóstico apareceu no histórico do Windows. Essa execução é local com dados fictícios.

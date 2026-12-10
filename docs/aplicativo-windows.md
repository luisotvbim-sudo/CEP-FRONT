# Aplicativo Windows nativo — T10

O plano `PLANO-REESTRUTURACAO-2026-12-10.md` do CEP-ORQUESTRADOR substitui o host antigo. O código corrente está em [`desktop/CepHoras.App`](../desktop/CepHoras.App). Os arquivos históricos deste documento continuam no Git, antes da T10.

## Interface e sessão

Janela WPF redimensionável de 420×600, Segoe UI e cores laranja/cinza. Login nativo em `/api/v1/auth/login`; refresh em `/api/v1/auth/refresh`; sair da conta chama `/api/v1/auth/logout`. Access token fica só em memória e refresh token é criptografado por DPAPI `CurrentUser` em `%LocalAppData%/Conceito/CepHoras/App`. O refresh é serializado e o token antigo é descartado antes da chamada: falha ou resposta incerta exige novo login. GET autenticado pode ser repetido após 401; gravações não são repetidas. Release usa `https://api.cep.lat`; Debug aceita `CEP_API_URL`, com HTTP só em loopback.

Fechar a janela a oculta na bandeja. O menu oferece abrir, atualizar, configurar início pelo HKCU Run, sair da conta e fechar o processo normalmente. Não existe senha de fechamento, serviço, WebView ou política Windows. Aviso sobre MSI antigo é exibido uma vez por perfil quando `MsiEnumRelatedProducts` encontra o UpgradeCode antigo; a remoção exige TI.

## Hoje e avisos

`ITodayService` separa a interface do contrato. O adaptador atual lê `overview?period=daily`, preserva `null` como ausência de dado e mostra apenas valores que a API retornou. A API anterior a T3/T5/T6 não contém tipo CLT/PJ, metas, tarefas ou refresh pessoal; esses campos ficam explicitamente pendentes. Não calcular regra de negócio no app. A lista de avisos lê `/me/notifications`; a entrega consulta pendentes a cada 60 s, grava IDs em DPAPI por conta e origem antes de `POST /me/notifications/received`, e mostra toast para IDs novos. Clique no toast abre a janela e destaca o aviso quando ele ainda está na página recente. O contrato atual só permite `POST /me/notifications/{id}/read`; marcar todos percorre as páginas, sem repetir gravação incerta.

## Instalação e atualização

`scripts/build-app.ps1 -Version X.Y.Z` publica `win-x64` self-contained e chama Velopack `vpk pack` com canal `stable`. `-PreviousReleaseDir` aponta ao pacote completo anterior para também criar delta; publique apenas os assets da nova versão na release GitHub. O instalador `Conceito.CepHoras-stable-Setup.exe` instala por usuário em `%LocalAppData%/Conceito.CepHoras`; o Windows registra o aplicativo em HKCU e cria atalho no menu Iniciar. Não há MSI nem dependência de runtime externo. O app consulta [GithubSource do CEP-FRONT](https://docs.velopack.io/integrating/update-sources) ao iniciar e a cada seis horas, baixa o delta quando disponível e aplica/reinicia pelo Velopack. Publicar os assets juntos em uma release estável é condição para a atualização funcionar. O pacote local ainda não prova atualização de uma versão publicada para outra.

Teste de instalação realizado nesta branch: token de integridade média (`S-1-16-8192`), Setup `--silent` sem elevação, inspeção de `%LocalAppData%`, registro HKCU e atalho; `Update.exe --uninstall --silent` removeu os três. O teste silencioso prova execução sem UAC nesse usuário, mas não substitui um piloto com conta comum distinta, interface interativa, assinatura e atualização entre releases GitHub.

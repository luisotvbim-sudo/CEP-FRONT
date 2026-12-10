# Contexto atual — T10

## Trabalho isolado T8

Na branch `feature/reestruturacao-t8`, a partir de `1f3e04993e59f04107c9fd9653fae2017450706a`, há componentes independentes para Painel de limites, Relatórios e prévia local. O [contrato do recurso e suas pendências](painel-limites.md) detalha a integração aguardada com T4/T5/T6 e a ligação do menu pela T7. As descrições T10 abaixo vieram da base desta worktree e não atestam a integração dessas frentes nesta branch.

Base de partida: `feature/reestruturacao-t10` em `7041e48c178be253e862e12dbcef2717f5f3729e`, sem alterações locais antes da T10. O plano de 10/12/2026 no CEP-ORQUESTRADOR prevalece sobre as descrições históricas de MSI, WebView, serviço, energia e times.

O projeto `desktop/CepHoras.App` é WPF nativo .NET 10, x64, self-contained. O login usa as rotas nativas da API; refresh rotativo tem gravação DPAPI `CurrentUser` e barreira durável antes da rotação. O app consulta avisos a cada 60 segundos, guarda IDs vistos por conta e API antes de confirmar o recebimento, mostra toast e bandeja, e oferece saída normal. Velopack cria instalação por usuário em `%LocalAppData%`, atalhos e registro de desinstalação HKCU. Atualização usa os releases GitHub do canal `stable`.

`CurrentTodayService` é o adaptador temporário para `GET /api/v1/me/time-control/overview?period=daily`. O contrato atual possui `availableSourceDays` com segundos Monday/VR e `cutoff`, mas não distingue CLT/PJ, não contém tarefas e não fornece leitura em tempo real. O botão de atualização informa a dependência de T5. O contrato atual de avisos só oferece leitura por ID; a ação de marcar todos percorre as páginas existentes. Ao receber T3/T5/T6, confirmar commit e API executada, atualizar primeiro `docs/openapi-backend-current.json`, depois `docs/openapi.json` e `src/auth/api-schema.d.ts`, e trocar o adaptador por campos e rotas reais para CLT/PJ, tarefas, refresh pessoal e read-all.

O snapshot OpenAPI desta worktree ainda é anterior a T3/T5/T6. Os tipos e rotas de energia nele são registro do contrato antigo, não código executado pelo novo app. A transição do MSI antigo permanece responsabilidade da TI: o novo app só mostra um aviso uma vez e nunca tenta removê-lo. A API mantém temporariamente a resposta liberada para as máquinas antigas conforme a seção 7 do plano.

O link `/download` aponta ao nome de asset Velopack do canal estável. Antes da publicação web, publicar uma release nova com `Conceito.CepHoras-stable-Setup.exe`, `releases.stable.json`, pacote completo e demais assets produzidos. Não usar a release MSI antiga como canal de atualização. Builds locais e CI não comprovam produção implantada.

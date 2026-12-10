# Contexto atual — T7 + T10

A branch `feature/reestruturacao` junta as entregas web T7 e Windows T10 conforme o plano de 10/12/2026 no CEP-ORQUESTRADOR. O produto atende somente à Conceito Engenharia. A web oferece cinco áreas ADM, com Colaboradores CLT/PJ e Avisos/Configurações existentes; Painel e Relatórios aguardam a T8. A área pessoal atual aguarda a T9. Contas `systemAdmin` não têm administração de organizações nesta interface e recebem uma mensagem com saída.

O app `desktop/CepHoras.App` é WPF nativo .NET 10, com login nativo, sessão DPAPI, horas do dia pelo adaptador atual de `overview?period=daily`, avisos e bandeja. Velopack instala e atualiza por usuário. O app antigo, WebView, serviço, energia e MSI corporativo saíram da árvore. A remoção do MSI antigo instalado por máquina continua sendo tarefa da TI; o novo app apenas avisa uma vez. A página `/download` aponta para o asset estável `Conceito.CepHoras-stable-Setup.exe`.

A API ainda não entregou a este front o OpenAPI combinado T1+T2. Os snapshots e tipos não foram regenerados nesta junção; os campos CLT/PJ de Colaboradores são temporários e documentados em [Colaboradores](colaboradores.md). A leitura nativa atual não oferece tarefas, metas PJ ou atualização pessoal em tempo real. T3/T5/T6 e as telas T8/T9 ainda exigem contratos e implementação. Antes de consumir o contrato novo, confirmar o commit executado da API, atualizar os dois snapshots e gerar `src/auth/api-schema.d.ts`.

Testes Docker com fixtures não equivalem a homologação autenticada com fontes, SMTP, Windows em conta comum, release GitHub ou produção. Web, app e API têm ciclos de publicação separados.

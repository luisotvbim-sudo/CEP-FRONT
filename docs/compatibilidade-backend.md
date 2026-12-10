# Compatibilidade CEP-FRONT × CEP-API

A branch `feature/reestruturacao` reúne web T7/T8 e app Windows T10. Painel e Relatórios estão ligados, mas a leitura real aguarda a API T4; as telas pessoais atuais aguardam T9. O app nativo consome provisoriamente `overview?period=daily` e notificações existentes. O [contexto atual](CONTEXTO-ATUAL.md) delimita o que já funciona.

## Contrato consumido

Os arquivos [OpenAPI da API](openapi-backend-current.json), [OpenAPI consumido](openapi.json) e `src/auth/api-schema.d.ts` ainda refletem o contrato anterior à integração T1+T2. O orquestrador entregará o OpenAPI combinado. Após confirmar o commit da API executada, atualizar primeiro o snapshot real, depois o consumido e gerar os tipos com `pnpm types:api`.

| Recurso web | Contrato |
|---|---|
| Sessão | Login, refresh e logout web; refresh em cookie protegido de mesma origem, access token em memória |
| Colaboradores | [Lista, inclusão CLT/PJ, troca de tipo, remoção e reenvio](colaboradores.md) pela API organizacional |
| Painel e Relatórios | [Leituras T8 e exportação](painel-limites.md); rota T4 ainda ausente, 404 mostra preparação; prévia local usa fixtures |
| Avisos | Prévia, envio para uma pessoa ou todos, histórico de envios e caixa pessoal |
| Configurações | Tolerância, agendamentos, auditoria e último resultado das sincronizações |
| Telas pessoais atuais | Visão pessoal, histórico e análises existentes até a T9 |

A web opera somente na Conceito Engenharia; contas `systemAdmin` recebem uma mensagem de orientação e saída, sem rotas de administração de organizações. A API impõe autorização e isolamento. Monday e VR Mais são acessados pela API. O front não calcula horas, tolerância, destinatários ou períodos oficiais.

## Limites de validação

Os testes automatizados usam fixtures. Eles verificam o contrato consumido e o comportamento da interface, sem comprovar autenticação e dados reais, entrega de e-mail, integração Monday/VR, implantação ou versão executada da API. A edição de nome e e-mail de colaborador não tem rota publicada pela T2 e permanece fora da interface.

Ao atualizar a API, confirmar o commit executado antes de descrever homologação. Health check e Swagger de um processo antigo não provam a versão implantada. Publicação da web, da API e do app Windows são ciclos distintos.

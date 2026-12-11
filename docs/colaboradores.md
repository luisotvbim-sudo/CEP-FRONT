# Colaboradores — contrato consumido pela web

O ADM vê uma lista única de pessoas cadastradas. A API devolve `employmentType` (`clt` ou `pj` no JSON) e `isActive`; convite pendente é mostrado quando não há conta vinculada nem aceite. A situação “Removido” usa `isActive: false`. A lista oculta removidos por padrão; **Mostrar removidos** consulta a API com `includeRemoved=true` e reinicia a paginação. A web não infere acesso por filtros próprios.

| Ação | Método e rota da API | Dados relevantes |
|---|---|---|
| Listar | `GET /api/v1/organization/time-control/people` | `search`, `page`, `pageSize`, `includeRemoved=false` por padrão; opção `true` para ADM |
| Buscar perfis | `GET /api/v1/organization/time-control/external-identities` | `source=monday/vrMais`, busca e perfis ativos sem pessoa |
| Incluir e convidar | `POST /api/v1/organization/time-control/people/invitations` | Nome, e-mail, `employmentType`, Monday; VR obrigatório para CLT, ausente para PJ |
| Trocar tipo | `PATCH /api/v1/organization/time-control/people/{personId}/employment-type` | `employmentType`; ao ir para CLT, `vrMaisIdentityId` obrigatório |
| Remover | `DELETE /api/v1/organization/time-control/people/{personId}` | Desativa pessoa e conta; histórico preservado; repetição é idempotente |
| Reativar | `POST /api/v1/organization/time-control/people/{personId}/reactivate` | Reabre pessoa e conta existente ou cria novo convite, conforme a API T23 |
| Reenviar convite | `POST /api/v1/organization/invitations/{invitationId}/resend` | Somente convite pendente confirmado pela consulta de convites |

Somente o ADM da Conceito usa as rotas organizacionais nesta web. A conta técnica não acessa Colaboradores. Incluir, trocar tipo, remover e reenviar convite não estão disponíveis ao colaborador. O envio de convite é enfileirado; 201/204 não comprovam entrega nem aceite. A web não repete gravações após resposta de rede incerta.

A T2 da API não publica edição de nome/e-mail da pessoa. Essa ação fica fora da interface até existir rota e contrato. A situação das integrações usa `GET /organization/time-control/synchronizations/latest`; não foi inventada uma rota de saúde separada.

`src/admin/collaborators-api.ts` usa os tipos gerados do OpenAPI integrado. Testes usam perfis fictícios e não são homologação com Monday, VR ou SMTP.

Na apresentação T16, o seletor consulta perfis ativos livres (`mapped=false`) e, quando a lista está vazia, perfis já vinculados (`mapped=true`) para distinguir cadastro existente de integração sem perfis. Erro de leitura oferece nova tentativa. A lista fixa a coluna Nome durante a rolagem.

Na T24, **Mostrar removidos** oferece **Reativar** com confirmação. Se a inclusão responder 409 `pessoa_removida` com `personId`, o formulário oferece reativar o cadastro existente, sem repetir a inclusão. A API valida conta e perfis anteriores; a web apenas mostra o resultado ou o erro.

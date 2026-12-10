# Colaboradores — contrato consumido pela web

O ADM vê uma lista única de pessoas cadastradas. A API devolve `employmentType` (`clt` ou `pj` no JSON) e `isActive`; convite pendente é mostrado quando não há conta vinculada nem aceite. A situação “Removido” usa `isActive: false`. A web não infere acesso por filtros próprios.

| Ação | Método e rota da API | Dados relevantes |
|---|---|---|
| Listar | `GET /api/v1/organization/time-control/people` | `search`, `page`, `pageSize`, `includeRemoved=true` para ADM |
| Buscar perfis | `GET /api/v1/organization/time-control/external-identities` | `source=monday/vrMais`, busca e perfis ativos sem pessoa |
| Incluir e convidar | `POST /api/v1/organization/time-control/people/invitations` | Nome, e-mail, `employmentType`, Monday; VR obrigatório para CLT, ausente para PJ |
| Trocar tipo | `PATCH /api/v1/organization/time-control/people/{personId}/employment-type` | `employmentType`; ao ir para CLT, `vrMaisIdentityId` obrigatório |
| Remover | `DELETE /api/v1/organization/time-control/people/{personId}` | Desativa pessoa e conta; histórico preservado; repetição é idempotente |
| Reenviar convite | `POST /api/v1/organization/invitations/{invitationId}/resend` | Somente convite pendente confirmado pela consulta de convites |

`SystemAdmin` informa `organizationId` nas rotas organizacionais. `OrganizationAdmin` atua na organização da sessão. Incluir, trocar tipo, remover e reenviar convite não estão disponíveis ao colaborador. O envio de convite é enfileirado; 201/204 não comprovam entrega nem aceite. A web não repete gravações após resposta de rede incerta.

A T2 da API não publica edição de nome/e-mail da pessoa. Essa ação fica fora da interface até existir rota e contrato. A situação das integrações usa `GET /organization/time-control/synchronizations/latest`; não foi inventada uma rota de saúde separada.

Os campos temporários em `src/admin/collaborators-api.ts` estão marcados para troca pelos tipos gerados após incorporar o OpenAPI combinado de T1+T2. Testes usam perfis fictícios e não são homologação com Monday, VR ou SMTP.

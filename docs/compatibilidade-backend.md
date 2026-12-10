# Compatibilidade CEP-FRONT × CEP-API

A reestruturação de 10/12/2026 substitui o escopo da web descrito nas revisões anteriores. A base desta branch é `feature/reestruturacao-t7`. As telas de Painel e Relatórios são provisórias até a T8; as telas pessoais atuais permanecem até a T9. A T10 cuida do aplicativo Windows e do instalador. O [contexto atual](CONTEXTO-ATUAL.md) separa esses trabalhos.

## Contrato consumido

Os arquivos [OpenAPI da API](openapi-backend-current.json) e [OpenAPI consumido](openapi.json) devem ser cópias idênticas de `docs/openapi-current.json` da branch `feature/reestruturacao` da CEP-API após integrar T1 e T2. `src/auth/api-schema.d.ts` é gerado com `pnpm types:api` a partir do snapshot consumido. A incorporação do contrato combinado ainda está pendente: a branch da API está em `e1abaf1` (T1), enquanto a T2 está na worktree separada em `b8d8d0c`. Os snapshots atuais não comprovam T2.

| Recurso web | Contrato |
|---|---|
| Sessão | Login, refresh e logout web; refresh em cookie protegido de mesma origem, access token em memória |
| Colaboradores | [Lista, inclusão CLT/PJ, troca de tipo, remoção e reenvio](colaboradores.md) pela API organizacional |
| Avisos | Prévia, envio para uma pessoa ou todos, histórico de envios e caixa pessoal |
| Configurações | Tolerância, agendamentos, auditoria e último resultado das sincronizações |
| Telas pessoais atuais | Visão pessoal, histórico e análises existentes até a T9 |

`SystemAdmin` envia `organizationId` nas rotas organizacionais. A API impõe autorização e isolamento; a seleção no React não substitui isso. Monday e VR Mais são acessados pela API. O front não calcula horas, tolerância, destinatários ou períodos oficiais.

## Limites de validação

Os testes automatizados usam fixtures. Eles verificam o contrato consumido e o comportamento da interface, sem comprovar autenticação e dados reais, entrega de e-mail, integração Monday/VR, implantação ou versão executada da API. A edição de nome e e-mail de colaborador não tem rota publicada pela T2 e permanece fora da interface.

Ao atualizar a API, confirmar o commit executado antes de descrever homologação. Health check e Swagger de um processo antigo não provam a versão implantada. Publicação da web, da API e do MSI são ciclos distintos.

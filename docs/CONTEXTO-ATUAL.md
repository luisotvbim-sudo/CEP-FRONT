# Contexto atual do CEP-FRONT — reestruturação web T7

Base local: branch `feature/reestruturacao-t7` da CEP-FRONT. O [plano de 10/12/2026](https://github.com/luisotvbim-sudo/CEP-ORQUESTRADOR) define o produto desejado e prevalece sobre os contratos históricos. Consulte o SHA e o estado do checkout antes de editar.

## Implementação nesta base

- ADM web: cinco itens no menu. Painel e Relatórios mostram “Em construção” até a T8.
- Colaboradores: lista com nome, e-mail, tipo CLT/PJ e situação, busca e ações de incluir, trocar tipo, remover e reenviar convite. O tipo é escolha obrigatória; VR só é exigido para CLT. Métodos e rotas ficam em `src/admin/collaborators-api.ts`; ver [contrato do recurso](colaboradores.md).
- Avisos: envio manual para uma pessoa ou todos e histórico existente. Configurações: tolerância, agendamentos, auditoria e último resultado das integrações pela rota de sincronização existente.
- Colaborador: jornada, histórico, análises e notificações pessoais atuais, sem navegação por time. A T9 vai substituí-las.
- Web: apenas transporte HTTP. A interface de energia e a ponte WebView2 foram retiradas. O código Windows/instalador anterior permanece na árvore até a T10.

## Limites e próximos trabalhos

A API decide autorização, cálculo, períodos, tolerância, destinatários e sincronização. A web não consulta Monday ou VR diretamente. T8 implementará painel e relatório novos; T9 implementará Minhas horas; T10 substituirá o aplicativo Windows. A página pública de download ainda descreve o MSI anterior e deve ser atualizada junto da distribuição T10.

O aceite desta branch usa contratos e fixtures; execução de teste não equivale a homologação com banco, perfis externos, SMTP, Windows elevado, release ou produção. Ver [compatibilidade da API](compatibilidade-backend.md) para a base efetivamente consumida.

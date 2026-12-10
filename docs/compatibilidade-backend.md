# Compatibilidade CEP-FRONT × CEP-API

Contrato base desta branch: OpenAPI do checkout CEP-API em `5d4b7c2b613499b725a7de6188ef4cefe2645dc3`, copiado para [snapshot real](openapi-backend-current.json) e [contrato consumido](openapi.json). Os tipos em `src/auth/api-schema.d.ts` foram gerados com `pnpm types:api`. A versão exata executada no contêiner local não foi comprovada por SHA.

Na T16, o contrato de `GET /organization/time-control/notification-dispatches` informa lote, estado, período, mensagem manual, contagem e horários de criação/conclusão. Não informa pessoa e dia de cada entrega, texto final recebido, horário de entrega ou leitura. A interface mostra somente a evidência disponível. O contrato pessoal de `overview` continua sem consulta por data para abrir avisos antigos diretamente em Minhas horas. O snapshot consumido permanece enquanto a branch de API da ordem T16 não é identificada; copiar uma API local mais antiga regrediria os campos T9.

| Recurso | Contrato consumido |
|---|---|
| Sessão web | Login, refresh e logout por cookie protegido de mesma origem; access token apenas em memória |
| Colaboradores | Pessoas, convite, CLT/PJ, troca de tipo, remoção e perfis externos |
| Painel e Relatórios | `limits-panel` e detalhe dos dias; sincronização administrativa; Excel gerado na web |
| Avisos do Painel | `panel-preview` e `panel-send`, com `requestId` e contagem efetiva da resposta |
| Minhas horas | `overview` diário/semanal/sprint, atualização pessoal e caixa de avisos com `read-all` |

A API ainda não oferece, na rota pessoal, tarefas, timer, batidas, mês, datas livres ou detalhe de um dia escolhido. A rota organizacional do Painel não foi reutilizada para o colaborador. Veja [Minhas horas](minhas-horas.md). Os testes de navegador com fixtures não equivalem a homologação de integrações reais; a API local usa simulador e contas de teste.

# Minhas horas — contrato pessoal

Na T24, tarefas `running` recebem **em andamento**. Quando o total Monday e a duração dessas tarefas são conhecidos, Hoje explica quanto do total já vem das tarefas em andamento; os valores continuam sendo os da API.

O topo usa `GET /api/v1/me/time-control/overview?period=daily`. Semana e quinzena conservam os totais oficiais de `overview` (`weekly` e `sprint`). Hoje e a lista de dias usam `GET /api/v1/me/time-control/days?from=&to=`: tarefas Monday, horários e batidas são exibidos como recebidos. Batidas com `vr.details[].justified` aparecem como **Ponto informado**. A semana do PJ no topo usa `week.mondaySeconds` da mesma rota. Valores nulos aparecem como `—`.

Semana passada, mês e datas escolhidas consultam a rota de dias. O formulário limita a 31 dias inclusivos, pois esse é o máximo da API. Nesses recortes, a tela mostra os dias, sem fabricar um total oficial do período. O aviso pode abrir diretamente um dia anterior por essa mesma rota. A lista de feriados usa `GET /api/v1/time-control/holidays` e apresenta nome e tipo; se ela falhar, os dias continuam visíveis e a tela informa que os feriados estão indisponíveis.

CLT pode informar um horário esquecido com `POST /api/v1/me/time-control/punch-justifications` (`date`, `time`), consultar a lista pessoal e remover um registro pendente com `DELETE /{id}` antes de `expiraEm`. A interface confere dia útil entre hoje e seis dias anteriores e HH:mm; a API revalida as regras, limite e duplicidade. A batida informada não altera o VR Mais. Os estados são **Pendente até…**, **Ajustado** e **Não ajustado — peça o ajuste ao RH**. PJ não recebe esse formulário.

O sino continua em `GET /me/notifications`, `POST /{id}/read` e `POST /read-all`. Atualizar agora chama `POST /me/time-control/refresh` uma vez por clique; resposta incerta não provoca repetição. O browser conserva apenas o access token em memória, com refresh em cookie protegido de mesma origem.

Na API local observada em 10/12/2026, Alice e Hugo receberam HTTP 200 em `days` e `punch-justifications`, mas HTTP 403 em `holidays`; o ADM recebeu HTTP 200 em `holidays`. Portanto, a explicação nominal do feriado na sessão pessoal ainda depende da autorização da API executada. As capturas em `testes/ui/rodada-2-correcoes/` mostram a leitura real dessa instância, sem comprovar fontes externas ou produção.

## T22

`incomplete` ou VR desconhecido aparece como **A conferir — falta dado do ponto**, `folga` como **Folga** e `odd_punches` com orientação para conferir batidas ímpares. A indisponibilidade de feriados só aparece quando a consulta falha e o recorte contém um dia marcado como feriado; um recorte sem feriado não exibe esse aviso.

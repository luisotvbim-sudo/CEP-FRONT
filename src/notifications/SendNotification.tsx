import { useEffect, useRef, useState } from 'react'
import { AdminApi } from '../admin/api'
import { NotificationApi, periodLabels, type Period } from './api'
import { dispatchLabels } from './labels'
import { date, timestamp } from '../admin/format'
import { Empty, Loading, PageHeading, Pagination, QueryError } from '../admin/ui'
import { useAction, useQuery } from '../hooks/async'
import { FormNotice } from '../components/FormNotice'

function panelContext(row: NonNullable<Awaited<ReturnType<NotificationApi['dispatches']>>['items']>[number]) {
  const name = row.recipients?.length ? row.recipients.map((person) => person.name || 'Colaborador').join(', ') : 'Colaborador'
  const criterion = row.panelCriterion === 'faltou_lancar' ? 'Faltou lançar no Monday' : row.panelCriterion === 'saldo' ? 'Saldo' : row.panelCriterion === 'divergencia' ? 'Diferença dos dias' : 'Aviso do painel'
  const from = row.panelFrom ?? row.recipients?.[0]?.from
  const to = row.panelTo ?? row.recipients?.[0]?.to
  const interval = from && to ? from.slice(0, 4) === to.slice(0, 4)
    ? `${date(from).slice(0, 5)}–${date(to).slice(0, 5)}` : `${date(from)}–${date(to)}` : 'Período indisponível'
  return `${name} · ${criterion} · ${interval}`
}

export function SendNotification({
  api,
  peopleApi,
}: {
  api: NotificationApi
  peopleApi: AdminApi
}) {
  const people = useQuery(() => peopleApi.visiblePeople(), [peopleApi])
  const [recipientScope, setRecipientScope] = useState<'all' | 'person'>('all')
  const [userId, setUserId] = useState('')
  const [period, setPeriod] = useState<Period>('daily')
  const [message, setMessage] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [notice, setNotice] = useState('')
  const [page, setPage] = useState(1)
  const dispatches = useQuery(() => api.dispatches(page), [api, page])
  const preview = useQuery(
    () => recipientScope === 'person' && !userId ? Promise.resolve(null) : api.preview(period, recipientScope === 'all' ? '' : userId),
    [api, period, recipientScope, userId],
  )
  const action = useAction()
  // The same key is retained after an uncertain network response; never resend blindly.
  const requestId = useRef(crypto.randomUUID())
  function changed() {
    setConfirmed(false)
    setNotice('')
    requestId.current = crypto.randomUUID()
  }
  useEffect(() => {
    const timer = setInterval(dispatches.reload, 15_000)
    return () => clearInterval(timer)
  }, [dispatches.reload])
  return (
    <>
      <PageHeading
        title="Enviar aviso agora"
        description="Cada destinatário recebe sua própria análise. Um único envio reúne mensagem e resultado, sem repetir avisos por problema."
      />
      <form
        className="admin-panel notification-form"
        onSubmit={(event) => {
          event.preventDefault()
          if (!confirmed || !preview.data?.recipientCount || (recipientScope === 'person' && !userId)) return
          void action.run(async () => {
            await api.send({
              userId: recipientScope === 'person' ? userId : null,
              period,
              message: message.trim(),
              requestId: requestId.current,
            })
            setNotice(
              `Pedido registrado. A prévia tinha ${preview.data!.recipientCount} ${preview.data!.recipientCount === 1 ? 'pessoa' : 'pessoas'}. Confira o resultado no histórico; o pedido ainda não confirma a entrega.`,
            )
            setConfirmed(false)
            requestId.current = crypto.randomUUID()
            dispatches.reload()
          })
        }}
      >
        <QueryError error={people.error} retry={people.reload} />
        <fieldset className="unframed employment-options">
          <legend>Destinatário</legend>
          <label><input type="radio" name="recipientScope" checked={recipientScope === 'all'} onChange={() => { setRecipientScope('all'); changed() }} /> Todos</label>
          <label><input type="radio" name="recipientScope" checked={recipientScope === 'person'} onChange={() => { setRecipientScope('person'); changed() }} /> Uma pessoa</label>
        </fieldset>
        {recipientScope === 'person' && <label>
          Escolha a pessoa
          <select value={userId} onChange={(e) => { setUserId(e.target.value); changed() }} disabled={action.pending}>
            <option value="">Selecione</option>
            {people.data?.filter((person) => person.userId).map((person) => (
              <option key={person.id} value={person.userId!}>{person.displayName} · {person.email}</option>
            ))}
          </select>
        </label>}
        <label>
          Análise
          <select
            value={period}
            disabled={action.pending}
            onChange={(e) => {
              setPeriod(e.target.value as Period)
              changed()
            }}
          >
            {Object.entries(periodLabels)
              .filter(([key]) => key !== 'previousDay')
              .map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
          </select>
        </label>
        <label>
          Mensagem
          <textarea
            value={message}
            required
            maxLength={2000}
            disabled={action.pending}
            onChange={(e) => {
              setMessage(e.target.value)
              changed()
            }}
          />
        </label>
        <QueryError error={preview.error} retry={preview.reload} />
        {preview.pending ? (
          <Loading text="Consultando período e destinatários…" />
        ) : (
          preview.data && (
            <p>
              {preview.data.recipientCount > 0 ? `Prévia: ${preview.data.recipientCount} ${preview.data.recipientCount === 1 ? 'pessoa pode receber' : 'pessoas podem receber'}` : 'Ninguém receberá este aviso; não há problema para avisar neste período'}, de {date(preview.data.from)} a{' '}
              {date(preview.data.to)}. Dados consultados em {timestamp(preview.data.cutoff)}.
            </p>
          )
        )}
        <label className="notification-check">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
          />{' '}
          Confirmo a mensagem e os destinatários acima
        </label>
        <FormNotice error={action.error} />
        {notice && <p role="status">{notice}</p>}
        <button
          className="primary-button"
          title={!confirmed ? 'Confirme a mensagem e os destinatários.' : !preview.data?.recipientCount ? 'Nenhum destinatário disponível na prévia.' : !message.trim() ? 'Escreva a mensagem.' : undefined}
          disabled={
            action.pending ||
            !confirmed ||
            preview.pending ||
            !preview.data?.recipientCount ||
            !message.trim() ||
            (recipientScope === 'person' && !userId)
          }
        >
          Enviar notificação
        </button>
        {!confirmed && <p className="muted">Confirme a mensagem e os destinatários para enviar.</p>}
      </form>
      <section className="admin-panel">
        <div className="panel-toolbar">
          <h2>Histórico de envios</h2>
          <button className="secondary-button" onClick={dispatches.reload}>
            Atualizar
          </button>
        </div>
        <QueryError error={dispatches.error} retry={dispatches.reload} />
        {dispatches.refreshing && <Loading text="Atualizando histórico de envios…" />}
        {dispatches.initialLoading ? (
          <Loading />
        ) : (
          <div className="notification-list" aria-busy={dispatches.refreshing}>
            {dispatches.data?.items?.map((row) => (
              <article key={row.id}>
                <div>
                  <strong>
                    {dispatchLabels[row.status] ?? row.status} · {periodLabels[row.period]}
                  </strong>
                  <p>{row.message}</p>
                  <small>
                    Pedido em {timestamp(row.createdAt)} · {row.recipientCount ? `${row.recipientCount} ${row.recipientCount === 1 ? 'pessoa recebeu' : 'pessoas receberam'}` : 'Nenhuma pessoa recebeu este aviso'}
                    {row.completedAt ? ` · Processado em ${timestamp(row.completedAt)}` : ''}
                    {row.errorCode ? ` · ${row.errorCode}` : ''}
                  </small>
                  <small>{row.panelPersonId || row.panelCriterion ? panelContext(row) : `${row.recipients?.length ? row.recipients.map((person) => person.name || people.data?.find((item) => item.userId === person.userId)?.displayName || 'Colaborador').join(', ') : row.userId ? `Conta: ${people.data?.find((person) => person.userId === row.userId)?.displayName ?? row.userId}` : 'Envio para várias pessoas'} · ${periodLabels[row.period]}`}</small>
                  {!!row.recipients?.some((person) => person.days?.length) && <small>Dias: {row.recipients.map((person) => person.days?.map(date).join(', ')).filter(Boolean).join('; ')}</small>}
                </div>
              </article>
            ))}
          </div>
        )}
        {!dispatches.initialLoading && dispatches.data?.total === 0 && (
          <Empty title="Nenhum envio">
            <p>As solicitações e seus resultados aparecerão aqui.</p>
          </Empty>
        )}
        <Pagination
          page={page}
          total={dispatches.data?.total ?? 0}
          size={20}
          onPage={setPage}
          pending={dispatches.pending}
        />
      </section>
    </>
  )
}

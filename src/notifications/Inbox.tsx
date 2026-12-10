import { useEffect, useState } from 'react'
import { NotificationApi } from './api'
import { AnalysisDetails } from './AnalysisDetails'
import { timestamp } from '../admin/format'
import { Empty, Loading, PageHeading, Pagination, QueryError } from '../admin/ui'
import { useAction, useQuery } from '../hooks/async'
import { FormNotice } from '../components/FormNotice'

export function Inbox({
  api,
  compact = false,
  onRead,
  onSelect,
}: {
  api: NotificationApi
  compact?: boolean
  onRead?(): void
  onSelect?(day: string): void
}) {
  const [page, setPage] = useState(1)
  const [unread, setUnread] = useState(true)
  const result = useQuery(() => api.inbox(page, unread), [api, page, unread])
  const action = useAction()
  useEffect(() => {
    const timer = setInterval(result.reload, 60_000)
    return () => clearInterval(timer)
  }, [result.reload])
  return (
    <>
      {compact ? (
        <button className="secondary-button" onClick={result.reload}>
          Atualizar notificações
        </button>
      ) : (
        <PageHeading
          title="Minhas notificações"
          description="Leia seus avisos e confira os detalhes."
          action={
            <button className="secondary-button" onClick={result.reload}>
              Atualizar
            </button>
          }
        />
      )}
      <section className="admin-panel">
        <button className="secondary-button" disabled={action.pending || !result.data?.items?.some((item) => !item.readAt)} onClick={() => void action.run(async () => { await api.readAll(); result.reload(); onRead?.() })}>Marcar todas como lidas</button>
        <label className="notification-check">
          <input
            type="checkbox"
            checked={unread}
            onChange={(e) => {
              setUnread(e.target.checked)
              setPage(1)
            }}
          />{' '}
          Somente não lidas
        </label>
        <QueryError error={result.error} retry={result.reload} />
        <FormNotice error={action.error} />
        {result.refreshing && <Loading text="Atualizando notificações…" />}
        {result.initialLoading ? (
          <Loading />
        ) : (
          <div className="notification-list" aria-busy={result.refreshing}>
            {result.data?.items?.map((row) => (
              <article key={row.id}>
                <div>
                  <strong>
                    {row.readAt ? 'Lida' : 'Não lida'} · {timestamp(row.createdAt)}
                  </strong>
                  {row.deliveredAt && (
                    <p className="muted">
                      Recebido em {timestamp(row.deliveredAt)}.
                    </p>
                  )}
                  <p>{row.message} {onSelect && row.affectedDates?.[0] && <span>Confira o lançamento deste dia.</span>}</p>
                  {onSelect && row.affectedDates?.[0] && <button className="secondary-button" disabled={action.pending} onClick={() => void action.run(async () => { if (!row.readAt) await api.read(row.id); onRead?.(); onSelect(row.affectedDates![0]); requestAnimationFrame(() => document.getElementById(`dia-${row.affectedDates![0]}`)?.scrollIntoView({ block: 'center' })) })}>Ver dia {row.affectedDates[0].slice(8, 10)}/{row.affectedDates[0].slice(5, 7)}</button>}
                  <details>
                    <summary>Ver análise anexada</summary>
                    <AnalysisDetails value={row.analysis} />
                  </details>
                  {!row.readAt && (
                    <button
                      className="secondary-button"
                      disabled={action.pending}
                      onClick={() =>
                        void action.run(async () => {
                          await api.read(row.id)
                          result.reload()
                          onRead?.()
                        })
                      }
                    >
                      Marcar como lida
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
        {!result.initialLoading && result.data?.total === 0 && (
          <Empty title="Nenhuma notificação neste filtro">
            <p>Não há mensagens para mostrar.</p>
          </Empty>
        )}
        <Pagination
          page={page}
          total={result.data?.total ?? 0}
          size={20}
          onPage={setPage}
          pending={result.pending}
        />
      </section>
    </>
  )
}

import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { AuthClient } from '../auth/auth-client'
import type { components } from '../auth/api-schema'
import { organizationPath, query } from '../api/query'
import { useAction, useQuery } from '../hooks/async'
import { FormNotice } from '../components/FormNotice'
import { date, daysBeforeToday, duration, today, validatePeriod } from './format'
import { Loading, PageHeading, QueryError } from './ui'
import './hours-summary.css'

type Schema = components['schemas']
type Panel = Schema['HoursPanelResponse']
type Person = Schema['HoursPanelPerson']
type Preview = Schema['HoursPanelPreview']
type Criterion = 'balance' | 'divergence'
type Column =
  | 'name'
  | 'monday'
  | 'vr'
  | 'balance'
  | 'divergence'
  | 'balancePercent'
  | 'divergencePercent'
  | 'days'
  | 'excluded'
  | 'incomplete'
const columns: { key: Column; label: string; value(person: Person): string | number | null }[] = [
  { key: 'name', label: 'Pessoa', value: (p) => p.name },
  { key: 'monday', label: 'Monday', value: (p) => p.totals.mondaySeconds },
  { key: 'vr', label: 'VR Mais', value: (p) => p.totals.vrSeconds },
  { key: 'balance', label: 'Diferença de horas', value: (p) => p.totals.deltaSeconds },
  {
    key: 'divergence',
    label: 'Divergência absoluta',
    value: (p) => p.totals.absoluteDivergenceSeconds,
  },
  {
    key: 'balancePercent',
    label: 'Percentual acumulado',
    value: (p) => p.percentage.balancePercent,
  },
  {
    key: 'divergencePercent',
    label: 'Percentual de divergência',
    value: (p) => p.percentage.divergencePercent,
  },
  { key: 'days', label: 'Dias considerados', value: (p) => p.totals.personDays },
  { key: 'excluded', label: 'Dias excluídos', value: (p) => p.percentage.excludedDays },
  { key: 'incomplete', label: 'Dias incompletos', value: (p) => p.percentage.incompleteDays },
]
const percent = (value: number | null) =>
  value === null
    ? 'Indisponível'
    : value.toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + '%'

export function HoursPanelPage({
  client,
  organizationId,
}: {
  client: AuthClient
  organizationId?: string
}) {
  const [period, setPeriod] = useState(() => ({ from: daysBeforeToday(6), to: today() }))
  const [draft, setDraft] = useState(period)
  const [criterion, setCriterion] = useState<Criterion>('divergence')
  const [day, setDay] = useState('')
  const [onlyAbove, setOnlyAbove] = useState(false)
  const [sort, setSort] = useState<{ key: Column; descending: boolean }>({
    key: 'divergencePercent',
    descending: true,
  })
  const [validation, setValidation] = useState('')
  const [preview, setPreview] = useState<{ value: Preview; key: string; requestId: string }>()
  const [success, setSuccess] = useState('')
  const action = useAction()
  const path = (suffix = '') =>
    organizationPath('/organization/time-control/hours-panel' + suffix, organizationId)
  const result = useQuery(
    () => client.request<Panel>('GET', path(query(period))),
    [client, organizationId, period.from, period.to],
  )
  const selectionKey = JSON.stringify([organizationId, period, criterion, day])
  const latestSelection = useRef(selectionKey)
  useEffect(() => {
    latestSelection.current = selectionKey
  }, [selectionKey])
  const applied = draft.from === period.from && draft.to === period.to
  const validDay = !day || (day >= period.from && day <= period.to)
  const ready = applied && !result.pending && !result.error && !!result.data && validDay
  const currentPreview = preview?.key === selectionKey && ready ? preview : undefined
  const body = () => ({ from: period.from, to: period.to, criterion, day: day || null })
  const rows = (result.error || !validDay ? [] : (result.data?.people ?? []))
    .map((person) => {
      const selected = day ? person.days.find((item) => item.day === day) : undefined
      return selected
        ? { ...person, totals: selected.totals, percentage: selected.percentage }
        : person
    })
    .filter((person) => {
      if (!onlyAbove) return true
      const value = day
        ? person.days.find((item) => item.day === day)?.percentage
        : person.percentage
      const index = criterion === 'balance' ? value?.balancePercent : value?.divergencePercent
      return index != null && Math.abs(index) > (result.data?.limitPercent ?? 7)
    })
    .sort((left, right) => {
      const column = columns.find((item) => item.key === sort.key)!
      const a = column.value(left),
        b = column.value(right)
      if (a === null) return b === null ? left.name.localeCompare(right.name, 'pt-BR') : 1
      if (b === null) return -1
      const order = typeof a === 'string' ? a.localeCompare(String(b), 'pt-BR') : a - Number(b)
      return (sort.descending ? -order : order) || left.name.localeCompare(right.name, 'pt-BR')
    })
  function apply(event: FormEvent) {
    event.preventDefault()
    const error =
      validatePeriod(draft.from, draft.to) ??
      (draft.to > today() ? 'A data final não pode ser futura.' : '')
    setValidation(error)
    if (error) return
    setPreview(undefined)
    setSuccess('')
    setDay('')
    if (draft.from === period.from && draft.to === period.to) result.reload()
    else setPeriod(draft)
  }
  function preset(value: string) {
    const selected = result.data?.periods.find((item) => item.period === value)
    if (selected) setDraft({ from: selected.from, to: selected.to })
  }
  return (
    <>
      <PageHeading
        title="Painel de horas · 7%"
        description="Compare os percentuais acumulado e de divergência sobre as horas VR dos dias considerados."
      />
      <form className="admin-panel hours-period" onSubmit={apply}>
        <label>
          Atalho de período
          <select
            defaultValue=""
            onChange={(event) => preset(event.target.value)}
            disabled={action.pending || !result.data}
          >
            <option value="" disabled>
              Personalizado
            </option>
            <option value="daily">Diário</option>
            <option value="weekly">Semanal</option>
            <option value="sprint">Sprint</option>
          </select>
        </label>
        <label>
          De
          <input
            type="date"
            required
            value={draft.from}
            max={today()}
            disabled={action.pending}
            onChange={(e) => setDraft({ ...draft, from: e.target.value })}
          />
        </label>
        <label>
          Até
          <input
            type="date"
            required
            value={draft.to}
            max={today()}
            disabled={action.pending}
            onChange={(e) => setDraft({ ...draft, to: e.target.value })}
          />
        </label>
        <button className="secondary-button" disabled={action.pending}>
          Consultar período
        </button>
        {validation && <p role="alert">{validation}</p>}
      </form>
      <section className="admin-panel hours-overview">
        <p>
          O índice exclui sábados, domingos e dias sem registros nas duas fontes. Base zero, dados
          incompletos ou dia em andamento deixam o percentual indisponível. O percentual acumulado
          mantém o sinal e usa sua magnitude para o limite.
        </p>
        <label>
          Critério
          <select
            aria-label="Critério"
            value={criterion}
            disabled={action.pending}
            onChange={(e) => {
              setCriterion(e.target.value as Criterion)
              setSuccess('')
            }}
          >
            <option value="divergence">Percentual de divergência</option>
            <option value="balance">Percentual acumulado</option>
          </select>
        </label>
        {!validDay && <p role="alert">Selecione um dia dentro do período consultado.</p>}
        <label>
          Dia específico para filtro e envio (opcional)
          <input
            type="date"
            min={period.from}
            max={period.to}
            value={day}
            disabled={action.pending}
            onChange={(e) => {
              setDay(e.target.value)
              setSuccess('')
            }}
          />
        </label>
        <label>
          <input
            type="checkbox"
            checked={onlyAbove}
            onChange={(e) => setOnlyAbove(e.target.checked)}
          />
          Mostrar somente acima de 7%
        </label>
        <p>
          {date(period.from)} a {date(period.to)}
          {day && ' · Dia selecionado ' + date(day)} · {rows.length} pessoas exibidas
        </p>
        <p>As colunas, o filtro e o envio usam o mesmo recorte selecionado.</p>
        <button
          className="primary-button compact"
          disabled={!ready || action.pending}
          onClick={() =>
            void action.run(async () => {
              const key = selectionKey
              const value = await client.request<Preview>('POST', path('/preview'), {
                requestId: crypto.randomUUID(),
                ...body(),
              })
              if (latestSelection.current === key)
                setPreview({ value, key, requestId: crypto.randomUUID() })
            })
          }
        >
          Conferir destinatários acima de 7%
        </button>
        {currentPreview && (
          <section aria-label="Prévia do envio">
            <h2>{currentPreview.value.recipients.length} destinatários</h2>
            <p>
              {criterion === 'balance' ? 'Percentual acumulado' : 'Percentual de divergência'} ·{' '}
              {day ? date(day) : date(period.from) + ' a ' + date(period.to)}
            </p>
            <p>
              {currentPreview.value.excludedCount} pessoas fora do critério ou sem conta ativa. O
              envio revalida os dados.
            </p>
            <ul>
              {currentPreview.value.recipients.map((item) => (
                <li key={item.personId}>
                  <strong>{item.name}</strong>
                  <p>{item.message}</p>
                </li>
              ))}
            </ul>
            <button
              className="primary-button compact"
              disabled={action.pending || currentPreview.value.recipients.length === 0}
              onClick={() =>
                void action.run(async () => {
                  const sent = await client.request<Schema['HoursPanelSent']>(
                    'POST',
                    path('/send'),
                    { requestId: currentPreview.requestId, ...body() },
                  )
                  setPreview(undefined)
                  setSuccess(
                    sent.recipientCount + ' notificações registradas na caixa dos destinatários.',
                  )
                })
              }
            >
              Confirmar envio das notificações
            </button>
          </section>
        )}
        <FormNotice error={action.error} />
        {success && <p role="status">{success}</p>}
      </section>
      <QueryError error={result.error} retry={result.reload} />
      {result.pending && <Loading />}
      <div className="admin-panel hours-table">
        <table>
          <caption>Horas por pessoa. Clique nos cabeçalhos para ordenar.</caption>
          <thead>
            <tr>
              {columns.map((column) => (
                <th
                  key={column.key}
                  scope="col"
                  aria-sort={
                    sort.key === column.key
                      ? sort.descending
                        ? 'descending'
                        : 'ascending'
                      : 'none'
                  }
                >
                  <button
                    className="text-button"
                    onClick={() =>
                      setSort({
                        key: column.key,
                        descending: sort.key === column.key ? !sort.descending : false,
                      })
                    }
                  >
                    {column.label}
                    {sort.key === column.key ? (sort.descending ? ' ↓' : ' ↑') : ''}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((person) => (
              <tr key={person.id}>
                {columns.map((column) => {
                  const value = column.value(person)
                  return (
                    <td key={column.key}>
                      {['monday', 'vr', 'balance', 'divergence'].includes(column.key)
                        ? duration(value as number | null)
                        : column.key.endsWith('Percent')
                          ? percent(value as number | null)
                          : value}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {ready && rows.length === 0 && <p>Nenhuma pessoa encontrada para este filtro.</p>}
      </div>
    </>
  )
}

import { useEffect, useMemo, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  Bell,
  CalendarDays,
  ChartNoAxesCombined,
  Download,
  Eye,
  RefreshCw,
  Search,
  X,
} from 'lucide-react'
import type { AuthClient } from '../../auth/auth-client'
import { AuthError } from '../../auth/auth-client'
import {
  createPanelApi,
  type IndexKind,
  type NotifyPreview,
  type PanelData,
  type PanelDay,
  type PanelPerson,
  type PanelServices,
  type Period,
  type PersonType,
} from './panel-api'
import {
  above,
  hours,
  localToday,
  longPeriod,
  percent,
  selectedPeriod,
  updatedLabel,
  validatePanelPeriod,
} from './panel-format'
import './panel.css'

type SortKey =
  | 'name'
  | 'mondaySeconds'
  | 'baseSeconds'
  | 'differenceSeconds'
  | 'balancePercent'
  | 'divergencePercent'
  | 'outsideDays'
  | 'outsideWeeks'
  | 'deadDays'
  | 'situation'
type Sort = { key: SortKey; direction: 'asc' | 'desc' }
const dayLabels: Record<PanelDay['status'], string> = {
  outside: 'Fora do limite',
  dayOff: 'Folga',
  missingPunch: 'Sem ponto no VR',
  dead: 'Dia sem lançamento',
  partial: 'Parcial',
  ok: 'Dentro do limite',
}
const unknown = 'Dado ainda indisponível'

function value(text: string) {
  return <span title={text === '—' ? unknown : undefined}>{text}</span>
}
function signed(valueSeconds: number | null) {
  const result = hours(valueSeconds)
  return result === '—' || valueSeconds == null || valueSeconds <= 0 ? result : `+${result}`
}
function clock(valueAt: string | null) {
  if (!valueAt) return '—'
  if (/^\d{2}:\d{2}(?::\d{2})?$/.test(valueAt)) return valueAt.slice(0, 5)
  const parsed = new Date(valueAt)
  return Number.isNaN(parsed.valueOf())
    ? '—'
    : new Intl.DateTimeFormat('pt-BR', {
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'America/Sao_Paulo',
      }).format(parsed)
}
function sortPeople(people: PanelPerson[], sort: Sort, criterion: IndexKind) {
  const field = sort.key
  const key = (person: PanelPerson) =>
    field === 'situation' ? Number(above(person, criterion)) : person[field]
  return [...people].sort((a, b) => {
    const left = key(a)
    const right = key(b)
    if (left == null && right == null) return a.name.localeCompare(b.name, 'pt-BR')
    if (left == null) return 1
    if (right == null) return -1
    const comparison =
      typeof left === 'string' && typeof right === 'string'
        ? left.localeCompare(right, 'pt-BR')
        : Number(left) - Number(right)
    return (
      (sort.direction === 'asc' ? comparison : -comparison) || a.name.localeCompare(b.name, 'pt-BR')
    )
  })
}
function personColumns(type: PersonType): { key: SortKey; label: string }[] {
  return [
    { key: 'name', label: 'Colaborador' },
    { key: 'mondaySeconds', label: 'Monday' },
    { key: 'baseSeconds', label: type === 'clt' ? 'VR' : 'Meta' },
    { key: 'differenceSeconds', label: 'Diferença' },
    { key: 'balancePercent', label: 'Saldo %' },
    { key: 'divergencePercent', label: 'Divergência %' },
    { key: 'outsideDays', label: 'Dias fora' },
    ...(type === 'pj'
      ? [
          { key: 'outsideWeeks' as const, label: 'Semanas fora' },
          { key: 'deadDays' as const, label: 'Dias mortos' },
        ]
      : [{ key: 'situation' as const, label: 'Situação' }]),
  ]
}

export function PanelPage({
  client,
  services,
  mode = 'panel',
}: {
  client?: AuthClient
  services?: PanelServices
  mode?: 'panel' | 'reports'
}) {
  const api = useMemo(
    () => services ?? (client ? createPanelApi(client) : null),
    [services, client],
  )
  const [type, setType] = useState<PersonType>('clt')
  const [period, setPeriod] = useState<Period>(() => selectedPeriod('week'))
  const [draft, setDraft] = useState(period)
  const [periodChoice, setPeriodChoice] = useState('week')
  const [criterion, setCriterion] = useState<IndexKind>('dailyDifferences')
  const [onlyAbove, setOnlyAbove] = useState(false)
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState<Sort>({ key: 'divergencePercent', direction: 'desc' })
  const [data, setData] = useState<PanelData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [preparing, setPreparing] = useState(false)
  const [revision, setRevision] = useState(0)
  const [detailPerson, setDetailPerson] = useState<PanelPerson | null>(null)
  const [days, setDays] = useState<PanelDay[]>([])
  const [daysLoading, setDaysLoading] = useState(false)
  const [daysError, setDaysError] = useState('')
  const [expandedDay, setExpandedDay] = useState<string | null>(null)
  const [notifyPerson, setNotifyPerson] = useState<PanelPerson | 'all' | null>(null)
  const [preview, setPreview] = useState<NotifyPreview | null>(null)
  const [notifyBusy, setNotifyBusy] = useState(false)
  const [notifyError, setNotifyError] = useState('')
  const [note, setNote] = useState('')
  const [requestId, setRequestId] = useState('')
  const [notice, setNotice] = useState('')
  const [exportBusy, setExportBusy] = useState(false)
  const [syncBusy, setSyncBusy] = useState(false)

  useEffect(() => {
    if (!api) return
    let active = true
    api.load(type, period).then(
      (result) => {
        if (active) {
          setData(result)
          setError('')
          setPreparing(false)
          setLoading(false)
        }
      },
      (failure) => {
        if (active) {
          setData(null)
          setPreparing(failure instanceof AuthError && failure.status === 404)
          setError(failure instanceof AuthError && failure.status === 404 ? '' : 'Não foi possível carregar o painel. Tente novamente.')
          setLoading(false)
        }
      },
    )
    return () => {
      active = false
    }
  }, [api, type, period, revision])
  useEffect(() => {
    if (!api || !detailPerson) return
    let active = true
    api.days(detailPerson.id, period).then(
      (result) => {
        if (active) {
          setDays(result)
          setDaysLoading(false)
        }
      },
      () => {
        if (active) {
          setDaysError('Não foi possível carregar os dias.')
          setDaysLoading(false)
        }
      },
    )
    return () => {
      active = false
    }
  }, [api, detailPerson, period])

  const people = useMemo(
    () =>
      sortPeople(
        (data?.people ?? []).filter(
          (person) =>
            (!onlyAbove || above(person, criterion)) &&
            person.name.toLocaleLowerCase('pt-BR').includes(search.toLocaleLowerCase('pt-BR')),
        ),
        sort,
        criterion,
      ),
    [data, onlyAbove, criterion, search, sort],
  )
  const aboveCount = data
    ? criterion === 'balance'
      ? data.aboveBalanceCount
      : data.aboveDivergenceCount
    : 0
  function choosePeriod(choice: 'today' | 'yesterday' | 'week' | 'sprint') {
    const next = selectedPeriod(choice)
    setPeriodChoice(choice)
    setDraft(next)
    setPeriod(next)
    setLoading(true)
    setDetailPerson(null)
  }
  function applyDates() {
    const problem = validatePanelPeriod(draft)
    if (problem) {
      setError(problem)
      return
    }
    setError('')
    setPeriod(draft)
    setLoading(true)
    setDetailPerson(null)
  }
  function changeSort(key: SortKey) {
    setSort((current) =>
      current.key === key
        ? { key, direction: current.direction === 'desc' ? 'asc' : 'desc' }
        : { key, direction: key === 'name' ? 'asc' : 'desc' },
    )
  }
  function openDays(person: PanelPerson) {
    setDetailPerson(person)
    setDays([])
    setDaysError('')
    setDaysLoading(true)
    setExpandedDay(null)
  }
  async function openPreview(person: PanelPerson | 'all') {
    if (!api?.preview) return
    const id = crypto.randomUUID()
    setRequestId(id)
    setNotifyPerson(person)
    setPreview(null)
    setNotifyError('')
    setNote('')
    setNotifyBusy(true)
    try {
      setPreview(
        await api.preview({
          ...period,
          type,
          criterion,
          personId: person === 'all' ? undefined : person.id,
          requestId: id,
        }),
      )
    } catch {
      setNotifyError('Não foi possível preparar a mensagem.')
    } finally {
      setNotifyBusy(false)
    }
  }
  async function send() {
    if (!api?.send || !notifyPerson || !preview) return
    setNotifyBusy(true)
    setNotifyError('')
    try {
      const result = await api.send({
        ...period,
        type,
        criterion,
        personId: notifyPerson === 'all' ? undefined : notifyPerson.id,
        requestId,
        note: note.trim() || undefined,
      })
      setNotice(
        `${result.delivered} ${result.delivered === 1 ? 'aviso enviado' : 'avisos enviados'}.`,
      )
      setNotifyPerson(null)
      setPreview(null)
      setRevision((value) => value + 1)
    } catch {
      setNotifyError(
        'Não foi possível confirmar o envio. Confira o histórico antes de tentar novamente.',
      )
    } finally {
      setNotifyBusy(false)
    }
  }
  async function sync() {
    if (!api?.sync) return
    setSyncBusy(true)
    try {
      await api.sync()
      setLoading(true)
      setRevision((value) => value + 1)
    } catch {
      setNotice('Não foi possível atualizar agora.')
    } finally {
      setSyncBusy(false)
    }
  }
  async function exportExcel() {
    if (!api || !data || loading) return
    setExportBusy(true)
    try {
      const [clt, pj] = await Promise.all([
        type === 'clt' ? Promise.resolve(data) : api.load('clt', period),
        type === 'pj' ? Promise.resolve(data) : api.load('pj', period),
      ])
      const details = await Promise.all(
        [...clt.people, ...pj.people].map(async (person) => ({
          person,
          days: await api.days(person.id, period),
        })),
      )
      const { downloadPanelWorkbook } = await import('../reports/panel-excel')
      await downloadPanelWorkbook({ clt, pj, details, criterion, onlyAbove, period })
    } catch {
      setNotice('Não foi possível gerar o Excel. Tente novamente.')
    } finally {
      setExportBusy(false)
    }
  }
  if (preparing) {
    return (
      <section className="limits-page" aria-label={mode === 'panel' ? 'Painel de limites' : 'Relatório da diferença de horas'}>
        <div className="limits-preparing" role="status">
          <span className="limits-eyebrow">CEP HORAS · ADM</span>
          <div className="limits-preparing-icon"><ChartNoAxesCombined size={32} strokeWidth={1.5} aria-hidden="true" /></div>
          <h1>Painel em preparação</h1>
          <p>Os números chegam com a próxima atualização da API.</p>
        </div>
      </section>
    )
  }
  return (
    <section
      className="limits-page"
      aria-label={mode === 'panel' ? 'Painel de limites' : 'Relatório da diferença de horas'}
    >
      <header className="limits-hero">
        <div>
          <span className="limits-eyebrow">CEP HORAS · ADM</span>
          <h1>{mode === 'panel' ? 'Painel de limites' : 'Relatório da diferença de horas'}</h1>
          <p>Confira as horas do período e veja quem precisa de atenção.</p>
        </div>
        <div className="limits-hero-action">
          {mode === 'reports' ? (
            <button
              className="limits-primary"
              onClick={exportExcel}
              disabled={!data || loading || exportBusy}
            >
              <Download size={17} />
              {exportBusy ? 'Gerando Excel…' : 'Exportar Excel'}
            </button>
          ) : (
            <button
              className="limits-primary"
              onClick={() => void openPreview('all')}
              disabled={!api?.preview || !aboveCount || loading}
            >
              <Bell size={17} />
              Notificar todos acima de {data?.indexPercent ?? 7}%
            </button>
          )}
        </div>
      </header>
      <div className="limits-toolbar">
        <div role="tablist" aria-label="Tipo de colaborador" className="limits-tabs">
          {(['clt', 'pj'] as const).map((item) => (
            <button
              key={item}
              role="tab"
              aria-selected={type === item}
              onClick={() => {
                setType(item)
                setLoading(true)
                setDetailPerson(null)
              }}
            >
              {item.toUpperCase()}
            </button>
          ))}
        </div>
        <div className="limits-periods" aria-label="Período">
          {(
            [
              ['today', 'Hoje'],
              ['yesterday', 'Ontem'],
              ['week', 'Semana'],
              ['sprint', 'Sprint'],
            ] as const
          ).map(([key, label]) => (
            <button key={key} aria-pressed={periodChoice === key} onClick={() => choosePeriod(key)}>
              {label}
            </button>
          ))}
          <button
            aria-pressed={periodChoice === 'custom'}
            onClick={() => setPeriodChoice('custom')}
          >
            <CalendarDays size={16} />
            Escolher datas
          </button>
        </div>
      </div>
      {periodChoice === 'custom' && (
        <div className="limits-dates">
          <label>
            Início
            <input
              type="date"
              value={draft.from}
              max={localToday()}
              onChange={(event) => setDraft({ ...draft, from: event.target.value })}
            />
          </label>
          <label>
            Fim
            <input
              type="date"
              value={draft.to}
              max={localToday()}
              onChange={(event) => setDraft({ ...draft, to: event.target.value })}
            />
          </label>
          <button className="limits-secondary" onClick={applyDates}>
            Aplicar datas
          </button>
        </div>
      )}
      <div className="limits-period-caption">
        <strong>{longPeriod(period)}</strong>
        <span>{updatedLabel(data?.updatedAt ?? null)}</span>
        {mode === 'panel' && (
          <button onClick={() => void sync()} disabled={!api?.sync || syncBusy}>
            <RefreshCw size={15} />
            {syncBusy ? 'Atualizando…' : 'Atualizar agora'}
          </button>
        )}
      </div>
      {data?.integrations
        ?.filter((item) => item.error)
        .map((item) => (
          <p className="limits-alert" key={item.name} role="status">
            {item.name}: {item.error}
          </p>
        ))}
      {notice && (
        <p role="status" className="limits-alert">
          {notice}
        </p>
      )}
      <div className="limits-stats">
        <article>
          <span>Colaboradores no período</span>
          <strong>{loading ? '—' : (data?.peopleCount ?? '—')}</strong>
          <small>
            {type.toUpperCase()} · {longPeriod(period)}
          </small>
        </article>
        <article className="limits-stat-hot">
          <span>Acima do índice</span>
          <strong>{loading ? '—' : aboveCount}</strong>
          <small>pelo critério escolhido</small>
        </article>
        <article>
          <span>Índice configurado</span>
          <strong>{loading ? '—' : `${data?.indexPercent ?? '—'}%`}</strong>
          <small>para destacar e filtrar</small>
        </article>
      </div>
      <div className="limits-table-card">
        <div className="limits-table-top">
          <div>
            <h2>Colaboradores {type.toUpperCase()}</h2>
            <p>
              {loading
                ? 'Carregando horas…'
                : `${people.length} ${people.length === 1 ? 'pessoa' : 'pessoas'} na lista`}
            </p>
          </div>
          <div className="limits-filters">
            <label>
              Índice
              <select
                aria-label="Índice"
                value={criterion}
                onChange={(event) => {
                  const next = event.target.value as IndexKind
                  setCriterion(next)
                  setSort({
                    key: next === 'balance' ? 'balancePercent' : 'divergencePercent',
                    direction: 'desc',
                  })
                }}
              >
                <option value="balance">Saldo do período</option>
                <option value="dailyDifferences">Soma das diferenças diárias</option>
              </select>
            </label>
            <label className="limits-check">
              <input
                type="checkbox"
                checked={onlyAbove}
                onChange={(event) => setOnlyAbove(event.target.checked)}
              />
              Só quem está acima do índice
            </label>
            <label className="limits-search">
              <Search size={16} />
              <input
                aria-label="Buscar por nome"
                placeholder="Buscar nome"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>
          </div>
        </div>
        {error && (
          <div className="limits-empty" role="alert">
            {error}
            <button
              onClick={() => {
                setLoading(true)
                setRevision((value) => value + 1)
              }}
            >
              Tentar novamente
            </button>
          </div>
        )}
        {!error && loading && (
          <div className="limits-empty" role="status">
            Carregando o período…
          </div>
        )}
        {!error && !loading && !people.length && (
          <div className="limits-empty">
            Nenhum colaborador encontrado. Ajuste o período ou os filtros.
          </div>
        )}
        {!error && !loading && !!people.length && (
          <div className="limits-table-scroll">
            <table>
              <thead>
                <tr>
                  {personColumns(type).map((column) => (
                    <th
                      key={column.key}
                      scope="col"
                      aria-sort={
                        sort.key === column.key
                          ? sort.direction === 'asc'
                            ? 'ascending'
                            : 'descending'
                          : 'none'
                      }
                    >
                      <button onClick={() => changeSort(column.key)}>
                        {column.label}
                        {sort.key === column.key ? (
                          sort.direction === 'asc' ? (
                            <ArrowUp size={13} />
                          ) : (
                            <ArrowDown size={13} />
                          )
                        ) : null}
                      </button>
                    </th>
                  ))}
                  <th scope="col">Ações</th>
                </tr>
              </thead>
              <tbody>
                {people.map((person) => (
                  <tr key={person.id} className={above(person, criterion) ? 'limits-above' : ''}>
                    <th scope="row">
                      <strong>{person.name}</strong>
                      {above(person, criterion) && <small>Acima do índice</small>}
                    </th>
                    <td>{value(hours(person.mondaySeconds))}</td>
                    <td>{value(hours(person.baseSeconds))}</td>
                    <td>{value(signed(person.differenceSeconds))}</td>
                    <td>{value(percent(person.balancePercent))}</td>
                    <td>{value(percent(person.divergencePercent))}</td>
                    <td>{person.outsideDays}</td>
                    {type === 'pj' ? (
                      <>
                        <td>{person.outsideWeeks ?? '—'}</td>
                        <td>{person.deadDays ?? '—'}</td>
                      </>
                    ) : (
                      <td>{above(person, criterion) ? 'Acima do índice' : 'Dentro do índice'}</td>
                    )}
                    <td className="limits-actions">
                      <button onClick={() => openDays(person)}>
                        <Eye size={15} />
                        Ver dias
                      </button>
                      {mode === 'panel' && (
                        <button onClick={() => void openPreview(person)} disabled={!api?.preview}>
                          <Bell size={15} />
                          Notificar
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {detailPerson && (
        <div
          className="limits-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setDetailPerson(null)
          }}
        >
          <aside
            className="limits-drawer"
            role="dialog"
            aria-modal="true"
            aria-label={`Dias de ${detailPerson.name}`}
          >
            <header>
              <div>
                <span className="limits-eyebrow">DETALHE DO PERÍODO</span>
                <h2>{detailPerson.name}</h2>
                <p>{longPeriod(period)}</p>
              </div>
              <button aria-label="Fechar dias" onClick={() => setDetailPerson(null)}>
                <X size={20} />
              </button>
            </header>
            {daysLoading ? (
              <p role="status">Carregando dias…</p>
            ) : daysError ? (
              <p role="alert">{daysError}</p>
            ) : days.length ? (
              <div className="limits-day-list">
                {days.map((day) => (
                  <article key={day.day}>
                    <button
                      className="limits-day-head"
                      aria-expanded={expandedDay === day.day}
                      onClick={() => setExpandedDay(expandedDay === day.day ? null : day.day)}
                    >
                      <span>
                        <strong>
                          {new Date(`${day.day}T12:00:00Z`).toLocaleDateString('pt-BR', {
                            timeZone: 'UTC',
                          })}
                        </strong>
                        <small>{dayLabels[day.status]}</small>
                      </span>
                      <span>
                        Monday {hours(day.mondaySeconds)} · {type === 'clt' ? 'VR' : 'Meta'}{' '}
                        {hours(day.baseSeconds)}
                        <small>Diferença {signed(day.differenceSeconds)}</small>
                      </span>
                    </button>
                    {expandedDay === day.day && (
                      <div className="limits-day-body">
                        <h3>Tarefas do Monday</h3>
                        {day.tasks.length ? (
                          day.tasks.map((task, index) => (
                            <p key={index}>
                              {task.title} · {hours(task.durationSeconds)} · {clock(task.start)}–
                              {task.running ? 'em andamento' : clock(task.end)}
                            </p>
                          ))
                        ) : (
                          <p>Sem tarefas neste dia.</p>
                        )}
                        {type === 'clt' && (
                          <>
                            <h3>Batidas do VR</h3>
                            {day.punches.length ? (
                              day.punches.map((punch, index) => (
                                <p key={index}>
                                  {punch.kind} · {clock(punch.at)}
                                </p>
                              ))
                            ) : (
                              <p>Sem batidas neste dia.</p>
                            )}
                          </>
                        )}
                      </div>
                    )}
                  </article>
                ))}
              </div>
            ) : (
              <p>Nenhum dia encontrado no período.</p>
            )}
          </aside>
        </div>
      )}
      {notifyPerson && (
        <div className="limits-overlay">
          <div
            className="limits-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Prévia do aviso"
          >
            <header>
              <div>
                <span className="limits-eyebrow">ANTES DE ENVIAR</span>
                <h2>Prévia do aviso</h2>
              </div>
              <button aria-label="Fechar prévia" onClick={() => setNotifyPerson(null)}>
                <X size={20} />
              </button>
            </header>
            {notifyBusy && !preview ? (
              <p role="status">Preparando mensagem…</p>
            ) : (
              <>
                <p>
                  {notifyPerson === 'all'
                    ? `Pessoas acima de ${data?.indexPercent}% pelo índice escolhido`
                    : notifyPerson.name}
                </p>
                {preview && (
                  <div className="limits-recipient-list">
                    {preview.people.length ? (
                      preview.people.map((person) => (
                        <article key={person.id}>
                          <strong>{person.name}</strong>
                          <p>
                            {person.message}
                            {note.trim() && <> {note.trim()}</>}
                          </p>
                        </article>
                      ))
                    ) : (
                      <p>Ninguém acima do índice neste momento.</p>
                    )}
                  </div>
                )}
                <label>
                  Texto adicional (opcional)
                  <textarea
                    maxLength={200}
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                  />
                </label>
                {notifyError && <p role="alert">{notifyError}</p>}
                <div className="limits-modal-actions">
                  <button className="limits-secondary" onClick={() => setNotifyPerson(null)}>
                    Cancelar
                  </button>
                  <button
                    className="limits-primary"
                    disabled={!preview?.people.length || notifyBusy || !api?.send}
                    onClick={() => void send()}
                  >
                    Confirmar envio
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  )
}

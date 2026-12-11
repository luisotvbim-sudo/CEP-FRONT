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
import { AuthError, errorMessage } from '../../auth/auth-client'
import {
  createPanelApi,
  exclusionLabel,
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
import { dayStatus } from '../../user/day-status'
import { PanelSummary } from './PanelSummary'

type SortKey =
  | 'name'
  | 'mondaySeconds'
  | 'baseSeconds'
  | 'differenceSeconds'
  | 'balancePercent'
  | 'outsideDays'
  | 'outsideWeeks'
  | 'deadDays'
type Sort = { key: SortKey; direction: 'asc' | 'desc' }
const unknown = 'Dado ainda indisponível'

function sendError(failure: unknown, person: PanelPerson | 'all') {
  const problem = errorMessage(failure)
  if (problem.code === 'aviso_ja_enviado') {
    const name = problem.details?.personName || (person === 'all' ? 'Esta pessoa' : person.name)
    const sentAt = problem.details?.sentAt
    const when = sentAt && Number.isFinite(Date.parse(sentAt)) ? new Intl.DateTimeFormat('pt-BR', {
      day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo',
    }).format(new Date(sentAt)) : null
    return `${name} já foi avisado sobre este período${when ? ` em ${when.replace(', ', ' às ')}` : ''}. Confira o histórico.`
  }
  if (problem.code === 'limite_de_envios') {
    const retryAt = problem.details?.retryAt
    const when = retryAt && Number.isFinite(Date.parse(retryAt)) ? new Intl.DateTimeFormat('pt-BR', {
      hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo',
    }).format(new Date(retryAt)) : null
    return `Você chegou ao limite de envios. ${when ? `Tente novamente às ${when}.` : problem.retryAfterSeconds ? `Tente novamente em ${problem.retryAfterSeconds} s.` : 'Aguarde antes de enviar outro aviso.'}`
  }
  return problem.message === 'Não foi possível concluir. Tente novamente em instantes.'
    ? 'Não foi possível confirmar o envio. Confira o histórico antes de tentar novamente.' : problem.message
}

function value(text: string) {
  return <span title={text === '—' ? unknown : undefined}>{text}</span>
}
function signed(valueSeconds: number | null) {
  const result = hours(valueSeconds)
  return result === '—' || valueSeconds == null || valueSeconds <= 0 ? result : `+${result}`
}
export function panelSituation(person: PanelPerson, criterion: IndexKind) {
  if (person.baseSeconds == null || person.baseSeconds <= 0 ||
      (criterion === 'balance' ? person.balancePercent : person.divergencePercent) == null)
    return 'Dados insuficientes'
  return above(person, criterion) ? 'Acima do índice' : 'Dentro do índice'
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
function sortPeople(people: PanelPerson[], sort: Sort) {
  const field = sort.key
  return [...people].sort((a, b) => {
    const left = a[field]
    const right = b[field]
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
    { key: 'outsideDays', label: 'Dias fora' },
    ...(type === 'pj'
      ? [
          { key: 'outsideWeeks' as const, label: 'Semanas fora' },
          { key: 'deadDays' as const, label: 'Dias sem lançamento' },
        ]
      : []),
  ]
}

export function PanelPage({
  client,
  services,
  mode = 'panel',
  onCollaborators,
}: {
  client?: AuthClient
  services?: PanelServices
  mode?: 'panel' | 'reports'
  onCollaborators?: () => void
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
  const [view, setView] = useState<'missing' | 'extra' | 'all'>('missing')
  const [onlyUnadjusted, setOnlyUnadjusted] = useState(false)
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState<Sort>({ key: 'differenceSeconds', direction: 'asc' })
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
            (view === 'all' || (view === 'missing' ? person.differenceSeconds != null && person.differenceSeconds < 0 && person.outsideDays > 0 : person.differenceSeconds != null && person.differenceSeconds > 0 && person.outsideDays > 0)) &&
            (!onlyUnadjusted || (person.unadjusted ?? 0) > 0) &&
            person.name.toLocaleLowerCase('pt-BR').includes(search.toLocaleLowerCase('pt-BR')),
        ),
        sort,
      ),
    [data, onlyAbove, criterion, search, sort, view, onlyUnadjusted],
  )
  const aboveCount = data
    ? criterion === 'balance'
      ? data.aboveBalanceCount
      : data.aboveDivergenceCount
    : 0
  function choosePeriod(choice: 'today' | 'yesterday' | 'week' | 'previousWeek' | 'sprint') {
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
    if (draft.from === period.from && draft.to === period.to) setRevision((value) => value + 1)
    else setPeriod(draft)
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
          criterion: person !== 'all' && view === 'missing' ? 'faltou_lancar' : criterion,
          personId: person === 'all' ? undefined : person.id,
          candidateIds: person === 'all' ? data?.people.filter((item) => above(item, criterion)).map((item) => item.id) : undefined,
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
        criterion: notifyPerson !== 'all' && view === 'missing' ? 'faltou_lancar' : criterion,
        personId: notifyPerson === 'all' ? undefined : notifyPerson.id,
        requestId,
        note: note.trim() || undefined,
      })
      setNotice(
        `Pedido registrado para ${result.delivered} ${result.delivered === 1 ? 'pessoa' : 'pessoas'}. Acompanhe o envio em Avisos.`,
      )
      setNotifyPerson(null)
      setPreview(null)
      setRevision((value) => value + 1)
    } catch (failure) {
      setNotifyError(sendError(failure, notifyPerson))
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
      await downloadPanelWorkbook({ clt, pj, details, criterion, onlyAbove, onlyUnadjusted, view, period })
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
              title={!api?.preview ? 'Envio indisponível nesta tela.' : loading ? 'Aguarde o painel carregar.' : !aboveCount ? 'Ninguém acima do índice neste período.' : undefined}
            >
              <Bell size={17} />
              Notificar todos acima de {data?.indexPercent ?? 7}%
            </button>
          )}
        </div>
      </header>
      {mode === 'panel' && !loading && !aboveCount && <p className="limits-action-hint">Ninguém acima do índice neste período. Escolha outro período ou índice para preparar um aviso.</p>}
      <div className="limits-toolbar">
        <div role="tablist" aria-label="Tipo de colaborador" className="limits-tabs">
          {(['clt', 'pj'] as const).map((item) => (
            <button
              key={item}
              role="tab"
              aria-selected={type === item}
              onClick={() => {
                if (type === item) return
                setType(item)
                setSort((current) => personColumns(item).some((column) => column.key === current.key)
                  ? current : { key: 'differenceSeconds', direction: 'asc' })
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
              ['previousWeek', 'Semana passada'],
              ['sprint', 'Quinzena'],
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
      <PanelSummary summary={data?.summary} type={type} loading={loading} />
      <div className="limits-stats" aria-label="Indicadores do período">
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
          <small>{loading || !data ? 'Ainda não calculado' : 'pelo critério escolhido'}</small>
        </article>
        <article>
          <span>Índice configurado</span>
          <strong>{loading ? '—' : `${data?.indexPercent ?? '—'}%`}</strong>
          <small>para destacar e filtrar</small>
        </article>
        {type === 'clt' && <article><span>Pontos não ajustados</span><strong>{loading ? '—' : data?.people.reduce((total, person) => total + (person.unadjusted ?? 0), 0)}</strong><small>no período</small></article>}
      </div>
      <p className="limits-index-help">Saldo % compara o total do Monday com o total do VR ou da meta; faltas e excessos podem se compensar. Diferença dos dias % soma as diferenças de cada dia. Exemplo: −2h em um dia e +2h em outro, sobre 16h, dão saldo 0% e diferença dos dias 25%.</p>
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
            <div className="limits-view" role="group" aria-label="Mostrar pessoas"><button aria-pressed={view === 'missing'} onClick={() => { setView('missing'); setSort({ key: 'differenceSeconds', direction: 'asc' }) }}>Faltou lançar no Monday</button><button aria-pressed={view === 'extra'} onClick={() => { setView('extra'); setSort({ key: 'differenceSeconds', direction: 'desc' }) }}>Lançou a mais</button><button aria-pressed={view === 'all'} onClick={() => setView('all')}>Todas</button></div>
            <label className="limits-index">
              Índice
              <select
                aria-label="Índice"
                value={criterion}
                onChange={(event) => setCriterion(event.target.value as IndexKind)}
              >
                <option value="balance">Saldo do período</option>
                <option value="dailyDifferences">Diferenças dia a dia</option>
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
            {type === 'clt' && <label className="limits-check"><input type="checkbox" checked={onlyUnadjusted} onChange={(event) => setOnlyUnadjusted(event.target.checked)} /> Só pontos não ajustados</label>}
            <label className="limits-search">
              <Search size={16} aria-hidden="true" />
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
          <>
          <div className="limits-mobile-sort"><label>Ordenar cartões<select value={sort.key} onChange={(event) => setSort({ key: event.target.value as SortKey, direction: 'desc' })}>{personColumns(type).map((column) => <option key={column.key} value={column.key}>{column.label}</option>)}</select></label><button className="limits-secondary" onClick={() => setSort((current) => ({ ...current, direction: current.direction === 'desc' ? 'asc' : 'desc' }))}>{sort.direction === 'desc' ? 'Maior primeiro' : 'Menor primeiro'}</button></div>
          <div className="limits-table-scroll">
            <table className={`limits-people-table limits-people-${type}`}>
              <thead>
                <tr>
                  {personColumns(type).map((column) => (
                    <th className={column.key === 'name' ? undefined : 'numeric'}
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
                        <span>{column.label}</span>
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
                  <th scope="col" className="limits-actions-heading">Ações</th>
                </tr>
              </thead>
              <tbody>
                {people.map((person) => (
                  <tr key={person.id} className={above(person, criterion) ? 'limits-above' : ''}>
                    <th scope="row">
                      <strong>{person.name}</strong>
                      {above(person, criterion) && <small>Acima do índice</small>}
                      {panelSituation(person, criterion) === 'Dados insuficientes' && <small className="limits-neutral">Dados insuficientes</small>}
                    </th>
                    <td className="numeric">{value(hours(person.mondaySeconds))}</td>
                    <td className="numeric">{value(hours(person.baseSeconds))}</td>
                    <td className="numeric">{value(signed(person.differenceSeconds))}</td>
                    <td className="numeric">{value(percent(person.balancePercent))}</td>
                    <td className="numeric">{person.outsideDays}</td>
                    {type === 'pj' && (
                      <>
                        <td className="numeric">{person.outsideWeeks ?? '—'}</td>
                        <td className="numeric" title="Dia útil sem horas no Monday; a meta do PJ continua contando.">{person.deadDays ?? '—'}</td>
                      </>
                    )}
                    <td className="limits-actions">
                      <div className="limits-action-buttons">
                      <button onClick={() => openDays(person)}>
                        <Eye size={15} />
                        Ver dias
                      </button>
                      {mode === 'panel' && (
                        <button onClick={() => void openPreview(person)} disabled={!api?.preview} title={!api?.preview ? 'Envio indisponível nesta tela.' : undefined}>
                          <Bell size={15} />
                          Notificar
                        </button>
                      )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="limits-mobile-cards">
            {people.map((person) => (
              <article key={person.id} className={above(person, criterion) ? 'limits-above' : undefined}>
                <header>
                  <h3>{person.name}</h3>
                  {above(person, criterion) && <small>Acima do índice</small>}
                  {panelSituation(person, criterion) === 'Dados insuficientes' && <small className="limits-neutral">Dados insuficientes</small>}
                </header>
                <dl className="limits-person-metrics">
                  <div><dt>Monday</dt><dd>{value(hours(person.mondaySeconds))}</dd></div>
                  <div><dt>{type === 'clt' ? 'VR' : 'Meta'}</dt><dd>{value(hours(person.baseSeconds))}</dd></div>
                  <div><dt>Diferença</dt><dd>{value(signed(person.differenceSeconds))}</dd></div>
                  <div><dt>Saldo %</dt><dd>{value(percent(person.balancePercent))}</dd></div>
                  <div><dt>Dias fora</dt><dd>{person.outsideDays}</dd></div>
                  {type === 'pj' && <>
                    <div><dt>Semanas fora</dt><dd>{person.outsideWeeks ?? '—'}</dd></div>
                    <div title="Dia útil sem horas no Monday; a meta do PJ continua contando."><dt>Dias sem lançamento</dt><dd>{person.deadDays ?? '—'}</dd></div>
                  </>}
                </dl>
                <div className="limits-actions limits-action-buttons">
                  <button onClick={() => openDays(person)}><Eye size={15} />Ver dias</button>
                  {mode === 'panel' && <button onClick={() => void openPreview(person)} disabled={!api?.preview} title={!api?.preview ? 'Envio indisponível nesta tela.' : undefined}><Bell size={15} />Notificar</button>}
                </div>
              </article>
            ))}
          </div>
          </>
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
                      className={`limits-day-head day-status-${dayStatus(day, type).color}`}
                      aria-expanded={expandedDay === day.day}
                      onClick={() => setExpandedDay(expandedDay === day.day ? null : day.day)}
                    >
                      <span>
                        <strong>
                          {new Date(`${day.day}T12:00:00Z`).toLocaleDateString('pt-BR', {
                            timeZone: 'UTC',
                          })}
                        </strong>
                        <small>{dayStatus(day, type).label}</small>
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
                        {day.status === 'odd_punches' && <p>Com este horário o dia ficou com batidas ímpares; confira.</p>}
                        {type === 'clt' && (
                          <>
                            <h3>Batidas do VR</h3>
                            {day.punches.length ? (
                              day.punches.map((punch, index) => (
                                <p key={index}>
                                  {punch.kind} · {clock(punch.at)} {punch.justified && <strong>· Ponto informado</strong>}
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
                    <p>{preview.people.length} {preview.people.length === 1 ? 'pessoa receberá' : 'pessoas receberão'} este aviso se o envio for confirmado.</p>
                    {notifyPerson === 'all' && !!preview.pendingInvites && <p>{preview.pendingInvites} pessoas não recebem: convite pendente. <button onClick={onCollaborators} disabled={!onCollaborators}>Reenviar convites</button></p>}
                    {preview.excluded.map((person) => <p key={`excluded-${person.id}`}>{person.name}: {exclusionLabel(person.reason)}.</p>)}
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
                      <p>Ninguém receberá este aviso neste período. {preview.excluded.length ? 'Veja os motivos acima.' : 'Não há problema elegível para avisar.'}</p>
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
                    title={!preview?.people.length ? 'Nenhum destinatário disponível na prévia.' : notifyBusy ? 'Aguarde a preparação ou o envio.' : !api?.send ? 'Envio indisponível nesta tela.' : undefined}
                    onClick={() => void send()}
                  >
                    Confirmar envio
                  </button>
                </div>
                {preview && !preview.people.length && <p role="status">Nenhum aviso será enviado neste período.</p>}
              </>
            )}
          </div>
        </div>
      )}
    </section>
  )
}

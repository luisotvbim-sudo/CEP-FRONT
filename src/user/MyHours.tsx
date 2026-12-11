import { useEffect, useRef, useState } from 'react'
import { ArrowRight, CalendarDays, Clock3, RefreshCw } from 'lucide-react'
import type { AuthClient, AuthError } from '../auth/auth-client'
import { errorMessage } from '../auth/auth-client'
import type { Person } from '../admin/api'
import { hours, localToday, percent, updatedLabel } from '../admin/panel/panel-format'
import { overviewApi, type Overview, type OverviewPeriod } from './overview-api'
import { createDaysApi, personalPeriod, validPersonalPeriod, type PersonalDays, type Holiday, type Justification, type PersonalDay } from './days-api'
import './my-hours.css'
import { dayStatus } from './day-status'

type Choice = 'week' | 'previousWeek' | 'sprint' | 'month' | 'custom'
const unknown = 'Horas ainda indisponíveis'
function shown(value: number | null | undefined) { return <span title={value == null ? unknown : undefined}>{hours(value)}</span> }
function date(day: string) { return `${day.slice(8, 10)}/${day.slice(5, 7)}` }
function weekday(day: string) { const weekday = new Date(`${day}T12:00:00Z`).getUTCDay(); return weekday !== 0 && weekday !== 6 }
function action(day: NonNullable<NonNullable<Overview['analysis']>['days']>[number]) {
  if (day.deltaSeconds == null || day.deltaSeconds === 0) return null
  const amount = hours(Math.abs(day.deltaSeconds))
  return day.deltaSeconds < 0 ? `${date(day.day!)}: faltam ${amount} no Monday` : `${date(day.day!)}: há ${amount} a mais no Monday`
}
function periodFor(choice: Choice): OverviewPeriod | null { return choice === 'week' ? 'weekly' : choice === 'sprint' ? 'sprint' : null }
function taskTime(value?: string | null) { if (!value) return '—'; const parsed = new Date(value); return Number.isNaN(parsed.valueOf()) ? '—' : new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }).format(parsed) }
function runningNote(tasks: PersonalDay['mondayTasks'], total: number | null | undefined) {
  if (total == null || !tasks?.some((task) => task.running)) return null
  const running = tasks.filter((task) => task.running)
  if (running.some((task) => task.durationSeconds == null)) return 'Inclui tarefa em andamento.'
  const seconds = running.reduce((sum, task) => sum + (task.durationSeconds ?? 0), 0)
  return seconds > 0 ? `Inclui ${hours(seconds)} em andamento.` : 'Inclui tarefa em andamento.'
}
function details(day: PersonalDay | undefined, type: string | undefined, tasks = day?.mondayTasks) {
  return <div className="my-hours-detail-grid"><div><h3>Tarefas do Monday</h3>{tasks?.length ? tasks.map((task, index) => <p key={index}>{task.title || 'Tarefa'} · {hours(task.durationSeconds)} · {taskTime(task.startedAt)}{task.running ? ' · em andamento' : `–${taskTime(task.endedAt)}`}</p>) : <p>Sem tarefas neste dia.</p>}</div>{type === 'clt' && <div><h3>Batidas do ponto</h3>{day?.vr?.details?.length ? day.vr.details.map((punch, index) => <p key={index}>{punch.time?.slice(0, 5) || '—'} {punch.justified && <strong title="Horário informado por você; confira o ajuste no VR Mais.">· Ponto informado</strong>}</p>) : day?.vr?.punches?.length ? day.vr.punches.map((time, index) => <p key={index}>{time.slice(0, 5)}</p>) : <p>Sem batidas neste dia.</p>}</div>}</div>
}

export function MyHours({ client, person, associationPending, associationError, selectedDay }: {
  client: AuthClient; person?: Person; associationPending: boolean; associationError: AuthError | null; selectedDay: string | null
}) {
  const [choice, setChoice] = useState<Choice>('week')
  const [today, setToday] = useState<Overview | null>(null)
  const [period, setPeriod] = useState<Overview | null>(null)
  const [daysData, setDaysData] = useState<PersonalDays | null>(null)
  const [todayData, setTodayData] = useState<PersonalDays | null>(null)
  const [holidays, setHolidays] = useState<Holiday[]>([])
  const [holidayError, setHolidayError] = useState(false)
  const [justifications, setJustifications] = useState<Justification[]>([])
  const [custom, setCustom] = useState({ from: localToday(), to: localToday() })
  const [pointDate, setPointDate] = useState(localToday())
  const [pointTime, setPointTime] = useState('')
  const [pointBusy, setPointBusy] = useState(false)
  const [pointError, setPointError] = useState('')
  const [revision, setRevision] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refreshing, setRefreshing] = useState(false)
  const [retryAt, setRetryAt] = useState(0)
  const [expanded, setExpanded] = useState<string | null>(null)
  const [now, setNow] = useState(Date.now())
  const todayCache = useRef<{ revision: number; value: Overview } | null>(null)
  const periodCache = useRef(new Map<string, Overview>())
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(timer) }, [])
  useEffect(() => {
    if (selectedDay) {
      setExpanded(selectedDay)
      setCustom({ from: selectedDay, to: selectedDay })
      setChoice('custom')
    }
  }, [selectedDay])
  useEffect(() => {
    let active = true
    const requestedPeriod = periodFor(choice)
    setLoading(true)
    setError('')
    void (async () => {
      try {
        const daily = todayCache.current?.revision === revision ? todayCache.current.value : await overviewApi(client).load('daily')
        if (!active) return
        todayCache.current = { revision, value: daily }
        setToday(daily)
        if (requestedPeriod) {
          const cacheKey = `${revision}:${requestedPeriod}`
          const result = periodCache.current.get(cacheKey) ?? await overviewApi(client).load(requestedPeriod)
          if (active) { periodCache.current.set(cacheKey, result); setPeriod(result) }
        } else if (active) setPeriod(null)
      } catch (failure) {
        if (active) setError(errorMessage(failure).status === 429 ? 'Aguarde antes de consultar novamente.' : 'Não foi possível carregar suas horas. Tente novamente.')
      } finally { if (active) setLoading(false) }
    })()
    return () => { active = false }
  }, [client, choice, revision])
  const range = personalPeriod(choice, localToday(), custom)
  const periodProblem = choice === 'custom' ? validPersonalPeriod(range.from, range.to, localToday()) : null
  useEffect(() => {
    if (choice === 'custom' && validPersonalPeriod(range.from, range.to, localToday())) return
    let active = true
    const api = createDaysApi(client)
    void Promise.allSettled([api.days(range.from, range.to), api.days(localToday(), localToday()), api.holidays(range.from, range.to), person?.employmentType === 'clt' ? api.justifications() : Promise.resolve([])]).then(([periodResult, todayResult, holidayResult, pointsResult]) => {
      if (!active) return
      if (periodResult.status === 'fulfilled') setDaysData(periodResult.value)
      else setError('Não foi possível carregar os dias. Tente novamente.')
      if (todayResult.status === 'fulfilled') setTodayData(todayResult.value)
      if (holidayResult.status === 'fulfilled') { setHolidays(holidayResult.value); setHolidayError(false) }
      else { setHolidays([]); setHolidayError(true) }
      if (pointsResult.status === 'fulfilled') setJustifications(pointsResult.value)
    })
    return () => { active = false }
  }, [client, choice, custom.from, custom.to, revision, range.from, range.to, person?.employmentType])
  async function includePoint(event: React.FormEvent) {
    event.preventDefault()
    setPointError('')
    const lower = new Date(`${localToday()}T12:00:00Z`); lower.setUTCDate(lower.getUTCDate() - 6)
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(pointTime) || pointDate < lower.toISOString().slice(0, 10) || pointDate > localToday() || !weekday(pointDate)) { setPointError('Escolha um dia útil dos últimos 7 dias e informe HH:mm.'); return }
    setPointBusy(true)
    try { await createDaysApi(client).include(pointDate, pointTime); setPointTime(''); setJustifications(await createDaysApi(client).justifications()); setRevision((value) => value + 1) }
    catch { setPointError('Não foi possível confirmar o horário. Confira a lista antes de tentar novamente.') }
    finally { setPointBusy(false) }
  }
  async function removePoint(id: string) {
    setPointBusy(true)
    try { await createDaysApi(client).remove(id); setJustifications(await createDaysApi(client).justifications()); setRevision((value) => value + 1) }
    catch { setPointError('Não foi possível confirmar a remoção. Atualize a lista antes de tentar novamente.') }
    finally { setPointBusy(false) }
  }
  async function refresh() {
    if (refreshing || retryAt > now) return
    setRefreshing(true)
    setError('')
    try {
      await client.request('POST', '/me/time-control/refresh')
      setRevision((value) => value + 1)
    } catch (failure) {
      const problem = errorMessage(failure)
      if (problem.status === 429) {
        setRetryAt(Date.now() + (problem.retryAfterSeconds ?? 60) * 1000)
        setError('Você chegou ao limite de atualizações.')
      } else setError('Não foi possível confirmar a atualização. Confira as horas antes de tentar novamente.')
    } finally { setRefreshing(false) }
  }
  const type = person?.employmentType ?? today?.analysis?.employmentType
  const todayAnalysis = today?.analysis
  const day = todayAnalysis?.days?.find((item) => item.day === localToday())
  const todayDetail = todayData?.days?.find((item) => item.day === localToday())
  const todayTasks = today?.mondayTasks?.length ? today.mondayTasks : todayDetail?.mondayTasks
  const days = (daysData?.days ?? []).filter((item) => item.day && weekday(item.day))
  const actions = (period?.analysis?.days ?? []).filter((item) => item.issues?.includes('above_tolerance')).map(action).filter(Boolean)
  const weekProgress = type === 'pj' ? todayData?.week?.mondaySeconds : null
  const noProfile = !associationPending && !associationError && (!person || person.isActive === false || today?.status === 'notAssociated' || today?.status === 'inactiveIdentity')
  return <section className="my-hours" aria-label="Minhas horas">
    <header className="my-hours-hero">
      <div><span className="limits-eyebrow">CEP HORAS · COLABORADOR</span><h1>Minhas horas</h1><p>Veja suas horas de hoje e confira os dias que precisam de ajuste.</p></div>
      <div className="my-hours-update"><span>{today ? updatedLabel(today.cutoff) : 'Aguardando horas'}</span><button className="limits-primary" disabled={refreshing || retryAt > now || noProfile} onClick={() => void refresh()}><RefreshCw size={17} className={refreshing ? 'spin' : ''} />{refreshing ? 'Atualizando…' : 'Atualizar agora'}</button>{retryAt > now && <small role="status">Tente novamente em {Math.ceil((retryAt - now) / 60_000)} min.</small>}</div>
    </header>
    {associationError && <p role="alert" className="my-hours-alert">Não foi possível conferir seu cadastro. Atualize a página.</p>}
    {noProfile && <div className="my-hours-empty" role="status"><h2>Seu cadastro precisa de ajuda</h2><p>Fale com o ADM para conferir seu acesso às horas.</p></div>}
    {error && <p role="alert" className="my-hours-alert">{error}</p>}
    {loading && !today && <div className="my-hours-skeleton" role="status" aria-label="Carregando suas horas"><section className="my-hours-today"><div className="my-hours-section-title"><h2>Hoje</h2></div><div className="my-hours-today-grid">{[1,2,3].map((item) => <div key={item}><span className="skeleton-line" /><strong className="skeleton-line" /></div>)}</div></section><section className="my-hours-period"><h2>Período</h2><div className="my-hours-totals">{[1,2,3,4,5].map((item) => <div key={item}><span className="skeleton-line" /><strong className="skeleton-line" /></div>)}</div></section></div>}
    {!noProfile && today && <>
      <section className="my-hours-today" aria-label="Hoje"><div className="my-hours-section-title"><Clock3 size={19} /><h2>Hoje</h2><span>{date(localToday())}</span></div>
        {!day && <p>Horas de hoje ainda indisponíveis.</p>}
        {type === 'pj' ? <div className="my-hours-progress">
          <div><span>Dia</span><strong>{shown(day?.mondaySeconds)} de 8h00</strong>{day?.mondaySeconds != null && <progress max={28800} value={day.mondaySeconds} aria-label="Progresso do dia" />}</div>
          <div><span>Semana</span><strong>{shown(weekProgress)} de 40h00</strong>{weekProgress != null && <progress max={144000} value={weekProgress} aria-label="Progresso da semana" />}</div>
        </div> : <div className="my-hours-today-grid"><div><span>Monday</span><strong>{shown(day?.mondaySeconds)}</strong></div><div><span>Ponto até agora</span><strong>{shown(day?.vrSeconds)}</strong></div><div><span>Diferença</span><strong>{shown(day?.deltaSeconds)}</strong></div></div>}
        {type === 'clt' && day?.deltaSeconds != null && <p className="my-hours-direct">{day.deltaSeconds < 0 ? `Você está ${hours(Math.abs(day.deltaSeconds))} abaixo do ponto até agora.` : day.deltaSeconds > 0 ? `Você está ${hours(day.deltaSeconds)} acima do ponto até agora.` : 'Monday e ponto estão iguais até agora.'}</p>}
        {runningNote(todayTasks, day?.mondaySeconds) && <p className="my-hours-direct">{runningNote(todayTasks, day?.mondaySeconds)}</p>}
        <div className="my-hours-tasks">{details(todayDetail, type, todayTasks)}</div>
      </section>
      <section className="my-hours-period" aria-label="Período"><div className="my-hours-section-title"><CalendarDays size={19} /><h2>Período</h2></div>
        <div className="my-hours-period-tabs">{([['week', 'Semana'], ['previousWeek', 'Semana passada'], ['sprint', 'Quinzena'], ['month', 'Mês'], ['custom', 'Escolher datas']] as const).map(([key, label]) => <button key={key} aria-pressed={choice === key} onClick={() => setChoice(key)}>{label}</button>)}</div>
        {choice === 'custom' && <div className="my-hours-dates"><label>Início <input type="date" value={custom.from} max={localToday()} onChange={(event) => setCustom({ ...custom, from: event.target.value })} /></label><label>Fim <input type="date" value={custom.to} max={localToday()} onChange={(event) => setCustom({ ...custom, to: event.target.value })} /></label></div>}
        <p>{date(range.from)} a {date(range.to)} · {range.from.slice(0, 4)}</p>
        {periodProblem && <p role="alert" className="my-hours-alert">{periodProblem}</p>}
        {period && <div className="my-hours-totals"><div><span>Monday</span><strong>{shown(period.analysis?.mondaySeconds)}</strong></div><div><span>{type === 'pj' ? 'Meta' : 'Ponto'}</span><strong>{shown(period.analysis?.baseSeconds)}</strong></div><div><span>Diferença</span><strong>{shown(period.analysis?.deltaSeconds)}</strong></div><div><span>Saldo %</span><strong>{percent(period.analysis?.saldoPercentual)}</strong></div><div><span>Diferença dos dias %</span><strong>{percent(period.analysis?.divergenciaPercentual)}</strong></div></div>}
          {!!actions.length && <aside className="my-hours-actions"><h2>O que ajustar</h2><ul>{actions.map((message, index) => <li key={index}><ArrowRight size={16} />{message}</li>)}</ul></aside>}
          {!periodProblem && <div className="my-hours-days"><h2>Dias</h2>{days.map((item) => <article id={`dia-${item.day}`} key={item.day} className={expanded === item.day ? 'is-open' : ''}><button className={`my-hours-day-button day-status-${dayStatus(item, type).color}`} aria-expanded={expanded === item.day} onClick={() => setExpanded(expanded === item.day ? null : item.day!)}><strong>{date(item.day!)}</strong><span>{dayStatus(item, type).label}</span><span>Monday {hours(item.mondaySeconds)}</span><span>{type === 'pj' ? 'Meta' : 'Ponto'} {hours(type === 'pj' ? item.metaSeconds : item.vrSeconds)}</span><span>Diferença {hours(item.deltaSeconds)}</span></button>{expanded === item.day && <div className="my-hours-day-detail">{item.status === 'odd_punches' && <p>Com este horário o dia ficou com batidas ímpares; confira.</p>}{details(item, type)}</div>}</article>)}{holidays.filter((item) => item.date && item.date >= range.from && item.date <= range.to).map((item) => <p key={item.id}><strong>{date(item.date!)} · {item.name}</strong> — {item.countsAsHoliday ? 'Feriado' : 'Ponto facultativo'}</p>)}{holidayError && days.some((item) => item.status === 'feriado') && <p role="status">Feriados indisponíveis no momento.</p>}{!days.length && !loading && <p>Nenhum dia útil neste período.</p>}</div>}
        {type === 'clt' && <section className="my-hours-points"><h2>Incluir ponto</h2><p>Esqueceu de bater o ponto? Informe o horário. Isso não altera seu ponto no VR Mais. Solicite a correção lá também.</p><form onSubmit={(event) => void includePoint(event)}><label>Dia <input type="date" value={pointDate} max={localToday()} onChange={(event) => setPointDate(event.target.value)} required /></label><label>Horário (HH:mm) <input type="time" value={pointTime} onChange={(event) => setPointTime(event.target.value)} required /></label><button disabled={pointBusy}>Informar horário esquecido</button></form>{pointError && <p role="alert">{pointError}</p>}<h3>Horários informados</h3>{justifications.map((item) => <div key={item.id}><strong>{date(item.date!)} · {item.time?.slice(0, 5)}</strong> · {item.state === 'pendente' ? `Pendente até ${new Date(item.expiraEm!).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}` : item.state === 'ajustada' ? 'Ajustado' : 'Não ajustado — peça o ajuste ao RH'} {item.state === 'pendente' && new Date(item.expiraEm!).getTime() > now && <button disabled={pointBusy} onClick={() => void removePoint(item.id!)}>Remover</button>}</div>)}</section>}
      </section>
      {selectedDay && !days.some((item) => item.day === selectedDay) && <p role="status" className="my-hours-alert">O aviso é de {date(selectedDay)}. Este dia ainda não pode ser aberto.</p>}
    </>}
  </section>
}

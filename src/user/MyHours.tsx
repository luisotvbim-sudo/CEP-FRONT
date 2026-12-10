import { useEffect, useRef, useState } from 'react'
import { ArrowRight, CalendarDays, Clock3, RefreshCw } from 'lucide-react'
import type { AuthClient, AuthError } from '../auth/auth-client'
import { errorMessage } from '../auth/auth-client'
import type { Person } from '../admin/api'
import { hours, localToday, percent, updatedLabel } from '../admin/panel/panel-format'
import { overviewApi, type Overview, type OverviewPeriod } from './overview-api'
import './my-hours.css'

type Choice = 'week' | 'sprint' | 'month' | 'custom'
const unknown = 'Horas ainda indisponíveis'
function shown(value: number | null | undefined) { return <span title={value == null ? unknown : undefined}>{hours(value)}</span> }
function date(day: string) { return `${day.slice(8, 10)}/${day.slice(5, 7)}` }
function weekday(day: string) { const weekday = new Date(`${day}T12:00:00Z`).getUTCDay(); return weekday !== 0 && weekday !== 6 }
function dayLabel(status?: string | null) {
  switch (status?.toLowerCase()) {
    case 'folga': return 'Folga'
    case 'sem_ponto': return 'Sem ponto no VR'
    case 'dia_morto': return 'Dia sem lançamento'
    case 'feriado': return 'Feriado'
    case 'fora_do_limite': return 'Fora do limite'
    case 'contado': return 'Dentro do limite'
    default: return 'A conferir'
  }
}
function action(day: NonNullable<NonNullable<Overview['analysis']>['days']>[number]) {
  if (day.deltaSeconds == null || day.deltaSeconds === 0) return null
  const amount = hours(Math.abs(day.deltaSeconds))
  return day.deltaSeconds < 0 ? `${date(day.day!)}: faltam ${amount} no Monday` : `${date(day.day!)}: há ${amount} a mais no Monday`
}
function periodFor(choice: Choice): OverviewPeriod | null { return choice === 'week' ? 'weekly' : choice === 'sprint' ? 'sprint' : null }

export function MyHours({ client, person, associationPending, associationError, selectedDay }: {
  client: AuthClient; person?: Person; associationPending: boolean; associationError: AuthError | null; selectedDay: string | null
}) {
  const [choice, setChoice] = useState<Choice>('week')
  const [today, setToday] = useState<Overview | null>(null)
  const [period, setPeriod] = useState<Overview | null>(null)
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
    if (selectedDay) setExpanded(selectedDay)
  }, [selectedDay])
  useEffect(() => {
    let active = true
    const requestedPeriod = periodFor(choice)
    if (!requestedPeriod) { setPeriod(null); setLoading(false); return }
    setLoading(true)
    setError('')
    void (async () => {
      try {
        const daily = todayCache.current?.revision === revision ? todayCache.current.value : await overviewApi(client).load('daily')
        if (!active) return
        todayCache.current = { revision, value: daily }
        setToday(daily)
        const cacheKey = `${revision}:${requestedPeriod}`
        const result = periodCache.current.get(cacheKey) ?? await overviewApi(client).load(requestedPeriod)
        if (active) { periodCache.current.set(cacheKey, result); setPeriod(result) }
      } catch (failure) {
        if (active) setError(errorMessage(failure).status === 429 ? 'Aguarde antes de consultar novamente.' : 'Não foi possível carregar suas horas. Tente novamente.')
      } finally { if (active) setLoading(false) }
    })()
    return () => { active = false }
  }, [client, choice, revision])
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
  const days = (period?.analysis?.days ?? []).filter((item) => item.day && weekday(item.day))
  const actions = days.filter((item) => item.issues?.includes('above_tolerance')).map(action).filter(Boolean)
  const weekProgress = type === 'pj' && period?.period === 'weekly' ? period.analysis?.mondaySeconds : null
  const unsupported = choice === 'month' || choice === 'custom'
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
        <div className="my-hours-tasks"><h3>Tarefas do Monday hoje</h3><p>Tarefas de hoje ainda indisponíveis.</p></div>
      </section>
      <section className="my-hours-period" aria-label="Período"><div className="my-hours-section-title"><CalendarDays size={19} /><h2>Período</h2></div>
        <div className="my-hours-period-tabs">{([['week', 'Semana'], ['sprint', 'Sprint'], ['month', 'Mês'], ['custom', 'Escolher datas']] as const).map(([key, label]) => <button key={key} aria-pressed={choice === key} onClick={() => setChoice(key)}>{label}</button>)}</div>
        {unsupported ? <p className="my-hours-alert">Este período ainda não pode ser consultado.</p> : <>
          <div className="my-hours-totals"><div><span>Monday</span><strong>{shown(period?.analysis?.mondaySeconds)}</strong></div><div><span>{type === 'pj' ? 'Meta' : 'Ponto'}</span><strong>{shown(period?.analysis?.baseSeconds)}</strong></div><div><span>Diferença</span><strong>{shown(period?.analysis?.deltaSeconds)}</strong></div><div><span>Saldo %</span><strong>{percent(period?.analysis?.saldoPercentual)}</strong></div><div><span>Diferença dos dias %</span><strong>{percent(period?.analysis?.divergenciaPercentual)}</strong></div></div>
          {!!actions.length && <aside className="my-hours-actions"><h2>O que ajustar</h2><ul>{actions.map((message, index) => <li key={index}><ArrowRight size={16} />{message}</li>)}</ul></aside>}
          <div className="my-hours-days"><h2>Dias</h2>{days.map((item) => <article id={`dia-${item.day}`} key={item.day} className={expanded === item.day ? 'is-open' : ''}><button className="my-hours-day-button" aria-expanded={expanded === item.day} onClick={() => setExpanded(expanded === item.day ? null : item.day!)}><strong>{date(item.day!)}</strong><span>{dayLabel(item.status)}</span><span>Monday {hours(item.mondaySeconds)}</span><span>{type === 'pj' ? 'Meta' : 'Ponto'} {hours(item.baseSeconds)}</span><span>Diferença {hours(item.deltaSeconds)}</span></button>{expanded === item.day && <div className="my-hours-day-detail"><p>{type === 'pj' ? 'Confira o lançamento deste dia no Monday.' : 'Confira as horas no Monday e o ponto no VR.'}</p></div>}</article>)}{!days.length && !loading && <p>Nenhum dia útil neste período.</p>}</div>
        </>}
      </section>
      {selectedDay && !days.some((item) => item.day === selectedDay) && <p role="status" className="my-hours-alert">O aviso é de {date(selectedDay)}. Este dia ainda não pode ser aberto.</p>}
    </>}
  </section>
}

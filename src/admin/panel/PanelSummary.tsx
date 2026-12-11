import type { PanelSummary as Summary, PersonType } from './panel-api'
import './panel-summary.css'

export function summaryDuration(seconds?: number | null) {
  if (seconds == null || !Number.isFinite(seconds)) return 'Indisponível'
  const value = Math.abs(Math.trunc(seconds))
  return `${seconds < 0 ? '−' : ''}${String(Math.floor(value / 3600)).padStart(2, '0')}:${String(Math.floor((value % 3600) / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`
}

export function PanelSummary({
  summary,
  type,
  loading = false,
}: {
  summary?: Summary | null
  type: PersonType
  loading?: boolean
}) {
  const totals = loading ? null : summary
  const baseName = type === 'clt' ? 'VR Mais' : 'Meta'
  const baseSeconds = type === 'clt' ? totals?.vrSeconds : totals?.metaSeconds
  const baseDays = type === 'clt' ? totals?.vrDays : totals?.metaDays
  const duration = (seconds?: number | null) => loading ? '—' : summaryDuration(seconds)
  const coverage = (days?: number) => days != null && totals?.personDays != null
    ? `${days} de ${totals.personDays} pessoa-dias com dados`
    : 'Cobertura indisponível'
  const metrics = [
    ['Monday', duration(totals?.mondaySeconds), coverage(totals?.mondayDays)],
    [baseName, duration(baseSeconds), baseDays != null && totals?.personDays != null
      ? `${baseDays} de ${totals.personDays} pessoa-dias ${type === 'pj' ? 'com meta' : 'com dados'}`
      : 'Cobertura indisponível'],
    ['Saldo comparável', duration(totals?.deltaSeconds), `Monday menos ${baseName}`],
    ['Divergência absoluta', duration(totals?.absoluteDivergenceSeconds), totals?.aboveToleranceDays != null
      ? `${totals.aboveToleranceDays} acima da tolerância diária` : 'Tolerância indisponível'],
  ]
  const sources = [
    { name: 'Monday', seconds: totals?.mondaySeconds, color: 'monday' },
    { name: baseName, seconds: baseSeconds, color: 'base' },
  ]
  const maximum = Math.max(1, ...sources.map(({ seconds }) => seconds ?? 0))
  const personDays = totals?.personDays
  const comparableDays = totals?.comparableDays
  const nonComparableDays = totals?.nonComparableDays
  const knownCoverage = personDays != null && comparableDays != null && nonComparableDays != null

  return (
    <section className="limits-summary" aria-label="Totais do período" aria-busy={loading}>
      <header>
        <h2>Somatório do período</h2>
        <p>Total da seleção atual · {type.toUpperCase()}</p>
      </header>
      {loading && <p role="status">Carregando somatório…</p>}
      {!loading && !totals && <p role="status">Somatório indisponível para este período.</p>}
      <dl className="limits-summary-metrics">
        {metrics.map(([label, value, caption]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
            <small>{caption}</small>
          </div>
        ))}
      </dl>
      <div className="limits-summary-charts">
        <figure className="limits-summary-chart">
          <figcaption>Horas conhecidas por fonte</figcaption>
          {sources.map(({ name, seconds, color }) => (
            <div className="limits-summary-chart-row" key={name}>
              <span>{name}</span>
              <strong>{seconds == null || !Number.isFinite(seconds) ? duration(seconds) : `${duration(seconds)} h`}</strong>
              <div className="limits-summary-track" aria-hidden="true">
                {seconds != null && Number.isFinite(seconds) && (
                  <div className={`limits-summary-fill limits-summary-${color}`} style={{ width: `${Math.max(0, seconds) / maximum * 100}%` }} />
                )}
              </div>
            </div>
          ))}
          <p>{type === 'clt' ? 'As duas fontes podem ter dados de dias diferentes.' : 'A meta considera todos os dias úteis do período.'}</p>
        </figure>
        <figure className="limits-summary-chart">
          <figcaption>Cobertura da comparação</figcaption>
          {knownCoverage ? (
            <>
              <div className="limits-summary-track limits-summary-coverage" aria-hidden="true">
                <div className="limits-summary-fill limits-summary-base" style={{ width: `${personDays > 0 ? comparableDays / personDays * 100 : 0}%` }} />
              </div>
              <ul className="limits-summary-legend">
                <li><i className="limits-summary-base" aria-hidden="true" /><span>Comparáveis: <strong>{comparableDays}</strong></span></li>
                <li><i className="limits-summary-coverage" aria-hidden="true" /><span>Sem comparação válida: <strong>{nonComparableDays}</strong></span></li>
              </ul>
              {personDays === 0 && <p>Nenhum dia neste recorte.</p>}
            </>
          ) : <p>{loading ? 'Consultando cobertura…' : 'Cobertura indisponível.'}</p>}
          <p>Cada dia de cada pessoa conta uma vez neste resumo.</p>
        </figure>
      </div>
      <p className="limits-summary-note">
        Saldo e divergência usam somente dias comparáveis; o saldo pode ser zero mesmo com divergências.
        {' '}{type === 'clt' ? 'A ausência de dados não indica zero horas ou folga.' : 'No PJ, dias úteis sem lançamento contam como zero e mantêm a meta; dados inválidos continuam indisponíveis.'}
      </p>
    </section>
  )
}

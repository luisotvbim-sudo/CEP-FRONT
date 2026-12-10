import type { Analysis } from './api'
import { date, duration, timestamp } from '../admin/format'
import { issueLabels } from './labels'

export function AnalysisDetails({ value }: { value: Analysis }) {
  const pj = value.employmentType === 'pj'
  const baseLabel = pj ? 'Meta' : 'VR Mais'
  const base = pj ? value.baseSeconds : value.vrSeconds
  return (
    <div className="analysis-details">
      <p>
        {date(value.from)} a {date(value.to)} · Atualizado em {timestamp(value.cutoff)} · Tolerância
        diária: {value.toleranceMinutes} minutos nos dois sentidos.
      </p>
      <dl className="analysis-totals">
        <div>
          <dt>{baseLabel}</dt>
          <dd title={base == null ? `${baseLabel} ainda indisponível` : undefined}>{duration(base)}</dd>
        </div>
        <div>
          <dt>Monday</dt>
          <dd title={value.mondaySeconds == null ? 'Horas do Monday ainda não disponíveis' : undefined}>{duration(value.mondaySeconds)}</dd>
        </div>
        <div>
          <dt>Diferença Monday − VR</dt>
          <dd title={value.deltaSeconds == null ? 'Diferença ainda não disponível' : undefined}>{duration(value.deltaSeconds)}</dd>
        </div>
        <div>
          <dt>Diferenças somadas dos dias</dt>
          <dd title={value.absoluteDivergenceSeconds == null ? 'Total ainda não disponível' : undefined}>{duration(value.absoluteDivergenceSeconds)}</dd>
        </div>
      </dl>
      {value.sources?.filter((source) => !pj || source.source !== 'vrMais').map((source) => (
        <p key={source.source} className="muted">
          {source.source === 'monday' ? 'Monday' : 'VR Mais'}:{' '}
          {source.status === 'complete' ? 'Leitura completa' : 'Leitura incompleta'} ·{' '}
          {timestamp(source.observedAt)}
          {source.errorCode ? ' · Não foi possível concluir esta leitura.' : ''}
        </p>
      ))}
      <p className="table-scroll-hint">Deslize para ver mais colunas.</p>
      <div
        className="table-scroll"
        role="region"
        aria-label="Detalhes diários da análise"
        tabIndex={0}
      >
        <table>
          <thead>
            <tr>
              <th>Dia</th>
              <th>{baseLabel}</th>
              <th>Monday</th>
              <th>Diferença</th>
              <th>Situação</th>
            </tr>
          </thead>
          <tbody>
            {(value.days ?? []).map((day) => (
              <tr key={day.day}>
                <td>
                  {date(day.day)}
                  {day.partial && <small> · Parcial</small>}
                </td>
                <td title={(pj ? day.baseSeconds : day.vrSeconds) == null ? `${baseLabel} ainda indisponível` : undefined}>{duration(pj ? day.baseSeconds : day.vrSeconds)}</td>
                <td title={day.mondaySeconds == null ? 'Horas do Monday ainda não disponíveis' : undefined}>{duration(day.mondaySeconds)}</td>
                <td title={day.deltaSeconds == null ? 'Diferença ainda não disponível' : undefined}>{duration(day.deltaSeconds)}</td>
                <td>
                  {day.issues?.length
                    ? day.issues
                        .map((issue) => issueLabels[issue] ?? 'Informações a revisar')
                        .join(' · ')
                    : day.deltaSeconds == null
                      ? 'Informações insuficientes'
                      : 'Dentro da tolerância'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted">
        Confira os dias sem valor no Monday ou na {pj ? 'meta' : 'jornada do VR'}.
      </p>
    </div>
  )
}

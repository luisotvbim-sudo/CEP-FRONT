import type { Analysis } from './api'
import { date, duration, timestamp } from '../admin/format'
import { issueLabels } from './labels'

export function AnalysisDetails({ value }: { value: Analysis }) {
  return (
    <div className="analysis-details">
      <p>
        {date(value.from)} a {date(value.to)} · Atualizado em {timestamp(value.cutoff)} · Tolerância
        diária: {value.toleranceMinutes} minutos nos dois sentidos.
      </p>
      <dl className="analysis-totals">
        <div>
          <dt>VR Mais</dt>
          <dd title={value.vrSeconds == null ? 'Horas do VR ainda não disponíveis' : undefined}>{duration(value.vrSeconds)}</dd>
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
      {value.sources?.map((source) => (
        <p key={source.source} className="muted">
          {source.source === 'monday' ? 'Monday' : 'VR Mais'}:{' '}
          {source.status === 'complete' ? 'Leitura completa' : 'Leitura incompleta'} ·{' '}
          {timestamp(source.observedAt)}
          {source.errorCode ? ' · Não foi possível concluir esta leitura.' : ''}
        </p>
      ))}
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
              <th>VR Mais</th>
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
                <td title={day.vrSeconds == null ? 'Horas do VR ainda não disponíveis' : undefined}>{duration(day.vrSeconds)}</td>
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
        Confira os dias sem valor no Monday ou no VR.
      </p>
    </div>
  )
}

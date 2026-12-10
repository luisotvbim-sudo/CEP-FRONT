import { useQuery } from '../hooks/async'
import type { AdminApi } from './api'
import { sourceLabel, syncLabels, timestamp } from './format'
import { Badge, Loading, PageHeading, QueryError } from './ui'

export function IntegrationStatus({ api }: { api: AdminApi }) {
  const latest = useQuery(() => api.latest(), [api])
  return <>
    <PageHeading title="Integrações" description="Veja o último resultado do Monday e do VR Mais." />
    <QueryError error={latest.error} retry={latest.reload} />
    {latest.pending ? <Loading /> : latest.data ? <div className="admin-panel">
      <p>Última atualização: {timestamp(latest.data.completedAt ?? latest.data.startedAt)}</p>
      <div className="two-columns">{(['monday', 'vrMais'] as const).map((source) => {
        const result = latest.data?.sources?.find((item) => item.source === source)
        const disabled = result?.errorCode === 'monday_not_configured' || result?.errorCode === 'vr_mais_not_configured'
        return <section key={source}>
          <h2>{sourceLabel(source)}</h2>
          <Badge tone={disabled || result?.status === 'failed' ? 'warning' : 'good'}>{disabled ? 'Desabilitada' : syncLabels[result?.status ?? ''] ?? 'Sem resultado'}</Badge>
          {result?.errorMessage && <p>{result.errorMessage}</p>}
        </section>
      })}</div>
    </div> : !latest.error && <p>Sem atualização registrada.</p>}
  </>
}

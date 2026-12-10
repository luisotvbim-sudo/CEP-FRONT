import { organizationPath, query } from '../../api/query'
import type { AuthClient } from '../../auth/auth-client'

// TODO contrato T4/T6: substituir pelos schemas publicados no OpenAPI após a integração.
export type PersonType = 'clt' | 'pj'
export type IndexKind = 'balance' | 'dailyDifferences'
export type Period = { from: string; to: string }
export type PanelPerson = {
  id: string
  name: string
  type: PersonType
  mondaySeconds: number | null
  baseSeconds: number | null
  differenceSeconds: number | null
  balancePercent: number | null
  divergencePercent: number | null
  aboveBalance: boolean
  aboveDivergence: boolean
  outsideDays: number
  outsideWeeks?: number
  deadDays?: number
  countedDays: number
  daysOff: number
  missingPunchDays: number
  partialDays: number
}
export type PanelData = {
  from: string
  to: string
  indexPercent: number
  peopleCount: number
  aboveBalanceCount: number
  aboveDivergenceCount: number
  updatedAt: string | null
  people: PanelPerson[]
  integrations?: { name: string; error: string | null }[]
}
export type PanelTask = {
  title: string
  durationSeconds: number | null
  start: string | null
  end: string | null
  running: boolean
}
export type PanelPunch = { at: string; kind: string }
export type PanelDay = {
  day: string
  status: 'outside' | 'dayOff' | 'missingPunch' | 'dead' | 'partial' | 'ok'
  mondaySeconds: number | null
  baseSeconds: number | null
  differenceSeconds: number | null
  tasks: PanelTask[]
  punches: PanelPunch[]
}
export type NotifyRequest = Period & {
  type: PersonType
  criterion: IndexKind
  personId?: string
  note?: string
  requestId: string
}
export type NotifyPreview = { people: { id: string; name: string; message: string }[] }
export type PanelServices = {
  load(type: PersonType, period: Period): Promise<PanelData>
  days(personId: string, period: Period): Promise<PanelDay[]>
  preview?(request: NotifyRequest): Promise<NotifyPreview>
  send?(request: NotifyRequest): Promise<{ delivered: number }>
  sync?(): Promise<void>
}

export function createPanelApi(client: AuthClient, organizationId?: string): PanelServices {
  return {
    load: (type, { from, to }) =>
      client.request<PanelData>(
        'GET',
        organizationPath(
          `/organization/time-control/limits-panel${query({ type, from, to })}`,
          organizationId,
        ),
      ),
    days: (personId, { from, to }) =>
      client.request<PanelDay[]>(
        'GET',
        organizationPath(
          `/organization/time-control/limits-panel/${encodeURIComponent(personId)}/days${query({ from, to })}`,
          organizationId,
        ),
      ),
    // TODO contrato T6: prévia e envio entram aqui quando as rotas e os corpos forem publicados.
    // TODO contrato T5: sincronização administrativa entra aqui com a rota publicada.
  }
}

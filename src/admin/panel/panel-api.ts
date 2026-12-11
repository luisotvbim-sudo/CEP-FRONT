import { query } from '../../api/query'
import type { AuthClient } from '../../auth/auth-client'
import type { components } from '../../auth/api-schema'

type Schema = components['schemas']
export type PersonType = Schema['EmploymentType']
export type IndexKind = 'balance' | 'dailyDifferences'
export type Period = { from: string; to: string }
export type PanelSummary = Schema['LimitsPanelSummaryResponse']
export type PanelPerson = { id: string; name: string; type: PersonType; mondaySeconds: number | null; baseSeconds: number | null; differenceSeconds: number | null; balancePercent: number | null; divergencePercent: number | null; aboveBalance: boolean; aboveDivergence: boolean; outsideDays: number; outsideWeeks?: number; deadDays?: number; countedDays: number; daysOff: number; missingPunchDays: number; partialDays: number; unadjusted?: number }
export type PanelData = { from: string; to: string; indexPercent: number; peopleCount: number; aboveBalanceCount: number; aboveDivergenceCount: number; updatedAt: string | null; summary?: PanelSummary | null; people: PanelPerson[]; integrations?: { name: string; error: string | null }[] }
export type PanelTask = { title: string; durationSeconds: number | null; start: string | null; end: string | null; running: boolean }
export type PanelPunch = { at: string; kind: string; justified?: boolean }
export type PanelDay = { day: string; status: string; mondaySeconds: number | null; baseSeconds: number | null; differenceSeconds: number | null; tasks: PanelTask[]; punches: PanelPunch[] }
export type NotifyRequest = Period & { type: PersonType; criterion: IndexKind | 'faltou_lancar'; personId?: string; candidateIds?: string[]; note?: string; requestId: string }
export type NotifyPreview = { people: { id: string; name: string; message: string }[]; excluded: { id: string; name: string; reason: string }[]; pendingInvites?: number }
export function exclusionLabel(reason: string) {
  switch (reason) {
    case 'dentro_do_indice': return 'Dentro do índice neste período'
    case 'sem_problema': case 'sem_sem_problema': return 'Sem problema para avisar neste período'
    case 'convite_pendente': return 'Convite ainda não aceito'
    case 'removido': return 'Colaborador removido'
    case 'sem_conta': return 'Sem conta para receber avisos'
    default: return 'Não pode receber este aviso agora'
  }
}
export type PanelServices = { load(type: PersonType, period: Period): Promise<PanelData>; days(personId: string, period: Period): Promise<PanelDay[]>; preview?(request: NotifyRequest): Promise<NotifyPreview>; send?(request: NotifyRequest): Promise<{ delivered: number }>; sync?(): Promise<void> }

function noticeBody(request: NotifyRequest): Schema['PanelNotificationRequest'] {
  return { requestId: request.requestId, type: request.type, from: request.from, to: request.to,
    ...(request.personId ? { personId: request.personId } : {}),
    criterion: request.criterion === 'balance' ? 'saldo' : request.criterion === 'faltou_lancar' ? 'faltou_lancar' : 'divergencia',
    extraText: request.note ?? null }
}
export function createPanelApi(client: AuthClient): PanelServices {
  return {
    load: async (type, { from, to }) => {
      const data = await client.request<Schema['LimitsPanelResponse']>('GET', `/organization/time-control/limits-panel${query({ type, from, to })}`)
      return { from: data.from ?? from, to: data.to ?? to, indexPercent: data.limiteIndice ?? 7, peopleCount: data.quantidadeColaboradores ?? 0, aboveBalanceCount: data.acimaSaldo ?? 0, aboveDivergenceCount: data.acimaDivergencia ?? 0, updatedAt: data.atualizadoEm ?? null, summary: data.summary ?? null,
        people: (data.people ?? []).filter((person) => person.id).map((person) => ({ id: person.id!, name: person.name ?? 'Sem nome', type, mondaySeconds: person.mondaySeconds ?? null, baseSeconds: (type === 'clt' ? person.vrSeconds : person.metaSeconds) ?? null, differenceSeconds: person.deltaSeconds ?? null, balancePercent: person.saldoPercentual ?? null, divergencePercent: person.divergenciaPercentual ?? null, aboveBalance: person.acimaSaldo ?? false, aboveDivergence: person.acimaDivergencia ?? false, outsideDays: person.diasForaDoLimite ?? 0, outsideWeeks: person.semanasForaDoLimite ?? 0, deadDays: person.diasMortos ?? 0, countedDays: person.diasContados ?? 0, daysOff: person.folgas ?? 0, missingPunchDays: person.semPonto ?? 0, partialDays: person.parciais ?? 0, unadjusted: person.naoAjustadas ?? 0 })) }
    },
    days: async (personId, { from, to }) => {
      const data = await client.request<Schema['LimitsPanelDaysResponse']>('GET', `/organization/time-control/limits-panel/${encodeURIComponent(personId)}/days${query({ from, to })}`)
      return (data.days ?? []).filter((day) => day.day).map((day) => ({ day: day.day!, status: day.status ?? 'incomplete', mondaySeconds: day.mondaySeconds ?? null, baseSeconds: (data.type === 'clt' ? day.vrSeconds : day.metaSeconds) ?? null, differenceSeconds: day.deltaSeconds ?? null, tasks: (day.mondayTasks ?? []).map((task) => ({ title: task.title ?? 'Tarefa', durationSeconds: task.durationSeconds ?? null, start: task.startedAt ?? null, end: task.endedAt ?? null, running: task.running ?? false })), punches: day.vr?.details?.length ? day.vr.details.map((punch) => ({ at: punch.time ?? '', kind: 'Batida', justified: punch.justified ?? false })) : (day.vr?.punches ?? []).map((at) => ({ at, kind: 'Batida' })) }))
    },
    preview: async (request) => {
      const data = await client.request<Schema['PanelNoticePreviewResponse']>('POST', '/organization/time-control/notification-dispatches/panel-preview', noticeBody(request))
      const people = (data.recipients ?? []).filter((item) => item.personId).map((item) => ({ id: item.personId!, name: item.name ?? 'Colaborador', message: item.message ?? '' }))
      const excluded = (data.excluded ?? []).filter((item) => item.personId).map((item) => ({ id: item.personId!, name: item.name ?? 'Colaborador', reason: item.reason ?? '' }))
      let pendingInvites = (data.excluded ?? []).filter((item) => item.reason === 'convite_pendente').length
      if (!data.excluded && !request.personId && request.candidateIds?.length) {
        const missing = new Set(request.candidateIds.filter((id) => !people.some((person) => person.id === id)))
        if (missing.size) {
          try {
            const invitations = await client.request<{ id?: string; acceptedAt?: string | null; revokedAt?: string | null }[]>('GET', '/organization/invitations')
            const pending = new Set(invitations.filter((item) => item.id && !item.acceptedAt && !item.revokedAt).map((item) => item.id))
            let page = 1
            let total = 0
            do {
              const result = await client.request<{ items?: { id?: string; userId?: string | null; invitationId?: string | null }[]; total?: number }>('GET', `/organization/time-control/people${query({ page, pageSize: 100, includeRemoved: false })}`)
              pendingInvites += (result.items ?? []).filter((person) => person.id && missing.has(person.id) && !person.userId && person.invitationId && pending.has(person.invitationId)).length
              total = result.total ?? 0
              page++
            } while ((page - 1) * 100 < total)
          } catch { /* A prévia da API continua válida quando o cadastro não pode ser consultado. */ }
        }
      }
      if (!people.length && !excluded.length && request.personId) excluded.push({ id: request.personId, name: 'Esta pessoa', reason: 'nao_informado' })
      return { people, excluded, pendingInvites }
    },
    send: async (request) => {
      const data = await client.request<Schema['PanelNoticeSendResponse']>('POST', '/organization/time-control/notification-dispatches/panel-send', noticeBody(request))
      return { delivered: data.recipientCount ?? 0 }
    },
    sync: async () => { await client.request<Schema['WorkforceSyncResponse']>('POST', '/organization/time-control/synchronizations', {}) },
  }
}

import { collectPages, organizationPath, query } from '../api/query'
import type { Paged } from '../api/query'
export type { Paged } from '../api/query'
import type { components } from '../auth/api-schema'
import type { AuthClient } from '../auth/auth-client'

type Schema = components['schemas']
export type Person = Schema['WorkforcePersonResponse']
export type Identity = Schema['ExternalWorkforceIdentityResponse']
export type Source = Schema['ExternalWorkforceSource']
export type Sync = Schema['WorkforceSyncResponse']
export type TimeRecord = Schema['WorkforceTimeRecordResponse']
export type Invitation = Schema['InvitationResponse']
type AuditEvent = Schema['AuditEventResponse']
export type History = Schema['WorkforceAdminHistoryResponse']

const root = '/organization/time-control'
export class AdminApi {
  constructor(
    private readonly client: Pick<AuthClient, 'request'>,
    private readonly organizationId?: string,
  ) {}
  private request<T>(method: 'GET' | 'POST' | 'PATCH', path: string, body?: object): Promise<T> {
    return this.client.request<T>(method, organizationPath(path, this.organizationId), body)
  }
  people(search = '', page = 1, pageSize = 12) {
    return this.request<Paged<Person>>('GET', `${root}/people${query({ search, page, pageSize })}`)
  }
  visiblePeople() {
    return collectPages((page) => this.people('', page, 100), 100)
  }
  latest() {
    return this.request<Sync>('GET', `${root}/synchronizations/latest`)
  }
  syncStatus(id: string) {
    return this.request<Sync>('GET', `${root}/synchronizations/${encodeURIComponent(id)}`)
  }
  synchronize(full: boolean) {
    return this.request<Sync>('POST', `${root}/synchronizations${query({ full })}`)
  }
  audit(before?: string) {
    return this.request<AuditEvent[]>(
      'GET',
      `/organization/audit${query({ before, pageSize: 50 })}`,
    )
  }
  history(input: {
    from: string
    to: string
    workforcePersonId?: string
    source?: Source
    search?: string
  }) {
    return this.request<History>('GET', `${root}/history${query(input)}`)
  }
}

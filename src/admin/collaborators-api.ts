import { query, type Paged } from '../api/query'
import type { AuthClient } from '../auth/auth-client'
import type { Identity, Invitation, Person } from './api'
import type { components } from '../auth/api-schema'

type Schema = components['schemas']
export type EmploymentType = Schema['EmploymentType']
export type Collaborator = Person
export type IncludeCollaborator = Schema['InviteWorkforcePersonRequest']
export type ChangeEmploymentType = Schema['ChangeWorkforceEmploymentTypeRequest']

const root = '/organization/time-control'

export class CollaboratorsApi {
  constructor(private readonly client: Pick<AuthClient, 'request'>) {}
  list(search = '', page = 1, includeRemoved = false) {
    return this.client.request<Paged<Collaborator>>('GET', `${root}/people${query({ search, page, pageSize: 20, includeRemoved })}`)
  }
  identities(source: 'monday' | 'vrMais', search = '', page = 1, mapped = false) {
    return this.client.request<Paged<Identity>>('GET', `${root}/external-identities${query({ source, search, page, pageSize: 8, activeOnly: true, mapped })}`)
  }
  invitations() { return this.client.request<Invitation[]>('GET', '/organization/invitations') }
  include(input: IncludeCollaborator) {
    return this.client.request<{ person: Collaborator; invitation: Invitation }>('POST', `${root}/people/invitations`, input)
  }
  changeType(id: string, input: ChangeEmploymentType) {
    return this.client.request<Collaborator>('PATCH', `${root}/people/${encodeURIComponent(id)}/employment-type`, input)
  }
  remove(id: string) {
    return this.client.request<void>('DELETE', `${root}/people/${encodeURIComponent(id)}`)
  }
  reactivate(id: string) {
    return this.client.request<Collaborator>('POST', `${root}/people/${encodeURIComponent(id)}/reactivate`)
  }
  resendInvitation(id: string) {
    return this.client.request<void>('POST', `/organization/invitations/${encodeURIComponent(id)}/resend`)
  }
}

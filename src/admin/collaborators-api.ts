import { organizationPath, query, type Paged } from '../api/query'
import type { AuthClient } from '../auth/auth-client'
import type { Identity, Invitation, Person } from './api'

// TODO contrato T2: substituir pelos tipos gerados após receber o OpenAPI da API.
export type EmploymentType = 'clt' | 'pj'
export type Collaborator = Person & {
  employmentType?: EmploymentType | null
  isActive?: boolean | null
  status?: string | null
}
export type IncludeCollaborator = {
  displayName: string
  email: string
  employmentType: EmploymentType
  mondayIdentityId: string
  vrMaisIdentityId?: string | null
}
export type ChangeEmploymentType = {
  employmentType: EmploymentType
  vrMaisIdentityId?: string | null
}

const root = '/organization/time-control'

export class CollaboratorsApi {
  constructor(private readonly client: Pick<AuthClient, 'request'>, private readonly organizationId?: string) {}
  private path(path: string) { return organizationPath(path, this.organizationId) }
  list(search = '', page = 1) {
    return this.client.request<Paged<Collaborator>>('GET', this.path(`${root}/people${query({ search, page, pageSize: 20, includeRemoved: true })}`))
  }
  identities(source: 'monday' | 'vrMais', search = '', page = 1) {
    return this.client.request<Paged<Identity>>('GET', this.path(`${root}/external-identities${query({ source, search, page, pageSize: 8, activeOnly: true, mapped: false })}`))
  }
  invitations() { return this.client.request<Invitation[]>('GET', this.path('/organization/invitations')) }
  include(input: IncludeCollaborator) {
    return this.client.request<{ person: Collaborator; invitation: Invitation }>('POST', this.path(`${root}/people/invitations`), input)
  }
  // TODO contrato T2: substituir os tipos locais pelos tipos gerados.
  changeType(id: string, input: ChangeEmploymentType) {
    return this.client.request<Collaborator>('PATCH', this.path(`${root}/people/${encodeURIComponent(id)}/employment-type`), input)
  }
  remove(id: string) {
    return this.client.request<void>('DELETE', this.path(`${root}/people/${encodeURIComponent(id)}`))
  }
  resendInvitation(id: string) {
    return this.client.request<void>('POST', this.path(`/organization/invitations/${encodeURIComponent(id)}/resend`))
  }
}

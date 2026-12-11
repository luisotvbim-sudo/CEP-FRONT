import { expect, type Page } from '@playwright/test'
import { personalOverview } from '../fixtures/overview'
import type { OverviewPeriod, OverviewStatus } from '../../src/user/overview-api'
import type { HoursSummary, HoursTotals } from '../../src/admin/hours-api'

export async function openCoordinatorPage(page: Page, label: string) {
  const areas: Record<string, string> = {
    Times: 'Pessoas',
    Usuários: 'Pessoas',
    Histórico: 'Horas',
    Sincronização: 'Horas',
    'Análises e erros': 'Horas',
    'Enviar aviso': 'Comunicação',
    'Configurações globais': 'Configurações',
    Auditoria: 'Configurações',
  }
  const area = areas[label]
  const navigation = page.getByRole('navigation', { name: 'Navegação administrativa' })
  await expect(navigation).toBeVisible()
  if (area && (await navigation.getByRole('button', { name: area, exact: true }).isVisible())) {
    await navigation.getByRole('button', { name: area, exact: true }).click()
    if (label === 'Enviar aviso') return
  }
  await page.getByRole('button', { name: label, exact: true }).click()
  if (label === 'Minhas notificações') {
    const bell = page.getByRole('button', { name: label, exact: true })
    if ((await bell.getAttribute('aria-expanded')) === 'true') {
      await page.getByRole('button', { name: 'Ver todas as notificações', exact: true }).click()
    }
  }
}

export const ids = {
  org: '10000000-0000-0000-0000-000000000001',
  user: '20000000-0000-0000-0000-000000000001',
  person: '30000000-0000-0000-0000-000000000001',
  monday: '40000000-0000-0000-0000-000000000001',
  vr: '50000000-0000-0000-0000-000000000001',
  team: '60000000-0000-0000-0000-000000000001',
  batch: '70000000-0000-0000-0000-000000000001',
  assignment: '80000000-0000-0000-0000-000000000001',
  invitation: '90000000-0000-0000-0000-000000000001',
  memberUser: '20000000-0000-0000-0000-000000000002',
  memberPerson: '30000000-0000-0000-0000-000000000002',
}

const totals = (hours: number, days: number): HoursTotals => ({
  mondaySeconds: hours * 3600,
  comparableMondaySeconds: hours * 3600,
  comparableVrSeconds: hours * 3600,
  vrSeconds: hours * 3600,
  deltaSeconds: 0,
  absoluteDivergenceSeconds: 0,
  personDays: days,
  mondayDays: days,
  vrDays: days,
  comparableDays: days,
  aboveToleranceDays: 0,
})

export const mockHours: HoursSummary = {
  from: '2026-09-19',
  to: '2026-09-20',
  generatedAt: '2026-09-21T13:00:00Z',
  toleranceMinutes: 30,
  organization: totals(16, 2),
  people: [
    {
      id: ids.person,
      name: 'Pessoa teste horas',
      totals: totals(16, 2),
      days: ['2026-09-19', '2026-09-20'].map((day) => ({
        day,
        mondaySeconds: 28800,
        vrSeconds: 28800,
        deltaSeconds: 0,
        partial: false,
        issues: [],
      })),
    },
  ],
  teams: [
    {
      id: ids.team,
      name: 'Time teste horas',
      totals: totals(8, 1),
      members: [{ personId: ids.person, totals: totals(8, 1), days: ['2026-09-20'] }],
    },
  ],
}
export const admin = {
  id: ids.user,
  displayName: 'Admin de teste',
  email: 'admin@example.invalid',
  role: 'organizationAdmin',
  organizationId: ids.org,
  status: 'active',
}
export const monday = {
  id: ids.monday,
  externalId: 'monday-external-123',
  displayName: 'Ana Exemplo',
  email: 'ana@example.invalid',
  source: 'monday',
  isActive: true,
  workforcePersonId: null,
}
export const vr = {
  id: ids.vr,
  externalId: 'vr-external-456',
  displayName: 'Ana Exemplo',
  email: 'ana@example.invalid',
  source: 'vrMais',
  isActive: true,
  workforcePersonId: null,
}
export const person = {
  id: ids.person,
  displayName: 'Ana Exemplo',
  email: 'ana@example.invalid',
  monday,
  vrMais: vr,
  userId: null,
  invitationId: ids.invitation,
  invitationExpiresAt: '2099-01-01T00:00:00Z',
  invitationAcceptedAt: null,
}
export const memberPerson = {
  ...person,
  id: ids.memberPerson,
  userId: ids.memberUser,
  displayName: 'Bia Exemplo',
  email: 'bia@example.invalid',
}
export const team = {
  id: ids.team,
  name: 'Projetos de teste',
  isActive: true,
  activeMembers: 1,
  activeManagers: 0,
}
export const disabledBatch = {
  id: ids.batch,
  status: 'failed',
  startedAt: '2026-09-21T12:00:00Z',
  completedAt: '2026-09-21T12:00:02Z',
  sources: ['monday', 'vrMais'].map((source) => ({
    source,
    status: 'failed',
    errorCode: source === 'monday' ? 'monday_not_configured' : 'vr_mais_not_configured',
    receivedCount: 0,
    timeRecordReceivedCount: 0,
    completeSnapshot: false,
    coverageFrom: null,
    coverageTo: null,
  })),
}

export async function fixture(
  page: Page,
  options: {
    role?: string
    empty?: boolean
    leader?: boolean
    overviewStatus?: OverviewStatus
    now?: number
  } = {},
) {
  const calls: { path: string; method: string; body: any }[] = []
  const currentUser = { ...admin, role: options.role || admin.role }
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request(),
      url = new URL(request.url()),
      path = url.pathname,
      method = request.method()
    const body = request.postData() ? request.postDataJSON() : undefined
    calls.push({ path: path + url.search, method, body })
    if (path === '/api/v1/admin/organizations' && method === 'GET')
      return route.fulfill({
        json: {
          items: [
            { id: ids.org, name: 'Organização A', status: 'active' },
            { id: '10000000-0000-0000-0000-000000000002', name: 'Organização B', status: 'active' },
          ],
          total: 2,
          page: 1,
          pageSize: 20,
        },
      })
    if (path === '/api/v1/auth/web/refresh')
      return route.fulfill({ status: 401, json: { code: 'session_expired' } })
    if (path === '/api/v1/auth/web/login')
      return route.fulfill({
        json: {
          accessToken: 'test-access',
          sessionExpiresAt: new Date((options.now ?? Date.now()) + 7 * 86400_000).toISOString(),
          accessTokenExpiresAt: new Date((options.now ?? Date.now()) + 900_000).toISOString(),
          user: currentUser,
        },
      })
    if (path === '/api/v1/auth/web/logout') return route.fulfill({ status: 204 })
    expect(request.headers().authorization).toBe('Bearer test-access')
    if (path === '/api/v1/me') return route.fulfill({ json: currentUser })
    if (path === '/api/v1/me/time-control/overview')
      return route.fulfill({
        json: personalOverview(
          options.overviewStatus ?? (options.empty ? 'notAssociated' : 'regular'),
          (url.searchParams.get('period') || 'daily') as OverviewPeriod,
        ),
      })
    if (path === '/api/v1/organization/invitations' && method === 'POST')
      return route.fulfill({
        status: 201,
        json: {
          id: ids.invitation,
          email: body.email,
          role: body.role,
          expiresAt: '2099-01-01T00:00:00Z',
        },
      })
    if (path === '/api/v1/organization/invitations' && method === 'GET')
      return route.fulfill({
        json: options.empty
          ? []
          : [
              {
                id: ids.invitation,
                expiresAt: person.invitationExpiresAt,
                revokedAt: null,
                acceptedAt: null,
              },
            ],
      })
    if (path.endsWith('/people/invitations'))
      return route.fulfill({
        status: 201,
        json: { person, invitation: { id: ids.invitation, expiresAt: person.invitationExpiresAt } },
      })
    if (path.endsWith('/people'))
      return route.fulfill({
        json: {
          items: options.empty
            ? []
            : [
                { ...person, userId: options.role === 'user' ? ids.user : null },
                ...(options.leader ? [memberPerson] : []),
              ],
          total: options.empty ? 0 : options.leader ? 2 : 1,
          page: Number(url.searchParams.get('page') || 1),
          pageSize: 12,
        },
      })
    if (path.endsWith('/external-identities'))
      return route.fulfill({
        json: {
          items: options.empty ? [] : [url.searchParams.get('source') === 'monday' ? monday : vr],
          total: options.empty ? 0 : 1,
          page: 1,
          pageSize: 8,
        },
      })
    if (path.includes('/synchronizations')) return route.fulfill({ json: disabledBatch })
    if (path.endsWith('/users'))
      return route.fulfill({ json: { items: [admin], total: 1, page: 1, pageSize: 12 } })
    if (path === `/api/v1/organization/users/${ids.user}` && method === 'PATCH')
      return route.fulfill({ json: { ...admin, ...body, products: body.products ?? [] } })
    if (path === '/api/v1/organization/audit')
      return route.fulfill({
        json: [
          {
            id: 'audit-1',
            createdAt: '2026-09-21T12:00:00Z',
            action: 'user.updated',
            actorUserId: ids.user,
            targetUserId: ids.user,
          },
        ],
      })
    if (path.endsWith('/assignments/' + ids.assignment + '/end'))
      return route.fulfill({ json: { id: ids.assignment, effectiveTo: body.effectiveTo } })
    if (path.endsWith('/assignments'))
      return route.fulfill({
        json:
          method === 'GET'
            ? [
                {
                  id: ids.assignment,
                  userId: ids.user,
                  userDisplayName: admin.displayName,
                  userEmail: admin.email,
                  role: 'member',
                  effectiveFrom: '2026-01-01',
                  effectiveTo: null,
                },
                ...(options.leader
                  ? [
                      {
                        id: '80000000-0000-0000-0000-000000000002',
                        userId: ids.memberUser,
                        userDisplayName: memberPerson.displayName,
                        userEmail: memberPerson.email,
                        role: 'member',
                        effectiveFrom: '2026-01-01',
                        effectiveTo: null,
                      },
                    ]
                  : []),
              ]
            : { id: ids.assignment, ...body },
      })
    if (path.endsWith('/teams'))
      return route.fulfill({
        json:
          method === 'GET'
            ? options.role === 'user' && !options.leader
              ? []
              : [team]
            : { ...team, name: body.name },
      })
    if (path.endsWith('/teams/' + ids.team)) return route.fulfill({ json: { ...team, ...body } })
    if (path.endsWith(`/teams/${ids.team}/hours-summary`) && method === 'GET') {
      const { generatedAt, toleranceMinutes } = mockHours
      const from = url.searchParams.get('from') ?? mockHours.from
      const to = url.searchParams.get('to') ?? mockHours.to
      const summaryTeam = mockHours.teams[0]!
      const person = mockHours.people[0]!
      const member = summaryTeam.members[0]!
      return route.fulfill({
        json: {
          from,
          to,
          generatedAt,
          toleranceMinutes,
          team: summaryTeam,
          people: [
            {
              ...person,
              totals: member.totals,
              days: person.days.filter(({ day }) => day !== undefined && member.days.includes(day)),
            },
          ],
        },
      })
    }
    if (path.endsWith('/hours-summary') && method === 'GET')
      return route.fulfill({ json: mockHours })
    if (path.endsWith('/history'))
      return route.fulfill({
        json: {
          from: url.searchParams.get('from'),
          to: url.searchParams.get('to'),
          generatedAt: '2026-09-21T12:00:00Z',
          people: options.empty
            ? []
            : [
                {
                  workforcePersonId:
                    url.searchParams.get('workforcePersonId') === ids.memberPerson
                      ? ids.memberPerson
                      : ids.person,
                  displayName:
                    url.searchParams.get('workforcePersonId') === ids.memberPerson
                      ? memberPerson.displayName
                      : person.displayName,
                  email:
                    url.searchParams.get('workforcePersonId') === ids.memberPerson
                      ? memberPerson.email
                      : person.email,
                  days: [
                    {
                      day: '2026-09-20',
                      mondaySeconds: 0,
                      vrSeconds: null,
                      deltaSeconds: null,
                      partial: false,
                      issues: ['incomplete'],
                    },
                  ],
                  records: [
                    {
                      id: 'record-1',
                      source: 'vrMais',
                      workDate: '2026-09-20',
                      durationSeconds: null,
                      state: 'missing',
                      detailsJson: '{"timeCards":[]}',
                    },
                    {
                      id: 'record-2',
                      source: 'monday',
                      workDate: '2026-09-20',
                      durationSeconds: 0,
                      state: 'closed',
                      title: 'Atividade de teste',
                      url: 'javascript:alert(1)',
                    },
                  ],
                },
              ],
        },
      })
    if (path === '/api/v1/me/notifications' && method === 'GET')
      return route.fulfill({ json: { items: [], total: 0, page: 1, pageSize: 20 } })
    if (path === '/api/v1/time-control/settings' && method === 'GET')
      return route.fulfill({
        json: {
          toleranceMinutes: 30,
          automaticEnabled: false,
          timeZoneId: 'America/Sao_Paulo',
          version: ids.org,
        },
      })
    if (path === '/api/v1/time-control/notification-schedules' && method === 'GET')
      return route.fulfill({ json: [] })
    throw new Error(`Unexpected API call: ${method} ${path}`)
  })
  await page.goto('/')
  await page.getByLabel('E-mail corporativo', { exact: true }).fill(admin.email)
  await page.getByLabel('Senha', { exact: true }).fill('Test-only-password')
  await page.getByRole('button', { name: 'Entrar na minha conta' }).click()
  return calls
}

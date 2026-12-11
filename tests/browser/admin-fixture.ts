import { expect, type Page } from '@playwright/test'
import { personalOverview } from '../fixtures/overview'
import type { OverviewPeriod, OverviewStatus } from '../../src/user/overview-api'
import { createPanelFixture } from '../../src/admin/panel/panel-fixture'

export async function openCoordinatorPage(page: Page, label: string) {
  const navigation = page.getByRole('navigation', { name: 'Navegação administrativa' })
  await expect(navigation).toBeVisible()
  if (label === 'Enviar aviso') return navigation.getByRole('button', { name: 'Avisos' }).click()
  if (label === 'Configurações globais') return navigation.getByRole('button', { name: 'Configurações' }).click()
  if (label === 'Auditoria') {
    await navigation.getByRole('button', { name: 'Configurações' }).click()
    return page.getByRole('button', { name: 'Auditoria' }).click()
  }
  if (label === 'Minhas notificações') {
    await page.getByRole('button', { name: label, exact: true }).click()
    return page.getByRole('button', { name: 'Ver todas as notificações', exact: true }).click()
  }
  return navigation.getByRole('button', { name: label, exact: true }).click()
}

export const ids = {
  org: '10000000-0000-0000-0000-000000000001',
  user: '20000000-0000-0000-0000-000000000001',
  person: '30000000-0000-0000-0000-000000000001',
  monday: '40000000-0000-0000-0000-000000000001',
  vr: '50000000-0000-0000-0000-000000000001',
  batch: '70000000-0000-0000-0000-000000000001',
  invitation: '90000000-0000-0000-0000-000000000001',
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
  employmentType: 'clt',
  isActive: true,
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
    overviewStatus?: OverviewStatus
    panelReady?: boolean
    employmentType?: 'clt' | 'pj'
    overviewData?: (period: OverviewPeriod) => ReturnType<typeof personalOverview>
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
    if (path === '/api/v1/auth/web/refresh')
      return route.fulfill({ status: 401, json: { code: 'session_expired' } })
    if (path === '/api/v1/auth/web/login')
      return route.fulfill({
        json: {
          accessToken: 'test-access',
          sessionExpiresAt: new Date(Date.now() + 7 * 86400_000).toISOString(),
          accessTokenExpiresAt: new Date(Date.now() + 900_000).toISOString(),
          user: currentUser,
        },
      })
    if (path === '/api/v1/auth/web/logout') return route.fulfill({ status: 204 })
    expect(request.headers().authorization).toBe('Bearer test-access')
    if (path === '/api/v1/me') return route.fulfill({ json: currentUser })
    if (path === '/api/v1/me/time-control/overview') {
      const selected = (url.searchParams.get('period') || 'daily') as OverviewPeriod
      const value = options.overviewData?.(selected) ?? personalOverview(options.overviewStatus ?? (options.empty ? 'notAssociated' : 'regular'), selected)
      if (selected === 'daily' && value.analysis?.days?.[0]) value.analysis.days[0].day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
      return route.fulfill({ json: value })
    }
    if (path === '/api/v1/me/time-control/days') {
      const from = url.searchParams.get('from') || '2026-12-10'
      const to = url.searchParams.get('to') || from
      const day = to
      return route.fulfill({ json: { personId: ids.person, type: options.employmentType ?? 'clt', from, to,
        week: { from, to, mondaySeconds: 18000, vrSeconds: 18000, metaSeconds: 144000, deltaSeconds: 0, partial: true, includesToday: false },
        days: options.empty ? [] : [{ day, status: 'contado', mondaySeconds: 18000, vrSeconds: 18000, metaSeconds: 28800, deltaSeconds: 0,
          mondayTasks: [{ title: 'Projeto executivo', durationSeconds: 18000, startedAt: '2026-12-10T11:00:00Z', endedAt: '2026-12-10T16:00:00Z', running: false }],
          vr: { punches: ['08:00:00', '13:00:00'], details: [{ time: '08:00:00', justified: true }, { time: '13:00:00', justified: false }] } }] } })
    }
    if (path === '/api/v1/time-control/holidays' && method === 'GET') return route.fulfill({ json: [{ id: ids.batch, date: '2026-12-08', name: 'Imaculada Conceição', type: 'municipal', countsAsHoliday: true, version: ids.org }] })
    if (path === '/api/v1/me/time-control/punch-justifications') {
      if (method === 'POST') return route.fulfill({ status: 201, json: { id: ids.batch, date: body.date, time: body.time, state: 'pendente', createdAt: new Date().toISOString(), expiraEm: new Date(Date.now() + 48 * 3600_000).toISOString() } })
      return route.fulfill({ json: [] })
    }
    if (path.startsWith('/api/v1/me/time-control/punch-justifications/') && method === 'DELETE') return route.fulfill({ status: 204 })
    if (path === '/api/v1/me/time-control/refresh' && method === 'POST')
      return route.fulfill({ json: { id: ids.batch, status: 'succeeded', startedAt: new Date().toISOString(), sources: [] } })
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
        json: { person: { ...person, displayName: body?.displayName, email: body?.email, employmentType: body?.employmentType, vrMais: body?.employmentType === 'pj' ? null : vr }, invitation: { id: ids.invitation, expiresAt: person.invitationExpiresAt } },
      })
    if (path.endsWith(`/people/${ids.person}/employment-type`) && method === 'PATCH')
      return route.fulfill({ json: { ...person, employmentType: body.employmentType, vrMais: body.employmentType === 'pj' ? null : vr } })
    if (path.endsWith(`/people/${ids.person}/reactivate`) && method === 'POST')
      return route.fulfill({ json: { ...person, isActive: true } })
    if (path.endsWith(`/people/${ids.person}`) && method === 'DELETE')
      return route.fulfill({ status: 204 })
    if (path.endsWith('/people'))
      return route.fulfill({
        json: {
          items: options.empty ? [] : [{ ...person, employmentType: options.employmentType ?? 'clt', vrMais: options.employmentType === 'pj' ? null : vr, userId: options.role === 'user' ? ids.user : null }],
          total: options.empty ? 0 : 1,
          page: Number(url.searchParams.get('page') || 1),
          pageSize: Number(url.searchParams.get('pageSize') || 20),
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
                  workforcePersonId: ids.person,
                  displayName: person.displayName,
                  email: person.email,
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
    if (path.endsWith('/notification-dispatches/panel-preview') && method === 'POST')
      return route.fulfill({ json: { from: body.from, to: body.to, recipientCount: 1, recipients: [{ personId: body.personId || ids.person, userId: ids.user, name: 'Ana Martins', message: 'Faltam 1h20 no Monday em 08/12', dates: ['2026-12-08'] }] } })
    if (path.endsWith('/notification-dispatches/panel-send') && method === 'POST')
      return route.fulfill({ json: { dispatchId: ids.batch, recipientCount: 1 } })
    if (/\/limits-panel\/[^/]+\/days$/.test(path) && method === 'GET') {
      const panelDays = await createPanelFixture().days(path.split('/').at(-2)!, { from: url.searchParams.get('from') || '', to: url.searchParams.get('to') || '' })
      return route.fulfill({ json: { type: 'clt', days: panelDays.map((item) => ({ day: item.day,
        status: item.status === 'outside' ? 'fora_do_limite' : item.status === 'dayOff' ? 'folga' : item.status === 'missingPunch' ? 'sem_ponto' : item.status === 'dead' ? 'dia_morto' : 'contado',
        mondaySeconds: item.mondaySeconds, vrSeconds: item.baseSeconds, deltaSeconds: item.differenceSeconds,
        mondayTasks: item.tasks.map((task) => ({ title: task.title, durationSeconds: task.durationSeconds,
          startedAt: task.start, endedAt: task.end, running: task.running })),
        vr: { punches: item.punches.map((punch) => punch.at.slice(11, 19)) } })) } })
    }
    if (path === '/api/v1/organization/time-control/limits-panel' && method === 'GET') {
      if (!options.panelReady)
        return route.fulfill({ status: 404, json: { code: 'route_not_found' } })
      const panel = await createPanelFixture().load(
        url.searchParams.get('type') === 'pj' ? 'pj' : 'clt',
        { from: url.searchParams.get('from') || '', to: url.searchParams.get('to') || '' },
      )
      return route.fulfill({ json: { from: panel.from, to: panel.to,
        type: url.searchParams.get('type'), limiteIndice: panel.indexPercent,
        quantidadeColaboradores: panel.peopleCount, acimaSaldo: panel.aboveBalanceCount,
        acimaDivergencia: panel.aboveDivergenceCount, atualizadoEm: panel.updatedAt,
        people: panel.people.map((item) => ({ id: item.id, name: item.name,
          mondaySeconds: item.mondaySeconds,
          vrSeconds: item.type === 'clt' ? item.baseSeconds : null,
          metaSeconds: item.type === 'pj' ? item.baseSeconds : null,
          deltaSeconds: item.differenceSeconds, saldoPercentual: item.balancePercent,
          divergenciaPercentual: item.divergencePercent, acimaSaldo: item.aboveBalance,
          acimaDivergencia: item.aboveDivergence, diasForaDoLimite: item.outsideDays,
          semanasForaDoLimite: item.outsideWeeks, diasMortos: item.deadDays,
          diasContados: item.countedDays, folgas: item.daysOff, semPonto: item.missingPunchDays,
          parciais: item.partialDays, naoAjustadas: item.unadjusted ?? 0 })) } })
    }
    throw new Error(`Unexpected API call: ${method} ${path}`)
  })
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  await page.getByLabel('E-mail corporativo', { exact: true }).fill(admin.email)
  await page.getByLabel('Senha', { exact: true }).fill('Test-only-password')
  await page.getByRole('button', { name: 'Entrar na minha conta' }).click()
  return calls
}

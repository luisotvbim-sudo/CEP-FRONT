import { expect, test, type Page } from '@playwright/test'
import type { components } from '../../src/auth/api-schema'
import { fixture } from './admin-fixture'
import { numericCell, readWorkbook } from './xlsx'

type S = components['schemas']
const from = '2026-12-05',
  to = '2026-12-11'
function percentage(overrides: Partial<S['HoursPercentage']> = {}): S['HoursPercentage'] {
  return {
    baseSeconds: 100000,
    balancePercent: 7.0001,
    divergencePercent: 7.0001,
    comparableMondaySeconds: 107000.1,
    comparableVrSeconds: 100000,
    deltaSeconds: 7000.1,
    absoluteDivergenceSeconds: 7000.1,
    comparableDays: 2,
    excludedDays: 1,
    incompleteDays: 0,
    inProgressDays: 1,
    noActivityDays: 0,
    unobservedDays: 0,
    zeroBaseDays: 1,
    inactiveProfileDays: 0,
    status: 'complete',
    reasons: ['zero_base', 'in_progress'],
    notificationBlockReasons: [],
    aboveBalanceLimit: true,
    aboveDivergenceLimit: true,
    isNotificationEligible: true,
    ...overrides,
  }
}
function person(name: string, p = percentage()): S['HoursPanelPerson'] {
  const totals: S['HoursTotals'] = {
    mondaySeconds: p.comparableMondaySeconds,
    vrSeconds: p.comparableVrSeconds,
    comparableMondaySeconds: p.comparableMondaySeconds,
    comparableVrSeconds: p.comparableVrSeconds,
    deltaSeconds: p.deltaSeconds,
    absoluteDivergenceSeconds: p.absoluteDivergenceSeconds,
    personDays: 3,
    mondayDays: 2,
    vrDays: 2,
    comparableDays: p.comparableDays,
    aboveToleranceDays: 1,
  }
  return {
    id: name,
    name,
    totals,
    percentage: p,
    days: [
      {
        day: '2026-12-09',
        totals: {
          ...totals,
          mondaySeconds: 7000.1,
          vrSeconds: 0,
          comparableMondaySeconds: 7000.1,
          comparableVrSeconds: 0,
          deltaSeconds: 7000.1,
          absoluteDivergenceSeconds: 7000.1,
          personDays: 1,
          mondayDays: 1,
          vrDays: 1,
          comparableDays: 1,
        },
        percentage: percentage({
          comparableMondaySeconds: 7000.1,
          comparableVrSeconds: 0,
          baseSeconds: 0,
          deltaSeconds: 7000.1,
          absoluteDivergenceSeconds: 7000.1,
          balancePercent: null,
          divergencePercent: null,
          status: 'zero_base',
          reasons: ['zero_base'],
          comparableDays: 1,
          isNotificationEligible: false,
          aboveBalanceLimit: false,
          aboveDivergenceLimit: false,
        }),
      },
      {
        day: '2026-12-10',
        totals: {
          ...totals,
          mondaySeconds: 100000,
          vrSeconds: 100000,
          comparableMondaySeconds: 100000,
          comparableVrSeconds: 100000,
          deltaSeconds: 0,
          absoluteDivergenceSeconds: 0,
          personDays: 1,
          mondayDays: 1,
          vrDays: 1,
          comparableDays: 1,
        },
        percentage: percentage({
          comparableMondaySeconds: 100000,
          comparableVrSeconds: 100000,
          baseSeconds: 100000,
          deltaSeconds: 0,
          absoluteDivergenceSeconds: 0,
          balancePercent: 0,
          divergencePercent: 0,
          comparableDays: 1,
          aboveBalanceLimit: false,
          aboveDivergenceLimit: false,
        }),
      },
    ],
  }
}
async function open(page: Page, people: S['HoursPanelPerson'][]) {
  await page.clock.setFixedTime(new Date('2026-12-11T15:00:00Z'))
  await fixture(page, { now: Date.parse('2026-12-11T15:00:00Z') })
  const requests: string[] = []
  await page.route('**/hours-panel**', async (route) => {
    if (route.request().method() === 'GET')
      return route.fulfill({
        json: {
          from,
          to,
          generatedAt: '2026-12-11T15:00:00Z',
          closedThrough: '2026-12-10',
          limitPercent: 7,
          periods: [],
          people,
        },
      })
    requests.push(new URL(route.request().url()).pathname)
    return route.fulfill({
      json: {
        recipients: [],
        excludedCount: people.length,
        exclusions: people.map((p) => ({
          personId: p.id,
          name: p.name,
          reasons: ['inactive_profile', 'odd_punches', 'incomplete_activity'],
        })),
      },
    })
  })
  await page
    .getByRole('navigation', { name: 'Navegação administrativa' })
    .getByRole('button', { name: 'Horas', exact: true })
    .click()
  await page.getByRole('button', { name: 'Painel 7%', exact: true }).click()
  await expect(page.getByRole('row')).toHaveCount(people.length + 1)
  return requests
}

test('independent: API flags survive display rounding and zero-VR day contributes to period', async ({
  page,
}) => {
  const value = person('Precisao')
  const veto = person(
    'VetoAPI',
    percentage({
      balancePercent: 90,
      divergencePercent: 90,
      aboveBalanceLimit: false,
      aboveDivergenceLimit: false,
    }),
  )
  await open(page, [value, veto])
  await page.getByLabel('Mostrar somente acima de 7%').check()
  await expect(page.getByRole('row')).toHaveCount(2)
  const row = page.getByRole('row').nth(1)
  await expect(row).toContainText('Precisao')
  await expect(row.getByRole('cell').nth(1)).toHaveText('29:43:20')
  const wait = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Exportar Excel do painel' }).click()
  const files = await readWorkbook(await wait)
  const xml = files.get('xl/worksheets/sheet1.xml')!
  expect(numericCell(xml, 'B2')).toBeCloseTo(107000.1 / 3600, 10)
  expect(numericCell(xml, 'C2')).toBeCloseTo(100000 / 3600, 10)
  expect(numericCell(xml, 'D2')).toBeCloseTo(7000.1 / 3600, 10)
  expect(numericCell(xml, 'F2')).toBe(7.0001)
  expect(numericCell(xml, 'G2')).toBe(7.0001)
  expect([...files.values()].join(' ')).toContain(from)
  expect([...files.values()].join(' ')).toContain(to)
  const daily = files.get('xl/worksheets/sheet2.xml')!
  expect(numericCell(daily, 'G2')).toBe(0)
  expect(numericCell(daily, 'H2')).toBeCloseTo(7000.1 / 3600, 10)
  await page.getByLabel('Dia específico').fill('2026-12-09')
  await expect(page.getByRole('row')).toHaveCount(1)
  await page.getByLabel('Mostrar somente acima de 7%').uncheck()
  await expect(page.getByRole('row').nth(1)).toContainText('Sem base VR')
})

test('independent: null percentages and hours export blank, and sort last in both directions', async ({
  page,
}) => {
  const unknown = person(
    'Ausente',
    percentage({
      comparableMondaySeconds: null,
      comparableVrSeconds: null,
      baseSeconds: null,
      deltaSeconds: null,
      absoluteDivergenceSeconds: null,
      balancePercent: null,
      divergencePercent: null,
      comparableDays: 0,
      incompleteDays: 1,
      status: 'no_comparison',
      reasons: ['unobserved'],
      aboveBalanceLimit: false,
      aboveDivergenceLimit: false,
      isNotificationEligible: false,
    }),
  )
  await open(page, [unknown, person('Conhecido')])
  for (const title of [/^Monday comparável/, /^VR Mais comparável/, /^Percentual acumulado/]) {
    await page.getByRole('button', { name: title }).click()
    await expect(page.getByRole('row').last()).toContainText('Ausente')
    await page.getByRole('button', { name: title }).click()
    await expect(page.getByRole('row').last()).toContainText('Ausente')
  }
  const wait = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Exportar Excel do painel' }).click()
  const files = await readWorkbook(await wait)
  const xml = files.get('xl/worksheets/sheet1.xml')!
  for (const column of ['B', 'C', 'D', 'E', 'F', 'G', 'L', 'M'])
    expect(numericCell(xml, column + '3')).toBeNull()
})

test('independent: visible partial percentage does not enable sending an ineligible preview', async ({
  page,
}) => {
  const requests = await open(page, [
    person(
      'Bloqueado',
      percentage({
        status: 'partial',
        isNotificationEligible: false,
        incompleteDays: 1,
        notificationBlockReasons: ['inactive_profile', 'odd_punches', 'incomplete_activity'],
      }),
    ),
  ])
  await page.getByRole('button', { name: 'Conferir destinatários acima de 7%' }).click()
  const preview = page.getByRole('region', { name: 'Prévia do envio' })
  await expect(preview).toContainText('0 destinatários')
  await preview.getByText('Motivos das exclusões').click()
  await expect(preview).toContainText('Perfil inativo')
  await expect(preview).toContainText('Batidas incompletas')
  await expect(preview).toContainText('Atividade com comparação incompleta')
  await expect(
    page.getByRole('button', { name: 'Confirmar envio das notificações' }),
  ).toBeDisabled()
  expect(requests.filter((path) => path.endsWith('/send'))).toHaveLength(0)
})

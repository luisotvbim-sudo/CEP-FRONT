import { expect, test, type Page } from '@playwright/test'
import type { components } from '../../src/auth/api-schema'
import { fixture } from './admin-fixture'

type Schema = components['schemas']
type Request = Schema['HoursPanelNoticeRequest']
const from = '2026-12-05',
  to = '2026-12-11',
  day = '2026-12-10'
const totals = (delta: number | null, days = 2): Schema['HoursTotals'] => ({
  mondaySeconds: delta === null ? null : 28800 * days + delta,
  vrSeconds: 28800 * days,
  deltaSeconds: delta,
  absoluteDivergenceSeconds: delta === null ? null : Math.abs(delta),
  personDays: days,
  mondayDays: delta === null ? 0 : days,
  vrDays: days,
  comparableDays: delta === null ? 0 : days,
  aboveToleranceDays: delta ? days : 0,
})
const scenarios: [string, number | null, number | null][] = [
  ['Ana', 0, 10],
  ['Bruno', -10, 10],
  ['Carla', 7, 7],
  ['Dora', null, null],
]
const people: Schema['HoursPanelPerson'][] = scenarios.map(
  ([name, balance, divergence], index) => ({
    id: `30000000-0000-0000-0000-00000000000${index + 1}`,
    name: String(name),
    totals: {
      ...totals(balance === null ? null : Number(balance) * 576),
      absoluteDivergenceSeconds: divergence === null ? null : Number(divergence) * 576,
    },
    percentage: {
      baseSeconds: balance === null ? null : 57600,
      balancePercent: balance as number | null,
      divergencePercent: divergence as number | null,
      excludedDays: 5,
      incompleteDays: balance === null ? 1 : 0,
    },
    days: [
      {
        day,
        totals: totals(balance === null ? null : index === 0 ? -2880 : Number(balance) * 288, 1),
        percentage: {
          baseSeconds: balance === null ? null : 28800,
          balancePercent: balance === null ? null : index === 0 ? -10 : Number(balance),
          divergencePercent: divergence as number | null,
          excludedDays: 0,
          incompleteDays: balance === null ? 1 : 0,
        },
      },
    ],
  }),
)

async function open(page: Page, failSend = false) {
  await page.clock.setFixedTime(new Date('2026-12-11T15:00:00Z'))
  await fixture(page, { now: Date.parse('2026-12-11T15:00:00Z') })
  const requests: { path: string; body: Request }[] = []
  await page.route('**/hours-panel**', async (route) => {
    const path = new URL(route.request().url()).pathname
    if (route.request().method() === 'GET')
      return route.fulfill({
        json: {
          from,
          to,
          generatedAt: '2026-12-11T15:00:00Z',
          limitPercent: 7,
          people,
          periods: [
            { period: 'daily', from: to, to },
            { period: 'weekly', from: '2026-12-07', to },
            { period: 'sprint', from: '2026-12-01', to },
          ],
        },
      })
    const body = route.request().postDataJSON() as Request
    requests.push({ path, body })
    if (path.endsWith('/preview'))
      return route.fulfill({
        json: {
          recipients: people
            .filter((p) => {
              const values = body.day ? p.days[0].percentage : p.percentage
              return (
                Math.abs(
                  (body.criterion === 'balance'
                    ? values.balancePercent
                    : values.divergencePercent) ?? 0,
                ) > 7
              )
            })
            .map((p) => ({ personId: p.id, name: p.name, message: 'Confira seus registros.' })),
          excludedCount: 2,
        },
      })
    if (failSend) {
      failSend = false
      return route.abort('failed')
    }
    return route.fulfill({ json: { id: 'dispatch-test', recipientCount: 2 } })
  })
  await page
    .getByRole('navigation', { name: 'Navegação administrativa' })
    .getByRole('button', { name: 'Horas', exact: true })
    .click()
  await page.getByRole('button', { name: 'Painel 7%', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Painel de horas · 7%' })).toBeVisible()
  await expect(page.getByRole('row')).toHaveCount(5)
  return requests
}

test('every column sorts both ways and unknown values stay last', async ({ page }) => {
  await open(page)
  for (const header of await page.getByRole('columnheader').all()) {
    const button = header.getByRole('button')
    const nullable = [
      'Monday',
      'Diferença de horas',
      'Divergência absoluta',
      'Percentual acumulado',
      'Percentual de divergência',
    ].includes((await button.innerText()).replace(/ [↑↓]$/, ''))
    await button.click()
    const first = await header.getAttribute('aria-sort')
    if (nullable) await expect(page.getByRole('row').last()).toContainText('Dora')
    await button.click()
    expect(await header.getAttribute('aria-sort')).not.toBe(first)
    if (nullable) await expect(page.getByRole('row').last()).toContainText('Dora')
  }
  await page
    .getByRole('table')
    .getByRole('button', { name: /^Pessoa/ })
    .click()
  await expect(page.getByRole('row').nth(1)).toContainText('Ana')
  await page
    .getByRole('table')
    .getByRole('button', { name: /^Pessoa/ })
    .click()
  await expect(page.getByRole('row').nth(1)).toContainText('Dora')
  await page.getByRole('button', { name: /^Percentual acumulado/ }).click()
  await expect(page.getByRole('row').last()).toContainText('Dora')
  await page.getByRole('button', { name: /^Percentual acumulado/ }).click()
  await expect(page.getByRole('row').last()).toContainText('Dora')
})

test('7% is strict and the selected day drives columns, filter and notification', async ({
  page,
}) => {
  const requests = await open(page)
  await page.getByLabel('Mostrar somente acima de 7%').check()
  await expect(page.getByRole('row')).toHaveCount(3)
  await page.getByLabel('Critério', { exact: true }).selectOption('balance')
  await expect(page.getByRole('row')).toHaveCount(2)
  await expect(page.getByRole('row').nth(1)).toContainText('Bruno')
  await page.getByLabel('Dia específico').fill(day)
  await expect(page.getByRole('row')).toHaveCount(3)
  await expect(page.getByRole('row').filter({ hasText: 'Ana' })).toContainText('−00:48')
  await page.getByRole('button', { name: 'Conferir destinatários acima de 7%' }).click()
  const preview = page.getByRole('region', { name: 'Prévia do envio' })
  await expect(preview).toContainText('2 destinatários')
  await expect(preview).toContainText('Percentual acumulado · 10/12/2026')
  await page.getByRole('button', { name: 'Confirmar envio das notificações' }).click()
  await expect(
    page.getByRole('status').filter({ hasText: 'notificações registradas' }),
  ).toBeVisible()
  expect(requests.at(-1)?.body).toMatchObject({ from, to, day, criterion: 'balance' })
})

test('custom period invalidates preview and presets use server dates', async ({ page }) => {
  const requests = await open(page)
  await page.getByRole('button', { name: 'Conferir destinatários acima de 7%' }).click()
  await expect(page.getByRole('region', { name: 'Prévia do envio' })).toBeVisible()
  await page.getByLabel('Atalho de período').selectOption('sprint')
  await expect(page.getByLabel('De', { exact: true })).toHaveValue('2026-12-01')
  await expect(
    page.getByRole('button', { name: 'Conferir destinatários acima de 7%' }),
  ).toBeDisabled()
  await expect(page.getByRole('region', { name: 'Prévia do envio' })).toHaveCount(0)
  await page.getByLabel('De', { exact: true }).fill('2026-11-01')
  await page.getByLabel('Até', { exact: true }).fill('2026-12-10')
  await page.getByRole('button', { name: 'Consultar período' }).click()
  await page.getByRole('button', { name: 'Conferir destinatários acima de 7%' }).click()
  await expect(page.getByRole('region', { name: 'Prévia do envio' })).toBeVisible()
  expect(requests.at(-1)?.body).toMatchObject({ from: '2026-11-01', to: day, day: null })
  await page.getByLabel('Critério', { exact: true }).selectOption('balance')
  await expect(page.getByRole('region', { name: 'Prévia do envio' })).toHaveCount(0)
})

test('uncertain send retains its idempotency key for a deliberate retry', async ({ page }) => {
  const requests = await open(page, true)
  await page.getByRole('button', { name: 'Conferir destinatários acima de 7%' }).click()
  const send = page.getByRole('button', { name: 'Confirmar envio das notificações' })
  await send.click()
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(send).toBeEnabled()
  await send.click()
  await expect(
    page.getByRole('status').filter({ hasText: 'notificações registradas' }),
  ).toBeVisible()
  const sends = requests.filter((r) => r.path.endsWith('/send'))
  expect(sends).toHaveLength(2)
  expect(sends[0].body.requestId).toBe(sends[1].body.requestId)
})

test('an out-of-period day hides totals and disables sending', async ({ page }) => {
  await open(page)
  await page.getByLabel('Dia específico').fill('2026-12-04')
  await expect(page.getByRole('alert')).toContainText('dentro do período')
  await expect(page.getByRole('row')).toHaveCount(1)
  await expect(
    page.getByRole('button', { name: 'Conferir destinatários acima de 7%' }),
  ).toBeDisabled()
})

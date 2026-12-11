import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { fixture, ids, mockHours } from './admin-fixture'
import { numericCell, readWorkbook } from './xlsx'

test('leader exports the team summary for the applied dates', async ({ page }) => {
  const calls = await fixture(page, { role: 'user', leader: true })
  await page.getByRole('button', { name: 'Meus times' }).click()
  await expect(page.getByRole('heading', { name: 'Resumo do time' })).toBeVisible()
  await expect(
    page
      .getByRole('figure', { name: 'Totais recebidos por fonte' })
      .getByText('08:00 h', { exact: true }),
  ).toHaveCount(2)
  const exportButton = page.getByRole('button', { name: 'Exportar Excel' })
  await expect(exportButton).toBeEnabled()
  await expect(page.getByRole('heading', { name: 'Toda a organização' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Pessoa teste horas', exact: true }).click()
  await expect(page.getByRole('button', { name: '20/09/2026', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '19/09/2026', exact: true })).toHaveCount(0)
  await page.getByLabel('De', { exact: true }).fill('2026-09-20')
  await page.getByLabel('Até', { exact: true }).fill('2026-09-21')
  await expect(exportButton).toBeDisabled()
  await page.getByRole('button', { name: 'Consultar período' }).click()
  await expect(exportButton).toBeEnabled()
  const summaryCalls = () => calls.filter(({ path }) => path.includes('/hours-summary'))
  const consulted = summaryCalls().length
  expect(summaryCalls().at(-1)?.path).toContain('from=2026-09-20&to=2026-09-21')
  const download = page.waitForEvent('download')
  await exportButton.click()
  const workbook = await download
  expect(workbook.suggestedFilename()).toBe('cep-horas-time-2026-09-20-a-2026-09-21.xlsx')
  expect((await readFile((await workbook.path())!)).subarray(0, 4)).toEqual(
    Buffer.from([0x50, 0x4b, 3, 4]),
  )
  expect(summaryCalls()).toHaveLength(consulted)
  expect(
    summaryCalls().every(({ path }) => path.includes(`/teams/${ids.team}/hours-summary`)),
  ).toBe(true)
})

test('summary drills into the team membership period and exports the loaded report', async ({
  page,
}) => {
  const calls = await fixture(page)
  await page
    .getByRole('navigation', { name: 'Navegação administrativa' })
    .getByRole('button', { name: 'Horas', exact: true })
    .click()
  await expect(page.getByRole('heading', { name: 'Toda a organização' })).toBeVisible()
  await expect(page.getByText('16:00', { exact: true })).toHaveCount(2)
  const sourceChart = page.getByRole('figure', { name: 'Totais recebidos por fonte' })
  const coverageChart = page.getByRole('figure', { name: 'Cobertura da comparação' })
  await expect(sourceChart.getByText('16:00 h', { exact: true })).toHaveCount(2)
  await expect(coverageChart).toContainText('Comparáveis: 2')
  const groups = page.getByRole('group', { name: 'Agrupar resumo por' })
  await groups.getByRole('button', { name: 'Times' }).click()
  await page.getByRole('button', { name: 'Time teste horas', exact: true }).click()
  await expect(sourceChart.getByText('08:00 h', { exact: true })).toHaveCount(2)
  await expect(coverageChart).toContainText('Comparáveis: 1')
  await page.getByRole('button', { name: 'Pessoa teste horas', exact: true }).click()
  await expect(page.getByRole('button', { name: '20/09/2026', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '19/09/2026', exact: true })).toHaveCount(0)
  await groups.getByRole('button', { name: 'Pessoas' }).click()
  await page.getByRole('button', { name: 'Pessoa teste horas', exact: true }).click()
  await expect(page.getByRole('button', { name: '19/09/2026', exact: true })).toBeVisible()
  const reportRequests = calls.filter((call) => call.path.includes('/hours-summary')).length
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Exportar Excel', exact: true }).click()
  const workbook = await download
  expect(workbook.suggestedFilename()).toBe(`cep-horas-${mockHours.from}-a-${mockHours.to}.xlsx`)
  expect((await readFile((await workbook.path())!)).subarray(0, 4)).toEqual(
    Buffer.from([0x50, 0x4b, 3, 4]),
  )
  expect(calls.filter((call) => call.path.includes('/hours-summary'))).toHaveLength(reportRequests)
})

test('known VR outside the common dates is separate in organization, person, team and Excel', async ({
  page,
}) => {
  await fixture(page)
  const totals = {
    mondaySeconds: 10200,
    vrSeconds: 101700,
    comparableMondaySeconds: 10200,
    comparableVrSeconds: 32520,
    deltaSeconds: -22320,
    absoluteDivergenceSeconds: 22320,
    personDays: 3,
    mondayDays: 1,
    vrDays: 3,
    comparableDays: 1,
    aboveToleranceDays: 1,
  }
  const report = {
    ...mockHours,
    from: '2026-12-07',
    to: '2026-12-10',
    organization: totals,
    people: [
      {
        ...mockHours.people[0],
        totals,
        days: [
          {
            day: '2026-12-07',
            mondaySeconds: null,
            vrSeconds: 35520,
            deltaSeconds: null,
            partial: false,
            issues: ['incomplete'],
          },
          {
            day: '2026-12-09',
            mondaySeconds: 10200,
            vrSeconds: 32520,
            deltaSeconds: -22320,
            partial: false,
            issues: ['above_tolerance'],
          },
          {
            day: '2026-12-10',
            mondaySeconds: null,
            vrSeconds: 33660,
            deltaSeconds: null,
            partial: false,
            issues: ['incomplete'],
          },
        ],
      },
    ],
    teams: [
      {
        ...mockHours.teams[0],
        totals,
        members: [
          { personId: ids.person, totals, days: ['2026-12-07', '2026-12-09', '2026-12-10'] },
        ],
      },
    ],
  }
  await page.route('**/hours-summary**', (route) => route.fulfill({ json: report }))
  await page
    .getByRole('navigation', { name: 'Navegação administrativa' })
    .getByRole('button', { name: 'Horas', exact: true })
    .click()
  const metrics = page.getByRole('definition')
  await expect(metrics).toContainText(['02:50', '09:02', '−06:12', '06:12'])
  await expect(page.getByRole('figure', { name: 'Totais recebidos por fonte' })).toContainText(
    '28:15 h',
  )
  const groups = page.getByRole('group', { name: 'Agrupar resumo por' })
  await groups.getByRole('button', { name: 'Pessoas' }).click()
  await expect(page.getByRole('row').filter({ hasText: 'Pessoa teste horas' })).toContainText(
    '09:02',
  )
  await page.getByRole('button', { name: 'Pessoa teste horas', exact: true }).click()
  await expect(metrics).toContainText(['02:50', '09:02', '−06:12', '06:12'])
  await groups.getByRole('button', { name: 'Times' }).click()
  await page.getByRole('button', { name: 'Time teste horas', exact: true }).click()
  await expect(metrics).toContainText(['02:50', '09:02', '−06:12', '06:12'])
  const downloaded = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Exportar Excel', exact: true }).click()
  const files = await readWorkbook(await downloaded)
  for (const sheet of ['sheet1.xml', 'sheet2.xml', 'sheet3.xml']) {
    const xml = files.get('xl/worksheets/' + sheet)!
    expect(numericCell(xml, 'B2')).toBeCloseTo(2 + 50 / 60)
    expect(numericCell(xml, 'C2')).toBeCloseTo(9 + 2 / 60)
    expect(numericCell(xml, 'D2')).toBeCloseTo(-6.2)
    expect(numericCell(xml, 'G2')).toBe(28.25)
  }
  const daily = files.get('xl/worksheets/sheet5.xml')!
  expect(numericCell(daily, 'D2')).toBeNull()
  expect(numericCell(daily, 'E2')).toBeNull()
  expect(numericCell(daily, 'H2')).toBeCloseTo(9 + 52 / 60)
  expect([...files.values()].join(' ')).toContain('2026-12-07')
})

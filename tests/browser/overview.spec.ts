import { expect, test } from '@playwright/test'
import { fixture, ids } from './admin-fixture'
import { personalOverview } from '../fixtures/overview'

test('CLT vê hoje, diferença e uma única área pessoal', async ({ page }) => {
  const calls = await fixture(page, { role: 'user', overviewStatus: 'difference' })
  await expect(page.getByRole('heading', { name: 'Minhas horas' })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Navegação do colaborador' }).getByRole('button')).toHaveCount(1)
  await expect(page.getByRole('region', { name: 'Hoje' })).toContainText('Monday')
  await expect(page.getByRole('region', { name: 'Hoje' })).toContainText('Ponto até agora')
  await expect(page.getByText('Você está 0h33 abaixo do ponto até agora.')).toBeVisible()
  await expect(page.getByRole('region', { name: 'Período' })).toContainText('Saldo %')
  expect(calls.some((call) => call.path.includes('overview?period=daily'))).toBe(true)
  expect(calls.some((call) => call.path.includes('overview?period=weekly'))).toBe(true)
  if (test.info().project.name === 'desktop') await page.screenshot({ path: 'test-results/minhas-horas-desktop.png', fullPage: true })
})

test('cadastro ausente orienta falar com o ADM', async ({ page }) => {
  await fixture(page, { role: 'user', empty: true })
  await expect(page.getByRole('heading', { name: 'Seu cadastro precisa de ajuda' })).toBeVisible()
  await expect(page.getByText('Fale com o ADM para conferir seu acesso às horas.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Atualizar agora' })).toBeDisabled()
})

test('PJ vê progresso diário e semanal', async ({ page }) => {
  await fixture(page, { role: 'user', employmentType: 'pj', overviewData: (period) => {
    const value = personalOverview('regular', period)
    value.analysis!.employmentType = 'pj'
    value.analysis!.mondaySeconds = 18000
    value.analysis!.baseSeconds = period === 'weekly' ? 144000 : 28800
    value.analysis!.days![0].mondaySeconds = 18000
    value.analysis!.days![0].baseSeconds = 28800
    if (period === 'weekly') value.analysis!.days!.push({ day: '2026-09-22', mondaySeconds: 0, vrSeconds: null, baseSeconds: 28800, deltaSeconds: -28800, partial: false, status: 'dia_morto', issues: ['above_tolerance'] })
    return value
  } })
  await expect(page.getByRole('progressbar', { name: 'Progresso do dia' })).toBeVisible()
  await expect(page.getByRole('progressbar', { name: 'Progresso da semana' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Hoje' })).toContainText('5h00 de 8h00')
  await expect(page.getByRole('region', { name: 'Hoje' })).toContainText('5h00 de 40h00')
  await expect(page.getByText('22/09: faltam 8h00 no Monday')).toBeVisible()
})

test('atualizar agora respeita sucesso e limite 429', async ({ page }) => {
  const calls = await fixture(page, { role: 'user' })
  await page.getByRole('button', { name: 'Atualizar agora' }).click()
  await expect.poll(() => calls.filter((call) => call.path === '/api/v1/me/time-control/refresh').length).toBe(1)
  await page.route('**/api/v1/me/time-control/refresh', (route) => route.fulfill({ status: 429, headers: { 'Retry-After': '90' }, json: {} }))
  await page.getByRole('button', { name: 'Atualizar agora' }).click()
  await expect(page.getByRole('alert')).toContainText('limite de atualizações')
  await expect(page.getByRole('button', { name: 'Atualizar agora' })).toBeDisabled()
  await expect(page.getByText(/Tente novamente em/)).toBeVisible()
})

test('consulta semana, mês e datas com tarefas, batidas e feriado', async ({ page }) => {
  const calls = await fixture(page, { role: 'user' })
  await expect(page.getByRole('region', { name: 'Hoje' })).toContainText('Projeto executivo')
  await expect(page.getByRole('region', { name: 'Hoje' })).toContainText('Ponto informado')
  await page.getByRole('button', { name: 'Quinzena', exact: true }).click()
  await expect(page.getByText('Imaculada Conceição')).toBeVisible()
  await page.getByRole('button', { name: 'Mês', exact: true }).click()
  await page.locator('.my-hours-day-button').first().click()
  await expect(page.locator('.my-hours-days')).toContainText('Projeto executivo')
  await page.getByRole('button', { name: 'Semana passada', exact: true }).click()
  await expect.poll(() => calls.filter((call) => call.path.includes('/me/time-control/days?')).length).toBeGreaterThan(2)
  await page.getByRole('button', { name: 'Escolher datas' }).click()
  await page.getByLabel('Início').fill('2026-12-01')
  await page.getByLabel('Fim').fill('2026-12-10')
  await expect(page.locator('.my-hours-days')).toContainText('10/12')
})

test('sino marca todas e abre o dia do aviso', async ({ page }) => {
  await fixture(page, { role: 'user' })
  let read = false
  await page.route('**/api/v1/me/notifications**', (route) => {
    if (route.request().method() === 'POST') { read = true; return route.fulfill({ status: 204 }) }
    return route.fulfill({ json: { items: read ? [] : [{ id: ids.batch, message: 'Faltam 1h20 no Monday em 21/09', createdAt: '2026-09-21T15:00:00Z', readAt: null, affectedDates: ['2026-09-21'], analysis: { from: '2026-09-21', to: '2026-09-21', days: [] } }], total: read ? 0 : 1, page: 1, pageSize: 20 } })
  })
  await page.getByRole('button', { name: 'Minhas notificações', exact: true }).click()
  const panel = page.getByRole('region', { name: 'Minhas notificações' })
  await expect(panel.getByRole('button', { name: 'Ver dia 21/09' })).toBeVisible()
  await panel.getByRole('button', { name: 'Marcar todas como lidas' }).click()
  await expect(page.getByRole('status').filter({ hasText: '0 notificações não lidas' })).toHaveCount(1)
})

test('clicar no aviso abre o dia', async ({ page }) => {
  await fixture(page, { role: 'user' })
  await page.route('**/api/v1/me/notifications**', (route) => route.request().method() === 'POST'
    ? route.fulfill({ status: 204 })
    : route.fulfill({ json: { items: [{ id: ids.batch, message: 'Faltam 1h20 no Monday em 21/09', createdAt: '2026-09-21T15:00:00Z', readAt: null, affectedDates: ['2026-09-21'], analysis: { from: '2026-09-21', to: '2026-09-21', days: [] } }], total: 1, page: 1, pageSize: 20 } }))
  await page.getByRole('button', { name: 'Minhas notificações', exact: true }).click()
  await page.getByRole('button', { name: 'Ver dia 21/09' }).click()
  await expect(page.locator('.my-hours-day-button')).toHaveAttribute('aria-expanded', 'true')
})

test('CLT informa horário e PJ não vê justificativa', async ({ page }) => {
  const calls = await fixture(page, { role: 'user' })
  await expect(page.getByRole('heading', { name: 'Incluir ponto' })).toBeVisible()
  await page.getByLabel('Horário (HH:mm)').fill('08:05')
  await page.getByRole('button', { name: 'Informar horário esquecido' }).click()
  await expect.poll(() => calls.find((call) => call.path === '/api/v1/me/time-control/punch-justifications' && call.method === 'POST')?.body).toMatchObject({ time: '08:05' })
})

test('PJ não recebe formulário de ponto', async ({ page }) => {
  await fixture(page, { role: 'user', employmentType: 'pj' })
  await expect(page.getByRole('heading', { name: 'Incluir ponto' })).toHaveCount(0)
})

test('Hoje explica o tempo da tarefa em andamento', async ({ page }) => {
  await fixture(page, { role: 'user', employmentType: 'pj' })
  await page.route('**/me/time-control/days?*', (route) => {
    const url = new URL(route.request().url())
    const day = url.searchParams.get('to')!
    return route.fulfill({ json: { type: 'pj', week: { mondaySeconds: 18000, metaSeconds: 144000, includesToday: true }, days: [{
      day, status: 'running_timer', partial: true, mondaySeconds: 18000, metaSeconds: 28800,
      mondayTasks: [
        { title: 'Tarefa encerrada', durationSeconds: 16980, running: false },
        { title: 'Tarefa atual', durationSeconds: 1020, startedAt: '2026-12-10T11:00:00Z', running: true },
      ],
    }] } })
  })
  await page.getByRole('button', { name: 'Atualizar agora' }).click()
  await expect(page.getByRole('region', { name: 'Hoje' })).toContainText('Inclui 0h17 em andamento.')
  await expect(page.getByText(/Tarefa atual · 0h17/)).toContainText('em andamento')
})

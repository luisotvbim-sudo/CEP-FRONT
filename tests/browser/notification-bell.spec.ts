import { expect, test } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { fixture, ids } from './admin-fixture'

test('sino mostra contagem, fecha com Escape e mantém foco', async ({ page }) => {
  await fixture(page, { role: 'user' })
  await page.route('**/api/v1/me/notifications**', (route) => route.fulfill({ json: {
    items: [{ id: ids.batch, message: 'Ajuste o Monday em 21/09', createdAt: '2026-09-21T15:00:00Z', readAt: null, affectedDates: ['2026-09-21'], analysis: { from: '2026-09-21', to: '2026-09-21', days: [] } }],
    total: 1, page: 1, pageSize: 20,
  } }))
  const bell = page.getByRole('button', { name: 'Minhas notificações', exact: true })
  await bell.click()
  const panel = page.getByRole('region', { name: 'Minhas notificações' })
  await expect(panel).toBeFocused()
  await expect(panel.getByText('Ajuste o Monday em 21/09')).toBeVisible()
  await expect(page.locator('.notification-badge')).toHaveText('1')
  expect((await new AxeBuilder({ page }).include('.notification-dropdown').analyze()).violations).toEqual([])
  await page.keyboard.press('Escape')
  await expect(bell).toBeFocused()
  await expect(panel).toHaveCount(0)
})

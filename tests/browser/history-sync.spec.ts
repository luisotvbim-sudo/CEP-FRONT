import { expect, test } from '@playwright/test'
import { fixture } from './admin-fixture'

test('colaborador usa somente a atualização pessoal', async ({ page }) => {
  const calls = await fixture(page, { role: 'user' })
  await expect(page.getByRole('navigation', { name: 'Navegação do colaborador' })).toHaveText('Minhas horas')
  await expect(page.getByRole('button', { name: 'Atualizar Monday e VR (20 dias)' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Atualizar agora' }).click()
  await expect.poll(() => calls.filter((item) => item.path === '/api/v1/me/time-control/refresh').length).toBe(1)
  expect(calls.some((item) => item.path.includes('/organization/time-control/synchronizations'))).toBe(false)
})

import { expect, test } from '@playwright/test'
import { fixture } from './admin-fixture'

test('conta técnica recebe apenas orientação e saída', async ({ page }) => {
  const calls = await fixture(page, { role: 'systemAdmin' })
  await expect(page.getByText('Esta conta é técnica. Entre com uma conta de ADM da Conceito.')).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Navegação administrativa' })).toHaveCount(0)
  expect(calls.some((call) => call.path.startsWith('/api/v1/admin/'))).toBe(false)
  await expect(page.getByRole('button')).toHaveCount(1)
  await expect(page.getByRole('link')).toHaveCount(0)
  await page.getByRole('button', { name: 'Sair da conta' }).click()
  await expect(page.getByRole('heading', { name: 'Bom ter você aqui.' })).toBeVisible()
})

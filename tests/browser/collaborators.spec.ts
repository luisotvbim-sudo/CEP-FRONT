import { expect, test } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { fixture, ids, person } from './admin-fixture'

async function openCollaborators(page: import('@playwright/test').Page) {
  await page.getByRole('navigation', { name: 'Navegação administrativa' })
    .getByRole('button', { name: 'Colaboradores' }).click()
  await expect(page.getByRole('heading', { name: 'Colaboradores' })).toBeVisible()
}

test('ADM menu has five items and no removed controls', async ({ page }) => {
  await fixture(page)
  const nav = page.getByRole('navigation', { name: 'Navegação administrativa' })
  await expect(nav.getByRole('button')).toHaveText(['Painel', 'Colaboradores', 'Relatórios', 'Avisos', 'Configurações'])
  for (const [label, region] of [['Painel', 'Painel de limites'], ['Relatórios', 'Relatório da diferença de horas']]) {
    await nav.getByRole('button', { name: label }).click()
    await expect(page.getByRole('region', { name: region })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Painel em preparação' })).toBeVisible()
    await expect(page.getByText('Os números chegam com a próxima atualização da API.')).toBeVisible()
  }
  await openCollaborators(page)
  const scan = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()
  expect(scan.violations).toEqual([])
})

test('Colaboradores esconde removidos até pedir o filtro', async ({ page }) => {
  const calls = await fixture(page)
  await openCollaborators(page)
  await expect.poll(() => calls.find((call) => call.path.includes('/people?'))?.path).toContain('includeRemoved=false')
  await page.getByLabel('Mostrar removidos').check()
  await expect.poll(() => calls.filter((call) => call.path.includes('/people?')).at(-1)?.path).toContain('includeRemoved=true')
})

test('Painel e Relatórios usam os dados da rota quando ela responde', async ({ page }) => {
  const calls = await fixture(page, { panelReady: true })
  await expect(page.getByRole('region', { name: 'Painel de limites' })).toContainText('Ana Martins')
  await expect(page.getByRole('button', { name: 'Notificar', exact: true }).first()).toBeEnabled()
  await page.getByRole('navigation', { name: 'Navegação administrativa' })
    .getByRole('button', { name: 'Relatórios' }).click()
  await expect(page.getByRole('region', { name: 'Relatório da diferença de horas' })).toContainText('Ana Martins')
  expect(calls.filter((call) => call.path.startsWith('/api/v1/organization/time-control/limits-panel?')).length).toBeGreaterThanOrEqual(2)
})

test('Painel autenticado abre prévia, envia e mostra o resultado', async ({ page }) => {
  const calls = await fixture(page, { panelReady: true })
  await (page.viewportSize()!.width <= 480 ? page.locator('.limits-mobile-cards article').filter({ hasText: 'Ana Martins' }) : page.getByRole('row', { name: /Ana Martins/ })).getByRole('button', { name: 'Notificar' }).click()
  const dialog = page.getByRole('dialog', { name: 'Prévia do aviso' })
  await expect(dialog).toContainText('Faltam 1h20 no Monday em 08/12')
  const preview = calls.find((call) => call.path.endsWith('/panel-preview'))
  expect(preview?.body).toMatchObject({ type: 'clt', personId: 'ana' })
  expect(preview?.body.criterion).toBe('faltou_lancar')
  expect(preview?.body.requestId).toMatch(/^[0-9a-f-]{36}$/)
  await dialog.getByRole('button', { name: 'Confirmar envio' }).click()
  await expect(page.locator('.limits-alert[role="status"]')).toContainText('Pedido registrado para 1 pessoa')
  const send = calls.find((call) => call.path.endsWith('/panel-send'))
  expect(send?.body.requestId).toBe(preview?.body.requestId)
})

for (const scenario of [
  { code: 'aviso_ja_enviado', status: 409, extra: { personName: 'Ana Martins', sentAt: '2026-12-10T20:00:00-03:00' }, expected: 'Ana Martins já foi avisado sobre este período em 10/12 às 20:00' },
  { code: 'limite_de_envios', status: 429, extra: { retryAt: '2026-12-10T20:01:00-03:00' }, expected: 'Você chegou ao limite de envios. Tente novamente às 20:01.' },
]) test(`Painel mostra erro específico ${scenario.code}`, async ({ page }) => {
  await fixture(page, { panelReady: true })
  await page.route('**/panel-send', (route) => route.fulfill({ status: scenario.status, json: { code: scenario.code, ...scenario.extra } }))
  await (page.viewportSize()!.width <= 480 ? page.locator('.limits-mobile-cards article').filter({ hasText: 'Ana Martins' }) : page.getByRole('row', { name: /Ana Martins/ })).getByRole('button', { name: 'Notificar' }).click()
  const dialog = page.getByRole('dialog', { name: 'Prévia do aviso' })
  await dialog.getByRole('button', { name: 'Confirmar envio' }).click()
  await expect(dialog.getByRole('alert')).toContainText(scenario.expected)
})

test('incluir CLT exige perfil VR e envia o tipo escolhido', async ({ page }) => {
  const calls = await fixture(page)
  await openCollaborators(page)
  await page.getByRole('button', { name: 'Incluir colaborador' }).click()
  const submit = page.getByRole('button', { name: 'Incluir e enviar convite' })
  await expect(page.getByRole('radio', { name: 'CLT' })).not.toBeChecked()
  await expect(page.getByRole('radio', { name: 'PJ' })).not.toBeChecked()
  await page.getByLabel('Nome', { exact: true }).fill('Ana Exemplo')
  await page.getByLabel('E-mail', { exact: true }).fill('ana@example.invalid')
  await page.getByRole('radio', { name: 'CLT' }).check()
  await page.getByRole('region', { name: 'Perfis Monday' }).getByRole('radio').check()
  await expect(submit).toBeDisabled()
  await page.getByRole('region', { name: 'Perfis VR' }).getByRole('radio').check()
  await submit.click()
  await expect(page.getByRole('status').filter({ hasText: 'Colaborador incluído' })).toBeVisible()
  expect(calls.find((call) => call.path.endsWith('/people/invitations'))?.body).toMatchObject({
    employmentType: 'clt', mondayIdentityId: ids.monday, vrMaisIdentityId: ids.vr,
  })
})

test('incluir PJ oculta VR e envia apenas Monday', async ({ page }) => {
  const calls = await fixture(page)
  await openCollaborators(page)
  await page.getByRole('button', { name: 'Incluir colaborador' }).click()
  await page.getByLabel('Nome', { exact: true }).fill('Ana PJ')
  await page.getByLabel('E-mail', { exact: true }).fill('ana@example.invalid')
  await page.getByRole('radio', { name: 'PJ' }).check()
  await expect(page.getByRole('region', { name: 'Perfis VR' })).toHaveCount(0)
  await page.getByRole('region', { name: 'Perfis Monday' }).getByRole('radio').check()
  await page.getByRole('button', { name: 'Incluir e enviar convite' }).click()
  const body = calls.find((call) => call.path.endsWith('/people/invitations'))?.body
  expect(body).toMatchObject({ employmentType: 'pj', mondayIdentityId: ids.monday })
  expect(body).not.toHaveProperty('vrMaisIdentityId')
})

test('remover pede confirmação antes de desativar', async ({ page }) => {
  const calls = await fixture(page)
  await openCollaborators(page)
  await page.getByRole('button', { name: 'Remover', exact: true }).click()
  const region = page.getByRole('region', { name: 'Confirmar remoção' })
  await expect(region).toContainText('Ana Exemplo perde o acesso e sai dos relatórios. O histórico fica guardado.')
  expect(calls.filter((call) => call.method === 'DELETE')).toHaveLength(0)
  await region.getByRole('button', { name: 'Cancelar' }).click()
  expect(calls.filter((call) => call.method === 'DELETE')).toHaveLength(0)
  await page.getByRole('button', { name: 'Remover', exact: true }).click()
  await region.getByRole('button', { name: 'Confirmar remoção' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Colaborador removido' })).toBeVisible()
  expect(calls.filter((call) => call.method === 'DELETE').map((call) => call.path)).toEqual([
    `/api/v1/organization/time-control/people/${ids.person}`,
  ])
})

test('convite pendente pode ser reenviado e cadastro removido oferece reativação', async ({ page }) => {
  await fixture(page)
  let sends = 0
  await page.route(`**/organization/invitations/${ids.invitation}/resend`, (route) => {
    sends++
    return route.fulfill({ status: 204 })
  })
  await openCollaborators(page)
  await expect(page.getByText('Convite pendente', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Reenviar convite' }).click()
  expect(sends).toBe(0)
  await page.getByRole('region', { name: 'Reenviar convite' }).getByRole('button', { name: 'Confirmar reenvio' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Convite colocado' })).toBeVisible()
  expect(sends).toBe(1)

  await page.route('**/time-control/people?*', (route) => route.fulfill({
    json: { items: [{ ...person, isActive: false }], total: 1, page: 1, pageSize: 20 },
  }))
  await page.getByRole('button', { name: 'Atualizar' }).click()
  await expect(page.getByText('Removido', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Remover', exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Trocar tipo' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Reativar', exact: true }).click()
  const confirmation = page.getByRole('region', { name: 'Confirmar reativação' })
  await expect(confirmation).toContainText('Ana Exemplo volta a acessar')
  await confirmation.getByRole('button', { name: 'Confirmar reativação' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Colaborador reativado' })).toBeVisible()
})

test('e-mail removido oferece reativar o cadastro existente', async ({ page }) => {
  await fixture(page)
  await page.route('**/people/invitations', (route) => route.fulfill({ status: 409, json: { code: 'pessoa_removida', personId: ids.person } }))
  await openCollaborators(page)
  await page.getByRole('button', { name: 'Incluir colaborador' }).click()
  await page.getByLabel('Nome', { exact: true }).fill('Ana Exemplo')
  await page.getByLabel('E-mail', { exact: true }).fill('ana@example.invalid')
  await page.getByRole('radio', { name: 'PJ' }).check()
  await page.getByRole('region', { name: 'Perfis Monday' }).getByRole('radio').check()
  await page.getByRole('button', { name: 'Incluir e enviar convite' }).click()
  await page.getByRole('button', { name: 'Reativar Ana Exemplo' }).click()
  await page.getByRole('region', { name: 'Reativar cadastro' }).getByRole('button', { name: 'Confirmar reativação' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Colaborador reativado' })).toBeVisible()
})

test('e-mail sugere o perfil Monday correspondente', async ({ page }) => {
  await fixture(page)
  await openCollaborators(page)
  await page.getByRole('button', { name: 'Incluir colaborador' }).click()
  await page.getByLabel('E-mail', { exact: true }).fill('ana@example.invalid')
  await page.getByRole('radio', { name: 'PJ' }).check()
  await expect(page.getByRole('status').filter({ hasText: 'Perfil Monday sugerido' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Perfis Monday' }).getByRole('radio')).toBeChecked()
})

test('trocar tipo para PJ e CLT exige VR somente para CLT', async ({ page }) => {
  const calls = await fixture(page)
  await openCollaborators(page)
  await page.getByRole('button', { name: 'Trocar tipo' }).click()
  let region = page.getByRole('region', { name: 'Trocar tipo' })
  await region.getByRole('radio', { name: 'PJ' }).check()
  await expect(region.getByRole('region', { name: 'Perfis VR' })).toHaveCount(0)
  await region.getByRole('button', { name: 'Salvar tipo' }).click()
  expect(calls.find((call) => call.path.endsWith('/employment-type'))?.body).toEqual({ employmentType: 'pj' })

  await page.route('**/time-control/people?*', (route) => route.fulfill({
    json: { items: [{ ...person, employmentType: 'pj', vrMais: null }], total: 1, page: 1, pageSize: 20 },
  }))
  await page.getByRole('button', { name: 'Atualizar' }).click()
  await page.getByRole('button', { name: 'Trocar tipo' }).click()
  region = page.getByRole('region', { name: 'Trocar tipo' })
  await region.getByRole('radio', { name: 'CLT' }).check()
  await expect(region.getByRole('button', { name: 'Salvar tipo' })).toBeDisabled()
  await region.getByRole('region', { name: 'Perfis VR' }).getByRole('radio').check()
  await region.getByRole('button', { name: 'Salvar tipo' }).click()
  expect(calls.filter((call) => call.path.endsWith('/employment-type')).at(-1)?.body).toEqual({
    employmentType: 'clt', vrMaisIdentityId: ids.vr,
  })
})

test('Avisos escolhe uma pessoa ou todos e Configurações mostra os recursos existentes', async ({ page }) => {
  await fixture(page)
  let sentUserId: string | null = null
  await page.route('**/time-control/people?*', (route) => route.fulfill({
    json: { items: [{ ...person, userId: ids.user }], total: 1, page: 1, pageSize: 100 },
  }))
  await page.route('**/notification-dispatches**', (route) => {
    if (route.request().url().includes('/preview'))
      return route.fulfill({ json: { from: '2026-09-21', to: '2026-09-21', cutoff: '2026-09-21T12:00:00Z', recipientCount: 1 } })
    if (route.request().method() === 'POST') {
      sentUserId = route.request().postDataJSON().userId
      return route.fulfill({ status: 202, json: { id: ids.batch, recipientCount: 1, status: 'pending' } })
    }
    return route.fulfill({ json: { items: [], total: 0, page: 1, pageSize: 20 } })
  })
  await page.getByRole('navigation', { name: 'Navegação administrativa' }).getByRole('button', { name: 'Avisos' }).click()
  await expect(page.getByRole('heading', { name: 'Histórico de envios' })).toBeVisible()
  await expect(page.getByRole('radio', { name: 'Todos' })).toBeChecked()
  await page.getByRole('radio', { name: 'Uma pessoa' }).check()
  await page.getByRole('combobox', { name: 'Escolha a pessoa' }).selectOption(ids.user)
  await page.getByRole('textbox', { name: 'Mensagem', exact: true }).fill('Confira o lançamento do dia')
  await page.getByLabel('Confirmo a mensagem').check()
  await page.getByRole('button', { name: 'Enviar notificação' }).click()
  await expect.poll(() => sentUserId).toBe(ids.user)
  await page.getByRole('navigation', { name: 'Navegação administrativa' }).getByRole('button', { name: 'Configurações' }).click()
  await expect(page.getByLabel('Tolerância diária em minutos')).toBeVisible()
  await page.getByRole('navigation', { name: 'Seções de Configurações' }).getByRole('button', { name: 'Auditoria' }).click()
  await expect(page.getByRole('heading', { name: 'Auditoria' })).toBeVisible()
  await page.getByRole('navigation', { name: 'Seções de Configurações' }).getByRole('button', { name: 'Integrações' }).click()
  await expect(page.getByRole('heading', { name: 'Integrações' })).toBeVisible()
})

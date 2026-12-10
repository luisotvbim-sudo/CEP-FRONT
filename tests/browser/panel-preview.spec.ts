import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { inflateRawSync } from 'node:zlib'

function workbookXml(path: string) {
  const zip = readFileSync(path)
  let end = zip.length - 22
  while (end >= 0 && zip.readUInt32LE(end) !== 0x06054b50) end--
  if (end < 0) throw new Error('Arquivo Excel inválido')
  let offset = zip.readUInt32LE(end + 16)
  const entries = zip.readUInt16LE(end + 10)
  for (let index = 0; index < entries; index++) {
    if (zip.readUInt32LE(offset) !== 0x02014b50) throw new Error('Entrada ZIP inválida')
    const length = zip.readUInt16LE(offset + 28)
    const extra = zip.readUInt16LE(offset + 30)
    const comment = zip.readUInt16LE(offset + 32)
    const name = zip.subarray(offset + 46, offset + 46 + length).toString()
    if (name === 'xl/workbook.xml') {
      const local = zip.readUInt32LE(offset + 42)
      const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28)
      const bytes = zip.subarray(start, start + zip.readUInt32LE(offset + 20))
      return (zip.readUInt16LE(offset + 10) === 8 ? inflateRawSync(bytes) : bytes).toString()
    }
    offset += 46 + length + extra + comment
  }
  throw new Error('Aba de controle ausente no arquivo')
}

test.beforeEach(async ({ page }) => {
  await page.goto('/?preview=panel')
  await expect(page.getByText('PRÉVIA LOCAL · DADOS FICTÍCIOS')).toBeVisible()
})

test('troca CLT/PJ, períodos e datas livres', async ({ page }) => {
  const mobile = page.viewportSize()!.width <= 480
  const person = (name: string) => mobile ? page.locator('.limits-mobile-cards article').filter({ hasText: name }) : page.getByRole('row', { name: new RegExp(name) })
  await expect(person('Ana Martins')).toBeVisible()
  await page.getByRole('tab', { name: 'PJ' }).click()
  await expect(person('Diego Lima')).toBeVisible()
  await expect(person('Ana Martins')).toHaveCount(0)
  for (const label of ['Hoje', 'Ontem', 'Semana', 'Quinzena']) {
    await page.getByRole('button', { name: label, exact: true }).click()
    await expect(page.getByRole('button', { name: label, exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  }
  await page.getByRole('button', { name: 'Escolher datas' }).click()
  await page.getByLabel('Início').fill('2026-12-01')
  await page.getByLabel('Fim').fill('2026-12-09')
  await page.getByRole('button', { name: 'Aplicar datas' }).click()
  await expect(
    page.getByText('1 de dezembro de 2026 a 9 de dezembro de 2026', { exact: true }),
  ).toBeVisible()
})

test('mostra falta no Monday como padrão e oferece excesso separado', async ({ page }) => {
  const rows = page.viewportSize()!.width <= 480 ? page.locator('.limits-mobile-cards article') : page.locator('.limits-page tbody tr')
  await expect(page.getByRole('button', { name: 'Faltou lançar no Monday' })).toHaveAttribute('aria-pressed', 'true')
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('Ana Martins')
  await page.getByRole('button', { name: 'Lançou a mais' }).click()
  await expect(rows).toHaveCount(0)
  await page.getByRole('button', { name: 'Todas', exact: true }).click()
  await expect(rows).toHaveCount(3)
  await page.getByRole('button', { name: 'Semana passada' }).click()
  await expect(page.locator('.limits-period-caption')).toContainText('30 de novembro de 2026 a 6 de dezembro de 2026')
})

test('ordena porcentagem nos dois sentidos e filtra acima do índice', async ({ page }) => {
  await page.getByRole('button', { name: 'Todas', exact: true }).click()
  const mobile = page.viewportSize()!.width <= 480
  const rows = mobile ? page.locator('.limits-mobile-cards article') : page.locator('.limits-page tbody tr')
  if (mobile) await page.locator('.limits-mobile-sort select').selectOption('divergencePercent')
  else await page.getByRole('columnheader', { name: /Diferença dos dias %/ }).getByRole('button').click()
  await expect(rows.first()).toContainText('Bruno Costa')
  if (mobile) await page.getByRole('button', { name: 'Maior primeiro' }).click()
  else await page.getByRole('columnheader', { name: /Diferença dos dias %/ }).getByRole('button').click()
  await expect(rows.first()).toContainText('Ana Martins')
  if (mobile) await page.getByRole('button', { name: 'Menor primeiro' }).click()
  else await page.getByRole('columnheader', { name: /Diferença dos dias %/ }).getByRole('button').click()
  await expect(rows.first()).toContainText('Bruno Costa')
  await page.getByLabel('Só quem está acima do índice').check()
  await expect(rows).toHaveCount(2)
  await page.getByRole('combobox', { name: 'Índice' }).selectOption('balance')
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('Ana Martins')
  await page.getByLabel('Buscar por nome').fill('ninguém')
  await expect(page.getByText('Nenhum colaborador encontrado.')).toBeVisible()
})

test('mostra dias, tarefas e batidas', async ({ page }) => {
  await (page.viewportSize()!.width <= 480 ? page.locator('.limits-mobile-cards article').filter({ hasText: 'Ana Martins' }) : page.getByRole('row', { name: /Ana Martins/ }))
    .getByRole('button', { name: 'Ver dias' })
    .click()
  const dialog = page.getByRole('dialog', { name: 'Dias de Ana Martins' })
  await expect(dialog).toContainText('Folga')
  await dialog.getByRole('button', { name: /Fora do limite/ }).click()
  await expect(dialog).toContainText('Projeto executivo')
  await expect(dialog).toContainText('Batidas do VR')
  await expect(dialog).toContainText('Entrada')
})

test('prévia e envio de uma pessoa e lista correta para todos', async ({ page }) => {
  await (page.viewportSize()!.width <= 480 ? page.locator('.limits-mobile-cards article').filter({ hasText: 'Ana Martins' }) : page.getByRole('row', { name: /Ana Martins/ }))
    .getByRole('button', { name: 'Notificar' })
    .click()
  let dialog = page.getByRole('dialog', { name: 'Prévia do aviso' })
  await expect(dialog).toContainText('Ana Martins')
  await expect(dialog).not.toContainText('Bruno Costa')
  await dialog.getByRole('button', { name: 'Confirmar envio' }).click()
  await expect(page.getByText('Pedido registrado para 1 pessoa.', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: /Notificar todos acima de 7%/ }).click()
  dialog = page.getByRole('dialog', { name: 'Prévia do aviso' })
  await expect(dialog).toContainText('Ana Martins')
  await expect(dialog).toContainText('Bruno Costa')
  await expect(dialog).not.toContainText('Carla Ribeiro')
  await dialog.getByRole('button', { name: 'Confirmar envio' }).click()
  await expect(page.getByText('Pedido registrado para 2 pessoas.', { exact: false })).toBeVisible()
})

test('base ausente fica neutra e o celular mostra cartões', async ({ page }) => {
  await page.getByRole('button', { name: 'Todas', exact: true }).click()
  const mobile = page.viewportSize()!.width <= 480
  const carla = mobile ? page.locator('.limits-mobile-cards article').filter({ hasText: 'Carla Ribeiro' }) : page.getByRole('row', { name: /Carla Ribeiro/ })
  await expect(carla).toContainText('Dados insuficientes')
  await expect(carla).not.toContainText('Dentro do índice')
  if (mobile) await expect(page.locator('.limits-mobile-cards')).toBeVisible()
  else await expect(page.locator('.limits-mobile-cards')).toBeHidden()
})

test('exporta Excel com abas CLT, PJ e detalhe diário', async ({ page }) => {
  await page.getByRole('button', { name: 'Relatórios', exact: true }).click()
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Exportar Excel' }).click()
  const download = await downloadPromise
  expect(download.suggestedFilename()).toMatch(/\.xlsx$/)
  const path = await download.path()
  expect(path).not.toBeNull()
  const workbook = workbookXml(path!)
  expect(workbook).toContain('name="CLT"')
  expect(workbook).toContain('name="PJ"')
  expect(workbook).toContain('name="Detalhe diário"')
})

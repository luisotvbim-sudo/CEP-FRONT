import { describe, expect, it } from 'vitest'
import { panelSituation } from './PanelPage'
import type { PanelPerson } from './panel-api'

const person: PanelPerson = {
  id: '1', name: 'Teste', type: 'clt', mondaySeconds: 28800,
  baseSeconds: null, differenceSeconds: null, balancePercent: null,
  divergencePercent: null, aboveBalance: false, aboveDivergence: false,
  outsideDays: 0, countedDays: 0, daysOff: 0, missingPunchDays: 1, partialDays: 0,
}

describe('situação do índice', () => {
  it('não considera regular uma base ou percentual ausente', () => {
    expect(panelSituation(person, 'balance')).toBe('Dados insuficientes')
    expect(panelSituation({ ...person, baseSeconds: 28800 }, 'dailyDifferences')).toBe('Dados insuficientes')
    expect(panelSituation({ ...person, baseSeconds: 0, balancePercent: 0 }, 'balance')).toBe('Dados insuficientes')
  })
})

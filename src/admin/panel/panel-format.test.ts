import { describe, expect, it } from 'vitest'
import { hours, percent, selectedPeriod, validatePanelPeriod } from './panel-format'

describe('painel de limites', () => {
  it('mantém a convenção do sprint e da semana', () => {
    expect(selectedPeriod('sprint', '2026-12-14')).toEqual({ from: '2026-12-01', to: '2026-12-14' })
    expect(selectedPeriod('sprint', '2026-12-15')).toEqual({ from: '2026-12-15', to: '2026-12-15' })
    expect(selectedPeriod('week', '2026-12-10')).toEqual({ from: '2026-12-07', to: '2026-12-10' })
    expect(selectedPeriod('previousWeek', '2026-12-10')).toEqual({ from: '2026-11-30', to: '2026-12-06' })
  })
  it('não transforma desconhecido em zero e rejeita datas futuras', () => {
    expect(hours(null)).toBe('—')
    expect(percent(null)).toBe('—')
    expect(hours(0)).toBe('0h00')
    expect(validatePanelPeriod({ from: '2026-12-01', to: '2026-12-11' }, '2026-12-10')).toMatch(
      /futura/,
    )
  })
})

import { describe, expect, it, vi } from 'vitest'
import { createDaysApi, personalPeriod, validPersonalPeriod } from './days-api'

describe('dias pessoais', () => {
  it('abre semana anterior e limita datas a 31 dias', () => {
    expect(personalPeriod('previousWeek', '2026-12-10', { from: '', to: '' })).toEqual({ from: '2026-11-30', to: '2026-12-06' })
    expect(personalPeriod('month', '2026-12-10', { from: '', to: '' })).toEqual({ from: '2026-12-01', to: '2026-12-10' })
    expect(validPersonalPeriod('2026-11-01', '2026-12-02', '2026-12-10')).toMatch(/31 dias/)
  })
  it('envia só data e hora ao incluir ponto e não repete a gravação', async () => {
    const request = vi.fn().mockResolvedValue({ id: '1' })
    await createDaysApi({ request } as never).include('2026-12-09', '08:05')
    expect(request).toHaveBeenCalledOnce()
    expect(request).toHaveBeenCalledWith('POST', '/me/time-control/punch-justifications', { date: '2026-12-09', time: '08:05' })
  })
})

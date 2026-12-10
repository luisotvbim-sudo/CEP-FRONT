import { describe, expect, it } from 'vitest'
import { dayStatus } from './day-status'

describe('rótulos dos dias', () => {
  it.each([
    ['contado', 3600, 'Dentro do limite', 'success'],
    ['fora_do_limite', 3600, 'Fora do limite', 'danger'],
    ['incomplete', null, 'A conferir — falta dado do ponto', 'warning'],
    ['folga', null, 'Folga', 'neutral'],
    ['dia_morto', 0, 'Dia sem lançamento', 'warning'],
    ['partial', 3600, 'Dia em andamento', 'warning'],
    ['feriado', 0, 'Feriado', 'neutral'],
    ['odd_punches', null, 'A conferir — batidas ímpares', 'warning'],
  ])('%s', (status, vrSeconds, label, color) => {
    expect(dayStatus({ status: String(status), vrSeconds: vrSeconds as number | null })).toEqual({ label, color })
  })
  it('não chama VR desconhecido de dentro do limite', () => {
    expect(dayStatus({ status: 'contado', vrSeconds: null }).label).toContain('falta dado do ponto')
  })
})

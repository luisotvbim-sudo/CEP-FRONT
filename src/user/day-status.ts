export type DayStatus = { status?: string | null; vrSeconds?: number | null; baseSeconds?: number | null; partial?: boolean | null }

export function dayStatus(day: DayStatus, type: 'clt' | 'pj' = 'clt') {
  const status = day.status?.toLowerCase()
  if (status === 'folga' || status === 'dayoff') return { label: 'Folga', color: 'neutral' }
  if (status === 'feriado') return { label: 'Feriado', color: 'neutral' }
  if (status === 'dia_morto' || status === 'dead') return { label: 'Dia sem lançamento', color: 'warning' }
  if (status === 'sem_ponto' || status === 'missingpunch') return { label: 'Sem ponto no VR', color: 'warning' }
  if (status === 'odd_punches') return { label: 'A conferir — batidas ímpares', color: 'warning' }
  if (status === 'incomplete' || status === 'incompleto' || (type === 'clt' && (day.vrSeconds ?? day.baseSeconds) == null && status !== 'folga' && status !== 'dayoff'))
    return { label: type === 'clt' ? 'A conferir — falta dado do ponto' : 'A conferir', color: 'warning' }
  if (status === 'partial' || status === 'parcial' || day.partial) return { label: 'Dia em andamento', color: 'warning' }
  if (status === 'fora_do_limite' || status === 'fora_limite' || status === 'outside') return { label: 'Fora do limite', color: 'danger' }
  if (status === 'contado' || status === 'ok') return { label: 'Dentro do limite', color: 'success' }
  return { label: 'A conferir', color: 'warning' }
}

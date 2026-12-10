import type { IndexKind, PanelPerson, Period } from './panel-api'

const zone = 'America/Sao_Paulo'
export function localToday(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}
function iso(day: Date) {
  return day.toISOString().slice(0, 10)
}
export function selectedPeriod(
  kind: 'today' | 'yesterday' | 'week' | 'previousWeek' | 'sprint',
  today = localToday(),
): Period {
  const day = new Date(`${today}T12:00:00Z`)
  if (kind === 'yesterday') {
    day.setUTCDate(day.getUTCDate() - 1)
    return { from: iso(day), to: iso(day) }
  }
  if (kind === 'today') return { from: today, to: today }
  if (kind === 'week') {
    const monday = new Date(day)
    monday.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7))
    return { from: iso(monday), to: today }
  }
  if (kind === 'previousWeek') {
    const monday = new Date(day)
    monday.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7) - 7)
    const sunday = new Date(monday)
    sunday.setUTCDate(sunday.getUTCDate() + 6)
    return { from: iso(monday), to: iso(sunday) }
  }
  return { from: `${today.slice(0, 8)}${Number(today.slice(8)) < 15 ? '01' : '15'}`, to: today }
}
export function validatePanelPeriod({ from, to }: Period, today = localToday()) {
  const valid = (value: string) =>
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(value)) &&
    iso(new Date(`${value}T12:00:00Z`)) === value
  if (!valid(from) || !valid(to) || from > to)
    return 'Escolha uma data inicial e uma final válidas.'
  if (to > today) return 'A data final não pode ser futura.'
  if ((Date.parse(to) - Date.parse(from)) / 86400000 >= 366) return 'Escolha até 366 dias.'
  return null
}
export function longPeriod({ from, to }: Period) {
  const format = (value: string) =>
    new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long', timeZone: 'UTC' }).format(
      new Date(`${value}T12:00:00Z`),
    )
  return from === to ? format(from) : `${format(from)} a ${format(to)}`
}
export function hours(value: number | null | undefined) {
  if (value == null || !Number.isFinite(value)) return '—'
  const wholeMinutes = Math.round(Math.abs(value) / 60)
  return `${value < 0 ? '−' : ''}${Math.floor(wholeMinutes / 60)}h${String(wholeMinutes % 60).padStart(2, '0')}`
}
export function percent(value: number | null | undefined) {
  return value == null || !Number.isFinite(value) ? '—' : `${value.toFixed(1).replace('.', ',')}%`
}
export function above(person: PanelPerson, criterion: IndexKind) {
  if (person.baseSeconds == null || person.baseSeconds <= 0 || indexValue(person, criterion) == null) return false
  return criterion === 'balance' ? person.aboveBalance : person.aboveDivergence
}
export function indexValue(person: PanelPerson, criterion: IndexKind) {
  return criterion === 'balance' ? person.balancePercent : person.divergencePercent
}
export function updatedLabel(value: string | null) {
  if (!value || Number.isNaN(Date.parse(value))) return 'Atualização indisponível'
  const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(value)) / 60000))
  return minutes < 1 ? 'Atualizado agora' : `Atualizado há ${minutes} min`
}

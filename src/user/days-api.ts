import type { AuthClient } from '../auth/auth-client'
import type { components } from '../auth/api-schema'
import { query } from '../api/query'

type Schema = components['schemas']
export type PersonalDays = Schema['PersonalTimeDaysResponse']
export type PersonalDay = Schema['LimitsPanelDayResponse']
export type Justification = Schema['PunchJustificationResponse']
export type Holiday = Schema['TimeHolidayResponse']

export function createDaysApi(client: Pick<AuthClient, 'request'>) {
  return {
    days(from: string, to: string) {
      return client.request<PersonalDays>('GET', `/me/time-control/days${query({ from, to })}`)
    },
    holidays(from: string, to: string) {
      return client.request<Holiday[]>('GET', `/time-control/holidays${query({ from, to })}`)
    },
    justifications() {
      return client.request<Justification[]>('GET', '/me/time-control/punch-justifications')
    },
    include(date: string, time: string) {
      return client.request<Justification>('POST', '/me/time-control/punch-justifications', { date, time } satisfies Schema['CreatePunchJustificationRequest'])
    },
    remove(id: string) {
      return client.request<void>('DELETE', `/me/time-control/punch-justifications/${encodeURIComponent(id)}`)
    },
  }
}

export function personalPeriod(choice: 'week' | 'previousWeek' | 'sprint' | 'month' | 'custom', today: string, custom: { from: string; to: string }) {
  const current = new Date(`${today}T12:00:00Z`)
  const iso = (value: Date) => value.toISOString().slice(0, 10)
  if (choice === 'custom') return custom
  if (choice === 'month') return { from: `${today.slice(0, 8)}01`, to: today }
  if (choice === 'sprint') return { from: `${today.slice(0, 8)}${Number(today.slice(8)) < 15 ? '01' : '15'}`, to: today }
  current.setUTCDate(current.getUTCDate() - ((current.getUTCDay() + 6) % 7))
  if (choice === 'previousWeek') {
    const end = new Date(current)
    end.setUTCDate(end.getUTCDate() - 1)
    current.setUTCDate(current.getUTCDate() - 7)
    return { from: iso(current), to: iso(end) }
  }
  return { from: iso(current), to: today }
}

export function validPersonalPeriod(from: string, to: string, today: string) {
  const valid = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && new Date(`${value}T12:00:00Z`).toISOString().slice(0, 10) === value
  if (!valid(from) || !valid(to) || from > to || to > today) return 'Escolha datas válidas até hoje.'
  if ((Date.parse(to) - Date.parse(from)) / 86400000 >= 31) return 'Escolha até 31 dias.'
  return null
}

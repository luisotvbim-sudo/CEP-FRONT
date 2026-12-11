import type { PanelDay, PanelPerson, PanelServices, PersonType } from './panel-api'
import { selectedPeriod } from './panel-format'

const clt: PanelPerson[] = [
  {
    id: 'ana',
    name: 'Ana Martins',
    type: 'clt',
    mondaySeconds: 50400,
    baseSeconds: 57600,
    differenceSeconds: -7200,
    balancePercent: -12.5,
    divergencePercent: 12.5,
    aboveBalance: true,
    aboveDivergence: true,
    outsideDays: 2,
    countedDays: 2,
    daysOff: 1,
    missingPunchDays: 0,
    partialDays: 0,
  },
  {
    id: 'bruno',
    name: 'Bruno Costa',
    type: 'clt',
    mondaySeconds: 57600,
    baseSeconds: 57600,
    differenceSeconds: 0,
    balancePercent: 0,
    divergencePercent: 25,
    aboveBalance: false,
    aboveDivergence: true,
    outsideDays: 2,
    countedDays: 2,
    daysOff: 0,
    missingPunchDays: 0,
    partialDays: 0,
  },
  {
    id: 'carla',
    name: 'Carla Ribeiro',
    type: 'clt',
    mondaySeconds: 28800,
    baseSeconds: null,
    differenceSeconds: null,
    balancePercent: null,
    divergencePercent: null,
    aboveBalance: false,
    aboveDivergence: false,
    outsideDays: 0,
    countedDays: 0,
    daysOff: 0,
    missingPunchDays: 1,
    partialDays: 1,
  },
]
const pj: PanelPerson[] = [
  {
    id: 'diego',
    name: 'Diego Lima',
    type: 'pj',
    mondaySeconds: 108000,
    baseSeconds: 144000,
    differenceSeconds: -36000,
    balancePercent: -25,
    divergencePercent: 25,
    aboveBalance: true,
    aboveDivergence: true,
    outsideDays: 2,
    outsideWeeks: 1,
    deadDays: 1,
    countedDays: 5,
    daysOff: 0,
    missingPunchDays: 0,
    partialDays: 0,
  },
  {
    id: 'elisa',
    name: 'Elisa Duarte',
    type: 'pj',
    mondaySeconds: 147600,
    baseSeconds: 144000,
    differenceSeconds: 3600,
    balancePercent: 2.5,
    divergencePercent: 5,
    aboveBalance: false,
    aboveDivergence: false,
    outsideDays: 1,
    outsideWeeks: 0,
    deadDays: 0,
    countedDays: 5,
    daysOff: 0,
    missingPunchDays: 0,
    partialDays: 0,
  },
]
const stamp = (day: string, hour: string) => `${day}T${hour}:00-03:00`
function sampleDays(personId: string, period: { from: string; to: string }): PanelDay[] {
  const today = period.to
  const base: PanelDay = {
    day: today,
    status: 'outside',
    mondaySeconds: 21600,
    baseSeconds: 28800,
    differenceSeconds: -7200,
    tasks: [
      {
        title: 'Projeto executivo',
        durationSeconds: 14400,
        start: stamp(today, '09:00'),
        end: stamp(today, '13:00'),
        running: false,
      },
      {
        title: 'Revisão de desenho',
        durationSeconds: 7200,
        start: stamp(today, '14:00'),
        end: stamp(today, '16:00'),
        running: false,
      },
    ],
    punches: [
      { at: stamp(today, '08:00'), kind: 'Entrada' },
      { at: stamp(today, '12:00'), kind: 'Saída' },
      { at: stamp(today, '13:00'), kind: 'Entrada' },
      { at: stamp(today, '17:00'), kind: 'Saída' },
    ],
  }
  if (personId === 'carla')
    return [
      { ...base, status: 'missingPunch', baseSeconds: null, differenceSeconds: null, punches: [] },
    ]
  if (personId === 'diego')
    return [
      {
        ...base,
        status: 'dead',
        mondaySeconds: 0,
        baseSeconds: 28800,
        differenceSeconds: -28800,
        tasks: [],
        punches: [],
      },
      { ...base, day: period.from, baseSeconds: 28800, punches: [] },
    ]
  if (personId === 'ana')
    return [
      base,
      {
        ...base,
        day: period.from,
        status: 'dayOff',
        mondaySeconds: null,
        baseSeconds: null,
        differenceSeconds: null,
        tasks: [],
        punches: [],
      },
    ]
  return [base]
}
export function createPanelFixture(): PanelServices {
  const peopleByType: Record<PersonType, PanelPerson[]> = { clt, pj }
  return {
    async load(type, period) {
      const people = peopleByType[type]
      return {
        ...period,
        indexPercent: 7,
        peopleCount: people.length,
        aboveBalanceCount: people.filter((person) => person.aboveBalance).length,
        aboveDivergenceCount: people.filter((person) => person.aboveDivergence).length,
        updatedAt: new Date(Date.now() - 7 * 60000).toISOString(),
        summary: type === 'clt'
          ? { mondaySeconds: 136800, vrSeconds: 115200, metaSeconds: null, deltaSeconds: -7200, absoluteDivergenceSeconds: 21600, personDays: 8, mondayDays: 5, vrDays: 4, metaDays: 0, comparableDays: 4, nonComparableDays: 4, aboveToleranceDays: 4 }
          : { mondaySeconds: 255600, vrSeconds: null, metaSeconds: 288000, deltaSeconds: -32400, absoluteDivergenceSeconds: 43200, personDays: 10, mondayDays: 10, vrDays: 0, metaDays: 10, comparableDays: 10, nonComparableDays: 0, aboveToleranceDays: 3 },
        people,
        integrations: [],
      }
    },
    async days(personId, period) {
      return sampleDays(personId, period)
    },
    async preview(request) {
      const people = peopleByType[request.type].filter((person) =>
        request.personId
          ? person.id === request.personId
          : request.criterion === 'balance'
            ? person.aboveBalance
            : person.aboveDivergence,
      )
      return {
        people: people.map((person) => ({
          id: person.id,
          name: person.name,
          message: `${person.name}, confira suas horas de ${request.from} a ${request.to}. ${person.differenceSeconds && person.differenceSeconds < 0 ? 'Faltam horas no Monday.' : 'Confira os lançamentos do período.'}`,
        })),
        excluded: [],
      }
    },
    async send(request) {
      return {
        delivered: request.personId
          ? 1
          : peopleByType[request.type].filter((person) =>
              request.criterion === 'balance' ? person.aboveBalance : person.aboveDivergence,
            ).length,
      }
    },
    async sync() {},
  }
}
export const fixturePeriod = selectedPeriod('week')

import writeXlsxFile, { type Sheet, type Row } from 'write-excel-file/browser'
import type { HoursReportData, HoursTotals } from './hours-api'
import { timestamp } from './format'
import { issueLabels } from '../notifications/labels'
import type { components } from '../auth/api-schema'
import { hoursReasonLabels, hoursReasons, hoursStatus } from './hours-quality'

const headers = [
  'Monday comparável (h)',
  'VR Mais comparável (h)',
  'Diferença comparável (h)',
  'Divergência absoluta (h)',
  'Monday recebido (h)',
  'VR Mais recebido (h)',
  'Pessoa-dias',
  'Com Monday',
  'Com VR Mais',
  'Comparáveis',
  'Acima da tolerância',
]
const hours = (seconds?: number | null) => (seconds == null ? null : seconds / 3600)
const cells = (totals: HoursTotals) => [
  hours(totals.comparableMondaySeconds),
  hours(totals.comparableVrSeconds),
  hours(totals.deltaSeconds),
  hours(totals.absoluteDivergenceSeconds),
  hours(totals.mondaySeconds),
  hours(totals.vrSeconds),
  totals.personDays,
  totals.mondayDays,
  totals.vrDays,
  totals.comparableDays,
  totals.aboveToleranceDays,
]

function workbookSheets() {
  const sheets: Sheet<File | Blob | ArrayBuffer>[] = []
  const addSheet = (
    name: string,
    titles: string[],
    numericHours: number[],
    rows: (string | number | null)[][],
  ) => {
    const data: Row[] = [
      titles.map((value) => ({
        value,
        color: '#FFFFFF',
        backgroundColor: '#91370E',
        fontWeight: 'bold',
      })),
      ...rows.map((row) =>
        row.map((value, i) =>
          typeof value === 'number' && numericHours.includes(i)
            ? { value, format: '0.0000' }
            : value,
        ),
      ),
    ]
    sheets.push({
      sheet: name,
      data,
      stickyRowsCount: 1,
      columns: titles.map((title, i) => ({ width: Math.max(i === 0 ? 26 : 16, title.length + 3) })),
    })
    return data
  }
  return { sheets, addSheet }
}

async function buildHoursWorkbook(report: HoursReportData) {
  const team = 'team' in report ? report.team : undefined
  const totals = 'team' in report ? report.team.totals : report.organization
  const { sheets, addSheet } = workbookSheets()
  const summary = addSheet(
    team ? 'Resumo do time' : 'Organização',
    ['Escopo', ...headers],
    [1, 2, 3, 4, 5, 6],
    [[team?.name ?? 'Total da organização', ...cells(totals)]],
  )
  summary.push(
    [],
    ['Período', report.from, report.to],
    ['Consultado em (São Paulo)', timestamp(report.generatedAt)],
    ['Tolerância diária (min)', report.toleranceMinutes],
    ['Base', 'Histórico importado. Célula em branco = dado indisponível.'],
    [
      'Comparação',
      'Monday comparável, VR comparável, diferença e divergência usam os mesmos pessoa-dias, incluindo fins de semana.',
    ],
    [
      'Recebidos',
      'Totais conhecidos por fonte podem cobrir dias diferentes; não subtraí-los para obter a diferença.',
    ],
    team
      ? ['Vínculos', 'Somente os dias em que a pessoa fazia parte deste time.']
      : ['Times', 'Vínculos atuais, recortados pela vigência. Times podem compartilhar pessoas.'],
  )
  if ('teams' in report)
    addSheet(
      'Times',
      ['Time', ...headers],
      [1, 2, 3, 4, 5, 6],
      report.teams.map((item) => [item.name, ...cells(item.totals)]),
    )
  addSheet(
    team ? 'Pessoas do time' : 'Pessoas',
    ['Pessoa', ...headers],
    [1, 2, 3, 4, 5, 6],
    report.people.map((person) => [person.name, ...cells(person.totals)]),
  )
  const memberships = new Map<string, string[]>()
  if ('teams' in report) {
    const byPerson = new Map(report.people.map((person) => [person.id, person.name]))
    const rowsByTeam = report.teams.flatMap((item) =>
      item.members.map((member) => {
        for (const day of member.days) {
          const key = `${member.personId}/${day}`
          const names = memberships.get(key) ?? []
          names.push(item.name)
          memberships.set(key, names)
        }
        return [item.name, byPerson.get(member.personId) ?? 'Pessoa', ...cells(member.totals)]
      }),
    )
    addSheet('Pessoas por time', ['Time', 'Pessoa', ...headers], [2, 3, 4, 5, 6, 7], rowsByTeam)
  }
  addSheet(
    'Detalhe diário',
    [
      'Pessoa',
      'Dia',
      'Times incluídos',
      'Monday comparável (h)',
      'VR Mais comparável (h)',
      'Diferença comparável (h)',
      'Monday recebido (h)',
      'VR Mais recebido (h)',
      'Dia parcial',
      'Ocorrências',
    ],
    [3, 4, 5, 6, 7],
    report.people.flatMap((person) =>
      person.days.map((day) => [
        person.name,
        day.day ?? '',
        team?.name ?? memberships.get(`${person.id}/${day.day}`)?.join(', ') ?? '',
        hours(day.deltaSeconds == null ? null : day.mondaySeconds),
        hours(day.deltaSeconds == null ? null : day.vrSeconds),
        hours(day.deltaSeconds),
        hours(day.mondaySeconds),
        hours(day.vrSeconds),
        day.partial ? 'Sim' : 'Não',
        (day.issues ?? [])
          .map((issue) => hoursReasonLabels[issue] ?? issueLabels[issue] ?? issue)
          .join('; '),
      ]),
    ),
  )
  return writeXlsxFile(sheets).toBlob()
}

export async function downloadHoursWorkbook(report: HoursReportData, canDownload: () => boolean) {
  const file = await buildHoursWorkbook(report)
  if (!canDownload()) return
  download(file, `cep-horas${'team' in report ? '-time' : ''}-${report.from}-a-${report.to}.xlsx`)
}

function download(file: Blob, filename: string) {
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function downloadHoursPanelWorkbook(
  report: components['schemas']['HoursPanelResponse'],
  people: components['schemas']['HoursPanelPerson'][],
  day: string,
  criterion: string,
  onlyAbove: boolean,
  canDownload: () => boolean,
) {
  const { sheets, addSheet } = workbookSheets()
  const summary = addSheet(
    'Painel 7%',
    [
      'Pessoa',
      'Monday comparável (h)',
      'VR comparável (h)',
      'Diferença comparável (h)',
      'Divergência absoluta (h)',
      'Percentual acumulado',
      'Percentual de divergência',
      'Qualidade',
      'Dias comparáveis',
      'Dias incompletos',
      'Dias excluídos',
      'Monday recebido (h)',
      'VR recebido (h)',
      'Com Monday',
      'Com VR',
      'Pessoa-dias',
      'Motivos',
      'Bloqueios de aviso',
    ],
    [1, 2, 3, 4, 11, 12],
    people.map((person) => {
      const p = person.percentage
      return [
        person.name,
        hours(p.comparableMondaySeconds),
        hours(p.comparableVrSeconds),
        hours(p.deltaSeconds),
        hours(p.absoluteDivergenceSeconds),
        p.balancePercent,
        p.divergencePercent,
        hoursStatus(p.status),
        p.comparableDays,
        p.incompleteDays,
        p.excludedDays,
        hours(person.totals.mondaySeconds),
        hours(person.totals.vrSeconds),
        person.totals.mondayDays,
        person.totals.vrDays,
        person.totals.personDays,
        hoursReasons(p.reasons),
        hoursReasons(p.notificationBlockReasons),
      ]
    }),
  )
  summary.push(
    [],
    ['Período consultado', report.from, report.to],
    ['Dia selecionado', day || 'Período inteiro'],
    ['Fechamento até', report.closedThrough ?? ''],
    ['Critério', criterion === 'balance' ? 'Percentual acumulado' : 'Percentual de divergência'],
    ['Somente acima de 7%', onlyAbove ? 'Sim' : 'Não'],
    ['Consultado em (São Paulo)', timestamp(report.generatedAt)],
    [
      'Base',
      'Dias úteis fechados com comparação. O total VR da base precisa ser positivo. Índice parcial não certifica o período inteiro. Célula vazia = valor desconhecido.',
    ],
    ['Recebidos', 'Totais por fonte podem cobrir dias diferentes.'],
  )
  addSheet(
    'Qualidade diária',
    [
      'Pessoa',
      'Dia',
      'Qualidade',
      'Motivos',
      'Dias comparáveis',
      'Monday comparável (h)',
      'VR comparável (h)',
      'Diferença comparável (h)',
      'Monday recebido (h)',
      'VR recebido (h)',
    ],
    [5, 6, 7, 8, 9],
    people.flatMap((person) =>
      person.days
        .filter((item) => !day || item.day === day)
        .map((item) => [
          person.name,
          item.day,
          hoursStatus(item.percentage.status),
          hoursReasons(item.percentage.reasons),
          item.percentage.comparableDays,
          hours(item.percentage.comparableMondaySeconds),
          hours(item.percentage.comparableVrSeconds),
          hours(item.percentage.deltaSeconds),
          hours(item.totals.mondaySeconds),
          hours(item.totals.vrSeconds),
        ]),
    ),
  )
  const file = await writeXlsxFile(sheets).toBlob()
  if (canDownload())
    download(file, `cep-horas-painel-${day || report.from + '-a-' + report.to}.xlsx`)
}

import writeXlsxFile, { type Row, type Sheet } from 'write-excel-file/browser'
import type { IndexKind, PanelData, PanelDay, PanelPerson, Period } from '../panel/panel-api'
import { above, hours, percent } from '../panel/panel-format'

export type WorkbookInput = {
  clt: PanelData
  pj: PanelData
  details: { person: PanelPerson; days: PanelDay[] }[]
  criterion: IndexKind
  onlyAbove: boolean
  view?: 'missing' | 'extra' | 'all'
  onlyUnadjusted?: boolean
  period: Period
}
function cell(value: string | number | null | undefined) {
  return value === '—' || value == null ? '' : value
}
function visible(person: PanelPerson, input: WorkbookInput) {
  return (!input.onlyAbove || above(person, input.criterion)) &&
    (!input.onlyUnadjusted || (person.unadjusted ?? 0) > 0) &&
    (input.view === 'missing' ? person.differenceSeconds != null && person.differenceSeconds < 0 && person.outsideDays > 0 : input.view === 'extra' ? person.differenceSeconds != null && person.differenceSeconds > 0 && person.outsideDays > 0 : true)
}
function personRow(person: PanelPerson, type: 'clt' | 'pj', criterion: IndexKind) {
  return [
    person.name,
    cell(hours(person.mondaySeconds)),
    cell(hours(person.baseSeconds)),
    cell(hours(person.differenceSeconds)),
    cell(percent(person.balancePercent)),
    cell(percent(person.divergencePercent)),
    person.outsideDays,
    ...(type === 'pj'
      ? [person.outsideWeeks ?? '', person.deadDays ?? '']
      : [above(person, criterion) ? 'Acima do índice' : 'Dentro do índice']),
  ]
}
function sheet(
  name: string,
  headings: string[],
  rows: (string | number)[][],
): Sheet<File | Blob | ArrayBuffer> {
  const data: Row[] = [
    headings.map((value) => ({
      value,
      color: '#FFFFFF',
      backgroundColor: '#91370E',
      fontWeight: 'bold',
    })),
    ...rows,
  ]
  return {
    sheet: name,
    data,
    stickyRowsCount: 1,
    columns: headings.map((heading, index) => ({
      width: Math.max(index === 0 ? 28 : 18, heading.length + 3),
    })),
  }
}
export async function buildPanelWorkbook(input: WorkbookInput) {
  const base = ['Colaborador', 'Monday']
  const rest = ['Diferença', 'Saldo %', 'Diferença dos dias %', 'Dias fora']
  const tabs = [
    sheet(
      'CLT',
      [...base, 'VR', ...rest, 'Situação'],
      input.clt.people
        .filter((person) => visible(person, input))
        .map((person) => personRow(person, 'clt', input.criterion)),
    ),
    sheet(
      'PJ',
      [...base, 'Meta', ...rest, 'Semanas fora', 'Dias mortos'],
      input.pj.people
        .filter((person) => visible(person, input))
        .map((person) => personRow(person, 'pj', input.criterion)),
    ),
    sheet(
      'Detalhe diário',
      [
        'Tipo',
        'Colaborador',
        'Dia',
        'Monday',
        'VR ou meta',
        'Diferença',
        'Situação',
        'Tarefas',
        'Batidas',
      ],
      input.details
        .filter((item) => visible(item.person, input))
        .flatMap(({ person, days }) =>
          days.map((day) => [
            person.type.toUpperCase(),
            person.name,
            day.day,
            cell(hours(day.mondaySeconds)),
            cell(hours(day.baseSeconds)),
            cell(hours(day.differenceSeconds)),
            day.status,
            day.tasks.map((task) => `${task.title} (${hours(task.durationSeconds)})`).join('; '),
            day.punches.map((punch) => `${punch.kind}: ${punch.at}`).join('; '),
          ]),
        ),
    ),
  ]
  return writeXlsxFile(tabs).toBlob()
}
export async function downloadPanelWorkbook(input: WorkbookInput) {
  const blob = await buildPanelWorkbook(input)
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `cep-horas-diferencas-${input.period.from}-a-${input.period.to}.xlsx`
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

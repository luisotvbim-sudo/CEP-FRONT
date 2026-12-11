import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { AnalysisDetails } from './AnalysisDetails'
import type { Analysis } from './api'

test('a percentage notice retains its reason even within daily minute tolerance', () => {
  const analysis: Analysis = {
    from: '2026-12-10',
    to: '2026-12-10',
    cutoff: '2026-12-11T12:00:00Z',
    toleranceMinutes: 30,
    hasIssues: true,
    vrSeconds: 3600,
    mondaySeconds: 3900,
    deltaSeconds: 300,
    absoluteDivergenceSeconds: 300,
    settingsVersion: '10000000-0000-0000-0000-000000000001',
    sources: [],
    days: [
      {
        day: '2026-12-10',
        vrSeconds: 3600,
        mondaySeconds: 3900,
        deltaSeconds: 300,
        partial: false,
        issues: [],
      },
    ],
    percentageAssessment: {
      criterion: 'divergence',
      valuePercent: 100 / 12,
      limitPercent: 7,
      baseSeconds: 3600,
      excludedDays: 0,
    },
  }
  const markup = renderToStaticMarkup(<AnalysisDetails value={analysis} />)
  expect(markup).toContain('percentual de divergência')
  expect(markup).toContain('8,33%')
  expect(markup).toContain('independente da tolerância diária em minutos')
  expect(markup).toContain('Dentro da tolerância')
  expect(
    renderToStaticMarkup(<AnalysisDetails value={{ ...analysis, percentageAssessment: null }} />),
  ).not.toContain('Alerta por')
})

import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { PanelSummary as Summary } from './panel-api'
import { PanelSummary, summaryDuration } from './PanelSummary'

const totals: Summary = {
  mondaySeconds: 764646, vrSeconds: 764646, metaSeconds: null,
  deltaSeconds: 0, absoluteDivergenceSeconds: 14400,
  personDays: 168, mondayDays: 26, vrDays: 96, metaDays: 0,
  comparableDays: 20, nonComparableDays: 148, aboveToleranceDays: 2,
}

describe('somatório do painel', () => {
  it('apresenta cobertura e divergência mesmo com saldo zero e totais superiores a 24 horas', () => {
    const markup = renderToStaticMarkup(<PanelSummary type="clt" summary={totals} />)
    expect(markup).toContain('212:24:06')
    expect(markup).toContain('212:24:06 h')
    expect(markup).toContain('26 de 168 pessoa-dias com dados')
    expect(markup).toContain('96 de 168 pessoa-dias com dados')
    expect(markup).toContain('00:00:00')
    expect(markup).toContain('04:00:00')
    expect(markup).toContain('Comparáveis: <strong>20</strong>')
    expect(markup).toContain('Sem comparação válida: <strong>148</strong>')
    expect(markup).toContain('2 acima da tolerância diária')
    expect(markup).toContain('As duas fontes podem ter dados de dias diferentes.')
    expect(markup).toContain('A ausência de dados não indica zero horas ou folga.')
  })

  it('preserva desconhecidos e distingue um período sem dias de um período indisponível', () => {
    const empty: Summary = { ...totals, mondaySeconds: null, vrSeconds: null, deltaSeconds: null, absoluteDivergenceSeconds: null, personDays: 0, mondayDays: 0, vrDays: 0, comparableDays: 0, nonComparableDays: 0, aboveToleranceDays: 0 }
    const markup = renderToStaticMarkup(<PanelSummary type="clt" summary={empty} />)
    expect(markup).toContain('Indisponível')
    expect(markup).not.toContain('00:00:00')
    expect(markup).toContain('Nenhum dia neste recorte.')
    expect(markup).toContain('Comparáveis: <strong>0</strong>')
    expect(renderToStaticMarkup(<PanelSummary type="clt" />)).toContain('Somatório indisponível')
  })

  it('usa a meta do PJ e conserva zero conhecido nos dias sem lançamento', () => {
    const markup = renderToStaticMarkup(<PanelSummary type="pj" summary={{ ...totals, mondaySeconds: 0, vrSeconds: null, metaSeconds: 144000, deltaSeconds: -144000, absoluteDivergenceSeconds: 144000, mondayDays: 5, vrDays: 0, metaDays: 5, personDays: 5, comparableDays: 5, nonComparableDays: 0, aboveToleranceDays: 5 }} />)
    expect(markup).toContain('Monday menos Meta')
    expect(markup).toContain('40:00:00 h')
    expect(markup).toContain('00:00:00 h')
    expect(markup).toContain('5 de 5 pessoa-dias com meta')
    expect(markup).toContain('5 de 5 pessoa-dias com dados')
    expect(markup).not.toContain('VR Mais')
    expect(markup).toContain('dias úteis sem lançamento contam como zero e mantêm a meta')
  })

  it('oculta totais da seleção anterior durante o carregamento', () => {
    const markup = renderToStaticMarkup(<PanelSummary type="pj" summary={totals} loading />)
    expect(markup).toContain('aria-busy="true"')
    expect(markup).toContain('Carregando somatório')
    expect(markup).not.toContain('212:24:06')
    expect(markup).not.toContain('26 de 168')
  })

  it('formata segundos sem arredondar nem transformar null em zero', () => {
    expect(summaryDuration(-764646)).toBe('−212:24:06')
    expect(summaryDuration(3600)).toBe('01:00:00')
    expect(summaryDuration(0)).toBe('00:00:00')
    expect(summaryDuration(null)).toBe('Indisponível')
    expect(summaryDuration(Number.NaN)).toBe('Indisponível')
  })
})

import { describe, expect, it, vi } from 'vitest'
import { createPanelApi, exclusionLabel } from './panel-api'

describe('somatório da seleção do painel', () => {
  it.each(['clt', 'pj'] as const)('preserva summary do servidor para %s e encaminha datas livres', async (type) => {
    const summary = { mondaySeconds: null, vrSeconds: type === 'clt' ? 28800 : null, metaSeconds: type === 'pj' ? 28800 : null, deltaSeconds: null, absoluteDivergenceSeconds: null, personDays: 2, mondayDays: 0, vrDays: type === 'clt' ? 1 : 0, metaDays: type === 'pj' ? 2 : 0, comparableDays: 0, nonComparableDays: 2, aboveToleranceDays: 0 }
    const request = vi.fn().mockResolvedValue({ summary, people: [{ id: '1', mondaySeconds: 999 }] })
    const result = await createPanelApi({ request } as never).load(type, { from: '2026-11-04', to: '2026-12-10' })
    expect(request).toHaveBeenCalledWith('GET', `/organization/time-control/limits-panel?type=${type}&from=2026-11-04&to=2026-12-10`)
    expect(result.summary).toBe(summary)
    expect(result.summary?.mondaySeconds).toBeNull()
  })

  it('mantém resumo indisponível quando servidor antigo omite o bloco', async () => {
    const request = vi.fn().mockResolvedValue({ people: [{ id: '1', mondaySeconds: 28800 }] })
    const result = await createPanelApi({ request } as never).load('clt', { from: '2026-12-01', to: '2026-12-10' })
    expect(result.summary).toBeNull()
  })
})

describe('prévia do painel', () => {
  it('envia pessoa e critério no alvo individual', async () => {
    const request = vi.fn().mockResolvedValue({ recipients: [] })
    await createPanelApi({ request } as never).preview!({ type: 'clt', from: '2026-12-01', to: '2026-12-10', criterion: 'dailyDifferences', personId: 'person-1', requestId: 'request-1' })
    expect(request.mock.calls[0][2]).toMatchObject({ personId: 'person-1' })
    expect(request.mock.calls[0][2]).toMatchObject({ criterion: 'divergencia' })
  })
  it('conta convites pendentes sem esconder a prévia do servidor', async () => {
    const request = vi.fn().mockImplementation(async (_method: string, path: string) => path.includes('/people?')
      ? { items: [{ id: 'person-1', userId: null, invitationId: 'invite-1' }], total: 1 }
      : path === '/organization/invitations' ? [{ id: 'invite-1', acceptedAt: null, revokedAt: null }] : { recipients: [], recipientCount: 0 })
    const result = await createPanelApi({ request } as never).preview!({ type: 'clt', from: '2026-12-01', to: '2026-12-10', criterion: 'dailyDifferences', candidateIds: ['person-1'], requestId: 'request-1' })
    expect(result.pendingInvites).toBe(1)
    expect(request.mock.calls[0][2]).toMatchObject({ criterion: 'divergencia' })
    expect(request.mock.calls[0][2]).not.toHaveProperty('personId')
  })
  it('usa o motivo devolvido pela API integrada', async () => {
    const request = vi.fn().mockResolvedValue({ recipients: [], excluded: [{ personId: 'person-1', reason: 'convite_pendente' }, { personId: 'person-2', reason: 'sem_conta' }] })
    const result = await createPanelApi({ request } as never).preview!({ type: 'clt', from: '2026-12-01', to: '2026-12-10', criterion: 'dailyDifferences', requestId: 'request-1' })
    expect(result.pendingInvites).toBe(1)
    expect(result.excluded).toHaveLength(2)
    expect(request).toHaveBeenCalledOnce()
  })
  it('explica ausência na prévia individual antiga', async () => {
    const request = vi.fn().mockResolvedValue({ recipients: [], excluded: [] })
    const result = await createPanelApi({ request } as never).preview!({ type: 'clt', from: '2026-12-01', to: '2026-12-10', criterion: 'balance', personId: 'person-1', requestId: 'request-1' })
    expect(result.excluded[0].reason).toBe('nao_informado')
  })
  it.each(['dentro_do_indice', 'sem_problema', 'convite_pendente', 'removido', 'sem_conta'])(
    'traduz %s para a pessoa', (reason) => {
      expect(exclusionLabel(reason)).not.toBe('Não pode receber este aviso agora')
    },
  )
})

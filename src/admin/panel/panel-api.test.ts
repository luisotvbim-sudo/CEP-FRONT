import { describe, expect, it, vi } from 'vitest'
import { createPanelApi, exclusionLabel } from './panel-api'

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

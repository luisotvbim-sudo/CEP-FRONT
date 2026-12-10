import { describe, expect, it, vi } from 'vitest'
import { createPanelApi } from './panel-api'

describe('prévia do painel', () => {
  it('envia apenas personId no alvo individual', async () => {
    const request = vi.fn().mockResolvedValue({ recipients: [] })
    await createPanelApi({ request } as never).preview!({ type: 'clt', from: '2026-12-01', to: '2026-12-10', criterion: 'dailyDifferences', personId: 'person-1', requestId: 'request-1' })
    expect(request.mock.calls[0][2]).toMatchObject({ personId: 'person-1' })
    expect(request.mock.calls[0][2]).not.toHaveProperty('criterion')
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
    expect(request).toHaveBeenCalledOnce()
  })
})

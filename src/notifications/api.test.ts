import { describe, expect, it, vi } from 'vitest'
import { NotificationApi } from './api'

describe('notification routes and command safety', () => {
  const make = () => {
    const request = vi.fn().mockResolvedValue({})
    return {
      request,
      api: new NotificationApi({ request }),
    }
  }
  it('uses settings and schedule routes', async () => {
    const { request, api } = make()
    await api.saveSettings({ toleranceMinutes: 30, automaticEnabled: false, version: 'version-1' })
    expect(request).toHaveBeenCalledWith('PATCH', '/time-control/settings', {
      toleranceMinutes: 30,
      automaticEnabled: false,
      version: 'version-1',
    })
    await api.deleteSchedule({
      id: 'schedule-id',
      version: 'old-version',
      localTime: '10:00:00',
      kind: 'previousDay',
      message: 'Teste',
      isEnabled: true,
    })
    expect(request).toHaveBeenLastCalledWith(
      'DELETE',
      '/time-control/notification-schedules/schedule-id?version=old-version',
    )
  })
  it('uses dispatch routes, retaining the caller idempotency key', async () => {
    const { request, api } = make()
    await api.preview('sprint', '')
    expect(request).toHaveBeenLastCalledWith(
      'GET',
      '/organization/time-control/notification-dispatches/preview?period=sprint',
    )
    const body = {
      userId: null,
      period: 'sprint' as const,
      message: 'Revise suas horas',
      requestId: 'same-key',
    }
    await api.send(body)
    await api.send(body)
    expect(request).toHaveBeenLastCalledWith(
      'POST',
      '/organization/time-control/notification-dispatches',
      body,
    )
  })
  it('reads the authenticated personal inbox', async () => {
    const { request, api } = make()
    await api.inbox(2, true)
    expect(request).toHaveBeenLastCalledWith(
      'GET',
      '/me/notifications?page=2&pageSize=20&unreadOnly=true',
    )
    await api.read('notification-id')
    expect(request).toHaveBeenLastCalledWith('POST', '/me/notifications/notification-id/read', {})
  })
})

import { useMemo } from 'react'
import type { AuthClient } from '../auth/auth-client'
import { NotificationApi } from './api'

export function useNotificationApi(client: AuthClient) {
  return useMemo(() => new NotificationApi(client), [client])
}

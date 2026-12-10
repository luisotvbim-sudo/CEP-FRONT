import type { AuthClient } from '../../auth/auth-client'
import type { PanelServices } from '../panel/panel-api'
import { PanelPage } from '../panel/PanelPage'

export function ReportsPage({
  client,
  organizationId,
  services,
}: {
  client?: AuthClient
  organizationId?: string
  services?: PanelServices
}) {
  return (
    <PanelPage client={client} organizationId={organizationId} services={services} mode="reports" />
  )
}

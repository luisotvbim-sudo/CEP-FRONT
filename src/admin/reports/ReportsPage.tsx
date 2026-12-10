import type { AuthClient } from '../../auth/auth-client'
import type { PanelServices } from '../panel/panel-api'
import { PanelPage } from '../panel/PanelPage'

export function ReportsPage({
  client,
  services,
}: {
  client?: AuthClient
  services?: PanelServices
}) {
  return (
    <PanelPage client={client} services={services} mode="reports" />
  )
}

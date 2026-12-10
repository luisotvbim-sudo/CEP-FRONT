import { useCallback, useMemo, useState } from 'react'
import { Clock3 } from 'lucide-react'
import logo from '../assets/conceito-logo.png'
import type { AuthClient, AuthSession } from '../auth/auth-client'
import { useLogout } from '../auth/useLogout'
import { AccountControls } from '../components/AccountControls'
import { FormNotice } from '../components/FormNotice'
import { AdminApi } from '../admin/api'
import { useQuery } from '../hooks/async'
import { NotificationBell, useNotificationApi } from '../notifications'
import { MyHours } from './MyHours'
import '../admin/admin.css'

export function UserShell({ client, session, onLogout }: { client: AuthClient; session: AuthSession; onLogout(): void }) {
  const api = useMemo(() => new AdminApi(client), [client])
  const people = useQuery(() => api.visiblePeople(), [api])
  const notifications = useNotificationApi(client)
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [notificationRevision, setNotificationRevision] = useState(0)
  const [selectedDay, setSelectedDay] = useState<string | null>(null)
  const closeNotifications = useCallback(() => setNotificationsOpen(false), [])
  const logout = useLogout(client, onLogout)
  const self = people.data?.find((person) => person.userId === session.user.id)
  return <div className="admin-app user-app">
    <aside className="admin-sidebar">
      <img src={logo} alt="Conceito Engenharia" />
      <div className="admin-product"><span className="product-mark">C</span><div><strong>CEP Horas</strong><span>Colaborador</span></div></div>
      <div className="nav-label">MINHAS HORAS</div>
      <nav aria-label="Navegação do colaborador"><button aria-current="page" onClick={() => window.scrollTo({ top: 0 })}><Clock3 size={18} strokeWidth={1.6} aria-hidden="true" />Minhas horas</button></nav>
    </aside>
    <div className="admin-main">
      <header className="admin-header">
        <span className="breadcrumb">CEP Horas · Conceito Engenharia <span>/</span> <strong>Minhas horas</strong></span>
        <AccountControls displayName={session.user.displayName} fallbackName="Colaborador" fallbackInitial="C" roleLabel="Colaborador" pending={logout.pending} onLogout={logout.logout}>
          <NotificationBell api={notifications} open={notificationsOpen} revision={notificationRevision} onOpen={() => setNotificationsOpen(true)} onClose={closeNotifications} onNotice={(day) => { setSelectedDay(day); closeNotifications(); setNotificationRevision((v) => v + 1) }} />
        </AccountControls>
      </header>
      <main className="admin-content">
        <FormNotice error={logout.error} />
        <MyHours client={client} person={self} associationPending={people.pending} associationError={people.error} selectedDay={selectedDay} />
      </main>
      <footer className="admin-footer"><span>CEP Horas · Conceito Engenharia</span><span>Horário de Brasília</span></footer>
    </div>
  </div>
}

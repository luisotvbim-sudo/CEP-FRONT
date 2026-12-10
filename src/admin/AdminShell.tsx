import { useCallback, useMemo, useState } from 'react'
import { Bell, ChartNoAxesCombined, FileText, Settings, Users } from 'lucide-react'
import logo from '../assets/conceito-logo.png'
import type { AuthClient, AuthSession } from '../auth/auth-client'
import { useLogout } from '../auth/useLogout'
import { AccountControls } from '../components/AccountControls'
import { FormNotice } from '../components/FormNotice'
import { Inbox, NotificationBell, NotificationSettings, SendNotification, useNotificationApi } from '../notifications'
import { AdminApi } from './api'
import { CollaboratorsPage } from './CollaboratorsPage'
import { AuditPage } from './AuditPage'
import { IntegrationStatus } from './IntegrationStatus'
import { PanelPage } from './panel/PanelPage'
import { ReportsPage } from './reports/ReportsPage'
import './admin.css'

const navigation = [
  { id: 'dashboard', label: 'Painel', icon: ChartNoAxesCombined },
  { id: 'collaborators', label: 'Colaboradores', icon: Users },
  { id: 'reports', label: 'Relatórios', icon: FileText },
  { id: 'notices', label: 'Avisos', icon: Bell },
  { id: 'settings', label: 'Configurações', icon: Settings },
] as const
type Page = (typeof navigation)[number]['id']

export function AdminShell({ client, session, onLogout }: {
  client: AuthClient
  session: AuthSession
  onLogout(): void
}) {
  const api = useMemo(() => new AdminApi(client), [client])
  const notifications = useNotificationApi(client)
  const [page, setPage] = useState<Page>('dashboard')
  const [settingsSection, setSettingsSection] = useState<'rules' | 'audit' | 'integrations'>('rules')
  const [noticesSection, setNoticesSection] = useState<'send' | 'inbox'>('send')
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [notificationRevision, setNotificationRevision] = useState(0)
  const closeNotifications = useCallback(() => setNotificationsOpen(false), [])
  const logout = useLogout(client, onLogout)
  function navigate(next: Page) {
    setPage(next)
    window.scrollTo({ top: 0 })
  }
  const title = navigation.find((item) => item.id === page)?.label
  return <div className="admin-app">
    <aside className="admin-sidebar coordinator-sidebar">
      <img src={logo} alt="Conceito Engenharia" />
      <div className="admin-product"><span className="product-mark">C</span><div><strong>CEP Horas</strong><span>ADM</span></div></div>
      <nav aria-label="Navegação administrativa">
        {navigation.map((item) => <button key={item.id} aria-current={page === item.id ? 'page' : undefined} onClick={() => navigate(item.id)}>
          <item.icon size={18} strokeWidth={1.6} aria-hidden="true" />{item.label}
        </button>)}
      </nav>
    </aside>
    <div className="admin-main">
      <header className="admin-header">
        <div><span className="breadcrumb">ADM <span>/</span> <strong>{title}</strong></span>
          <div><strong>CEP Horas · Conceito Engenharia</strong></div>
        </div>
        <AccountControls displayName={session.user.displayName} fallbackName="ADM" fallbackInitial="A" roleLabel="ADM" pending={logout.pending} onLogout={logout.logout}>
          <NotificationBell api={notifications} open={notificationsOpen} revision={notificationRevision} poll={page !== 'notices' || noticesSection !== 'inbox'} onOpen={() => setNotificationsOpen(true)} onClose={closeNotifications} onAll={() => { closeNotifications(); setNoticesSection('inbox'); navigate('notices') }} />
        </AccountControls>
      </header>
      {page === 'settings' && <nav className="coordinator-sections" aria-label="Seções de Configurações">
        {([['rules', 'Tolerância e agendamentos'], ['audit', 'Auditoria'], ['integrations', 'Integrações']] as const).map(([id, label]) =>
          <button key={id} aria-current={settingsSection === id ? 'page' : undefined} onClick={() => setSettingsSection(id)}>{label}</button>)}
      </nav>}
      {page === 'notices' && <nav className="coordinator-sections" aria-label="Seções de Avisos">
        <button aria-current={noticesSection === 'send' ? 'page' : undefined} onClick={() => setNoticesSection('send')}>Enviar aviso e histórico</button>
        <button aria-current={noticesSection === 'inbox' ? 'page' : undefined} onClick={() => setNoticesSection('inbox')}>Meus avisos</button>
      </nav>}
      <main className="admin-content">
        <FormNotice error={logout.error} />
        {page === 'dashboard' && <PanelPage client={client} onCollaborators={() => navigate('collaborators')} />}
        {page === 'collaborators' && <CollaboratorsPage client={client} />}
        {page === 'reports' && <ReportsPage client={client} />}
        {page === 'notices' && noticesSection === 'send' && <SendNotification api={notifications} peopleApi={api} />}
        {page === 'notices' && noticesSection === 'inbox' && <Inbox api={notifications} onRead={() => setNotificationRevision((v) => v + 1)} />}
        {page === 'settings' && settingsSection === 'rules' && <NotificationSettings api={notifications} />}
        {page === 'settings' && settingsSection === 'audit' && <AuditPage api={api} />}
        {page === 'settings' && settingsSection === 'integrations' && <IntegrationStatus api={api} />}
      </main>
      <footer className="admin-footer"><span>CEP Horas · Conceito Engenharia</span><span>Fuso de apresentação: America/Sao_Paulo</span></footer>
    </div>
  </div>
}

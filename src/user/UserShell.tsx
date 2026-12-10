import { useCallback, useMemo, useState } from 'react'
import { History } from 'lucide-react'
import logo from '../assets/conceito-logo.png'
import type { AuthClient, AuthSession } from '../auth/auth-client'
import { useLogout } from '../auth/useLogout'
import { AccountControls } from '../components/AccountControls'
import { FormNotice } from '../components/FormNotice'
import { AdminApi } from '../admin/api'
import { SyncPage } from '../admin/SyncPage'
import { Empty, Loading, PageHeading, QueryError } from '../admin/ui'
import { useQuery } from '../hooks/async'
import { HistoryView } from './HistoryView'
import { PersonalOverview } from './PersonalOverview'
import { Analyses, Inbox, NotificationBell, useNotificationApi } from '../notifications'
import '../admin/admin.css'

type Page = 'mine' | 'history' | 'analyses' | 'notifications'
const navigation = [
  { id: 'mine', label: 'Minha jornada' },
  { id: 'history', label: 'Meu histórico' },
  { id: 'analyses', label: 'Minha análise' },
] as const

export function UserShell({ client, session, onLogout }: { client: AuthClient; session: AuthSession; onLogout(): void }) {
  const api = useMemo(() => new AdminApi(client), [client])
  const people = useQuery(() => api.visiblePeople(), [api])
  const [page, setPage] = useState<Page>('mine')
  const [historyRevision, setHistoryRevision] = useState(0)
  const notifications = useNotificationApi(client)
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [notificationRevision, setNotificationRevision] = useState(0)
  const closeNotifications = useCallback(() => setNotificationsOpen(false), [])
  const logout = useLogout(client, onLogout)
  const self = people.data?.find((person) => person.userId === session.user.id)
  return <div className="admin-app user-app">
    <aside className="admin-sidebar">
      <img src={logo} alt="Conceito Engenharia" />
      <div className="admin-product"><span className="product-mark">C</span><div><strong>CEP Horas</strong><span>Colaborador</span></div></div>
      <div className="nav-label">JORNADA</div>
      <nav aria-label="Navegação do colaborador">{navigation.map((item) =>
        <button key={item.id} aria-current={page === item.id ? 'page' : undefined} onClick={() => { setPage(item.id); window.scrollTo({ top: 0 }) }}>
          <History size={18} strokeWidth={1.6} aria-hidden="true" />{item.label}
        </button>)}</nav>
    </aside>
    <div className="admin-main">
      <header className="admin-header">
        <span className="breadcrumb">CEP Horas · Conceito Engenharia <span>/</span> <strong>{page === 'notifications' ? 'Minhas notificações' : navigation.find((item) => item.id === page)?.label}</strong></span>
        <AccountControls displayName={session.user.displayName} fallbackName="Colaborador" fallbackInitial="C" roleLabel="Colaborador" pending={logout.pending} onLogout={logout.logout}>
          <NotificationBell api={notifications} open={notificationsOpen} revision={notificationRevision} poll={page !== 'notifications'} onOpen={() => setNotificationsOpen(true)} onClose={closeNotifications} onAll={() => { closeNotifications(); setPage('notifications') }} />
        </AccountControls>
      </header>
      <main className="admin-content">
        <FormNotice error={logout.error} />
        {page === 'mine' && <PersonalOverview client={client} historyApi={api} personId={self?.id} associationPending={people.pending} associationError={people.error} retryAssociation={people.reload} />}
        {page === 'history' && <>
          {!self && <PageHeading title="Meu histórico" description="Seus registros importados." />}
          <SyncPage api={api} allowFull={false} embedded onCompleted={() => { people.reload(); setHistoryRevision((v) => v + 1) }} />
          <QueryError error={people.error} retry={people.reload} />
          {people.pending && !self ? <Loading text="Localizando seu cadastro…" /> : people.error ? null : !self ?
            <div className="admin-panel"><Empty title="Seus registros ainda não estão disponíveis"><p>Peça ao ADM para conferir seu cadastro.</p></Empty></div> :
            <HistoryView api={api} person={self} title="Meu histórico" refreshRevision={historyRevision} />}
        </>}
        {page === 'analyses' && <Analyses api={notifications} peopleApi={api} ownUserId={session.user.id} />}
        {page === 'notifications' && <Inbox api={notifications} onRead={() => setNotificationRevision((v) => v + 1)} />}
      </main>
      <footer className="admin-footer"><span>CEP Horas · Conceito Engenharia</span><span>Fuso de apresentação: America/Sao_Paulo</span></footer>
    </div>
  </div>
}

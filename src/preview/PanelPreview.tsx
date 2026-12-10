import { useState } from 'react'
import { PanelPage } from '../admin/panel/PanelPage'
import { ReportsPage } from '../admin/reports/ReportsPage'
import { createPanelFixture } from '../admin/panel/panel-fixture'
import logo from '../assets/conceito-logo.png'
import '../admin/admin.css'

const services = createPanelFixture()
export function PanelPreview() {
  const [page, setPage] = useState<'panel' | 'reports'>('panel')
  return (
    <div className="admin-app">
      <aside className="admin-sidebar">
        <img src={logo} alt="Conceito Engenharia" />
        <div className="admin-product">
          <span className="product-mark">C</span>
          <div>
            <strong>CEP Horas</strong>
            <span>ADM</span>
          </div>
        </div>
        <nav aria-label="Prévia">
          <button
            aria-current={page === 'panel' ? 'page' : undefined}
            onClick={() => setPage('panel')}
          >
            Painel
          </button>
          <button
            aria-current={page === 'reports' ? 'page' : undefined}
            onClick={() => setPage('reports')}
          >
            Relatórios
          </button>
        </nav>
      </aside>
      <div className="admin-main">
        <header className="admin-header">
          <strong>PRÉVIA LOCAL · DADOS FICTÍCIOS</strong>
          <span>Sem ligação com a API</span>
        </header>
        <main>
          {page === 'panel' ? (
            <PanelPage services={services} />
          ) : (
            <ReportsPage services={services} />
          )}
        </main>
      </div>
    </div>
  )
}

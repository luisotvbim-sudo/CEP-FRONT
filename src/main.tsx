import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/manrope'
import './styles.css'
import { App } from './App'
import { HttpAuthClient } from './auth/auth-client'
import { DownloadPage } from './download/DownloadPage'

const root = createRoot(document.getElementById('root')!)

if (location.pathname.replace(/\/$/, '') === '/download') {
  root.render(<StrictMode><DownloadPage /></StrictMode>)
} else if (import.meta.env.DEV && new URLSearchParams(location.search).get('preview') === 'analysis') {
  void import('./preview/AnalysisPreview').then(({ AnalysisPreview }) => {
    root.render(<StrictMode><AnalysisPreview /></StrictMode>)
  })
} else if (import.meta.env.DEV && new URLSearchParams(location.search).get('preview') === 'panel') {
  void import('./preview/PanelPreview').then(({ PanelPreview }) => {
    root.render(<StrictMode><PanelPreview /></StrictMode>)
  })
} else {
  root.render(<StrictMode><App client={new HttpAuthClient()} /></StrictMode>)
}

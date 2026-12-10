import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/manrope'
import './styles.css'
import { App } from './App'
import { HttpAuthClient } from './auth/auth-client'
import { DownloadPage } from './download/DownloadPage'

const root = createRoot(document.getElementById('root')!)

// This preview is excluded by Vite from production, including its fixtures.
if (location.pathname.replace(/\/$/, '') === '/download') {
  root.render(
    <StrictMode>
      <DownloadPage />
    </StrictMode>,
  )
} else {
  root.render(
    <StrictMode>
      <App client={new HttpAuthClient()} />
    </StrictMode>,
  )
}

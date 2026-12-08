// Loaded here rather than with a CSS @import: Tailwind inlines CSS imports without
// rewriting their font URLs, which left the packaged app without its font files.
import '@fontsource-variable/mona-sans/wdth.css'
import './assets/main.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { AuthProvider } from './contexts/AuthContext'
import { DownloadProvider } from './contexts/DownloadContext'
import { I18nProvider } from './contexts/I18nContext'

// The main process adds ?mica=1 when Windows draws the Mica backdrop behind the
// window; the page then leaves its window background clear so the backdrop shows.
if (new URLSearchParams(window.location.search).get('mica') === '1') {
  document.documentElement.classList.add('mica')
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <I18nProvider>
      <AuthProvider>
        <DownloadProvider>
          <App />
        </DownloadProvider>
      </AuthProvider>
    </I18nProvider>
  </StrictMode>
)

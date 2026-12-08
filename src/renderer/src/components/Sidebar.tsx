import { useDownload } from '@renderer/contexts/DownloadContext'
import { useI18n } from '@renderer/contexts/I18nContext'
import React, { useEffect, useState } from 'react'
import { Icon, IconName } from './ui/Icon'

export type TabType = 'courses' | 'downloads' | 'library' | 'settings' | 'about'

interface SidebarProps {
  activeTab: TabType
  setActiveTab: (tab: TabType) => void
  isDarkMode: boolean
  toggleTheme: () => Promise<void>
  handleLogout: () => Promise<void>
  onOpenSearch: () => void
  /** A newer version found on GitHub, shown above About. */
  updateVersion?: string | null
}

interface NavEntry {
  id: TabType
  label: string
  icon: IconName
  badge?: number
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  setActiveTab,
  isDarkMode,
  toggleTheme,
  handleLogout,
  onOpenSearch,
  updateVersion
}) => {
  const { t } = useI18n()
  const { activeDownloads, queueCount } = useDownload()
  const inFlight = Object.keys(activeDownloads).length + queueCount
  const [subdomain, setSubdomain] = useState<string | null>(null)

  useEffect(() => {
    window.api.invoke('store-get', 'udemy_subdomain').then((value) => {
      setSubdomain(typeof value === 'string' && value ? value : null)
    })
  }, [])

  const s = t.components.sidebar
  const top: NavEntry[] = [
    { id: 'courses', label: s.courses, icon: 'grid' },
    { id: 'downloads', label: s.downloads, icon: 'download', badge: inFlight },
    { id: 'library', label: s.library, icon: 'library' }
  ]
  const bottom: NavEntry[] = [
    { id: 'about', label: s.about, icon: 'info' },
    { id: 'settings', label: s.settings, icon: 'sliders' }
  ]

  const renderItem = (item: NavEntry): React.JSX.Element => (
    <button
      key={item.id}
      type="button"
      className="nav-item"
      aria-current={activeTab === item.id ? 'page' : undefined}
      onClick={() => setActiveTab(item.id)}
    >
      <Icon name={item.icon} size={18} />
      <span className="nav-item__label">{item.label}</span>
      {item.badge ? (
        <span className="nav-item__badge">{item.badge > 99 ? '99+' : item.badge}</span>
      ) : null}
    </button>
  )

  return (
    <nav className="sidebar" aria-label="Main">
      <button type="button" className="sidebar__search" onClick={onOpenSearch}>
        <span className="flex-1">{s.searchLibrary}</span>
        <kbd className="kbd">Ctrl K</kbd>
      </button>

      {top.map(renderItem)}
      <div className="sidebar__spacer" />
      {updateVersion && (
        <button type="button" className="nav-item" onClick={() => setActiveTab('about')}>
          <Icon name="download" size={18} className="text-accent" />
          <span className="nav-item__label">{s.updateAvailable}</span>
          <span className="pill pill--accent">{updateVersion}</span>
        </button>
      )}
      {bottom.map(renderItem)}

      <div className="sidebar__account">
        <span className="avatar" aria-hidden="true">
          <Icon name="key" size={15} />
        </span>
        <span className="flex-1 min-w-0 text-sm">
          <span className="block truncate">{s.signedIn}</span>
          <span className="block truncate text-xs text-muted">
            {subdomain ? t('components.sidebar.businessAccount', { subdomain }) : s.personalAccount}
          </span>
        </span>
        <button
          type="button"
          className="btn btn--quiet btn--icon"
          onClick={toggleTheme}
          aria-label={isDarkMode ? s.lightMode : s.darkMode}
          title={isDarkMode ? s.lightMode : s.darkMode}
        >
          <Icon name={isDarkMode ? 'sun' : 'moon'} size={16} />
        </button>
        <button
          type="button"
          className="btn btn--quiet btn--icon"
          onClick={handleLogout}
          aria-label={s.logout}
          title={s.logout}
        >
          <Icon name="logout" size={16} />
        </button>
      </div>
    </nav>
  )
}

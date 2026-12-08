import { useCallback, useEffect, useRef, useState } from 'react'
import { DownloadedFile, UpdateInfo } from 'src/preload/types/ipc-types'
import { PathAlertModal } from './components/PathAlertModal'
import { SearchModal } from './components/SearchModal'
import { Sidebar, TabType } from './components/Sidebar'
import { TitleBar } from './components/TitleBar'
import { UnsavedSettingsModal } from './components/UnsavedSettingsModal'
import { useAuth } from './contexts/AuthContext'
import { useDownload } from './contexts/DownloadContext'
import { useI18n } from './contexts/I18nContext'
import { AboutTab } from './views/AboutTab'
import { DownloadsTab } from './views/DownloadsTab'
import { LibraryTab } from './views/LibraryTab'
import { LoginView } from './views/LoginView'
import { MyCoursesTab } from './views/MyCoursesTab'
import { SettingsTab } from './views/SettingsTab'

function App(): React.JSX.Element {
  const { t } = useI18n()

  const { isLoggedIn, isAuthLoading, handleLogout } = useAuth()
  const { isPathAlertOpen, setIsPathAlertOpen } = useDownload()

  const [isDarkMode, setIsDarkMode] = useState<boolean>(true)
  const [isAppLoading, setIsAppLoading] = useState<boolean>(true)
  const [isSearchOpen, setIsSearchOpen] = useState<boolean>(false)
  const [activeTab, setActiveTab] = useState<TabType>('courses')
  const [navCourseId, setNavCourseId] = useState<number | null>(null)
  const [playMediaItem, setPlayMediaItem] = useState<DownloadedFile | null>(null)
  const [searchLectureId, setSearchLectureId] = useState<number | null>(null)
  // Set when the background check finds a newer release on GitHub.
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null)

  useEffect(() => window.api.onUpdateAvailable(setUpdateInfo), [])

  // --- UNSAVED SETTINGS STATE ---
  const [isSettingsDirty, setIsSettingsDirty] = useState<boolean>(false)
  const [showUnsavedModal, setShowUnsavedModal] = useState<boolean>(false)
  const [pendingTab, setPendingTab] = useState<TabType | null>(null)
  const [isSavingUnsaved, setIsSavingUnsaved] = useState<boolean>(false)
  const saveSettingsRef = useRef<(() => Promise<boolean>) | null>(null)
  const resetSettingsRef = useRef<(() => void) | null>(null)

  useEffect((): void => {
    const initializeApp = async (): Promise<void> => {
      // Load Theme
      const savedTheme = await window.api.invoke('store-get', 'theme')
      if (savedTheme === 'light') {
        setIsDarkMode(false)
        document.documentElement.classList.remove('dark')
      } else {
        document.documentElement.classList.add('dark')
      }
      setIsAppLoading(false)
    }

    initializeApp()
  }, [])

  const handleTabChange = useCallback(
    (targetTab: TabType): void => {
      if (targetTab === activeTab) return
      if (activeTab === 'settings' && isSettingsDirty) {
        setPendingTab(targetTab)
        setShowUnsavedModal(true)
        return
      }
      setActiveTab(targetTab)
    },
    [activeTab, isSettingsDirty]
  )

  const handleSaveAndLeave = async (): Promise<void> => {
    if (saveSettingsRef.current) {
      setIsSavingUnsaved(true)
      const success = await saveSettingsRef.current()
      setIsSavingUnsaved(false)
      if (!success) return
    }
    setIsSettingsDirty(false)
    setShowUnsavedModal(false)
    if (pendingTab) {
      setActiveTab(pendingTab)
      setPendingTab(null)
    }
  }

  const handleDiscardAndLeave = (): void => {
    if (resetSettingsRef.current) {
      resetSettingsRef.current()
    }
    setIsSettingsDirty(false)
    setShowUnsavedModal(false)
    if (pendingTab) {
      setActiveTab(pendingTab)
      setPendingTab(null)
    }
  }

  const handleCancelLeave = (): void => {
    setShowUnsavedModal(false)
    setPendingTab(null)
  }

  useEffect(() => {
    const unsubMedia = window.api.onPlayRecentMedia((file) => {
      handleTabChange('library')
      setPlayMediaItem(file)
    })

    const unsubNav = window.api.onNavigateCourse((courseId) => {
      handleTabChange('courses')
      setNavCourseId(courseId)
    })

    return () => {
      unsubMedia()
      unsubNav()
    }
  }, [handleTabChange])

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent): void => {
      if ((e.metaKey || e.ctrlKey) && e.code === 'KeyK') {
        e.preventDefault()
        setIsSearchOpen((prev) => !prev)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  const toggleTheme = async (): Promise<void> => {
    const newTheme = !isDarkMode
    setIsDarkMode(newTheme)
    if (newTheme) {
      document.documentElement.classList.add('dark')
      await window.api.invoke('store-set', 'theme', 'dark')
    } else {
      document.documentElement.classList.remove('dark')
      await window.api.invoke('store-set', 'theme', 'light')
    }
  }

  /* --- LOADING --- */
  if (isAuthLoading || isAppLoading) {
    return (
      <div className="min-h-dvh grid place-items-center text-muted" role="status">
        {t.words.loading}
      </div>
    )
  }

  /* --- LOGIN --- */
  if (!isLoggedIn) {
    return <LoginView toggleTheme={toggleTheme} isDarkMode={isDarkMode} />
  }

  return (
    <div className="app-shell">
      <TitleBar />
      <Sidebar
        activeTab={activeTab}
        setActiveTab={handleTabChange}
        isDarkMode={isDarkMode}
        toggleTheme={toggleTheme}
        handleLogout={handleLogout}
        onOpenSearch={() => setIsSearchOpen(true)}
        updateVersion={updateInfo?.available ? updateInfo.latest : null}
      />

      <main className="app-main">
        {activeTab === 'courses' && (
          <MyCoursesTab
            navCourseId={navCourseId}
            onNavHandled={() => setNavCourseId(null)}
            onOpenDownloads={() => handleTabChange('downloads')}
          />
        )}

        {activeTab === 'downloads' && (
          <DownloadsTab onBrowseCourses={() => handleTabChange('courses')} />
        )}

        {activeTab === 'library' && (
          <LibraryTab
            playMediaItem={playMediaItem}
            onMediaHandled={() => setPlayMediaItem(null)}
            searchLectureId={searchLectureId}
            onSearchHandled={() => setSearchLectureId(null)}
          />
        )}

        {/* Settings stays mounted so unsaved edits survive a tab switch. */}
        <div hidden={activeTab !== 'settings'}>
          <SettingsTab
            onDirtyChange={setIsSettingsDirty}
            registerSaveRef={(save) => {
              saveSettingsRef.current = save
            }}
            registerResetRef={(reset) => {
              resetSettingsRef.current = reset
            }}
          />
        </div>

        {activeTab === 'about' && <AboutTab update={updateInfo} onUpdateInfo={setUpdateInfo} />}
      </main>

      {/* --- MISSING PATH ALERT MODAL --- */}
      <PathAlertModal isOpen={isPathAlertOpen} onClose={() => setIsPathAlertOpen(false)} />

      {/* --- UNSAVED SETTINGS POPUP MODAL --- */}
      <UnsavedSettingsModal
        isOpen={showUnsavedModal}
        onSaveAndLeave={handleSaveAndLeave}
        onDiscardAndLeave={handleDiscardAndLeave}
        onCancel={handleCancelLeave}
        isSaving={isSavingUnsaved}
      />

      {/* --- GLOBAL SEARCH MODAL --- */}
      <SearchModal
        isOpen={isSearchOpen}
        onClose={() => setIsSearchOpen(false)}
        onSelectResult={(lectureId) => {
          handleTabChange('library')
          setSearchLectureId(lectureId)
        }}
      />
    </div>
  )
}

export default App

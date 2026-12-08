import { BrandMark } from '@renderer/components/ui/BrandMark'
import { Icon, Spinner } from '@renderer/components/ui/Icon'
import { useI18n } from '@renderer/contexts/I18nContext'
import React, { useState } from 'react'
import { LoginViewProps } from 'src/preload/types/ipc-types'
import { HelpModal } from '../components/HelpModal'
import { TitleBar } from '../components/TitleBar'
import { useAuth } from '../contexts/AuthContext'

export const LoginView: React.FC<LoginViewProps> = ({ toggleTheme, isDarkMode }) => {
  const { currentLocale, setLocale, availableLocales, t } = useI18n()

  const { token, setToken, authStatus, authErrorMsg, handleLogin } = useAuth()
  const [showHelpModal, setShowHelpModal] = useState<boolean>(false)

  const [isAutoLoggingIn, setIsAutoLoggingIn] = useState<boolean>(false)
  const [autoLoginError, setAutoLoginError] = useState<string | null>(null)

  const [isBusiness, setIsBusiness] = useState<boolean>(false)
  const [subdomain, setSubdomain] = useState<string>('')

  const isBusy = isAutoLoggingIn || authStatus === 'validating' || authStatus === 'success'
  const needsSubdomain = isBusiness && !subdomain.trim()

  const handleAutoLogin = async (): Promise<void> => {
    try {
      setAutoLoginError(null)
      setIsAutoLoggingIn(true)

      const cleanedDomain = isBusiness && subdomain.trim() !== '' ? subdomain.trim() : undefined

      const extractedToken = await window.api.invoke('login-udemy', cleanedDomain)

      if (extractedToken) {
        await handleLogin(extractedToken)
      } else {
        setAutoLoginError(t.views.login.errors.tooEarly)
      }
    } catch (error) {
      console.error('Auto-login failed:', error)
      setAutoLoginError(t.views.login.errors.tryManual)
    } finally {
      setIsAutoLoggingIn(false)
    }
  }

  return (
    <div className="login-shell">
      <TitleBar />
      <header className="flex items-center justify-end gap-2 px-4 pt-1">
        <div className="select w-44">
          <label htmlFor="login-locale" className="visually-hidden">
            {t.views.settings.language.select}
          </label>
          <select
            id="login-locale"
            className="field"
            value={currentLocale}
            onChange={(e) => setLocale(e.target.value)}
          >
            {availableLocales.map((opt) => (
              <option key={opt.code} value={opt.code}>
                {opt.name}
              </option>
            ))}
          </select>
          <Icon name="chevronDown" size={14} />
        </div>
        <button
          type="button"
          className="btn btn--quiet btn--icon"
          onClick={toggleTheme}
          aria-label={isDarkMode ? t.components.sidebar.lightMode : t.components.sidebar.darkMode}
          title={isDarkMode ? t.components.sidebar.lightMode : t.components.sidebar.darkMode}
        >
          <Icon name={isDarkMode ? 'sun' : 'moon'} size={16} />
        </button>
      </header>

      <main className="grid place-items-center px-6 pb-16">
        <div className="card login-card grid gap-5">
          <div className="grid justify-items-center gap-2 text-center">
            <span className="grid place-items-center w-16 h-16 rounded-xl bg-shell mb-1">
              <BrandMark size={36} />
            </span>
            <h1 className="text-2xl!">{t.views.about.app.name}</h1>
            <p className="text-ink-2">{t.views.login.appDesc}</p>
          </div>

          <button
            type="button"
            className="btn btn--primary w-full min-h-10!"
            onClick={handleAutoLogin}
            disabled={isBusy || needsSubdomain}
            aria-busy={isAutoLoggingIn ? 'true' : undefined}
          >
            {isAutoLoggingIn && <Spinner />}
            {isAutoLoggingIn
              ? t.views.login.waitingLogin
              : authStatus === 'success'
                ? t.views.login.authenticated
                : isBusiness
                  ? t.views.login.signInBusiness
                  : t.views.login.signInNormal}
          </button>

          {autoLoginError && (
            <p className="text-sm text-error -mt-2" role="alert">
              {autoLoginError}
            </p>
          )}

          <div className="grid gap-2">
            <label className="setting cursor-pointer min-h-14!">
              <span className="setting__text">
                <span className="setting__title">{t.views.login.businessAccount}</span>
                <span className="setting__desc">{t.views.login.businessDesc}</span>
              </span>
              <input
                type="checkbox"
                role="switch"
                className="switch"
                checked={isBusiness}
                disabled={isBusy}
                onChange={(e) => setIsBusiness(e.target.checked)}
              />
            </label>

            {isBusiness && (
              <div className="grid gap-1">
                <label htmlFor="login-subdomain" className="label">
                  {t.views.login.orgSubdomain}
                </label>
                <div className="flex items-center gap-2">
                  <span className="text-sm text-muted">https://</span>
                  <input
                    id="login-subdomain"
                    type="text"
                    className="field"
                    value={subdomain}
                    onChange={(e) => setSubdomain(e.target.value)}
                    placeholder="your-company"
                    autoComplete="off"
                    spellCheck={false}
                    disabled={isAutoLoggingIn}
                  />
                  <span className="text-sm text-muted">.udemy.com</span>
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center gap-3 text-sm text-muted">
            <span className="h-px flex-1 bg-rule-2" aria-hidden="true" />
            {t.views.login.manualToken}
            <span className="h-px flex-1 bg-rule-2" aria-hidden="true" />
          </div>

          <form
            className="grid gap-1.5"
            onSubmit={async (e) => {
              e.preventDefault()
              if (isBusiness && subdomain.trim() !== '') {
                await window.api.invoke('store-set', 'udemy_subdomain', subdomain.trim())
              } else {
                await window.api.invoke('store-delete', 'udemy_subdomain')
              }
              await handleLogin(token)
            }}
          >
            <label htmlFor="login-token" className="label">
              {t.views.login.udemyAccessToken}
            </label>
            <div className="flex gap-2">
              <input
                id="login-token"
                name="token"
                type="password"
                autoComplete="off"
                className="field"
                placeholder={t.views.login.tokenPlaceholder}
                disabled={isBusy}
                aria-invalid={authStatus === 'error' ? 'true' : undefined}
                aria-describedby="login-token-help"
                value={token}
                onChange={(e) => setToken(e.target.value)}
              />
              <button
                type="submit"
                className="btn"
                disabled={isBusy || needsSubdomain}
                aria-busy={authStatus === 'validating' ? 'true' : undefined}
              >
                {authStatus === 'validating' && <Spinner />}
                {authStatus === 'validating'
                  ? t.views.login.connecting
                  : authStatus === 'success'
                    ? t.views.login.authenticated
                    : t.views.login.manualLogin}
              </button>
            </div>
            <p
              id="login-token-help"
              className={`field-help ${authStatus === 'error' ? 'field-help--error' : ''}`}
              role={authStatus === 'error' ? 'alert' : undefined}
            >
              {authStatus === 'error' ? authErrorMsg : ''}
            </p>
            <button
              type="button"
              className="link justify-self-start"
              onClick={() => setShowHelpModal(true)}
            >
              {t.views.login.howTo}
            </button>
          </form>

          <p className="flex items-center justify-center gap-2 text-xs text-muted">
            <Icon name="lock" size={13} />
            {t.views.login.endToEnd}
          </p>
        </div>
      </main>

      {showHelpModal && <HelpModal onClose={() => setShowHelpModal(false)} />}
    </div>
  )
}

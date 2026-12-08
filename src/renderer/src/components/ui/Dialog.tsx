import React, { useEffect, useId, useRef } from 'react'
import { Icon } from './Icon'

interface DialogProps {
  title: React.ReactNode
  description?: React.ReactNode
  /** Without it the dialog can only be left through its own buttons. */
  onClose?: () => void
  closeLabel?: string
  footer?: React.ReactNode
  size?: 'default' | 'wide' | 'player'
  children?: React.ReactNode
}

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])'

export const Dialog: React.FC<DialogProps> = ({
  title,
  description,
  onClose,
  closeLabel = 'Close',
  footer,
  size = 'default',
  children
}) => {
  const titleId = useId()
  const descriptionId = useId()
  const panelRef = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null
    const panel = panelRef.current
    const first = panel?.querySelector<HTMLElement>(FOCUSABLE)
    ;(first ?? panel)?.focus()

    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && onCloseRef.current) {
        e.stopPropagation()
        onCloseRef.current()
        return
      }
      if (e.key !== 'Tab' || !panel) return
      const items = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (el) => el.offsetParent !== null
      )
      if (items.length === 0) return
      const firstItem = items[0]
      const lastItem = items[items.length - 1]
      if (e.shiftKey && document.activeElement === firstItem) {
        e.preventDefault()
        lastItem.focus()
      } else if (!e.shiftKey && document.activeElement === lastItem) {
        e.preventDefault()
        firstItem.focus()
      }
    }

    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      previouslyFocused?.focus?.()
    }
  }, [])

  const sizeClass = size === 'wide' ? ' dialog--wide' : size === 'player' ? ' dialog--player' : ''

  return (
    <div
      className="overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && onClose) onClose()
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
        className={`dialog${sizeClass}`}
      >
        <div className="dialog__head">
          <div className="min-w-0">
            <h2 id={titleId}>{title}</h2>
            {description && <p id={descriptionId}>{description}</p>}
          </div>
          {onClose && (
            <button
              type="button"
              className="btn btn--quiet btn--icon btn--sm"
              onClick={onClose}
              aria-label={closeLabel}
            >
              <Icon name="close" />
            </button>
          )}
        </div>
        {children && <div className="dialog__body">{children}</div>}
        {footer && <div className="dialog__foot">{footer}</div>}
      </div>
    </div>
  )
}

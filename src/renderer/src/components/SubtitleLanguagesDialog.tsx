import { useI18n } from '@renderer/contexts/I18nContext'
import { SUBTITLE_LANGUAGES, useLanguageName } from '@renderer/lib/subtitleLanguages'
import React, { useMemo, useState } from 'react'
import { Dialog } from './ui/Dialog'

interface Props {
  value: string[]
  onCancel: () => void
  onDone: (codes: string[]) => void
}

export const SubtitleLanguagesDialog: React.FC<Props> = ({ value, onCancel, onDone }) => {
  const { t } = useI18n()
  const s = t.views.settings.subtitles
  const nameOf = useLanguageName()
  const [onlySome, setOnlySome] = useState<boolean>(value.length > 0)
  const [picked, setPicked] = useState<Set<string>>(() => new Set(value))

  // A language saved earlier that is not in the list still shows, so it can be turned off.
  const languages = useMemo(
    () =>
      Array.from(new Set([...SUBTITLE_LANGUAGES, ...value]))
        .map((code) => ({ code, name: nameOf(code) }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [nameOf, value]
  )

  const toggle = (code: string, on: boolean): void => {
    setPicked((prev) => {
      const next = new Set(prev)
      if (on) next.add(code)
      else next.delete(code)
      return next
    })
  }

  const canFinish = !onlySome || picked.size > 0

  return (
    <Dialog
      size="wide"
      title={s.title}
      description={s.intro}
      onClose={onCancel}
      closeLabel={t.words.close}
      footer={
        <>
          {onlySome && picked.size === 0 && (
            <span className="grow text-sm text-muted" role="status">
              {s.pickOne}
            </span>
          )}
          <button type="button" className="btn" onClick={onCancel}>
            {t.words.cancel}
          </button>
          <button
            type="button"
            className="btn btn--primary"
            disabled={!canFinish}
            onClick={() => onDone(onlySome ? Array.from(picked).sort() : [])}
          >
            {s.done}
          </button>
        </>
      }
    >
      <fieldset className="grid gap-2 border-0 p-0 m-0">
        <legend className="visually-hidden">{s.title}</legend>
        <label className="toggle">
          <input
            type="radio"
            name="subtitle-scope"
            className="radio"
            checked={!onlySome}
            onChange={() => setOnlySome(false)}
          />
          {s.all}
        </label>
        <label className="toggle">
          <input
            type="radio"
            name="subtitle-scope"
            className="radio"
            checked={onlySome}
            onChange={() => setOnlySome(true)}
          />
          {s.only}
        </label>
      </fieldset>

      <div
        className="grid grid-cols-3 gap-x-4 gap-y-1 mt-4 max-[48rem]:grid-cols-2"
        aria-disabled={!onlySome}
      >
        {languages.map(({ code, name }) => (
          <label
            key={code}
            className={`flex items-center gap-2.5 min-h-9 text-sm ${onlySome ? 'cursor-pointer' : 'opacity-45'}`}
          >
            <input
              type="checkbox"
              className="check"
              disabled={!onlySome}
              checked={onlySome && picked.has(code)}
              onChange={(e) => toggle(code, e.target.checked)}
            />
            {name}
          </label>
        ))}
      </div>

      <p className="mt-4 text-xs text-muted">{s.hint}</p>
    </Dialog>
  )
}
